import {Constants as C, localize} from "../requests/constants.js";
import {bytopiaEligible, characterAlignment, hasDissonance, isGood, parseAlignment, planeGroups} from "./alignments.js";
import {grantHunter, isBeast, mayRepeatBeastSave, registerBeastlands, repeatBeastSave, restoreBeastForm, startBeastCurse} from "./beastlands.js";
import {
    arboreaOutcome, arboreaVisit, commitPlanarUpdates, dispelOuterEffects, effectState, elysiumOutcome, exhaustionIncrease, imposeBytopia,
    lesserRestoration, planarEffect, startExistingBytopiaTimer, syncCelestiaBless, trackBytopia
} from "./outer-effects.js";
import {flag, format, label, report, sceneEffects, setSceneEffect, viewedScene} from "./state.js";

const requestHandler = `${C.ID}.outerPlanes`;
const resultFlag = "outerPlanarResult";
const defaultDC = 10;
const saveDC = data => data.dc ?? defaultDC;
const tests = {
    dissonance: {ability: "con", eligible: hasDissonance},
    bytopia: {ability: "wis", eligible: bytopiaEligible},
    elysium: {ability: "wis", eligible: () => true},
    beastTransform: {ability: "cha"},
    beastRecovery: {ability: "cha"},
    arboreaLonging: {ability: "cha", eligible: () => true}
};
const beastSaves = new Set(["beastTransform", "beastRecovery"]);
const breakEnchantment = new Set(["eBbyE0du7mEJWDbZ", "5nYzFGATnggEH6oq"]);
const text = key => label(`outer.${key}`);
const planeOf = scene => scene && sceneEffects(scene).outerPlane;
const currentWorldTime = () => game.time.worldTime;
const pendingSaves = new Set();
const pendingDefeats = new Set();
let beastResults = Promise.resolve();
let maintenance = Promise.resolve();

export function outerPlanesAvailable() {
    return Boolean(CONFIG.DND5E?.requests && foundry.documents?.modifyBatch);
}

