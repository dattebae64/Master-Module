import test from "node:test";
import assert from "node:assert/strict";
import {clockUnits, dateLabel, dayOfDate, forecastDays, lunarPhase, monthGrid, simpleCalendar, startOfDay} from "../scripts/master-calendar/dates.js";
import {occursOn, prepareEvent} from "../scripts/master-calendar/events.js";
import {settingMoons} from "../scripts/master-calendar/moon-presets.js";
import {fromComponents, nativeToSimple, newMoon, parseFile, readSimple, SIMPLE, simpleDate, toSimpleNote} from "../scripts/master-calendar/transfer.js";
import {calendarContext, calendarDocumentChanged, eventsFor, importCalendars, invalidateIndex, masterBackup, moonsFor, records,
    simpleBackup, updateMoons, withCalendarWrite, writeRecords} from "../scripts/master-calendar/store.js";
import {applyForecast, planFor, setForecast, undoForecast} from "../scripts/master-calendar/weather.js";

function fixture() {
    return {
        id: "TenDays", name: "Test Harptos", currentDate: {year: 1492, month: 6, day: 27, seconds: 18200},
        time: {hoursInDay: 20, minutesInHour: 60, secondsInMinute: 60},
        year: {firstWeekday: 0, yearZero: 1}, leapYear: {rule: "custom", customMod: 4, startingYear: 0},
        months: Array.from({length: 12}, (_, i) => ({
            name: "Month " + i, numberOfDays: [0, 3, 6, 8, 10].includes(i) ? 31 : 30,
            numberOfLeapYearDays: i === 6 ? 32 : [0, 3, 8, 10].includes(i) ? 31 : 30
        })),
        weekdays: Array.from({length: 10}, (_, i) => ({name: String(i + 1)})),
        seasons: [{name: "Spring", startingMonth: 2, startingDay: 18}, {name: "Summer", startingMonth: 7, startingDay: 0}],
        moons: [newMoon("Silver Moon", "#ffd9ad", 28.5, {year: 1492, month: 6, day: 27}, "moon1")]
    };
}

test("calendar dates round trip with custom day lengths, leap days, skips and negative time", () => {
    const config = fixture();
    const anchor = {time: 500, date: config.currentDate};
    const calendar = simpleCalendar(config, anchor);
    const {day} = clockUnits(calendar);
    const start = startOfDay(calendar, anchor.time);
    assert.deepEqual(simpleDate(calendar, anchor.time), anchor.date);
    assert.equal(monthGrid(calendar, start).length, 32);
    assert.equal(forecastDays(calendar, start, "week").length, 10);
    assert.equal(forecastDays(calendar, start, "month").length, 32);
    assert.equal(forecastDays(calendar, start, "whole").length, 32);
    const last = dayOfDate(calendar, {year: 1492, month: 6, day: 31});
    assert.equal(forecastDays(calendar, last, "month").at(-1), last + 30 * day);
    assert.equal(calendar.timeToComponents(last + day).season, 1);
    assert.equal(calendar.timeToComponents(last).season, 0);
    for (const year of [-25, -4, -1, 0, 1, 100, 400, 1491, 1492, 1496]) {
        const p = calendar.timeToComponents(dayOfDate(calendar, {year, month: 11, day: 29}));
        assert.deepEqual([p.year, p.month, p.dayOfMonth], [year, 11, 29]);
    }
    const leapOnly = {...config, months: [{name: "Festival", numberOfDays: 0, numberOfLeapYearDays: 1, intercalary: true}, ...config.months]};
    const leapAdapter = simpleCalendar(leapOnly, {time: 0, date: {year: 1491, month: 1, day: 0, seconds: 0}});
    assert.equal(monthGrid(leapAdapter, 0, -1).month, 12);
    assert.throws(() => dayOfDate(calendar, {year: 1491, month: 6, day: 31}));
});

test("lunar cycle jumps and recurring multi-day notes use the imported calendar", () => {
    const config = fixture();
    const calendar = simpleCalendar(config, {time: 0, date: config.currentDate});
    const {day} = clockUnits(calendar);
    const start = dayOfDate(calendar, config.currentDate);
    const moon = config.moons[0];
    assert.equal(lunarPhase(calendar, moon, start - 28.5 * day).index, 0);
    assert.equal(lunarPhase(calendar, moon, start + 14.25 * day).illumination, 100);
    assert.equal(lunarPhase(calendar, moon, start).full, start + 14.25 * day);
    const startDate = fromComponents(calendar, start);
    const endDate = fromComponents(calendar, start + 3 * day);
    const weekly = prepareEvent(calendar, {startDate, endDate, repeats: 1});
    assert.equal(occursOn(calendar, weekly, start + 12 * day), true);
    assert.equal(occursOn(calendar, weekly, start + 14 * day), false);
    const monthly = prepareEvent(calendar, {startDate, endDate, repeats: 2});
    const next = dayOfDate(calendar, {year: 1492, month: 7, day: 27});
    assert.equal(occursOn(calendar, monthly, next + 3 * day), true);
    assert.equal(occursOn(calendar, monthly, next + 4 * day), false);
});

