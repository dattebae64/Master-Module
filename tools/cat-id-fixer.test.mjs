import assert from "node:assert/strict";
import test from "node:test";
import {confirmIdentifierUpdates, readLegacyCatalog, scanActor} from "../scripts/troubleshooter/cat-id-fixer.js";

const magic = {
    _id: "canonical-magic", name: "Magic Missile", type: "spell",
    system: {
        identifier: "magic-missile", source: {rules: "2014"}, level: 1, school: "evo",
        activation: {type: "action"}, range: {units: "ft", value: "120"}, duration: {units: "inst"}
    }
};
const wind = {
    _id: "canonical-wind", name: "Gust of Wind", type: "spell",
    system: {
        identifier: "gust-of-wind", source: {rules: "2014"}, level: 2, school: "evo",
        activation: {type: "action"}, range: {units: "self"}, duration: {units: "minute", value: "1"},
        target: {template: {type: "line", size: "60", width: "10"}}
    }
};

function localized(base, id, name, current) {
    return {...structuredClone(base), id, name, system: {...structuredClone(base.system), identifier: current}};
}

function pack(collection, entries, edition = "legacy") {
    return {collection, documentName: "Item", metadata: {flags: {dnd5e: {rulesVersion: edition}}},
        async getIndex({fields = []} = {}) {
            if (fields.some(field => field.startsWith("system.source."))) {
                throw new TypeError("Cannot use 'in' operator to search for 'rules' in 1");
            }
            return entries.map(({_id, name, type, system}) => ({_id, name, type, system: {identifier: system.identifier}}));
        },
        async getDocuments({_id__in}) {
            return entries.filter(entry => _id__in.includes(entry._id)).map(entry => ({toObject: () => structuredClone(entry)}));
        }
    };
}

function actorWith(...items) {
    const writes = [];
    const actor = {
        items: new Map(items.map(item => [item.id, item])),
        async updateEmbeddedDocuments(type, updates) {
            writes.push({type, updates});
            for (const update of updates) {
                const item = this.items.get(update._id);
                item.system.identifier = update["system.identifier"];
                if (item._source) item._source.system.identifier = item.system.identifier;
            }
        }
    };
    return {actor, writes};
}

test("the 2014 CPR record resolves Magic Missile and a CAT-style lookup finds it only after applying the ID", async () => {
    const item = localized(magic, "mm", "Волшебная стрела", "volshebnaya-strela");
    const correct = localized(magic, "correct", "Волшебная стрела / Magic Missile", "magic-missile");
    const {actor, writes} = actorWith(item, correct);
    const catalog = await readLegacyCatalog([pack("dnd5e.spells", [magic]), pack("chris-premades.CPRSpells2014", [magic, wind])], actor, "2.1.13");
    const lookup = entry => catalog.entries.filter(candidate => candidate.pack.startsWith("chris-premades.") && candidate.type === entry.type
        && candidate.system.source.rules === entry.system.source.rules
        && candidate.system.identifier === entry.system.identifier);
    const scan = () => scanActor(actor, catalog, lookup);
    const preview = scan();
    assert.deepEqual(preview.map(row => [row.current, row.proposed, row.status, row.automations]), [
        ["volshebnaya-strela", "magic-missile", "match", 0],
        ["magic-missile", "magic-missile", "correct", 1]
    ]);
    assert.equal(catalog.incomplete, false);
    assert.equal(preview[0].source, "chris-premades.CPRSpells2014");
    assert.equal(preview[0].cpr, undefined);
    assert.equal(preview[1].cpr, "chris-premades.CPRSpells2014");
    assert.equal(writes.length, 0);
    const result = await confirmIdentifierUpdates({
        preview, selected: new Set(["mm", "correct"]), confirm: async () => true, canEdit: () => true,
        reload: async () => ({actor, rows: scan()})
    });
    assert.equal(result, "updated");
    assert.deepEqual(writes, [{type: "Item", updates: [{_id: "mm", "system.identifier": "magic-missile"}]}]);
    assert.deepEqual(scan().map(row => [row.status, row.automations]), [["correct", 1], ["correct", 1]]);
    assert.equal(scan()[0].cpr, "chris-premades.CPRSpells2014");
});

