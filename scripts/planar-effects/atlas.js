import {characterAlignment, parseAlignment} from "./alignments.js";
import {profiles} from "./profiles.js";
import {canEditScene, label, planarSettings, viewedScene} from "./state.js";

const text = key => label("atlas." + key);
export const gravities = ["default", "normal", "heavy", "light", "none", "subjective"];
const modernHazards = {
    astral: ["windPath", "wind"], ethereal: ["cyclone"], fire: ["heat"],
    ice: ["cold", "ice"], magma: ["lava", "immerse"]
};
const checks = {
    shaping: ["wis", 16], mixture: ["wis", 20], entrapped: ["wis", 10],
    turn: ["wis", 16], retry: ["wis", 16], glare: ["con", 15], overload: ["con", 20],
    drain: ["con", 25], cold: ["con", 10], wind: ["int", 15], heat: ["con", 5],
    ice: ["acr", 10], slope: ["acr"], impeded: ["arc", 20]
};
const dice = {fire: "3d10", water: "1d10", decay: "1d6", fade: "1d20", lava: "2d10", immerse: "18d10"};
const tables = {
    windPath: ["path", [8, 12, 16, 20]],
    wind: ["mental", [8, 10, 12, 16, 18, 20]],
    cyclone: ["storm", [12, 19, 20]],
    wild: ["wild", [19, 23, 27, 31, 35, 39, 43, 47, 51, 59, 71, 98, 100]]
};

export function alignmentPenalty(trait, alignment, ability) {
    if (!alignment || !trait || trait === "neutral") return 0;
    if (trait === trait.toUpperCase()) {
        return ["int", "wis", "cha"].includes(ability) && !alignment.includes(trait.toLowerCase()) ? -2 : 0;
    }
    if (ability !== "cha") return 0;
    const opposite = {l: "c", c: "l", g: "e", e: "g"};
    return [...trait].reduce((total, axis) => opposite[axis] && alignment.includes(opposite[axis]) ? total - 2 : total, 0);
}

export function applyTraits(config, _dialog, message) {
    const actor = config.subject?.actor ?? config.subject;
    if (!actor?.system || config.hookNames?.includes("initiativeDialog")) return;
    const speaker = message?.data?.speaker;
    const scene = actor.token?.parent ?? (speaker?.scene ? game.scenes.get(speaker.scene) : viewedScene());
    if (!scene?.tokens?.some(token => token.actor?.uuid === actor.uuid)) return;
    const state = planarSettings(scene);
    if (!state.classicRules) return;
    const profile = profiles[state.outerPlane];
    if (!profile) return;
    const attack = config.hookNames?.includes("attack");
    const gravity = state.gravityOverride;
    const affected = attack || config.skill === "acr" || (config.skill === "ath" && gravity === "heavy");
    const gravityPenalty = affected && ["light", "heavy"].includes(gravity);
    let penalty = gravityPenalty ? -2 : 0;
    if (!gravityPenalty && !attack && state.alignmentRules !== false) {
        penalty = alignmentPenalty(profile.alignment, parseAlignment(characterAlignment(actor)), config.ability);
    }
    if (!penalty) return;
    for (const roll of config.rolls ?? []) {
        const part = penalty + "[" + text(gravityPenalty ? "gravity" : "alignment") + "]";
        const parts = roll.parts ??= [];
        if (!parts.includes(part)) parts.push(part);
    }
}

function classicActions(profile, gravity) {
    if (gravity === "subjective") return ["turn", "retry", ...profile.actions];
    if (["heavy", "light"].includes(gravity)) return ["fall", ...profile.actions];
    return profile.actions;
}

function gravityFor(id, state) {
    if (id === state.outerPlane && state.classicRules && gravities.includes(state.gravityOverride)
        && state.gravityOverride !== "default") return state.gravityOverride;
    return profiles[id].gravity;
}