const noteMeta = {calendarId: "TenDays", startDate: {year: 1492, month: 6, day: 29, hour: 5, minute: 5, seconds: 3},
    endDate: {year: 1492, month: 7, day: 0, hour: 7, minute: 0, seconds: 0}, allDay: false,
    repeats: 3, categories: ["travel"], remindUsers: ["hero"], order: 4};

test("Simple Calendar v2 round trip preserves pages, range, access, repeat, categories, rules and moons", () => {
    const config = fixture();
    const raw = {_id: "SomeOldId42", name: "Marked date", ownership: {default: 0, hero: 2},
        pages: [{name: "Journal", type: "text", text: {content: "<p>Paris</p>", format: 1}}],
        flags: {[SIMPLE]: {noteData: noteMeta}}};
    const data = readSimple({exportVersion: 2, calendars: [config], notes: {[config.id]: [raw]}}, 777);
    assert.equal(data.profiles[0].config, config);
    assert.equal(data.profiles[0].anchor.time, 777);
    assert.deepEqual(toSimpleNote(data.events[0], config.id).flags[SIMPLE].noteData, noteMeta);
    assert.deepEqual(toSimpleNote(data.events[0], config.id).pages, raw.pages);
    assert.deepEqual(data.events[0].ownership, raw.ownership);
    const adapter = simpleCalendar(config, {time: 0, date: config.currentDate});
    const native = nativeToSimple(adapter, 0, "Test native", x => x);
    assert.equal(native.leapYear.customMod, 4);
    assert.equal(native.time.hoursInDay, 20);
    assert.equal(native.months[6].numberOfLeapYearDays, 32);
    assert.throws(() => parseFile('{"__proto__":{"bad":1}}'));
    assert.throws(() => readSimple({exportVersion: 2, calendars: [{...config, weekdays: []}]}, 0));
});

function world() {
    const config = fixture();
    const calendar = simpleCalendar(config, {time: 0, date: config.currentDate});
    const data = {masterCalendarData: {active: null, profiles: [], moons: {}}, components: {}, weatherRegion: "waterdeep", rulesVersion: "legacy"};
    const journals = new Map();
    const flags = new Map();
    const events = [];
    globalThis.game = {
        world: {id: "mastertest"}, system: {id: "dnd5e"}, user: {isGM: true, isActiveGM: true}, users: new Map([["hero", {}]]),
        journal: {get: id => journals.get(id), [Symbol.iterator]: () => journals.values()},
        settings: {get: (_n, key) => data[key], set: (_n, key, value) => (data[key] = value), settings: new Map()},
        i18n: {localize: key => key}, time: {worldTime: 0, calendar, components: calendar.timeToComponents(0)}, scenes: {}
    };
    globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: {OBSERVER: 2}};
    globalThis.CONFIG = {weatherEffects: {rain: {}, snow: {}, rainStorm: {}, blizzard: {}}};
    globalThis.getDocumentClass = () => ({
        async create(source) {
            const id = String(journals.size + 1);
            const document = {...structuredClone(source), id,
                toObject: () => structuredClone(source),
                testUserPermission: () => (document.ownership?.default ?? 0) >= 2,
                async update(changes) {
                    const [, scope, key] = Object.keys(changes)[0].split(".");
                    this.flags[scope][key] = structuredClone(Object.values(changes)[0]);
                    calendarDocumentChanged(this);
                }};
            journals.set(id, document);
            calendarDocumentChanged(document);
            return document;
        },
        async createDocuments(sources) { return Promise.all(sources.map(source => getDocumentClass().create(source))); }
    });
    game.scenes.viewed = {id: "scene1", weather: "fog", canUserModify: () => true, getFlag: (_n, key) => flags.get(key),
        async update(changes) { events.push(changes); flags.set("weatherReport", changes["flags.master-module.weatherReport"]); this.weather = changes.weather; return this; }};
    invalidateIndex();
    return {calendar, config, journals, data, events};
}

