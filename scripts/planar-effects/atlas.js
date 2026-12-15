import {affected} from "./targets.js";
import {traits} from "./traits.js";
import {layerEnabled, layerGravity, layerOptions} from "./layers.js";
import {profiles} from "./profiles.js";
import {canEditScene, label, planarSettings, viewedScene} from "./state.js";

const text = key => label("atlas." + key);
export const gravities = ["default", "off", "3e", "3.5", "5e14", "normal", "heavy", "light", "none", "subjective"];
// Only explicit 3.5 entries. Omitted traits (including Earth gravity) do not override Manual of the Planes.
const srd = {
    material: {gravity: "normal", time: "normal"},
    ethereal: {gravity: "none"}, astral: {gravity: "subjective", time: "timeless"},
    air: {gravity: "subjective"}, water: {gravity: "subjective"},
    positive: {gravity: "subjective"}, negative: {gravity: "subjective"}
};
const magicPlanes = new Set(["shadowfell", "air", "earth", "fire", "water", "positive", "negative"]);
const traitIcons = {gravity: "arrow-down-long", size: "expand", time: "clock", morph: "shapes", alignment: "scale-balanced", magic: "wand-sparkles"};

function classicProperty(id, key) {
    const original = traits[id].byEdition["3e"][key];
    if (original && original !== "unspecified") return {value: original, edition: "3e"};
    if (srd[id]?.[key]) return {value: srd[id][key], edition: "3.5"};
}

const modernHazards = {
    water: ["swim"], astral: ["windPath", "wind"], ethereal: ["cyclone"], fire: ["heat"],
    ice: ["cold", "ice"], magma: ["lava", "immerse"]
};
const checks = {
    athHeavy: ["ath"], acrHeavy: ["acr"], hearing: ["prc"],
    shaping: ["wis", 16], mixture: ["wis", 20], entrapped: ["wis", 10],
    swim: ["con", 10], turn: ["wis", 16], retry: ["wis", 16], glare: ["con", 15], overload: ["con", 20],
    drain: ["con", 25], cold: ["con", 10], wind: ["int", 15], heat: ["con", 5],
    ice: ["acr", 10], slope: ["acr"]
};
const dice = {fire: "3d10", water: "1d10", decay: "1d6", fade: "1d20", lava: "10d10", immerse: "18d10"};
const tables = {
    windPath: ["path", [8, 12, 16, 20]],
    wind: ["mental", [8, 10, 12, 16, 18, 20]],
    cyclone: ["storm", [12, 19, 20]],
    wild: ["wild", [19, 23, 27, 31, 35, 39, 43, 47, 51, 59, 71, 98, 100]]
};

export function applyTraits(config, _dialog, message) {
    const actor = config.subject?.actor ?? config.subject;
    if (!actor?.system || config.hookNames?.includes("initiativeDialog")) return;
    const speaker = message?.data?.speaker;
    const scene = actor.token?.parent ?? (speaker?.scene ? game.scenes.get(speaker.scene) : viewedScene());
    if (!scene?.tokens?.some(token => token.actor?.uuid === actor.uuid)) return;
    const state = planarSettings(scene);
    if (state.physicalRules === false || !affected(state, actor)) return;
    const profile = profiles[state.outerPlane];
    if (!profile) return;
    const attack = config.hookNames?.includes("attack");
    if (attack && layerEnabled(state, "wind") && config.subject?.item?.type === "weapon"
        && (config.subject?.attack?.type?.value === "ranged" || config.subject?.actionType === "rwak")) {
        config.disadvantage = true;
        for (const roll of config.rolls ?? []) (roll.options ??= {}).disadvantage = true;
    }
    const gravity = gravityFor(state.outerPlane, state);
    if (!attack || !["light", "heavy"].includes(gravity)) return;
    for (const roll of config.rolls ?? []) {
        const part = "-2[" + text("gravity") + "]";
        const parts = roll.parts ??= [];
        if (!parts.includes(part)) parts.push(part);
    }
}

function classicActions(profile, gravity, state) {
    const actions = state.classicRules ? profile.actions.filter(key =>
        ["wild", "shaping", "mixture", "entrapped"].includes(key) || state.physicalRules !== false) : [];
    if (gravity === "subjective") return ["turn", "retry", ...actions];
    if (gravity === "heavy") return ["fall", "athHeavy", "acrHeavy", ...actions];
    if (gravity === "light") return ["fall", ...actions];
    return actions;
}

