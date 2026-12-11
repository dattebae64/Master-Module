import test from "node:test";
import assert from "node:assert/strict";
import {applySettings, collectProfile, compendiumBackupProfile, planImport, readProfile} from "../scripts/world-settings/profiles.js";
import {activateProfileModules, planModuleActivation} from "../scripts/world-settings/modules.js";
import {applyCompendiumLayout, planCompendiumLayout} from "../scripts/world-settings/compendiums.js";

function setup() {
    const settings = new Map();
    const values = new Map();
    const writes = [];
    globalThis.game = {
        world: {id: "audit", title: "Test"}, system: {id: "dnd5e"}, version: "14", modules: new Map(),
        user: {id: "gm", can: () => true},
        settings: {
            settings,
            get: (namespace, key) => values.get(`${namespace}.${key}`),
            async set(namespace, key, value) {
                const id = `${namespace}.${key}`;
                writes.push(id);
                values.set(id, value);
            }
        }
    };
    return {
        values, writes,
        register(id, value, type) {
            const [namespace, key] = id.split(".");
            settings.set(id, {namespace, key, type, scope: "world"});
            values.set(id, value);
        }
    };
}

test("runtime state stays out of exports and imports of older profiles", async () => {
    const {register, writes} = setup();
    register("core.time", 100, Number);
    register("core.worldTime", 100, Number);
    register("master-module.feywildTime", {}, Object);
    register("master-module.planarEffectsWorldRules", {arcadiaStarted: 10}, Object);
    register("master-module.planarEffectsRestBefore", "normal", String);
    register("master-module.planarEffectsReset", "current", String);
    register("master-module.planarEffectsRollModes", {}, Object);
    register("master-module.planarEffectsScope", "scene", String);
    const exported = collectProfile().profile;
    assert.deepEqual(exported.settings.map(({key}) => key), ["planarEffectsRollModes", "planarEffectsScope"]);
    const settings = [...game.settings.settings.values()].slice(0, 6).map(({namespace, key, scope}) =>
        ({namespace, key, scope, value: null}));
    const old = readProfile(JSON.stringify({...exported, settings}));
    const plan = planImport(old);
    assert.deepEqual(plan.changes, []);
    assert.deepEqual(plan.skipped.map(({reason}) => reason), Array(6).fill("excluded"));
    await applySettings(old.settings, () => assert.fail("A backup should not exist for a skipped import"));
    assert.deepEqual(writes, []);
});

test("World Settings stages a complete rollback copy and defers the CPR reload", async () => {
    const {register, writes} = setup();
    register("ru-ru.translateCPR", true, Boolean);
    register("master-module.showPlanes", true, Boolean);
    const selected = collectProfile().profile.settings.map(entry => ({...entry, value: false}));
    await assert.rejects(applySettings(selected, () => { throw new Error("storage full"); }), /storage full/);
    assert.deepEqual(writes, []);
    let copy;
    const result = await applySettings(selected, backup => {
        assert.deepEqual(writes, []);
        copy = readProfile(JSON.stringify(backup));
    });
    assert.equal(result.applied, 2);
    assert.deepEqual(writes, ["master-module.showPlanes", "ru-ru.translateCPR"]);
    assert.deepEqual(planImport(copy).changes.map(({incoming}) => incoming), [true, true]);
});

test("A template activates compatible installed modules, then imports their settings after reload", async () => {
    const {register, values, writes} = setup();
    game.user.isGM = true;
    register("core.moduleConfiguration", {"master-module": true, unrelated: true}, Object);
    globalThis.CONST = {PACKAGE_AVAILABILITY_CODES: {VERIFIED: 1, REQUIRES_CORE_UPGRADE_STABLE: 8}};
    globalThis.foundry = {packages: {Module: {testDependencyCompatibility: ({minimum}, pkg) => pkg.version >= minimum}}};
    const add = (id, properties = {}) => game.modules.set(id, {id, availability: 1, ...properties});
    add("loot", {relationships: {requires: [{id: "library"}]}});
    add("library");
    add("future", {availability: 8});
    add("addon", {relationships: {requires: [{id: "future"}]}});
    add("other-system", {relationships: {systems: [{id: "pf2e"}]}});
    const profile = readProfile(JSON.stringify({
        format: "master-world", version: 1, source: {system: "dnd5e"},
        modules: ["loot", "library", "future", "addon", "other-system", "missing"],
        settings: [{namespace: "loot", key: "quantity", scope: "world", value: 8}]
    }));
    assert.deepEqual(planModuleActivation(profile), {enable: ["loot", "library"], blocked: ["future", "addon", "other-system"]});
    assert.deepEqual(planImport(profile).missing, ["missing"]);
    assert.equal(planImport(profile).changes.length, 0);
    await assert.rejects(activateProfileModules(profile, () => { throw new Error("storage"); }), /storage/);
    assert.deepEqual(writes, []);
    assert.equal(await activateProfileModules(profile, () => assert.deepEqual(writes, [])), true);
    assert.deepEqual(values.get("core.moduleConfiguration"), {"master-module": true, unrelated: true, loot: true, library: true});
    register("loot.quantity", 2, Number);
    await applySettings(planImport(profile).changes, backup => assert.equal(backup.settings[0].value, 2));
    assert.equal(values.get("loot.quantity"), 8);
    game.user.isGM = false;
    assert.equal(await activateProfileModules(profile, () => assert.fail()), false);
});