test("Gust of Wind requires corroborating mechanics and a verified legacy edition", async () => {
    const modern = {...wind, system: {...wind.system, source: {rules: "2024"}}};
    const correctEdition = localized(wind, "legacy", "Сила ветра", "sila-vetra");
    const wrongEdition = localized(modern, "modern", "Сила ветра / Gust of Wind", "sila-vetra");
    const unknownEdition = localized(wind, "noedition", "Сила ветра / Gust of Wind", "sila-vetra");
    delete unknownEdition.system.source.rules;
    const wrongMechanics = localized(wind, "wrong", "Сила ветра/Gust of Wind", "sila-vetra");
    wrongMechanics.system.level = 3;
    const {actor} = actorWith(correctEdition, wrongEdition, unknownEdition, wrongMechanics);
    const catalog = await readLegacyCatalog([
        pack("dnd5e.spells", [wind]), pack("dnd5e.spells24", [modern], "modern"),
        pack("chris-premades.CPRSpells2024", [modern]), pack("chris-premades.CPRSpells2014", [modern])
    ], actor, "2.1.13");
    assert.equal(catalog.entries.length, 1);
    assert.deepEqual(scanActor(actor, catalog).map(row => [row.status, row.proposed, row.automations]), [
        ["match", "gust-of-wind", null], ["edition", undefined, null],
        ["unverifiedEdition", undefined, null], ["unverified", undefined, null]
    ]);
});

test("the scan leaves ambiguous and unknown entries unselected and cancellation writes nothing", async () => {
    const duplicate = {...magic, _id: "other", system: {...magic.system, identifier: "another-missile"}};
    const {actor, writes} = actorWith(
        localized(magic, "unknown", "Неизвестное заклинание", "neizvestnoe"),
        localized(magic, "ambiguous", "Волшебная стрела / Magic Missile", "volshebnaya-strela"),
        localized(wind, "wind", "Сила ветра", "sila-vetra")
    );
    const catalog = await readLegacyCatalog([pack("dnd5e.spells", [magic, duplicate, wind])], actor, "2.1.13");
    const preview = scanActor(actor, catalog);
    assert.deepEqual(preview.map(row => [row.status, row.proposed]), [
        ["unknown", undefined], ["ambiguous", undefined], ["match", "gust-of-wind"]
    ]);
    const result = await confirmIdentifierUpdates({
        preview, selected: new Set(["wind", "unknown", "ambiguous"]), canEdit: () => true,
        confirm: async count => { assert.equal(count, 1); return false; },
        reload: async () => assert.fail("Cancelled operation must not even reload")
    });
    assert.equal(result, "cancelled");
    assert.deepEqual(writes, []);
});

test("feature and equipment matches use provenance or structured evidence", async () => {
    const feature = {
        _id: "feature", name: "Second Wind", type: "feat",
        system: {identifier: "second-wind", source: {rules: "2014"}, type: {value: "class"}},
        flags: {cat: {automation: {sourceType: "class:fighter"}}}
    };
    const weapon = {
        _id: "weapon", name: "Longsword", type: "weapon",
        system: {identifier: "longsword", source: {rules: "2014"}, type: {value: "martialM", baseItem: "longsword"}}
    };
    const sword = localized(weapon, "sword", "Длинный меч", "dlinnyi-mech");
    sword._stats = {compendiumSource: "Compendium.dnd5e.items.Item.weapon"};
    const fighter = localized(feature, "fighter", "Второе дыхание / Second Wind", "vtoroe-dykhanie");
    fighter.system.sourceItem = "class:fighter";
    const rogue = localized(feature, "rogue", "Второе дыхание / Second Wind", "vtoroe-dykhanie");
    rogue.system.sourceItem = "class:rogue";
    const {actor} = actorWith(sword, fighter, rogue);
    const catalog = await readLegacyCatalog([pack("dnd5e.items", [weapon]),
        pack("chris-premades.CPRFeatures2014", [feature])], actor, "2.1.13");
    assert.deepEqual(scanActor(actor, catalog).map(row => [row.status, row.proposed]), [
        ["match", "longsword"], ["match", "second-wind"], ["unverified", undefined]
    ]);
});

