import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planeGroups} from "../scripts/planar-effects/alignments.js";
import {profiles} from "../scripts/planar-effects/profiles.js";
import {gravityFor, applyTraits, atlasContext, rollTrait} from "../scripts/planar-effects/atlas.js";
import {sceneEffects, planarSettings} from "../scripts/planar-effects/state.js";

const read = file => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));

test("every portal has one selectable profile with both translations and named actions", () => {
    const ids = read("assets/planar-portals/planes.json").planes.map(plane => plane.id).sort();
    ids.push("chaos", "demiplanes", "far", "sigil");
    ids.sort();
    assert.deepEqual(Object.keys(profiles).sort(), ids);
    assert.deepEqual(Object.values(planeGroups).flat().sort(), ids);
    for (const language of ["ru", "en"]) {
        const translations = read("language/" + language + ".json");
        const localize = key => {
            const value = key.split(".").reduce((object, part) => object?.[part], translations);
            assert.equal(typeof value, "string", key);
            return value;
        };
        globalThis.game = {i18n: {localize}};
        for (const id of ids) {
            localize("master-module.planarEffects.atlas.names." + id);
            assert.equal(atlasContext(id, {classicRules: true}).traits.length, 6);
        }
    }
});

test("gravity resolves one edition and applies only current layer and local overrides", () => {
    const state = {outerPlane: "earth", classicRules: true};
    assert.equal(gravityFor("earth", state), "heavy");
    assert.equal(gravityFor("earth", {...state, classicRules: false}), "unspecified");
    assert.equal(gravityFor("earth", {...state, gravityOverride: "5e14"}), "unspecified");
    assert.equal(gravityFor("astral", {...state, outerPlane: "astral"}), "none");
    assert.equal(gravityFor("astral", {...state, outerPlane: "astral", gravityOverride: "3.5"}), "subjective");
    state.gravityOverride = "3e";
    assert.equal(gravityFor("earth", state), "heavy");
    assert.equal(gravityFor("earth", {...state, classicRules: false}), "off");
    assert.equal(gravityFor("earth", {...state, gravityOverride: "off"}), "off");
    state.outerPlane = "pandemonium";
    for (const [layerId, expected] of [["pandemonium.2","objective"],["pandemonium.3","normal"],["pandemonium.2","objective"]]) {
        assert.equal(gravityFor(state.outerPlane, {...state, layerId}), expected);
    }
    Object.assign(state, {outerPlane: "carceri", layerId: "carceri.1", layerEffects: ["void"]});
    assert.equal(gravityFor("carceri", {...state, orbDistance: 100}), "normal");
    assert.equal(gravityFor("carceri", {...state, orbDistance: 101}), "none");
});

test("world traits only affect active scene tokens, independent of stored 5e switches", () => {
    const actor = {uuid: "Actor.hero", system: {details: {alignment: "ХД"}}};
    const scene = {id: "a", tokens: [{actor}], getFlag: () => ({outerPlane: "fire"})};
    const other = {...scene, id: "b"};
    const world = {outerPlane: "mechanus", mechanus: true, classicRules: true, modernRules: false};
    globalThis.game = {
        scenes: {active: scene, viewed: scene},
        settings: {get: (_, key) => key === "planarEffectsScope" ? "world" : world},
        i18n: {localize: key => key}
    };
    assert.equal(planarSettings(scene).outerPlane, "mechanus");
    assert.equal(sceneEffects(scene).mechanus, undefined);
    assert.equal(planarSettings(other).outerPlane, undefined);
    const config = {subject: actor, ability: "wis", rolls: [{}]};
    applyTraits(config);
    assert.equal(config.rolls[0].parts, undefined);
    world.outerPlane = "earth";
    config.skill = "ath";
    config.rolls = [{}];
    applyTraits(config);
    assert.equal(config.rolls[0].parts, undefined);
    world.gravityOverride = "heavy";
    config.hookNames = ["attack"];
    applyTraits(config);
    assert.match(config.rolls[0].parts[0], /^-2/);
    world.modernRules = true;
    world.classicRules = false;
    config.rolls = [{}];
    applyTraits(config);
    assert.match(config.rolls[0].parts[0], /^-2/);
    world.physicalRules = false;
    assert.equal(sceneEffects(scene).mechanus, true);
    config.rolls = [{}];
    applyTraits(config);
    assert.equal(config.rolls[0].parts, undefined);
});

