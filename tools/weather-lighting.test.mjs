import test from "node:test";
import assert from "node:assert/strict";
import {darknessAt, lightingConfig, lightingContext, registerLighting, setLighting, solarTime, syncLighting} from "../scripts/weather-report/lighting.js";

const config = {day: 10, night: 90, twilight: 60};
const standard = {sunrise: 360, sunset: 1080, length: 1440};
const snapshot = scene => JSON.stringify(lightingConfig(scene));

function setup() {
    const scenes = new Map(), writes = [], hooks = new Map();
    const settings = {weatherRegion: "custom", components: {}};
    function add(id) {
        const flags = {};
        const scene = {
            id, flags, weather: "fog", environment: {darknessLevel: 0.37},
            getFlag: (_id, key) => flags[key],
            canUserModify: user => user.isGM,
            async update(patch, options) {
                writes.push({id, patch, options});
                if ("flags.master-module.weatherLighting" in patch) flags.weatherLighting = patch["flags.master-module.weatherLighting"];
                if ("flags.master-module.-=weatherLighting" in patch) delete flags.weatherLighting;
                if ("environment.darknessLevel" in patch) this.environment.darknessLevel = patch["environment.darknessLevel"];
                return this;
            }
        };
        scenes.set(id, scene);
        return scene;
    }
    const scene = add("road");
    globalThis.canvas = {scene};
    globalThis.game = {
        user: {isGM: true, isActiveGM: true}, scenes, settings: {get: (_id, key) => settings[key]},
        time: {components: {hour: 12, minute: 0, season: 0}, calendar: {
            seasons: {values: [{name: "Winter"}, {name: "Summer"}]}, sunrise: () => 6, sunset: () => 18
        }}
    };
    globalThis.Hooks = {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)};
    return {scene, writes, add, hooks, settings, time: game.time.components};
}

test("solar times follow the world region and season, then the custom D&D calendar", () => {
    const {settings, time} = setup();
    settings.weatherRegion = "icewindDale";
    assert.equal(solarTime().sunrise, 540);
    assert.equal(solarTime().sunset, 900);
    time.season = 1;
    assert.equal(solarTime().sunrise, 180);
    assert.equal(solarTime().sunset, 1260);
    settings.weatherRegion = "custom";
    game.time.calendar.sunrise = () => 7.5;
    assert.equal(solarTime().sunrise, 450);
    assert.equal(solarTime().sunset, 1080);
    assert.equal(solarTime({}), null);
    game.time.calendar.sunset = () => 4;
    assert.equal(solarTime(), null);
});

test("dawn and dusk are continuous, with bounded levels and an instant transition option", () => {
    const value = (minute, twilight = 60) => darknessAt({...standard, minute}, {...config, twilight});
    assert.deepEqual([330,345,360,375,390,720,1050,1065,1080,1095,1110,1439,0].map(m => value(m)),
        [.9,.78,.5,.23,.1,.1,.1,.23,.5,.78,.9,.9,.9]);
    assert.deepEqual([359,360,1079,1080].map(m => value(m, 0)), [.9,.1,.1,.9]);
    for (let m = 0; m < 1440; m++) assert.ok(value(m) >= .1 && value(m) <= .9);
    const midnight = minute => darknessAt({...standard, sunrise: 0, minute}, config);
    assert.ok(midnight(1430) > midnight(0) && midnight(0) > midnight(10));
});

test("light is opt-in per scene and a standalone change preserves forecasts, ambience and original darkness", async () => {
    const {scene, writes, add, time, hooks} = setup();
    const dungeon = add("dungeon");
    scene.flags.weatherReport = {config: {audio: true}, effect: "fog"};
    registerLighting();
    await hooks.get("ready")();
    assert.equal(lightingContext(scene).enabled, false);
    assert.equal(writes.length, 0);
    assert.ok(await setLighting(scene, config, snapshot(scene)));
    assert.equal(scene.environment.darknessLevel, .1);
    assert.equal(scene.flags.weatherLighting.original, .37);
    await hooks.get("updateWorldTime")();
    assert.equal(writes.length, 1);
    time.hour = 22;
    await hooks.get("updateWorldTime")();
    assert.equal(scene.environment.darknessLevel, .9);
    assert.equal(dungeon.environment.darknessLevel, .37);
    assert.deepEqual(writes.at(-1).patch, {"environment.darknessLevel": .9});
    time.hour = 6;
    await hooks.get("updateWorldTime")();
    assert.equal(scene.environment.darknessLevel, .5);
    assert.ok(await setLighting(scene, {...config, day: 0}, snapshot(scene)));
    assert.equal(scene.flags.weatherLighting.original, .37);
    assert.ok(await setLighting(scene, null, snapshot(scene)));
    assert.equal(scene.environment.darknessLevel, .37);
    assert.equal(lightingConfig(scene), null);
    time.hour = 15;
    await syncLighting();
    assert.equal(scene.environment.darknessLevel, .37);
    assert.equal(scene.weather, "fog");
    assert.deepEqual(scene.flags.weatherReport, {config: {audio: true}, effect: "fog"});
});

