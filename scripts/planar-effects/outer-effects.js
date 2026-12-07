import {Constants as C} from "../requests/constants.js";
import {bytopiaEligible, characterAlignment, isGood, parseAlignment, writeAlignment} from "./alignments.js";
import {format, label} from "./state.js";

const effectFlag = "outerPlanarEffect";
const effectPath = `flags.${C.ID}.${effectFlag}`;
const day = 86400;
const blessSources = ["Compendium.dnd5e.spells24.Item.phbsplBless00000", "Compendium.dnd5e.spells.Item.8dzaICjGy6mTUaUr"];
const restorationConditions = ["blinded", "deafened", "paralyzed", "poisoned", "diseased"];
const images = {
    bytopia: "icons/svg/upgrade.svg",
    elysium: "icons/svg/aura.svg"
};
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

function alignmentUpdate(actor, value) {
    return {
        action: "update", documentName: "Actor", parent: actor.parent,
        updates: [{_id: actor.id, "system.details.alignment": value}]
    };
}

function createEffect(actor, data, keepId = false) {
    return {action: "create", documentName: "ActiveEffect", parent: actor, data: [data], keepId};
}

function updateEffect(effect, changes) {
    return {
        action: "update", documentName: "ActiveEffect", parent: effect.parent,
        updates: [{_id: effect.id, ...changes}]
    };
}

function deleteEffect(effect) {
    return {action: "delete", documentName: "ActiveEffect", parent: effect.parent, ids: [effect.id]};
}

export async function exhaustionIncrease(actor) {
    const cls = CONFIG.ActiveEffect.documentClass;
    const id = cls.ID.EXHAUSTION;
    const effect = actor.effects.get(id) ?? actor.effects.find(e => e.statuses.has("exhaustion") && e.type === "condition");
    if (effect) {
        const level = Math.min(effect.system.level + 1, effect.system.maxLevel);
        return level > effect.system.level ? [updateEffect(effect, {"system.level": level})] : [];
    }
    const source = (await cls.fromStatusEffect("exhaustion")).toObject();
    source._id = id;
    source.system.level = 1;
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
    const applied = writeAlignment(original, choice);
    const state = await withBytopiaTimer({kind: "bytopia", original, applied, sceneId}, game.time.worldTime);
    return [
        alignmentUpdate(actor, applied),
        createEffect(actor, {
            name: text("pervasiveGood"), img: images.bytopia,
            description: `<p>${escape(original)} → ${escape(applied)}</p>`,
            flags: {[C.ID]: {[effectFlag]: state}}
        })
    ];
}

async function withBytopiaTimer(state, now) {
    const {total: days} = await new foundry.dice.Roll("1d4").evaluate({allowInteractive: false});
    return {...state, days, deadline: now + days * day};
}

export async function startExistingBytopiaTimer(effect, now) {
    const state = effectState(effect);
    if (!state.days && !state.locked && state.outsideAt == null) {
        const next = await withBytopiaTimer(state, now);
        await commitPlanarUpdates([updateEffect(effect, {[effectPath]: next})]);
    }
}

export function bytopiaTransition(state, inside, now) {
    if (state.locked) return null;
    if (state.outsideAt != null && now - state.outsideAt >= day) return {restore: true};
    if (state.deadline != null && now >= state.deadline) {
        return {state: {...state, remaining: null, deadline: null, locked: true}};
    }
    if (!inside && state.outsideAt == null) {
        const remaining = state.deadline == null ? null : state.deadline - now;
        return {state: {...state, outsideAt: now, remaining, deadline: null}};
    }
    if (inside && state.outsideAt != null) {
        const deadline = state.remaining == null ? null : now + state.remaining;
        return {state: {...state, outsideAt: null, remaining: null, deadline}};
    }
    return null;
}

function restoreBytopia(actor, effect) {
    const {original, applied} = effectState(effect);
    const operations = [deleteEffect(effect)];
    if (parseAlignment(characterAlignment(actor)) === parseAlignment(applied)) {
        operations.unshift(alignmentUpdate(actor, original));
    }
    return operations;
}

export function trackBytopia(actor, effect, inside, now) {
    const change = bytopiaTransition(effectState(effect), inside, now);
    if (!change) return [];
    if (change.restore) return restoreBytopia(actor, effect);
    const updates = {[effectPath]: change.state};
    if (change.state.locked) updates.name = text("pervasiveGoodLocked");
    return [updateEffect(effect, updates)];
}

const joyHistory = "elysiumFailures";

function saveJoyHistory(actor, failures) {
    return {action: "update", documentName: "Actor", parent: actor.parent,
        updates: [{_id: actor.id, [`flags.${C.ID}.${joyHistory}`]: failures}]};
}

export function elysiumOutcome(actor, failed) {
    const effect = planarEffect(actor, "elysium");
    const failures = effect ? effectState(effect).failures : actor.getFlag?.(C.ID, joyHistory) ?? 0;
    if (failures >= 3) return [];
    if (!failed) return effect ? [saveJoyHistory(actor, failures), deleteEffect(effect)] : [];
    const next = failures + 1;
    const name = next === 3 ? text("overwhelmingJoyAbsolute")
        : format("outer.joyStage", {stage: next === 1 ? "I" : "II"});
    const description = `<p>${text(next === 3 ? "joyAbsoluteDescription" : "joyDescription")}</p>`;
    const state = {kind: "elysium", failures: next};
    return [effect ? updateEffect(effect, {name, description, disabled: false, [effectPath]: state})
        : createEffect(actor, {name, description, img: images.elysium, flags: {[C.ID]: {[effectFlag]: state}}})];
}

export function arboreaVisit(start, now) {
    const days = Math.max(0, Math.floor((now - start) / day));
    return {days, dc: 5 + days};
}

export function arboreaOutcome(actor, failed, {dc, effectId}) {
    const effect = planarEffect(actor, "arborea");
    if (effectId) return !failed && effect?.id === effectId ? [deleteEffect(effect)] : [];
    if (!failed || effect) return [];
    return [createEffect(actor, {
        name: text("arboreaLonging"), img: "icons/svg/daze.svg",
        description: `<p>${text("arboreaDescription")}</p>`,
        system: {changes: [{key: "system.rolls.ability.check.mode", type: "add", value: "-1"}]},
        flags: {[C.ID]: {[effectFlag]: {kind: "arborea", dc}}}
    })];
}

export function dispelOuterEffects(actor) {
    const bytopia = planarEffect(actor, "bytopia");
    const elysium = planarEffect(actor, "elysium");
    const arborea = planarEffect(actor, "arborea");
    return [
        ...(arborea ? [deleteEffect(arborea)] : []),
        ...(bytopia ? restoreBytopia(actor, bytopia) : []),
        ...(actor.getFlag?.(C.ID, joyHistory) || elysium ? [saveJoyHistory(actor, 0)] : []),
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