test("wild magic posts the failed caster check and a single percentile result per linked actor", async () => {
    const sent = [];
    const actor = {uuid: "Actor.a", type: "character"};
    const settings = {outerPlane: "limbo", classicRules: true, modernRules: false};
    const scene = {id: "s", canUserModify: () => true, getFlag: () => settings};
    globalThis.game = {user: {isGM: true}, i18n: {localize: key => key}};
    globalThis.canvas = {scene, tokens: {controlled: [{actor}, {actor}]}};
    globalThis.CONFIG = {ChatMessage: {documentClass: {getSpeaker: () => ({})}}};
    globalThis.foundry = {dice: {Roll: class {
        constructor(formula) { this.formula = formula; }
        async evaluate() { this.total = this.formula === "1d100" ? 99 : 13; return this; }
        async toMessage({flavor}) { sent.push([this.formula, flavor]); }
    }}};
    const root = {querySelector: key => ({valueAsNumber: key.includes("caster") ? 8 : 3})};
    const button = {dataset: {profile: "limbo", trait: "wild"}};
    await rollTrait(root, button);
    assert.equal(sent.length, 2);
    assert.equal(sent[0][0], "1d20 + 8");
    assert.match(sent[1][1], /wild13$/);
    settings.classicRules = false;
    await rollTrait(root, button);
    assert.equal(sent.length, 2);
});

test("layer and border references resolve, Abyss choices stay local to the plane", async () => {
    const {layers, borders, laws} = await import("../scripts/planar-effects/layer-data.js");
    const {layerEnabled, toggleLayer, layerDarkness} = await import("../scripts/planar-effects/layers.js");
    assert.equal(Object.values(layers).flat().length, 62);
    assert.equal(Object.keys(borders).length, 12);
    for (const [id, rows] of Object.entries(layers)) {
        assert.ok(profiles[id]);
        assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
    }
    for (const id of Object.keys(borders)) assert.ok(profiles[id]);
    for (const row of [...Object.values(layers).flat(), ...Object.values(borders)]) {
        for (const key of row.references) assert.ok(laws[key]);
    }
    const state = {outerPlane: "abyss", layerId: "abyss.45", classicRules: true};
    for (const key of ["day", "night", "fire", "cold"]) Object.assign(state, toggleLayer(state, key, true));
    assert.equal(layerDarkness(state), 1);
    assert.equal(layerEnabled(state, "day"), false);
    assert.equal(layerEnabled(state, "cold"), true);
    assert.equal(layerEnabled(state, "fire"), true);
    assert.equal(layerEnabled({...state, classicRules: false}, "fire"), false);
    assert.equal(layerEnabled({...state, physicalRules: false}, "cold"), false);
    assert.equal(layerEnabled({...state, outerPlane: "bytopia"}, "fire"), false);
});

test("Earth uses whole attack penalty, contextual checks and d10 falling dice without rewriting items", async () => {
    const {prepareRange} = await import("../scripts/planar-effects/physics.js");
    const state = {outerPlane: "earth", classicRules: true, gravityOverride: "3e"};
    const effect = {getFlag: () => ({kind: "gravity", gravity: "heavy"})};
    const actor = {type: "npc", uuid: "Actor.x", system: {}, effects: [effect]};
    const scene = {id: "earth", tokens: [{actor}], getFlag: () => state, canUserModify: () => true};
    globalThis.canvas = {scene, tokens: {controlled: [{actor}]}};
    globalThis.game = {user: {isGM: true}, i18n: {localize: key => key}};
    for (const [hook, skill] of [["initiativeDialog"], ["abilityCheck","ste"], ["abilityCheck","ath"], ["attack"]]) {
        const config = {subject: actor, hookNames: [hook], skill, rolls: [{parts: []}]};
        applyTraits(config);
        applyTraits(config);
        assert.deepEqual(config.rolls[0].parts, hook === "attack" ? ["-2[master-module.planarEffects.atlas.gravity]"] : []);
    }
    const source = {range: {value: 80, long: 320, reach: 5}, weight: 80};
    const item = {actor, type: "weapon", system: structuredClone(source), _source: {system: source}};
    prepareRange(item);
    prepareRange(item);
    assert.deepEqual(item.system.range, {value: 40, long: 160, reach: 5});
    assert.equal(source.range.value, 80);
    item.type = "spell";
    item.system = structuredClone(source);
    prepareRange(item);
    assert.deepEqual(item.system, source);
    item.type = "weapon";
    prepareRange(item);
    actor.effects = [];
    prepareRange(item);
    assert.deepEqual(item.system, source);
    const sent = [];
    globalThis.CONFIG = {ChatMessage: {documentClass: {getSpeaker: () => ({})}}};
    globalThis.foundry = {dice: {Roll: class {
        constructor(formula) { this.formula = formula; }
        async toMessage() { sent.push(this.formula); }
    }}};
    await rollTrait({querySelector: () => ({valueAsNumber: 30})}, {dataset: {profile: "earth", trait: "fall"}});
    assert.deepEqual(sent, ["3d10"]);
});

