import {Constants as C, ROOT} from "../requests/constants.js";
import {changedHP, damageSource} from "./damage-source.js";
import {commitPlanarUpdates, effectPath, effectState, planarEffect} from "./outer-effects.js";
import {format, label, report, sceneEffects} from "./state.js";

const curse = "beastCurse";
const effectFlag = "outerPlanarEffect";
const tokenFlag = "beastOriginalToken";
const pendingFlag = "pendingBeastForm";
const restoreFlag = "pendingBeastRestore";
const restoreTokenFlag = "pendingBeastTokenRestore";
const icon = `${ROOT}/assets/planar-portals/icons/beastlands.png`;
const skillKeys = ["prc", "sur", "ani"];
const tokenFields = ["name", "width", "height", "alpha", "lockRotation", "texture", "ring", "sight", "detectionModes"];
const text = key => label(`outer.${key}`);
const saveRequests = new WeakMap();
let nativeRevert;
const restoring = new Map();

export function isBeast(actor) {
    const type = actor?.system.details?.type;
    return actor?.type === "npc" && [type?.value ?? type, type?.custom].some(value =>
        ["beast", "animal", "зверь", "животное"].includes(String(value).trim().toLowerCase()));
}

function tokenAppearance(token) {
    const data = token.toObject();
    return Object.fromEntries(tokenFields.filter(key => key in data).map(key => [key, data[key]]));
}

function visibleBeastName(name) {
    return name.replace(/[&<>]/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"})[char]);
}

export function curseDescription({name, failures}) {
    return `<p>${failures >= 3 ? format("outer.youAreBeast", {beast: visibleBeastName(name)})
        : format("outer.beastFailures", {count: failures})}</p>`;
}

function curseEffect(state) {
    return {
        name: format("outer.beastForm", {beast: state.name}), img: icon, description: curseDescription(state),
        flags: {[C.ID]: {[effectFlag]: state}}
    };
}

export function hunterEnabled(scene) {
    if (!scene) return false;
    const state = sceneEffects(scene);
    return state.outerPlane === "beastlands" && state.hunter !== false;
}

export async function grantHunter(actor, sceneId) {
    const existing = planarEffect(actor, "hunter");
    if (existing) {
        if (existing.disabled || (sceneId && effectState(existing).sceneId !== sceneId)) {
            await existing.update({disabled: false, ...(sceneId ? {[`${effectPath}.sceneId`]: sceneId} : {})});
        }
        return;
    }
    await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: text("hunter"), img: icon, description: `<p>${text("hunterHint")}</p>`,
        system: {changes: skillKeys.map(skill => ({key: `system.skills.${skill}.roll.mode`, type: "add", value: "1"}))},
        flags: {[C.ID]: {[effectFlag]: {kind: "hunter", ...(sceneId ? {sceneId} : {})}}}
    }]);
}

function linkedForm(original, requestId) {
    return game.actors.find(actor => actor.isPolymorphed && actor.getFlag("dnd5e", "originalActor") === original.id
        && effectState(planarEffect(actor, curse))?.lastRequest === requestId);
}

async function linkForm(from, to, {reverting = false} = {}) {
    const operations = [];
    for (const scene of game.scenes.values()) {
        const updates = scene.tokens.filter(token => token.actorLink && token.actorId === from.id).map(token => ({
            _id: token.id, actorId: to.id,
            ...(reverting ? token.getFlag(C.ID, tokenFlag) ?? tokenAppearance(to.prototypeToken) : tokenAppearance(to.prototypeToken)),
            ...(reverting ? {[`flags.${C.ID}.-=${tokenFlag}`]: null} : {[`flags.${C.ID}.${tokenFlag}`]: tokenAppearance(token)})
        }));
        if (updates.length) operations.push({action: "update", documentName: "Token", parent: scene, updates});
    }
    const updates = game.users.filter(user => user.character?.id === from.id).map(user => ({_id: user.id, character: to.id}));
    if (updates.length) operations.push({action: "update", documentName: "User", updates});
    await commitPlanarUpdates(operations);
}

export function healthyBeastData(animal) {
    const source = animal.toObject();
    const hp = source.system.attributes.hp;
    const maximum = Number(hp.max) || Number(animal.system.attributes.hp.max);
    if (!Number.isFinite(maximum) || maximum <= 0) throw new Error("The beast has no valid maximum HP");
    source.system.attributes.hp = {...hp, max: maximum, value: maximum, temp: 0, tempmax: 0};
    if (source.system.attributes.death) source.system.attributes.death = {success: 0, failure: 0};
    source.effects = [];
    return source;
}

