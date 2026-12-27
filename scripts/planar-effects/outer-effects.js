import {Constants as C} from "../requests/constants.js";
import {bytopiaEligible, characterAlignment, isGood, parseAlignment, writeAlignment} from "./alignments.js";
import {format, label, sceneEffects} from "./state.js";

export const effectFlag = "outerPlanarEffect";
export const effectPath = `flags.${C.ID}.${effectFlag}`;
export const day = 86400;
const exhaustionFlag = "planarExhaustion";
const blessSources = ["Compendium.dnd5e.spells24.Item.phbsplBless00000", "Compendium.dnd5e.spells.Item.8dzaICjGy6mTUaUr"];
const restorationConditions = ["blinded", "deafened", "paralyzed", "poisoned", "diseased"];
export const alignmentPlanes = {bytopia: "bytopia", nineHells: "nine-hells", mechanusOrder: "mechanus"};
const alignmentNames = {bytopia: "pervasiveGood", nineHells: "nineHells", mechanusOrder: "mechanusOrder"};
const text = key => label(`outer.${key}`);
const escape = value => String(value).replace(/[&<>]/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"})[char]);

export async function commitPlanarUpdates(operations) {
    if (!operations.length) return;
    const result = await foundry.documents.modifyBatch(operations);
    if (result?.length !== operations.length || result.some((entries, index) => {
        const {data, updates, ids} = operations[index];
        return entries.length !== (data ?? updates ?? ids).length;
    })) throw new Error("Foundry did not apply all planar effect updates");
}

export const effectState = effect => effect?.getFlag(C.ID, effectFlag);
export const planarEffect = (actor, kind) => actor.effects.find(effect => effectState(effect)?.kind === kind);

export function alignmentUpdate(actor, value, changes = {}) {
    return {
        action: "update", documentName: "Actor", parent: actor.parent,
        updates: [{_id: actor.id, "system.details.alignment": value, ...changes}]
    };
}

export function createEffect(actor, data, keepId = false) {
    return {action: "create", documentName: "ActiveEffect", parent: actor, data: [data], keepId};
}

export function updateEffect(effect, changes) {
    return {
        action: "update", documentName: "ActiveEffect", parent: effect.parent,
        updates: [{_id: effect.id, ...changes}]
    };
}

export function deleteEffect(effect) {
    return {action: "delete", documentName: "ActiveEffect", parent: effect.parent, ids: [effect.id]};
}

export async function rollStayDuration(actor, formula, title) {
    const roll = await new foundry.dice.Roll(formula).evaluate({allowInteractive: false});
    const whisper = [...game.users.values()].filter(user => user.isGM).map(user => user.id);
    const message = await roll.toMessage({
        speaker: CONFIG.ChatMessage.documentClass.getSpeaker({actor}), whisper, blind: true,
        flavor: format("outer.planarStayRoll", {effect: label(title), days: roll.total})
    }, {create: false});
    return {days: roll.total, operation: {action: "create", documentName: "ChatMessage", data: [{...message, whisper, blind: true}]}};
}

export function exhaustionEffect(actor) {
    return actor.effects.get(CONFIG.ActiveEffect.documentClass.ID.EXHAUSTION)
        ?? actor.effects.find(e => e.statuses.has("exhaustion") && e.type === "condition");
}

function planarExhaustion(effect) {
    const hades = effect?.getFlag?.(C.ID, "hadesExhaustion") ?? 0;
    return effect?.getFlag?.(C.ID, exhaustionFlag) ?? hades + Number(Boolean(effect?.getFlag?.(C.ID, "windExhaustion")));
}

export function trackExhaustionRecovery(effect, changes, options) {
    if (options?.masterModulePlanarReset || !effect.getFlag(C.ID, exhaustionFlag)) return;
    const level = changes["system.level"] ?? changes.system?.level;
    if (Number.isFinite(level) && level < planarExhaustion(effect)) {
        changes[`flags.${C.ID}.${exhaustionFlag}`] = level;
    }
}

export function removePlanarExhaustion(actor, sceneId) {
    const effect = exhaustionEffect(actor);
    const count = planarExhaustion(effect);
    if (!effect || !count || (sceneId && effect.getFlag(C.ID, "planarExhaustionScene") !== sceneId)) return [];
    const remaining = effect.system.level - count;
    const operation = remaining <= 0 ? deleteEffect(effect) : updateEffect(effect, {
        "system.level": remaining,
        ...Object.fromEntries([exhaustionFlag, "hadesExhaustion", "windExhaustion", "planarExhaustionScene"].map(key => [`flags.${C.ID}.-=${key}`, null]))
    });
    return [{...operation, masterModulePlanarReset: true}];
}

export async function exhaustionIncrease(actor, {wind = false, hades = false, sceneId} = {}) {
    const cls = CONFIG.ActiveEffect.documentClass;
    const id = cls.ID.EXHAUSTION;
    const effect = exhaustionEffect(actor);
    if (effect) {
        const level = Math.min(effect.system.level + 1, effect.system.maxLevel);
        if (level <= effect.system.level) return [];
        const changes = {"system.level": level, [`flags.${C.ID}.${exhaustionFlag}`]: planarExhaustion(effect) + 1};
        if (sceneId && !planarExhaustion(effect)) changes[`flags.${C.ID}.planarExhaustionScene`] = sceneId;
        else if (effect.getFlag?.(C.ID, "planarExhaustionScene") && effect.getFlag(C.ID, "planarExhaustionScene") !== sceneId) {
            changes[`flags.${C.ID}.-=planarExhaustionScene`] = null;
        }
        if (hades) changes[`flags.${C.ID}.hadesExhaustion`] = (effect.getFlag?.(C.ID, "hadesExhaustion") ?? 0) + 1;
        const windMadness = wind && level === 6;
        if (windMadness) changes[`flags.${C.ID}.windExhaustion`] = true;
        else if (effect.getFlag?.(C.ID, "windExhaustion")) changes[`flags.${C.ID}.-=windExhaustion`] = null;
        const operations = [updateEffect(effect, changes)];
        if (windMadness && !planarEffect(actor, "pandemoniumMadness")) {
            operations.push(createEffect(actor, {
                name: text("pandemoniumMadness"), img: "icons/svg/daze.svg",
                description: `<p>${text("pandemoniumMadnessDescription")}</p>`,
                flags: {[C.ID]: {[effectFlag]: {kind: "pandemoniumMadness", sceneId}}}
            }));
        }
        return operations;
    }
    const source = (await cls.fromStatusEffect("exhaustion")).toObject();
    source._id = id;
    source.system.level = 1;
    source.flags = {...source.flags, [C.ID]: {...source.flags?.[C.ID], [exhaustionFlag]: 1, ...(sceneId ? {planarExhaustionScene: sceneId} : {}), ...(hades ? {hadesExhaustion: 1} : {})}};
    return [createEffect(actor, source, true)];
}

export async function imposeBytopia(actor, sceneId) {
    if (planarEffect(actor, "bytopia") || !bytopiaEligible(parseAlignment(characterAlignment(actor)))) return [];
    const {DialogV2} = foundry.applications.api;
    const choice = await DialogV2.wait({
        window: {title: text("bytopia")},
        modal: true,
        content: `<p>${format("outer.bytopiaChoice", {actor: escape(actor.name)})}</p>`,
        buttons: [
            {action: "lg", label: text("lawfulGood"), default: true},
            {action: "ng", label: text("neutralGood")}
        ],
        rejectClose: false
    });
    if (choice !== "lg" && choice !== "ng") return null;
    const original = characterAlignment(actor);
    if (planarEffect(actor, "bytopia") || !bytopiaEligible(parseAlignment(original))) return [];
    return imposePlanarAlignment(actor, "bytopia", sceneId, choice);
}

export async function imposePlanarAlignment(actor, kind, sceneId, alignment) {
    const original = characterAlignment(actor);
    const previous = parseAlignment(original);
    if (!previous || previous === alignment || planarEffect(actor, kind)) return [];
    if (kind === "nineHells" && previous.endsWith("e")) return [];
    const applied = writeAlignment(original, alignment);
    const activeSceneId = game.scenes?.active?.id ?? null;
    const scene = game.scenes?.get(sceneId);
    const state = {kind, original, applied, sceneId, implicitPlane: Boolean(scene && !sceneEffects(scene).outerPlane),
        originActive: sceneId === activeSceneId ? null : activeSceneId};
    const timer = kind === "mechanusOrder" ? null : await rollStayDuration(actor, "1d4", `outer.${alignmentNames[kind]}`);
    if (timer) Object.assign(state, {days: timer.days, deadline: game.time.worldTime + timer.days * day});
    return [
        alignmentUpdate(actor, applied),
        createEffect(actor, {
            name: text(alignmentNames[kind]), img: "icons/svg/upgrade.svg",
            description: alignmentDescription(state),
            flags: {[C.ID]: {[effectFlag]: state}}
        }),
        ...(timer ? [timer.operation] : [])
    ];
}

export async function startExistingBytopiaTimer(effect, now) {
    const state = effectState(effect);
    if (!state.days && !state.locked && state.outsideAt == null) {
        const {days, operation} = await rollStayDuration(effect.parent, "1d4", "outer.pervasiveGood");
        const next = {...state, days, deadline: now + days * day};
        await commitPlanarUpdates([updateEffect(effect, {[effectPath]: next}), operation]);
    }
}

export function alignmentTransition(state, inside, now) {
    if (state.locked) return null;
    if (state.outsideAt != null && now - state.outsideAt >= day) return {restore: true};
    if (state.deadline != null && now >= state.deadline) {
        return {state: {...state, remaining: null, deadline: null, locked: true}};
    }
    if (!inside && state.outsideAt == null) {
        const remaining = state.deadline == null ? null : state.deadline - now;
        return {state: {...state, outsideAt: now, remaining, deadline: null, originActive: null}};
    }
    if (inside && state.outsideAt != null) {
        const deadline = state.remaining == null ? null : now + state.remaining;
        return {state: {...state, outsideAt: null, remaining: null, deadline}};
    }
    return null;
}

function restoreAlignment(actor, effect) {
    const {original, applied} = effectState(effect);
    const operations = [deleteEffect(effect)];
    const active = alignmentEffects(actor);
    const successor = active.slice(active.indexOf(effect) + 1).find(entry => sameAlignment(effectState(entry).original, applied));
    if (successor) {
        const state = {...effectState(successor), original};
        operations.unshift(updateEffect(successor, {[`${effectPath}.original`]: original, description: alignmentDescription(state)}));
    } else if (sameAlignment(characterAlignment(actor), applied)) {
        operations.unshift(alignmentUpdate(actor, original));
    }
    return operations;
}

const sameAlignment = (first, second) => Boolean(parseAlignment(first) && parseAlignment(first) === parseAlignment(second));
const alignmentEffects = actor => actor.effects.filter(effect => Object.hasOwn(alignmentPlanes, effectState(effect)?.kind))
    .sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0));

