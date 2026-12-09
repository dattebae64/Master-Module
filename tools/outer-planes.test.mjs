import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {abyssOutcome, canBeCorrupted, clearAbyss, corruptionVariant, hasNaturalOne, trackAbyss} from "../scripts/planar-effects/abyss.js";
import {bytopiaEligible, hasDissonance, parseAlignment, planeGroups, writeAlignment} from "../scripts/planar-effects/alignments.js";
import {curseDescription, grantHunter, hunterEnabled, isBeast, mayRepeatBeastSave} from "../scripts/planar-effects/beastlands.js";
import {expireStabilizedArea, limboDC, limboLightData, limboMoveDistance} from "../scripts/planar-effects/limbo.js";
import {protectWindExhaustion} from "../scripts/planar-effects/lower-planes.js";
import {arboreaOutcome, arboreaVisit, alignmentTransition, dispelOuterEffects, elysiumOutcome, exhaustionIncrease,
    migrateArboreaLonging, removePlanarExhaustion, trackPlanarAlignment} from "../scripts/planar-effects/outer-effects.js";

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
    assert.equal(alignmentTransition(effect, true, 3 * day - 1), null);
    const {state: away} = alignmentTransition(effect, false, day);
    assert.equal(away.remaining, 2 * day);
    assert.equal(away.deadline, null);
    assert.equal(alignmentTransition(away, false, 2 * day - 1), null);
    assert.deepEqual(alignmentTransition(away, false, 2 * day), {restore: true});
    const {state: returned} = alignmentTransition(away, true, day + 100);
    assert.equal(returned.deadline, 3 * day + 100);
    const {state: locked} = alignmentTransition(returned, true, returned.deadline);
    assert.equal(locked.locked, true);
    assert.equal(alignmentTransition(locked, false, 30 * day), null);
    const unstarted = alignmentTransition({kind: "bytopia"}, false, 0).state;
    assert.deepEqual(alignmentTransition(unstarted, true, day), {restore: true});
});

test("Bytopia renames a consolidated effect and Dispel restores the exact previous alignment", () => {
    const state = {kind: "bytopia", original: "хаотично-злой", applied: "Нейтрально-Добрый", days: 1, deadline: 86400};
    const {actor, effect} = actorWithEffect(state, "нейтрально добрый");
    assert.equal(trackPlanarAlignment(actor, effect, true, 86400)[0].updates[0].name, "Закрепленное Вездесущее добро");
    const [restore, remove] = dispelOuterEffects(actor);
    assert.equal(restore.updates[0]["system.details.alignment"], "хаотично-злой");
    assert.deepEqual(remove.ids, [effect.id]);
    actor.system.details.alignment = "ЗД";
    assert.deepEqual(dispelOuterEffects(actor).map(op => op.action), ["delete"]);
});

test("Explicit departure starts the return clock even before the token changes scenes", () => {
    const day = 86400;
    const initial = {kind: "nineHells", original: "НД", applied: "ЗЗ", deadline: 3 * day, days: 3};
    const {actor, effect} = actorWithEffect(initial, "ЗЗ");
    const [departure] = trackPlanarAlignment(actor, effect, true, day, {departedFrom: "hell"});
    const away = departure.updates[0]["flags.master-module.outerPlanarEffect"];
    assert.equal(away.remaining, 2 * day);
    effect.getFlag = () => away;
    assert.deepEqual(trackPlanarAlignment(actor, effect, true, 2 * day - 1, {sceneId: "hell"}), []);
    assert.equal(trackPlanarAlignment(actor, effect, true, 2 * day, {sceneId: "hell"})[0].updates[0]["system.details.alignment"], "НД");
    const [returned] = trackPlanarAlignment(actor, effect, true, day + 100, {sceneId: "another-hell-scene"});
    assert.equal(returned.updates[0]["flags.master-module.outerPlanarEffect"].deadline, 3 * day + 100);
});

