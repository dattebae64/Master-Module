const itemTypes = new Set(["spell", "feat", "weapon", "equipment", "consumable", "tool", "loot", "container"]);
const isCpr = collection => collection.startsWith("chris-premades.");
const spellAliases = new Map([
    ["волшебная стрела", "magic missile"],
    ["сила ветра", "gust of wind"],
    ["порыв ветра", "gust of wind"]
]);
const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'")
    .replaceAll("ё", "е").trim().replace(/\s+/g, " ");
const valuesMatch = (left, right) => normalize(left) !== "" && normalize(left) === normalize(right);
const storedRules = item => item._source?.system?.source?.rules ?? item.system?.source?.rules;
const itemOrigins = item => [item._stats?.compendiumSource, item._source?._stats?.compendiumSource, item.flags?.core?.sourceId];
const identifier = item => (item._source?.system ?? item.system)?.identifier;

function names(item) {
    return [item.name, item.originalName, item.flags?.babele?.originalName].flatMap(value => {
        const name = normalize(value);
        return name.includes("/") ? [name, ...name.split(/\s*\/\s*/).filter(Boolean)] : name ? [name] : [];
    });
}

function itemHints(item) {
    const hints = names(item);
    if (item.type === "spell") hints.push(...hints.map(name => spellAliases.get(name)).filter(Boolean));
    return hints;
}

function nameMatches(hints, entry) {
    const idName = normalize(identifier(entry)).replaceAll("-", " ");
    return hints.includes(idName) || (entry.sourceNames ?? names(entry)).some(name => hints.includes(name));
}

function translationNames(data) {
    const result = new Map();
    for (const [key, entry] of Object.entries(data?.entries ?? {})) {
        if (typeof entry?.name !== "string") continue;
        const aliases = names(entry).filter(name => /\p{Script=Cyrillic}/u.test(name));
        if (aliases.length) result.set(normalize(key), aliases);
    }
    return result;
}

function aliasesFor(entry, translations, sourceNames = names(entry)) {
    if (!translations.size) return [];
    return [...sourceNames, normalize(entry._id)].flatMap(name => translations.get(name) ?? []);
}

function hasTranslation(hints, aliases) {
    return aliases?.some(name => hints.includes(name));
}

function originMatches(origins, uuid) {
    return origins.includes(uuid) || origins.includes(uuid.replace(".Item.", "."));
}

function book(source) {
    const name = normalize(source?.book).replaceAll(".", "");
    return ["phb", "player's handbook", "книга игрока"].includes(name) ? "phb" : name;
}

function sameCitation(left, right) {
    return valuesMatch(book(left), book(right)) && valuesMatch(left?.page, right?.page);
}

function sameSpell(left, right) {
    if (!valuesMatch(left.level, right.level) || !valuesMatch(left.school, right.school)) return false;
    const groups = [
        [left.activation?.type, right.activation?.type],
        [left.range?.units, right.range?.units],
        [left.duration?.units, right.duration?.units]
    ];
    if (groups.filter(([a, b]) => valuesMatch(a, b)).length < 2) return false;
    return [...groups,
        [left.range?.value, right.range?.value],
        [left.duration?.value, right.duration?.value],
        [left.target?.template?.type, right.target?.template?.type],
        [left.target?.template?.size, right.target?.template?.size],
        [left.target?.template?.width, right.target?.template?.width]
    ].every(([a, b]) => !normalize(a) || !normalize(b) || valuesMatch(a, b));
}

function advancementSource(item) {
    const rootId = item.flags?.dnd5e?.advancementOrigin?.split(".")[0];
    const root = item.system?.advancementRootItem ?? (rootId && item.actor?.items.get(rootId));
    return item.system?.sourceItem || (root && `${root.type}:${root.identifier}`);
}

function conflicts(item, candidate) {
    const left = item.system, right = candidate.system;
    if (["value", "subtype", "baseItem"].some(key =>
        left.type?.[key] && right.type?.[key] && !valuesMatch(left.type[key], right.type[key]))) return true;
    const source = candidate.flags?.cat?.automation?.sourceType || advancementSource(candidate);
    const origin = advancementSource(item);
    if (source && origin && !valuesMatch(source, origin)) return true;
    return false;
}