function alignmentDescription(state) {
    const notes = state.locked ? "planarStayDescriptionLocked" : state.outsideAt != null ? "planarStayDescriptionOutside"
        : state.kind === "mechanusOrder" ? "planarStayDescriptionOrder" : "planarStayDescriptionInside";
    return `<p>${escape(state.original)} → ${escape(state.applied)}</p><p>${text(notes)}</p>`;
}

export function trackPlanarAlignment(actor, effect, inside, now, {departedFrom, sceneId} = {}) {
    const state = effectState(effect);
    const physicallyDeparted = state.departedFrom && sceneId && state.departedFrom !== sceneId;
    const canStay = !departedFrom && (!state.departedFrom || physicallyDeparted) && inside;
    const change = alignmentTransition(state, canStay, now);
    if (physicallyDeparted && !change) return [updateEffect(effect, {[`${effectPath}.departedFrom`]: null})];
    if (!change) return [];
    if (change.restore) return restoreAlignment(actor, effect);
    if (departedFrom && !change.state.locked) change.state.departedFrom = departedFrom;
    if (physicallyDeparted) change.state.departedFrom = null;
    const updates = {[effectPath]: change.state, description: alignmentDescription(change.state)};
    if (change.state.locked) {
        updates.name = text(change.state.kind === "nineHells" ? "pervasiveEvilLocked" : "pervasiveGoodLocked");
    }
    return [updateEffect(effect, updates)];
}

