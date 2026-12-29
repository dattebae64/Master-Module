import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {opposingTokens, registerBloodlust} from "../scripts/planar-effects/acheron.js";
import {healthyBeastData, registerBeastlands, restoreBeastForm} from "../scripts/planar-effects/beastlands.js";
import {damageSource} from "../scripts/planar-effects/damage-source.js";
import {despairVariant, replaceDespair} from "../scripts/planar-effects/despair.js";
import {feyMemoryImmune, timeWarpRatio, timeWarpSeconds} from "../scripts/planar-effects/feywild.js";
import {isBeneficialSpell, registerSpellInterference} from "../scripts/planar-effects/spell-interference.js";
import {hadesFailure, larvaData, protectHadesRest} from "../scripts/planar-effects/hades.js";
import {outlandsContext, outlandsSuppression} from "../scripts/planar-effects/outlands.js";
import {imposePlanarAlignment, trackPlanarAlignment} from "../scripts/planar-effects/outer-effects.js";
import {currentPlanarRequest, registerOuterPlanes} from "../scripts/planar-effects/outer-planes.js";

import {activatePlane} from "../scripts/planar-effects/state.js";

const translations = JSON.parse(readFileSync(new URL("../language/ru.json", import.meta.url), "utf8"));
const getProperty = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);
const localize = key => getProperty(translations, key);
globalThis.game = {
    i18n: {localize, format: (key, values) => localize(key).replace(/{(\w+)}/g, (_, field) => values[field])}
};

test("Acheron rewards opposing friendly and hostile tokens only", () => {
    globalThis.CONST = {TOKEN_DISPOSITIONS: {FRIENDLY: 1, HOSTILE: -1, SECRET: -2}};
    const token = disposition => ({disposition});
    assert.equal(opposingTokens(token(1), token(-1)), true);
    assert.equal(opposingTokens(token(-1), token(1)), true);
    assert.equal(opposingTokens(token(-2), token(1)), true);
    assert.equal(opposingTokens(token(1), token(1)), false);
    assert.equal(opposingTokens(token(1), token(0)), false);
    assert.equal(opposingTokens(token(1), undefined), false);
});

test("Core damage cards keep the attacking NPC and its token as the source", () => {
    const scene = {id: "scene"};
    const source = {uuid: "Actor.npc"};
    const target = {uuid: "Actor.pc"};
    const token = {id: "npc", actor: source, parent: scene};
    const defeated = {id: "pc", actor: target, parent: scene};
    scene.tokens = [token, defeated];
    scene.tokens.get = id => scene.tokens.find(entry => entry.id === id);
    game.scenes = new Map([[scene.id, scene]]);
    globalThis.CONFIG = {ChatMessage: {documentClass: {getSpeakerActor: () => source}}};
    const message = {speaker: {scene: scene.id, token: token.id}};
    assert.deepEqual(damageSource(target, {originatingMessage: message}), {
        scene, message, source, sourceToken: token, targetToken: defeated
    });
});

test("Acheron treats a neutral GM NPC and a neutral player character as opponents", () => {
    const guard = {disposition: 0, actor: {type: "npc", hasPlayerOwner: false}};
    const hero = {disposition: 0, actor: {type: "character", hasPlayerOwner: true}};
    assert.equal(opposingTokens(guard, hero), true);
    assert.equal(opposingTokens(hero, guard), true);
    assert.equal(opposingTokens(guard, {...guard}), false);
    assert.equal(opposingTokens({...guard, disposition: 1}, hero), false);
});

