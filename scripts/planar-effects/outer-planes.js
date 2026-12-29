import {policy} from "./policy.js";
import {accepts, affected} from "./targets.js";
import {Constants as C} from "../requests/constants.js";
import {abyssLocation, abyssOutcome, canBeCorrupted, clearAbyss, registerAbyss, trackAbyss} from "./abyss.js";
import {bytopiaEligible, characterAlignment, hasDissonance, isGood, parseAlignment, planeGroups} from "./alignments.js";
import {gravityFor} from "./atlas.js";
import {createEffect, effectFlag, updateEffect} from "./outer-effects.js";
import {syncArcadiaVitality} from "./arcadia.js";
import {clearArcadiaRegions} from "./arcadia-lighting.js";
import {grantHunter, hunterEnabled, isBeast, mayRepeatBeastSave, registerBeastlands, repeatBeastSave, restoreBeastForm, startBeastCurse} from "./beastlands.js";
import {clearDespair, despairOutcome, registerCalmEmotions, replaceDespair} from "./despair.js";
import {feyMemoryImmune, wishAwayFeywildTime} from "./feywild.js";
import {hadesFailure, hasLarvaForm, protectHadesRest, registerHades} from "./hades.js";
import {limboLightRemovals, removeOrphanedLimboLights, syncStabilizationLight} from "./limbo.js";
import {applyPrisonPlane, protectWindExhaustion, registerWindExhaustion} from "./lower-planes.js";
import {registerSpellInterference} from "./spell-interference.js";
import {
    alignmentPlanes, arboreaOutcome, arboreaVisit, commitPlanarUpdates, day, deleteEffect, dispelOuterEffects, effectState,
    elysiumOutcome, exhaustionIncrease, imposeBytopia, imposePlanarAlignment,
    lesserRestoration, migrateArboreaLonging, planarEffect, removePlanarExhaustion, startExistingBytopiaTimer,
    syncCelestiaBless, trackExhaustionRecovery, trackPlanarAlignment
} from "./outer-effects.js";
import {activeSettings, planarSettings, canEditScene, flag, format, isDnd5e, label, report, rollMode, rollsKey, rulesChanged, sceneEffects, setSceneEffect, viewedScene, worldRulesKey, worldScope} from "./state.js";

const requestHandler = `${C.ID}.outerPlanes`;
export const resetWorldKey = "planarEffectsReset";
const resultFlag = "outerPlanarResult";
const defaultDC = 10;
const saveDC = data => data.dc ?? defaultDC;
const tests = {
    dissonance: {ability: "con", eligible: hasDissonance},
    bytopia: {ability: "wis", eligible: bytopiaEligible},
    elysium: {ability: "wis", eligible: () => true},
    beastTransform: {ability: "cha"},
    beastRecovery: {ability: "cha"},
    arboreaLonging: {ability: "cha", eligible: () => true},
    madWind: {ability: "wis"},
    abyssCorruption: {ability: "cha", eligible: canBeCorrupted},
    abyssRecovery: {ability: "cha"},
    abyssControl: {ability: "cha"},
    hadesTransformation: {ability: "wis"},
    gehennaInterference: {ability: "cha"},
    nineHells: {ability: "wis", eligible: canBeCorrupted},
    mechanusOrder: {ability: "wis", eligible: alignment => Boolean(alignment && alignment !== "ln")},
    feyMemory: {ability: "wis", eligible: () => true},
    shadowDespair: {ability: "wis", eligible: () => true},
    hadesDespair: {ability: "wis", eligible: () => true},
    despairRecovery: {ability: "wis"}
};
const visitSaves = new Set(["bytopia", "nineHells", "mechanusOrder", "elysium", "dissonance",
    "abyssCorruption", "hadesTransformation", "madWind", "beastTransform", "gehennaInterference", "shadowDespair", "hadesDespair"]);
const savePlanes = {
    dissonance: "general", bytopia: "bytopia", elysium: "elysium", beastTransform: "beastlands",
    beastRecovery: "beastlands", arboreaLonging: "arborea", madWind: "pandemonium",
    abyssCorruption: "abyss", abyssRecovery: "abyss", abyssControl: "abyss", hadesTransformation: "hades",
    gehennaInterference: "gehenna", nineHells: "nine-hells", mechanusOrder: "mechanus",
    feyMemory: "feywild", shadowDespair: "shadowfell", hadesDespair: "hades"
};
const groupSaves = new Set(["bytopia", "elysium", "arboreaLonging", "nineHells", "mechanusOrder", "shadowDespair", "hadesDespair"]);
const hadesSave = data => data.kind === "hadesTransformation" || (data.kind === "dissonance" && data.onHades);
const requiresGM = data => data.kind === "beastTransform" || data.kind === "beastRecovery" || hadesSave(data);
const abyssSaves = new Set(["abyssCorruption", "abyssRecovery", "abyssControl"]);
const despairSaves = new Set(["shadowDespair", "hadesDespair", "despairRecovery"]);
const breakEnchantment = new Set(["eBbyE0du7mEJWDbZ", "5nYzFGATnggEH6oq"]);
const text = key => label(`outer.${key}`);
const planeOf = scene => scene && sceneEffects(scene).outerPlane;
const currentWorldTime = () => game.time.worldTime;
const pendingSaves = new Set();
const pendingDefeats = new Set();
let gmResults = Promise.resolve();
let maintenance = Promise.resolve();

export function outerPlanesAvailable() {
    return Boolean(CONFIG.DND5E?.requests && foundry.documents?.modifyBatch);
}

export function outerPlaneOptions(scene) {
    const selected = planarSettings(scene).outerPlane;
    return Object.entries(planeGroups).map(([group, ids]) => ({
        label: ["special", "core", "inner", "energy", "borders"].includes(group) ? label("atlas." + group) : text(group),
        planes: ids.map(id => ({
            id, name: label("atlas.names." + id), selected: selected === id
        }))
    }));
}

export function isOuterPlane(value) {
    return value === "" || Object.values(planeGroups).some(ids => ids.includes(value));
}

const canUpdate = actor => actor?.canUserModify(game.user, "update");
const isCreature = actor => ["character", "npc"].includes(actor?.type);
const eligible = (kind, actor, scene) => isCreature(actor)
    && tests[kind].eligible(parseAlignment(characterAlignment(actor)), planeOf(scene));
