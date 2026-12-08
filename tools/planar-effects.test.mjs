import assert from "node:assert/strict";
import {test} from "node:test";
import {arcadiaTime} from "../scripts/planar-effects/canvas-effects.js";
import {arcadiaPhase, arcadiaShapes, modernArcadiaPhase} from "../scripts/planar-effects/arcadia-lighting.js";
import {averageTerms, finalizeAverageDamage, restoreAverageDice} from "../scripts/planar-effects/mechanus.js";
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
