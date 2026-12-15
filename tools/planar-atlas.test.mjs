import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planeGroups} from "../scripts/planar-effects/alignments.js";
import {profiles} from "../scripts/planar-effects/profiles.js";
import {alignmentPenalty, applyTraits, atlasContext, rollTrait} from "../scripts/planar-effects/atlas.js";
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

test("planar penalties distinguish opposite and mismatched axes", () => {
    assert.equal(alignmentPenalty("lg", "ce", "cha"), -4);
    assert.equal(alignmentPenalty("lg", "ne", "cha"), -2);
    assert.equal(alignmentPenalty("lg", "ce", "wis"), 0);
    assert.equal(alignmentPenalty("L", "ln", "int"), 0);
    assert.equal(alignmentPenalty("G", "tn", "wis"), -2);
    assert.equal(alignmentPenalty("G", undefined, "cha"), 0);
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
    assert.match(config.rolls[0].parts[0], /^-2/);
    world.alignmentRules = false;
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