const allUsers = () => [...game.users.values()];
const activePlayers = () => allUsers().filter(user => user.active && !user.isGM);

function uniqueActors(actors) {
    return [...new Map(actors.filter(isCreature).map(actor => [actor.uuid, actor])).values()];
}

function onScene(actor, scene) {
    return Boolean(actor?.uuid && scene?.tokens.some(token => token.actor?.uuid === actor.uuid));
}

function partyActor(actor) {
    return game.users.some(user => !user.isGM && user.character?.uuid === actor.uuid);
}

function selectedActors() {
    return uniqueActors((globalThis.canvas?.tokens?.controlled ?? []).map(token => token.actor))
        .filter(actor => canUpdate(actor) && (!worldScope() || onScene(actor, game.scenes.active)));
}

function selectCreatures() {
    const actors = selectedActors();
    if (!actors.length) ui.notifications.warn(text("selectCreatures"));
    return actors;
}

function ownerRecipient(actor, users = activePlayers()) {
    const owners = users.filter(user => actor.testUserPermission(user, "OWNER"));
    return owners.find(user => user.character?.uuid === actor.uuid) ?? owners[0] ?? game.user;
}

async function postSaves(kind, pairs, scene, {requestId, ...details} = {}) {
    if (visitSaves.has(kind)) pairs = pairs.filter(({actor}) => accepts(scene, actor));
    if (!pairs.length) return;
    const {ability} = tests[kind];
    if (kind === "dissonance" && scene && sceneEffects(scene).hadesTransformation) details.onHades = true;
    const description = format("outer.savePrompt", {ability: game.i18n.localize(CONFIG.DND5E.abilities[ability].label), dc: saveDC(details)});
    const gms = allUsers().filter(user => user.isGM).map(user => user.id);
    const requests = await CONFIG.ChatMessage.documentClass.createDocuments(pairs.map(({actor, user}) => ({
        ...(requestId ? {_id: requestId} : {}),
        type: "request",
        flavor: text(kind),
        content: `<p>${description}</p>`,
        whisper: [...new Set([user.id, ...gms])],
        system: {
            handler: requestHandler,
            button: {icon: "fa-solid fa-dice-d20", label: `${C.ID}.planarEffects.outer.rollSave`},
            data: {kind, sceneId: scene?.id,
                ...(scene && visitSaves.has(kind) ? {visitId: sceneEffects(scene).visitId ?? null, plane: planeOf(scene) ?? ""} : {}),
                resetId: scene && sceneEffects(scene).resetId,
                worldResetId: game.settings.get(C.ID, resetWorldKey), worldScope: worldScope(), resultId: foundry.utils.randomID(), ...details},
            targets: [{actor: actor.uuid, user: user.id}]
        }
    })), requestId ? {keepId: true} : {});
    for (const [index, request] of (requests ?? []).entries()) {
        const {actor} = pairs[index];
        const plane = savePlanes[kind] ?? effectState(planarEffect(actor, "despair"))?.plane ?? planeOf(scene) ?? "shadowfell";
        if (rollMode(plane, scene) === "automatic") await resolveSave(actor, request, request.system.data, {automatic: true});
    }
}

async function postBeastDefeat(target, {id, sceneId, sourceUuid, beastUuid, baseUuid}) {
    if (game.users.activeGM !== game.user || !isBeast(target) || target.system.attributes.hp.value !== 0
        || !/^[a-z\d]{16}$/i.test(id) || pendingDefeats.has(id) || game.messages.has(id)) return;
    const scene = game.scenes.get(sceneId);
    const source = fromUuidSync(sourceUuid, {strict: false});
    if (!isCreature(source) || source.isPolymorphed || !onScene(target, scene) || !onScene(source, scene)
        || !sceneEffects(scene).beastTransform) return;
    pendingDefeats.add(id);
    try {
        await postSaves("beastTransform", [{actor: source, user: ownerRecipient(source)}], scene, {requestId: id, beastUuid, baseUuid});
    } finally {
        pendingDefeats.delete(id);
    }
}

export const dissonanceOn = scene => sceneEffects(scene).dissonanceRules !== false && policy().dissonance !== "reference";

export async function checkDissonance(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    if (!planeOf(scene)) return ui.notifications.warn(text("choosePlane"));
    if (!dissonanceOn(scene)) return;
    const actors = selectCreatures();
    if (!actors.length) return;
    const matches = actors.filter(actor => accepts(scene, actor) && eligible("dissonance", actor, scene));
    const unknown = actors.filter(actor => !parseAlignment(characterAlignment(actor))).length;
    await postSaves("dissonance", matches.map(actor => ({actor, user: ownerRecipient(actor)})), scene);
    ui.notifications.info(format("outer.dissonanceChecked", {checked: actors.length, count: matches.length, unknown}));
}

export async function requestMadWind(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    if (sceneEffects(scene).pandemoniumSheltered) return ui.notifications.info(text("pandemoniumShelterNotice"));
    const actors = selectCreatures().filter(actor => accepts(scene, actor));
    await postSaves("madWind", actors.map(actor => ({actor, user: ownerRecipient(actor)})), scene);
    if (actors.length) ui.notifications.info(format("outer.savesRequested", {count: actors.length}));
}

export async function markPrisonPlane() {
    if (game.user.isGM) await applyPrisonPlane(selectCreatures().filter(actor => accepts(viewedScene(), actor)));
}

export async function requestGehennaSave(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    await postSaves("gehennaInterference", selectCreatures().map(actor => ({actor, user: ownerRecipient(actor)})), scene);
}

export async function selectedDespair(variant) {
    if (!game.user.isGM) return;
    const actors = selectCreatures().filter(actor => !variant || accepts(viewedScene(), actor));
    await commitPlanarUpdates(actors.flatMap(actor => variant ? replaceDespair(actor, variant) : clearDespair(actor)));
}

export async function wishForSelected() {
    if (game.user.isGM) await wishAwayFeywildTime(selectedActors());
}

export async function removeSelectedAbyssCorruption() {
    if (!game.user.isGM) return;
    const actors = selectCreatures();
    const operations = actors.flatMap(actor => clearAbyss(actor));
    await commitPlanarUpdates(operations);
    if (actors.length) ui.notifications.info(format("outer.dispelled", {count: operations.length}));
}

