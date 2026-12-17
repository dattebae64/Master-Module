import test from "node:test";
import assert from "node:assert/strict";
import {calendarDay, forecast, preferences, intensity, rollWeather, visualEffect} from "../scripts/master-weather/weather.js";

const winter = {season: "winter"};
const weather = (config, temperature, wind = 1, precipitation = 1, d4 = 1) =>
    forecast(preferences(config), winter, {temperature, wind, precipitation, d4});

test("Weather probabilities cover all twenty faces in each edition", () => {
    const faces = Array.from({length: 20}, (_, i) => i + 1);
    for (const edition of ["2014", "2024"]) {
        const byStrength = faces.map(n => intensity(n, edition));
        const count = which => byStrength.filter(strength => strength === which).length;
        assert.deepEqual(["none", "light", "strong"].map(count), edition === "2014" ? [12, 5, 3] : [14, 3, 3]);
        const values = faces.map(n => weather({edition}, n).deviation);
        assert.deepEqual(values, [...Array(14).fill(0), -10, -10, -10, 10, 10, 10]);
        assert.equal(weather({edition}, 10, 13, 14).precipitation, edition === "2014" ? "light" : "none");
    }
});

test("Three independent d20s, conditional d4, and individual rerolls without stale modifiers", async () => {
    const calls = [];
    const sequence = [15, 12, 20, 4, 13, 14, 18, 19, 3, 7, 1, 13];
    const roll = async formula => { calls.push(formula); return sequence.shift(); };
    let dice = await rollWeather(null, null, roll);
    assert.deepEqual(calls, ["1d20", "1d20", "1d20", "1d4"]);
    assert.deepEqual(dice, {temperature: 15, wind: 12, precipitation: 20, d4: 4});
    dice = await rollWeather(dice, "wind", roll);
    assert.deepEqual(dice, {temperature: 15, wind: 13, precipitation: 20, d4: 4});
    dice = await rollWeather(dice, "temperature", roll);
    assert.equal(dice.d4, 0);
    dice = await rollWeather(dice, "precipitation", roll);
    dice = await rollWeather(dice, "temperature", roll);
    assert.deepEqual(dice, {temperature: 19, wind: 13, precipitation: 18, d4: 3});
    assert.deepEqual(await rollWeather(dice, null, roll), {temperature: 7, wind: 1, precipitation: 13, d4: 0});
    assert.equal(calls.length, 12);
});

test("Calendar reads the system season index (including zero), not Gregorian months", () => {
    for (const [calendar, name, key] of [["Harptos","Fall","autumn"], ["Greyhawk","Winter","winter"], ["Khorvaire","Autumn","autumn"]]) {
        const time = {worldTime: 42, calendar: {
            seasons: {values: [{name: "DND5E.CALENDAR." + calendar + ".Season." + name}]},
            timeToComponents: t => ({year: 0, day: t, season: 0}),
            format: ({day}) => "Day " + day
        }};
        const today = calendarDay(time, () => "local");
        assert.equal(today.season, key);
        assert.equal(today.date, "Day 42");
        assert.notEqual(today.day, calendarDay({...time, worldTime: 43}, () => "local").day);
    }
    const custom = calendarDay({calendar: {seasons: {values: [{name:"Rainy"}]}}, components:{day: 0, season: 0}}, k => k);
    assert.equal(custom.season, "other");
    assert.equal(calendarDay({worldTime: 0}, k => k).season, "other");
    assert.equal(forecast(preferences({season:"summer"}), custom).celsius, 23);
    assert.equal(preferences(null, true).edition, "2014");
    assert.equal(preferences(null, false).edition, "2024");
});

test("Terrain adjustments, temperature differences and thresholds use unrounded units", () => {
    const config = {normals: {winter: 2}, adjustment: -2};
    assert.equal(weather(config, 1).fahrenheit, 32);
    assert.equal(weather(config, 1).form, "snow");
    assert.equal(weather({...config, adjustment: -1.9}, 1).form, "rain");
    assert.equal(weather({...config, form:"rain"}, 1).form, "rain");
    assert.equal(weather(config, 17).fahrenheit, 22);
    assert.ok(Math.abs(weather(config, 18).celsius - 50 / 9) < 1e-8);
    assert.equal(weather(config, 20, 1, 1, 4).fahrenheit, 72);
    for (const [f, expected] of [[-1,"cold"], [0,"cold"], [0.01,null], [99.99,null], [100,"heat"]]) {
        const result = weather({normals:{winter:(f-32)*5/9}}, 10);
        assert.equal(result.extreme, expected);
    }
});