test("Phlegethon scales token and stationary light only while enabled, without touching vision", async () => {
    const {registerPhysics} = await import("../scripts/planar-effects/physics.js");
    const state = {outerPlane: "pandemonium", classicRules: true, layerEffects: ["dim"]};
    const data = {dim: 40, bright: 20, vision: 60, intensity: 1};
    const fixture = () => class {
        document = {parent: {getFlag: () => state}};
        _getLightSourceData() { return data; }
    };
    globalThis.CONFIG = {Token: {objectClass: fixture()}, AmbientLight: {objectClass: fixture()}};
    globalThis.game = {modules: new Map()};
    globalThis.Hooks = {on() {}};
    registerPhysics();
    for (const {objectClass: Light} of Object.values(CONFIG)) {
        const light = new Light();
        for (const [layerId, dim] of [["pandemonium.2", 40], ["pandemonium.3", 20], ["pandemonium.2", 40]]) {
            state.layerId = layerId;
            assert.deepEqual(light._getLightSourceData(), {...data, dim, bright: dim / 2});
            assert.equal(data.dim, 40);
        }
    }
});

test("Mechanus excludes unrelated damage and Thanatos exposure ends outside its layer", async () => {
    const {attackOrSpell} = await import("../scripts/planar-effects/mechanus.js");
    const {layerEnabled} = await import("../scripts/planar-effects/layers.js");
    assert.equal(attackOrSpell({type: "attack"}), true);
    assert.equal(attackOrSpell({type: "save", item: {type: "spell"}}), true);
    assert.equal(attackOrSpell({type: "damage"}), false);
    assert.equal(attackOrSpell(undefined), false);
    const state = {classicRules: true, outerPlane: "abyss", layerId: "abyss.113", layerEffects: ["negMinor"]};
    assert.equal(layerEnabled(state, "negMinor"), true);
    assert.equal(layerEnabled({...state, layerId: "abyss.1"}, "negMinor"), false);
});

test("3e traits lead the profile and impeded magic has no executable check", async () => {
    const translations = read("language/ru.json");
    const localize = key => key.split(".").reduce((o, part) => o?.[part], translations);
    const state = {outerPlane: "earth", classicRules: true, modernRules: true};
    globalThis.game = {user: {isGM: true}, i18n: {lang: "ru", translations, localize}};
    globalThis.canvas = {scene: {getFlag: () => state, canUserModify: () => true}};
    const astral = atlasContext("astral", state);
    assert.equal(astral.traits[2].value, "Безвременье · 3e");
    assert.equal(astral.editions[1].edition, "3.5");
    assert.equal(atlasContext("limbo", state).traits[0].value, "Субъективное направление · 3e");
    for (const id of ["shadowfell", "air", "earth", "fire", "water", "positive", "negative"]) {
        const profile = atlasContext(id, state);
        assert.ok(profile.magicNote);
        assert.equal(profile.classic.some(button => button.action === "impeded"), false);
        assert.equal(profile.wild, false);
    }
    await rollTrait(null, {dataset: {profile: "earth", trait: "impeded"}});
    assert.equal(atlasContext("limbo", state).wild, true);
});