test("Midi's base actor reference still credits the exact unlinked NPC from the originating card", () => {
    const scene = {id: "arena"};
    const base = {id: "wolf", uuid: "Actor.wolf"};
    const target = {id: "hero", uuid: "Actor.hero"};
    const makeToken = (id, actorId, actor) => ({id, actorId, actor, parent: scene});
    const attacker = {id: base.id, uuid: "Scene.arena.Token.second.Actor.wolf", isToken: true};
    const first = makeToken("first", base.id, {uuid: "Scene.arena.Token.first.Actor.wolf", isToken: true});
    const second = makeToken("second", base.id, attacker);
    const hero = makeToken("hero", target.id, target);
    scene.tokens = [first, second, hero];
    scene.tokens.get = id => scene.tokens.find(token => token.id === id);
    game.scenes = new Map([[scene.id, scene]]);
    globalThis.foundry = {utils: {fromUuidSync: uuid => uuid === base.uuid ? base : undefined}};
    const sourceCard = {speaker: {scene: scene.id, token: second.id}};
    const damageCard = {getOriginatingMessage: () => sourceCard};
    const result = damageSource(target, {originatingMessage: damageCard, midi: {sourceActorUuid: base.uuid}});
    assert.equal(result.source, attacker);
    assert.equal(result.sourceToken, second);
    assert.equal(result.targetToken, hero);
});

test("the defeated beast supplies a living form with full HP and no encounter conditions", () => {
    const source = {system: {attributes: {hp: {value: 0, max: 13, temp: 4, tempmax: -2, formula: "2d8+4"},
        death: {success: 0, failure: 3}}}, effects: [{statuses: ["dead"]}]};
    const animal = {system: source.system, toObject: () => structuredClone(source)};
    assert.deepEqual(healthyBeastData(animal), {
        system: {attributes: {hp: {value: 13, max: 13, temp: 0, tempmax: 0, formula: "2d8+4"}, death: {success: 0, failure: 0}}},
        effects: []
    });
    assert.equal(source.system.attributes.hp.value, 0);
});

test("Midi's NPC damage award finishes on the committed HP update even if the post-damage options differ", async () => {
    const hooks = new Map();
    const writes = [];
    globalThis.Hooks = {on: (name, handler) => hooks.set(name, handler)};
    globalThis.ui = {notifications: {info() {}, error: assert.fail}};
    const source = {uuid: "Scene.a.Token.npc.Actor.npc", name: "NPC",
        type: "npc", system: {attributes: {hp: {max: 21, temp: 0}}}, canUserModify: user => user.isGM,
        async applyTempHP(amount) { writes.push(amount); this.system.attributes.hp.temp = amount; }};
    const target = {uuid: "Scene.a.Token.pc.Actor.pc", type: "character", system: {attributes: {hp: {value: 8}}}};
    const scene = {id: "a", getFlag: () => ({outerPlane: "acheron"})};
    const sourceToken = {uuid: "Scene.a.Token.npc", disposition: 0, actor: source, parent: scene};
    const targetToken = {uuid: "Scene.a.Token.pc", disposition: 0, actor: target, parent: scene};
    source.token = sourceToken;
    target.token = targetToken;
    scene.tokens = [sourceToken, targetToken];
    globalThis.foundry = {utils: {randomID: () => "defeat", fromUuidSync: uuid =>
        [sourceToken, targetToken, source, target].find(doc => doc.uuid === uuid)}};
    const gm = {id: "gm", isGM: true};
    game.user = {id: "player", isGM: false};
    game.users = {activeGM: gm};
    game.settings = {get: () => undefined};
    game.scenes = {viewed: scene};
    registerBloodlust();
    const changes = {"system.attributes.hp.value": 0};
    const midi = {sourceActorUuid: sourceToken.uuid, targetUuid: targetToken.uuid};
    const options = {midi};
    // Suppress housekeeping timers without changing the order of the hooks.
    const realTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (...args) => realTimeout(...args).unref();
    try {
        hooks.get("dnd5e.preApplyDamage")(target, 8, changes, options);
        const delta = {delta: changes}, update = {};
        hooks.get("preUpdateToken")(targetToken, delta, update);
        target.system.attributes.hp.value = 0;
        game.user = gm;
        hooks.get("updateToken")(targetToken, delta, update);
        hooks.get("dnd5e.applyDamage")(target, 8, {...options});
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(writes, [10]);
    } finally { globalThis.setTimeout = realTimeout; }
});

