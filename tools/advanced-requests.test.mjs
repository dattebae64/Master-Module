import test from "node:test";
import assert from "node:assert/strict";

const flag = "requestOperation";
const settings = new Map();
const hooks = new Map();
const writes = [];
const remember = (name, fn) => hooks.set(name, [...(hooks.get(name) ?? []), fn]);
const fire = (name, ...args) => hooks.get(name)?.forEach(fn => fn(...args));
const gm = {id: "gm", isGM: true, getFlag: () => undefined};
const player = {id: "player", isGM: false, getFlag: (_id, key) => key === flag ? player.operation : undefined};
const users = Object.assign(new Map([[gm.id, gm], [player.id, player]]), {activeGM: gm});
globalThis.Hooks = {once: remember, on: remember};
globalThis.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
globalThis.document = {baseURI: "https://world.test/game", location: {origin: "https://world.test"}};
globalThis.game = {
    user: gm, users, modules: new Map(), i18n: {localize: key => key},
    settings: {
        storage: new Map(), get: (_id, key) => settings.get(key),
        async set(_id, key, value) { writes.push([key, value]); settings.set(key, value); }
    }
};
const {getQueue, processOperation} = await import("../scripts/requests/queue.js");
const {ImageHelper} = await import("../scripts/requests/imageHelper.js");
fire("setup");

test("a replacement GM resumes the request exactly once and keeps its receipt out of the visible queue", async () => {
    settings.set("requestMigrationworld", true);
    settings.set("firstRequest", true);
    const operation = {action: "add", id: player.id, data: {id: player.id, name: "Player", img: "portrait.webp", level: 0},
        recoverable: true, nonce: "a-request"};
    player.operation = operation;
    users.activeGM = undefined;
    fire("updateUser", player, {flags: {"master-module": {[flag]: operation}}}, {}, player.id);
    assert.deepEqual(getQueue(), []);
    users.activeGM = gm;
    fire("userConnected", gm, true);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(getQueue(), [operation.data]);
    assert.deepEqual(settings.get("queue").at(-1).operationReceipts[player.id], {nonce: "a-request", applied: true});
    assert.equal(await processOperation(operation, player.id), true);
    assert.equal(writes.length, 1);
});

test("dropping a portrait selects its actor for requests without changing the user character", async () => {
    const actor = {id: "portrait", documentName: "Actor", testUserPermission: () => true};
    game.actors = new Map([[actor.id, actor]]);
    const character = {id: "player-character"};
    game.user = {character, update: () => assert.fail("request appearance must not assign a character")};
    foundry.utils = {fromUuid: async () => actor};
    settings.set("useForRequests", "playerToken");
    const app = new ImageHelper();
    app.render = async () => {};
    await app._onDrop({preventDefault() {}, dataTransfer: {
        getData: () => JSON.stringify({type: "Actor", uuid: "Actor.portrait"})
    }});
    assert.equal(game.user.character, character);
    assert.equal(settings.get("selectedActorId"), actor.id);
    assert.equal(settings.get("useForRequests"), "token");
});

test("two rapid operations from the second GM survive a busy authority and each get a receipt", async t => {
    game.user = gm;
    const second = {id: "second", isGM: true, getFlag: () => second.operation};
    users.set(second.id, second);
    settings.set("requestMigrationworld", true);
    settings.set("queue", ["first", "a", "b"].map(id => ({id, name: id, level: 0, img: "test.webp"})));
    const block = Promise.withResolvers(), entered = Promise.withResolvers();
    const set = game.settings.set;
    t.mock.method(game.settings, "set", async (...args) => {
        entered.resolve();
        await block.promise;
        return set(...args);
    });
    const first = processOperation({action: "remove", id: "first"});
    await entered.promise;
    function send(id) {
        second.operation = {action: "remove", id, nonce: "nonce" + id};
        return processOperation(second.operation, second.id);
    }
    const a = send("a"), b = send("b");
    block.resolve();
    assert.deepEqual(await Promise.all([first, a, b]), [true, true, true]);
    assert.deepEqual(getQueue(), []);
    assert.equal(await send("b"), true);
});

test("sender waits for the matching receipt, including a refusal, before reusing its flag", async () => {
    const {deleteRequest} = await import("../scripts/requests/queue.js");
    const second = game.user = {id: "sender", isGM: true};
    const flags = [], notices = [];
    globalThis.ui = {notifications: {info() {}, warn: key => notices.push(key)}};
    foundry.utils = {randomID: () => "nonce" + flags.length};
    second.setFlag = async (_, key, op) => flags.push(op);
    const receipt = (nonce, applied) => fire("updateSetting", {
        key: "master-module.queue", value: [{operationReceipts: {sender: {nonce, applied}}}]
    }, {}, {});
    const a = deleteRequest("a"), b = deleteRequest("b");
    await new Promise(resolve => setImmediate(resolve));
    receipt("stale", true);
    assert.deepEqual(flags.map(row => row.id), ["a"]);
    receipt(flags[0].nonce, false);
    assert.equal(await a, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(flags.map(row => row.id), ["a", "b"]);
    receipt(flags[1].nonce, true);
    assert.equal(await b, true);
    assert.deepEqual(notices, ["master-module.requestsDeclined"]);
    game.user = gm;
});
