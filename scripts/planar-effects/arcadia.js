import {Constants as C, ROOT} from "../requests/constants.js";
import {commitPlanarUpdates, createEffect, deleteEffect, effectFlag, effectPath, effectState, planarEffect, updateEffect} from "./outer-effects.js";
import {label, sceneEffects} from "./state.js";

export const vitalityChanges = [
    {key: "system.traits.ci.value", type: "add", value: "frightened"},
    {key: "system.traits.ci.value", type: "add", value: "poisoned"},
    {key: "system.traits.ci.value", type: "add", value: "diseased"},
    {key: "system.traits.di.value", type: "add", value: "poison"}
];

export async function syncArcadiaVitality(actor, scene) {
    const effect = planarEffect(actor, "arcadiaVitality");
    if (!scene || !sceneEffects(scene).arcadiaVitality) {
        if (effect) await commitPlanarUpdates([deleteEffect(effect)]);
        return;
    }
    if (effect) {
        if (effectState(effect).sceneId !== scene.id || effect.disabled) {
            await commitPlanarUpdates([updateEffect(effect, {disabled: false, [`${effectPath}.sceneId`]: scene.id})]);
        }
        return;
    }
    await commitPlanarUpdates([createEffect(actor, {
        name: label("outer.arcadiaVitality"),
        img: `${ROOT}/assets/planar-portals/icons/arcadia.png`,
        description: `<p>${label("outer.arcadiaVitalityDescription")}</p>`,
        system: {changes: vitalityChanges},
        flags: {[C.ID]: {[effectFlag]: {kind: "arcadiaVitality", sceneId: scene.id}}}
    })]);
}