test("Acheron credits GM-controlled attackers when both tokens have the default hostile disposition", async () => {
    const hooks = new Map();
    const writes = [];
    const scene = {id: "acheron", tokens: new Map(), getFlag: () => ({outerPlane: "acheron"})};
    const gm = {id: "gm", isGM: true};
    const makeToken = (id, {linked = false, type = "npc", actorId = id} = {}) => {
        const uuid = `Scene.${scene.id}.Token.${id}`;
        const actor = {
            id: actorId, uuid: linked ? `Actor.${actorId}` : `${uuid}.Actor.${actorId}`, name: id, type,
            isToken: !linked, hasPlayerOwner: false, system: {attributes: {hp: {value: 21, max: 21, temp: 0}}},
            canUserModify: user => user.isGM,
            async applyTempHP(amount) { writes.push([this.uuid, amount]); this.system.attributes.hp.temp = amount; }
        };
        const token = {id, uuid, actor, actorId, actorLink: linked, disposition: -1, parent: scene};
        if (!linked) actor.token = token;
        scene.tokens.set(id, token);
        return token;
    };
    const otherGuard = makeToken("otherGuard", {actorId: "guard"});
    const guard = makeToken("guard");
    const commander = makeToken("commander", {linked: true, type: "character"});
    const victim = makeToken("victim", {linked: true});
    scene.tokens.filter = predicate => [...scene.tokens.values()].filter(predicate);
    const documents = [...scene.tokens.values()].flatMap(token => [token, token.actor]);
    globalThis.Hooks = {on: (name, handler) => hooks.set(name, handler)};
    globalThis.ui = {notifications: {info() {}, error: assert.fail}};
    globalThis.CONST = {TOKEN_DISPOSITIONS: {FRIENDLY: 1, HOSTILE: -1, SECRET: -2, NEUTRAL: 0}};
    globalThis.CONFIG = {ChatMessage: {documentClass: {getSpeakerActor: speaker => scene.tokens.get(speaker.token)?.actor}}};
    let sequence = 0;
    globalThis.foundry = {utils: {randomID: () => `gm-defeat-${++sequence}`,
        fromUuidSync: uuid => documents.find(doc => doc.uuid === uuid)}};
    Object.assign(game, {user: gm, users: {activeGM: gm}, scenes: new Map([[scene.id, scene]]),
        settings: {get: () => false}});
    registerBloodlust();

    async function applyDamage(target, options, {hp = 8, commit = true} = {}) {
        const changes = {"system.attributes.hp.value": 0};
        target.actor.system.attributes.hp.value = hp;
        if (options) hooks.get("dnd5e.preApplyDamage")(target.actor, hp, changes, options);
        if (commit) {
            // Foundry D&D 5e uses its own update options. Midi can call its post-hook with another object.
            const updateOptions = {};
            const doc = target.actorLink ? target.actor : target;
            const data = target.actorLink ? changes : {delta: changes};
            hooks.get(target.actorLink ? "preUpdateActor" : "preUpdateToken")(doc, data, updateOptions);
            target.actor.system.attributes.hp.value = 0;
            hooks.get(target.actorLink ? "updateActor" : "updateToken")(doc, data, updateOptions);
            if (options) hooks.get("dnd5e.applyDamage")(target.actor, hp, {...options});
        }
        await new Promise(resolve => setImmediate(resolve));
    }

    const realTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (...args) => realTimeout(...args).unref();
    try {
        const core = {originatingMessage: {speaker: {scene: scene.id, token: guard.id}}};
        await applyDamage(victim, core);
        assert.deepEqual(writes, [[guard.actor.uuid, 10]]);
        assert.equal(otherGuard.actor.system.attributes.hp.temp, 0);

        const midi = {midi: {sourceActorUuid: commander.actor.uuid, targetUuid: guard.uuid}};
        await applyDamage(guard, midi);
        assert.deepEqual(writes, [[guard.actor.uuid, 10], [commander.actor.uuid, 10]]);

        const count = writes.length;
        guard.actor.system.attributes.hp.temp = 14;
        await applyDamage(victim, core);
        assert.equal(guard.actor.system.attributes.hp.temp, 14);
        guard.actor.system.attributes.hp.temp = 0;
        await applyDamage(victim, core, {hp: 0});
        await applyDamage(victim, {...core, midiUndo: true});
        await applyDamage(victim, {});
        await applyDamage(victim, core, {commit: false});
        await applyDamage(guard, core);
        guard.disposition = victim.disposition = 1;
        await applyDamage(victim, core);
        assert.equal(writes.length, count);
    } finally { globalThis.setTimeout = realTimeout; }
});