test("Departure and dispelling unwind consecutive alignment changes", () => {
    const day = 86400;
    const {actor, effect} = actorWithEffect({kind: "nineHells", original: "НД", applied: "ЗЗ", outsideAt: 0}, "ЗН");
    const state = {kind: "mechanusOrder", original: "ЗЗ", applied: "ЗН"};
    const newer = {id: "order", parent: actor, getFlag: () => state};
    actor.effects.push(newer);
    const [rewire, remove] = trackPlanarAlignment(actor, effect, false, day);
    assert.equal(rewire.updates[0]["flags.master-module.outerPlanarEffect.original"], "НД");
    assert.deepEqual(remove.ids, [effect.id]);
    assert.equal(dispelOuterEffects(actor)[0].updates[0]["system.details.alignment"], "НД");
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
    assert.match(change.description, /Харизмы Сл 7/);
    assert.deepEqual(change.system.changes, [
        ...["str", "dex", "con", "int", "wis", "cha"].map(ability => ({
            key: `system.abilities.${ability}.check.roll.mode`, type: "add", value: "-1"
        })),
        ...["skill", "tool"].map(key => ({key: `flags.midi-qol.disadvantage.${key}.all`, type: "override", value: "true"}))
    ]);
    effect.system = {changes: [{key: "system.rolls.ability.check.mode", type: "add", value: "-1"}]};
    assert.deepEqual(migrateArboreaLonging(actor)[0].updates[0]["system.changes"], change.system.changes);
    assert.deepEqual(arboreaOutcome(actor, true, {effectId: effect.id}), []);
    assert.deepEqual(arboreaOutcome(actor, false, {effectId: "older-effect"}), []);
    assert.deepEqual(arboreaOutcome(actor, false, {effectId: effect.id})[0].ids, [effect.id]);
    assert.deepEqual(dispelOuterEffects(actor)[0].ids, [effect.id]);
});

test("Hunter's Paradise follows the plane and can be overridden for a scene", () => {
    const flags = {outerPlane: "beastlands"};
    const scene = {getFlag: () => flags};
    assert.equal(hunterEnabled(scene), true);
    flags.hunter = false;
    assert.equal(hunterEnabled(scene), false);
    flags.outerPlane = "limbo";
    flags.hunter = true;
    assert.equal(hunterEnabled(scene), false);
});

test("Limbo maps size and radius to DC, calculates movement, and expires a sphere after 24 hours", () => {
    const sizes = ["tiny", "small", "medium", "large", "huge"];
    assert.deepEqual(sizes.map(size => limboDC("move", size)), [5, 10, 15, 20, 25]);
    assert.deepEqual(sizes.map(size => limboDC("transform", size)), [10, 15, 20, 25, 25]);
    assert.equal(limboDC("stabilize", 10), 5);
    assert.equal(limboDC("stabilize", 40), 20);
    assert.equal(limboDC("stabilize", 15), undefined);
    assert.deepEqual([14, 15, 19].map(total => limboMoveDistance(total, 15)), [0, 5, 9]);
    const {actor, effect} = actorWithEffect({kind: "limboStability", endsAt: 86400});
    assert.deepEqual(expireStabilizedArea(actor, 86399), []);
    assert.deepEqual(expireStabilizedArea(actor, 86400)[0].ids, [effect.id]);
});

test("Limbo scene lights use the fixed Energy Field and expire without touching ordinary lights", () => {
    const {actor, effect} = actorWithEffect({kind: "limboStability", endsAt: 86400});
    actor.uuid = "Actor.hero";
    const scene = {id: "limbo", grid: {units: "m"}, levels: new Map([["upper", {}]]), lights: new Map([
        ["area", {id: "area", getFlag: () => actor.uuid}], ["torch", {id: "torch", getFlag: () => undefined}]
    ])};
    const data = limboLightData({center: {x: 150, y: 300}, radius: 20, elevation: 5, levelId: "upper",
        animation: {type: "hexa", speed: 0, intensity: 10}, messageId: "area"}, actor, scene);
    assert.deepEqual([data.x, data.y, data.elevation, data.levels, data.config.dim, data.config.animation],
        [150, 300, 5, ["upper"], 6.1, {type: "energy", speed: 5, intensity: 5}]);
    game.scenes = new Map([[scene.id, scene]]);
    assert.deepEqual(expireStabilizedArea(actor, 86400).map(operation => operation.ids), [[effect.id], ["area"]]);
});