function playerPairs(kind, scene) {
    if (worldScope() && scene?.id !== game.scenes.active?.id) return [];
    // With an explicit roster the GM also rolls for creatures without an active owner.
    const state = planarSettings(scene);
    if (state.targetMode === "only") {
        return uniqueActors(scene.tokens.map(token => token.actor))
            .filter(actor => affected(state, actor) && eligible(kind, actor, scene) && canUpdate(actor))
            .map(actor => ({actor, user: ownerRecipient(actor)}));
    }
    const pairs = new Map();
    for (const user of activePlayers()) {
        const actor = user.character;
        if (!isCreature(actor)) continue;
        if ((!worldScope() || onScene(actor, scene)) && accepts(scene, actor) && eligible(kind, actor, scene) && actor.testUserPermission(user, "OWNER") && !pairs.has(actor.uuid)) {
            pairs.set(actor.uuid, {actor, user});
        }
    }
    return [...pairs.values()];
}

export async function requestPlayerSaves(kind, scene = viewedScene(), details) {
    if (!game.user.isGM || !scene || !groupSaves.has(kind)) return;
    const pairs = playerPairs(kind, scene);
    if (!pairs.length) {
        ui.notifications.info(text("noRecipients"));
        return 0;
    }
    await postSaves(kind, pairs, scene, details);
    ui.notifications.info(format("outer.savesRequested", {count: pairs.length}));
    return pairs.length;
}

export async function requestFeyMemory(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    const selected = selectedActors();
    const pairs = globalThis.canvas?.tokens?.controlled?.length ? selected.filter(actor => accepts(scene, actor)).map(actor => ({actor, user: ownerRecipient(actor)})) : playerPairs("feyMemory", scene);
    if (!pairs.length) return ui.notifications.info(text("noRecipients"));
    const automatic = pairs.filter(({actor}) => feyMemoryImmune(actor));
    if (automatic.length) {
        const chat = CONFIG.ChatMessage.documentClass;
        const gms = allUsers().filter(user => user.isGM).map(user => user.id);
        await chat.createDocuments(automatic.map(({actor, user}) => ({
            speaker: chat.getSpeaker({actor}), flavor: text("feyMemory"),
            whisper: [...new Set([user.id, ...gms])],
            content: `<p>${text("feyMemoryAutomatic")}</p><p>${text("feyMemoryPassed")}</p>`
        })));
    }
    await postSaves("feyMemory", pairs.filter(({actor}) => !feyMemoryImmune(actor)), scene);
}

export async function markArborea(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    const start = sceneEffects(scene).arboreaStarted;
    const now = currentWorldTime();
    if (typeof start !== "number") await setSceneEffect(scene, "arboreaStarted", now);
    ui.notifications.info(format("outer.arboreaVisit", arboreaVisit(start ?? now, now)));
}

export async function leaveArborea(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    const start = sceneEffects(scene).arboreaStarted;
    if (typeof start !== "number") return ui.notifications.warn(text("arboreaStartFirst"));
    const {dc} = arboreaVisit(start, currentWorldTime());
    if (await requestPlayerSaves("arboreaLonging", scene, {dc})) {
        await setSceneEffect(scene, "arboreaStarted", null);
    }
}

export function currentPlanarRequest(data, actor) {
    if ((data.worldResetId ?? "") !== game.settings.get(C.ID, resetWorldKey)) return false;
    if (!data.sceneId) return !hadesSave(data);
    if (data.worldScope !== undefined && data.worldScope !== worldScope()) return false;
    if (worldScope() && data.sceneId !== game.scenes.active?.id) return false;
    const scene = game.scenes.get(data.sceneId);
    if (!scene) return false;
    const state = sceneEffects(scene);
    if ((data.resetId ?? null) !== (state.resetId ?? null)) return false;
    if (state.modernRules === false) return false;
    if (data.kind === "dissonance" && (!dissonanceOn(scene) || (actor && !eligible("dissonance", actor, scene)))) return false;
    if (hadesSave(data)) {
        if (!state.hadesTransformation) return false;
        if (actor && !onScene(actor, scene)
            && (worldScope() || scene.id !== game.scenes.active?.id || !partyActor(actor))) return false;
    }
    if (actor && (visitSaves.has(data.kind) || data.kind === "feyMemory"
        || (data.kind === "arboreaLonging" && !data.effectId)) && !affected(state, actor)) return false;
    if (!visitSaves.has(data.kind)) return true;
    if (data.visitId !== undefined) return data.visitId === (state.visitId ?? null) && data.plane === (state.outerPlane ?? "");
    // Cards made before visit IDs were introduced.
    const expected = {bytopia: "bytopia", nineHells: "nine-hells", mechanusOrder: "mechanus", elysium: "elysium"}[data.kind];
    return !state.visitId && (!expected || !state.outerPlane || expected === state.outerPlane);
}

function verifyRecipient(actor, request, data) {
    if (!canUpdate(actor) || !isCreature(actor) || request.type !== "request"
        || request.system.handler !== requestHandler || !Object.hasOwn(tests, data.kind)
        || !/^[a-z\d]{16}$/i.test(data.resultId)) return false;
    const target = request.system.targets.find(entry => entry.actor === actor.uuid);
    return allowedRoller(game.user, request.author, target, data.kind);
}

function allowedRoller(user, author, target, kind) {
    if (!user || !author || !target?.user) return false;
    if (!user.isGM && target.user.id !== user.id) return false;
    return author.isGM || (kind !== "beastTransform" && author.id === target.user.id);
}

function saveReceipt(result, request, actorUuid, summary) {
    const update = {_id: result.id, "flags.dnd5e.requestResult": {actorUuid, requestId: request.id}};
    if (summary) update.flavor = `${request.flavor} · ${summary}`;
    return {action: "update", documentName: "ChatMessage", updates: [update]};
}

async function recordRoll(actor, request, data, event, automatic) {
    const saved = game.messages.get(data.resultId);
    if (saved) {
        const flag = saved.getFlag(C.ID, resultFlag);
        if (flag?.requestId === request.id && flag.actorUuid === actor.uuid) return saved;
        throw new Error("Planar saving throw result does not match the request");
    }
    const {ability} = tests[data.kind];
    const speaker = CONFIG.ChatMessage.documentClass.getSpeaker({actor});
    const rollMode = "gmroll";
    const [roll] = await actor.rollSavingThrow({ability, target: saveDC(data), event}, automatic ? {configure: false} : {}, {create: false, rollMode}) ?? [];
    if (!Number.isFinite(roll?.total)) return;
    const message = await CONFIG.Dice.D20Roll.toMessage([roll], {
        speaker, flavor: request.flavor, type: "save", system: {ability},
        flags: {[C.ID]: {[resultFlag]: {requestId: request.id, actorUuid: actor.uuid}}}
    }, {create: false, rollMode});
    const recipient = request.system.targets.find(entry => entry.actor === actor.uuid).user;
    const whisper = [...new Set([...(message.whisper ?? []), recipient.id])];
    return CONFIG.ChatMessage.documentClass.create({...message, whisper, _id: data.resultId}, {keepId: true});
}