test("Scene and world resets invalidate the corresponding outstanding saves", () => {
    let world = "";
    const state = {};
    game.settings = {get: () => world};
    game.scenes = new Map([["scene", {getFlag: () => state}]]);
    assert.equal(currentPlanarRequest({sceneId: "scene"}), true);
    state.resetId = "scene-reset";
    assert.equal(currentPlanarRequest({sceneId: "scene"}), false);
    assert.equal(currentPlanarRequest({sceneId: "scene", resetId: "scene-reset"}), true);
    world = "world-reset";
    assert.equal(currentPlanarRequest({}), false);
    assert.equal(currentPlanarRequest({worldResetId: world}), true);
});

test("Hades protects its own exhaustion and produces a Larva stat block at the transformation", () => {
    globalThis.CONFIG = {ActiveEffect: {documentClass: {ID: {EXHAUSTION: "exhaustion"}}}};
    globalThis.foundry = {utils: {getProperty}};
    const origin = {name: "Герой", uuid: "Actor.hero", ownership: {default: 0, player: 3}, effects: new Map()};
    origin.effects.set("exhaustion", {getFlag: () => 2});
    const result = {updateData: {"system.attributes.exhaustion": 1, "system.attributes.hp.value": 9}};
    protectHadesRest(origin, result, {getFlag: () => ({outerPlane: "hades"})});
    assert.deepEqual(result.updateData, {"system.attributes.exhaustion": 2, "system.attributes.hp.value": 9});

    const data = larvaData(origin, "larva-id");
    assert.equal(data.type, "npc");
    assert.deepEqual(data.ownership, origin.ownership);
    assert.deepEqual(data.system.attributes.hp, {value: 9, max: 9, formula: "2d8"});
    assert.equal(data.system.attributes.exhaustion, 0);
    assert.equal(data.system.details.type.value, "fiend");
    assert.equal(data.system.abilities.int.value, 6);
    assert.equal(data.items[0].system.damage.base.denomination, 4);
    assert.equal(data.flags["master-module"].hadesLarva.original, origin.uuid);
});

test("Gehenna spends resources on a failed restorative spell and stops before its effect", async () => {
    const scene = {getFlag: () => ({gehennaInterference: true})};
    let remaining = 3;
    let dialedSavingThrows = 0;
    let effects = 0;
    class Activity {
        constructor(actor, kind) {
            this.actor = actor;
            this.type = "heal";
            this.item = {type: kind, system: {identifier: "healing-word"}};
        }
        async consume() {
            remaining--;
            return {};
        }
        async use() {
            if (await this.consume({}, {}) === false) return;
            effects++;
        }
    }
    globalThis.CONFIG = {
        DND5E: {activityTypes: {heal: {documentClass: Activity}}, healingTypes: {healing: {}}},
        ChatMessage: {documentClass: {getSpeaker: () => ({})}},
        Dice: {D20Roll: {toMessage: async () => {}}}
    };
    game.user = {isGM: true};
    game.modules = new Map();
    globalThis.Hooks = {on() {}};
    registerSpellInterference(() => scene);

    let total = 9;
    const actor = {
        canUserModify: () => true,
        async rollSavingThrow(config, dialog) {
            assert.equal(dialog.configure, true);
            assert.deepEqual(config, {ability: "cha", target: 10});
            dialedSavingThrows++;
            return [{total}];
        }
    };
    await new Activity(actor, "spell").use();
    assert.deepEqual([remaining, effects, dialedSavingThrows], [2, 0, 1]);
    total = 10;
    await new Activity(actor, "spell").use();
    await new Activity(actor, "consumable").use();
    assert.deepEqual([remaining, effects, dialedSavingThrows], [0, 2, 2]);
    assert.ok(isBeneficialSpell({type: "damage", item: {type: "spell", system: {}}, damage: {parts: [{types: new Set(["healing"])}]}}));
});

