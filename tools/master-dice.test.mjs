import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setImmediate} from "node:timers/promises";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const json = path => JSON.parse(read(path));
const types = ["planescape", "aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey",
    "fiend", "giant", "humanoid", "monstrosity", "ooze", "plant", "undead"];
const root = "modules/master-module/";
const assets = root + "assets/master-dice/";
const hooks = {};
globalThis.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
globalThis.Hooks = {once: (name, fn) => { hooks[name] = fn; }};
await import("../scripts/master-dice/index.js");

class DiceSystem {
    constructor(id, name, mode, group) { Object.assign(this, {id, name, mode, group}); }
    setMesh(mesh) { this.mesh = mesh; return this; }
    setPicture(picture) { this.picture = picture; return this; }
}

class DiceConfig {}

function setup({module = {active: true, version: "7.0.0"}, saved = {}, lang = "ru"} = {}) {
    delete hooks.diceSoNiceReady;
    delete hooks.diceSoNiceInit;
    const dict = json(`language/${lang}.json`);
    const data = {systems: [], presets: [], textures: new Map(), themes: [], menus: []};
    globalThis.game = {
        modules: new Map([["dice-so-nice", module]]),
        settings: {
            get: () => saved,
            menus: new Map([["dice-so-nice.dice-so-nice", {type: DiceConfig, restricted: false}]]),
            registerMenu: (id, name, options) => data.menus.push({id, name, ...options})
        },
        i18n: {localize: key => key.split(".").reduce((o, field) => o[field], dict)}
    };
    hooks.setup();
    data.api = {
        exports: {DiceSystem},
        addSystem: system => data.systems.push(system),
        addDicePreset: preset => data.presets.push(preset),
        addTexture: (id, texture) => data.textures.set(id, texture),
        addColorset: theme => data.themes.push(theme)
    };
    return data;
}

test("Master Dice is optional, respects Module Selector and leaves DSN 6 alone", () => {
    for (const options of [{module: null}, {module: {active: false, version: "7.0.0"}},
        {module: {active: true, version: "6.4.4"}}, {module: {active: true}}, {saved: {masterDice: false}}]) {
        assert.equal(setup(options).menus.length, 0);
        assert.equal(hooks.diceSoNiceInit, undefined);
        assert.equal(hooks.diceSoNiceReady, undefined);
    }
});

test("DSN restores all packs synchronously and themes only after their textures, in both languages", async () => {
    for (const lang of ["en", "ru"]) {
        const {api, menus, systems, presets, themes, textures} = setup({lang});
        assert.equal(menus.length, 1);
        assert.equal(menus[0].type, DiceConfig);
        assert.equal(menus[0].restricted, false);
        const {promise, resolve} = Promise.withResolvers();
        const register = api.addTexture;
        api.addTexture = (...args) => { register(...args); return promise; };
        hooks.diceSoNiceInit(api);
        hooks.diceSoNiceReady(api);
        assert.equal(systems.length, types.length);
        assert.equal(presets.length, 120);
        await setImmediate();
        assert.equal(themes.length, 0);
        resolve();
        await setImmediate();
        assert.equal(textures.size, types.length);
        assert.equal(themes.length, types.length);
        assert.equal(new Set(systems.map(s => s.name)).size, types.length);
        for (const [i, system] of systems.entries()) {
            assert.equal(system.id, "master-dice-" + types[i]);
            assert.ok(system.name);
            assert.equal(system.group, "Master Dice");
            assert.equal(system.mode, "default");
            assert.equal(system.mesh, "chamfered");
            const theme = themes.find(t => t.name === system.id);
            assert.equal(theme.category, system.group);
            assert.equal(theme.description, system.name);
            assert.equal(theme.texture, system.id);
        }
    }
});

function dimensions(path) {
    assert.ok(path.startsWith(assets));
    const file = read(path.slice(root.length));
    assert.equal(file.toString("ascii", 8, 12), "WEBP");
    assert.equal(file.readUInt32LE(4) + 8, file.length);
    const kind = file.toString("ascii", 12, 16);
    if (kind === "VP8X") return [24, 27].map(offset => file.readUIntLE(offset, 3) + 1);
    assert.equal(kind, "VP8 ");
    return [file.readUInt16LE(26), file.readUInt16LE(28)];
}

function atlas(path) {
    assert.ok(path.startsWith(assets));
    const {meta, frames} = json(path.slice(root.length));
    const [width, height] = dimensions(assets + meta.image);
    const cells = new Set();
    for (const {frame: {x, y, w, h}} of Object.values(frames)) {
        assert.deepEqual([x % 256, y % 256, w, h], [0, 0, 256, 256]);
        assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height);
        cells.add(x + "," + y);
    }
    assert.equal(cells.size, Object.keys(frames).length);
    return frames;
}

test("all pictures, reliefs and labels resolve and follow DSN's native result order", async () => {
    const {api, systems, textures, presets} = setup();
    hooks.diceSoNiceReady(api);
    await setImmediate();
    const surfaces = atlas(assets + "surfaces.json");
    const sigil = atlas(assets + "sigil.json");
    const sides = [2, 4, 6, 8, 10, 12, 20, 100];
    for (const system of systems) {
        const key = system.id.slice("master-dice-".length);
        assert.deepEqual(dimensions(system.picture), [128, 128]);
        const texture = textures.get(system.id);
        assert.equal(texture.atlas, assets + "surfaces.json");
        assert.ok(surfaces[texture.source] && surfaces[texture.bump]);
        assert.equal(texture.source, key + ".webp");
        for (const size of sides) {
            const die = presets.find(p => p.system === system.id && p.type === "d" + size);
            assert.equal(die.colorset, system.id);
            assert.ok(!("values" in die) && !("valueMap" in die));
            const numbers = Array.from({length: size === 100 ? 10 : size}, (_, i) => String(i + 1));
            if (size === 10) numbers[9] = "0";
            if (size === 100) numbers.splice(0, 10, "10", "20", "30", "40", "50", "60", "70", "80", "90", "00");
            if (key === "planescape") {
                assert.equal(die.atlas, assets + "sigil.json");
                assert.deepEqual(die.labels, numbers.map(n => `d${size}-${n}.webp`));
                if (size === 4) assert.equal(die.backgrounds.labels.length, 4);
                for (const label of [...die.labels, ...(die.backgrounds?.labels ?? [])]) assert.ok(sigil[label], label);
            } else {
                if (size === 20) {
                    numbers[19] = assets + key + "-20.webp";
                    assert.deepEqual(dimensions(numbers[19]), [256, 256]);
                }
                assert.deepEqual(die.labels, numbers);
            }
        }
    }
});

test("one failed texture falls back to the palette without blocking other packs", async t => {
    const {api, themes, systems} = setup();
    const log = t.mock.method(console, "error", () => {});
    const add = api.addTexture;
    api.addTexture = (id, texture) => {
        if (id === "master-dice-ooze") throw new Error("Missing texture");
        return add(id, texture);
    };
    hooks.diceSoNiceInit(api);
    hooks.diceSoNiceReady(api);
    await setImmediate();
    assert.equal(systems.length, types.length);
    assert.equal(themes.length, types.length);
    assert.deepEqual(themes.filter(t => t.texture === "none").map(t => t.name), ["master-dice-ooze"]);
    assert.equal(log.mock.callCount(), 1);
});