export async function startBeastCurse(actor, request, data) {
    const priorForm = !actor.isToken && linkedForm(actor, request.id);
    if (priorForm) return linkForm(actor, priorForm);
    const token = actor.token;
    const pending = token?.getFlag(C.ID, pendingFlag);
    if (actor.isPolymorphed) {
        if (pending?.lastRequest === request.id) {
            if (!planarEffect(actor, curse)) await actor.createEmbeddedDocuments("ActiveEffect", [curseEffect(pending)]);
            await token.unsetFlag(C.ID, pendingFlag);
        } else if (!planarEffect(actor, curse)) ui.notifications.warn(text("beastAlreadyTransformed"));
        return;
    }
    if (!actor.isToken && game.actors.some(form => form.isPolymorphed && form.getFlag("dnd5e", "originalActor") === actor.id
        && planarEffect(form, curse))) return;
    const animal = (data.beastUuid && fromUuidSync(data.beastUuid, {strict: false}))
        ?? (data.baseUuid && fromUuidSync(data.baseUuid, {strict: false}));
    if (!isBeast(animal)) throw new Error("The beast for this transformation is no longer available");

    const beast = new CONFIG.Actor.documentClass(healthyBeastData(animal));
    const state = {kind: curse, sceneId: data.sceneId, name: animal.name, failures: 1, lastRequest: request.id};
    const preset = CONFIG.DND5E.transformation.presets.polymorph.settings;
    const settings = new dnd5e.dataModels.settings.TransformationSetting({
        ...preset, effects: [...preset.effects],
        keep: [...preset.keep].filter(key => key !== "hp" && key !== "type").concat("mental", "languages"),
        tempFormula: "", transformTokens: false
    });
    const wasToken = actor.isToken;
    if (wasToken) await token.setFlag(C.ID, pendingFlag, state);
    await actor.transformInto(beast, settings, {renderSheet: false, masterModuleBeastState: state});
    if (wasToken) {
        if (!token.actor?.isPolymorphed) throw new Error("The beast transformation did not complete");
        await token.actor.createEmbeddedDocuments("ActiveEffect", [curseEffect(state)]);
        await token.unsetFlag(C.ID, pendingFlag);
    } else {
        const form = linkedForm(actor, request.id);
        if (!form) throw new Error("D&D 5e did not create the beast form");
        await linkForm(actor, form);
    }
}

export function mayRepeatBeastSave(actor) {
    const state = effectState(planarEffect(actor, curse));
    return actor.isPolymorphed && state?.failures < 3;
}

async function restoreForm(actor) {
    if (actor.isToken) {
        const token = actor.token;
        const candidates = token.parent.tokens.filter(candidate => candidate.id !== token.id && candidate.actorId === token.actorId
            && candidate.getFlag(C.ID, restoreTokenFlag) === token.id && !candidate.actor?.isPolymorphed);
        if (candidates.length > 1) throw new Error("More than one restored token was found");
        const [replacement] = candidates;
        if (replacement) {
            await token.delete({replacements: {[token.id]: replacement.uuid}});
            await replacement.unsetFlag(C.ID, restoreTokenFlag);
            return true;
        }
        // D&D 5e copies the token's flags onto the replacement before deleting the old token.
        if (token.getFlag(C.ID, restoreTokenFlag) !== token.id) await token.setFlag(C.ID, restoreTokenFlag, token.id);
        const restored = await nativeRevert.call(actor, {renderSheet: false});
        if (!restored) throw new Error("D&D 5e did not restore the original form");
        await restored.unsetFlag(C.ID, restoreTokenFlag);
        return true;
    } else {
        const original = game.actors.get(actor.getFlag("dnd5e", "originalActor"));
        if (!original) throw new Error("The original actor for the beast form is unavailable");
        if (!actor.getFlag(C.ID, restoreFlag)) await actor.setFlag(C.ID, restoreFlag, true);
        await linkForm(actor, original, {reverting: true});
    }
    if (!await nativeRevert.call(actor, {renderSheet: false})) throw new Error("D&D 5e did not restore the original form");
    return true;
}

export async function restoreBeastForm(actor) {
    if (!game.user.isGM || !planarEffect(actor, curse) || !actor.isPolymorphed) return false;
    if (restoring.has(actor.uuid)) return restoring.get(actor.uuid);
    const operation = restoreForm(actor);
    restoring.set(actor.uuid, operation);
    try { return await operation; }
    finally { restoring.delete(actor.uuid); }
}

