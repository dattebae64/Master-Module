import {layers, borders, laws} from "./layer-data.js";
import {label, planarSettings, canEditScene, viewedScene} from "./state.js";

const light = ["day", "twilight", "night"];
const gravity = ["floor", "wall", "face", "shard", "void"];
const damage = {jungle: "1d4", acidsea: "1d6", acidsnow: "1d4", cania: "3d10", fire: "3d10"};
const events = {meteor: 10, sand: 10, stone: 1};
const manual = new Set([...Object.keys(damage), ...Object.keys(events), "flip", "blades"]);
const abyss = ["heat", "cold", "wind", "water", "lava", "fire", "jungle", "acidsea", "acidsnow", "meteor",
    "sand", "cania", "blades", "stone", "day", "twilight", "night", "floor", "wall", "void", "fog", "mud"];
const name = rule => game.i18n.lang === "ru" ? rule.name : rule.en;
const text = key => label("atlas." + key);

export function layerOptions(id) {
    const list = layers[id] ?? [];
    return id === "abyss" ? [...list, {id: "abyss.custom", references: []}] : list;
}

function references(id, layerId) {
    const selected = layerOptions(id).find(row => row.id === layerId);
    const refs = selected?.references ?? borders[id]?.references ?? [];
    return id === "abyss" ? [...new Set([...refs, ...abyss])] : refs;
}

export function layerEnabled(state, key) {
    if (state.physicalRules === false || !state.layerEffects?.includes(key)) return false;
    const edition = laws[key]?.edition;
    if (edition === "3e" && !state.classicRules || edition === "5e14" && state.modernRules === false) return false;
    return references(state.outerPlane, state.layerId).includes(key);
}

export function toggleLayer(state, key, enable) {
    if (!references(state.outerPlane, state.layerId).includes(key)) return;
    const group = [gravity, light, ["cold", "heat"]].find(keys => keys.includes(key)) ?? [key];
    const effects = (state.layerEffects ?? []).filter(value => !group.includes(value));
    if (enable) effects.push(key);
    return {layerEffects: effects, ...(gravity.includes(key) ? {gravityOverride: "default"} : {})};
}

export function layerContext(id, settings) {
    const active = id === settings.outerPlane;
    const state = active ? settings : {};
    const options = layerOptions(id).map(row => ({
        ...row, selected: row.id === state.layerId,
        title: row.number ? row.number + " · " + name(row) : text("customLayer")
    }));
    const current = options.find(row => row.selected);
    const rules = references(id, state.layerId).map(key => {
        const rule = laws[key];
        const enabled = active && layerEnabled(state, key);
        const reference = ["mud", "fog", "dim", "orb"].includes(key);
        return {key, ...rule, title: name(rule), reference, enabled, roll: enabled && manual.has(key),
            disabled: !active || !layerEnabled({...state, layerEffects: [key]}, key)};
    });
    return {options, current, rules, border: borders[id]};
}

export function layerGravity(state) {
    const key = gravity.find(key => layerEnabled(state, key));
    if (key) return key === "floor" ? "normal" : key === "void" ? "none" : "local";
}

export function layerDarkness(state) {
    return {day: 0, twilight: 0.5, night: 1}[light.find(key => layerEnabled(state, key))];
}

export async function rollLayer(key) {
    const scene = viewedScene();
    if (!canEditScene(scene) || !manual.has(key) || !layerEnabled(planarSettings(scene), key)) return;
    const actors = new Map();
    for (const token of canvas.tokens.controlled) {
        if (token.actor) actors.set(token.actor.uuid, token.actor);
    }
    const group = ["sand", "meteor"].includes(key);
    if (!group && !actors.size) return ui.notifications.warn(text("select"));
    const flavor = name(laws[key]);
    for (const actor of group ? [null] : actors.values()) {
        const speaker = actor ? CONFIG.ChatMessage.documentClass.getSpeaker({actor}) : {alias: scene.name};
        const roll = async (formula, title = flavor) => {
            const result = await new foundry.dice.Roll(formula).evaluate();
            await result.toMessage({speaker, flavor: title});
            return result.total;
        };
        if (damage[key]) await roll(damage[key]);
        else if (key === "flip") await actor.rollSavingThrow({ability: "dex", target: 20}, {}, {data: {flavor}});
        else if (key === "blades") {
            const ac = actor.system.attributes?.ac?.value;
            if (await roll("1d20 + 10") >= ac) await roll("2d6");
        } else if (await roll("1d100", flavor + " ≤ " + events[key]) <= events[key]) {
            if (key === "meteor") await roll("6d6");
            if (key === "stone") await actor.rollSavingThrow({ability: "con", target: 18}, {}, {data: {flavor}});
        }
    }
}
