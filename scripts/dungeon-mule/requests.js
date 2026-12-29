import {Constants as C} from "../requests/constants.js";
import {settingOperation} from "../world-settings/setting-operation.js";
import {
    available, canSplit, checkCoins, coinName, coinSource, commitInventoryBatch, format, inventoryOperations, label, MuleError, resolveActor, selectInventoryItems
} from "./inventory.js";

const requestFlag = "dungeonMuleRequest";
const outcomeFlag = "dungeonMuleOutcome";
const progressFlag = "dungeonMuleDecisions";
export const decisionLedger = "dungeonMuleDecisions";
const validId = id => typeof id === "string" && /^[a-z0-9]{16}$/i.test(id);
let decisions = Promise.resolve();

export function outcome(user) {
    return user.getFlag(C.ID, outcomeFlag);
}

function parseRequest(request) {
    if (!validId(request?.id) || typeof request.source !== "string"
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
        const item = {id: row.id, quantity: row.quantity, container: row.container};
        if (row.stock !== undefined) {
            if (!Number.isSafeInteger(row.stock) || row.stock <= row.quantity || row.container !== null) return null;
            item.stock = row.stock;
        }
        if (row.balance !== undefined) {
            if (!Array.isArray(row.balance) || row.balance.some(coin => !coinSource(coin?.key)
                || coin.key.includes(":") || !Number.isFinite(coin.amount) || coin.amount <= 0)) return null;
            item.balance = row.balance.map(({key, amount}) => ({key, amount}));
        }
        items.push(item);
    }
    for (const row of request.coins) {
        const parsed = coinSource(row?.key);
        if (!parsed || itemIds.has(parsed.bag)
            || coinKeys.has(row.key) || !Number.isFinite(row.amount) || row.amount <= 0) return null;
        coinKeys.add(row.key);
        coins.push({key: row.key, amount: row.amount});
    }
    return {id, source, items, coins};
}

function progressFor(user, id) {
    return game.settings.get(C.ID, decisionLedger)?.[user.id]?.[id]
        ?? user.getFlag(C.ID, progressFlag)?.[id];
}

function positions(request, keys) {
    const parents = new Map(request.items.map(row => [row.id, row.container]));
    const matches = row => {
        let id = row.id;
        const seen = new Set();
        while (parents.get(id) && !seen.has(id)) {
            seen.add(id);
            id = parents.get(id);
        }
        return keys.has(`item:${id}`);
    };
    const selected = {...request, items: request.items.filter(matches),
        coins: request.coins.filter(row => keys.has(`coin:${row.key}`))};
    const remaining = {...request, items: request.items.filter(row => !matches(row)),
        coins: request.coins.filter(row => !keys.has(`coin:${row.key}`))};
    return {selected, remaining};
}

function isNonempty(request) { return request.items.length > 0 || request.coins.length > 0; }

export function pendingRequests(user) {
    const requests = user.getFlag(C.ID, requestFlag);
    if (!Array.isArray(requests)) return [];
    return requests.flatMap(raw => {
        const request = parseRequest(raw);
        if (!request) return [];
        const progress = progressFor(user, request.id);
        if (!progress && outcome(user)?.id === request.id) return [];
        const keys = new Set(Array.isArray(progress?.keys) ? progress.keys : []);
        const {remaining} = positions(request, keys);
        return isNonempty(remaining) ? [remaining] : [];
    });
}

export async function submitRequest(source, roots, coins, amounts = new Map()) {
    if (!available()) throw new MuleError("unavailable");
    const items = selectInventoryItems(source, roots, game.user);
    for (const row of items) {
        const amount = amounts.get(row.id);
        if (amount === undefined || amount === row.quantity) continue;
        if (!canSplit(source.items.get(row.id)) || row.container !== null || !Number.isSafeInteger(amount)
            || amount < 1 || amount > row.quantity) throw new MuleError("inventoryChanged");
        row.stock = row.quantity;
        row.quantity = amount;
    }
    checkCoins(source, coins, null, game.user, items);
    if (!items.length && !coins.length) return;
    const pending = pendingRequests(game.user);
    if (pending.some(request => request.source === source.uuid)) throw new MuleError("pendingExists");
    const request = {id: foundry.utils.randomID(), source: source.uuid, items, coins};
    await game.user.setFlag(C.ID, requestFlag, [...pending, request]);
}

