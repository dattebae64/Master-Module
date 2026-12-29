import test from "node:test";
import assert from "node:assert/strict";
import {integrated, installZones, regionFor, zoneInfo} from "../scripts/weather-report/calendaria.js";

import {calculate, dates, rollDay} from "../scripts/weather-report/plan.js";
import {fillFields} from "../scripts/weather-report/panel.js";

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

test("WR+ adds only missing zones and translates weights to calendar-specific seasonal chances", async () => {
    const {scene, zones} = setup();
    assert.equal(await installZones(scene, "harptos"), true);
    assert.equal(await installZones(scene, "harptos"), true);
    assert.equal(zones.length, 2);
    assert.equal(zones[0].brightnessMultiplier, 0.6);
    assert.equal(zones[1].seasonOverrides.Midwinter.presets.snow.chance, 75);
    assert.equal(zones[1].temperatures.Midwinter.min, -40);
    scene.override = "none";
    assert.equal(zoneInfo(scene).active, undefined);
    scene.override = "arctic";
    assert.equal(zoneInfo(scene).active, "arctic");
    delete globalThis.CALENDARIA;
    assert.equal(integrated(), true);
    assert.equal(zoneInfo(scene).active, undefined);
});

test("Regional zones vary independently and never replace an edited zone", async () => {
    const {scene, zones, templates} = setup();
    Object.assign(templates[0], {...templates[1], id:"temperate", name:"Temperate"});
    assert.equal(await installZones(scene, "other", true), false);
    assert.equal(zones.length, 1);
    await installZones(scene, "harptos", true);
    const coast = zones.find(z => regionFor(z) === "waterdeep");
    const inland = zones.find(z => regionFor(z) === "cormyr");
    assert.notEqual(coast.id, inland.id);
    assert.notDeepEqual(coast.windDirections, inland.windDirections);
    assert.notDeepEqual(coast.temperatures, inland.temperatures);
    assert.notEqual(coast.seasonOverrides.Midwinter.presets.snow.chance,
        inland.seasonOverrides.Midwinter.presets.snow.chance);
    coast.name = "My coast";
    await installZones(scene, "harptos", true);
    assert.equal(zones.filter(z => regionFor(z) === "waterdeep").length, 1);
    assert.equal(coast.name, "My coast");
});

test("WR+ uses the active calendar's tenday, month length, clock and year rollover", () => {
    const calendar = {
        days: {hoursPerDay: 20}, daysInWeek: 10, getDaysInMonth: () => 31,
        timeToComponents(time) {
            const day = Math.floor(time / 72000);
            return {year: 10 + Math.floor(day / 31), month: 0, dayOfMonth: day % 31};
        }
    };
    const now = 30 * 72000 + 45;
    assert.equal(dates(calendar, now, "week").length, 10);
    const month = dates(calendar, now, "month");
    assert.equal(month.length, 31);
    assert.deepEqual(month[1], {year: 11, month: 0, dayOfMonth: 0});
});

test("RAW preserves dice while Enhanced uses seasonal weights, zone limits and wind across north", async () => {
    const inputs = {zone: {
        windDirections:{NNE:100}, windSpeedRange:{min:0,max:3},
        seasonOverrides:{Winter:{temperatures:{min:-5,max:5},presets:{snow:{id:"snow",chance:100}}}}
    }, season:{name:"Winter"}, inertia:0.5, previous:{temperature:-2,wind:{speed:3,direction:337.5}},
    dice:{temperature:20,d4:4,wind:20,direction:1,precipitation:16}};
    const raw = calculate({...inputs, mode:"raw"});
    assert.equal(raw.temperature, 22);
    assert.equal(raw.wind.direction, 0);
    assert.equal(raw.precipitation.intensity, 0.3);
    const enhanced = calculate({...inputs, mode:"enhanced"});
    assert.equal(enhanced.temperature, 5);
    assert.equal(enhanced.wind.direction, 0);
    assert.equal(enhanced.wind.speed, 3);
    assert.equal(enhanced.precipitation.intensity, 1);
    const calls = [];
    const dice = await rollDay("enhanced", inputs.dice, "direction", formula => { calls.push(formula); return 42; });
    assert.deepEqual(calls, ["1d100"]);
    assert.deepEqual(dice, {...inputs.dice, direction:42});
});

test("The picker only stages the native form and respects its units, intensity and compass", () => {
    const fields = Object.fromEntries(["customTemp","windSpeed","windDirectionCompass","precipType","precipIntensity"]
        .map(name => [name,{name,dispatchEvent:event => assert.equal(event.type,"change")}]));
    const root = {querySelector:selector => fields[selector.split('"')[1]]};
    const day = {temperature:10, wind:{speed:4,direction:22.5}, precipitation:{type:"sleet",intensity:1}};
    assert.equal(fillFields(root, day, true), true);
    assert.deepEqual(Object.values(fields).map(f => f.value),[50,4,22.5,"sleet",1]);
    delete fields.windSpeed;
    assert.equal(fillFields(root, day, false), false);
    assert.equal(fields.customTemp.value,50);
});