test("Visuals distinguish heavy rain and blizzard, and safely handle missing presets", () => {
    const effects = {rain:{}, snow:{}, blizzard:{}, rainStorm:{}};
    const effect = (n, form) => visualEffect(weather({form}, 1, 20, n), effects);
    assert.equal(effect(1, "snow"), "");
    assert.equal(effect(15, "snow"), "snow");
    assert.equal(effect(20, "snow"), "blizzard");
    assert.equal(effect(15, "rain"), "rain");
    assert.equal(effect(20, "rain"), "rainStorm");
    assert.equal(visualEffect(weather({}, 1, 20, 20), {snow:{}}), "snow");
    assert.equal(visualEffect(weather({}, 1, 20, 20), {}), null);
});

test("Calendar launcher previews privately, commits once, restores, and rejects stale scene writes", async () => {
    const hooks = new Map(), writes = [], notices = [], rolls = [16, 5, 19, 2, 1, 10, 4, 17];
    let flag, menu;
    const scene = {
        name: "Pass", weather: "fog", canUserModify: user => user.isGM, getFlag: () => flag,
        async update(patch) {
            writes.push(patch);
            flag = structuredClone(patch["flags.master-module.masterWeather"]);
            this.weather = patch.weather;
            return this;
        }
    };
    globalThis.canvas = {scene};
    globalThis.game = {
        user: {isGM: true}, system: {id:"dnd5e"}, i18n: {lang:"en", localize: k => k},
        settings: {
            get: (_, k) => k === "rulesVersion" ? "legacy" : {},
            registerMenu: (id, name, data) => { if (name === "masterWeather") menu = data; }
        },
        time: {components: {year: 0, day: 1, season: 0}, calendar: {seasons: {values: [{name:"Winter"}]}}}
    };
    globalThis.ui = {notifications: {warn: value => notices.push(value)}};
    globalThis.CONFIG = {weatherEffects: {fog:{}, blizzard:{}, rain:{}, snow:{}}};
    globalThis.Hooks = {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)};
    class ApplicationV2 {
        element = {setAttribute() {}, removeAttribute() {}, querySelector() { return null; }};
        async render() { this.visible = await this._prepareContext(); this.rendered = true; return this; }
        close() { this.rendered = false; this._onClose(); }
        _onClose() {}
    }
    class Roll {
        async evaluate() { return {total: rolls.shift()}; }
    }
    globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}, dice: {Roll}};
    await import("../scripts/master-weather/app.js");
    hooks.get("setup")();
    const add = hooks.get("dnd5e.prepareCalendarButtons");
    const buttons = [];
    add({}, buttons);
    add({}, buttons);
    assert.equal(buttons.length, 1);
    assert.equal(menu.restricted, true);
    const open = () => buttons[0].onClick({});
    const app = await open();
    const actions = menu.type.DEFAULT_OPTIONS.actions;
    const act = (app, action, stat) => actions[action].call(app, {}, {dataset: {stat}});
    assert.equal(app.visible.legacy, true);
    await act(app, "roll");
    assert.equal(writes.length, 0);
    assert.equal(app.visible.canApply, true);
    await Promise.all([act(app, "apply"), act(app, "apply")]);
    assert.deepEqual(writes.map(w => w.weather), ["blizzard"]);
    assert.equal(flag.original, "fog");
    app.close();
    const next = await open();
    assert.equal(next.visible.rows[0].die, 16);
    await act(next, "roll", "precipitation");
    assert.equal(scene.weather, "blizzard");
    await act(next, "apply");
    assert.equal(scene.weather, "");
    await act(next, "restore");
    assert.equal(scene.weather, "fog");
    await act(next, "roll");
    canvas.scene = {...scene};
    await act(next, "apply");
    assert.equal(writes.length, 3);
    assert.equal(next.rendered, false);
    assert.deepEqual(notices, ["master-module.masterWeather.changed"]);
    game.user.isGM = false;
    const hidden = [];
    add({}, hidden);
    assert.deepEqual(hidden, []);
    assert.ok(!(await new menu.type().render()).rendered);
});