export async function repeatBeastSave(actor, requestId, failed) {
    const effect = planarEffect(actor, curse);
    const state = effectState(effect);
    if (!mayRepeatBeastSave(actor) || state.lastRequest === requestId) return;
    if (!failed) return restoreBeastForm(actor);
    const next = {...state, lastRequest: requestId, failures: state.failures + 1};
    await effect.update({[`flags.${C.ID}.${effectFlag}`]: next, description: curseDescription(next)});
}

function detectBeastDefeat(target, amount, changes, options) {
    if (!options || options.midiUndo || !amount || !isBeast(target) || !(target.system.attributes.hp.value > 0) || changedHP(changes) !== 0) return;
    const {scene, source, targetToken: token} = damageSource(target, options);
    if (!scene || !sceneEffects(scene).beastTransform) return;
    if (!source || !["character", "npc"].includes(source.type) || source.uuid === target.uuid
        || source.isPolymorphed || !scene.tokens.some(entry => entry.actor?.uuid === source.uuid)) return;
    return {
        id: foundry.utils.randomID(), sceneId: scene.id, sourceUuid: source.uuid, beastUuid: target.uuid,
        baseUuid: token?.baseActor?.uuid ?? target.uuid
    };
}

export function registerBeastlands(onDefeat) {
    const actorClass = CONFIG.Actor?.documentClass;
    if (typeof actorClass?.prototype.revertOriginalForm !== "function") return;
    nativeRevert = actorClass.prototype.revertOriginalForm;
    const resumeRestores = () => {
        if (game.users.activeGM !== game.user) return;
        for (const actor of game.actors.values()) {
            if (actor.getFlag(C.ID, restoreFlag)) restoreBeastForm(actor).catch(report);
        }
        for (const scene of game.scenes.values()) {
            for (const token of scene.tokens) {
                if (token.actorLink !== false) continue;
                const original = token.getFlag(C.ID, restoreTokenFlag);
                if (original === token.id && token.actor?.isPolymorphed) restoreBeastForm(token.actor).catch(report);
                else if (original && !scene.tokens.has(original)) token.unsetFlag(C.ID, restoreTokenFlag).catch(report);
            }
        }
    };
    Hooks.once("ready", resumeRestores);
    Hooks.on("userConnected", resumeRestores);
    actorClass.prototype.revertOriginalForm = function (...args) {
        if (!planarEffect(this, curse)) return nativeRevert.apply(this, args);
        if (game.user.isGM) return restoreBeastForm(this);
        ui.notifications.warn(text("beastCurseNeedsSave"));
    };
    Hooks.on("dnd5e.transformActorV2", (_actor, _source, data, _settings, options) => {
        if (options.masterModuleBeastState) data.effects.push(curseEffect(options.masterModuleBeastState));
    });

    // Carry a damage event to the active GM through the update that actually sets the beast's HP to zero.
    const pending = new Map();
    Hooks.on("dnd5e.preApplyDamage", (target, amount, changes, options) => {
        const defeat = detectBeastDefeat(target, amount, changes, options);
        if (!defeat) return;
        const entries = saveRequests.get(options) ?? new Map();
        entries.set(target.uuid, defeat);
        saveRequests.set(options, entries);
        pending.set(target.uuid, defeat);
        setTimeout(() => { if (pending.get(target.uuid) === defeat) pending.delete(target.uuid); }, 2000);
    });
    function attachDefeat(target, changes, options) {
        if (!target) return;
        const defeat = pending.get(target.uuid);
        if (defeat && changedHP(changes) === 0) {
            options.masterModuleBeastDefeat = defeat;
            pending.delete(target.uuid);
        }
    }
    function finishDefeat(target, {masterModuleBeastDefeat}) {
        if (target && masterModuleBeastDefeat?.beastUuid === target.uuid) {
            onDefeat(target, masterModuleBeastDefeat).catch(report);
        }
    }
    Hooks.on("preUpdateActor", attachDefeat);
    Hooks.on("preUpdateToken", (token, changes, options) => {
        if (!token.actorLink) attachDefeat(token.actor, changes, options);
    });
    Hooks.on("updateActor", (target, _changes, options) => finishDefeat(target, options));
    Hooks.on("updateToken", (token, _changes, options) => finishDefeat(token.actor, options));
    Hooks.on("dnd5e.applyDamage", (target, _amount, options) => {
        const entries = saveRequests.get(options);
        const defeat = entries?.get(target.uuid);
        if (!defeat) return;
        entries.delete(target.uuid);
        pending.delete(target.uuid);
        onDefeat(target, defeat).catch(report);
    });
}