async function resolveSave(actor, request, data, {event, automatic = false} = {}) {
    if (!verifyRecipient(actor, request, data) || pendingSaves.has(actor.uuid)) return;
    if (!currentPlanarRequest(data, actor)) return ui.notifications.info(text("planarRequestCancelled"));
    pendingSaves.add(actor.uuid);
    try {
        const result = await recordRoll(actor, request, data, event, automatic);
        if (!currentPlanarRequest(data, actor)) return;
        if (requiresGM(data)) {
            if (result && !result.getFlag("dnd5e", "requestResult")) {
                if (game.users.activeGM === game.user) await processGMResult(result);
                else if (!game.users.activeGM) ui.notifications.info(text(hadesSave(data) ? "hadesWaitingForGM" : "beastWaitingForGM"));
            }
            return;
        }
        if (!result || result.getFlag("dnd5e", "requestResult")) return result;
        // Only the author of the saved roll can finish it. This keeps simultaneous clicks
        // from both applying its outcome, while the result ID keeps them from saving two rolls.
        if (result.author?.id !== game.user.id) return;
        const failed = result.rolls[0].total < saveDC(data);
        let updates = [];
        let summary;
        if (data.kind === "arboreaLonging") updates = arboreaOutcome(actor, failed, {...data, dc: saveDC(data)});
        if (data.kind === "elysium") updates = elysiumOutcome(actor, failed, data.sceneId);
        if (data.kind === "bytopia" && failed) updates = await imposeBytopia(actor, data.sceneId);
        if (data.kind === "dissonance" && failed) updates = await exhaustionIncrease(actor, {sceneId: data.sceneId});
        if (data.kind === "madWind" && failed) updates = await exhaustionIncrease(actor, {wind: true, sceneId: data.sceneId});
        if (abyssSaves.has(data.kind)) updates = await abyssOutcome(actor, failed, data, result);
        if (despairSaves.has(data.kind)) updates = await despairOutcome(actor, failed, data, result);
        if (data.kind === "nineHells" && failed) updates = await imposePlanarAlignment(actor, data.kind, data.sceneId, "le");
        if (data.kind === "mechanusOrder" && failed) updates = await imposePlanarAlignment(actor, data.kind, data.sceneId, "ln");
        if (data.kind === "gehennaInterference") summary = text(failed ? "gehennaFailed" : "gehennaPassed");
        if (data.kind === "feyMemory") summary = text(failed ? "feyMemoryFailed" : "feyMemoryPassed");
        if (!updates || !currentPlanarRequest(data, actor)) return;
        await commitPlanarUpdates([...updates, saveReceipt(result, request, actor.uuid, summary)]);
        return result;
    } catch (error) {
        report(error);
    } finally {
        pendingSaves.delete(actor.uuid);
    }
}

function processGMResult(result) {
    if (game.users.activeGM !== game.user) return;
    const mark = result.getFlag(C.ID, resultFlag);
    const request = mark && game.messages.get(mark.requestId);
    const data = request?.type === "request" && request.system.handler === requestHandler && request.system.data;
    if (!data || !requiresGM(data) || result.id !== data.resultId
        || result.type !== "save" || result.system?.ability !== tests[data.kind]?.ability) return;
    const entry = request.system.targets.find(target => target.actor === mark.actorUuid);
    const owner = result.author;
    if (!allowedRoller(owner, request.author, entry, data.kind)) return;
    gmResults = gmResults.then(async () => {
        if (game.users.activeGM !== game.user || result.getFlag("dnd5e", "requestResult")) return;
        const total = result.rolls[0]?.total;
        if (!Number.isFinite(total)) return;
        const actor = fromUuidSync(mark.actorUuid, {strict: false});
        if (isCreature(actor) && currentPlanarRequest(data, actor) && actor.testUserPermission(owner, "OWNER")) {
            if (hadesSave(data)) {
                const updates = total < defaultDC
                    ? await hadesFailure(actor, result.id, data.kind === "hadesTransformation", data.sceneId) : [];
                if (game.users.activeGM !== game.user || !currentPlanarRequest(data, actor)) return;
                await commitPlanarUpdates([...updates, saveReceipt(result, request, mark.actorUuid)]);
                return;
            }
            if (data.kind === "beastTransform" && total < defaultDC) await startBeastCurse(actor, request, data);
            if (data.kind === "beastRecovery") await repeatBeastSave(actor, request.id, total < defaultDC);
        }
        await result.setFlag("dnd5e", "requestResult", {actorUuid: mark.actorUuid, requestId: request.id});
    }).catch(report);
    return gmResults;
}

export async function removeSelectedBeastCurses() {
    if (!game.user.isGM) return;
    const actors = selectCreatures();
    if (!actors.length) return;
    let count = 0;
    for (const actor of actors) if (await restoreBeastForm(actor)) count++;
    ui.notifications.info(format("outer.beastCursesRemoved", {count}));
}

export async function applyCelestia(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    const actors = selectCreatures();
    if (!actors.length) return;
    if (sceneEffects(scene).celestiaOff) await setSceneEffect(scene, "celestiaOff", false);
    const matches = actors.filter(actor => accepts(scene, actor) && isGood(parseAlignment(characterAlignment(actor))));
    for (const actor of matches) await syncCelestiaBless(actor, scene.id, {inside: true, manual: planeOf(scene) !== "mount-celestia"});
    ui.notifications.info(format("outer.blessApplied", {count: matches.length}));
}

function alignmentLocation(scene, state) {
    const plane = planeOf(scene);
    return plane === alignmentPlanes[state.kind]
        || (scene?.id === state.sceneId && !plane && (state.implicitPlane ?? plane === undefined));
}