test("players, stale saves, invalid edits and a second GM clock cannot write scene lighting", async () => {
    const {scene, writes, add, time} = setup();
    assert.equal(await setLighting(scene, {...config, night: 0}, snapshot(scene)), false);
    assert.equal(await setLighting(scene, {...config, twilight: -1}, snapshot(scene)), false);
    game.user.isGM = false;
    assert.equal(await setLighting(scene, config, snapshot(scene)), false);
    game.user.isGM = true;
    canvas.scene = add("forest");
    assert.equal(await setLighting(scene, config, snapshot(scene)), false);
    canvas.scene = scene;
    const before = snapshot(scene);
    assert.ok(await setLighting(scene, config, before));
    assert.equal(await setLighting(scene, {...config, night: 70}, before), false);
    game.user.isActiveGM = false;
    time.hour = 23;
    await syncLighting();
    assert.equal(writes.length, 1);
    game.user.isActiveGM = true;
    scene.canUserModify = () => false;
    await syncLighting();
    assert.equal(writes.length, 1);
});

test("darkness locks and Planar Effects pause the clock and sync resumes without replaying missed ticks", async () => {
    const {scene, writes, hooks, time, settings} = setup();
    registerLighting();
    await setLighting(scene, config, snapshot(scene));
    scene.environment.darknessLock = true;
    time.hour = 21;
    await syncLighting();
    assert.equal(lightingContext(scene).block, "locked");
    assert.equal(writes.length, 1);
    scene.environment.darknessLock = false;
    scene.flags.planarEffects = {outerPlane: "arcadia"};
    await syncLighting();
    assert.equal(lightingContext(scene).block, "planar");
    assert.equal(writes.length, 1);
    scene.flags.planarEffects = {outerPlane: "abyss", classicRules: true, layerEffects: ["twilight"]};
    assert.equal(lightingContext(scene).block, "planar");
    settings.components.planarEffects = false;
    await hooks.get("userConnected")();
    assert.equal(writes.length, 2);
    assert.equal(scene.environment.darknessLevel, .9);
    scene.environment.darknessLock = true;
    assert.ok(await setLighting(scene, null, snapshot(scene)));
    assert.equal(scene.environment.darknessLevel, .9);
    assert.equal(lightingConfig(scene), null);
});

test("rapid time changes use the latest time and cannot undo a pending restore", async () => {
    const {scene, time, writes} = setup();
    await setLighting(scene, config, snapshot(scene));
    time.hour = 22;
    const first = syncLighting();
    time.hour = 6;
    await Promise.all([first, syncLighting(), syncLighting()]);
    assert.equal(scene.environment.darknessLevel, .5);
    assert.equal(writes.length, 2);
    time.hour = 23;
    await Promise.all([syncLighting(), setLighting(scene, null, snapshot(scene)), syncLighting()]);
    assert.equal(scene.environment.darknessLevel, .37);
    assert.equal(lightingConfig(scene), null);
});

test("localized seasons drive daylight, fractional minutes round with carry and unlit scenes skip clock work", async () => {
    const {clock} = await import("../scripts/weather-report/daylight.js");
    const {settings, add, hooks} = setup();
    settings.weatherRegion = "anauroch";
    game.time.calendar.seasons.values[0].name = "MyCalendar.Season1";
    game.i18n = {localize: key => key === "MyCalendar.Season1" ? "Зима" : key};
    assert.equal(solarTime().sunrise, 425);
    assert.equal(clock(327.5), "05:28");
    assert.equal(clock(359.5), "06:00");
    let reads = 0;
    const unlit = add("unlit");
    unlit.getFlag = () => { reads++; };
    registerLighting();
    await hooks.get("ready")();
    reads = 0;
    await hooks.get("updateWorldTime")();
    assert.equal(reads, 0);
});

test("the scene update hook does not wait on its own lighting write", async () => {
    const {scene, hooks} = setup();
    registerLighting();
    const update = scene.update.bind(scene);
    scene.update = async patch => {
        await update(patch);
        const result = hooks.get("updateScene")(scene, patch);
        assert.equal(result, undefined);
        return scene;
    };
    assert.ok(await setLighting(scene, config, snapshot(scene)));
    assert.ok(await setLighting(scene, null, snapshot(scene)));
});
