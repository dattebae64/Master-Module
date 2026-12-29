import test from "node:test";
import assert from "node:assert/strict";
import {installZone, regionFor, zoneInfo} from "../scripts/weather-report/calendaria.js";

import {risks} from "../scripts/planar-effects/weather-rules.js";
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

    globalThis.CALENDARIA = {api: {
        getCalendarZones: () => zones, getClimateZoneTemplates: () => templates,
        getActiveCalendar: () => calendar, getActiveZone: () => zones[0],
        getWeatherPresets: async () => [{id: "snow"}, {id: "rain"}],
        createClimateZone: async zone => { zones.push(zone); return zone; }
    }};
    return {scene, zones, templates};
}

test("Calendaria+ adds only missing zones and translates weights to calendar-specific seasonal chances", async () => {
    const {scene, zones} = setup();
    assert.equal(await installZone(scene, "harptos", "arctic"), true);
    assert.equal(await installZone(scene, "harptos", "arctic"), true);
    assert.equal(zones.length, 2);
    assert.equal(zones[0].brightnessMultiplier, 0.6);
    assert.equal(zones[1].seasonOverrides.Midwinter.presets.snow.chance, 75);
    assert.equal(zones[1].temperatures.Midwinter.min, -40);
    scene.override = "none";
    assert.equal(zoneInfo(scene).active, undefined);
    scene.override = "arctic";
    assert.equal(zoneInfo(scene).active, "arctic");
    delete globalThis.CALENDARIA;

    assert.equal(zoneInfo(scene).active, undefined);
});

test("Regional zones vary independently and never replace an edited zone", async () => {
    const {scene, zones, templates} = setup();
    Object.assign(templates[0], {...templates[1], id:"temperate", name:"Temperate"});
    assert.equal(await installZone(scene, "other", "wr-waterdeep"), false);
    assert.equal(zones.length, 1);
    await installZone(scene, "harptos", "wr-waterdeep");
    assert.equal(zones.length, 2);
    await installZone(scene, "harptos", "wr-cormyr");
    const coast = zones.find(z => regionFor(z) === "waterdeep");
    const inland = zones.find(z => regionFor(z) === "cormyr");
    assert.notEqual(coast.id, inland.id);
    assert.notDeepEqual(coast.windDirections, inland.windDirections);
    assert.notDeepEqual(coast.temperatures, inland.temperatures);
    assert.notEqual(coast.seasonOverrides.Midwinter.presets.snow.chance,
        inland.seasonOverrides.Midwinter.presets.snow.chance);
    coast.name = "My coast";
    await installZone(scene, "harptos", "wr-waterdeep");
    assert.equal(zones.filter(z => regionFor(z) === "waterdeep").length, 1);
    assert.equal(coast.name, "My coast");
});


test("Weather Effects flags strong wind, heavy rain and extreme exposure", () => {
    assert.deepEqual(risks({temperature:-18,wind:{speed:3},precipitation:{intensity:1}}),["wind","precipitation","cold"]);
    assert.deepEqual(risks({temperature:38}),["heat"]);
    assert.deepEqual(risks({temperature:10,wind:{speed:2}}),[]);
});
test("Calendaria+ journey does not change atmosphere, and cancelled edits leave settings intact", async () => {
    const {applyProfile} = await import("../scripts/calendar-profiles.js");
    const values = {autoGenerateWeather:false,forecastDays:30,darknessSync:false};
    let approved = false;
    globalThis.game = {user:{isGM:true},i18n:{localize:k=>k},settings:{
        settings:new Map(Object.keys(values).map(k=>["calendaria."+k,{name:k}])),
        get:(_,k)=>values[k],set:async(_,k,v)=>{values[k]=v;}
    }};
    globalThis.document = {createElement:()=>({append(){}})};
    globalThis.ui = {notifications:{info(){}}};
    globalThis.foundry = {applications:{api:{DialogV2:{confirm:async()=>approved}}}};
    await applyProfile("journey");
    assert.equal(values.forecastDays,30);
    approved=true;
    await applyProfile("journey");
    assert.deepEqual(values,{autoGenerateWeather:true,forecastDays:7,darknessSync:false});
});
