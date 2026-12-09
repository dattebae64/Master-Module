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
