import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setImmediate} from "node:timers/promises";

const read = path => readFileSync(new URL("../" + path, import.meta.url));
const json = path => JSON.parse(read(path));
const types = ["planescape", "aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey",
    "fiend", "giant", "humanoid", "monstrosity", "ooze", "plant", "undead"];
const elements = ["fire", "water", "earth", "air"];
const root = "modules/master-module/";
const assets = root + "assets/master-dice/";
const hooks = {};
globalThis.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
function register(name, fn) { hooks[name] = fn; }
globalThis.Hooks = {once: register, on: register};
await import("../scripts/master-dice/index.js");

class DiceSystem {
    static DICE_EVENT_TYPE = {RESULT: 2, DESPAWN: 4, FRAME: 5};
    listeners = new Map();
    on(type, fn) { assert.ok(!this.listeners.has(type)); this.listeners.set(type, fn); }
    off(type, fn) { assert.equal(this.listeners.get(type), fn); this.listeners.delete(type); }
    fire(type, data) { this.listeners.get(type)?.(data); }
    setImpactSounds(id) { this.impactSounds = id; return this; }
    constructor(id, name, mode, group) { Object.assign(this, {id, name, mode, group}); }
    setMesh(mesh) { this.mesh = mesh; return this; }
    setPicture(picture) { this.picture = picture; return this; }
}

class DiceConfig {}