test("Outlands rings suppress the corresponding spell levels on the caster's scene", () => {
    const state = {outerPlane: "outlands", outlandsRing: "spire"};
    const scene = {getFlag: () => state};
    game.scenes = {viewed: {getFlag: () => ({})}};
    const spell = {actor: {token: {parent: scene}}, item: {type: "spell", system: {level: 0}}};
    assert.equal(outlandsContext(scene).options.length, 11);
    assert.equal(outlandsSuppression(spell, {scaling: 3}), 0);
    for (let ring = 1; ring <= 10; ring++) {
        state.outlandsRing = String(ring);
        const circles = outlandsContext(scene).circles;
        assert.deepEqual(circles.filter(circle => circle.blocked).map(circle => circle.level),
            Array.from({length: 10 - ring}, (_, index) => ring + index));
        for (let level = 0; level <= 9; level++) {
            spell.item.system.level = level;
            assert.equal(outlandsSuppression(spell, {}), level >= ring ? level : undefined);
        }
    }
    state.outlandsRing = "spire";
    state.outerPlane = "mechanus";
    assert.equal(outlandsSuppression(spell, {}), undefined);
    state.outerPlane = "outlands";
    spell.item.type = "weapon";
    assert.equal(outlandsSuppression(spell, {}), undefined);
});

test("Outlands evaluates the actual spell level for pact slots, upcasts, and spells cast from items", () => {
    game.scenes = {viewed: {getFlag: () => ({outerPlane: "outlands", outlandsRing: "3"})}};
    const activity = {
        actor: {system: {spells: {pact: {level: 3}}}},
        item: {type: "spell", system: {level: 1}}
    };
    assert.equal(outlandsSuppression(activity, {spell: {slot: "ritual"}}), undefined);
    assert.equal(outlandsSuppression(activity, {spell: {slot: "pact"}}), 3);
    assert.equal(outlandsSuppression(activity, {scaling: 4}), 5);
    activity.getLinkedActivity = () => ({spell: {level: 4}});
    assert.equal(outlandsSuppression(activity, {}), 4);
    activity.getLinkedActivity = undefined;
    activity.item.getFlag = () => ({base: 1, value: 3});
    assert.equal(outlandsSuppression(activity, {}), 3);
});

test("an Outlands failure consumes the attempted slot and never rolls or starts a spell effect", async () => {
    const state = {outerPlane: "outlands", outlandsRing: "3", gehennaInterference: true};
    const scene = {getFlag: () => state};
    const listeners = new Map();
    const messages = [];
    let remaining = 2;
    let proceeded = 0;
    class Activity {
        item = {type: "spell", name: "<Healing Word>", system: {identifier: "healing-word", level: 1}};
        type = "heal";
        actor = {
            token: {parent: scene}, canUserModify: () => true,
            rollSavingThrow: () => assert.fail("Outlands must suppress the spell before Gehenna requests a save")
        };
        async consume(usage, message) {
            remaining--;
            return listeners.get("dnd5e.postActivityConsumption")(this, usage, message) ?? {};
        }
        async use(scaling) {
            if (await this.consume({scaling}, {rollMode: "gmroll"}) === false) return;
            proceeded++;
        }
    }
    globalThis.Hooks = {on: (name, callback) => listeners.set(name, callback)};
    globalThis.CONFIG = {
        DND5E: {activityTypes: {heal: {documentClass: Activity}}},
        ChatMessage: {documentClass: {
            getSpeaker: () => ({}), applyMode: (data, mode) => { data.mode = mode; },
            async create(data) { messages.push(data); }
        }}
    };
    foundry.utils.escapeHTML = text => text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    registerSpellInterference(() => scene);
    const activity = new Activity();
    await activity.use(2);
    assert.deepEqual([remaining, proceeded, messages.length], [1, 0, 1]);
    assert.match(messages[0].content, /&lt;Healing Word&gt;.*3-й круг.*автоматически срывается/);
    assert.equal(messages[0].mode, "gmroll");
    assert.equal(messages[0].rolls, undefined);

    state.gehennaInterference = false;
    await activity.use(1);
    assert.deepEqual([remaining, proceeded, messages.length], [0, 1, 1]);
});

