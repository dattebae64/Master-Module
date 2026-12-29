import assert from "node:assert/strict";
import {test} from "node:test";
import {arcadiaTime} from "../scripts/planar-effects/canvas-effects.js";
import {arcadiaPhase, modernArcadiaPhase} from "../scripts/planar-effects/arcadia-clock.js";
import {arcadiaShapes, modernArcadia, registerArcadiaLighting} from "../scripts/planar-effects/arcadia-lighting.js";
import {averageTerms, finalizeAverageDamage, restoreAverageDice} from "../scripts/planar-effects/mechanus.js";
import {activatePlane} from "../scripts/planar-effects/state.js";
import {isHarmfulEffect, ysgardCreatures} from "../scripts/planar-effects/ysgard.js";

class NumericTerm {
    constructor(data) { Object.assign(this, data); }
    get total() { return this.number; }
}
class DiceTerm {
    constructor(number, faces, modifiers, flavor) {
        Object.assign(this, {number, faces, modifiers, options: {flavor}});
    }
}
class Die {
    static fromData(data) { return Object.assign(new Die(), data); }
    get total() { return this.results.reduce((total, die) => total + die.result, 0); }
}
class ParentheticalTerm {
    constructor(roll, options) { Object.assign(this, {roll, options}); }
    static fromTerms(terms, options) { return new this({terms}, options); }
}
class FunctionTerm {
    constructor(data) { Object.assign(this, data); }
}
class PoolTerm extends FunctionTerm {}
class Roll {
    static fromTerms(terms) { return {terms, formula: terms.map(term => term.number).join(" + ")}; }
}

const api = {Roll, terms: {NumericTerm, DiceTerm, ParentheticalTerm, FunctionTerm, PoolTerm}};

test("Mechanus uses base dice averages, preserves damage types and flat bonuses, and ignores rerolls", () => {
    const bonus = new NumericTerm({number: 3, options: {}});
    const dice = [];
    const [damage, flat] = averageTerms([new DiceTerm(2, 6, ["r<3", "min6"], "fire"), bonus], api, dice);
    assert.deepEqual(dice, [{count: 2, faces: 6, total: 7}]);
    assert.equal(damage.number, 7);
    assert.equal(damage.options.flavor, "fire");
    assert.equal(flat, bonus);
    assert.equal(averageTerms([new DiceTerm(2, 8, ["kh1"], "slashing")], api)[0].number, 4);
});

test("Mechanus averages repeated trials without turning keep-highest into additional damage", () => {
    const trial = Roll.fromTerms([new DiceTerm(1, 8, [], "slashing")]);
    const pool = new PoolTerm({rolls: [trial, trial], modifiers: ["r1", "kh1"], options: {}});
    const outer = new ParentheticalTerm({terms: [pool]}, {flavor: "slashing"});
    const [averaged] = averageTerms([outer], api);
    assert.equal(averaged.options.flavor, "slashing");
    assert.deepEqual(averaged.roll.terms[0].modifiers, ["kh1"]);
    assert.deepEqual(averaged.roll.terms[0].rolls.map(roll => roll.terms[0].number), [4, 4]);
});

test("Mechanus restores evaluated dice for the damage card while keeping the bonus and total", () => {
    const bonus = new NumericTerm({number: 5, options: {}});
    const terms = averageTerms([new DiceTerm(2, 6, ["min3"], "slashing"), bonus], api);
    const roll = {terms, total: 12, options: {masterModuleAverageDice: [{}]}, resetFormula() {}};
    restoreAverageDice(roll, {Die, NumericTerm});
    assert.ok(roll.terms[0] instanceof Die);
    assert.equal(roll.terms[0].evaluated, true);
    assert.equal(roll.terms[0].options.flavor, "slashing");
    assert.deepEqual(roll.terms[0].results, [{result: 3, active: true}, {result: 4, active: true}]);
    assert.equal(roll.terms[1], bonus);
    assert.equal(roll.terms[0].total + bonus.total, roll.total);
    assert.equal(roll.options.masterModuleAverageDice, undefined);
});