test("selected creatures retain their own membership and exceptions across renders, layers and scopes", async () => {
    const {changeTargets, initialTargets, targetContext} = await import("../scripts/planar-effects/targets.js");
    const hero = {type: "character", uuid: "Actor.hero", system: {}};
    const ogre = {type: "npc", uuid: "Scene.a.Token.ogre.Actor.base", system: {}};
    const copy = {...ogre, uuid: "Scene.a.Token.copy.Actor.base"};
    const tokens = [hero, hero, ogre, copy].map(actor => ({actor}));
    const local = {};
    const scene = {id: "a", tokens, canUserModify: () => true, getFlag: () => local, async update(changes) {
        for (const [path, value] of Object.entries(changes)) local[path.split(".").at(-1)] = value;
    }};
    const store = new Map([["planarEffectsWorldRules", {outerPlane: "earth", classicRules: true}]]);
    globalThis.game = {user: {isGM: true}, scenes: {active: scene}, i18n: {localize: key => key},
        settings: {get: (_, key) => store.get(key), set: (_, key, value) => store.set(key, value)}};
    globalThis.canvas = {scene, tokens: {controlled: []}};
    const penalties = () => [hero, ogre, copy].map(subject => {
        const config = {subject, hookNames: ["attack"], rolls: [{parts: []}]};
        applyTraits(config);
        return config.rolls[0].parts.length;
    });
    assert.deepEqual(initialTargets(scene, local), {targetMode: "only", targetIds: []});
    canvas.tokens.controlled = tokens.slice(0, 2);
    Object.assign(local, initialTargets(scene, local), {outerPlane: "earth", classicRules: true});
    assert.deepEqual(local.targetIds, [hero.uuid]);
    assert.deepEqual(penalties(), [1, 0, 0]);
    assert.equal(targetContext(scene, local).list.length, 3);
    canvas.tokens.controlled = [tokens[2]];
    await changeTargets("except");
    canvas.tokens.controlled = [];
    assert.deepEqual(penalties(), [1, 0, 1]);
    await changeTargets("toggle", copy.uuid);
    assert.deepEqual(penalties(), [1, 0, 0]);
    await changeTargets("all");
    assert.deepEqual(penalties(), [1, 1, 1]);
    await changeTargets("none");
    assert.deepEqual(penalties(), [0, 0, 0]);
    store.set("planarEffectsScope", "world");
    canvas.tokens.controlled = [tokens[0], tokens[3]];
    await changeTargets("only");
    assert.deepEqual(penalties(), [1, 0, 1]);
    game.user.isGM = false;
    await changeTargets("all");
    assert.deepEqual(penalties(), [1, 0, 1]);
    store.set("planarEffectsScope", "scene");
    assert.deepEqual(penalties(), [0, 0, 0]);
});

test("only included creatures receive group requests and the GM can roll for an unowned NPC", async () => {
    const {requestPlayerSaves, currentPlanarRequest} = await import("../scripts/planar-effects/outer-planes.js");
    const gm = {id: "gm", isGM: true, active: true};
    const hero = {type: "character", system: {}, uuid: "Actor.hero"};
    const monster = {type: "npc", uuid: "Scene.a.Token.m.Actor.base", system: {},
        canUserModify: user => user.isGM, testUserPermission: user => user.isGM};
    const state = {outerPlane: "elysium", targetMode: "only", targetIds: [monster.uuid]};
    const scene = {id: "s", tokens: [{actor: hero}, {actor: monster}], getFlag: () => state};
    const requests = [];
    globalThis.game = {
        user: gm, users: [gm, {id: "p", active: true, character: hero}],
        scenes: new Map([[scene.id, scene]]), settings: {get: () => ""},
        i18n: {localize: key => key, format: key => key}
    };
    globalThis.foundry = {utils: {randomID: () => "abcdefghijklmnop"}};
    globalThis.CONFIG = {DND5E: {abilities: {wis: {label: "Wisdom"}}}, ChatMessage: {
        documentClass: {createDocuments: async data => { requests.push(...data); return data; }}
    }};
    globalThis.ui = {notifications: {info() {}}};
    assert.equal(await requestPlayerSaves("elysium", scene), 1);
    const {targets, data} = requests[0].system;
    assert.deepEqual(targets, [{actor: monster.uuid, user: gm.id}]);
    assert.ok(currentPlanarRequest(data, monster));
    state.targetIds = [];
    assert.equal(currentPlanarRequest(data, monster), false);
    assert.ok(currentPlanarRequest({...data, kind: "beastRecovery"}, monster));
});