test("Imposed alignments share the return rule while only Pervasive Evil can become permanent", async () => {
    const stateOf = operation => operation.data[0].flags["master-module"].outerPlanarEffect;
    const actor = {id: "actor", effects: [], system: {details: {alignment: "НД"}}};
    game.time = {worldTime: 123};
    game.scenes = new Map();
    game.users = [{id: "gm", isGM: true}, {id: "player", isGM: false}];
    CONFIG.ChatMessage = {documentClass: {getSpeaker: () => ({})}};
    foundry.dice = {Roll: class {
        async evaluate() { this.total = 2; return this; }
        async toMessage(data) { return data; }
    }};
    const [order, orderEffect] = await imposePlanarAlignment(actor, "mechanusOrder", "clockwork", "ln");
    const [evil, evilEffect, roll] = await imposePlanarAlignment(actor, "nineHells", "hell", "le");
    assert.equal(order.updates[0]["system.details.alignment"], "ЗН");
    assert.equal(stateOf(orderEffect).deadline, undefined);
    assert.equal(evil.updates[0]["system.details.alignment"], "ЗЗ");
    assert.deepEqual(roll.data[0].whisper, ["gm"]);
    assert.equal(roll.data[0].blind, true);
    const state = stateOf(evilEffect);
    const effect = {id: "evil", parent: actor, getFlag: () => state};
    assert.equal(trackPlanarAlignment(actor, effect, true, 123 + 2 * 86400)[0].updates[0].name, "Закреплённое Вездесущее зло");
    actor.system.details.alignment = "ХЗ";
    assert.deepEqual(await imposePlanarAlignment(actor, "nineHells", "hell", "le"), []);
});

test("Despair's d6 outcomes replace the old effect with the matching disadvantage fields", () => {
    const actor = {effects: [{id: "old", getFlag: () => ({kind: "despair"})}]};
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(despairVariant), ["apathy", "apathy", "apathy", "dread", "dread", "madness"]);
    for (const [variant, count] of [["apathy", 2], ["dread", 1], ["madness", 6]]) {
        const [remove, apply] = replaceDespair(actor, variant);
        assert.deepEqual(remove.ids, ["old"]);
        assert.equal(apply.data[0].system.changes.length, count);
        assert.ok(apply.data[0].system.changes.every(change => change.value === "-1" && change.type === "add"));
    }
});

test("Feywild time ratios and memory exceptions use the published table boundaries", () => {
    const ratios = [1, 2, 3, 6, 7, 13, 14, 17, 18, 19, 20].map(timeWarpRatio);
    assert.deepEqual(ratios, ["minute", "minute", "hour", "hour", "day", "day", "week", "week", "month", "month", "year"]);
    assert.equal(timeWarpSeconds(2, "week"), 14 * 86400);
    assert.equal(timeWarpSeconds(0, "day"), undefined);
    assert.equal(timeWarpSeconds(1, "__proto__"), undefined);
    assert.ok(feyMemoryImmune({system: {details: {type: {value: "fey"}}}}));
    assert.ok(feyMemoryImmune({system: {}, items: [{name: "Fey Ancestry", system: {identifier: "fey-ancestry"}}]}));
    assert.ok(feyMemoryImmune({system: {}, items: [{name: "Наследие фей / Fey Ancestry",
        system: {identifier: "naslediye-fey"}}]}));
    assert.equal(feyMemoryImmune({system: {}, items: []}), false);
});