test("repeat imports do not duplicate journals and the player cannot query private events or forecasts", async () => {
    const {config, journals} = world();
    const raw = {_id: "ReimportId1234", name: "Private", ownership: {default: 0}, pages: [],
        flags: {[SIMPLE]: {noteData: noteMeta}}};
    const data = readSimple({exportVersion: 2, calendars: [config], notes: {[config.id]: [raw]}}, 0);
    const id = data.profiles[0].id;
    assert.equal(await importCalendars(data, id), 1);
    assert.equal(await importCalendars(data, id), 0);
    assert.equal(journals.size, 1);
    assert.equal(calendarContext().id, id);
    assert.equal(masterBackup().events.length, 1);
    const portable = simpleBackup();
    assert.equal(portable.calendars.length, 1);
    assert.equal(readSimple(portable, 0).events.length, 1);
    const key = JSON.stringify([id, "waterdeep", [1492, 6]]);
    await withCalendarWrite(() => writeRecords(key, {0: {locked: true}}));
    game.user.isGM = false;
    invalidateIndex();
    assert.equal(eventsFor(id).length, 0);
    assert.deepEqual(records(key), {});
    await assert.rejects(importCalendars(data, id));
});

test("forecasts respect pinned dates, preserve scene weather until apply, and undo only untouched edits", async () => {
    const {calendar, events} = world();
    const context = calendarContext();
    const time = startOfDay(calendar, 0);
    const {day} = clockUnits(calendar);
    const options = {region: "waterdeep", method: "manual", temperature: -4, wind: "strong", precipitation: "snow.strong", lock: true};
    assert.equal(await setForecast(context, time, "day", options), 1);
    assert.equal(await setForecast(context, time, "week", {...options, replace: true, temperature: 9, lock: false}), 9);
    assert.equal(events.length, 0);
    assert.equal(planFor(context, time).result.celsius, -4);
    assert.equal(planFor(context, time + day).result.celsius, 9);
    assert.equal(planFor(context, time + 9 * day).result.celsius, 9);
    assert.equal(planFor(context, time + 10 * day), undefined);
    assert.equal(await applyForecast(context, time + day, game.scenes.viewed), false);
    assert.equal(await applyForecast(context, time, game.scenes.viewed), true);
    assert.equal(game.scenes.viewed.weather, "blizzard");
    assert.equal(game.scenes.viewed.getFlag("master-module", "weatherReport").original, "fog");
    assert.equal(await undoForecast(context), true);
    assert.equal(planFor(context, time + day), undefined);
    assert.equal(planFor(context, time).result.celsius, -4);
});

test("setting lore maps Harptos festivals between native and intercalary Simple Calendar dates", async () => {
    const {loreEntries, loreNotes, loreSetting} = await import("../scripts/master-calendar/lore.js");
    const config = fixture();
    const calendar = simpleCalendar(config, {time: 0, date: config.currentDate});
    const context = {id: "dnd5e-harptos", calendar, profile: null};
    assert.equal(loreSetting(context), "faerun");
    const at = (c, data) => c.timeToComponents(dayOfDate(c, data));
    const shieldmeet = {year: 1492, month: 6, day: 31};
    calendar.months.values[6].name = "Flamerule";
    calendar.findFestivalDay = parts => parts.month === 6 && parts.dayOfMonth === 31 ? {name: "Shieldmeet"} : null;
    assert.equal(dateLabel(calendar, dayOfDate(calendar, shieldmeet), x => x, true), "32 Flamerule 1492 · Shieldmeet");
    assert.equal(settingMoons(context)[0].cycleLength, 30.45);
    const nativeDates = loreEntries("faerun", calendar, at(calendar, shieldmeet));
    assert.deepEqual(nativeDates.map(event => event.id), ["shieldmeet"]);
    const election = loreNotes(context, 0, "en", k => k).find(note => note.title === "Shieldmeet");
    assert.equal(election.startDate.year, 1492);
    assert.equal(election.repeats, 3);

    const intercalary = {...config, months: config.months.flatMap((month, i) => i === 6 ? [
        {...month, numericRepresentation: 7, numberOfDays: 30, numberOfLeapYearDays: 30},
        {name: "Midsummer", numericRepresentation: -3, numberOfDays: 1, numberOfLeapYearDays: 1, intercalary: true},
        {name: "Shieldmeet", numericRepresentation: -4, numberOfDays: 0, numberOfLeapYearDays: 1, intercalary: true}
    ] : [{...month, numericRepresentation: i + 1}])};
    const converted = simpleCalendar(intercalary, {time: 0, date: config.currentDate});
    for (const [month, holiday] of [[7, "midsummer"], [8, "shieldmeet"]]) {
        assert.deepEqual(loreEntries("faerun", converted, at(converted, {year: 1492, month, day: 0})).map(event => event.id), [holiday]);
    }
    const notes = loreNotes({...context, calendar: converted}, 0, "en", k => k);
    assert.equal(notes.find(note => note.title === "Winter Solstice").startDate.month, 13);
    assert.equal(notes.find(note => note.title === "Shieldmeet").startDate.month, 8);
});

