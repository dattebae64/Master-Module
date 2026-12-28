import test from "node:test";
import {regions} from "../scripts/weather-report/regions.js";
import assert from "node:assert/strict";
import {calendarDay, chaosWeather, forecast, manualWeather, preferences, intensity, rollWeather, visualEffect} from "../scripts/weather-report/weather.js";

const winter = {season: "winter"};
const weather = (config, temperature, wind = 1, precipitation = 1, d4 = 1) =>
    forecast(preferences(config), winter, {temperature, wind, precipitation, d4});

test("Chaos draws every combination independently without regional or seasonal limits", async () => {
    const config = preferences({region:"chult", adjustment:30, form:"rain"});
    const combinations = new Set();
    for (const temp of [1,111]) for (const wind of [1,2,3]) for (const type of [1,2,3,4,5]) {
        const draws = [temp,wind,type];
        const calls = [];
        const conditions = await chaosWeather(formula => { calls.push(formula); return draws.shift(); });
        assert.deepEqual(calls, ["1d111", "1d3", "1d5"]);
        const result = forecast(config, winter, null, conditions);
        assert.equal(result.celsius, temp - 56);
        assert.equal(result.extreme, temp === 1 ? "cold" : "heat");
        combinations.add([result.celsius,result.wind,result.form,result.precipitation].join("/"));
    }
    assert.equal(combinations.size, 30);
});

test("Manual conditions preserve impossible weather and apply the right exposure and visuals", () => {
    const config = preferences({region:"icewindDale", form:"rain"});
    const custom = manualWeather(39, "strong", "snow.strong");
    const result = forecast(config, winter, null, custom);
    assert.equal(result.extreme, "heat");
    assert.equal(result.wind, "strong");
    assert.equal(visualEffect(result, {blizzard:{}}), "blizzard");
    assert.equal(visualEffect(manualWeather(0, "none", "none"), {}), "");
    for (const value of [151, NaN, -151, Infinity]) assert.throws(() => manualWeather(value, "none", "none"));
    assert.throws(() => manualWeather(5, "invalid", "none"));
    assert.throws(() => manualWeather(5, "none", "hail"));
});