export function outerPlaneOptions(scene) {
    const translationKeys = {"mount-celestia": "celestia", "nine-hells": "nineHells"};
    return Object.entries(planeGroups).map(([group, ids]) => ({
        label: text(group),
        planes: ids.map(id => ({
            id, name: localize(`colorPresets.names.${translationKeys[id] ?? id}`),
            selected: planeOf(scene) === id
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
    return scene?.tokens.some(token => token.actor?.uuid === actor.uuid);
}

function partyActor(actor) {
    return game.users.some(user => !user.isGM && user.character?.uuid === actor.uuid);
}

function selectedActors() {
    return uniqueActors((globalThis.canvas?.tokens?.controlled ?? []).map(token => token.actor)).filter(canUpdate);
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
    if (!pairs.length) return;
    const {ability} = tests[kind];
    const description = format("outer.savePrompt", {ability: game.i18n.localize(CONFIG.DND5E.abilities[ability].label), dc: saveDC(details)});
    const gms = allUsers().filter(user => user.isGM).map(user => user.id);
    await CONFIG.ChatMessage.documentClass.createDocuments(pairs.map(({actor, user}) => ({
        ...(requestId ? {_id: requestId} : {}),
        type: "request",
        flavor: text(kind),
        content: `<p>${description}</p>`,
        whisper: [...new Set([user.id, ...gms])],
        system: {
            handler: requestHandler,
            button: {icon: "fa-solid fa-dice-d20", label: `${C.ID}.planarEffects.outer.rollSave`},
            data: {kind, sceneId: scene?.id, resultId: foundry.utils.randomID(), ...details},
            targets: [{actor: actor.uuid, user: user.id}]
        }
    })), requestId ? {keepId: true} : {});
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

export async function checkDissonance(scene = viewedScene()) {
    if (!game.user.isGM || !scene) return;
    if (!planeOf(scene)) return ui.notifications.warn(text("choosePlane"));
    const actors = selectCreatures();
    if (!actors.length) return;
    const matches = actors.filter(actor => eligible("dissonance", actor, scene));
    const unknown = actors.filter(actor => !parseAlignment(characterAlignment(actor))).length;
    await postSaves("dissonance", matches.map(actor => ({actor, user: ownerRecipient(actor)})), scene);
    ui.notifications.info(format("outer.dissonanceChecked", {checked: actors.length, count: matches.length, unknown}));
}

export async function requestPlayerSaves(kind, scene = viewedScene(), details) {
    if (!game.user.isGM || !scene || !["bytopia", "elysium", "arboreaLonging"].includes(kind)) return;
    const pairs = new Map();
    for (const user of activePlayers()) {
        const actor = user.character;
        if (eligible(kind, actor, scene) && actor.testUserPermission(user, "OWNER") && !pairs.has(actor.uuid)) {
            pairs.set(actor.uuid, {actor, user});
        }
    }
    if (!pairs.size) {
        ui.notifications.info(text("noRecipients"));
        return 0;
    }
    await postSaves(kind, [...pairs.values()], scene, details);
    ui.notifications.info(format("outer.savesRequested", {count: pairs.size}));
    return pairs.size;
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

async function recordRoll(actor, request, data, event) {
    const saved = game.messages.get(data.resultId);
    if (saved) {
        const flag = saved.getFlag(C.ID, resultFlag);
        if (flag?.requestId === request.id && flag.actorUuid === actor.uuid) return saved;
        throw new Error("Planar saving throw result does not match the request");
    }
    const {ability} = tests[data.kind];
    const speaker = CONFIG.ChatMessage.documentClass.getSpeaker({actor});
    const rollMode = "gmroll";
    const [roll] = await actor.rollSavingThrow({ability, target: saveDC(data), event}, {}, {create: false, rollMode}) ?? [];
    if (!Number.isFinite(roll?.total)) return;
    const message = await CONFIG.Dice.D20Roll.toMessage([roll], {
        speaker, flavor: request.flavor, type: "save", system: {ability},
        flags: {[C.ID]: {[resultFlag]: {requestId: request.id, actorUuid: actor.uuid}}}
    }, {create: false, rollMode});
    const recipient = request.system.targets.find(entry => entry.actor === actor.uuid).user;
    const whisper = [...new Set([...(message.whisper ?? []), recipient.id])];
    return CONFIG.ChatMessage.documentClass.create({...message, whisper, _id: data.resultId}, {keepId: true});
}

async function resolveSave(actor, request, data, {event} = {}) {
    if (!verifyRecipient(actor, request, data) || pendingSaves.has(actor.uuid)) return;
    pendingSaves.add(actor.uuid);
    try {
        const result = await recordRoll(actor, request, data, event);
        if (beastSaves.has(data.kind)) {
            if (result && !result.getFlag("dnd5e", "requestResult")) {
                if (game.users.activeGM === game.user) await processBeastResult(result);
                else if (!game.users.activeGM) ui.notifications.info(text("beastWaitingForGM"));
            }
            return;
        }
        if (!result || result.getFlag("dnd5e", "requestResult")) return result;
        // Only the author of the saved roll can finish it. This keeps simultaneous clicks
        // from both applying its outcome, while the result ID keeps them from saving two rolls.
        if (result.author?.id !== game.user.id) return;
        const failed = result.rolls[0].total < saveDC(data);
        let updates = [];
        if (data.kind === "arboreaLonging") updates = arboreaOutcome(actor, failed, {...data, dc: saveDC(data)});
        if (data.kind === "elysium") updates = elysiumOutcome(actor, failed);
        if (data.kind === "bytopia" && failed) updates = await imposeBytopia(actor, data.sceneId);
        if (data.kind === "dissonance" && failed) updates = await exhaustionIncrease(actor);
        if (!updates) return;
        await commitPlanarUpdates([...updates, {
            action: "update", documentName: "ChatMessage", updates: [{
                _id: result.id, "flags.dnd5e.requestResult": {actorUuid: actor.uuid, requestId: request.id}
            }]
        }]);
        return result;
    } catch (error) {
        report(error);
    } finally {
        pendingSaves.delete(actor.uuid);
    }
}

function processBeastResult(result) {
    if (game.users.activeGM !== game.user) return;
    const mark = result.getFlag(C.ID, resultFlag);
    const request = mark && game.messages.get(mark.requestId);
    const data = request?.type === "request" && request.system.handler === requestHandler && request.system.data;
    if (!data || !beastSaves.has(data.kind) || result.id !== data.resultId) return;
    const entry = request.system.targets.find(target => target.actor === mark.actorUuid);
    const owner = result.author;
    if (!allowedRoller(owner, request.author, entry, data.kind)) return;
    beastResults = beastResults.then(async () => {
        if (game.users.activeGM !== game.user || result.getFlag("dnd5e", "requestResult")) return;
        const total = result.rolls[0]?.total;
        if (!Number.isFinite(total)) return;
        const actor = fromUuidSync(mark.actorUuid, {strict: false});
        if (isCreature(actor) && actor.testUserPermission(owner, "OWNER")) {
            if (data.kind === "beastTransform" && total < defaultDC) await startBeastCurse(actor, request, data);
            if (data.kind === "beastRecovery") await repeatBeastSave(actor, request.id, total < defaultDC);
        }
        await result.setFlag("dnd5e", "requestResult", {actorUuid: mark.actorUuid, requestId: request.id});
    }).catch(report);
    return beastResults;
}

export async function applyHunter() {
    if (!game.user.isGM) return;
    for (const actor of selectCreatures()) await grantHunter(actor);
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
    const matches = actors.filter(actor => isGood(parseAlignment(characterAlignment(actor))));
    for (const actor of matches) await syncCelestiaBless(actor, scene.id, {inside: true, manual: planeOf(scene) !== "mount-celestia"});
    ui.notifications.info(format("outer.blessApplied", {count: matches.length}));
}

function bytopiaLocation(scene, state) {
    return planeOf(scene) === "bytopia" || (scene?.id === state.sceneId && planeOf(scene) === undefined);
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

export async function dispelSelected() {
    if (!game.user.isGM) return;
    const actors = selectCreatures();
    if (!actors.length) return;
    let count = 0;
    for (const actor of actors) {
        const updates = dispelOuterEffects(actor);
        if (!updates.length) continue;
        await commitPlanarUpdates(updates);
        count++;
    }
    ui.notifications.info(format("outer.dispelled", {count}));
}

function restLocation(actor) {
    if (actor.token?.parent) return actor.token.parent;
    const scene = viewedScene();
    if (onScene(actor, scene)) return scene;
    const active = game.scenes.active;
    if (partyActor(actor) || onScene(actor, active)) return active;
}

async function longRest(actor, config) {
    if (config.type !== "long" || !isCreature(actor) || !canUpdate(actor)) return;
    const scene = restLocation(actor);
    const recipient = game.user.isGM ? ownerRecipient(actor) : game.user;
    const pairs = [{actor, user: recipient}];
    if (mayRepeatBeastSave(actor)) await postSaves("beastRecovery", pairs, scene);
    const longing = planarEffect(actor, "arborea");
    if (longing) await postSaves("arboreaLonging", pairs, scene, {dc: effectState(longing).dc, effectId: longing.id});
    if (!scene) return;
    const plane = planeOf(scene);
    if (eligible("dissonance", actor, scene)) await postSaves("dissonance", pairs, scene);
    if (plane === "bytopia" && eligible("bytopia", actor, scene)) await postSaves("bytopia", pairs, scene);
    if (plane === "elysium") {
        await commitPlanarUpdates(elysiumOutcome(actor, false));
        await postSaves("elysium", pairs, scene);
    }
    if (plane === "mount-celestia" && isGood(parseAlignment(characterAlignment(actor)))) {
        await lesserRestoration(actor);
    }
}

function trackLocation(actor, fallback, active) {
    if (actor.token?.parent) return actor.token.parent;
    if (active && (partyActor(actor) || onScene(actor, active))) return active;
    return game.scenes.get(fallback);
}

async function maintainActor(actor, active, now, timersOnly) {
    const bytopia = planarEffect(actor, "bytopia");
    if (bytopia) {
        const scene = trackLocation(actor, effectState(bytopia).sceneId, active);
        const inside = bytopiaLocation(scene, effectState(bytopia));
        const updates = trackBytopia(actor, bytopia, inside, now);
        if (updates.length) await commitPlanarUpdates(updates);
        else if (inside) await startExistingBytopiaTimer(bytopia, now);
    }
    if (timersOnly) return;
    const bless = planarEffect(actor, "celestia");
    const scene = trackLocation(actor, bless && effectState(bless).sceneId, active);
    const inside = planeOf(scene) === "mount-celestia";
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

function maintain({actor, scene: updateScene, timersOnly = false} = {}) {
    if (game.users.activeGM !== game.user) return;
    const now = currentWorldTime();
    const active = game.scenes.active;
    maintenance = maintenance.then(async () => {
        if (game.users.activeGM !== game.user) return;
        const actors = actor ? uniqueActors([actor]) : worldCreatures();
        for (const target of actors) {
            if (updateScene && updateScene !== active && planeOf(updateScene) === "mount-celestia"
                && !sceneEffects(updateScene).celestiaOff && !partyActor(target) && !onScene(target, active) && onScene(target, updateScene)) {
                await syncCelestiaBless(target, updateScene.id, {inside: true});
            }
            await maintainActor(target, active, now, timersOnly);
        }
    }).catch(report);
    return maintenance;
}

async function breakPlanarEnchantment(activity, result) {
    const spell = activity.item?.system.identifier;
    const removeCurse = spell === "remove-curse" && game.user.isGM;
    if (!removeCurse && (spell !== "dispel-evil-and-good" || !breakEnchantment.has(activity.id))) return;
    const targets = result.message?.system.targets ?? result.message?.data?.system?.targets ?? [];
    const actors = uniqueActors([...targets].map(({token, actor}) =>
        (token && fromUuidSync(token, {strict: false})?.actor) || (actor && fromUuidSync(actor, {strict: false}))));
    for (const actor of actors.filter(canUpdate)) {
        if (removeCurse) await restoreBeastForm(actor);
        else await commitPlanarUpdates(dispelOuterEffects(actor));
    }
}

export function registerOuterPlanes() {
    if (!outerPlanesAvailable()) return;
    CONFIG.DND5E.requests[requestHandler] = resolveSave;
    registerBeastlands(postBeastDefeat);
    Hooks.on("dnd5e.restCompleted", (actor, _result, config) => { longRest(actor, config).catch(report); });
    Hooks.on("dnd5e.postUseActivity", (activity, _config, result) => { breakPlanarEnchantment(activity, result).catch(report); });
    Hooks.on("createChatMessage", result => { processBeastResult(result); });
    const resumeBeastSaves = () => {
        if (game.users.activeGM === game.user) game.messages.forEach(result => { processBeastResult(result); });
    };
    Hooks.on("userConnected", resumeBeastSaves);
    Hooks.once("ready", () => { maintain(); resumeBeastSaves(); });
    Hooks.on("updateWorldTime", () => { maintain({timersOnly: true}); });
    Hooks.on("updateScene", (scene, changes) => {
        const plane = foundry.utils.getProperty(changes, `flags.${C.ID}.${flag}.outerPlane`);
        if ("active" in changes || plane !== undefined
            || foundry.utils.getProperty(changes, `flags.${C.ID}.${flag}.celestiaOff`) !== undefined) maintain({scene});
    });
    for (const hook of ["createToken", "updateToken"]) {
        Hooks.on(hook, token => { if (isCreature(token.actor)) maintain({actor: token.actor, scene: token.parent}); });
    }
    Hooks.on("updateActor", (actor, changes) => {
        if (foundry.utils.getProperty(changes, "system.details.alignment") !== undefined) maintain({actor});
    });
    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        Hooks.on(hook, effect => {
            const actor = effect.target;
            if (isCreature(actor) && (planarEffect(actor, "celestia") || planeOf(game.scenes.active) === "mount-celestia")) {
                maintain({actor});
            }
        });
    }
}
