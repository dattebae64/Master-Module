import {Constants as C, ROOT} from "../requests/constants.js";
import {commitPlanarUpdates, createEffect, effectFlag, planarEffect} from "./outer-effects.js";
import {label, sceneEffects} from "./state.js";

const text = key => label(`outer.${key}`);

export function exposedToWind(scene) {
    if (!scene) return false;
    const {outerPlane, pandemoniumSheltered} = sceneEffects(scene);
    return outerPlane === "pandemonium" && !pandemoniumSheltered;
}

export function protectWindExhaustion(result, config, scene) {
    if (config.type !== "long" || !exposedToWind(scene)) return;
    delete result.updateData["system.attributes.exhaustion"];
    delete result.updateData.system?.attributes?.exhaustion;
}

export async function applyPrisonPlane(actors, sceneId) {
    const operations = actors.filter(actor => !planarEffect(actor, "carceri")).map(actor => createEffect(actor, {
        name: text("prisonPlane"),
        img: `${ROOT}/assets/planar-portals/icons/carceri.png`,
        description: `<p>${text("carceriDescription")}</p>`,
        flags: {[C.ID]: {[effectFlag]: {kind: "carceri", ...(sceneId ? {sceneId} : {})}}}
    }));
    await commitPlanarUpdates(operations);
}

export function registerWindExhaustion() {
    const condition = CONFIG.ActiveEffect.dataModels?.condition?.prototype;
    if (!condition) return;
    const prepare = condition.prepareDerivedData;
    condition.prepareDerivedData = function (...args) {
        prepare.apply(this, args);
        // D&D 5e derives death from exhaustion VI. Only the exhaustion raised by the wind bypasses it.
        if (this.type === "exhaustion" && this.parent.getFlag(C.ID, "windExhaustion")
            && !this.parent._source.statuses?.includes("dead")) this.parent.statuses.delete("dead");
    };
    Hooks.on("preUpdateActiveEffect", (effect, changes) => {
        const level = changes.system?.level ?? changes["system.level"];
        if (level < 6 && effect.getFlag(C.ID, "windExhaustion")) {
            foundry.utils.setProperty(changes, `flags.${C.ID}.-=windExhaustion`, null);
        }
    });
}
