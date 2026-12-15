import {accepts} from "./targets.js";
import {Constants as C, ROOT} from "../requests/constants.js";
import {changedHP, damageSource} from "./damage-source.js";
import {format, isDnd5e, label, report, sceneEffects, viewedScene} from "./state.js";

const macroFlag = "planarEffectsAcheron";
const pendingDefeats = new WeakMap();
const pendingUpdates = new Map();
const sentDefeats = new Map();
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
    const {FRIENDLY, HOSTILE, SECRET, NEUTRAL = 0} = CONST.TOKEN_DISPOSITIONS;
    const side = token => {
        if (token?.disposition === FRIENDLY) return FRIENDLY;
        if (token?.disposition === HOSTILE || (SECRET !== undefined && token?.disposition === SECRET)) return HOSTILE;
        if (token?.disposition !== NEUTRAL || !token.actor) return;
        // A neutral token has no explicit side. Use the character's role at the table.
        if (token.actor.hasPlayerOwner || token.actor.type === "character") return FRIENDLY;
        if (token.actor.type === "npc") return HOSTILE;
    };
    const attacker = side(source), defender = side(target);
    if ((attacker === FRIENDLY && defender === HOSTILE) || (attacker === HOSTILE && defender === FRIENDLY)) return true;

    // Foundry's disposition is relative to the party. Two GM combatants with the default
    // hostile disposition can fight each other, so their shared disposition does not rule out a defeat.
    if (!target?.actor || source?.actor?.hasPlayerOwner !== false || source.actor === target.actor) return false;
    const partyIndependent = token => [HOSTILE, NEUTRAL].includes(token.disposition)
        || (SECRET !== undefined && token.disposition === SECRET);
    return ["npc", "character"].includes(source.actor.type) && partyIndependent(source) && partyIndependent(target);
}

export async function grantAcheron() {
    if (!isDnd5e() || sceneEffects().modernRules === false) return;
    const selected = globalThis.canvas?.tokens?.controlled ?? [];
    const actor = selected.length === 1 ? selected[0].document.actor : !selected.length ? game.user.character : null;
    if (!accepts(viewedScene(), actor) || !await rewardBloodlust(actor)) ui.notifications.warn(label("acheronTarget"));
}

async function rewardBloodlust(actor, quiet = false) {
    const max = actor?.system.attributes?.hp?.max;
    if (!Number.isFinite(max) || max <= 0 || !actor.canUserModify(game.user, "update")) return false;
    const amount = Math.floor(max / 2);
    const attributes = actor.system.attributes;
    const moreHP = (attributes.hp.temp ?? 0) < amount;
    const inspiration = game.settings.get(C.ID, inspirationKey) && attributes.inspiration === false;
    const changes = {};
    if (moreHP) {
        if (typeof actor.applyTempHP === "function") await actor.applyTempHP(amount);
        else changes["system.attributes.hp.temp"] = amount;
    }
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
    const hit = pendingUpdates.get(target?.uuid);
    if (!hit || changedHP(changes) !== 0) return;
    pendingUpdates.delete(target.uuid);
    sentDefeats.set(hit.defeat.id, hit);
    setTimeout(() => sentDefeats.delete(hit.defeat.id), 10_000);
    options[defeatOption] = hit.defeat;
}

function finishDefeat(target, defeat, context) {
    if (!defeat || handled.has(defeat.id) || target?.uuid !== defeat.target || target.system.attributes.hp.value !== 0) return;
    const {scene, source, sourceToken, targetToken} = context;
    if (scene?.id !== defeat.sceneId || source?.uuid !== defeat.source || !bloodlustEnabled(scene) || !accepts(scene, source)
        || !opposingTokens(sourceToken, targetToken) || !source.canUserModify(game.user, "update")) return;
    handled.add(defeat.id);
    setTimeout(() => handled.delete(defeat.id), 10_000);
    enqueueReward(source);
}

export function registerBloodlust() {
    Hooks.on("dnd5e.preApplyDamage", (target, amount, updates, options) => {
        pendingUpdates.delete(target.uuid);
        if (!options) return;
        pendingDefeats.get(options)?.delete(target.uuid);
        if (options.midiUndo || !(amount > 0)) return;
        if (!(target.system.attributes?.hp?.value > 0) || changedHP(updates) !== 0) return;
        const context = damageSource(target, options);
        const {scene, message, source, sourceToken, targetToken} = context;
        if (!scene || !bloodlustEnabled(scene) || !accepts(scene, source) || !source || source.uuid === target.uuid
            || !opposingTokens(sourceToken, targetToken)) return;
        const authority = source.canUserModify(game.user, "update") ? game.user : game.users.activeGM;
        if (!authority) return;
        const defeat = {
            id: foundry.utils.randomID(), sceneId: scene.id, target: target.uuid, source: source.uuid,
            messageId: message?.id, userId: authority.id
        };
        const targets = pendingDefeats.get(options) ?? new Map();
        const hit = {defeat, context};
        targets.set(target.uuid, hit);
        pendingDefeats.set(options, targets);
        pendingUpdates.set(target.uuid, hit);
        setTimeout(() => { if (pendingUpdates.get(target.uuid) === hit) pendingUpdates.delete(target.uuid); }, 2000);
    });
    Hooks.on("dnd5e.applyDamage", (target, _amount, options) => {
        const targets = pendingDefeats.get(options);
        const hit = targets?.get(target.uuid);
        targets?.delete(target.uuid);
        if (hit?.defeat.userId === game.user.id) finishDefeat(target, hit.defeat, hit.context);
    });
    const updated = (target, changes, options) => {
        const defeat = options?.[defeatOption];
        if (defeat?.userId !== game.user.id || changedHP(changes) !== 0) return;
        const sent = sentDefeats.get(defeat.id);
        if (sent) {
            sentDefeats.delete(defeat.id);
            return finishDefeat(target, sent.defeat, sent.context);
        }
        // The receiving GM resolves the source from the saved roll, not from update options.
        const card = defeat.messageId && game.messages.get(defeat.messageId);
        if (game.users.activeGM !== game.user || !card) return;
        const context = damageSource(target, {originatingMessage: card});
        const author = context.message?.author ?? card.author;
        if (!author || !context.source?.testUserPermission(author, "OWNER")) return;
        finishDefeat(target, defeat, context);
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