export async function removeCelestia(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    await setSceneEffect(scene, "celestiaOff", true);
    await maintenance;
    for (const actor of worldCreatures()) {
        const effect = planarEffect(actor, "celestia");
        if (effect && (effectState(effect).sceneId === scene.id || onScene(actor, scene)
            || (scene === game.scenes.active && partyActor(actor)))) {
            await syncCelestiaBless(actor, scene.id, {inside: false, off: true});
        }
    }
}

export const dispelPlanarEffects = actor => [...dispelOuterEffects(actor), ...clearAbyss(actor)];

export async function dispelSelected() {
    if (!game.user.isGM) return;
    const actors = selectCreatures();
    if (!actors.length) return;
    let count = 0;
    for (const actor of actors) {
        const updates = dispelPlanarEffects(actor);
        if (!updates.length) continue;
        await commitPlanarUpdates(updates);
        count++;
    }
    ui.notifications.info(format("outer.dispelled", {count}));
}

const resetSceneFlags = {
    targetMode: "only", targetIds: [], heroicRest: false,
    physicalRules: true, showLaws: false, layerId: "", layerEffects: [], classicRules: false, modernRules: true, approval: "", dissonanceRules: true, outerPlane: "", mechanus: null, bloodlust: null, hunter: null, celestiaOff: null,
    beastTransform: false, abyssCorruption: false, hadesTransformation: false, gehennaInterference: false,
    arcadiaVitality: false, pandemoniumSheltered: false, arcadiaStarted: null, arboreaStarted: null,
    arcadiaLighting: null, arboreaLighting: null, arcadiaLightClock: null, arcadiaLightMinute: null, arcadiaLightAnchor: null,
    hades: "off", ysgardBanner: null
};

async function clearCreatureInfluences(actor, scene) {
    const sceneId = scene?.id;
    const belongs = effect => !sceneId || effectState(effect)?.sceneId === sceneId;
    const token = actor.token;
    const original = game.actors.get(actor.getFlag?.("dnd5e", "originalActor"));
    const curse = planarEffect(actor, "beastCurse");
    // A linked polymorph can restore tokens on several maps. Reserve that for a world reset.
    if (curse && belongs(curse) && (!scene || token || ![...game.scenes.values()].some(s => s !== scene && onScene(actor, s)))) {
        if (await restoreBeastForm(actor)) actor = token?.actor ?? original;
    }
    if (!actor) return;
    const operations = dispelOuterEffects(actor, sceneId);
    for (const effect of actor.effects.values()) {
        const state = effectState(effect);
        if (!state || !belongs(effect)) continue;
        // These effects have associated history, or require the native form restoration above.
        if (Object.hasOwn(alignmentPlanes, state.kind) || ["elysium", "arborea"].includes(state.kind)
            || (scene && state.kind === "beastCurse" && actor.isPolymorphed)) continue;
        operations.push(deleteEffect(effect));
    }
    operations.push(...removePlanarExhaustion(actor, sceneId));
    await commitPlanarUpdates(operations.map(operation => ({...operation, masterModulePlanarReset: true})));
}

export async function resetPlanarInfluences(scene = viewedScene(), scope) {
    if (!game.user.isGM || !foundry.documents?.modifyBatch) return;
    const title = text("planarReset");
    const choice = scope ?? await foundry.applications.api.DialogV2.wait({
        window: {title}, modal: true, rejectClose: false,
        content: `<p>${text("planarResetScope")}</p><p>${text("planarResetConsequences")}</p>`
            + (worldScope() ? `<p>${text("planarResetSharedRules")}</p>` : ""),
        buttons: [
            ...(canEditScene(scene) ? [{action: "scene", label: text("planarResetScene")}] : []),
            {action: "world", label: text("planarResetWorld")},
            {action: "cancel", label: text("planarResetCancel"), default: true}
        ]
    });
    if (choice !== "world" && choice !== "scene") return;
    if (!game.user.isGM || (choice === "scene" && !canEditScene(scene))) return;
    const world = choice === "world";
    const scenes = world ? [...game.scenes.values()] : [scene];
    if (world) {
        await game.settings.set(C.ID, resetWorldKey, foundry.utils.randomID());
        await game.settings.set(C.ID, worldRulesKey, {});
    }
    const path = `flags.${C.ID}.${flag}`;
    const updates = scenes.map(entry => ({_id: entry.id, ...Object.fromEntries(
        Object.entries({...resetSceneFlags, resetId: foundry.utils.randomID()}).map(([key, value]) => [`${path}.${key}`, value])
    )}));
    if (updates.length) await commitPlanarUpdates([{action: "update", documentName: "Scene", updates}]);
    await maintenance;
    await gmResults;
    await commitPlanarUpdates(limboLightRemovals(scenes));
    await clearArcadiaRegions(scenes);
    const failures = [];
    if (isDnd5e()) {
        const actors = world ? worldCreatures() : uniqueActors(scene.tokens.map(token => token.actor));
        for (const actor of actors) {
            try {
                await clearCreatureInfluences(actor, world ? null : scene);
            } catch (error) {
                failures.push(new Error(actor.name, {cause: error}));
            }
        }
    }
    if (failures.length) {
        console.error(`${C.ID} | Planar Effects`, new AggregateError(failures));
        ui.notifications.warn(format("outer.planarResetPartial", {count: failures.length}));
        return false;
    }
    ui.notifications.info(text(world ? "planarResetWorldDone" : "planarResetSceneDone"));
    return true;
}

function restLocation(actor) {
    if (!actor) return;
    if (worldScope()) {
        const scene = game.scenes.active;
        return onScene(actor, scene) ? scene : undefined;
    }
    if (actor.token?.parent) return actor.token.parent;
    const scene = viewedScene();
    if (onScene(actor, scene)) return scene;
    const active = game.scenes.active;
    if (partyActor(actor) || onScene(actor, active)) return active;
}

