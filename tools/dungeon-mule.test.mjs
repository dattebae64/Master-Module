import test from "node:test";
import assert from "node:assert/strict";
import {decideRequest} from "../scripts/dungeon-mule/requests.js";

const requestId = "request000000001";
const moduleId = "master-module";

function setup({interleave, afterDispatch} = {}) {
    const source = actor("a", 12);
    const destination = actor("b", 20, true);
    const documents = new Map([source, destination].map(entry => [entry.uuid, entry]));
    const user = {
        id: "player",
        getFlag: (_id, name) => name === "dungeonMuleRequest" ? [{
            id: requestId, source: source.uuid, items: [], coins: [{key: "gp", amount: 5}]
        }] : undefined
    };
    const hooks = new Map();
    const committed = [];
    let receiptLedger = {};
    globalThis.Hooks = {
        on(name, callback) { hooks.set(name, callback); return callback; },
        off(name, callback) {
            assert.equal(hooks.get(name), callback);
            hooks.delete(name);
        }
    };
    globalThis.CONFIG = {DND5E: {currencies: {gp: {}}}};
    globalThis.document = {createElement: () => ({outerHTML: "<p>Transferred</p>"})};
    globalThis.game = {
        system: {id: "dnd5e"}, user: {isActiveGM: true},
        users: new Map([[user.id, user]]),
        settings: {get: () => receiptLedger, storage: new Map([["world", {getSetting: () => undefined}]])},
        i18n: {localize: key => key, format: key => key}
    };
    globalThis.foundry = {
        utils: {fromUuidSync: uuid => documents.get(uuid)},
        documents: {
            async modifyBatch(operations) {
                const writes = operations.filter(operation => operation.documentName === "Actor");
                const notify = (entry, type, changes, options) => entry.isToken
                    ? hooks.get(type + "Token")(entry.parent, {delta: changes}, options)
                    : hooks.get(type + "Actor")(entry, changes, options);
                if (interleave) {
                    source.system.currency.gp += 2;
                    notify(source, "update", {"system.currency.gp": 14}, {});
                }
                for (const [index, entry] of [source, destination].entries()) {
                    if (notify(entry, "preUpdate", writes[index].updates[0], writes[index]) === false) return [];
                }
                if (afterDispatch) {
                    destination.system.currency.gp += 4;
                    notify(destination, "update", {"system.currency.gp": 24}, {});
                }
                for (const [index, entry] of [source, destination].entries()) {
                    const op = writes[index];
                    const data = op.updates[0];
                    entry.system.currency.gp = data["system.currency.gp"];
                    notify(entry, "update", data, op);
                }
                const setting = operations.find(operation => operation.documentName === "Setting");
                if (setting) receiptLedger = JSON.parse(setting.data[0].value);
                committed.push(...operations);
                return operations.map(() => [{}]);
            }
        }
    };
    return {source, destination, hooks, committed, user, approve: () => decideRequest(user.id, requestId, {destinationUuid: destination.uuid})};
}

function actor(id, gp, isToken = false) {
    const entry = {
        id, uuid: isToken ? "Scene.test.Token.destination.Actor.b" : `Actor.${id}`, isToken,
        documentName: "Actor", hasPlayerOwner: true, system: {currency: {gp}}, items: new Map(),
        testUserPermission: () => true, canUserModify: () => true
    };
    if (isToken) entry.parent = {actor: entry, actorId: id};
    return entry;
}

test("Dungeon Mule moves coins to a synthetic actor and commits the receipt", async () => {
    const {source, destination, hooks, committed, approve} = setup();
    await approve();
    assert.equal(source.system.currency.gp, 7);
    assert.equal(destination.system.currency.gp, 25);
    assert.equal(committed[0].documentName, "ChatMessage");
    assert.equal(committed[1].updates[0][`flags.${moduleId}.dungeonMuleOutcome`].result, "approved");
    assert.deepEqual(game.settings.get()["player"][requestId], {revision: 1, keys: ["coin:gp"]});
    await assert.rejects(approve(), /requestUnavailable/);
    assert.equal(hooks.size, 0);
});

