import {Constants as C, localize} from "../requests/constants.js";

export const label = key => localize(`dungeonMule.${key}`);
export const format = (key, data) => game.i18n.format(`${C.ID}.dungeonMule.${key}`, data);

export class MuleError extends Error {
    constructor(key) { super(label(key)); }
}

export function report(error) {
    if (error instanceof MuleError) {
        ui.notifications.warn(error.message);
        return;
    }
    console.error(`${C.ID} | Dungeon Mule`, error);
    ui.notifications.error(label("operationFailed"));
}

export function available() {
    return game.system.id === "dnd5e" && typeof foundry.documents.modifyBatch === "function";
}

export function resolveWorldDocument(uuid) {
    if (typeof uuid !== "string" || !/^(?:Actor|Scene)\./.test(uuid)) return null;
    try { return foundry.utils.fromUuidSync(uuid); }
    catch { return null; }
}

export function resolveActor(uuid) {
    const document = resolveWorldDocument(uuid);
    const actor = document?.documentName === "Token" ? document.actor : document;
    return actor?.documentName === "Actor" && !actor.pack ? actor : null;
}

export function ownsInventory(actor, user) {
    return actor && user && actor.testUserPermission(user, "OWNER");
}

export function canReceiveLoot(source, target) {
    if (!source || !target || source.uuid === target.uuid || !target.canUserModify(game.user, "update")) return false;
    // An unlinked token inherits inventory from its base actor until overridden.
    return !(!source.isToken && target.parent?.actorId === source.id)
        && !(!target.isToken && source.parent?.actorId === target.id);
}

export function selectInventoryItems(actor, roots, user) {
    if (!ownsInventory(actor, user)) throw new MuleError("noSourcePermission");
    const children = new Map();
    for (const item of actor.items.values()) {
        const container = item.system.container;
        if (!container) continue;
        if (!children.has(container)) children.set(container, []);
        children.get(container).push(item.id);
    }

    const selected = new Set();
    const pending = [...roots];
    while (pending.length) {
        const id = pending.pop();
        if (selected.has(id)) continue;
        const item = actor.items.get(id);
        const quantity = item?.system.quantity;
        if (!item?.system.isPhysical || !item.testUserPermission(user, "OWNER")
            || !Number.isSafeInteger(quantity) || quantity <= 0) throw new MuleError("itemUnavailable");
        selected.add(id);
        for (const child of children.get(id) ?? []) pending.push(child);
    }
    const rows = [...selected].sort().map(id => {
        const item = actor.items.get(id);
        const container = item.system.container;
        return {id, quantity: item.system.quantity, container: selected.has(container) ? container : null};
    });
    if (rows.length && !rows.some(row => row.container === null)) throw new MuleError("itemUnavailable");
    return rows;
}

function denomination(key) {
    const currencies = CONFIG.DND5E.currencies;
    if (typeof key !== "string" || !/^[a-z0-9_-]+$/i.test(key) || !Object.hasOwn(currencies, key)) {
        throw new MuleError("coinUnavailable");
    }
    return currencies[key];
}

function coinUnits(amount, scale) {
    const scaled = amount * scale;
    const units = Math.round(scaled);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(units) || Math.abs(scaled - units) > 1e-7) {
        throw new MuleError("coinUnavailable");
    }
    return units;
}

function coinScale(key) {
    const digits = denomination(key).fractionalDigits ?? 0;
    return 10 ** digits;
}

export function coinFields(actor) {
    return Object.entries(actor?.system.currency ?? {}).filter(([key, amount]) =>
        Object.hasOwn(CONFIG.DND5E.currencies, key) && Number.isFinite(amount) && amount >= 0
    ).map(([key, amount]) => ({
        key, amount, step: 1 / coinScale(key), name: coinName(key)
    }));
}

export function coinName(key) {
    const {abbreviation, label: name} = denomination(key);
    return game.i18n.localize(abbreviation ?? name ?? key);
}

export function checkCoins(source, coins, destination) {
    const debit = {};
    const credit = {};
    for (const {key, amount} of coins) {
        const scale = coinScale(key);
        const units = coinUnits(amount, scale);
        const balance = coinUnits(source.system.currency?.[key], scale);
        if (!units || balance < units) throw new MuleError("coinUnavailable");
        debit[`system.currency.${key}`] = (balance - units) / scale;
        if (!destination) continue;
        const total = coinUnits(destination.system.currency?.[key], scale) + units;
        if (!Number.isSafeInteger(total)) throw new MuleError("coinUnavailable");
        credit[`system.currency.${key}`] = total / scale;
    }
    return {debit, credit};
}

export function inventoryOperations(source, target, request, requester) {
    const roots = request.items.filter(row => row.container === null).map(row => row.id);
    const items = selectInventoryItems(source, roots, requester);
    if (!canReceiveLoot(source, target)) throw new MuleError("invalidDestination");
    const snapshot = new Map(request.items.map(row => [row.id, row]));
    if (items.length !== snapshot.size || items.some(row => {
        const old = snapshot.get(row.id);
        return !old || row.quantity !== old.quantity || row.container !== old.container;
    })) throw new MuleError("inventoryChanged");

    const {debit, credit} = checkCoins(source, request.coins, target);
    const operations = [];
    if (items.length) {
        const ids = new Map(items.map(row => [row.id, foundry.utils.randomID()]));
        const data = items.map(({id, container}) => {
            const copy = game.items.fromCompendium(source.items.get(id), {keepId: true, clearSort: false});
            copy._id = ids.get(id);
            copy.system.container = ids.get(container) ?? null;
            if (Object.hasOwn(copy.system, "equipped")) copy.system.equipped = false;
            if (Object.hasOwn(copy.system, "attuned")) copy.system.attuned = false;
            return copy;
        });
        operations.push({action: "create", documentName: "Item", parent: target, data, keepId: true});
        operations.push({action: "delete", documentName: "Item", parent: source, ids: items.map(row => row.id)});
    }
    if (request.coins.length) {
        operations.push({
            action: "update", documentName: "Actor", parent: source.parent,
            updates: [{_id: source.id, ...debit}]
        });
        operations.push({
            action: "update", documentName: "Actor", parent: target.parent,
            updates: [{_id: target.id, ...credit}]
        });
    }
    return operations;
}