test("Russian CPR names resolve blank IDs through the original 2014 compendium entry", async () => {
    const feature = {
        _id: "alchemist", name: "Alchemical Savant", type: "feat",
        system: {identifier: "alchemical-savant", source: {rules: "2014"}, type: {value: "class"},
            description: {value: "<p>Use your tools as a focus to improve a spell.</p>"}}
    };
    const sheet = localized(feature, "translated", "Ученый алхимик", undefined);
    // Foundry can expose a prepared value for an ID that isn't stored on the sheet.
    sheet.system.identifier = "uchenyi-alhimik";
    sheet._source = {system: {source: {rules: "2014"}}};
    const wrongEdition = localized(feature, "modern", "Учёный алхимик", undefined);
    wrongEdition.system.source.rules = "2024";
    const wrongKind = localized(feature, "wrong", "Учёный алхимик", undefined);
    wrongKind.system.type.value = "race";
    const homebrew = localized(feature, "homebrew", "Учёный алхимик", undefined);
    homebrew.system.sourceItem = "class:cleric";
    homebrew.system.description.value = "<p>A distinct feature in the homebrew class.</p>";
    const {actor, writes} = actorWith(sheet, wrongEdition, wrongKind, homebrew);
    const collection = "chris-premades.CPRFeatures2014";
    const cpr = pack(collection, [feature]);
    // The full document is already localized but the index still carries the Babele original name.
    feature.name = "Алхимическая эрудиция";
    cpr.getIndex = async () => [{_id: feature._id, type: feature.type, name: feature.name, originalName: "Alchemical Savant"}];
    const loadTranslation = async requested => {
        assert.equal(requested, collection);
        return {entries: {"Alchemical Savant": {name: "Учёный алхимик"}}};
    };
    const scan = async translation => scanActor(actor, await readLegacyCatalog([cpr], actor, "2.1.13", translation));
    const missing = await readLegacyCatalog([cpr], actor, "2.1.13");
    assert.deepEqual(missing.missingTranslations, [collection]);
    assert.equal(scanActor(actor, missing)[0].status, "unknown");
    const preview = await scan(loadTranslation);
    assert.deepEqual(preview.map(row => [row.current, row.status, row.proposed]), [
        ["", "match", "alchemical-savant"], ["", "edition", undefined],
        ["", "unverified", undefined], ["", "unverified", undefined]
    ]);
    assert.deepEqual(writes, []);
    assert.equal(await confirmIdentifierUpdates({
        preview, selected: new Set(actor.items.keys()), confirm: async count => count === 1,
        canEdit: () => true, reload: async () => ({actor, rows: await scan(loadTranslation)})
    }), "updated");
    assert.deepEqual(writes, [{type: "Item", updates: [{_id: "translated", "system.identifier": "alchemical-savant"}]}]);
    assert.equal((await scan(loadTranslation))[0].status, "correct");
});

test("a shared Russian CPR name leaves different canonical IDs ambiguous", async () => {
    const feature = {
        _id: "first", name: "First Feature", type: "feat",
        system: {identifier: "first-feature", source: {rules: "2014"}, type: {value: "class"}}
    };
    const second = localized(feature, "second", "Second Feature", "second-feature");
    second._id = "second";
    const item = localized(feature, "sheet", "Одинаковое название", undefined);
    const {actor} = actorWith(item);
    const translation = {entries: {
        "First Feature": {name: "Одинаковое название / First Feature"},
        "Second Feature": {name: "Одинаковое название / Second Feature"}
    }};
    const cpr = pack("chris-premades.CPRFeatures2014", [feature, second]);
    const catalog = await readLegacyCatalog([cpr], actor, "2.1.13", async () => translation);
    assert.equal(catalog.entries.length, 2);
    const [row] = scanActor(actor, catalog);
    assert.equal(row.status, "ambiguous");
    assert.equal(row.proposed, undefined);
});

test("a changed item after confirmation aborts the entire update", async () => {
    const item = localized(wind, "wind", "Сила ветра", "sila-vetra");
    const {actor, writes} = actorWith(item);
    const catalog = await readLegacyCatalog([pack("dnd5e.spells", [wind])], actor, "2.1.13");
    const result = await confirmIdentifierUpdates({
        preview: scanActor(actor, catalog), selected: new Set(["wind"]), canEdit: () => true,
        confirm: async () => { item.system.identifier = "changed-in-the-meantime"; return true; },
        reload: async () => ({actor, rows: scanActor(actor, catalog)})
    });
    assert.equal(result, "stale");
    assert.deepEqual(writes, []);
});

