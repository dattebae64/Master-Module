import {Constants as C, ROOT} from "../requests/constants.js";
import {changedHP, damageSource} from "./damage-source.js";
import {format, isDnd5e, label, report, sceneEffects} from "./state.js";

const macroFlag = "planarEffectsAcheron";
const pendingDefeats = new WeakMap();
const pendingUpdates = new Map();
const handled = new Set();
const defeatOption = "masterModuleAcheronDefeat";
const hpRewards = new Map();
export const inspirationKey = "planarEffectsAcheronInspiration";
const macroCommand = `const effects = game.modules.get("${C.ID}")?.api?.planarEffects;
if (effects) await effects.acheron();
else ui.notifications.warn(game.i18n.localize("${C.ID}.planarEffects.disabled"));`;

export function bloodlustEnabled(scene) {
    const state = sceneEffects(scene);
    return state.bloodlust ?? (state.outerPlane === "acheron");
}

export function opposingTokens(source, target) {
    const {FRIENDLY, HOSTILE, SECRET} = CONST.TOKEN_DISPOSITIONS;
    const hostile = value => value === HOSTILE || (SECRET !== undefined && value === SECRET);
    return (source?.disposition === FRIENDLY && hostile(target?.disposition))
        || (hostile(source?.disposition) && target?.disposition === FRIENDLY);
}

export async function grantAcheron() {
    if (!isDnd5e()) return;
    const selected = globalThis.canvas?.tokens?.controlled ?? [];
    const actor = selected.length === 1 ? selected[0].document.actor : !selected.length ? game.user.character : null;
    if (!await rewardBloodlust(actor)) ui.notifications.warn(label("acheronTarget"));
}

async function rewardBloodlust(actor, quiet = false) {
    const max = actor?.system.attributes?.hp?.max;
    if (!Number.isFinite(max) || max <= 0 || !actor.canUserModify(game.user, "update")) return false;
    const amount = Math.floor(max / 2);
    const attributes = actor.system.attributes;
    const moreHP = (attributes.hp.temp ?? 0) < amount;
    const inspiration = game.settings.get(C.ID, inspirationKey) && attributes.inspiration === false;
    const changes = {};
    if (moreHP) changes["system.attributes.hp.temp"] = amount;
    if (inspiration) changes["system.attributes.inspiration"] = true;
    if (Object.keys(changes).length) await actor.update(changes);
    if (moreHP || (!quiet && !inspiration)) {
        ui.notifications.info(format(moreHP ? "acheronGranted" : "acheronUnchanged", {actor: actor.name, amount}));
    }
    if (inspiration) ui.notifications.info(format("inspirationGranted", {actor: actor.name}));
    return true;
}

function enqueueReward(actor) {
    const previous = hpRewards.get(actor.uuid) ?? Promise.resolve();
    const next = previous.then(() => rewardBloodlust(actor, true)).catch(report);
    hpRewards.set(actor.uuid, next);
    void next.finally(() => { if (hpRewards.get(actor.uuid) === next) hpRewards.delete(actor.uuid); });
}

function forwardDefeat(target, changes, options) {
    const defeat = pendingUpdates.get(target?.uuid);
    if (!defeat || changedHP(changes) !== 0) return;
    pendingUpdates.delete(target.uuid);
    options[defeatOption] = defeat;
}

function finishDefeat(target, defeat) {
    if (!defeat || handled.has(defeat.id) || target?.uuid !== defeat.target || target.system.attributes.hp.value !== 0) return;
    const message = defeat.messageId && game.messages.get(defeat.messageId);
    const {scene, source, sourceToken, targetToken} = damageSource(target, {originatingMessage: message, midi: defeat.midi});
    if (scene?.id !== defeat.sceneId || source?.uuid !== defeat.source || !bloodlustEnabled(scene)
        || !opposingTokens(sourceToken, targetToken) || !source.canUserModify(game.user, "update")) return;
    handled.add(defeat.id);
    setTimeout(() => handled.delete(defeat.id), 10_000);
    enqueueReward(source);
}

export function registerBloodlust() {
    Hooks.on("dnd5e.preApplyDamage", (target, _amount, updates, options) => {
        if (!options || options.midiUndo) return;
        pendingDefeats.get(options)?.delete(target.uuid);
        pendingUpdates.delete(target.uuid);
        if (!(target.system.attributes?.hp?.value > 0) || changedHP(updates) !== 0) return;
        const {scene, message, source, sourceToken, targetToken} = damageSource(target, options);
        if (!scene || !bloodlustEnabled(scene) || !source || source.uuid === target.uuid
            || !opposingTokens(sourceToken, targetToken)) return;
        const authority = source.canUserModify(game.user, "update") ? game.user : game.users.activeGM;
        if (!authority) return;
        const defeat = {
            id: foundry.utils.randomID(), sceneId: scene.id, target: target.uuid, source: source.uuid,
            messageId: message?.id, userId: authority.id,
            midi: {sourceActorUuid: source.uuid, sourceTokenUuid: sourceToken.uuid, targetUuid: targetToken.uuid}
        };
        const targets = pendingDefeats.get(options) ?? new Map();
        targets.set(target.uuid, defeat);
        pendingDefeats.set(options, targets);
        pendingUpdates.set(target.uuid, defeat);
        setTimeout(() => { if (pendingUpdates.get(target.uuid) === defeat) pendingUpdates.delete(target.uuid); }, 2000);
    });
    Hooks.on("dnd5e.applyDamage", (target, _amount, options) => {
        const targets = pendingDefeats.get(options);
        const defeat = targets?.get(target.uuid);
        targets?.delete(target.uuid);
        if (defeat?.userId === game.user.id) finishDefeat(target, defeat);
    });
    const updated = (target, changes, options) => {
        const defeat = options?.[defeatOption];
        if (defeat?.userId === game.user.id && changedHP(changes) === 0) finishDefeat(target, defeat);
    };
    Hooks.on("preUpdateActor", forwardDefeat);
    Hooks.on("updateActor", updated);
    Hooks.on("preUpdateToken", (token, changes, options) => {
        if (!token.actorLink) forwardDefeat(token.actor, changes, options);
    });
    Hooks.on("updateToken", (token, changes, options) => {
        if (!token.actorLink) updated(token.actor, changes, options);
    });
}

export async function createAcheronMacro() {
    if (!game.user.isGM || !isDnd5e()) return;
    let macro = game.macros.find(entry => entry.getFlag(C.ID, macroFlag));
    macro ??= await CONFIG.Macro.documentClass.create({
        name: label("acheronMacro"),
        type: "script",
        command: macroCommand,
        img: `${ROOT}/assets/planar-portals/icons/acheron.png`,
        ownership: {default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER},
        flags: {[C.ID]: {[macroFlag]: true}}
    });
    if (["Ахерон · Временные ХП", "Acheron · Temporary HP"].includes(macro?.name)) {
        await macro.update({name: label("acheronMacro")});
    }
    await macro?.sheet?.render({force: true});
}