const folderID = number => String(number).padStart(16, "0");

function setupCompendiums(configuration) {
    const state = setup();
    const {register, values} = state;
    game.user.isGM = true;
    game.folders = new Map();
    game.packs = new Map();
    game.packs.folders = new Map();
    register("core.compendiumConfiguration", configuration, Object);
    const currentPack = collection => values.get("core.compendiumConfiguration")[collection] ?? {};
    const addFolder = (number, name, {parent = null, type = "Compendium", packageFolder = false} = {}) => {
        const id = folderID(number);
        const data = {folder: parent, name, color: "#123456", sorting: "m", sort: 200};
        const folder = {id, type, toObject: () => data};
        (packageFolder ? game.packs.folders : game.folders).set(id, folder);
        return folder;
    };
    const addPack = (collection, defaultFolder = null) => game.packs.set(collection, {
        collection,
        get folder() {
            const stored = currentPack(collection);
            const id = Object.hasOwn(stored, "folder") ? stored.folder : defaultFolder;
            return game.folders.get(id) ?? game.packs.folders.get(id) ?? null;
        },
        get sort() { return currentPack(collection).sort ?? 0; }
    });
    const created = [];
    globalThis.foundry = {utils: {randomID: () => folderID(999)}};
    globalThis.CONFIG = {Folder: {documentClass: {
        async createDocuments(entries, options) {
            assert.equal(options.keepId, true);
            for (const data of entries) {
                assert.equal(data.type, "Compendium");
                assert.ok(data.folder === null || game.folders.has(data.folder) || game.packs.folders.has(data.folder));
                assert.ok(!game.folders.has(data._id));
            }
            return entries.map(data => {
                created.push(data);
                const folder = {id: data._id, type: data.type, toObject: () => data};
                game.folders.set(folder.id, folder);
                return folder;
            });
        }
    }}};
    return {...state, addFolder, addPack, created};
}

test("World Settings exports one combined profile or separate module and settings files", () => {
    const {register, addFolder, addPack} = setupCompendiums({"loot.gear": {sort: 42, locked: true}});
    register("loot.quantity", 8, Number);
    game.modules.set("loot", {id: "loot", active: true});
    game.modules.set("spells", {id: "spells", active: false});
    addFolder(1, "Reference", {packageFolder: true});
    addFolder(2, "Gear", {parent: folderID(1)});
    addPack("loot.gear", folderID(2));
    addPack("loot.at-root");
    const clipboard = kind => readProfile(JSON.stringify(collectProfile(kind).profile));
    const combined = clipboard("template");
    const moduleOnly = clipboard("modules");
    const settingsOnly = clipboard("settings");
    assert.deepEqual(combined.modules, ["loot"]);
    assert.deepEqual(combined.settings.map(({key}) => key), ["quantity"]);
    assert.deepEqual(combined.compendiumLayout.packs, [{id: "loot.gear", folder: folderID(2), sort: 42}]);
    assert.deepEqual(combined.compendiumLayout.folders.map(({name}) => name).sort(), ["Gear", "Reference"]);
    assert.deepEqual(moduleOnly.modules, combined.modules);
    assert.deepEqual(moduleOnly.settings, []);
    assert.equal(moduleOnly.compendiumLayout, undefined);
    assert.deepEqual(settingsOnly.modules, []);
    assert.deepEqual(settingsOnly.settings, combined.settings);
    assert.deepEqual(settingsOnly.compendiumLayout, combined.compendiumLayout);
    assert.equal(clipboard("selection").compendiumLayout, undefined);
});

