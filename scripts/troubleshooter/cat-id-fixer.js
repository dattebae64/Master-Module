const itemTypes = new Set(["spell", "feat", "weapon", "equipment", "consumable", "tool", "loot", "container"]);
const fields = [
    "type", "system.identifier", "system.source.rules", "system.source.book", "system.source.page",
    "system.type.value", "system.type.subtype", "system.type.baseItem",
    "system.level", "system.school", "system.range.units", "system.range.value",
    "system.duration.units", "system.duration.value", "system.activation.type",
    "system.target.template.type", "system.target.template.size", "system.target.template.width",
    "flags.cat.automation.sourceType", "flags.babele.originalName", "originalName"
];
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
const identifier = item => item._source?.system?.identifier ?? item.system?.identifier;

function names(item) {
    return [item.name, item.originalName, item.flags?.babele?.originalName].flatMap(value =>
        normalize(value).split(/\s*\/\s*/).filter(Boolean));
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

function corroborates(item, candidate) {
    const left = item.system, right = candidate.system;
    if (item.type === "spell") return sameSpell(left, right);
    if (["value", "subtype", "baseItem"].some(key =>
        left.type?.[key] && right.type?.[key] && !valuesMatch(left.type[key], right.type[key]))) return false;
    const source = candidate.flags?.cat?.automation?.sourceType;
    const origin = advancementSource(item);
    if (source && origin && source !== origin) return false;
    if (sameCitation(left.source, right.source)) return true;
    if (item.type === "feat") return valuesMatch(origin, source);
    return valuesMatch(left.type?.baseItem, right.type?.baseItem);
}

function sourcePack(pack) {
    if (pack.documentName !== "Item") return false;
    const {collection, metadata} = pack;
    if (collection.startsWith("dnd5e.")) return metadata.flags?.dnd5e?.rulesVersion === "legacy";
    // Older CPR packs mixed item sources. Each entry in those packs must declare its own rules.
    return /^chris-premades\.CPR/i.test(collection) && !/(?:2024|Summons|Samples?|AutomationItems)$/i.test(collection)
        && !/Sample/i.test(collection);
}

function legacyEntry(entry, pack) {
    const rules = storedRules(entry);
    if (rules) return rules === "2014";
    return pack.collection.startsWith("dnd5e.") || pack.collection.endsWith("2014");
}

export async function readLegacyCatalog(packs) {
    const results = await Promise.allSettled([...packs].filter(sourcePack).map(async pack => {
        const index = await pack.getIndex({fields});
        return [...index.values()].filter(entry => itemTypes.has(entry.type) && legacyEntry(entry, pack)
            && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identifier(entry) ?? "")).map(entry => ({
            ...entry, uuid: `Compendium.${pack.collection}.Item.${entry._id}`,
            pack: pack.collection
        }));
    }));
    return {
        entries: results.flatMap(result => result.status === "fulfilled" ? result.value : []),
        incomplete: results.some(result => result.status === "rejected")
    };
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
    return [...actor.items.values()].filter(item => itemTypes.has(item.type) && typeof identifier(item) === "string")
        .map(item => {
            const current = identifier(item);
            const row = {id: item.id, name: item.name, current, status: "unknown", automations: automationCount(item, lookup)};
            const rules = storedRules(item);
            if (rules && rules !== "2014") return {...row, status: "edition"};
            const origins = itemOrigins(item);
            const originMatches = catalog.entries.filter(entry => entry.type === item.type
                && (origins.includes(entry.uuid) || origins.includes(entry.uuid.replace(".Item.", ".")))
                && (item.type !== "spell" || sameSpell(item.system, entry.system)));
            if (new Set(originMatches.map(identifier)).size > 1) return {...row, status: "ambiguous"};
            if (originMatches.length) return matched(row, originMatches[0]);
            if (rules !== "2014") return {...row, status: "unverifiedEdition"};

            const hints = names(item);
            if (item.type === "spell") hints.push(...hints.map(name => spellAliases.get(name)).filter(Boolean));
            const candidates = catalog.entries.filter(entry => entry.type === item.type
                && names(entry).some(name => hints.includes(name)));
            const matches = candidates.filter(entry => corroborates(item, entry) || identifier(entry) === current);
            const ids = new Set(matches.map(identifier));
            if (ids.size > 1) return {...row, status: "ambiguous"};
            if (matches.length) {
                const match = matched(row, matches[0]);
                return catalog.incomplete && match.status === "match" ? {...row, status: "incomplete"} : match;
            }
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
    const {actor, rows} = await reload();
    if (!actor || !canEdit(actor)) return "stale";
    const fresh = new Map(rows.filter(row => row.status === "match").map(row => [row.id, row]));
    const unchanged = requested.every(({id, name, current, proposed, source}) => {
        const row = fresh.get(id);
        return row?.name === name && row.current === current && row.proposed === proposed && row.source === source;
    });
    if (!unchanged) return "stale";
    await actor.updateEmbeddedDocuments("Item", requested.map(row => ({
        _id: row.id, "system.identifier": row.proposed
    })));
    return "updated";
}