export function atlasContext(id, state) {
    const profile = profiles[id];
    if (!profile) return;
    const {layers, alignment, morph, time} = profile;
    const gravity = gravityFor(id, state);
    const size = id === "material" ? text("worlds") : typeof layers === "number"
        ? text("infinite").replace("{count}", layers) : text(layers);
    const classic = classicActions(profile, gravity);
    const magic = profile.actions.includes("impeded") ? "mixed" : id === "astral" ? "enhanced"
        : id === "limbo" ? "wild" : id === "outlands" ? "rings" : id === "abyss" ? "variable" : "usual";
    const modern = modernHazards[id] ?? [];
    const buttons = actions => actions.map(action => ({action, name: text(action)}));
    return {
        traits: Object.entries({
            gravity: text(gravity), size, time: text(time), morph: text(morph === "normal" ? "physical" : morph),
            alignment: text(alignment), magic: text(magic)
        }).map(([key, value]) => ({name: text(key), value})),
        gravities: gravities.map(value => ({value, name: text(value), selected: state.gravityOverride === value})),
        fall: classic.includes("fall"), bind: classic.includes("entrapped"), shaping: classic.includes("shaping"),
        healing: classic.includes("heal2"),
        fallRule: classic.includes("fall") && text(gravity + "Rule"),
        description: text("traits." + id),
        source: text(layers === "region" ? "legacy" : "source"),
        penalty: alignment !== "neutral" && text(alignment.length === 1 ? "strong" : "mild"),
        gravityRule: gravity === "subjective",
        classic: state.classicRules && buttons(classic),
        modern: state.modernRules !== false && buttons(modern),
        modernHints: modern.filter(key => !["windPath", "lava", "immerse"].includes(key)).map(key => text(key + "Rule")),
        magic: classic.includes("impeded") || classic.includes("wild"),
        impeded: classic.includes("impeded"), heat: modern.includes("heat")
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
    const allowed = (state.classicRules && classicActions(profiles[id], gravityFor(id, state)).includes(action))
        || (state.modernRules !== false && modernHazards[id]?.includes(action));
    if (!allowed) return;
    if (["windPath", "cyclone"].includes(action)) return tableRoll(action, {alias: text("names." + id)});
    const actors = new Map();
    for (const token of canvas.tokens.controlled) {
        const actor = token.actor;
        if (["character", "npc"].includes(actor?.type)) actors.set(actor.uuid, actor);
    }
    if (!actors.size) return ui.notifications.warn(text("select"));
    const number = name => root.querySelector('[name="' + name + '"]')?.valueAsNumber;
    for (const actor of actors.values()) {
        const current = planarSettings(scene);
        if (!canEditScene(scene) || viewedScene()?.id !== scene.id || current.outerPlane !== id
            || current.modernRules !== state.modernRules || current.classicRules !== state.classicRules) return;
        const speaker = CONFIG.ChatMessage.documentClass.getSpeaker({actor});
        const flavor = text(action);
        if (action === "fall") {
            const count = Math.min(20, Math.floor(number("distance") / 10));
            await new foundry.dice.Roll(count + (state.gravityOverride === "heavy" ? "d10" : "d4")).toMessage({speaker, flavor});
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
        if (action === "impeded") dc += number("circle");
        if (action === "entrapped") dc += number("days");
        const config = dc ? {target: dc} : {};
        if (action === "retry") config.rolls = [{parts: ["6"]}];
        const message = {data: {flavor, speaker}};
        if (["acr", "arc"].includes(stat)) {
            await actor.rollSkill({...config, skill: stat}, {}, message);
        } else if (stat === "wis" && action !== "entrapped") {
            await actor.rollAbilityCheck({...config, ability: stat}, {}, message);
        } else {
            const rolls = await actor.rollSavingThrow({...config, ability: stat}, {}, message);
            if (action === "wind" && rolls?.[0]?.total < dc) await tableRoll(action, speaker);
        }
    }
}