test("Dungeon Mule rechecks player ownership of the recipient before committing", async () => {
    const {source, destination, committed, approve} = setup();
    destination.hasPlayerOwner = false;
    await assert.rejects(approve(), /invalidDestination/);
    assert.deepEqual([source.system.currency.gp, destination.system.currency.gp, committed.length], [12, 20, 0]);
    destination.hasPlayerOwner = true;
    destination.type = "vehicle";
    await approve();
    assert.deepEqual([source.system.currency.gp, destination.system.currency.gp], [7, 25]);
});

test("Dungeon Mule cancels approval if the wallet changes before batch dispatch", async () => {
    const {source, destination, hooks, committed, approve} = setup({interleave: true});
    await assert.rejects(approve(), /coinConflictBefore/);
    assert.equal(source.system.currency.gp, 14);
    assert.equal(destination.system.currency.gp, 20);
    assert.deepEqual(committed, []);
    assert.equal(hooks.size, 0);
});

test("Dungeon Mule warns about an overlapping token wallet update after batch dispatch", async () => {
    const {hooks, committed, approve} = setup({afterDispatch: true});
    await assert.rejects(approve(), /coinConflictAfter/);
    assert.equal(committed[0].documentName, "ChatMessage");
    assert.equal(hooks.size, 0);
});

test("Dungeon Mule remaps charges when two linked physical items move together", async () => {
    const {source, destination} = setup();
    const {inventoryOperations} = await import("../scripts/dungeon-mule/inventory.js");
    const cells = "aaaaaaaaaaaaaaaa";
    const lamp = "bbbbbbbbbbbbbbbb";
    for (const [id, activities] of [[cells, {}], [lamp, {
        consume: {consumption: {targets: [{type: "itemUses", target: cells}, {type: "attribute", target: "resources.primary"}]}}
    }]]) {
        source.items.set(id, {id, uuid: `Actor.a.Item.${id}`, system: {activities, quantity: 1, isPhysical: true},
            testUserPermission: () => true});
    }
    game.items = {fromCompendium: doc => ({system: structuredClone(doc.system)})};
    let next = 0;
    foundry.utils.randomID = () => String(++next).padStart(16, "0");
    const items = [cells, lamp].map(id => ({id, quantity: 1, container: null}));
    const {operations} = inventoryOperations(source, destination, {items, coins: []}, {});
    const [newCells, newLamp] = operations[0].data;
    assert.deepEqual(newLamp.system.activities.consume.consumption.targets, [
        {type: "itemUses", target: newCells._id}, {type: "attribute", target: "resources.primary"}
    ]);
});

test("Dungeon Mule debits nested bags and actor once and combines the credit", async () => {
    const {source, destination, user} = setup();
    const {coinFields, inventoryOperations, commitInventoryBatch} = await import("../scripts/dungeon-mule/inventory.js");
    const {pendingRequests} = await import("../scripts/dungeon-mule/requests.js");
    const bag = (id, gp, container = null) => ({
        id, type:"container", name:"Bag of Holding", testUserPermission: () => true,
        system:{isPhysical:true, quantity:1, container, currency:{gp}}
    });
    const outer = bag("aaaaaaaaaaaaaaaa", 20);
    const inner = bag("bbbbbbbbbbbbbbbb", 3, outer.id);
    for (const item of [outer,inner]) source.items.set(item.id,item);
    const fields = coinFields(source);
    assert.deepEqual(fields.map(c => c.amount), [12,20,3]);
    const coins = fields.map(({key},i) => ({key,amount:[2,5,3][i]}));
    user.getFlag = (_,key) => key === "dungeonMuleRequest"
        ? [{id:requestId,source:source.uuid,items:[],coins}] : undefined;
    const [request] = pendingRequests(user);
    const plan = () => inventoryOperations(source,destination,request,user);
    const {operations,wallets} = plan();
    assert.deepEqual(operations.flatMap(op => op.updates.map(u => u["system.currency.gp"])),[10,30,15,0]);
    inner.system.currency.gp = 1;
    assert.throws(plan, /coinUnavailable/);
    await assert.rejects(commitInventoryBatch(operations,wallets,requestId), /coinConflictBefore/);
    inner.system.currency.gp = 3;
    inner.testUserPermission = () => false;
    assert.throws(plan, /coinUnavailable/);
    inner.testUserPermission = () => true;
    request.items = [{id:inner.id,quantity:1,container:null}];
    assert.throws(plan, /coinUnavailable/);
    request.items = [];
    foundry.documents.modifyBatch = ops => ops.map(op => op.updates.map(update => {
        const owner = op.parent === source ? source.items.get(update._id) : update._id === source.id ? source : destination;
        owner.system.currency.gp = update["system.currency.gp"];
        return owner;
    }));
    await commitInventoryBatch(operations,wallets,requestId);
    assert.equal(destination.system.currency.gp,30);
    assert.equal(inner.system.currency.gp,0);
    assert.equal(outer.system.currency.gp,15);
});

