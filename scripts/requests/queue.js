import {onComponentSetup} from "../module-selector.js";
import { Constants as C, ROOT, LEVELS, report, visualNovelIsActive } from "./constants.js";
import {migrateRequestSettings} from "./settings.js";

export function getQueue() {
    const queue = game.settings.get(C.ID, "queue");
    return Array.isArray(queue) ? queue.filter(validEntry).map(item => ({...item})) : [];
}

function operationReceipts(queue = game.settings.get(C.ID, "queue")) {
    return queue?.find?.(row => row?.operationReceipts)?.operationReceipts ?? {};
}

function validEntry(data) {
    return typeof data?.id === "string" && Number.isInteger(data.level)
        && data.level >= 0 && data.level < levels.length && typeof data.img === "string"
        && Boolean(data.img) && typeof data.name === "string";
}
const levels = LEVELS.map(level => `${level}Request`);
const operationFlag = "requestOperation";
let outgoing = Promise.resolve();
let pending = Promise.resolve();
let submission;

export function getRequestData(level = 0, source = game.settings.get(C.ID, "useForRequests")) {
    const actor = game.actors.get(game.settings.get(C.ID, "selectedActorId"));
    const token = globalThis.canvas?.tokens?.controlled?.[0]?.document;
    const character = game.user.character;
    const sources = {
        token: [actor?.prototypeToken?.texture?.src, actor?.prototypeToken?.name],
        actor: [actor?.img, actor?.name],
        playerToken: [character?.prototypeToken?.texture?.src, character?.prototypeToken?.name],
        playerActor: [character?.img, character?.name],
        user: [game.user.avatar, game.user.name],
        controlled: [token?.texture?.src, token?.name],
        custom: [game.settings.get(C.ID, "customImage"), game.settings.get(C.ID, "customName")]
    };
    const [img, name] = sources[source] ?? sources.user;
    return {id: game.user.id, level, img: img || "", name: name || ""};
}

export function isAllowedRequestImage(path) {
    if (typeof path !== "string" || !path.trim()) return false;
    try {
        const url = new URL(path, document.baseURI);
        return (url.protocol === "https:" || url.protocol === "http:")
            && url.origin === document.location.origin && !url.username && !url.password;
    } catch {
        return false;
    }
}

export async function hasRequestImage(data) {
    // Validate the selected file, not a made-up actor type's default artwork.
    if (!isAllowedRequestImage(data.img) || data.img === "icons/svg/mystery-man.svg") return false;
    try { return await foundry.utils.srcExists(data.img); }
    catch { return false; }
}

export function applyOperation(queue, operation) {
    if (!operation || !["add", "remove"].includes(operation.action)) return null;
    if (typeof operation.id !== "string" || !operation.id) return null;
    const index = queue.findIndex(item => item.id === operation.id);
    if (operation.action === "remove") {
        if (index < 0) return null;
        queue.splice(index, 1);
        return queue;
    }
    const data = operation.data;
    if (!validEntry(data) || data.id !== operation.id) return null;
    if (index >= 0) queue.splice(index, 1);
    // Higher priority first; append after other requests of the same priority.
    const next = queue.findIndex(item => item.level < data.level);
    queue.splice(next < 0 ? queue.length : next, 0, {
        id: data.id, level: data.level, img: data.img, name: data.name
    });
    return queue;
}

export function isAuthority() {
    return game.user.isGM && game.users.activeGM?.id === game.user.id;
}