async function longRest(actor, config) {
    if (config.type !== "long" || !isCreature(actor) || !canUpdate(actor)) return;
    const scene = restLocation(actor);
    if (scene && sceneEffects(scene).modernRules === false) return;
    const recipient = game.user.isGM ? ownerRecipient(actor) : game.user;
    const pairs = [{actor, user: recipient}];
    if (mayRepeatBeastSave(actor)) await postSaves("beastRecovery", pairs, scene);
    const longing = planarEffect(actor, "arborea");
    if (longing) await postSaves("arboreaLonging", pairs, scene, {dc: effectState(longing).dc, effectId: longing.id});
    const corruption = planarEffect(actor, "abyss");
    if (corruption) await postSaves("abyssRecovery", pairs, scene, {dc: 15, effectId: corruption.id});
    const despair = planarEffect(actor, "despair");
    if (despair) await postSaves("despairRecovery", pairs, scene, {dc: 15, effectId: despair.id});
    if (!scene || !accepts(scene, actor)) return;
    if (!corruption && sceneEffects(scene).abyssCorruption && eligible("abyssCorruption", actor, scene)) {
        await postSaves("abyssCorruption", pairs, scene);
    }
    const plane = planeOf(scene);
    if (sceneEffects(scene).hadesTransformation && !hasLarvaForm(actor)) await postSaves("hadesTransformation", pairs, scene);
    if (dissonanceOn(scene) && eligible("dissonance", actor, scene)) {
        await postSaves("dissonance", pairs, scene);
    }
    if (plane === "bytopia" && eligible("bytopia", actor, scene)) await postSaves("bytopia", pairs, scene);
    if (plane === "nine-hells" && eligible("nineHells", actor, scene)) await postSaves("nineHells", pairs, scene);
    if (plane === "mechanus" && eligible("mechanusOrder", actor, scene)) await postSaves("mechanusOrder", pairs, scene);
    if (plane === "elysium") {
        await commitPlanarUpdates(elysiumOutcome(actor, false));
        await postSaves("elysium", pairs, scene);
    }
    if (plane === "mount-celestia" && isGood(parseAlignment(characterAlignment(actor)))) {
        await lesserRestoration(actor);
    }
}

function trackLocation(actor, fallback, active) {
    if (worldScope()) return onScene(actor, active) ? active : undefined;
    if (actor.token?.parent) return actor.token.parent;
    if (active && (partyActor(actor) || onScene(actor, active))) return active;
    return game.scenes.get(fallback);
}

function visitorScene(actor, state, active) {
    if (worldScope()) return trackLocation(actor, state.sceneId, active);
    // A GM can start a visit in their viewed scene while the active scene still belongs to another group.
    if (!actor.token?.parent && state.originActive && state.originActive === active?.id) {
        return game.scenes.get(state.sceneId) ?? active;
    }
    return trackLocation(actor, state.sceneId, active);
}

const travelKind = {bytopia: "bytopia", "nine-hells": "nineHells", mechanus: "mechanusOrder", abyss: "abyss"};

export async function leavePlanarVisit(kind, scene = viewedScene()) {
    if (!game.user.isGM || !scene || !Object.values(travelKind).includes(kind)) return;
    await maintenance;
    const selected = selectedActors();
    if (worldScope() && scene.id !== game.scenes.active?.id) return;
    const actors = globalThis.canvas?.tokens?.controlled?.length ? selected
        : uniqueActors(activePlayers().map(user => user.character)).filter(actor => !worldScope() || onScene(actor, scene));
    const active = game.scenes.active;
    const now = currentWorldTime();
    let count = 0;
    for (const actor of actors) {
        const effect = planarEffect(actor, kind);
        if (!effect) continue;
        const location = visitorScene(actor, effectState(effect), active) ?? scene;
        const departedFrom = location.id;
        const updates = kind === "abyss" ? trackAbyss(actor, effect, abyssLocation(location), now, {departedFrom})
            : trackPlanarAlignment(actor, effect, alignmentLocation(location, effectState(effect)), now, {departedFrom});
        if (!updates.length) continue;
        await commitPlanarUpdates(updates);
        count++;
    }
    ui.notifications.info(count ? format("outer.planarDepartures", {count}) : text("noTimedVisitors"));
}

function remainingTime(seconds) {
    const minutes = Math.max(0, Math.ceil(seconds / 60));
    return format("outer.planarTime", {days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60});
}

export function planarVisitTimers(plane) {
    const kind = travelKind[plane];
    if (!kind || !game.user.isGM) return [];
    const now = currentWorldTime();
    const visitors = game.user.isActiveGM ? [...timerActors.values()] : worldCreatures();
    return visitors.flatMap(actor => {
        const effect = planarEffect(actor, kind);
        if (!effect) return [];
        const state = effectState(effect);
        let progress = text("planarStayUntilDeparture");
        if (state.locked || state.alignmentLocked) progress = text("planarStayLocked");
        else if (state.outsideAt != null) progress = format("outer.planarStayReturn", {time: remainingTime(state.outsideAt + day - now)});
        else if (state.deadline != null) progress = format("outer.planarStayRemaining", {time: remainingTime(state.deadline - now)});
        else if (state.interrupted) progress = text("planarStayInterrupted");
        return [{id: actor.uuid, actor: actor.name, effect: effect.name, progress}];
    }).sort((a, b) => a.actor.localeCompare(b.actor, game.i18n.lang));
}

function hunterScene(actor, active, updatedScene) {
    if (worldScope()) return onScene(actor, active) ? active : undefined;
    if (actor.token?.parent) return actor.token.parent;
    if (onScene(actor, updatedScene) && hunterEnabled(updatedScene)) return updatedScene;
    if (onScene(actor, active) || partyActor(actor)) return active;
    return [...game.scenes.values()].find(scene => hunterEnabled(scene) && onScene(actor, scene));
}

async function syncGravity(actor, active) {
    // Linked actors share one sheet. Only the active map may set their carrying capacity.
    const scene = actor.token?.parent ?? active;
    const state = scene && onScene(actor, scene) ? activeSettings(scene) : {};
    const gravity = affected(state, actor) && state.outerPlane && gravityFor(state.outerPlane, state);
    const effect = planarEffect(actor, "gravity");
    if (!gravity || ["off", "normal", "variable", "present", "unspecified"].includes(gravity)) {
        if (effect) await commitPlanarUpdates([deleteEffect(effect)]);
        return;
    }
    const movement = actor.system.attributes?.movement;
    const astral = state.outerPlane === "astral" && state.modernRules !== false && gravity === "none";
    const speed = astral ? 3 * actor.system.abilities?.int?.value
        : state.outerPlane === "limbo" && state.modernRules !== false && gravity === "none" ? Number(movement?.walk) : 0;
    const prior = effectState(effect);
    if (effect && !effect.disabled && prior.gravity === gravity && prior.sceneId === scene.id
        && prior.plane === state.outerPlane && prior.speed === (speed || 0)) return;
    const factor = {heavy: "0.5", light: "2"}[gravity];
    const changes = factor ? [{key: "system.attributes.encumbrance.multipliers.overall", type: "multiply", value: factor}] : [];
    if (speed > 0) {
        const path = movement?.speeds ? "system.attributes.movement.speeds." : "system.attributes.movement.";
        changes.push({key: path + (astral ? "walk" : "fly"), type: astral ? "override" : "upgrade", value: String(speed)});
    }
    const data = {
        name: label("atlas.gravity") + " · " + label("atlas." + gravity),
        img: "icons/svg/falling.svg", disabled: false, system: {changes},
        flags: {[C.ID]: {[effectFlag]: {kind: "gravity", gravity, sceneId: scene.id, plane: state.outerPlane, speed: speed || 0}}}
    };
    await commitPlanarUpdates([effect ? updateEffect(effect, data) : createEffect(actor, data)]);
}