test("Importing old settings preserves compendium folders even when the file contains empty or foreign placements", async () => {
    const original = {"loot.gear": {folder: folderID(6), sort: 8}, "world.private": {folder: folderID(7), locked: true}};
    const {addFolder, addPack, register, writes, values} = setupCompendiums(original);
    addFolder(6, "Local Gear");
    addFolder(7, "GM Only");
    addFolder(9, "Local Spells");
    addPack("loot.gear");
    addPack("world.private");
    addPack("loot.spells");
    register("loot.quantity", 2, Number);
    const profile = readProfile(JSON.stringify({format: "master-world", version: 1, settings: [
        {namespace: "core", key: "compendiumConfiguration", scope: "world", value: {
            "loot.gear": {folder: null}, "loot.spells": {folder: folderID(9)}, "foreign.items": {folder: folderID(10)}
        }},
        {namespace: "loot", key: "quantity", scope: "world", value: 8}
    ]}));
    assert.deepEqual(planImport(profile).skipped, [{id: "core.compendiumConfiguration", reason: "compendiumDirectory"}]);
    await applySettings(profile.settings, backup => assert.equal(backup.settings.length, 1));
    assert.deepEqual(writes, ["loot.quantity"]);
    assert.deepEqual(values.get("core.compendiumConfiguration"), original);
    assert.deepEqual(planCompendiumLayout(profile).placements.map(({id}) => id), ["loot.spells"]);
    assert.deepEqual(planCompendiumLayout(profile).skipped, [{id: "foreign.items", reason: "missingCompendiumFolder"}]);
});

test("Compendium layout reuses matching folders, creates nested paths and backs up only the affected packs", async () => {
    const origin = setupCompendiums({"loot.gear": {sort: 42}});
    origin.addFolder(1, "Reference");
    origin.addFolder(2, "Gear", {parent: folderID(1)});
    origin.addFolder(3, "Special", {parent: folderID(2)});
    origin.addFolder(4, "Missing");
    origin.addPack("loot.gear", folderID(3));
    origin.addPack("other.pack", folderID(4));
    const profile = readProfile(JSON.stringify(collectProfile("settings").profile));

    const unrelated = {folder: folderID(7), sort: 10, locked: false};
    const target = setupCompendiums({"loot.gear": {folder: null, sort: 5, locked: true}, "world.private": unrelated});
    target.addFolder(6, "Reference", {packageFolder: true});
    target.addFolder(7, "GM Folder");
    target.addFolder(2, "An actor folder with the same ID", {type: "Actor"});
    target.addPack("loot.gear");
    target.addPack("world.private");
    assert.deepEqual(planCompendiumLayout(profile).placements[0].path, ["Reference", "Gear", "Special"]);
    await assert.rejects(applyCompendiumLayout(profile, () => { throw new Error("storage"); }), /storage/);
    assert.deepEqual(target.created, []);
    let backup;
    const result = await applyCompendiumLayout(profile, prior => {
        backup = readProfile(JSON.stringify(compendiumBackupProfile(prior)));
    });
    assert.deepEqual(result, {folders: 2, packs: 1, skipped: [{id: "other.pack", reason: "missingCompendium"}]});
    assert.deepEqual(target.created.map(({_id, folder}) => [_id, folder]), [
        [folderID(999), folderID(6)], [folderID(3), folderID(999)]
    ]);
    assert.deepEqual(target.values.get("core.compendiumConfiguration"), {
        "loot.gear": {folder: folderID(3), sort: 42, locked: true}, "world.private": unrelated
    });
    assert.deepEqual(planCompendiumLayout(profile).placements, []);
    await applyCompendiumLayout(backup, () => {});
    assert.deepEqual(target.values.get("core.compendiumConfiguration")["loot.gear"], {folder: null, sort: 5, locked: true});
    assert.equal(target.created.length, 2);
});

test("Ambiguous compendium folders are skipped and a failed folder creation leaves memberships in place", async () => {
    const origin = setupCompendiums({});
    origin.addFolder(1, "Reference");
    origin.addFolder(2, "Gear", {parent: folderID(1)});
    origin.addPack("loot.gear", folderID(2));
    const profile = readProfile(JSON.stringify(collectProfile("settings").profile));
    const target = setupCompendiums({});
    target.addFolder(3, "Reference");
    target.addFolder(4, "Reference");
    target.addPack("loot.gear");
    assert.deepEqual(planCompendiumLayout(profile).skipped, [{id: "loot.gear", reason: "ambiguousCompendiumFolder"}]);
    assert.deepEqual(await applyCompendiumLayout(profile, () => assert.fail()), {
        folders: 0, packs: 0, skipped: [{id: "loot.gear", reason: "ambiguousCompendiumFolder"}]
    });
    game.folders.delete(folderID(4));
    const createDocuments = CONFIG.Folder.documentClass.createDocuments;
    CONFIG.Folder.documentClass.createDocuments = async () => [];
    await assert.rejects(applyCompendiumLayout(profile, () => {}), /did not create/);
    assert.deepEqual(target.writes, []);
    CONFIG.Folder.documentClass.createDocuments = createDocuments;
    assert.equal((await applyCompendiumLayout(profile, () => {})).packs, 1);
    assert.equal(target.created.length, 1);
});