/** Serialize operations on one GM. Players never submit stale whole queues. */
export function processOperation(operation, requesterId = game.user.id) {
    if (!isAuthority()) return Promise.resolve(false);
    // Validate the flag at receipt, before a slow write for another client can delay this operation.
    if (operation?.nonce && game.users.get(requesterId)?.getFlag(C.ID, operationFlag)?.nonce !== operation.nonce) {
        return Promise.resolve(false);
    }
    const result = pending.then(async () => {
        if (!isAuthority()) return false;
        const requester = game.users.get(requesterId);
        if (!operation || !requester || (!requester.isGM && operation.id !== requester.id)) return false;
        await migrateRequestSettings("world");
        if (!isAuthority()) return false;
        const {nonce} = operation;
        const receipts = operationReceipts();
        if (nonce && receipts[requesterId]?.nonce === nonce) return receipts[requesterId].applied;
        const current = getQueue();
        const queue = applyOperation(current.slice(), operation);
        const applied = Boolean(queue && (operation.action !== "add"
            || (isAllowedRequestImage(operation.data.img) && game.settings.get(C.ID, levels[operation.data.level]))));
        if (!applied && !nonce) return false;
        const activated = applied && operation.action === "remove" && requester.isGM && operation.activate === true;
        const options = {
            changes: applied ? [operation.action === "add" ? "addRequest" : "deleteRequest"] : [],
            reqId: operation.id,
            masterModuleFromVisualNovel: operation.fromVisualNovel === true
        };
        if (applied && operation.playSound !== false && (activated || operation.action === "add")) options.changes.push("playSound");
        const nextReceipts = nonce ? {...receipts, [requesterId]: {nonce, applied}} : receipts;
        const nextQueue = applied ? queue : current;
        // Keep the receipt and resulting queue in the same setting write.
        if (Object.keys(nextReceipts).length) nextQueue.push({operationReceipts: nextReceipts});
        await game.settings.set(C.ID, "queue", nextQueue, options);
        if (activated && operation.messageActivate) {
            const userName = game.users.get(operation.id)?.name ?? operation.id;
            const content = document.createElement("p");
            content.textContent = game.i18n.localize(`${C.ID}.chatMessage.activateRequest1`)
                + userName + game.i18n.localize(`${C.ID}.chatMessage.activateRequest2`);
            try {
                await CONFIG.ChatMessage.documentClass.create({
                    speaker: {alias: game.user.name}, content: content.outerHTML
                });
            } catch (error) {
                report(error);
                ui.notifications.warn(game.i18n.localize(`${C.ID}.errors.activationChatFailed`));
            }
        }
        return applied;
    });
    pending = result.catch(report);
    return result;
}

/** Keep the outbound flag occupied until the elected GM acknowledges this operation. */
export function submitOperation(operation) {
    return enqueueSubmission(() => sendOperation(operation));
}

async function sendOperation(operation) {
    if (!game.users.activeGM) {
        ui.notifications.warn(game.i18n.localize(`${C.ID}.errors.noActiveGM`));
        return Promise.resolve(false);
    }
    if (isAuthority()) return processOperation(operation);
    const nonce = foundry.utils.randomID();
    const receipt = new Promise(resolve => { submission = {nonce, resolve}; });
    let timer;
    try {
        await game.user.setFlag(C.ID, operationFlag, {...operation, nonce, recoverable: true});
        if (submission) {
            ui.notifications.info(game.i18n.localize(`${C.ID}.requestsSubmitted`));
            timer = setTimeout(() => {
                if (submission?.nonce !== nonce) return;
                ui.notifications.warn(game.i18n.localize(`${C.ID}.requestsTimeout`));
                submission.resolve(false);
                submission = undefined;
            }, 15000);
        }
        return await receipt;
    } finally {
        clearTimeout(timer);
        submission = undefined;
    }
}

function enqueueSubmission(submit) {
    const result = outgoing.then(submit);
    outgoing = result.catch(report);
    return result;
}

export function addRequest(level) {
    if (!Number.isInteger(level) || !levels[level] || !game.settings.get(C.ID, levels[level])) {
        return Promise.resolve(false);
    }
    const source = game.settings.get(C.ID, "useForRequests");
    const data = getRequestData(level, source);
    return enqueueSubmission(async () => {
        if (!await hasRequestImage(data)) {
            if (source === "controlled") ui.notifications.warn(game.i18n.localize(`${C.ID}.errors.noControlledTokens`));
            else Hooks.callAll("advancedRequestsImageRequired");
            return false;
        }
        return sendOperation({action: "add", id: data.id, data});
    });
}

