import {policy, policyKey, permitted, planeControl} from "./policy.js";
import {Constants as C, localize} from "../requests/constants.js";
import {arcadiaLightingMode, arcadiaRealClock} from "./arcadia-clock.js";

export const flag = "planarEffects";
export const restBeforeKey = "planarEffectsRestBefore";
export const scopeKey = "planarEffectsScope";
export const worldRulesKey = "planarEffectsWorldRules";
export const rollsKey = "planarEffectsRollModes";
export const rulesChanged = `${C.ID}.planarRulesChanged`;
export const hadesModes = ["off", "landscape", "scene", "interface"];
export const label = key => localize(`planarEffects.${key}`);
export const format = (key, data) => game.i18n.format(`${C.ID}.planarEffects.${key}`, data);

export function viewedScene() {
    return globalThis.canvas?.scene ?? game.scenes?.viewed;
}

export function activeSettings(scene = viewedScene()) {
    const state = planarSettings(scene);
    return permitted(state) ? state : {modernRules:false, physicalRules:false, resetId:state.resetId, visitId:state.visitId};
}

export function sceneEffects(scene = viewedScene()) {
    const state = activeSettings(scene);
    if (state.modernRules !== false) return state;
    // Keep the selected destination and settings stored while suspending 5e triggers.
    return {modernRules: false, resetId: state.resetId, visitId: state.visitId, celestiaOff: true};
}

export function planarSettings(scene = viewedScene()) {
    const stored = scene?.getFlag(C.ID, flag) ?? {};
    if (!scene || !worldScope()) return stored;
    const world = scene.id === game.scenes?.active?.id ? game.settings.get(C.ID, worldRulesKey) : undefined;
    return {resetId: stored.resetId, ...world};
}

export function worldScope() {
    return globalThis.game?.settings?.get?.(C.ID, scopeKey) === "world";
}

export function rollMode(plane, scene = viewedScene()) {
    const settings = policy();
    if (settings.base) {
        const mode = planeControl({...planarSettings(scene), outerPlane:plane === "general" ? planarSettings(scene).outerPlane : plane}, settings);
        return (plane === "general" && ["auto","confirm"].includes(settings.dissonance)
            ? settings.dissonance : mode) === "auto" ? "automatic" : "manual";
    }
    return game.settings?.get?.(C.ID, rollsKey)?.[plane] === "automatic" ? "automatic" : "manual";
}

export function setSceneEffect(scene, effect, value) {
    return setSceneEffects(scene, {[effect]: value});
}

export function setSceneEffects(scene, changes, extra = {}) {
    if (worldScope()) {
        if (scene?.id !== game.scenes?.active?.id) return;
        return game.settings.set(C.ID, worldRulesKey, {...game.settings.get(C.ID, worldRulesKey), ...changes});
    }
    return scene.update({...extra, ...Object.fromEntries(Object.entries(changes)
        .map(([key, value]) => [`flags.${C.ID}.${flag}.${key}`, value]))});
}

export function registerPlanarSettings() {
    for (const [key, type, value] of [[policyKey, Object, {}], [scopeKey, String, "scene"], [worldRulesKey, Object, {}], [rollsKey, Object, {}]]) {
        game.settings.register(C.ID, key, {
            scope: "world", config: false, type, default: value, onChange: () => Hooks.callAll(rulesChanged, key)
        });
    }
}

export function planeMode(plane, state, now = Date.now()) {
    const arcadia = plane === "arcadia";
    const startRealClock = arcadia && arcadiaLightingMode(state) === "modern" && state.arcadiaLightClock !== "world";
    return {
        outerPlane: plane,
        layerId: "", orbDistance: 0, layerEffects: [], gravityOverride: "default", etherealRegion: "border",
        heroicRest: plane === "ysgard",
        mechanus: plane === "mechanus",
        bloodlust: plane === "acheron",
        hunter: plane === "beastlands",
        beastTransform: plane === "beastlands",
        celestiaOff: false,
        pandemoniumSheltered: false,
        abyssCorruption: plane === "abyss",
        hadesTransformation: plane === "hades",
        gehennaInterference: plane === "gehenna",
        arcadiaVitality: arcadia,
        arcadiaStarted: arcadia ? now : null,
        arcadiaOffset: state.arcadiaPausedMinute ?? 360,
        ...(startRealClock ? arcadiaRealClock(undefined, now) : {}),
        hades: plane === "hades" ? "landscape" : "off"
    };
}

export async function activatePlane(scene, plane, targets = {}) {
    if (!canEditScene(scene) || !isDnd5e()) return;
    const state = planarSettings(scene);
    if (plane && plane === state.outerPlane) return;
    await setSceneEffects(scene, {
        ...planeMode(plane, state),
        managed: true, approval: "",
        ...targets,
        visitId: globalThis.foundry?.utils?.randomID?.() ?? crypto.randomUUID(),
        arboreaStarted: plane === "arborea" ? game.time.worldTime : null
    });
}

export function isDnd5e() {
    return game.system.id === "dnd5e";
}

export function hasRestVariants() {
    return isDnd5e() && Object.hasOwn(game.settings.settings.get("dnd5e.restVariant")?.choices ?? {}, "epic");
}

export function heroicRest() {
    return hasRestVariants() && game.settings.get("dnd5e", "restVariant") === "epic";
}

export function canEditScene(scene) {
    return game.user.isGM && scene?.canUserModify(game.user, "update")
        && (!worldScope() || scene.id === game.scenes?.active?.id);
}

export async function restoreLegacyHeroicRest() {
    if (!game.user.isActiveGM || !hasRestVariants()) return;
    const previous = game.settings.get(C.ID, restBeforeKey);
    if (!previous) return;
    const {choices} = game.settings.settings.get("dnd5e.restVariant");
    if (heroicRest() && previous !== "epic" && Object.hasOwn(choices, previous)) {
        await game.settings.set("dnd5e", "restVariant", previous);
    }
    await game.settings.set(C.ID, restBeforeKey, "");
}

export function report(error) {
    console.error(`${C.ID} | Planar Effects`, error);
    ui.notifications.error(label("failed"));
}
