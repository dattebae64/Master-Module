import {Constants as C, ROOT} from "../requests/constants.js";
import {format, isDnd5e, label, report, sceneEffects, viewedScene} from "./state.js";

const macroFlag = "planarEffectsAcheron";
const pendingDefeats = new WeakMap();
export const inspirationKey = "planarEffectsAcheronInspiration";
const macroCommand = `const effects = game.modules.get("${C.ID}")?.api?.planarEffects;
if (effects) await effects.acheron();
else ui.notifications.warn(game.i18n.localize("${C.ID}.planarEffects.disabled"));`;

export function bloodlustEnabled(scene) {
    const state = sceneEffects(scene);
    return state.bloodlust ?? (state.outerPlane === "acheron");
}

export function opposingTokens(source, target) {
    const {FRIENDLY, HOSTILE} = CONST.TOKEN_DISPOSITIONS;
    return (source?.disposition === FRIENDLY && target?.disposition === HOSTILE)
        || (source?.disposition === HOSTILE && target?.disposition === FRIENDLY);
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

export function registerBloodlust() {
    Hooks.on("dnd5e.preApplyDamage", (target, amount, updates, options) => {
        if (!options || !Number.isFinite(amount) || !amount) return;
        pendingDefeats.get(options)?.delete(target.uuid);
        const hp = target.system.attributes?.hp?.value;
        if (!(hp > 0) || (updates["system.attributes.hp.value"] ?? updates.system?.attributes?.hp?.value) !== 0) return;

        const midi = options.midi;
        const speaker = options.origin?.speaker;
        const targetReference = midi?.targetUuid ?? options.origin?.system?.targets?.find(entry => entry.actor === target.uuid)?.token;
        const targetToken = (targetReference && foundry.utils.fromUuidSync(targetReference)) || target.token;
        const scene = targetToken?.parent ?? (speaker?.scene && game.scenes.get(speaker.scene)) ?? viewedScene();
        if (!scene || !bloodlustEnabled(scene)) return;
        const source = midi?.sourceActorUuid ? foundry.utils.fromUuidSync(midi.sourceActorUuid)
            : speaker && CONFIG.ChatMessage.documentClass.getSpeakerActor(speaker);
        if (!source || source.uuid === target.uuid) return;
        const sourceToken = (midi?.sourceTokenUuid && foundry.utils.fromUuidSync(midi.sourceTokenUuid))
            || (speaker?.token && scene.tokens.get(speaker.token)) || source.token
            || scene.tokens.find(token => token.actor?.uuid === source.uuid);
        const defeated = targetToken ?? scene.tokens.find(token => token.actor?.uuid === target.uuid);
        if (!opposingTokens(sourceToken, defeated)) return;
        const targets = pendingDefeats.get(options) ?? new Map();
        targets.set(target.uuid, source);
        pendingDefeats.set(options, targets);
    });
    Hooks.on("dnd5e.applyDamage", (target, _amount, options) => {
        const targets = pendingDefeats.get(options);
        const source = targets?.get(target.uuid);
        targets?.delete(target.uuid);
        if (source && target.system.attributes?.hp?.value === 0) rewardBloodlust(source, true).catch(report);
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
