import {Constants as C, ROOT} from "../requests/constants.js";
import {effectFlag, exhaustionEffect, exhaustionIncrease} from "./outer-effects.js";
import {format, label, sceneEffects} from "./state.js";

const exhaustionPath = "system.attributes.exhaustion";
const levelPath = "system.level";
const boundFlag = "hadesExhaustion";
const larvaFlag = "hadesLarva";
const replacementFlag = "hadesReplacement";
const icon = `${ROOT}/assets/planar-portals/icons/hades.png`;
const text = key => label(`outer.${key}`);

function inHades(scene) {
    if (!scene) return false;
    const {outerPlane, hadesTransformation} = sceneEffects(scene);
    return outerPlane === "hades" || Boolean(hadesTransformation);
}

function readChange(changes, path) {
    return changes[path] ?? foundry.utils.getProperty(changes, path);
}

function restrictChange(changes, path, bound) {
    const value = readChange(changes, path);
    if (Number.isFinite(value) && value < bound) {
        if (Object.hasOwn(changes, path)) changes[path] = bound;
        else foundry.utils.setProperty(changes, path, bound);
    }
}

export function protectHadesRest(actor, result, scene) {
    if (inHades(scene)) restrictChange(result.updateData, exhaustionPath, exhaustionEffect(actor)?.getFlag(C.ID, boundFlag) ?? 0);
}

export function registerHades(location) {
    Hooks.on("preUpdateActor", (actor, changes) => {
        if (readChange(changes, exhaustionPath) === undefined || !inHades(location(actor))) return;
        restrictChange(changes, exhaustionPath, exhaustionEffect(actor)?.getFlag(C.ID, boundFlag) ?? 0);
    });
    Hooks.on("preUpdateActiveEffect", (effect, changes, options) => {
        if (game.user.isGM && options?.masterModulePlanarReset) return;
        const bound = effect.getFlag(C.ID, boundFlag);
        if (!bound) return;
        if (inHades(location(effect.parent))) {
            restrictChange(changes, levelPath, bound);
            if (changes.disabled) delete changes.disabled;
        } else {
            const level = readChange(changes, levelPath);
            if (Number.isFinite(level) && level < bound) {
                foundry.utils.setProperty(changes, `flags.${C.ID}.${boundFlag}`, Math.max(0, level));
            }
        }
    });
    Hooks.on("preDeleteActiveEffect", (effect, options) => {
        if (game.user.isGM && options?.masterModulePlanarReset) return;
        if (effect.getFlag(C.ID, boundFlag) && inHades(location(effect.parent))) return false;
    });
}

export function hasLarvaForm(actor) {
    return Boolean(actor?.getFlag?.(C.ID, larvaFlag) || actor?.getFlag?.(C.ID, replacementFlag));
}

export function larvaData(actor, resultId) {
    const name = format("outer.hadesLarvaName", {actor: actor.name});
    const abilities = Object.fromEntries(Object.entries({str: 9, dex: 9, con: 10, int: 6, wis: 10, cha: 2})
        .map(([key, value]) => [key, {value, proficient: 0}]));
    const bite = {
        name: text("hadesLarvaBite"), type: "weapon", img: "icons/creatures/abilities/fangs-teeth-bite.webp",
        system: {
            type: {value: "natural"},
            range: {value: 5, units: "ft"},
            damage: {base: {number: 1, denomination: 4, types: ["piercing"]}},
            activities: {
                dnd5eactivity000: {
                    _id: "dnd5eactivity000", type: "attack", activation: {type: "action"},
                    attack: {ability: "str", type: {value: "melee", classification: "weapon"}},
                    damage: {includeBase: true}
                }
            }
        }
    };
    return {
        _id: resultId, name, type: "npc", img: icon, folder: actor.folder?.id ?? null,
        ownership: {...actor.ownership}, items: [bite],
        system: {
            abilities,
            attributes: {
                ac: {flat: 9, calc: "natural"}, hp: {value: 9, max: 9, formula: "2d8"}, exhaustion: 0,
                movement: {walk: 20, units: "ft"}, senses: {darkvision: 60, units: "ft"}
            },
            details: {alignment: text("hadesLarvaAlignment"), type: {value: "fiend"}, cr: 0},
            traits: {size: "med", languages: {custom: text("hadesLarvaLanguages")}}
        },
        prototypeToken: {name, actorLink: true, width: 1, height: 1, texture: {src: icon}, sight: {enabled: true, range: 60}},
        effects: [{
            name: text("hadesLarvaStatus"), img: icon, description: `<p>${text("hadesLarvaDescription")}</p>`,
            flags: {[C.ID]: {[effectFlag]: {kind: "hadesLarva"}}}
        }],
        flags: {[C.ID]: {[larvaFlag]: {original: actor.uuid}}}
    };
}

export async function hadesFailure(actor, resultId, bound, sceneId) {
    if (hasLarvaForm(actor)) return [];
    if ((exhaustionEffect(actor)?.system.level ?? 0) < 5) return exhaustionIncrease(actor, {hades: bound, sceneId});

    const Actor = CONFIG.Actor.documentClass;
    const larva = game.actors.get(resultId) ?? await Actor.create(larvaData(actor, resultId), {keepId: true, renderSheet: false});
    if (larva?.getFlag(C.ID, larvaFlag)?.original !== actor.uuid) throw new Error("Missing matching Larva actor");
    const appearance = larva.prototypeToken.toObject();
    const tokenData = {
        actorId: larva.id, actorLink: true, name: larva.name, width: 1, height: 1,
        texture: {src: larva.img, scaleX: 1, scaleY: 1},
        sight: appearance.sight,
        detectionModes: appearance.detectionModes ?? [],
        ring: {enabled: false},
        "flags.dnd5e.-=isPolymorphed": null, "flags.dnd5e.-=originalActor": null,
        "flags.dnd5e.-=previousActorData": null, "flags.dnd5e.-=previousTokenData": null
    };
    const operations = [];
    for (const scene of game.scenes.values()) {
        const updates = scene.tokens.filter(token => token.actor?.uuid === actor.uuid)
            .map(token => ({_id: token.id, ...foundry.utils.deepClone(tokenData)}));
        if (updates.length) operations.push({action: "update", documentName: "Token", parent: scene, updates});
    }
    const users = game.users.filter(user => user.character?.uuid === actor.uuid)
        .map(user => ({_id: user.id, character: larva.id}));
    if (users.length) operations.push({action: "update", documentName: "User", updates: users});
    if (!actor.isToken) operations.push({
        action: "update", documentName: "Actor",
        updates: [{_id: actor.id, [`flags.${C.ID}.${replacementFlag}`]: larva.id}]
    });
    return operations;
}