const joyHistory = "elysiumFailures";

function saveJoyHistory(actor, failures) {
    return {action: "update", documentName: "Actor", parent: actor.parent,
        updates: [{_id: actor.id, [`flags.${C.ID}.${joyHistory}`]: failures}]};
}

export function elysiumOutcome(actor, failed, sceneId) {
    const effect = planarEffect(actor, "elysium");
    const failures = effect ? effectState(effect).failures : actor.getFlag?.(C.ID, joyHistory) ?? 0;
    if (failures >= 3) return [];
    if (!failed) return effect ? [saveJoyHistory(actor, failures), deleteEffect(effect)] : [];
    const next = failures + 1;
    const name = next === 3 ? text("overwhelmingJoyAbsolute")
        : format("outer.joyStage", {stage: next === 1 ? "I" : "II"});
    const description = `<p>${text(next === 3 ? "joyAbsoluteDescription" : "joyDescription")}</p>`;
    const state = {kind: "elysium", failures: next, ...(sceneId && {sceneId})};
    return [effect ? updateEffect(effect, {name, description, disabled: false, [effectPath]: state})
        : createEffect(actor, {name, description, img: "icons/svg/aura.svg", flags: {[C.ID]: {[effectFlag]: state}}})];
}

export function arboreaVisit(start, now) {
    const days = Math.max(0, Math.floor((now - start) / day));
    return {days, dc: 5 + days};
}

