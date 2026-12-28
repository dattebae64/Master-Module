import test from "node:test";
import assert from "node:assert/strict";
import {integrated, installZones, sendWeather, zoneInfo, zoneNormals} from "../scripts/weather-report/calendaria.js";

function setup() {
    const scene = {getFlag() { return this.override; }};
    globalThis.game = {
        modules: new Map([["calendaria", {active: true}]]), user: {isGM: true},
        scenes: {active: scene}, i18n: {localize: key => key}
    };
    const zones = [{id: "temperate", name: "Existing", brightnessMultiplier: 0.6}];
    const templates = [{id: "temperate"}, {
        id: "arctic", name: "Arctic", description: "Cold",
        temperatures: {Winter: {min: -40, max: -20}, _default: {min: -15, max: -5}},
        weather: {winter: {snow: 3, clear: 1}, default: {clear: 1}}
    }];
    const calendar = {metadata: {id: "harptos"}, seasonsArray: [{name: "Midwinter", seasonalType: "winter"}]};
    const sent = [];
    globalThis.CALENDARIA = {api: {
        getCalendarZones: () => zones, getClimateZoneTemplates: () => templates,
        getActiveCalendar: () => calendar, getActiveZone: () => zones[0],
        getWeatherPresets: async () => [{id: "snow"}, {id: "rain"}],
        createClimateZone: async zone => { zones.push(zone); return zone; },
        setWeather: async (id, options) => { sent.push({id, ...options}); return sent.at(-1); }
    }};
    return {scene, zones, sent};
}

test("WR+ adds only missing zones and translates weights to calendar-specific seasonal chances", async () => {
    const {scene, zones} = setup();
    assert.equal(await installZones(scene, "harptos"), true);
    assert.equal(await installZones(scene, "harptos"), true);
    assert.equal(zones.length, 2);
    assert.equal(zones[0].brightnessMultiplier, 0.6);
    assert.equal(zones[1].seasonOverrides.Midwinter.presets.snow.chance, 75);
    assert.equal(zoneNormals(zones[1]).winter, -30);
    assert.equal(zoneInfo(scene, "icewindDale").recommended, "arctic");
    assert.equal(zoneInfo(scene, "waterdeep").recommended, "temperate");
});

test("WR+ sends only to the active scene's assigned zone and never falls back to native scene writes", async () => {
    const {scene, sent} = setup();
    await installZones(scene, "harptos");
    const result = {wind: "strong", form: "snow", precipitation: "strong", celsius: -17};
    const send = () => sendWeather(scene, "harptos", "arctic", result, "2024");
    assert.equal(await send(), false);
    scene.override = "none";
    assert.equal(await send(), false);
    scene.override = "arctic";
    game.scenes.active = {};
    assert.equal(await send(), false);
    game.scenes.active = scene;
    assert.equal(await sendWeather(scene, "another", "arctic", result, "2014"), false);
    assert.equal(sent.length, 0);
    assert.equal(await send(), true);
    assert.deepEqual(sent[0], {id: "blizzard", zoneId: "arctic", allPeriods: false, temperature: -17,
        wind: {speed: 3, direction: null, forced: false}, precipitation: {type: "snow", intensity: 1}});
    assert.equal(await sendWeather(scene, "harptos", "arctic", {...result, precipitation: "none"}, "2014"), true);
    assert.equal(sent[1].allPeriods, true);
    assert.equal(sent[1].id, "windy");
    delete globalThis.CALENDARIA;
    assert.equal(integrated(), true);
    assert.equal(await send(), false);
});
