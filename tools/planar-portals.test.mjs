import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
    animations, animationPath, cancelPlacement, colorMatrix, placePortal, planeColor, removeLastPortal, sizes
} from "../scripts/planar-portals/placement.js";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const plane = JSON.parse(read("assets/planar-portals/planes.json")).planes[0];

test("all portal styles are local WebM animations and every plane gets an editable color", () => {
    const manifest = JSON.parse(read("module.json"));
    assert.ok(manifest.relationships.recommends.some(m => m.id === "sequencer"));
    assert.ok(!manifest.relationships.requires?.some(m => m.id === "sequencer"));
    assert.equal(animations.length, 3);
    for (const id of animations) {
        const bytes = read(animationPath(id).replace("modules/master-module/", ""));
        assert.equal(bytes.readUInt32BE(), 0x1a45dfa3);
        assert.ok(bytes.includes("V_VP9"));
    }
    assert.throws(() => animationPath("../../test"));
    for (const p of JSON.parse(read("assets/planar-portals/planes.json")).planes) {
        assert.match(planeColor(p), /^#[0-9a-f]{6}$/i);
        assert.ok(Object.values(colorMatrix(planeColor(p))).every(Number.isFinite));
    }
    assert.notEqual(colorMatrix("#ff0000").hue, colorMatrix("#00ff00").hue);
    assert.ok(Object.values(colorMatrix("#000000")).every(Number.isFinite));
    const [ru, en] = ["ru", "en"].map(lang => JSON.parse(read("language/" + lang + ".json"))["master-module"]);
    for (const lang of [ru, en]) {
        assert.equal(lang.planarEffects.title, "Planar Effects");
        assert.equal(lang.planarPortals.title, "Planar Portals");
        assert.equal(lang.planarPortals.localFallback, undefined);
    }
    assert.deepEqual(Object.keys(ru.planarPortals).sort(), Object.keys(en.planarPortals).sort());
});

function setup() {
    const events = [], hooks = new Map(), effects = [], ended = [];
    globalThis.game = {
        modules: new Map([["sequencer", {active: true}]]), user: {isGM: true},
        i18n: {localize: key => key}
    };
    globalThis.canvas = {scene: {id: "here"}, ready: true, grid: {distance: 5}, level: {id: "ground"}};
    globalThis.CONST = {GRID_SNAPPING_MODES: {CENTER: 1, VERTEX: 2}};
    globalThis.Hooks = {once: (key, fn) => hooks.set(key, fn), off: key => hooks.delete(key)};
    globalThis.foundry = {utils: {randomID: () => "random"}};
    globalThis.ui = {notifications: {
        warn: key => events.push(key), error: key => events.push(key), info: key => events.push(key)
    }};
    globalThis.Sequencer = {
        Crosshair: {show: opts => {events.push(["pick", opts]); return {x: 0, y: 120};}},
        EffectManager: {getEffects: () => effects, endEffects: query => ended.push(query)}
    };
    globalThis.Sequence = class {
        effect() {
            return new Proxy({}, {get: (_, key) => function (...args) {
                events.push([key, ...args]);
                return key === "play" ? new Promise(() => {}) : this;
            }});
        }
    };
    const app = {
        rendered: true, minimized: false,
        minimize() { this.minimized = true; events.push("minimize"); },
        maximize() { this.minimized = false; events.push("maximize"); }
    };
    const launch = (size = "large") => placePortal(app, {
        plane, size, style: "sigil", color: "#fc425c", play: () => events.push("sound")
    });
    return {events, hooks, effects, ended, launch};
}

test("GM plays the sound, minimizes, picks a point and places a persistent portal at the intended size and level", async () => {
    assert.deepEqual(Object.values(sizes), [0.5, 1, 1, 2, 3, 4]);
    for (const [size, width] of Object.entries(sizes)) {
        const {events, launch, hooks} = setup();
        await launch(size);
        assert.deepEqual(events.slice(0, 2), ["sound", "minimize"]);
        assert.equal(events[2][0], "pick");
        assert.equal(events[2][1].distance, width * 2.5);
        assert.equal(events[2][1].borderColor, "#fc425c");
        const call = key => events.find(entry => entry[0] === key)?.slice(1);
        assert.deepEqual(call("size"), [width, {gridUnits: true}]);
        assert.deepEqual(call("file"), [animationPath("sigil")]);
        assert.deepEqual(call("onLevels"), ["ground"]);
        assert.deepEqual(call("atLocation"), [{x: 0, y: 120}]);
        assert.deepEqual(call("filter"), ["ColorMatrix", colorMatrix("#fc425c")]);
        assert.deepEqual(call("persist"), []);
        assert.deepEqual(events.slice(-2), [["play"], "maximize"]);
        assert.equal(hooks.size, 0);
    }
});

test("players, missing Sequencer and an absent scene cannot start placement", async () => {
    const {events, launch} = setup();
    game.user.isGM = false;
    await launch();
    assert.deepEqual(events, []);
    game.user.isGM = true;
    game.modules.clear();
    await launch();
    assert.match(events.pop(), /needsSequencer$/);
    game.modules.set("sequencer", {active: true});
    canvas.ready = false;
    await launch();
    assert.match(events.pop(), /noScene$/);
    assert.deepEqual(events, []);
});

test("cancel, scene or level changes, a closed window and loss of GM rights never leave a portal", async () => {
    for (const interrupt of [
        () => false, () => { canvas.scene = {id:"other"}; }, () => { canvas.level.id = "up"; },
        () => { game.user.isGM = false; }, () => { cancelPlacement(); }
    ]) {
        const {events, hooks, launch} = setup();
        Sequencer.Crosshair.show = () => interrupt() ?? {x: 15, y: 20};
        await launch();
        assert.deepEqual(events, ["sound", "minimize", "maximize"]);
        assert.equal(hooks.size, 0);
    }
    const {hooks, events, launch} = setup();
    const ready = Promise.withResolvers();
    Sequencer.Crosshair.show = () => {
        ready.resolve();
        const target = Promise.withResolvers();
        target.promise.cancel = () => target.resolve(false);
        return target.promise;
    };
    const pending = launch();
    await ready.promise;
    await launch();
    hooks.get("canvasTearDown")();
    await pending;
    assert.deepEqual(events, ["sound", "minimize", "maximize"]);
});

test("undo targets only the latest Master Module portal on the viewed scene and level", async () => {
    const {effects, ended} = setup();
    const origin = "master-module-planar-portal";
    const add = (id, opts) => effects.push({id, data: {origin, creationTimestamp: effects.length, sceneId: "here", ...opts}});
    add("old");
    add("latest", {levels: ["ground"]});
    add("other", {origin: "someone-else"});
    add("away", {sceneId: "away"});
    add("upstairs", {levels: ["upstairs"]});
    await removeLastPortal();
    assert.deepEqual(ended, [{origin, sceneId:"here", effects:["latest"]}]);
});