const arboreaChecks = [
    ...["str", "dex", "con", "int", "wis", "cha"].map(ability => ({
        key: `system.abilities.${ability}.check.roll.mode`, type: "add", value: "-1"
    })),
    ...["skill", "tool"].map(category => ({key: `flags.midi-qol.disadvantage.${category}.all`, type: "override", value: "true"}))
];

export function migrateArboreaLonging(actor) {
    const effect = planarEffect(actor, "arborea");
    if (!effect?.system?.changes?.some(change => change.key === "system.rolls.ability.check.mode")) return [];
    return [updateEffect(effect, {"system.changes": arboreaChecks,
        description: `<p>${format("outer.arboreaDescription", {dc: effectState(effect).dc})}</p>`})];
}

export function arboreaOutcome(actor, failed, {dc, effectId, sceneId}) {
    const effect = planarEffect(actor, "arborea");
    if (effectId) return !failed && effect?.id === effectId ? [deleteEffect(effect)] : [];
    if (!failed || effect) return [];
    return [createEffect(actor, {
        name: text("arboreaLonging"), type: "base", img: "icons/svg/daze.svg",
        description: `<p>${format("outer.arboreaDescription", {dc})}</p>`,
        system: {changes: arboreaChecks},
        flags: {[C.ID]: {[effectFlag]: {kind: "arborea", dc, ...(sceneId && {sceneId})}}}
    })];
}

export function dispelOuterEffects(actor, sceneId) {
    const own = state => !sceneId || state?.sceneId === sceneId;
    const local = kind => {
        const effect = planarEffect(actor, kind);
        if (own(effectState(effect))) return effect;
    };
    const chain = alignmentEffects(actor).reverse();
    const starting = characterAlignment(actor);
    const saved = actor.getFlag?.(C.ID, "abyssAlignment");
    // Never rewind another scene's alignment through a shared history.
    const shared = chain.some(effect => !own(effectState(effect))) || (saved && !own(saved));
    const alignments = shared ? [] : chain;
    const abyss = shared ? null : saved;
    const history = alignments.map(effectState);
    if (abyss?.applied) history.push(abyss);
    // Each applied alignment identifies its predecessor, even for old Abyss flags without timestamps.
    let original = starting;
    while (history.length) {
        const index = history.findIndex(state => sameAlignment(original, state.applied));
        if (index < 0) break;
        original = history.splice(index, 1)[0].original;
    }
    const elysium = local("elysium");
    const arborea = local("arborea");
    return [
        ...(arborea ? [deleteEffect(arborea)] : []),
        ...(original !== starting || abyss?.applied ? [alignmentUpdate(actor, original,
            abyss?.applied ? {[`flags.${C.ID}.-=abyssAlignment`]: null} : {})] : []),
        ...alignments.map(deleteEffect),
        ...((!sceneId && actor.getFlag?.(C.ID, joyHistory)) || elysium ? [saveJoyHistory(actor, 0)] : []),
        ...(elysium ? [deleteEffect(elysium)] : [])
    ];
}