function corroborates(item, candidate, translated) {
    const left = item.system, right = candidate.system;
    if (item.type === "spell") return sameSpell(left, right);
    if (conflicts(item, candidate)) return false;
    if (sameCitation(left.source, right.source)) return true;
    if (translated && valuesMatch(left.description?.value, right.description?.value)) return true;
    if (item.type === "feat") return valuesMatch(advancementSource(item),
        candidate.flags?.cat?.automation?.sourceType || advancementSource(candidate));
    return valuesMatch(left.type?.baseItem, right.type?.baseItem);
}

export function supportsCpr(version) {
    const major = /^(\d+)\./.exec(version ?? "")?.[1];
    return Number(major) >= 2;
}

function sourcePack(pack, cprSupported) {
    if (pack.documentName !== "Item") return false;
    const {collection, metadata} = pack;
    if (collection.startsWith("dnd5e.")) return metadata.flags?.dnd5e?.rulesVersion === "legacy";
    return cprSupported && /^chris-premades\.CPR.+2014$/.test(collection);
}

function legacyEntry(entry, pack) {
    const rules = storedRules(entry);
    if (rules) return rules === "2014";
    return pack.collection.startsWith("dnd5e.") || pack.collection.endsWith("2014");
}

export async function readLegacyCatalog(packs, actor, cprVersion, loadTranslation) {
    const items = [...actor.items.values()].filter(item => itemTypes.has(item.type));
    if (!items.length) return {entries: [], incomplete: false};
    const searches = items.map(item => ({
        type: item.type, current: identifier(item), hints: itemHints(item), origins: itemOrigins(item)
    }));
    const cprSupported = supportsCpr(cprVersion);
    const hasRussianNames = searches.some(({hints}) => hints.some(name => /\p{Script=Cyrillic}/u.test(name)));
    const missingTranslations = [];
    const results = await Promise.allSettled([...packs].filter(pack => sourcePack(pack, cprSupported)).map(async pack => {
        // D&D 5e already indexes system.source as a whole. Adding
        // system.source.rules breaks Foundry's server-side projection.
        const index = await pack.getIndex();
        const wantsTranslation = isCpr(pack.collection) && hasRussianNames;
        const translation = wantsTranslation ? await loadTranslation?.(pack.collection) : undefined;
        if (wantsTranslation && !translation?.entries) missingTranslations.push(pack.collection);
        const translations = translationNames(translation);
        const uuidFor = id => `Compendium.${pack.collection}.Item.${id}`;
        const candidates = new Map();
        for (const entry of index.values()) {
            const aliases = aliasesFor(entry, translations);
            if (searches.some(search => search.type === entry.type
                && (search.current && search.current === identifier(entry) || nameMatches(search.hints, entry)
                    || hasTranslation(search.hints, aliases) || originMatches(search.origins, uuidFor(entry._id))))) {
                candidates.set(entry._id, entry);
            }
        }
        if (!candidates.size) return [];
        const documents = await pack.getDocuments({_id__in: [...candidates.keys()]});
        return documents.flatMap(document => {
            const entry = document.toObject();
            if (!legacyEntry(entry, pack) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identifier(entry) ?? "")) return [];
            // Babele can expose the original name on the index even when it's absent on the document.
            const sourceNames = [...new Set([...names(entry), ...names(candidates.get(entry._id) ?? {})])];
            const aliases = aliasesFor(entry, translations, sourceNames);
            return [{...entry, sourceNames, aliases, uuid: uuidFor(entry._id), pack: pack.collection}];
        });
    }));
    const entries = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
    entries.sort((a, b) => Number(isCpr(b.pack)) - Number(isCpr(a.pack)));
    return {entries, missingTranslations: missingTranslations.sort(), incomplete: results.some(result => result.status === "rejected")};
}

export function automationCount(item, lookup) {
    if (!lookup) return null;
    try {
        const matches = lookup(item);
        return Array.isArray(matches) ? matches.length : null;
    } catch {
        return null;
    }
}