test("Weather probabilities cover all twenty faces in each edition", () => {
    const faces = Array.from({length: 20}, (_, i) => i + 1);
    for (const edition of ["2014", "2024"]) {
        const byStrength = faces.map(n => intensity(n));
        const count = which => byStrength.filter(strength => strength === which).length;
        assert.deepEqual(["none", "light", "strong"].map(count), [12, 5, 3]);
        const values = faces.map(n => weather({edition}, n).deviation);
        assert.deepEqual(values, [...Array(14).fill(0), -10, -10, -10, 10, 10, 10]);
        const light = weather({edition}, 10, 13, 14);
        assert.equal(light.wind, "light");
        assert.equal(light.precipitation, "light");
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

test("A fixed DMG roll respects regional seasonal bounds before snow, visuals and hazards", () => {
    const freeze = {temperature: 15, wind: 17, precipitation: 19, d4: 4};
    const heat = {...freeze, temperature: 20};
    const chult = preferences({region: "chult"});
    const dale = preferences({region: "icewindDale"});
    const summer = {season: "summer"};
    const cold = forecast(chult, winter, freeze);
    assert.equal(cold.normal, 27);
    assert.equal(cold.deviation, -40);
    assert.equal(cold.celsius, 19);
    assert.equal(cold.form, "rain");
    assert.equal(cold.extreme, null);
    assert.equal(cold.limited, true);
    assert.equal(forecast(dale, summer, heat).celsius, 14);
    assert.equal(forecast(dale, winter, heat).form, "snow");
    assert.equal(forecast(dale, winter, freeze).extreme, "cold");
    assert.equal(forecast(chult, summer, heat).extreme, "heat");
    assert.equal(forecast({...dale, limits: false}, summer, heat).fahrenheit, 79.2);
    const raw = forecast({...chult, adjustment: -7, limits: false}, winter, freeze);
    assert.equal(raw.fahrenheit, 28);
    assert.equal(raw.form, "snow");
    assert.equal(forecast({...chult, adjustment: -7}, winter, freeze).form, "rain");
    assert.equal(forecast({...dale, season: "summer"}, winter, heat).celsius, 14);
});

test("Every region covers all seasons and keeps the original wind and precipitation probabilities", () => {
    for (const [region, profile] of Object.entries(regions)) {
        const config = preferences({region});
        for (const season of Object.keys(config.normals)) {
            const [low, normal, high] = profile[season];
            assert.ok(low < normal && normal < high);
            assert.equal(forecast(config, {season}).celsius, normal);
            for (let d20 = 1; d20 <= 20; d20++) {
                const result = forecast(config, {season}, {temperature:d20, wind:d20, precipitation:d20, d4:4});
                assert.ok(result.celsius >= low && result.celsius <= high);
                assert.equal(result.wind, intensity(d20));
                assert.equal(result.precipitation, result.wind);
            }
        }
    }
});

test("Custom and pre-2.7 temperatures survive a round trip through a named region", () => {
    const local = preferences({climate:"cold", adjustment: 3, normals:{winter: -11}, edition:"2014"});
    assert.equal(local.region, "custom");
    const trip = preferences({...local, region:"chult"});
    assert.equal(forecast(trip, winter).celsius, 30);
    assert.deepEqual(preferences({...trip, region:"custom"}), local);
    assert.deepEqual(preferences({...trip, region:"unknown"}), local);
});

test("Calendar launcher previews privately, commits once, restores, and rejects stale scene writes", async () => {
    const hooks = new Map(), writes = [], notices = [], rolls = [16, 5, 19, 2, 1, 10, 4, 17];
    let flag, menu;
    const settings = new Map();
    const legacy = {config: {climate: "cold", adjustment: 2, normals: {winter: -9}}};
    const scene = {
        name: "Pass", weather: "fog", canUserModify: user => user.isGM, getFlag: (_, k) => k === "masterWeather" ? legacy : flag,
        async update(patch) {
            writes.push(patch);
            flag = structuredClone(patch["flags.master-module.weatherReport"]);
            this.weather = patch.weather;
            return this;
        }
    };
    globalThis.canvas = {scene};
    globalThis.game = {
        user: {isGM: true}, system: {id:"dnd5e"}, i18n: {lang:"en", localize: k => k},
        settings: {
            get: (_, k) => k === "rulesVersion" ? "legacy" : {},
            register(_id, name, data) { settings.set(name, data); },
            registerMenu: (id, name, data) => { if (name === "weatherReport") menu = data; }
        },
        time: {components: {year: 0, day: 1, season: 0}, calendar: {seasons: {values: [{name:"Winter"}]}}}
    };
    globalThis.ui = {notifications: {warn: value => notices.push(value)}};
    globalThis.CONFIG = {weatherEffects: {fog:{}, blizzard:{}, rain:{}, snow:{}}};
    globalThis.Hooks = {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)};
    class ApplicationV2 {
        element = {setAttribute() {}, removeAttribute() {}, querySelector() { return null; }};
        async render() { this.visible = await this._prepareContext(); this.rendered = true; return this; }
        close({animate}) { assert.equal(animate, false); this.rendered = false; this._onClose(); }
        _onClose() {}
    }
    class Roll {
        async evaluate() { return {total: rolls.shift()}; }
    }
    globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}, dice: {Roll}};
    await import("../scripts/weather-report/app.js");
    hooks.get("setup")();
    const add = hooks.get("dnd5e.prepareCalendarButtons");
    const buttons = [];
    add({}, buttons);
    add({}, buttons);
    assert.equal(buttons.length, 1);
    assert.equal(menu.restricted, true);
    assert.deepEqual(menu.type.settingKeys, ["weatherRegion", "weatherWindTrack", "weatherVolume"]);
    for (const key of menu.type.settingKeys) assert.equal(settings.get(key).config, false);
    const anchor = {};
    game.tooltips = {element: anchor, deactivate() { this.element = null; }};
    const open = () => buttons[0].onClick({target: {closest: () => anchor}});
    const app = await open();
    assert.equal(game.tooltips.element, null);
    const actions = app.constructor.DEFAULT_OPTIONS.actions;
    const act = (app, action, stat) => actions[action].call(app, {}, {dataset: {stat}});
    assert.equal(app.visible.legacy, true);
    app.page = "help";
    assert.deepEqual((await app._prepareContext()).references, []);
    app.config.edition = "2024";
    const {references} = await app._prepareContext();
    assert.equal(references.length, 7);
    assert.equal(references.flatMap(group => group.items).length, 29);
    assert.ok(references.every(group => group.sources.length > 0));
    app.config.edition = "2014";
    app.page = "forecast";
    assert.equal(app.visible.celsius, "-7");
    assert.equal(app.visible.config.region, "custom");
    assert.equal(app.config.audio, true);
    await act(app, "audio");
    assert.equal(app.config.audio, false);
    app.config.region = "icewindDale";
    await act(app, "roll");
    assert.equal(writes.length, 0);
    assert.equal(app.visible.canApply, true);
    await Promise.all([act(app, "apply"), act(app, "apply")]);
    assert.deepEqual(writes.map(w => w.weather), ["blizzard"]);
    assert.equal(flag.original, "fog");
    game.tooltips.element = anchor;
    await open();
    assert.equal(game.tooltips.element, null);
    assert.equal(app.rendered, false);
    const next = await open();
    assert.equal(next.config.audio, false);
    await act(next, "audio");
    assert.equal(flag.config.audio, false);
    assert.equal(next.visible.rows[0].die, 16);
    assert.equal(next.visible.config.region, "icewindDale");
    assert.equal(legacy.config.region, undefined);
    await act(next, "roll", "precipitation");
    assert.equal(scene.weather, "blizzard");
    await act(next, "apply");
    assert.equal(scene.weather, "");
    assert.equal(flag.config.audio, true);
    await act(next, "restore");
    assert.equal(scene.weather, "fog");
    rolls.unshift(111, 3, 5);
    await act(next, "chaos");
    assert.equal(writes.length, 3);
    assert.deepEqual(next.visible.notes.map(n => n.icon), ["temperature-high", "wind", "snowflake"]);
    await act(next, "apply");
    assert.equal(flag.dice, null);
    assert.equal(flag.conditions.mode, "chaos");
    assert.equal(scene.weather, "blizzard");
    next.close();
    const editor = await open();
    assert.equal(editor.visible.chaos, true);
    assert.equal(editor.visible.celsius, "55");
    await editor.changePage("editor");
    const fields = {celsius:{valueAsNumber:-15}, fahrenheit:{valueAsNumber:5},
        wind:{value:"strong"}, precipitation:{value:"snow.strong"}};
    editor.element.querySelector = selector => {
        const input = fields[selector.match(/name="(.*?)"/)?.[1]];
        return input && {...input, reportValidity: () => true};
    };
    await act(editor, "manual");
    assert.equal(writes.length, 4);
    assert.equal(editor.visible.fahrenheit, "5");
    assert.deepEqual(editor.visible.notes.map(n => n.cause), [
        "master-module.weatherReport.cause.wind", "master-module.weatherReport.precipitation.snow.strong",
        "master-module.weatherReport.legacyGuide.icewindBlizzard.title"
    ]);
    await editor.changePage("help");
    assert.ok(editor.visible.legacyGuide.some(group => group.cards.some(card => card.id === "sigil_fog")));
    editor.config.edition = "2024";
    assert.equal((await editor._prepareContext()).legacyGuide, null);
    editor.config.edition = "2014";
    await editor.changePage("forecast");
    assert.equal(editor.visible.legacyGuide, null);
    assert.equal(writes.length, 4);
    await act(editor, "apply");
    assert.equal(flag.conditions.mode, "manual");
    await act(editor, "roll");
    assert.equal(editor.visible.conditions, null);
    canvas.scene = {...scene};
    await act(editor, "apply");
    assert.equal(writes.length, 5);
    assert.equal(editor.rendered, false);
    assert.deepEqual(notices, ["master-module.weatherReport.changed"]);
    canvas.scene = scene;
    scene.weather = "";
    flag = {day: app.calendar.day, original: "fog", effect: "", config: {edition: "2024", region: "icewindDale"},
        dice: {temperature: 2, wind: 13, precipitation: 14, d4: 0}};
    const preview = await open();
    assert.equal(preview.visible.canApply, true);
    assert.equal(writes.length, 5);
    assert.equal(scene.weather, "");
    await act(preview, "apply");
    assert.equal(scene.weather, "snow");
    assert.equal(flag.weatherTable, 2);
    assert.equal(flag.dice.wind, 13);
    assert.equal(flag.dice.precipitation, 14);
    preview.close();
    const confirmed = await open();
    assert.equal(confirmed.visible.canApply, false);
    await act(confirmed, "restore");
    assert.equal(scene.weather, "fog");
    confirmed.close();
    const launchFromSettings = menu.type.DEFAULT_OPTIONS.actions.openWeatherReport;
    const fromSettings = await launchFromSettings();
    assert.equal(fromSettings.rendered, true);
    fromSettings.close();
    game.user.isGM = false;
    const hidden = [];
    add({}, hidden);
    assert.deepEqual(hidden, []);
    assert.equal(await launchFromSettings(), undefined);
});

