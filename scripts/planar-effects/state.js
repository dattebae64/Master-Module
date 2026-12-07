import {Constants as C, localize} from "../requests/constants.js";

export const flag = "planarEffects";
export const restBeforeKey = "planarEffectsRestBefore";
export const hadesModes = ["off", "landscape", "scene", "interface"];
export const label = key => localize(`planarEffects.${key}`);
export const format = (key, data) => game.i18n.format(`${C.ID}.planarEffects.${key}`, data);

export function viewedScene() {
    return globalThis.canvas?.scene ?? game.scenes?.viewed;
}

export function sceneEffects(scene = viewedScene()) {
    return scene?.getFlag(C.ID, flag) ?? {};
}

export function setSceneEffect(scene, effect, value) {
    return scene.update({[`flags.${C.ID}.${flag}.${effect}`]: value});
}

export function planeMode(plane, state, now = Date.now()) {
    return {
        outerPlane: plane,
        mechanus: plane === "mechanus",
        bloodlust: plane === "acheron",
        hunter: plane === "beastlands",
        beastTransform: plane === "beastlands",
        celestiaOff: false,
        pandemoniumSheltered: false,
        abyssCorruption: plane === "abyss",
        hadesTransformation: plane === "hades",
        gehennaInterference: plane === "gehenna",
        arcadiaVitality: plane === "arcadia",
        arcadiaStarted: plane === "arcadia" ? now : null,
        arcadiaOffset: state.arcadiaPausedMinute ?? 360,
        hades: plane === "hades" ? "landscape" : "off"
    };
}

export async function activatePlane(scene, plane) {
    if (!canEditScene(scene) || !isDnd5e()) return;
    const state = sceneEffects(scene);
    const previousPlane = state.outerPlane;
    await scene.update(Object.fromEntries(Object.entries({
        ...planeMode(plane, state),
        arboreaStarted: plane === "arborea" ? game.time.worldTime : null
    }).map(([key, value]) => [`flags.${C.ID}.${flag}.${key}`, value])));
    if (plane === "ysgard" && !heroicRest()) await toggleHeroicRest();
    else if (plane !== "ysgard" && previousPlane === "ysgard" && heroicRest()
        && game.settings.get(C.ID, restBeforeKey)) await toggleHeroicRest();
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
    return game.user.isGM && scene?.canUserModify(game.user, "update");
}

export async function toggleHeroicRest() {
    if (!game.user.isGM || !hasRestVariants()) return;
    const variant = game.settings.get("dnd5e", "restVariant");
    if (variant !== "epic") {
        await game.settings.set(C.ID, restBeforeKey, variant);
        await game.settings.set("dnd5e", "restVariant", "epic");
        return;
    }
    const previous = game.settings.get(C.ID, restBeforeKey);
    const {choices} = game.settings.settings.get("dnd5e.restVariant");
    await game.settings.set("dnd5e", "restVariant", previous !== "epic" && Object.hasOwn(choices, previous)
        ? previous : "normal");
    await game.settings.set(C.ID, restBeforeKey, "");
}

export function report(error) {
    console.error(`${C.ID} | Planar Effects`, error);
    ui.notifications.error(label("failed"));
}
