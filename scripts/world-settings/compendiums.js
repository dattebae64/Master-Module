export const compendiumSetting = "compendiumConfiguration";

const folderType = "Compendium";
const folderId = /^[a-z\d]{16}$/i;
const packId = /^[a-z\d_-]+\.[a-z\d_.-]+$/i;
const folderColor = /^#[a-f\d]{6}$/i;
const packSort = value => Number.isSafeInteger(value) && value >= 0;
const config = () => game.settings.get("core", compendiumSetting) ?? {};
const folderKey = (folder, name) => JSON.stringify([folder, name]);

export function canManageCompendiums() {
    return game.user.isGM && game.user.can("SETTINGS_MODIFY");
}

function directoryFolders() {
    const byId = new Map();
    for (const documents of [game.folders, game.packs?.folders]) {
        for (const folder of documents?.values() ?? []) {
            if (folder.type !== folderType || !folderId.test(folder.id)) continue;
            const source = folder.toObject();
            byId.set(folder.id, {
                id: folder.id, name: source.name, parent: source.folder ?? null,
                sorting: source.sorting === "m" ? "m" : "a",
                sort: Number.isSafeInteger(source.sort) ? source.sort : 0,
                color: folderColor.test(source.color) ? source.color : null
            });
        }
    }
    return byId;
}

function packPlacement(pack) {
    return {id: pack.collection, folder: pack.folder?.id ?? null, sort: packSort(pack.sort) ? pack.sort : 0};
}

function layoutWithParents(packs, directory) {
    const folders = new Map();
    const included = [];
    for (const pack of packs) {
        const path = new Map();
        let parent = pack.folder;
        while (parent !== null && !folders.has(parent) && !path.has(parent) && directory.has(parent)) {
            const folder = directory.get(parent);
            path.set(parent, folder);
            parent = folder.parent;
        }
        if (parent !== null && !folders.has(parent)) continue;
        for (const [id, folder] of path) folders.set(id, folder);
        included.push(pack);
    }
    return {folders: [...folders.values()], packs: included};
}

export function collectCompendiumLayout() {
    const packs = Array.from(game.packs?.values() ?? [], packPlacement).filter(pack => pack.folder && packId.test(pack.id));
    return layoutWithParents(packs, directoryFolders());
}

// A backup from an older exporter can still restore memberships whose folder IDs exist in this world.
function legacyPackPlacements(profile) {
    const setting = profile.settings.find(entry => entry.namespace === "core" && entry.key === compendiumSetting);
    return Object.entries(setting?.value ?? {}).flatMap(([id, entry]) =>
        packId.test(id) && typeof entry?.folder === "string" && folderId.test(entry.folder)
            ? [{id, folder: entry.folder, ...(packSort(entry.sort) ? {sort: entry.sort} : {})}] : []);
}

export function readCompendiumLayout(layout) {
    if (!Array.isArray(layout?.folders) || !Array.isArray(layout?.packs)) throw new Error("invalidFile");
    const directory = new Map();
    for (const folder of layout.folders) {
        if (typeof folder?.id !== "string" || !folderId.test(folder.id) || directory.has(folder.id)
            || typeof folder.name !== "string" || !folder.name.trim()
            || (folder.parent !== null && (typeof folder.parent !== "string" || !folderId.test(folder.parent)))
            || !["a", "m"].includes(folder.sorting) || !Number.isSafeInteger(folder.sort)
            || (folder.color !== null && (typeof folder.color !== "string" || !folderColor.test(folder.color)))) {
            throw new Error("invalidFile");
        }
        const {id, name, parent, sorting, sort, color} = folder;
        directory.set(id, {id, name, parent, sorting, sort, color});
    }
    const ids = new Set();
    const packs = layout.packs.map(pack => {
        if (typeof pack?.id !== "string" || !packId.test(pack.id) || ids.has(pack.id)
            || (pack.folder !== null && !directory.has(pack.folder))
            || (pack.sort !== undefined && !packSort(pack.sort))) throw new Error("invalidFile");
        ids.add(pack.id);
        const {id, folder, sort} = pack;
        return {id, folder, ...(sort === undefined ? {} : {sort})};
    });
    const referenced = layoutWithParents(packs, directory);
    if (referenced.packs.length !== packs.length) throw new Error("invalidFile");
    return referenced;
}