function setup({module = {active: true, version: "7.0.0"}, saved = {}, lang = "ru"} = {}) {
    delete hooks.diceSoNiceReady;
    delete hooks.diceSoNiceInit;
    delete hooks.renderDiceConfig;
    const dict = json(`language/${lang}.json`);
    globalThis.CONFIG = {Dice: {terms: {c: class Coin {}, f: class FateDie {}}}};
    const data = {effects: [], systems: [], presets: [], textures: new Map(), themes: [], menus: []};
    globalThis.game = {
        modules: new Map([["dice-so-nice", module]]),
        settings: {
            get: (id, name) => id === "core" ? saved[name] : saved,
            menus: new Map([["dice-so-nice.dice-so-nice", {type: DiceConfig, restricted: false}]]),
            registerMenu: (id, name, options) => data.menus.push({id, name, ...options})
        },
        i18n: {localize: key => key.split(".").reduce((o, field) => o[field], dict)}
    };
    hooks.setup();
    data.api = {
        exports: {DiceSystem},
        addSFXPack: pack => data.effects.push(pack),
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
        assert.equal(presets.length, 150);
        assert.ok(presets.every(die => !die.colorset), "pack colorsets lock the player's appearance controls");
        assert.equal(typeof hooks.renderDiceConfig, "function");
        await setImmediate();
        assert.equal(themes.length, 0);
        resolve();
        await setImmediate();
        assert.equal(textures.size, types.length + elements.length);
        assert.equal(themes.length, types.length + elements.length);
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
            assert.equal(textures.get(system.id).composite, "hard-light");
            assert.ok(!theme.textureComposite, "theme-level blending disables DSN's editable copy");
            assert.ok(["glowing", "paint", "metal", "holographic", "starwell"].includes(theme.labelInk));
            assert.equal(theme.material, textures.get(system.id).material);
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
        const coin = presets.find(p => p.system === system.id && p.type === "dc");
        const fate = presets.find(p => p.system === system.id && p.type === "df");
        assert.deepEqual(coin.labels, ["tail.webp", "heads.webp"]);
        assert.deepEqual(coin.bumpMaps, ["tail_bump.webp", "heads_bump.webp"]);
        assert.deepEqual(fate.labels, ["−", " ", "+"]);
        for (const size of sides) {
            const die = presets.find(p => p.system === system.id && p.type === "d" + size);
            assert.ok(!("values" in die) && !("valueMap" in die));
            const numbers = Array.from({length: size === 100 ? 10 : size}, (_, i) => String(i + 1));
            if (size === 10) numbers[9] = "0";
            if (size === 100) numbers.splice(0, 10, "10", "20", "30", "40", "50", "60", "70", "80", "90", "00");
            if (key === "planescape") {
                assert.equal(die.atlas, assets + "sigil.json");
                assert.deepEqual(die.labels, numbers.map(n => `d${size}-${n}.webp`));
                if (size === 4) assert.equal(die.backgrounds.labels.length, 4);
                else {
                    assert.equal(die.emissiveMaps.length, numbers.length);
                    for (const map of die.emissiveMaps) assert.ok(sigil[map], map);
                    if (size === 20) assert.equal(die.emissiveMaps[19], "d20-flare.webp");
                    if (size === 100) assert.equal(die.emissiveMaps[0], "d10-light.webp");
                }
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

test("the four editable elemental themes share one pack and have separate surfaces and reliefs", async () => {
    const frames = atlas(assets + "surfaces.json");
    for (const lang of ["en", "ru"]) {
        const {api, themes, systems, textures} = setup({lang});
        hooks.diceSoNiceReady(api);
        await setImmediate();
        const names = json(`language/${lang}.json`)["master-module"].masterDice.elements;
        assert.deepEqual(systems.filter(s => s.id.startsWith("master-dice-elemental")).map(s => s.id),
            ["master-dice-elemental"]);
        for (const element of elements) {
            const key = "elemental-" + element;
            const id = "master-dice-" + key;
            const theme = themes.find(t => t.name === id);
            assert.ok(names[element]);
            assert.equal(theme.description, names[element]);
            assert.equal(theme.texture, id);
            assert.ok(!theme.textureComposite);
            const texture = textures.get(id);
            assert.equal(texture.material, theme.material);
            assert.equal(texture.composite, "hard-light");
            assert.equal(texture.source, key + ".webp");
            assert.equal(texture.bump, key + "-bump.webp");
            assert.ok(frames[texture.source] && frames[texture.bump]);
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
    assert.equal(themes.length, types.length + elements.length);
    assert.deepEqual(themes.filter(t => t.texture === "none").map(t => t.name), ["master-dice-ooze"]);
    assert.equal(log.mock.callCount(), 1);
});

test("DSN 7 designs, inks and sounds use registered IDs without altering player defaults", async () => {
    const {api, themes, systems, effects} = setup();
    hooks.diceSoNiceReady(api);
    await setImmediate();
    const theme = key => themes.find(t => t.name === "master-dice-" + key);
    assert.equal(theme("planescape").material, "pocket_galaxy");
    assert.equal(theme("elemental").material, "stone");
    assert.equal(theme("aberration").material, "watcher");
    assert.equal(theme("celestial").material, "stone");
    assert.equal(theme("celestial").labelInk, "starwell");
    assert.equal(theme("undead").material, "frosted");
    assert.equal(theme("dragon").material, "portoro");
    assert.equal(systems[0].impactSounds, "metal");
    assert.equal(systems.find(s => s.id.endsWith("-plant")).impactSounds, "wood");
    assert.equal(new Set(effects.map(pack => pack.id)).size, 4);
    assert.equal(new Set(effects.flatMap(pack => pack.lines.map(line => line.specialEffect))).size, 12);
    for (const pack of effects) {
        assert.equal(pack.package, "master-module");
        assert.equal(pack.enabledByDefault, false);
        assert.deepEqual(dimensions(pack.picture), [128, 128]);
        for (const lang of ["en", "ru"]) {
            const dict = json(`language/${lang}.json`);
            assert.ok(pack.name.split(".").reduce((o, field) => o[field], dict));
        }
        assert.equal(new Set(pack.lines.map(line => line.id)).size, 3);
        assert.ok(pack.lines.every(line => line.diceType === "d20"));
        assert.ok(pack.lines.some(line => line.onResult.includes("20")));
    }
});

test("missing DSN effects are skipped and optional dice terms are not assumed", () => {
    const {api, effects, presets} = setup();
    globalThis.CONFIG.Dice.terms = {};
    api.getSFXModes = () => ({PlayAnimationSummoningCircle: "Gate"});
    hooks.diceSoNiceReady(api);
    assert.equal(effects.length, 1);
    assert.equal(effects[0].lines.length, 1);
    assert.equal(effects[0].lines[0].specialEffect, "PlayAnimationSummoningCircle");
    assert.equal(presets.length, 120);
});

test("Sigil illuminates only a natural 20, isolates dice and drops its frame listener", () => {
    const {api, systems} = setup();
    hooks.diceSoNiceReady(api);
    const system = systems[0];
    const {RESULT, DESPAWN, FRAME} = DiceSystem.DICE_EVENT_TYPE;
    const base = {emissiveIntensity: 0.42, emissiveMap: {}};
    function die() {
        const dice = {material: base, die: {isolateMaterial: () => dice.material = {...base}}};
        return dice;
    }
    const a = die(), b = die();
    for (const result of [null, 1, 19]) system.fire(RESULT, {type: "d20", result, dice: a});
    system.fire(RESULT, {type: "d100", result: 20, dice: a});
    assert.equal(system.listeners.has(FRAME), false);
    assert.equal(a.material, base);
    for (const dice of [a, b]) system.fire(RESULT, {type: "d20", result: 20, dice});
    system.fire(FRAME, {dice: a, delta: 0.15});
    assert.ok(a.material.emissiveIntensity > base.emissiveIntensity);
    assert.equal(b.material.emissiveIntensity, base.emissiveIntensity);
    system.fire(DESPAWN, {dice: a});
    assert.equal(a.material.emissiveIntensity, base.emissiveIntensity);
    assert.equal(system.listeners.has(FRAME), true);
    system.fire(FRAME, {dice: b, delta: 1.5});
    assert.equal(system.listeners.has(FRAME), false);
    assert.equal(b.material.emissiveIntensity, base.emissiveIntensity);
    system.fire(RESULT, {type: "d20", result: 20, dice: a});
    a.die.rolling = true;
    system.fire(FRAME, {dice: a, delta: 0.1});
    assert.equal(a.material.emissiveIntensity, base.emissiveIntensity);
    assert.equal(system.listeners.has(FRAME), false);
    globalThis.matchMedia = query => ({matches: query === "(prefers-reduced-motion: reduce)"});
    try {
        system.fire(RESULT, {type: "d20", result: 20, dice: b});
        assert.equal(system.listeners.has(FRAME), false);
    } finally { delete globalThis.matchMedia; }
    game.settings.get = () => true;
    system.fire(RESULT, {type: "d20", result: 20, dice: b});
    assert.equal(system.listeners.has(FRAME), false);
});