export function gravityFor(id, state) {
    if (!traits[id] || state.physicalRules === false) return "off";
    const current = id === state.outerPlane;
    const mode = current ? state.gravityOverride ?? "default" : "default";
    if (gravities.includes(mode) && !["default", "3e", "3.5", "5e14"].includes(mode)) return mode;
    const preferred = state.classicRules && classicProperty(id, "gravity");
    const edition = mode === "default" ? preferred?.edition ?? "5e14" : mode;
    if (edition === "3.5") return state.classicRules ? srd[id]?.gravity ?? "unspecified" : "off";
    if (edition === "3e" ? !state.classicRules : state.modernRules === false) return "off";
    if (edition === "5e14" && current && id === "ethereal" && state.etherealRegion === "deep") return "unspecified";
    let value = traits[id].byEdition[edition]?.gravity ?? "unspecified";
    if (current && edition === "3e") {
        const layer = layerOptions(id).find(row => row.id === state.layerId);
        if (layer?.gravityOverride3e && layer.gravityOverride3e !== "inherit") value = layer.gravityOverride3e;
        value = layerGravity(state) ?? value;
    }
    return value;
}

function hazards(id, state) {
    if (state.modernRules === false || state.physicalRules === false || (id === "ethereal" && state.etherealRegion !== "deep")) return [];
    const actions = new Set(modernHazards[id] ?? []);
    if (id === "pandemonium" && !state.pandemoniumSheltered) actions.add("hearing");
    if (id === state.outerPlane) {
        for (const key of ["cold", "heat", "water", "lava"]) {
            if (!layerEnabled(state, key)) continue;
            actions.add(key === "water" ? "swim" : key);
            if (key === "lava") actions.add("immerse");
        }
    }
    return [...actions];
}

export function atlasContext(id, state) {
    const profile = profiles[id];
    if (!profile) return;
    const {layers, alignment, morph} = profile;
    const gravity = gravityFor(id, state);
    const summary = traits[id];
    const extent = classicProperty(id, "extent")?.value ?? summary.extent;
    const size = text(extent === "infinite" ? "unbounded" : extent)
        + (typeof layers === "number" && layers > 1 ? " · " + layers : "");
    const describe = key => {
        const {value, edition} = classicProperty(id, key) ?? {value: summary[key], edition: summary[key + "Source"]};
        return text(key === "time" && value === "normal" ? "ordinary" : value) + (edition ? " · " + edition : "");
    };
    const classic = classicActions(profile, gravity, state);
    const magic = magicPlanes.has(id) ? "mixed" : id === "astral" ? "enhanced"
        : id === "limbo" ? "wild" : id === "outlands" ? "rings" : id === "abyss" ? "variable" : "usual";
    const modern = hazards(id, state);
    const ru = game.i18n.lang === "ru";
    const records = ru ? game.i18n.translations?.["master-module"]?.planarEffects?.atlas : undefined;
    const deep = id === "ethereal" && id === state.outerPlane && state.etherealRegion === "deep";
    const hearingChecks = [];
    if (modern.includes("hearing")) {
        const dnd = globalThis.CONFIG?.DND5E ?? {};
        for (const list of [dnd.skills, dnd.abilities]) {
            for (const [key, entry] of Object.entries(list ?? {})) {
                hearingChecks.push({key, name: entry.label ?? entry, selected: key === "prc"});
            }
        }
    }
    const buttons = actions => actions.map(action => ({action, name: text(action)}));
    return {
        hearingChecks, ethereal: id === "ethereal", deep,
        regionInfo: id === "ethereal" && text(deep ? "deepInfo" : "borderInfo"),
        gravityNote: !deep && records?.gravityNotes?.[id],
        magicNote: magicPlanes.has(id) && text("magicNotes." + id),
        records: Object.values(records?.records?.[id] ?? {}).filter(r =>
            !r.id.endsWith(".magic3") && (id !== "ethereal" || r.id === (deep ? "ethereal.p127" : "ethereal.p126"))
            && !(layers === "region" && /[.]ip-(hazard|key)$/.test(r.id))),
        traits: Object.entries({
            gravity: describe("gravity"),
            size, time: describe("time"), morph: text(morph === "normal" ? "alterable" : morph),
            alignment: text(alignment), magic: text(magic)
        }).map(([key, value]) => ({name: text(key), icon: traitIcons[key], value})),
        editions: ["3e", "3.5", "5e14", "2e"].filter(edition => edition !== "3.5" || srd[id]).map(edition => {
            const row = edition === "3.5" ? {source: "SRD 3.5 · Planes", ...srd[id]} : summary.byEdition[edition];
            const value = deep && edition === "5e14" ? "unspecified" : row.gravity;
            return {edition, gravity: text(value), time: text(row.time === "normal" ? "ordinary" : row.time ?? "unspecified"), source: row.source};
        }),
        applied: text(gravity),
        gravities: gravities.filter(value => value !== "3.5" || srd[id]).map(value => ({
            value, name: ["3e", "3.5", "5e14"].includes(value) ? value : text(value),
            disabled: ["3e", "3.5"].includes(value) && !state.classicRules || value === "5e14" && state.modernRules === false,
            selected: state.gravityOverride === value})),
        fall: classic.includes("fall"), bind: classic.includes("entrapped"), shaping: classic.includes("shaping"),
        healing: classic.includes("heal2"),
        fallRule: classic.includes("fall") && text(gravity + "Rule"),
        description: text("traits." + id),
        gravityRule: gravity === "subjective",
        classic: buttons(classic),
        modern: buttons(modern),
        modernHints: modern.filter(key => !["hearing", "windPath", "lava", "immerse"].includes(key)).map(key => text(key + "Rule")),
        wild: classic.includes("wild"), heat: modern.includes("heat")
    };
}