test("Mechanus rounds down after summing and keeps that result in the regrouped damage terms", () => {
    class OperatorTerm { constructor(data) { Object.assign(this, data); } }
    for (const [count, expected] of [[1, 10], [2, 16], [4, 27]]) {
        const terms = averageTerms([new DiceTerm(count, 10, [], "fire"), new NumericTerm({number: 5})], api);
        const roll = {terms, _total: expected, get total() { return this._total; }, options: {}, resetFormula() {}};
        const termClasses = {Die, NumericTerm, OperatorTerm};
        finalizeAverageDamage(roll, termClasses);
        finalizeAverageDamage(roll, termClasses);
        assert.equal(roll.total, expected);
        assert.equal(roll.terms[0].results[0].result, 5);
        const regrouped = roll.terms.reduce((total, term, index) => {
            if (term instanceof OperatorTerm) return total;
            return total + (roll.terms[index - 1]?.operator === "-" ? -term.total : term.total);
        }, 0);
        assert.equal(regrouped, expected);
        assert.equal(roll.terms.length, 2);
        assert.ok(roll.terms[0].results.every(({result}) => Number.isInteger(result)));
    }
});

test("Arcadia rotates a sharp boundary and switches whole scenes at 06:00 and 18:00", () => {
    const rect = {x: 100, y: 200, width: 400, height: 200};
    const midnight = arcadiaShapes(rect, arcadiaPhase(0));
    assert.deepEqual(midnight.day[0].points, [100, 200, 500, 200, 500, 300, 100, 300]);
    assert.deepEqual(midnight.night[0].points, [500, 300, 500, 400, 100, 400, 100, 300]);
    const dawn = arcadiaShapes(rect, arcadiaPhase(21600));
    assert.ok(dawn.day[0].points.filter((_, i) => i % 2 === 0).every(x => x >= 300));
    assert.deepEqual(arcadiaShapes(rect, arcadiaPhase(86400)), midnight);
    assert.equal(arcadiaPhase(-21600), 0.75);
    assert.deepEqual([21599, 21600, 64799, 64800].map(time =>
        arcadiaShapes(rect, arcadiaPhase(time), true).day.length), [0, 1, 1, 0]);
});

test("Modern Arcadia can advance a full day in 24 real minutes from a selected time", () => {
    const start = 1_000_000;
    const real = {arcadiaLightClock: "real", arcadiaLightAnchor: start, arcadiaLightMinute: 1439};
    assert.equal(modernArcadiaPhase(real, 21600, start - 1000), 1439 / 1440);
    assert.equal(modernArcadiaPhase(real, 21600, start + 999), 1439 / 1440);
    assert.equal(modernArcadiaPhase(real, 21600, start + 1000), 0);
    assert.equal(modernArcadiaPhase(real, 21600, start + 24 * 60_000), 1439 / 1440);
    assert.equal(modernArcadiaPhase({...real, arcadiaLightClock: "world"}, 21600, start), 0.25);
});

test("Arcadia starts in Modern with a 24-minute cycle anchored to the current world calendar", async () => {
    const now = 1_000_000;
    const local = {};
    const scene = {id: "arcadia", getFlag: () => local, canUserModify: () => true, async update(changes) {
        for (const [path, value] of Object.entries(changes)) local[path.split(".").at(-1)] = value;
    }};
    const settings = new Map([["planarEffectsScope", "scene"],["masterEffectsPolicy",{base:"auto"}]]);
    globalThis.game = {
        user: {isGM: true}, system: {id: "dnd5e"}, scenes: {active: scene},
        time: {worldTime: 0, calendar: {timeToComponents: () => ({hour: 17, minute: 42, second: 30})}},
        settings: {get: (_, key) => settings.get(key), async set(_, key, value) { settings.set(key, value); }}
    };
    const originalNow = Date.now;
    Date.now = () => now;
    try {
        await activatePlane(scene, "arcadia");
        assert.equal(modernArcadia(scene), true);
        assert.equal(local.arcadiaLightClock, "real");
        assert.equal(local.arcadiaLightMinute, 17 * 60 + 42);
        assert.equal(modernArcadiaPhase(local, 0, now + 60_000), (18 * 60 + 42) / 1440);
        assert.equal(modernArcadiaPhase(local, 0, now + 24 * 60_000), (17 * 60 + 42) / 1440);

        local.arcadiaLighting = "legacy";
        await activatePlane(scene, "hades");
        await activatePlane(scene, "arcadia");
        assert.equal(modernArcadia(scene), false);

        settings.set("planarEffectsScope", "world");
        await activatePlane(scene, "arcadia");
        const world = settings.get("planarEffectsWorldRules");
        assert.equal(modernArcadia(scene), true);
        assert.equal(world.arcadiaLightMinute, 17 * 60 + 42);
        assert.equal(modernArcadia({...scene, id: "other"}), false);
        world.arcadiaLightClock = "world";
        await activatePlane(scene, "arcadia");
        const configured = settings.get("planarEffectsWorldRules");
        assert.equal(configured.arcadiaLightClock, "world");
        assert.equal(modernArcadiaPhase(configured, 0, now), (17 * 3600 + 42 * 60 + 30) / 86400);
    } finally { Date.now = originalNow; }
});

