import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";

test("the embedded Outlands Roulette is byte-identical to Outlands-Roulette-v2.txt", async () => {
    const file = await readFile(new URL("../scripts/master-macros/outlands-roulette.js", import.meta.url));
    const start = Buffer.from("// BEGIN Outlands-Roulette-v2.txt\n");
    const source = file.subarray(file.indexOf(start) + start.length, file.indexOf("// END Outlands-Roulette-v2.txt"));
    assert.equal(createHash("sha256").update(source).digest("hex"),
        "f2f734a3e64a01b465bfa7d7f8dae541c395b8f815dc3bc94f267fd091e8ac7d");
});

test("Master Macros gates the roulette separately from scene imports and external packs", async () => {
    let Menu, controls, raised = 0;
    const setup = [];
    globalThis.Hooks = {
        once(hook, fn) { if (hook === "setup") setup.push(fn); },
        on(hook, fn) { if (hook === "getSceneControlButtons") controls = fn; }
    };
    class ApplicationV2 {
        tabGroups = {};
        _prepareTabs() { return {}; }
    }
    globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}};
    globalThis.CONFIG = {Scene: {documentClass: {canUserCreate: user => user.createScenes}}};
    globalThis.game = {
        modules: new Map(), user: {isGM: true, createScenes: false}, i18n: {localize: key => key},
        settings: {get: () => ({}), registerMenu(_, name, menu) { if (name === "masterMacros") Menu = menu.type; }}
    };
    await import("../scripts/master-macros/app.js");
    for (const init of setup) init();
    const tools = () => {
        const buttons = {tokens: {tools: {}}};
        controls(buttons);
        return buttons.tokens.tools["master-macros"];
    };
    const app = new Menu();
    const cards = async () => (await app._prepareContext({isFirstRender: true})).ownMacros.map(card => card.action);
    assert.ok(tools());
    assert.deepEqual(await cards(), ["outlandsRoulette"]);
    assert.equal(app.tabGroups.macros, "own");
    game.user.createScenes = true;
    assert.deepEqual(await cards(), ["importScene", "importScenes", "outlandsRoulette"]);

    // The script brings a previously opened dialog forward, including on a second launch.
    globalThis.__outlandsRoulette = {rendered: true, bringToFront() { raised++; }};
    const launch = () => Menu.DEFAULT_OPTIONS.actions.outlandsRoulette.call(app);
    await launch();
    await launch();
    assert.equal(raised, 2);

    game.user.isGM = false;
    assert.deepEqual(await cards(), ["importScene", "importScenes"]);
    await launch();
    assert.equal(raised, 2, "a stale GM card must not launch the roulette as a player");
    game.user.createScenes = false;
    assert.deepEqual(await cards(), []);
    assert.equal(tools(), undefined);
});