async function tableRoll(key, speaker) {
    const [prefix, thresholds] = tables[key];
    const roll = await new foundry.dice.Roll(key === "wild" ? "1d100" : "1d20").evaluate({allowInteractive: false});
    const result = thresholds.findIndex(max => roll.total <= max) + 1;
    await roll.toMessage({speaker, flavor: text(key) + " · " + text(prefix + result)});
}

export async function rollTrait(root, button) {
    const scene = viewedScene();
    const state = planarSettings(scene);
    const id = button.dataset.profile;
    const action = button.dataset.trait;
    if (!canEditScene(scene) || state.outerPlane !== id || !profiles[id]) return;
    const allowed = classicActions(profiles[id], gravityFor(id, state), state).includes(action)
        || hazards(id, state).includes(action);
    if (!allowed) return;
    if (["windPath", "cyclone"].includes(action)) return tableRoll(action, {alias: text("names." + id)});
    const actors = new Map();
    for (const token of canvas.tokens.controlled) {
        const actor = token.actor;
        if (["character", "npc"].includes(actor?.type) && affected(state, actor)) actors.set(actor.uuid, actor);
    }
    if (!actors.size) return ui.notifications.warn(text("select"));
    const number = name => root.querySelector('[name="' + name + '"]')?.valueAsNumber;
    for (const actor of actors.values()) {
        const current = planarSettings(scene);
        if (!canEditScene(scene) || viewedScene()?.id !== scene.id || current.outerPlane !== id
            || current.physicalRules !== state.physicalRules || current.classicRules !== state.classicRules) return;
        if (!affected(current, actor)) continue;
        const speaker = CONFIG.ChatMessage.documentClass.getSpeaker({actor});
        const flavor = text(action);
        if (action === "fall") {
            const count = Math.min(20, Math.floor(number("distance") / 10));
            await new foundry.dice.Roll(count + (gravityFor(id, state) === "heavy" ? "d10" : "d4")).toMessage({speaker, flavor});
            continue;
        }
        if (action === "heal2" || action === "heal5") {
            const hp = actor.system.attributes?.hp;
            if (hp?.value > 0 && hp.value < hp.max && actor.canUserModify(game.user, "update")) {
                const value = Math.min(hp.max, hp.value + (action === "heal2" ? 2 : 5));
                const amount = value - hp.value;
                await actor.update({"system.attributes.hp.value": value});
                await CONFIG.ChatMessage.documentClass.create({speaker, content: flavor + " · +" + amount});
            }
            continue;
        }
        if (dice[action]) {
            await new foundry.dice.Roll(dice[action]).toMessage({speaker, flavor});
            continue;
        }
        if (action === "wild") {
            const dc = 15 + number("circle");
            const roll = await new foundry.dice.Roll("1d20 + " + number("caster")).evaluate();
            await roll.toMessage({speaker, flavor: flavor + " · " + dc + " · " + text(roll.total < dc ? "fail" : "pass")});
            if (roll.total < dc) await tableRoll(action, speaker);
            continue;
        }
        const [stat, base] = checks[action];
        let dc = base;
        if (action === "heat") dc += number("hours") - 1;
        if (action === "entrapped") dc += number("days");
        const config = dc ? {target: dc} : {};
        if (action === "retry") config.rolls = [{parts: ["6"]}];
        const message = {data: {flavor, speaker}};
        if (action === "swim" && actor.system.attributes?.movement?.swim > 0) continue;
        if (action.endsWith("Heavy")) config.rolls = [{parts: ["-2"]}];
        if (action === "hearing") {
            const key = root.querySelector('[name="hearingCheck"]')?.value ?? "prc";
            if (Object.hasOwn(CONFIG.DND5E.abilities, key)) {
                await actor.rollAbilityCheck({ability: key, disadvantage: true}, {}, message);
            } else if (Object.hasOwn(CONFIG.DND5E.skills, key)) {
                await actor.rollSkill({skill: key, disadvantage: true}, {}, message);
            }
            continue;
        }
        if (["acr", "ath"].includes(stat)) {
            await actor.rollSkill({...config, skill: stat}, {}, message);
        } else if (stat === "wis" && action !== "entrapped") {
            await actor.rollAbilityCheck({...config, ability: stat}, {}, message);
        } else {
            const rolls = await actor.rollSavingThrow({...config, ability: stat}, {}, message);
            if (action === "wind" && rolls?.[0]?.total < dc) await tableRoll(action, speaker);
        }
    }
}
