import {Constants as C, ROOT} from "../requests/constants.js";
import {changedHP, damageSource} from "./damage-source.js";
import {format, isDnd5e, label, report, sceneEffects} from "./state.js";

const macroFlag = "planarEffectsAcheron";
const pendingDefeats = new WeakMap();
const pendingAuthority = new Map();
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
    const defeat = pendingAuthority.get(target?.uuid);
    if (!defeat || changedHP(changes) !== 0) return;
    pendingAuthority.delete(target.uuid);
    options[defeatOption] = defeat;
}

function finishForwardedDefeat(target, changes, options) {
    const defeat = options?.[defeatOption];
    if (!defeat || game.users.activeGM !== game.user || changedHP(changes) !== 0
        || target?.uuid !== defeat.target || target.system.attributes.hp.value !== 0) return;
    const message = game.messages.get(defeat.messageId);
    if (!message) return;
    const {scene, source, sourceToken, targetToken} = damageSource(target, {originatingMessage: message});
    if (scene?.id === defeat.sceneId && source?.uuid === defeat.source && bloodlustEnabled(scene)
        && opposingTokens(sourceToken, targetToken)) enqueueReward(source);
}

export function registerBloodlust() {
    Hooks.on("dnd5e.preApplyDamage", (target, amount, updates, options) => {
        if (!options || !Number.isFinite(amount) || !amount) return;
        pendingDefeats.get(options)?.delete(target.uuid);
        pendingAuthority.delete(target.uuid);
        if (!(target.system.attributes?.hp?.value > 0) || changedHP(updates) !== 0) return;
        const {scene, message, source, sourceToken, targetToken} = damageSource(target, options);
        if (!scene || !bloodlustEnabled(scene) || !source || source.uuid === target.uuid
            || !opposingTokens(sourceToken, targetToken)) return;
        if (!source.canUserModify(game.user, "update")) {
            if (!game.users.activeGM || !message?.id) return;
            const defeat = {sceneId: scene.id, target: target.uuid, source: source.uuid, messageId: message.id};
            pendingAuthority.set(target.uuid, defeat);
            setTimeout(() => { if (pendingAuthority.get(target.uuid) === defeat) pendingAuthority.delete(target.uuid); }, 2000);
            return;
        }
        const targets = pendingDefeats.get(options) ?? new Map();
        targets.set(target.uuid, source);
        pendingDefeats.set(options, targets);
    });
    Hooks.on("dnd5e.applyDamage", (target, _amount, options) => {
        const targets = pendingDefeats.get(options);
        const source = targets?.get(target.uuid);
        targets?.delete(target.uuid);
        if (source && target.system.attributes?.hp?.value === 0) enqueueReward(source);
    });
    Hooks.on("preUpdateActor", forwardDefeat);
    Hooks.on("updateActor", finishForwardedDefeat);
    Hooks.on("preUpdateToken", (token, changes, options) => {
        if (!token.actorLink && changes.delta) forwardDefeat(token.actor, changes.delta, options);
    });
    Hooks.on("updateToken", (token, changes, options) => {
        if (!token.actorLink && changes.delta) finishForwardedDefeat(token.actor, changes.delta, options);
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