async function maintainActor(actor, active, now, timersOnly, updatedScene, limboChanged) {
    for (const kind of Object.keys(alignmentPlanes)) {
        const effect = planarEffect(actor, kind);
        if (!effect) continue;
        const state = effectState(effect);
        const scene = visitorScene(actor, state, active);
        if (scene && sceneEffects(scene).modernRules === false) continue;
        const inside = alignmentLocation(scene, state);
        const updates = trackPlanarAlignment(actor, effect, inside, now, {sceneId: scene?.id});
        if (updates.length) await commitPlanarUpdates(updates);
        else if (kind === "bytopia" && inside) await startExistingBytopiaTimer(effect, now);
    }
    const corruption = planarEffect(actor, "abyss");
    if (corruption) {
        const scene = visitorScene(actor, effectState(corruption), active);
        if (!scene || sceneEffects(scene).modernRules !== false) {
            await commitPlanarUpdates(trackAbyss(actor, corruption, abyssLocation(scene), now, {sceneId: scene?.id}));
        }
    }
    await commitPlanarUpdates(syncStabilizationLight(actor, now, limboChanged));
    if (timersOnly) return;
    await syncGravity(actor, active);
    await commitPlanarUpdates(migrateArboreaLonging(actor));
    const prison = planarEffect(actor, "carceri");
    const location = onScene(actor, updatedScene) && planeOf(updatedScene) === "carceri" ? updatedScene
        : trackLocation(actor, effectState(prison)?.sceneId, active);
    if (planeOf(location) === "carceri" && accepts(location, actor)) await applyPrisonPlane([actor], location.id);
    else if (effectState(prison)?.sceneId) await commitPlanarUpdates([deleteEffect(prison)]);
    const hunting = hunterScene(actor, active, updatedScene);
    const hunter = planarEffect(actor, "hunter");
    if (hunterEnabled(hunting) && accepts(hunting, actor)) await grantHunter(actor, hunting.id);
    else if (hunter) await commitPlanarUpdates([deleteEffect(hunter)]);
    const vitality = planarEffect(actor, "arcadiaVitality");
    const vitalityFallback = onScene(actor, updatedScene) ? updatedScene.id : effectState(vitality)?.sceneId;
    const vitalityScene = trackLocation(actor, vitalityFallback, active);
    if (vitality || (vitalityScene && sceneEffects(vitalityScene).arcadiaVitality)) await syncArcadiaVitality(actor, accepts(vitalityScene, actor) ? vitalityScene : undefined);
    const bless = planarEffect(actor, "celestia");
    const scene = trackLocation(actor, bless && effectState(bless).sceneId, active);
    const inside = planeOf(scene) === "mount-celestia" && accepts(scene, actor);
    const origin = bless && game.scenes.get(effectState(bless).sceneId);
    const off = (scene && sceneEffects(scene).celestiaOff) || (origin && effectState(bless)?.manual && sceneEffects(origin).celestiaOff);
    if (bless || (inside && !off)) await syncCelestiaBless(actor, scene?.id, {inside, off});
}

function worldCreatures() {
    return uniqueActors([
        ...game.actors.values(),
        ...[...game.scenes.values()].flatMap(scene => scene.tokens.filter(token => !token.actorLink).map(token => token.actor))
    ]);
}

export async function maintainCreatures(actors, visit) {
    const errors = [];
    for (const actor of actors) {
        try { await visit(actor); }
        catch (cause) { errors.push(new Error(actor.uuid, {cause})); }
    }
    if (errors.length) throw new AggregateError(errors, "Planar Effects: " + errors.length + " actor(s) failed");
}

// Rebuild on full maintenance (ready, GM handoff, scene/level changes). Keep
// effect hooks current so world-clock updates do not materialize every synthetic actor.
const timerActors = new Map();
const timerKinds = new Set([...Object.keys(alignmentPlanes), "abyss", "limboStability"]);
function indexTimers(actor) {
    if (game.users.activeGM !== game.user || !isCreature(actor)) return;
    if (actor.effects.some(effect => timerKinds.has(effectState(effect)?.kind))) timerActors.set(actor.uuid, actor);
    else timerActors.delete(actor.uuid);
}

let queuedTick;
function maintain({actor, scene: updateScene, timersOnly = false, now = currentWorldTime(), limboChanged = false} = {}) {
    if (game.users.activeGM !== game.user) return;
    // Coalesce consecutive clock ticks, but preserve scene changes and time reversals.
    if (timersOnly && queuedTick && queuedTick.now <= now) {
        queuedTick.now = now;
        return maintenance;
    }
    const tick = queuedTick = timersOnly ? {now} : undefined;
    const active = game.scenes.active;
    maintenance = maintenance.then(async () => {
        if (tick && queuedTick === tick) queuedTick = undefined;
        if (game.users.activeGM !== game.user) return;
        const actors = actor ? uniqueActors([actor]) : timersOnly ? [...timerActors.values()] : worldCreatures();
        if (!actor && !timersOnly) timerActors.clear();
        if (!timersOnly) actors.forEach(indexTimers);
        await maintainCreatures(actors, async target => {
            if (updateScene && updateScene !== active && planeOf(updateScene) === "mount-celestia"
                && accepts(updateScene, target) && !sceneEffects(updateScene).celestiaOff && !partyActor(target) && !onScene(target, active) && onScene(target, updateScene)) {
                await syncCelestiaBless(target, updateScene.id, {inside: true});
            }
            await maintainActor(target, active, tick?.now ?? now, timersOnly, updateScene, limboChanged);
        });
    }).catch(report);
    return maintenance;
}

