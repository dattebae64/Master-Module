import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {bytopiaEligible, hasDissonance, parseAlignment, planeGroups, writeAlignment} from "../scripts/planar-effects/alignments.js";
import {curseDescription, grantHunter, isBeast, mayRepeatBeastSave} from "../scripts/planar-effects/beastlands.js";
import {arboreaOutcome, arboreaVisit, bytopiaTransition, dispelOuterEffects, elysiumOutcome, trackBytopia} from "../scripts/planar-effects/outer-effects.js";

const translations = JSON.parse(readFileSync(new URL("../language/ru.json", import.meta.url), "utf8"));
const localize = key => key.split(".").reduce((bundle, part) => bundle?.[part], translations);
globalThis.game = {
    i18n: {localize, format: (key, values) => localize(key).replace(/{(\w+)}/g, (_, field) => values[field])}
};

function actorWithEffect(state, alignment, disabled = false) {
    const actor = {id: "test-actor", system: {details: {alignment}}};
    const effect = {id: "test-effect", parent: actor, disabled, getFlag: () => state};
    actor.effects = [effect];
    return {actor, effect};
}

test("the alignment field recognizes all nine Russian short and full names case-insensitively", () => {
    const examples = {
        lg: ["зд", "Законно-Добрый"], ng: ["Нд", "НЕЙТРАЛЬНО ДОБРЫЙ"], cg: ["Хд", "Хаотично–Добрый"],
        ln: ["зн", "Законно-Нейтральный"], tn: ["Ин", "Истинно-Нейтральный"], cn: ["хн", "Хаотично-Нейтральный"],
        le: ["зз", "Законно-Злой"], ne: ["Нз", "Нейтрально-Злой"], ce: ["Хз", "ХАОТИЧНО-ЗЛОЙ"]
    };
    for (const [key, variants] of Object.entries(examples)) {
        for (const value of [...variants, key.toUpperCase()]) assert.equal(parseAlignment(` ${value} `), key);
        assert.equal(bytopiaEligible(key), !["lg", "ng"].includes(key));
    }
    assert.equal(parseAlignment("Unaligned"), undefined);
    assert.equal(bytopiaEligible(undefined), false);
    assert.equal(writeAlignment("хз", "ng"), "НД");
    assert.equal(writeAlignment("Хаотично-Злой", "lg"), "Законно-Добрый");
    assert.equal(writeAlignment("Chaotic Evil", "lg"), "Lawful Good");
});

test("Psychic Dissonance checks good and evil across the whole ring and ignores law and chaos", () => {
    for (const {planes, good, evil} of [
        {planes: planeGroups.upper, good: false, evil: true},
        {planes: planeGroups.lower, good: true, evil: false},
        {planes: planeGroups.other, good: false, evil: false}
    ]) {
        for (const plane of planes) {
            for (const alignment of ["lg", "ng", "cg"]) assert.equal(hasDissonance(alignment, plane), good);
            for (const alignment of ["le", "ne", "ce"]) assert.equal(hasDissonance(alignment, plane), evil);
            for (const alignment of ["ln", "tn", "cn", undefined]) assert.equal(hasDissonance(alignment, plane), false);
        }
    }
});

test("Bytopia counts time on the plane, restores after a full day away, and keeps a consolidated change", () => {
    const day = 86400;
    const effect = {kind: "bytopia", original: "ХЗ", applied: "НД", deadline: 3 * day, days: 3};
    assert.equal(bytopiaTransition(effect, true, 3 * day - 1), null);
    const {state: away} = bytopiaTransition(effect, false, day);
    assert.equal(away.remaining, 2 * day);
    assert.equal(away.deadline, null);
    assert.equal(bytopiaTransition(away, false, 2 * day - 1), null);
    assert.deepEqual(bytopiaTransition(away, false, 2 * day), {restore: true});
    const {state: returned} = bytopiaTransition(away, true, day + 100);
    assert.equal(returned.deadline, 3 * day + 100);
    const {state: locked} = bytopiaTransition(returned, true, returned.deadline);
    assert.equal(locked.locked, true);
    assert.equal(bytopiaTransition(locked, false, 30 * day), null);
    const unstarted = bytopiaTransition({kind: "bytopia"}, false, 0).state;
    assert.deepEqual(bytopiaTransition(unstarted, true, day), {restore: true});
});

