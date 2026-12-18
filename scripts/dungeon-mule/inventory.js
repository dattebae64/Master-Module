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

export function canSelectItem(item, user) {
    const quantity = item?.system?.quantity;
    return Boolean(item?.system?.isPhysical && item.testUserPermission(user, "OWNER")
        && Number.isSafeInteger(quantity) && quantity > 0);
}

export function canSelectRecipient(actor) {
    return Boolean(actor?.hasPlayerOwner && actor.canUserModify(game.user, "update"));
}

export function canReceiveLoot(source, target) {
    if (!source || !canSelectRecipient(target) || source.uuid === target.uuid) return false;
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
        if (!canSelectItem(item, user)) throw new MuleError("itemUnavailable");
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

// Keep legacy actor keys ("gp"). Embedded wallets use "itemId:gp" throughout the decision ledger.
export function coinSource(value) {
    const match = typeof value === "string" && /^(?:([a-z0-9]{16}):)?([a-z0-9_-]+)$/i.exec(value);
    if (!match || !Object.hasOwn(CONFIG.DND5E.currencies, match[2])) return null;
    return {bag: match[1], key: match[2]};
}

export function coinFields(actor, excluded = new Set()) {
    if (!actor) return [];
    const bags = [...actor.items.values()].filter(item => item.type === "container"
        && !excluded.has(item.id) && canSelectItem(item, game.user));
    return [actor, ...bags].flatMap(wallet => Object.entries(wallet.system.currency ?? {})
        .filter(([key, amount]) => Object.hasOwn(CONFIG.DND5E.currencies, key)
            && Number.isFinite(amount) && (wallet === actor ? amount >= 0 : amount > 0))
        .map(([key, amount]) => {
            const id = wallet === actor ? key : wallet.id + ":" + key;
            return {key: id, amount, step: 1 / coinScale(key), name: coinName(id, actor)};
        }));
}

export function coinName(value, actor) {
    const {bag, key} = coinSource(value);
    const {abbreviation, label: name} = denomination(key);
    const unit = game.i18n.localize(abbreviation ?? name ?? key);
    return bag && actor ? unit + " · " + (actor.items.get(bag)?.name ?? bag) : unit;
}

export function checkCoins(source, coins, destination, requester = game.user, items = []) {
    const debits = new Map();
    const credit = {};
    for (const row of coins) {
        const parsed = coinSource(row.key);
        if (!parsed) throw new MuleError("coinUnavailable");
        const {bag, key} = parsed;
        const wallet = bag ? source.items.get(bag) : source;
        if (bag && (wallet?.type !== "container" || !canSelectItem(wallet, requester)
            || items.some(item => item.id === bag))) throw new MuleError("coinUnavailable");
        const scale = coinScale(key);
        const units = coinUnits(row.amount, scale);
        const balance = coinUnits(wallet.system.currency?.[key], scale);
        const path = "system.currency." + key;
        const debit = debits.get(wallet) ?? {};
        if (!units || balance < units || Object.hasOwn(debit, path)) throw new MuleError("coinUnavailable");
        debit[path] = (balance - units) / scale;
        debits.set(wallet, debit);
        if (!destination) continue;
        const total = coinUnits(credit[path] ?? destination.system.currency?.[key], scale) + units;
        if (!Number.isSafeInteger(total)) throw new MuleError("coinUnavailable");
        credit[path] = total / scale;
    }
    return {debits, credit};
}

function remapItemActivities(copy, target, ids, uuids) {
    for (const activity of Object.values(copy.system.activities ?? {})) {
        const spellId = uuids.get(activity.spell?.uuid);
        if (spellId) activity.spell.uuid = `${target.uuid}.Item.${spellId}`;
        for (const consumption of activity.consumption?.targets ?? []) {
            if (!["itemUses", "material"].includes(consumption.type)) continue;
            const id = ids.get(consumption.target) ?? uuids.get(consumption.target);
            if (id) consumption.target = id;
        }
    }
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

    const {debits, credit} = checkCoins(source, request.coins, target, requester, items);
    const operations = [];
    if (items.length) {
        const ids = new Map(items.map(row => [row.id, foundry.utils.randomID()]));
        const uuids = new Map(items.map(({id}) => [source.items.get(id).uuid, ids.get(id)]).filter(([uuid]) => uuid));
        const data = items.map(({id, container}) => {
            const copy = game.items.fromCompendium(source.items.get(id), {keepId: true, clearSort: false});
            copy._id = ids.get(id);
            copy.system.container = ids.get(container) ?? null;
            remapItemActivities(copy, target, ids, uuids);
            if (Object.hasOwn(copy.system, "equipped")) copy.system.equipped = false;
            if (Object.hasOwn(copy.system, "attuned")) copy.system.attuned = false;
            return copy;
        });
        operations.push({action: "create", documentName: "Item", parent: target, data, keepId: true});
        operations.push({action: "delete", documentName: "Item", parent: source, ids: items.map(row => row.id)});
    }
    const wallets = [];
    const bagUpdates = [];
    const changes = [...debits];
    if (request.coins.length) changes.push([target, credit]);
    for (const [wallet, values] of changes) {
        const bag = wallet !== source && wallet !== target;
        const actor = bag ? source : wallet;
        const update = {_id: wallet.id, ...values};
        if (bag) bagUpdates.push(update);
        else operations.push({
            action: "update", documentName: "Actor", parent: actor.parent,
            updates: [update], masterModuleMuleTransfer: request.id
        });
        wallets.push({
            uuid: actor.uuid, baseId: actor.isToken ? actor.parent.actorId : actor.id,
            bag: bag ? wallet.id : null,
            coins: Object.entries(values).map(([path, after]) => {
                const key = path.split(".").at(-1);
                return {key, before: wallet.system.currency[key], after};
            })
        });
    }
    if (bagUpdates.length) operations.push({
        action: "update", documentName: "Item", parent: source,
        updates: bagUpdates, masterModuleMuleTransfer: request.id
    });
    return {operations, wallets};
}

export async function commitInventoryBatch(operations, wallets, transferId) {
    let conflict = false;
    const matchesBalances = stage => wallets.every(wallet => {
        const actor = resolveActor(wallet.uuid);
        const currency = (wallet.bag ? actor?.items.get(wallet.bag) : actor)?.system.currency;
        return wallet.coins.every(coin => currency?.[coin.key] === coin[stage]);
    });

    // Foundry's pre-update hooks run on the sending client before it dispatches the batch.
    // Compare both wallets again at that point and track overlapping broadcasts until the response.
    const beforeUpdate = (_document, _changes, options) => {
        if (options?.masterModuleMuleTransfer !== transferId) return;
        if (conflict || !matchesBalances("before")) {
            conflict = true;
            return false;
        }
    };
    const afterUpdate = (actor, changes, options, prefix = "", bag = null) => {
        if (options?.masterModuleMuleTransfer === transferId || !actor) return;
        const path = `${prefix}system.currency`;
        const nested = prefix ? changes.delta : changes;
        const amounts = changes[path] ?? nested?.system?.currency;
        if (wallets.some(wallet => wallet.bag === bag && (wallet.uuid === actor.uuid || (!actor.isToken && wallet.baseId === actor.id))
            && wallet.coins.some(({key}) => Object.hasOwn(changes, `${path}.${key}`)
                || Object.hasOwn(nested ?? {}, `system.currency.${key}`) || Object.hasOwn(amounts ?? {}, key)))) {
            conflict = true;
        }
    };
    const hooks = [
        ["preUpdateItem", beforeUpdate],
        ["updateItem", (item, changes, options) => afterUpdate(item.parent, changes, options, "", item.id)],
        ["preUpdateActor", beforeUpdate],
        ["preUpdateToken", beforeUpdate],
        ["updateActor", (actor, changes, options) => afterUpdate(actor, changes, options)],
        ["updateToken", (token, changes, options) => {
            if (!token.actorLink) afterUpdate(token.actor, changes, options, "delta.");
        }]
    ];
    const subscriptions = wallets.length ? hooks.map(([name, callback]) => [name, Hooks.on(name, callback)]) : [];
    try {
        if (!matchesBalances("before")) throw new MuleError("coinConflictBefore");
        const applied = await foundry.documents.modifyBatch(operations);
        const committed = applied?.length === operations.length && applied.every((documents, index) => {
            const operation = operations[index];
            return documents.length === (operation.data ?? operation.updates ?? operation.ids).length;
        });
        if (!committed) {
            if (conflict) throw new MuleError("coinConflictBefore");
            throw new Error("Foundry did not return all documents from the transfer batch");
        }
        if (conflict || !matchesBalances("after")) throw new MuleError("coinConflictAfter");
    } finally {
        for (const [name, subscription] of subscriptions) Hooks.off(name, subscription);
    }
}