test("Pandemonium marks exhaustion VI and prevents only the wind-exposed rest's exhaustion recovery", async () => {
    globalThis.CONFIG = {ActiveEffect: {documentClass: {ID: {EXHAUSTION: "exhaustion"}}}};
    const actor = {effects: []};
    actor.effects.get = () => ({id: "exhaustion", parent: actor, system: {level: 5, maxLevel: 6}});
    const [exhaustion, madness] = await exhaustionIncrease(actor, {wind: true});
    assert.deepEqual(exhaustion.updates[0], {_id: "exhaustion", "system.level": 6,
        "flags.master-module.planarExhaustion": 1, "flags.master-module.windExhaustion": true});
    assert.equal(madness.data[0].name, "Бессрочное безумие Пандемониума");
    const ordinary = await exhaustionIncrease(actor);
    assert.equal(ordinary.length, 1);
    assert.deepEqual(ordinary[0].updates[0], {_id: "exhaustion", "system.level": 6, "flags.master-module.planarExhaustion": 1});
    const ownRest = () => ({updateData: {"system.attributes.exhaustion": 5, "system.attributes.hp.value": 10}});
    const plane = {outerPlane: "pandemonium"};
    const scene = {getFlag: () => plane};
    const exposed = ownRest();
    protectWindExhaustion(exposed, {type: "long"}, scene);
    assert.deepEqual(exposed.updateData, {"system.attributes.hp.value": 10});
    plane.pandemoniumSheltered = true;
    const sheltered = ownRest();
    protectWindExhaustion(sheltered, {type: "long"}, scene);
    assert.deepEqual(sheltered, ownRest());
});

test("Clearing planar exhaustion preserves degrees from other sources", () => {
    const actor = {effects: new Map()};
    const effect = {id: "exhaustion", parent: actor, system: {level: 4}, getFlag: (_scope, key) => key === "planarExhaustion" ? 2 : undefined};
    actor.effects.set(effect.id, effect);
    const [operation] = removePlanarExhaustion(actor);
    assert.equal(operation.updates[0]["system.level"], 2);
    assert.equal(operation.updates[0]["flags.master-module.-=planarExhaustion"], null);
    effect.system.level = 2;
    assert.deepEqual(removePlanarExhaustion(actor)[0].ids, [effect.id]);
});

test("Abyssal corruption uses the four d10 outcomes and changes alignment only after an uninterrupted stay", () => {
    assert.deepEqual(Array.from({length: 10}, (_, index) => corruptionVariant(index + 1)), [
        "betrayal", "betrayal", "betrayal", "betrayal", "bloodlust", "bloodlust", "bloodlust", "ambition", "ambition", "demon"
    ]);
    assert.deepEqual(["ng", "tn", "ce", undefined].map(canBeCorrupted), [true, true, false, false]);
    const {actor, effect} = actorWithEffect({kind: "abyss", deadline: 86400}, "Истинно-Нейтральный");
    assert.deepEqual(trackAbyss(actor, effect, true, 86399), []);
    assert.equal(trackAbyss(actor, effect, false, 86400).length, 1);
    const [alignment, timer] = trackAbyss(actor, effect, true, 86400);
    assert.equal(alignment.updates[0]["system.details.alignment"], "Хаотично-Злой");
    assert.equal(timer.updates[0]["flags.master-module.outerPlanarEffect.deadline"], null);
    actor.getFlag = (_scope, key) => alignment.updates[0][`flags.master-module.${key}`];
    actor.system.details.alignment = "Хаотично-Злой";
    assert.deepEqual(clearAbyss(actor).map(op => op.action), ["delete"]);
    assert.equal(clearAbyss(actor, {restoreAlignment: true})[0].updates[0]["system.details.alignment"], "Истинно-Нейтральный");
});

test("Demonic possession responds to a kept natural one and an up-to-date recovery save", async () => {
    const roll = {d20: {results: [{active: false, result: 1}, {active: true, result: 12}]}};
    assert.equal(hasNaturalOne([roll]), false);
    roll.d20.results[0].active = true;
    assert.equal(hasNaturalOne([roll]), true);
    const {actor, effect} = actorWithEffect({kind: "abyss", variant: "demon", possessionId: "attack"});
    const stale = {kind: "abyssControl", effectId: effect.id, possessionId: "old-attack"};
    const current = {...stale, possessionId: "attack"};
    assert.deepEqual(await abyssOutcome(actor, false, stale), []);
    assert.deepEqual(await abyssOutcome(actor, true, current), []);
    const [recovery] = await abyssOutcome(actor, false, current);
    assert.equal(recovery.updates[0]["flags.master-module.outerPlanarEffect.possessionId"], null);
});