test("selecting Ysgard and resting changes only the duration for actors in that scene", async () => {
    const makeScene = id => {
        const flags = {};
        return {id, getFlag: () => flags, canUserModify: () => true, async update(changes) {
            for (const [path, value] of Object.entries(changes)) flags[path.split(".").at(-1)] = value;
        }};
    };
    const ysgard = makeScene("ysgard");
    const other = makeScene("other");
    const hooks = new Map();
    game.user = {isGM: true};
    game.system = {id: "dnd5e"};
    game.scenes = {active: other};
    game.settings = {get: (_,key) => key==="masterEffectsPolicy" ? {base:"auto"} : "scene", set: () => assert.fail("scene selection must not write D&D settings")};
    globalThis.foundry = {documents: {modifyBatch() {}}};
    globalThis.CONFIG = {DND5E: {requests: {}, restTypes: {long: {duration: {epic: 3600}}}}, ActiveEffect: {}};
    globalThis.Hooks = {once() {}, on: (name, callback) => hooks.set(name, callback)};
    registerOuterPlanes();
    await activatePlane(ysgard, "ysgard");
    const local = {duration: 28800}, distant = {duration: 28800};
    const preRest = hooks.get("dnd5e.preLongRest");
    preRest({token: {parent: ysgard}}, local);
    preRest({token: {parent: other}}, distant);
    assert.deepEqual([local.duration, distant.duration], [3600, 28800]);
});

test("a failed Beastlands restoration reuses the already restored unlinked token", async () => {
    const flag = "pendingBeastTokenRestore";
    const tokens = [];
    let createCount = 0, deleteFailed = false;
    function token(id, isPolymorphed) {
        const flags = new Map();
        const doc = {id, actorId: "base", uuid: `Scene.scene.Token.${id}`, parent: {tokens},
            getFlag: (_, key) => flags.get(key), async setFlag(_, key, value) {flags.set(key, value);},
            async unsetFlag(_, key) {flags.delete(key);},
            actor: {isPolymorphed}};
        tokens.push(doc);
        return doc;
    }
    const original = token("cursed", true);
    original.delete = async ({replacements}) => {
        assert.equal(replacements.cursed, "Scene.scene.Token.replacement");
        if (!deleteFailed) {
            deleteFailed = true;
            throw new Error("Temporary database failure");
        }
        tokens.splice(tokens.indexOf(original), 1);
    };
    class Actor {
        async revertOriginalForm() {
            createCount++;
            const replacement = token("replacement", false);
            await replacement.setFlag("master-module", flag, original.getFlag("master-module", flag));
            await original.delete({replacements: {cursed: replacement.uuid}});
            return replacement;
        }
    }
    game.user = {isGM: true};
    globalThis.CONFIG = {Actor: {documentClass: Actor}};
    globalThis.Hooks = {once() {}, on() {}};
    registerBeastlands(() => {});
    const actor = Object.assign(new Actor(), {uuid: "Scene.scene.Token.cursed.Actor.base", token: original,
        isToken: true, isPolymorphed: true, effects: [{getFlag: () => ({kind: "beastCurse"})}]});
    original.actor = actor;
    await assert.rejects(restoreBeastForm(actor), /Temporary database failure/);
    assert.equal(tokens.length, 2);
    assert.equal(await restoreBeastForm(actor), true);
    assert.equal(tokens.length, 1);
    assert.equal(tokens[0].getFlag("master-module", flag), undefined);
    assert.equal(createCount, 1);
});

test("retrying a Hades transformation reuses the staged Larva's actor ID", async () => {
    const hero = {id: "hero", uuid: "Actor.hero", name: "Hero", ownership: {}, effects: new Map()};
    hero.effects.set("exhaustion", {system: {level: 5}});
    game.actors = new Map();
    game.scenes = new Map([["scene", {tokens: [{id: "token", actor: hero}]}]]);
    game.users = [];
    globalThis.foundry = {utils: {deepClone: structuredClone}};
    let created = 0;
    globalThis.CONFIG = {
        ActiveEffect: {documentClass: {ID: {EXHAUSTION: "exhaustion"}}},
        Actor: {documentClass: {async create(data) {
            created++;
            const larva = {id: data._id, name: data.name, img: data.img, prototypeToken: {toObject: () => data.prototypeToken},
                getFlag: (scope, key) => data.flags[scope][key]};
            game.actors.set(larva.id, larva);
            return larva;
        }}}
    };
    const first = await hadesFailure(hero, "larva", true);
    const retry = await hadesFailure(hero, "larva", true);
    assert.equal(created, 1);
    assert.deepEqual(retry, first);
    assert.equal(retry[0].updates[0].actorId, "larva");
});