test("World daylight changes calendar events and night progress across seasons", async () => {
    const {installDaylight} = await import("../scripts/weather-report/daylight.js");
    const calendar = {
        days: {hoursPerDay:24, minutesPerHour:60, secondsPerMinute:60},
        seasons: {values: [{name:"DND5E.CALENDAR.Harptos.Season.Winter"}, {name:"Summer"}]},
        sunrise: () => 6, sunset: () => 18, progressDay: () => -1, progressNight: () => -1,
        timeToComponents: season => ({season})
    };
    let region = "icewindDale";
    globalThis.game = {settings:{get: () => region}, time:{calendar, components:{season:0}}};
    installDaylight();
    installDaylight();
    assert.equal(calendar.sunset(), 15);
    assert.equal(calendar.sunrise(), 9);
    assert.equal(calendar.sunset(1), 21);
    assert.equal(calendar.progressDay({season:0,hour:0}), -0.5);
    assert.equal(calendar.progressDay({season:0,hour:15}), 1);
    assert.equal(calendar.progressNight({season:1,hour:12}), -0.5);
    assert.equal(calendar.progressNight({season:0,hour:0}), 0.5);
    assert.equal(calendar.progressNight({season:1,hour:3}), 1);
    region = "chult";
    assert.equal(calendar.sunset()*60, 1070);
    region = "custom";
    assert.equal(calendar.sunset(), 18);
    assert.equal(calendar.progressNight(), -1);
});