export function planCompendiumLayout(profile) {
    if (!canManageCompendiums()) return;
    const legacy = profile.compendiumLayout ? [] : legacyPackPlacements(profile);
    if (!profile.compendiumLayout && !legacy.length) return;
    const directory = directoryFolders();
    const layout = profile.compendiumLayout ?? layoutWithParents(legacy, directory);
    const included = new Set(layout.packs);
    const skipped = legacy.filter(pack => !included.has(pack)).map(({id}) => ({id, reason: "missingCompendiumFolder"}));

    const folderMatches = new Map();
    for (const folder of directory.values()) {
        const key = folderKey(folder.parent, folder.name);
        if (!folderMatches.has(key)) folderMatches.set(key, []);
        folderMatches.get(key).push(folder.id);
    }
    const duplicates = new Map();
    for (const folder of layout.folders) {
        const key = folderKey(folder.parent, folder.name);
        duplicates.set(key, (duplicates.get(key) ?? 0) + 1);
    }
    const present = layout.packs.filter(({id}) => {
        if (game.packs?.has(id)) return true;
        skipped.push({id, reason: "missingCompendium"});
        return false;
    });
    const source = new Map(layout.folders.map(folder => [folder.id, folder]));
    const needed = layoutWithParents(present, source);
    const sorted = new Map();
    for (const folder of needed.folders) {
        const path = [];
        for (let cursor = folder; cursor && !sorted.has(cursor.id); cursor = source.get(cursor.parent)) path.push(cursor);
        for (const ancestor of path.reverse()) sorted.set(ancestor.id, ancestor);
    }

    const mapped = new Map([[null, null]]);
    const names = new Map([[null, []]]);
    const creates = [];
    const reserved = new Set();
    for (const folder of sorted.values()) {
        if (!mapped.has(folder.parent)) continue;
        const parent = mapped.get(folder.parent);
        names.set(folder.id, [...names.get(folder.parent), folder.name]);
        const matches = folderMatches.get(folderKey(parent, folder.name)) ?? [];
        if (matches.includes(folder.id)) {
            mapped.set(folder.id, folder.id);
        } else if (matches.length === 1 && duplicates.get(folderKey(folder.parent, folder.name)) === 1) {
            mapped.set(folder.id, matches[0]);
        } else if (!matches.length) {
            let id = folder.id;
            while (directory.has(id) || game.folders?.has(id) || reserved.has(id)) id = foundry.utils.randomID();
            mapped.set(folder.id, id);
            reserved.add(id);
            creates.push({_id: id, type: folderType, name: folder.name, folder: parent,
                color: folder.color, sorting: folder.sorting, sort: folder.sort});
        }
    }
    const placements = [];
    const prior = [];
    for (const entry of present) {
        if (!mapped.has(entry.folder)) {
            skipped.push({id: entry.id, reason: "ambiguousCompendiumFolder"});
            continue;
        }
        const folder = mapped.get(entry.folder);
        const previous = packPlacement(game.packs.get(entry.id));
        if (folder === previous.folder && (entry.sort === undefined || entry.sort === previous.sort)) continue;
        placements.push({id: entry.id, folder, path: names.get(entry.folder), sort: entry.sort});
        prior.push(previous);
    }
    return {creates, placements, prior: layoutWithParents(prior, directory), skipped};
}

export async function applyCompendiumLayout(profile, saveBackup) {
    const plan = planCompendiumLayout(profile);
    if (!plan?.placements.length) return {folders: 0, packs: 0, skipped: plan?.skipped ?? []};
    if (plan.prior.packs.length !== plan.placements.length) throw new Error("Cannot back up the current compendium placements");
    saveBackup(plan.prior);
    // Create each level after its parents. A failed creation never rewrites existing pack placements.
    let pending = plan.creates;
    const created = new Set();
    const newIds = new Set(pending.map(folder => folder._id));
    while (pending.length) {
        const next = pending.filter(folder => !newIds.has(folder.folder) || created.has(folder.folder));
        const documents = await CONFIG.Folder.documentClass.createDocuments(next, {keepId: true});
        if (documents?.length !== next.length) throw new Error("Foundry did not create all compendium folders");
        for (const folder of documents) created.add(folder.id);
        if (next.some(folder => !created.has(folder._id))) throw new Error("Foundry changed a compendium folder ID");
        pending = pending.filter(folder => !created.has(folder._id));
    }

    const directory = directoryFolders();
    if (plan.placements.some(({id, folder}) => !game.packs.has(id) || (folder !== null && !directory.has(folder)))) {
        throw new Error("The compendium directory changed during the import");
    }
    const current = config();
    const next = {...current};
    for (const {id, folder, sort} of plan.placements) {
        next[id] = {...current[id], folder, ...(sort === undefined ? {} : {sort})};
    }
    await game.settings.set("core", compendiumSetting, next);
    return {folders: created.size, packs: plan.placements.length, skipped: plan.skipped};
}