test("Khorvaire starts with twelve lunar cycles and exports the GM's saved choices", async () => {
    const {config} = world();
    const currentDate = {year: 998, month: 0, day: 0, seconds: 0};
    const calendar = simpleCalendar({...config, name: "Common Calendar of Khorvaire", currentDate, seasons: [], leapYear: {rule: "none"},
        months: config.months.map(month => ({...month, numberOfDays: 28, numberOfLeapYearDays: 28}))}, {time: 0, date: currentDate});
    game.time.calendar = calendar;
    game.time.components = calendar.timeToComponents(0);
    const context = calendarContext();
    const moons = moonsFor(context);
    assert.equal(moons.length, 12);
    const [zarantyr] = moons;
    assert.equal(zarantyr.cycleLength, 77);
    assert.equal(zarantyr.ascendantMonth, 0);
    const phase = lunarPhase(calendar, zarantyr, 0);
    assert.equal(lunarPhase(calendar, zarantyr, phase.new).illumination, 0);
    assert.equal(lunarPhase(calendar, zarantyr, phase.full).illumination, 100);

    await updateMoons(context, list => list.slice(0, 1));
    let [profile] = readSimple(simpleBackup(), 0).profiles;
    assert.deepEqual(profile.config.moons.map(moon => moon.id), [zarantyr.id]);
    await updateMoons(context, () => []);
    [profile] = readSimple(simpleBackup(), 0).profiles;
    assert.deepEqual(moonsFor({...context, id: profile.id, profile}), []);
});

test("Khorvaire observances span dates and historical anniversaries begin after the event", async () => {
    const {loreEntries, loreChronicle, loreSetting} = await import("../scripts/master-calendar/lore.js");
    const calendar = {years: {yearZero: 998}};
    assert.equal(loreSetting({id: "dnd5e-khorvaire", calendar}), "eberron");
    const entries = (year, month, day) => loreEntries("eberron", calendar, {year: year - 998, month: month - 1, dayOfMonth: day - 1}).map(e => e.id);
    assert.deepEqual(entries(993, 2, 20), []);
    assert.deepEqual(entries(994, 2, 20), ["day-of-mourning"]);
    assert.deepEqual(entries(998, 2, 20), ["mourning"]);
    assert.deepEqual(entries(996, 11, 11), ["treaty-signed"]);
    assert.deepEqual(entries(998, 10, 18), ["wildnight"]);
    assert.deepEqual(entries(998, 10, 19), ["wildnight"]);
    assert.deepEqual(entries(998, 10, 20), []);
    assert.deepEqual(entries(998, 12, 28), ["long-shadows"]);
    assert.equal(loreChronicle("eberron", calendar, {year: -4, month: 1, dayOfMonth: 18}, false).some(e => e.id === "day-of-mourning"), false);
});

test("Planescape profile anchors at world time and exports the last day of the 364-day year", async () => {
    const {planescapeProfile, loreEntries, loreNotes, loreSetting} = await import("../scripts/master-calendar/lore.js");
    const profile = planescapeProfile(99, 3600);
    const calendar = simpleCalendar(profile.config, profile.anchor);
    const context = {id: profile.id, calendar, profile};
    const setting = loreSetting(context);
    const end = dayOfDate(calendar, {year: 1, month: 12, day: 27});
    assert.equal(setting, "sigil");
    assert.equal(calendar.months.values.length, 13);
    assert.equal(clockUnits(calendar).day, 86400);
    assert.deepEqual(simpleDate(calendar, 99), profile.anchor.date);
    const start = startOfDay(calendar, 99);
    assert.equal(end - start, 363 * 86400);
    assert.equal(monthGrid(calendar, end, 1).year, 2);
    assert.equal(calendar.timeToComponents(end + 86400).dayOfWeek, 0);
    assert.deepEqual(loreEntries(setting, calendar, calendar.timeToComponents(end)).map(event => event.id), ["grace"]);
    assert.equal(loreNotes(context, 99, "en", x => x).find(note => note.title === "Day of Grace").startDate.month, 12);
});