test("CPR 1.x is skipped even if it exposes a pack named for 2014", async () => {
    const cpr = pack("chris-premades.CPRSpells2014", [magic]);
    cpr.getIndex = () => assert.fail("CPR 1.x must not be read");
    const {actor} = actorWith(localized(magic, "mm", "Волшебная стрела", "volshebnaya-strela"));
    const catalog = await readLegacyCatalog([cpr, pack("dnd5e.spells", [magic])], actor, "1.5.55");
    assert.equal(catalog.incomplete, false);
    assert.equal(scanActor(actor, catalog)[0].source, "dnd5e.spells");
});

test("Scene navigation scans the clicked scene, deduplicates linked actors and confirms once", async () => {
    const hooks = new Map();
    const make = uuid => {
        const {actor, writes} = actorWith(localized(magic, "same", "Волшебная стрела", "volshebnaya-strela"));
        return Object.assign(actor, {uuid, name: "Mage", type: "npc", writes, canUserModify: () => true});
    };
    const a = make("Actor.a"), b = make("Scene.s.Token.b.Actor.a"), c = make("Scene.s.Token.c.Actor.a");
    const scene = {id: "s", uuid: "Scene.s", name: "Test", tokens: [{actor: a}, {actor: a}, {actor: b}, {actor: c}, {}]};
    let app, accepted = false, prompts = 0;
    class App {
        constructor() { app = this; }
        element = {querySelectorAll: selector => selector.includes(":checked")
            ? this.preview.rows.map(row => ({value: row.key})) : []};
        async render() { this.rendered = true; this.context = await this._prepareContext(); }
        bringToFront() {}
    }
    globalThis.Hooks = {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)};
    globalThis.foundry = {applications: {api: {ApplicationV2: App, HandlebarsApplicationMixin: base => base,
        DialogV2: {confirm: () => { prompts++; return accepted; }}}}, utils: {escapeHTML: s => s}};
    globalThis.game = {system: {id: "dnd5e"}, user: {isGM: true}, scenes: new Map([["s", scene]]),
        modules: new Map(), packs: [pack("dnd5e.spells", [magic])],
        settings: {get: (_, key) => key === "rulesVersion" ? "legacy" : {}, registerMenu() {}},
        i18n: {localize: key => key, format: key => key}};
    globalThis.ui = {notifications: {info() {}, warn() {}, error: assert.fail}};
    await import("../scripts/troubleshooter/app.js");
    hooks.get("setup")();
    const options = [];
    const menu = hooks.get("getSceneNavigationContext");
    game.user.isGM = false;
    menu(null, options);
    assert.equal(options.length, 0);
    game.user.isGM = true;
    menu(null, options);
    await options[0].callback({dataset: {sceneId: "s"}});
    assert.equal(app.context.sceneName, "Test");
    assert.equal(new Set(app.context.rows.map(row => row.key)).size, 3);
    await app.apply();
    assert.deepEqual([a,b,c].map(actor => actor.writes.length), [0,0,0]);
    accepted = true;
    c.items.get("same").system.identifier = "changed";
    await app.apply();
    assert.equal(prompts, 2);
    assert.deepEqual(app.context.rows.map(row => row.owner), [c.uuid]);
    c.items.get("same").system.identifier = "magic-missile";
    await app.scan();
    assert.deepEqual(app.context.rows, []);
    assert.equal(app.context.hasMatches, false);
    assert.deepEqual([a,b,c].map(actor => actor.writes.length), [1,1,0]);
    assert.deepEqual(b.writes[0].updates, [{_id: "same", "system.identifier": "magic-missile"}]);
});

test("a stale origin cannot overwrite the identifier of a mechanically different weapon", () => {
    const uuid = "Compendium.dnd5e.items.Item.sword";
    const item = {id: "axe", name: "Секира", type: "weapon", _stats: {compendiumSource: uuid},
        system: {identifier: "greataxe", type: {baseItem: "greataxe"}, source: {rules: "2014"}}};
    const actor = {items: new Map([[item.id, item]])};
    const entries = [{name: "Longsword", pack: "dnd5e.items", uuid, type: "weapon",
        system: {identifier: "longsword", type: {baseItem: "longsword"}, source: {rules: "2014"}}}];
    assert.equal(scanActor(actor, {entries})[0].status, "ambiguous");
    item.system.type.baseItem = "longsword";
    item.name = "Длинный меч";
    assert.equal(scanActor(actor, {entries})[0].status, "match");
});