test("Bytopia renames a consolidated effect and Dispel restores the exact previous alignment", () => {
    const state = {kind: "bytopia", original: "хаотично-злой", applied: "Нейтрально-Добрый", days: 1, deadline: 86400};
    const {actor, effect} = actorWithEffect(state, "нейтрально добрый");
    assert.equal(trackBytopia(actor, effect, true, 86400)[0].updates[0].name, "Закрепленное Вездесущее добро");
    const [restore, remove] = dispelOuterEffects(actor);
    assert.equal(restore.updates[0]["system.details.alignment"], "хаотично-злой");
    assert.deepEqual(remove.ids, [effect.id]);
    actor.system.details.alignment = "ЗД";
    assert.deepEqual(dispelOuterEffects(actor).map(op => op.action), ["delete"]);
});

test("Elysium removes temporary compulsion on another rest while preserving prior failures", () => {
    assert.equal(elysiumOutcome({effects: []}, true)[0].data[0].name, "Подавляющая радость I");
    const {actor, effect} = actorWithEffect({kind: "elysium", failures: 1});
    const [history, removal] = elysiumOutcome(actor, false);
    assert.equal(history.updates[0]["flags.master-module.elysiumFailures"], 1);
    assert.deepEqual(removal.ids, [effect.id]);
    actor.effects = [];
    actor.getFlag = (_scope, key) => history.updates[0][`flags.master-module.${key}`];
    const second = elysiumOutcome(actor, true)[0].data[0];
    assert.equal(second.name, "Подавляющая радость II");
    const atTwo = actorWithEffect({kind: "elysium", failures: 2}).actor;
    const third = elysiumOutcome(atTwo, true)[0].updates[0];
    assert.equal(third.name, "Абсолютная подавляющая радость");
    assert.match(third.description, /Вы не хотите покидать Элизиум! Здесь ведь так классно!/);
    const atThree = actorWithEffect({kind: "elysium", failures: 3}).actor;
    assert.deepEqual(elysiumOutcome(atThree, false), []);
    assert.equal(dispelOuterEffects(atThree).at(-1).action, "delete");
});

test("Beastlands recognizes Beast and Animal NPCs and stops recovery saves at the third failure", () => {
    const creature = value => ({type: "npc", system: {details: {type: {value}}}});
    assert.ok(isBeast(creature("beast")));
    assert.ok(isBeast(creature("Animal")));
    assert.equal(isBeast(creature("monstrosity")), false);
    const state = {kind: "beastCurse", name: "Волк <серый>", failures: 2};
    const {actor} = actorWithEffect(state);
    actor.isPolymorphed = true;
    assert.equal(mayRepeatBeastSave(actor), true);
    assert.equal(curseDescription(state), "<p>2 — провал</p>");
    state.failures = 3;
    assert.equal(mayRepeatBeastSave(actor), false);
    assert.equal(curseDescription(state), "<p>Вы Волк &lt;серый&gt;!</p>");
});

test("Hunter's Paradise grants the three matching skill advantages without duplicating effects", async () => {
    const effects = [];
    const actor = {
        effects,
        async createEmbeddedDocuments(type, [data]) {
            assert.equal(type, "ActiveEffect");
            effects.push({...data, getFlag: (scope, key) => data.flags[scope]?.[key]});
        }
    };
    await grantHunter(actor);
    await grantHunter(actor);
    assert.equal(effects.length, 1);
    assert.deepEqual(effects[0].system.changes, ["prc", "sur", "ani"].map(skill => ({
        key: `system.skills.${skill}.roll.mode`, type: "add", value: "1"
    })));
});

test("Arborea counts complete days and applies disadvantage only to ability checks", () => {
    assert.deepEqual(arboreaVisit(0, 0), {days: 0, dc: 5});
    assert.deepEqual(arboreaVisit(100, 100 + 3 * 86400 - 1), {days: 2, dc: 7});
    const {actor, effect} = actorWithEffect({kind: "arborea", dc: 7});
    const change = arboreaOutcome({effects: []}, true, {dc: 7})[0].data[0];
    assert.match(change.description, /Вы остро тоскуете по Арборее/);
    assert.deepEqual(change.system.changes, [{key: "system.rolls.ability.check.mode", type: "add", value: "-1"}]);
    assert.deepEqual(arboreaOutcome(actor, true, {effectId: effect.id}), []);
    assert.deepEqual(arboreaOutcome(actor, false, {effectId: "older-effect"}), []);
    assert.deepEqual(arboreaOutcome(actor, false, {effectId: effect.id})[0].ids, [effect.id]);
    assert.deepEqual(dispelOuterEffects(actor)[0].ids, [effect.id]);
});
