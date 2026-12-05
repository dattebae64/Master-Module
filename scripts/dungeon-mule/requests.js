import {Constants as C} from "../requests/constants.js";
import {
    available, checkCoins, format, inventoryOperations, label, MuleError, resolveActor, selectInventoryItems
} from "./inventory.js";

const requestFlag = "dungeonMuleRequest";
const outcomeFlag = "dungeonMuleOutcome";
const validId = id => typeof id === "string" && /^[a-z0-9]{16}$/i.test(id);
let decisions = Promise.resolve();

export function outcome(user) {
    return user.getFlag(C.ID, outcomeFlag);
}

export function pendingRequest(user) {
    const request = user.getFlag(C.ID, requestFlag)?.[0];
    if (!validId(request?.id) || outcome(user)?.id === request.id || typeof request.source !== "string"
        || !Array.isArray(request.items) || !Array.isArray(request.coins)
        || (!request.items.length && !request.coins.length)) return null;
    // User flags are editable by the submitting player. Accept only identifiers and quantities.
    const {id, source} = request;
    const items = [];
    const coins = [];
    const itemIds = new Set();
    const coinKeys = new Set();
    for (const row of request.items) {
        if (!validId(row?.id) || itemIds.has(row.id) || !Number.isSafeInteger(row.quantity) || row.quantity <= 0
            || (row.container !== null && !validId(row.container))) return null;
        itemIds.add(row.id);
        items.push({id: row.id, quantity: row.quantity, container: row.container});
    }
    for (const row of request.coins) {
        if (typeof row?.key !== "string" || !Object.hasOwn(CONFIG.DND5E.currencies, row.key)
            || coinKeys.has(row.key) || !Number.isFinite(row.amount) || row.amount <= 0) return null;
        coinKeys.add(row.key);
        coins.push({key: row.key, amount: row.amount});
    }
    return {id, source, items, coins};
}

export async function submitRequest(source, roots, coins) {
    if (!available()) throw new MuleError("unavailable");
    if (pendingRequest(game.user)) throw new MuleError("pendingExists");
    const items = selectInventoryItems(source, roots, game.user);
    checkCoins(source, coins);
    if (!items.length && !coins.length) return;
    const request = {id: foundry.utils.randomID(), source: source.uuid, items, coins};
    await game.user.setFlag(C.ID, requestFlag, [request]);
}

export async function withdrawRequest(id) {
    if (pendingRequest(game.user)?.id === id) await game.user.setFlag(C.ID, requestFlag, []);
}

function resolutionOperations(user, id, result, destination) {
    const content = document.createElement("p");
    content.textContent = destination ? format("approvedTo", {target: destination.name}) : label("rejected");
    // The request ID is also the message ID. A second approval cannot create a second receipt.
    return [
        {
            action: "create", documentName: "ChatMessage", keepId: true,
            data: [{
                _id: id, speaker: {alias: label("title")}, content: content.outerHTML, whisper: [user.id]
            }]
        },
        {
            action: "update", documentName: "User",
            updates: [{_id: user.id, [`flags.${C.ID}.${outcomeFlag}`]: {
                id, result, destination: destination?.name ?? ""
            }}]
        }
    ];
}

export function decideRequest(userId, id, {destinationUuid, reject = false}) {
    const decision = decisions.then(async () => {
        if (!available() || !game.user.isActiveGM) throw new MuleError("activeGMOnly");
        const requester = game.users.get(userId);
        const request = requester && pendingRequest(requester);
        if (!request || request.id !== id) throw new MuleError("requestUnavailable");

        const destination = reject ? null : resolveActor(destinationUuid);
        const operations = reject ? [] : inventoryOperations(resolveActor(request.source), destination, request, requester);
        const result = reject ? "rejected" : "approved";
        operations.unshift(...resolutionOperations(requester, id, result, destination));
        // Foundry v14 commits the receipt, inventory and currency changes together.
        const applied = await foundry.documents.modifyBatch(operations);
        if (applied?.length !== operations.length || applied.some((documents, index) => {
            const operation = operations[index];
            return documents.length !== (operation.data ?? operation.updates ?? operation.ids).length;
        })) throw new Error("Foundry did not return all documents from the transfer batch");
    });
    decisions = decision.catch(() => {});
    return decision;
}