async function breakPlanarEnchantment(activity, result) {
    const spell = activity.item?.system.identifier;
    const removeCurse = spell === "remove-curse";
    if (!removeCurse && (spell !== "dispel-evil-and-good" || !breakEnchantment.has(activity.id))) return;
    const targets = result.message?.system.targets ?? result.message?.data?.system?.targets ?? [];
    const actors = uniqueActors([...targets].map(({token, actor}) =>
        (token && fromUuidSync(token, {strict: false})?.actor) || (actor && fromUuidSync(actor, {strict: false}))));
    for (const actor of actors.filter(canUpdate)) {
        if (removeCurse) {
            await commitPlanarUpdates([...clearAbyss(actor), ...clearDespair(actor)]);
            if (game.user.isGM) await restoreBeastForm(actor);
        } else await commitPlanarUpdates(dispelPlanarEffects(actor));
    }
}

export function registerOuterPlanes() {
    Hooks.once("ready", () => registerSpellInterference(restLocation));
    if (!outerPlanesAvailable()) return;
    CONFIG.DND5E.requests[requestHandler] = resolveSave;
    registerBeastlands(postBeastDefeat);
    registerWindExhaustion();
    registerHades(actor => {
        const scene = restLocation(actor);
        return accepts(scene, actor) ? scene : undefined;
    });
    Hooks.on("preUpdateActiveEffect", trackExhaustionRecovery);
    registerCalmEmotions();
    registerAbyss((actor, scene, effect, possessionId) => postSaves(
        "abyssControl", [{actor, user: ownerRecipient(actor)}], scene, {dc: 15, effectId: effect.id, possessionId}
    ));
    for (const [type, event] of [["short", "preShortRest"], ["long", "preLongRest"]]) {
        Hooks.on(`dnd5e.${event}`, (actor, config) => {
            const state = sceneEffects(restLocation(actor) ?? null);
            if (!state.heroicRest || !affected(state, actor)) return;
            const duration = CONFIG.DND5E.restTypes?.[type]?.duration?.epic;
            if (Number.isFinite(duration)) config.duration = duration;
        });
    }
    Hooks.on("dnd5e.preRestCompleted", (actor, result, config) => {
        if (config.type !== "long" || !isCreature(actor)) return;
        const scene = restLocation(actor);
        if (!accepts(scene, actor)) return;
        protectWindExhaustion(result, config, scene);
        protectHadesRest(actor, result, scene);
    });
    Hooks.on("dnd5e.restCompleted", (actor, _result, config) => { longRest(actor, config).catch(report); });
    Hooks.on("dnd5e.postUseActivity", (activity, _config, result) => { breakPlanarEnchantment(activity, result).catch(report); });
    Hooks.on("createChatMessage", result => { processGMResult(result); });
    const resumeGMSaves = () => {
        if (game.users.activeGM === game.user) game.messages.forEach(result => { processGMResult(result); });
    };
    const resume = () => {
        if (game.users.activeGM !== game.user) return;
        maintain()?.then(removeOrphanedLimboLights).catch(report);
        resumeGMSaves();
    };
    Hooks.on("userConnected", resume);
    Hooks.once("ready", resume);
    Hooks.on("updateWorldTime", now => { maintain({timersOnly: true, now}); });
    Hooks.on(rulesChanged, key => { if (key !== rollsKey) maintain(); });
    Hooks.on("updateScene", (scene, changes) => {
        if (changes.flags?.[C.ID]?.[flag]?.resetId || changes[`flags.${C.ID}.${flag}.resetId`]) return;
        const plane = foundry.utils.getProperty(changes, `flags.${C.ID}.${flag}.outerPlane`);
        const rulesChanged = ["approval", "targetIds", "targetMode", "layerEffects", "layerId", "orbDistance", "classicRules", "physicalRules", "gravityOverride", "etherealRegion", "modernRules", "celestiaOff", "abyssCorruption", "arcadiaVitality", "hunter"].some(key =>
            foundry.utils.getProperty(changes, `flags.${C.ID}.${flag}.${key}`) !== undefined);
        if ("active" in changes || plane !== undefined || rulesChanged) maintain({scene});
    });
    Hooks.on("createToken", token => { if (isCreature(token.actor)) maintain({actor: token.actor, scene: token.parent}); });
    Hooks.on("updateToken", (token, changes) => {
        if ("actorId" in (changes ?? {}) || "actorLink" in (changes ?? {})) maintain({scene: token.parent});
    });
    Hooks.on("createActor", indexTimers);
    Hooks.on("deleteScene", () => { maintain(); });
    Hooks.on("deleteToken", token => {
        if (token.actorLink) {
            if (isCreature(token.actor)) maintain({actor: token.actor});
            return;
        }
        for (const [uuid, actor] of timerActors) {
            if (actor.token === token || uuid === token.actor?.uuid || uuid.startsWith(token.uuid + ".Actor.")) {
                timerActors.delete(uuid);
            }
        }
        if (game.users.activeGM === game.user) {
            maintenance = maintenance.then(removeOrphanedLimboLights).catch(report);
        }
    });
    Hooks.on("updateActor", (actor, changes, options) => {
        if (options?.masterModulePlanarReset) return;
        if (["system.details.alignment", "system.abilities.int.value", "system.attributes.movement"].some(path => foundry.utils.getProperty(changes, path) !== undefined)) maintain({actor});
    });
    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        Hooks.on(hook, (effect, changes, options) => {
            const actor = effect.target ?? effect.parent;
            indexTimers(actor);
            // Create/delete pass options second, update passes them third.
            if (changes?.masterModulePlanarReset || options?.masterModulePlanarReset) return;
            if (isCreature(actor) && effectState(effect)?.kind === "limboStability") {
                maintain({actor, limboChanged: true});
            }
            if (isCreature(actor) && (planarEffect(actor, "celestia") || planeOf(game.scenes.active) === "mount-celestia")) {
                maintain({actor});
            }
        });
    }
    Hooks.on("deleteActor", actor => {
        timerActors.delete(actor.uuid);
        if (game.users.activeGM === game.user && isCreature(actor)) {
            commitPlanarUpdates(limboLightRemovals([...game.scenes.values()], actor.uuid)).catch(report);
        }
    });
}