export function scanActor(actor, catalog, lookup) {
    return [...actor.items.values()].filter(item => itemTypes.has(item.type))
        .map(item => {
            const current = identifier(item) ?? "";
            const row = {id: item.id, name: item.name, current, status: "unknown", automations: automationCount(item, lookup)};
            const cpr = catalog.entries.find(entry => isCpr(entry.pack) && entry.type === item.type && identifier(entry) === current);
            if (cpr) row.cpr = cpr.pack;
            const rules = storedRules(item);
            if (rules && rules !== "2014") return {...row, status: "edition"};
            const origins = itemOrigins(item);
            const fromOrigin = catalog.entries.filter(entry => entry.type === item.type
                && originMatches(origins, entry.uuid)
                && (item.type !== "spell" || sameSpell(item.system, entry.system)));
            if (new Set(fromOrigin.map(identifier)).size > 1 || fromOrigin.some(entry => conflicts(item, entry))) return {...row, status: "ambiguous"};
            if (fromOrigin.length) return matched(row, fromOrigin[0]);
            if (rules !== "2014") return {...row, status: "unverifiedEdition"};

            const hints = itemHints(item);
            const candidates = catalog.entries.filter(entry => entry.type === item.type
                && (nameMatches(hints, entry) || hasTranslation(hints, entry.aliases) || identifier(entry) === current));
            const matches = candidates.filter(entry => identifier(entry) === current
                || corroborates(item, entry, hasTranslation(hints, entry.aliases)));
            const ids = new Set(matches.map(identifier));
            if (ids.size > 1) return {...row, status: "ambiguous"};
            if (matches.length) {
                const match = matched(row, matches[0]);
                return catalog.incomplete && match.status === "match" ? {...row, status: "incomplete"} : match;
            }
            const aliases = candidates.filter(entry => hasTranslation(hints, entry.aliases));
            if (new Set(aliases.map(identifier)).size > 1) return {...row, status: "ambiguous"};
            return candidates.length ? {...row, status: "unverified"} : row;
        });
}

function matched(row, entry) {
    const proposed = identifier(entry);
    return {...row, proposed, source: entry.pack, status: proposed === row.current ? "correct" : "match"};
}

export async function confirmIdentifierUpdates({preview, selected, confirm, reload, canEdit}) {
    const requested = preview.filter(row => row.status === "match" && selected.has(row.id));
    if (!requested.length || !canEdit() || await confirm(requested.length) !== true || !canEdit()) return "cancelled";
    return updateIdentifiers(requested, await reload(), canEdit);
}

async function updateIdentifiers(requested, {actor, rows}, canEdit) {
    if (!actor || !canEdit(actor)) return "stale";
    const fresh = new Map(rows.filter(row => row.status === "match").map(row => [row.id, row]));
    const unchanged = requested.every(({id, name, current, proposed, source}) => {
        const row = fresh.get(id);
        return row?.name === name && row.current === current && row.proposed === proposed && row.source === source;
    });
    if (!unchanged) return "stale";
    const written = await actor.updateEmbeddedDocuments("Item", requested.map(row => ({
        _id: row.id, "system.identifier": row.proposed
    })));
    const ids = Array.isArray(written) ? new Set(written.map(item => item.id)) : null;
    const failed = requested.filter(row => (ids && !ids.has(row.id)) ||
        identifier(actor.items?.get(row.id) ?? {}) !== row.proposed);
    return failed.length ? {failed: failed.map(row => row.name ?? row.id)} : "updated";
}

export function sceneActors(scene, canEdit) {
    const actors = new Map();
    for (const token of scene.tokens.values()) {
        const actor = token.actor;
        if (!actor || !["character", "npc"].includes(actor.type) || !canEdit(actor)) continue;
        if (!actors.has(actor.uuid)) actors.set(actor.uuid, actor);
    }
    return actors;
}

export async function confirmSceneUpdates({preview, selected, confirm, reload, canEdit, resolve}) {
    const requested = preview.filter(row => row.status === "match" && selected.has(row.key));
    if (!requested.length || !canEdit() || await confirm(requested.length) !== true || !canEdit()) return "cancelled";
    const fresh = await reload();
    const groups = new Map();
    for (const row of requested) {
        if (!groups.has(row.owner)) groups.set(row.owner, []);
        groups.get(row.owner).push(row);
    }
    const failed = [];
    for (const [uuid, rows] of groups) {
        const actor = resolve(uuid);
        const names = rows.map(row => row.ownerName + " — " + row.name);
        if (!actor || !canEdit(actor) || !fresh.actors?.has(uuid)) {
            failed.push(...names);
            continue;
        }
        try {
            const result = await updateIdentifiers(rows, {
                actor, rows: scanActor(actor, fresh.catalog)
            }, canEdit);
            if (result.failed) failed.push(...result.failed.map(name => actor.name + " — " + name));
            else if (result !== "updated") failed.push(...names);
        } catch (error) {
            console.error("CAT ID Fixer", uuid, error);
            failed.push(...names);
        }
    }
    return failed.length ? {failed} : "updated";
}