export function deleteRequest(id, activate = false) {
    if (!game.user.isGM && id !== game.user.id) return Promise.resolve(false);
    return submitOperation({action: "remove", id, activate,
        messageActivate: game.settings.get(C.ID, "messageActivate")});
}

export async function playQueueSound(queue, options = {}) {
    const changes = options.changes ?? [];
    if (!changes.includes("playSound")) return;
    const create = changes.includes("addRequest");
    if (!game.settings.get(C.ID, create ? "soundCreate" : "soundActivate")) return;
    const percent = Number(game.settings.get(C.ID, create ? "soundCreateVolume" : "soundActivateVolume"));
    const volume = Number.isFinite(percent) ? Math.min(1, Math.max(0, percent / 100)) : 0.5;
    if (volume === 0) return;
    const item = queue.find(item => item.id === options.reqId);
    if (create && !item) return;
    const src = create ? `${ROOT}/assets/request${item.level}.wav` : game.settings.get(C.ID, "reqClickSound");
    if (!create && (!src || !await foundry.utils.srcExists(src))) {
        ui.notifications.warn(`${game.i18n.localize(`${C.ID}.errors.noReqClickSound`)} — ${src}`);
        return;
    }
    await foundry.audio.AudioHelper.play({src, volume, autoplay: true, channel: "interface"}, false);
}

onComponentSetup("requests", () => {
    function processFlag(user) {
        const operation = user.getFlag(C.ID, operationFlag);
        if (typeof operation?.nonce !== "string" || !operation.nonce) return;
        const {action, id, data, activate, messageActivate, nonce} = operation;
        return processOperation({action, id, data, activate, messageActivate, nonce}, user.id).catch(report);
    }

    function resume() {
        if (!isAuthority()) return;
        for (const user of game.users.values()) {
            if (user.getFlag(C.ID, operationFlag)?.recoverable === true) processFlag(user);
        }
    }
    Hooks.once("ready", resume);
    Hooks.on("userConnected", resume);
    Hooks.on("updateUser", (user, changed, options, userId) => {
        if (!isAuthority() || user.id !== userId || !changed.flags?.[C.ID]?.[operationFlag]?.nonce) return;
        return processFlag(user);
    });

    // Optional bridge for the original Visual Novel Dialogues setting contract.
    // Only the elected GM writes world settings, avoiding one write per client.
    function syncVisualNovel(setting, options = {}) {
        if (setting.key === `${C.ID}.queue` && submission) {
            const receipt = operationReceipts(setting.value)[game.user.id];
            if (receipt?.nonce === submission.nonce) {
                submission.resolve(receipt.applied);
                submission = undefined;
                const message = game.i18n.localize(`${C.ID}.${receipt.applied ? "requestsAccepted" : "requestsDeclined"}`);
                if (receipt.applied) ui.notifications.info(message);
                else ui.notifications.warn(message);
            }
        }
        if (!isAuthority() || !visualNovelIsActive() || options.masterModuleFromVisualNovel) return;
        if (setting.key === "visual-novel-dialogues.advancedRequestsSync") {
            return migrateRequestSettings("world").then(() => game.settings.set(C.ID, "visualNovelSync", setting.value));
        }
        if (setting.key !== "visual-novel-dialogues.vnData" || !game.settings.get(C.ID, "visualNovelSync")) return;
        const actions = options.change ?? [];
        const id = options.requestId;
        const data = setting.value?.requests?.find(item => item.id === id);
        const common = {id, fromVisualNovel: true, playSound: false};
        if (actions.includes("requestAdd") && data) {
            return processOperation({...common, action: "add", data: {...data, level: data.level - 1}});
        }
        if (actions.includes("requestsRemove")) return processOperation({...common, action: "remove"});
    }
    Hooks.on("createSetting", (setting, options) => syncVisualNovel(setting, options)?.catch(report));
    Hooks.on("updateSetting", (setting, changes, options) => syncVisualNovel(setting, options)?.catch(report));
});
