import {Constants as C, localize} from "../requests/constants.js";

export const policyKey = "masterEffectsPolicy";
export const policy = () => globalThis.game?.settings?.get?.(C.ID, policyKey) ?? {};
export const caption = key => localize("effects." + key);
export const modes = ["reference", "confirm", "auto"];

export function resolveMode(settings, group, id) {
    return [settings[group + "_" + id], settings[group], settings.base].find(v => modes.includes(v)) ?? "reference";
}

export function planeControl(state, settings = policy()) {
    if (!settings.base && !state.managed && state.outerPlane) return "legacy";
    return resolveMode(settings, "planes", state.outerPlane);
}

export function permitted(state, settings = policy()) {
    if (!state.outerPlane) return !state.managed;
    const mode = planeControl(state, settings);
    return mode === "auto" || mode === "legacy" ||
        (mode === "confirm" && !!state.approval && state.approval === settings.revision);
}

export function weatherMode(id) {
    const settings = policy();
    return settings.base ? resolveMode(settings, "weather", id) :
        game.settings.get(C.ID, "weatherMode_" + id) ?? "reference";
}