export async function withdrawRequest(id, key) {
    const requests = pendingRequests(game.user);
    const request = requests.find(entry => entry.id === id);
    if (!request) throw new MuleError("requestUnavailable");
    const remaining = key ? positions(request, new Set([key])).remaining : null;
    await game.user.setFlag(C.ID, requestFlag, requests.flatMap(entry => entry !== request ? [entry]
        : remaining && isNonempty(remaining) ? [remaining] : []));
}

// Keep every receipt referenced by a user flag, including partially approved containers.
export function compactDecisions(ledger, users) {
    const next = {};
    for (const [userId, records] of Object.entries(ledger ?? {})) {
        const user = users.get(userId);
        if (!user) continue;
        const requests = user.getFlag(C.ID, requestFlag);
        const live = new Set(Array.isArray(requests) ? requests.map(row => row?.id) : []);
        const entries = Object.entries(records);
        const keep = entries.filter(([id], index) => live.has(id) || index >= entries.length - 64);
        if (keep.length) next[userId] = Object.fromEntries(keep);
    }
    return next;
}

function resolutionOperations(user, id, result, destination, progress, partial, coins) {
    const content = document.createElement("p");
    content.textContent = destination ? format(partial ? "approvedPositionTo" : "approvedTo", {target: destination.name})
        : label(partial ? "rejectedPosition" : "rejected");
    if (destination && coins.length) {
        const amounts = coins.map(({key, amount}) => `${amount.toLocaleString(game.i18n.lang)} ${coinName(key)}`);
        content.textContent += ` (${amounts.join(", ")})`;
    }
    // Competing decisions for the same revision cannot create the same receipt twice.
    const receiptId = progress.revision === 1 ? id : id.slice(0, 10) + progress.revision.toString(36).padStart(6, "0");
    const ledger = compactDecisions(game.settings.get(C.ID, decisionLedger), game.users);
    const decisions = {...ledger?.[user.id], [id]: progress};
    return [
        {
            action: "create", documentName: "ChatMessage", keepId: true,
            data: [{
                _id: receiptId, speaker: {alias: label("title")}, content: content.outerHTML, whisper: [user.id]
            }]
        },
        {
            action: "update", documentName: "User",
            updates: [{
                _id: user.id,
                [`flags.${C.ID}.${outcomeFlag}`]: {id, result, partial, destination: destination?.name ?? ""}
            }]
        },
        settingOperation(`${C.ID}.${decisionLedger}`, {...ledger, [user.id]: decisions})
    ];
}

export function decideRequest(userId, id, {destinationUuid, reject = false, key}) {
    const decision = decisions.then(async () => {
        if (!available() || !game.user.isActiveGM) throw new MuleError("activeGMOnly");
        const requester = game.users.get(userId);
        const request = requester && pendingRequests(requester).find(entry => entry.id === id);
        if (!request) throw new MuleError("requestUnavailable");
        const keys = new Set(key ? [key] : [
            ...request.items.filter(row => row.container === null).map(row => `item:${row.id}`),
            ...request.coins.map(row => `coin:${row.key}`)
        ]);
        const {selected} = positions(request, keys);
        if (!isNonempty(selected)) throw new MuleError("requestUnavailable");
        const previous = progressFor(requester, id);
        const revision = Number.isSafeInteger(previous?.revision) && previous.revision > 0 ? previous.revision : 0;
        const priorKeys = Array.isArray(previous?.keys) ? previous.keys : [];
        const progress = {revision: revision + 1, keys: [...priorKeys, ...keys]};

        const destination = reject ? null : resolveActor(destinationUuid);
        const {operations, wallets} = reject ? {operations: [], wallets: []}
            : inventoryOperations(resolveActor(request.source), destination, selected, requester);
        const result = reject ? "rejected" : "approved";
        operations.unshift(...resolutionOperations(requester, id, result, destination, progress, Boolean(key), selected.coins));
        // Foundry v14 commits the receipt, inventory and currency changes together.
        await commitInventoryBatch(operations, wallets, id);
    });
    decisions = decision.catch(() => {});
    return decision;
}