test("moving a closed nested bag protects contents and checks every wallet again before dispatch", async () => {
    const {source, destination, user} = setup();
    const {selectInventoryItems, visibleInventory, coinFields, checkCoins, inventoryOperations, commitInventoryBatch} =
        await import("../scripts/dungeon-mule/inventory.js");
    const bag = (id, gp, container = null) => ({
        id, type: "container", testUserPermission: () => true,
        system: {isPhysical: true, quantity: 1, container, currency: {gp}}
    });
    const outer = bag("aaaaaaaaaaaaaaaa", 0);
    const inner = bag("bbbbbbbbbbbbbbbb", 12, outer.id);
    const child = bag("cccccccccccccccc", 1, inner.id);
    for (const item of [outer, inner, child]) source.items.set(item.id, item);
    Object.assign(outer.system, {identified: false, properties: new Set(["unidentifiedContents"]), canViewContents: false});
    assert.equal(visibleInventory(source, outer.id, user), true);
    assert.equal(visibleInventory(source, child.id, user), false);
    assert.equal(visibleInventory(source, child.id, {isGM: true}), true);
    assert.deepEqual(coinFields(source).map(row => row.key), ["gp"]);
    assert.throws(() => selectInventoryItems(source, [child.id], user), /itemUnavailable/);
    outer.system.canViewContents = true; // GM evaluating the player's request
    assert.throws(() => checkCoins(source, [{key: inner.id + ":gp", amount: 1}], null, user), /coinUnavailable/);
    const items = selectInventoryItems(source, [outer.id], user);
    assert.deepEqual(items.map(row => row.balance.map(coin => coin.amount)), [[], [12], [1]]);
    game.items = {fromCompendium: item => ({system: structuredClone(item.system)})};
    foundry.utils.randomID = () => "new";
    const plan = () => inventoryOperations(source, destination, {items, coins: [], id: requestId}, user);
    const {operations, wallets} = plan();
    assert.deepEqual(operations.map(row => row.action), ["create", "delete"]);
    assert.equal(operations[0].data.reduce((sum, item) => sum + item.system.currency.gp, 0), 13);
    outer.system.currency.gp = 50;
    assert.throws(plan, /inventoryChanged/);
    outer.system.currency.gp = 0;
    inner.system.currency.gp = 0;
    assert.throws(plan, /inventoryChanged/);
    await assert.rejects(commitInventoryBatch(operations, wallets, requestId), /coinConflictBefore/);
    outer.system.identified = true;
    assert.equal(visibleInventory(source, child.id, user), true);
});

test("Dungeon Mule transfers a partial stack and rejects stale stock, invalid counts and split containers", async () => {
    const {source,destination,user} = setup();
    const {inventoryOperations} = await import("../scripts/dungeon-mule/inventory.js");
    const id = "aaaaaaaaaaaaaaaa";
    const item = {id, type:"loot", system:{isPhysical:true, quantity:12}, testUserPermission:()=>true};
    source.items.set(id,item);
    game.items = {fromCompendium: doc=>({system:structuredClone(doc.system)})};
    foundry.utils.randomID = ()=>"bbbbbbbbbbbbbbbb";
    const plan = quantity=>inventoryOperations(source,destination,
        {items:[{id,quantity,stock:12,container:null}],coins:[],id:requestId},user);
    const {operations,wallets} = plan(5);
    assert.deepEqual(operations.map(op=>op.action),["create","update"]);
    assert.equal(operations[0].data[0].system.quantity,5);
    assert.equal(operations[1].updates[0]["system.quantity"],7);
    assert.equal(wallets[0].after,7);
    assert.equal(item.system.quantity,12);
    for (const n of [-1,0,1.5,13]) assert.throws(()=>plan(n),/inventoryChanged/);
    item.system.quantity=10;
    assert.throws(()=>plan(5),/inventoryChanged/);
    item.system.quantity=12;
    item.type="container";
    assert.throws(()=>plan(5),/inventoryChanged/);
});