test("Arcadia passes dawn, noon, dusk and midnight in a repeating 24-minute cycle", () => {
    const start = 1_000;
    const time = minutes => arcadiaTime(start, start + minutes * 60_000);
    assert.deepEqual([0, 6, 12, 18, 24].map(minute => time(minute).hours), [6, 12, 18, 0, 6]);
    assert.deepEqual([0, 6, 12, 18, 24].map(minute => time(minute).darkness), [0.5, 0, 0.5, 1, 0.5]);
    assert.ok(time(1).darkness < time(0).darkness);
    assert.ok(time(7).darkness > time(6).darkness);
    assert.equal(time(0.5).minutes, 30);
    assert.equal(arcadiaTime(start, start, 0).darkness, 1);
    assert.equal(arcadiaTime(start, start + 1000, 1439).minuteOfDay, 0);
});

test("Ysgard distinguishes standard harmful conditions from buffs and unknown effects", () => {
    assert.equal(isHarmfulEffect({type: "condition", system: {type: "exhaustion"}, statuses: new Set()}), true);
    assert.equal(isHarmfulEffect({type: "base", statuses: new Set(["poisoned"])}), true);
    assert.equal(isHarmfulEffect({type: "base", statuses: new Set(["invisible"])}), false);
    assert.equal(isHarmfulEffect({type: "base", statuses: new Set()}), false);
});

test("Ysgard includes dead and zero-HP creatures once and leaves the living, constructs, and undead alone", () => {
    globalThis.game = {user: {}};
    const actor = (uuid, type, isCreature = true) => ({
        uuid, canUserModify: () => true,
        system: {isCreature, details: {type: {value: type}}, attributes: {hp: {max: 20, value: 0}}}
    });
    const living = actor("Actor.human", "humanoid");
    const wounded = actor("Actor.wounded", "humanoid");
    wounded.system.attributes.hp.value = 5;
    const dead = actor("Actor.dead", "humanoid");
    dead.system.attributes.hp.value = 5;
    dead.statuses = new Set(["dead"]);
    const scene = {tokens: [
        {id: "left", actor: living}, {id: "right", actor: living},
        {id: "wounded", actor: wounded}, {id: "dead", actor: dead},
        {id: "golem", actor: actor("Actor.golem", "construct")},
        {id: "skeleton", actor: actor("Actor.skeleton", "undead")},
        {id: "ship", actor: actor("Actor.ship", "vehicle", false)}
    ]};
    const creatures = ysgardCreatures(scene);
    assert.equal(creatures.size, 2);
    assert.ok(creatures.has(dead.uuid));
    assert.ok(!creatures.has(wounded.uuid));
    assert.deepEqual([...creatures.get(living.uuid).tokenIds], ["left", "right"]);
});

test("Mechanus shares the fractional remainder with nested additive terms", () => {
    const group = (...terms) => new ParentheticalTerm({terms}, {});
    const die = () => new DiceTerm(1, 6, [], "fire");
    const values = (...terms) => {
        const dice = [];
        averageTerms(terms, api, dice);
        return dice.map(({total}) => total);
    };
    assert.deepEqual(values(die(), {operator: "+"}, group(die())), [3, 4]);
    assert.deepEqual(values(die(), {operator: "-"}, group(die())), [3, 3]);
    assert.deepEqual(values(die(), {operator: "-"}, group(die(), {operator: "-"}, group(die()))), [3, 3, 3]);
    assert.deepEqual(values(die(), {operator: "+"}, group(die(), {operator: "*"}, new NumericTerm({number: 2}))), [3, 3]);
});