test("Only the active GM applies today's plan after history settles, rolls missing days and yields to Calendaria", async () => {
    const {applyDay, planSlot, setAutomation, automation, registerAutomation} =
        await import("../scripts/weather-report/automation.js");
    const {zones} = setup();
    const hooks = {};
    globalThis.Hooks = {on: (name, action) => { hooks[name] = action; }};
    const data = {autoGenerateWeather:true, weatherPlans:{plans:[]}};
    game.settings = {
        register: (_, k, opt) => { data[k] = opt.default; },
        get: (_, k) => data[k], set: async (_, k, v) => { data[k] = v; }
    };
    registerAutomation();
    assert.equal(automation(), "native");
    await setAutomation("enhanced");
    assert.equal(data.autoGenerateWeather, false);
    const api = CALENDARIA.api, calendar = api.getActiveCalendar();
    const date = {year:2, month:1, dayOfMonth:3};
    game.time = {worldTime:3};
    calendar.years = {yearZero:100};
    calendar.timeToComponents = n => ({...date, dayOfMonth:n});
    calendar.getCurrentSeason = () => ({name:"Winter"});
    const event = {calendar, previous:{...date,year:102,dayOfMonth:2}, current:{...date,year:102}};
    const log = [];
    CALENDARIA.managers = {WeatherManager:{whenDayChangeSettled: async () => log.push("history")}};
    let previous;
    api.getCurrentWeather = () => previous;
    api.setWeather = async (id, opts) => {
        log.push([id,opts.zoneId,opts.temperature,opts.allPeriods]);
        previous = {id, setAt:game.time.worldTime};
        return previous;
    };
    zones.push({id:"other"});
    const slot = planSlot("harptos","temperate","enhanced","2024");
    data.weatherPlans.plans.push({slot, rows:[{date,preset:"rain",temperature:9,wind:{speed:1,direction:45},
        precipitation:{type:"rain",intensity:1}}]});
    let rolls = 0;
    const roll = () => { rolls++; return 1; };
    await applyDay(event,roll);
    assert.deepEqual(log,[]);
    game.user.isActiveGM = true;
    await applyDay(event,roll);
    assert.deepEqual(log,["history",["rain","temperate",9,true]]);
    assert.equal(rolls,0);
    await applyDay(event,roll);
    assert.equal(log.length,3);
    game.time.worldTime = 4;
    event.current.dayOfMonth = 4;
    await applyDay(event,roll);
    assert.equal(rolls,4);
    assert.equal(log.at(-1)[0],"clear");
    data.autoGenerateWeather = true;
    hooks.updateSetting({key:"calendaria.autoGenerateWeather"});
    await applyDay(event,roll);
    assert.equal(automation(),"native");
    await setAutomation("manual");
    assert.equal(data.autoGenerateWeather,false);
    await applyDay(event,roll);
    assert.equal(log.length,5);
});

test("Chult Enhanced checks tropical storms on heavy rain only, without modifying RAW", async () => {
    const input = {region:"chult", zone:{}, mode:"enhanced", season:{name:"Summer"},
        dice:{temperature:1,wind:2,precipitation:19,direction:1}};
    const results = [1,2,3,4].map(storm => calculate({...input,dice:{...input.dice,storm}}).preset);
    assert.deepEqual(results,["hurricane","monsoon","monsoon","monsoon"]);
    assert.equal(calculate({...input,mode:"raw"}).preset,"rain");
    assert.equal(calculate({...input,dice:{...input.dice,storm:1,precipitation:1}}).preset,"clear");
});

test("Quick profiles show changes before switching generators and preserve unrelated settings", async () => {
    const {applyProfile} = await import("../scripts/calendar-profiles.js");
    const values = {autoGenerateWeather:true, weatherAutomation:"manual", forecastDays:7, untouched:42};
    let approved = false;
    globalThis.game = {user:{isGM:true},i18n:{localize:k=>k},settings:{
        settings:new Map([["master-module.weatherAutomation",{}],["calendaria.forecastDays",{name:"days"}]]),
        get:(_,k)=>values[k],set:async(_,k,v)=>{values[k]=v;}
    }};
    globalThis.document = {createElement:()=>({append(){}})};
    globalThis.ui = {notifications:{info(){}}};
    globalThis.foundry = {applications:{api:{DialogV2:{confirm:async()=>approved}}}};
    await applyProfile("travel");
    assert.equal(values.forecastDays,7);
    approved=true;
    await applyProfile("travel");
    assert.equal(values.forecastDays,30);
    assert.equal(values.autoGenerateWeather,false);
    assert.equal(values.weatherAutomation,"enhanced");
    await applyProfile("living");
    assert.equal(values.autoGenerateWeather,true);
    await applyProfile("quiet");
    assert.equal(values.autoGenerateWeather,false);
    assert.equal(values.weatherAutomation,"manual");
    assert.equal(values.untouched,42);
});