function conditionLabel(id) {
    return game.i18n.localize(CONFIG.statusEffects.find(status => status.id === id)?.name ?? id);
}

export async function lesserRestoration(actor) {
    const effects = [...actor.allApplicableEffects()].filter(effect => effect.active
        && (effect.parent === actor || effect.parent?.parent === actor));
    const conditions = restorationConditions.filter(id => effects.some(effect => effect.statuses.has(id)));
    if (!conditions.length) return;
    let condition = conditions[0];
    if (conditions.length > 1) {
        condition = await foundry.applications.api.DialogV2.wait({
            window: {title: text("restoration")},
            modal: true,
            content: `<p>${format("outer.restorationChoice", {actor: escape(actor.name)})}</p>`,
            buttons: conditions.map(id => ({action: id, label: conditionLabel(id)})),
            rejectClose: false
        });
    }
    if (!conditions.includes(condition)) return;
    const updates = effects.filter(effect => effect.active && effect.statuses.has(condition)).map(effect => {
        const statuses = [...effect.statuses].filter(id => id !== condition);
        if (statuses.length) return updateEffect(effect, {statuses});
        return effect.parent === actor ? deleteEffect(effect) : updateEffect(effect, {disabled: true});
    });
    await commitPlanarUpdates(updates);
}

let blessSource;
function srdBless() {
    if (blessSource) return blessSource;
    blessSource = (async () => {
        for (const uuid of blessSources) {
            const spell = await fromUuid(uuid, {strict: false});
            const effect = spell?.effects.find(e => e.system.changes?.some(change => change.value === "1d4"));
            if (effect) return {uuid, data: effect.toObject()};
        }
        throw new Error("D&D 5e SRD Bless active effect is unavailable");
    })().catch(error => {
        blessSource = undefined;
        throw error;
    });
    return blessSource;
}

function isBless(effect) {
    const origin = effect.system?.origin;
    const sources = [origin?.item, origin?.activity, effect.origin, effect._stats?.compendiumSource, effect._stats?.duplicateSource];
    return sources.some(uuid => {
        if (!uuid) return false;
        if (blessSources.some(source => uuid === source || uuid.startsWith(`${source}.ActiveEffect.`))) return true;
        const document = fromUuidSync(uuid, {strict: false});
        return [document, document?.item, document?.parent].some(source => source?.system?.identifier === "bless");
    });
}

export async function syncCelestiaBless(actor, sceneId, {inside, manual = false, off = false}) {
    const ownBless = planarEffect(actor, "celestia");
    const good = isGood(parseAlignment(characterAlignment(actor)));
    if (off || !good || (!inside && !effectState(ownBless)?.manual)) {
        if (ownBless) await commitPlanarUpdates([deleteEffect(ownBless)]);
        return false;
    }
    const spellAlreadyActive = [...actor.allApplicableEffects()].some(effect =>
        effect !== ownBless && effect.active && isBless(effect));
    if (ownBless) {
        const changes = {};
        if (ownBless.disabled !== spellAlreadyActive) changes.disabled = spellAlreadyActive;
        if (inside && !manual && effectState(ownBless).manual) changes[effectPath] = {kind: "celestia", sceneId, manual};
        if (Object.keys(changes).length) {
            await commitPlanarUpdates([updateEffect(ownBless, changes)]);
        }
        return true;
    }
    const source = await srdBless();
    if (planarEffect(actor, "celestia")) return true;
    const {_id, _stats, ...data} = foundry.utils.deepClone(source.data);
    await commitPlanarUpdates([createEffect(actor, {
        ...data, origin: source.uuid, name: text("bless"), duration: {}, start: null, disabled: spellAlreadyActive, transfer: false,
        flags: {...data.flags, [C.ID]: {[effectFlag]: {kind: "celestia", sceneId, manual}}}
    })]);
    return true;
}