test("Arcadia initializes saved scenes and keeps the accelerated clock running as players change scenes", async () => {
    const makeScene = (id, state) => {
        const writes = [];
        const regions = new Map();
        return {id, state, writes, regions, dimensions: {sceneRect: {x: 0, y: 0, width: 100, height: 100}},
            getFlag: () => state,
            async update(changes) {
                for (const [path, value] of Object.entries(changes)) state[path.split(".").at(-1)] = value;
            },
            async createEmbeddedDocuments(_kind, entries) {
                for (const [index, entry] of entries.entries()) {
                    regions.set(index, {id: index, shapes: entry.shapes, getFlag: (_, key) => entry.flags["master-module"][key]});
                }
            },
            async updateEmbeddedDocuments(_kind, entries) {
                writes.push(entries);
                for (const entry of entries) regions.get(entry._id).shapes = entry.shapes;
            }};
    };
    const first = makeScene("gm", {outerPlane: "arcadia", arcadiaLighting: "modern", arcadiaLightClock: "real",
        arcadiaLightAnchor: 1_000_000, arcadiaLightMinute: 848});
    const second = makeScene("other", {outerPlane: "arcadia"});
    const gm = {id: "gm", isGM: true, active: true, viewedScene: first.id};
    const player = {id: "player", active: true, viewedScene: first.id};
    globalThis.game = {
        user: gm, users: Object.assign(new Map([[gm.id, gm], [player.id, player]]), {activeGM: gm}),
        scenes: new Map([[first.id, first], [second.id, second]]), settings: {get: () => "scene"}, time: {worldTime: 18 * 3600},
        i18n: {localize: key => key}
    };
    globalThis.canvas = {scene: first};
    const hooks = new Map();
    globalThis.Hooks = {once: (name, fn) => hooks.set(name, fn), on() {}};
    let now = 1_000_000, tick;
    const originalNow = Date.now, originalInterval = globalThis.setInterval;
    Date.now = () => now;
    globalThis.setInterval = fn => { tick = fn; };
    try {
        registerArcadiaLighting();
        hooks.get("ready")();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(first.state.arcadiaLightMinute, 848);
        assert.equal(second.state.arcadiaLightClock, "real");
        assert.equal(second.state.arcadiaLightMinute, 18 * 60);
        assert.equal(second.state.arcadiaLightAnchor, now);
        now += 1_000;
        tick();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual([first.writes.length, second.writes.length], [1, 0]);
        player.viewedScene = second.id;
        now += 1_000;
        tick();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual([first.writes.length, second.writes.length], [2, 1]);
    } finally {
        Date.now = originalNow;
        globalThis.setInterval = originalInterval;
    }
});

test("Mechanus keeps the dice display for a group simplified by Foundry", () => {
    const dice = [];
    const nested = new ParentheticalTerm({terms: [new DiceTerm(1, 6, [], "fire")]});
    const terms = averageTerms([new DiceTerm(1, 6, [], "fire"), {operator: "+"}, nested], api, dice);
    terms[2] = new NumericTerm({number: terms[2].roll.terms[0].number});
    const roll = {terms, options: {masterModuleAverageDice: dice}, resetFormula() {}};
    restoreAverageDice(roll, {Die, NumericTerm});
    assert.equal(roll.terms[0].total, 3);
    assert.deepEqual(roll.options.masterModuleAverageDice, [{count: 1, faces: 6, total: 4}]);
});

test("Mechanus delays rounding until after multiplication and division", () => {
    for (const [op, factor, expected] of [["*", 2, 7], ["/", 0.5, 7], ["*", 3, 10]]) {
        const die = new DiceTerm(1, 6, [], "fire");
        const terms = averageTerms([new ParentheticalTerm({terms: [die]}, {}), {operator: op}, new NumericTerm({number: factor})], api);
        const mean = terms[0].roll.terms[0].number;
        const total = op === "*" ? mean * factor : mean / factor;
        const roll = finalizeAverageDamage({terms, total, options: {masterModuleExactMean: true}}, {Die, NumericTerm});
        assert.equal(roll._total, expected);
        assert.equal(roll.terms[0].number, expected);
    }
});
