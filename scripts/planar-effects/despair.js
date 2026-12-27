import {Constants as C, ROOT} from "../requests/constants.js";
import {commitPlanarUpdates, createEffect, deleteEffect, effectFlag, planarEffect} from "./outer-effects.js";
import {format, label, report} from "./state.js";

const text = key => label(`outer.${key}`);
const icon = `${ROOT}/assets/planar-portals/icons/shadowfell.png`;
const mentalAbilities = ["int", "wis", "cha"];
const modes = {
    apathy: ["attributes.death.roll.mode", "attributes.init.roll.mode"],
    dread: ["rolls.ability.save.mode"],
    madness: mentalAbilities.flatMap(ability => ["check", "save"].map(type => `abilities.${ability}.${type}.roll.mode`))
};

export const despairVariant = total => total <= 3 ? "apathy" : total <= 5 ? "dread" : "madness";

export function replaceDespair(actor, variant, plane = "shadowfell", sceneId) {
    const previous = planarEffect(actor, "despair");
    return [
        ...(previous ? [deleteEffect(previous)] : []),
        createEffect(actor, {
            name: text(`despairVariants.${variant}.name`), img: icon,
            description: `<p>${text(`despairVariants.${variant}.description`)}</p>`,
            system: {changes: modes[variant].map(key => ({key: `system.${key}`, type: "add", value: "-1"}))},
            flags: {[C.ID]: {[effectFlag]: {kind: "despair", variant, plane, ...(sceneId && {sceneId})}}}
        })
    ];
}

export function clearDespair(actor, effectId) {
    const effect = planarEffect(actor, "despair");
    return effect && (!effectId || effect.id === effectId) ? [deleteEffect(effect)] : [];
}

export async function despairOutcome(actor, failed, data, result) {
    if (data.kind === "despairRecovery") return failed ? [] : clearDespair(actor, data.effectId);
    if (!failed) return [];
    const roll = await new foundry.dice.Roll("1d6").evaluate({allowInteractive: false});
    const variant = despairVariant(roll.total);
    const name = text(`despairVariants.${variant}.name`);
    const message = await roll.toMessage({
        speaker: result.speaker, whisper: result.whisper, flavor: format("outer.despairTableResult", {name})
    }, {create: false});
    return [...replaceDespair(actor, variant, data.kind === "hadesDespair" ? "hades" : "shadowfell", data.sceneId), {action: "create", documentName: "ChatMessage", data: [message]}];
}

export function registerCalmEmotions() {
    function cure(effect, userId) {
        if (game.users.activeGM ? game.users.activeGM !== game.user : userId !== game.user.id) return;
        const actor = effect.target;
        if (!actor?.effects || !actor.canUserModify(game.user, "update") || !effect.active || !planarEffect(actor, "despair")) return;
        const {item, activity} = effect.system?.origin ?? {};
        const sources = [item, activity, effect.origin, effect._stats?.compendiumSource, effect._stats?.duplicateSource];
        const calm = sources.some(uuid => {
            if (!uuid) return false;
            const source = fromUuidSync(uuid, {strict: false});
            return [source, source?.item, source?.parent].some(document => document?.system?.identifier === "calm-emotions");
        });
        if (calm) commitPlanarUpdates(clearDespair(actor)).catch(report);
    }

    Hooks.on("createActiveEffect", (effect, _options, userId) => cure(effect, userId));
    Hooks.on("updateActiveEffect", (effect, _changes, _options, userId) => cure(effect, userId));
}
