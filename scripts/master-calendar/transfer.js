import {clockUnits, dayOfDate, secondsOf, simpleCalendar} from "./dates.js";

export const SIMPLE = "foundryvtt-simple-calendar";
export const FORMAT = "master-calendar";
export const VERSION = 1;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const validId = value => typeof value === "string" && idPattern.test(value) && !["constructor", "prototype", "__proto__"].includes(value);
const array = (value, max) => Array.isArray(value) && value.length <= max;
const text = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const check = (condition, message) => { if (!condition) throw new Error(message); };

export function parseFile(string) {
    return JSON.parse(string, (key, value) => {
        if (["__proto__", "prototype", "constructor"].includes(key)) throw new Error("Invalid JSON key");
        return value;
    });
}

export function validDate(date) {
    return integer(date?.year, -1_000_000, 1_000_000) && integer(date.month, 0, 199) && integer(date.day, 0, 731);
}

export function validateMoon(moon) {
    const date = moon?.firstNewMoon;
    const reference = integer(date?.month, -1, 199) && validDate({...date, month: Math.max(0, date.month)});
    check(validId(moon?.id) && text(moon.name, 120) && number(moon.cycleLength, 0.01, 100000) && reference
        && /^#[0-9a-f]{6}$/i.test(moon.color), "Invalid moon");
    check(moon.cycleDayAdjust == null || number(moon.cycleDayAdjust, -100000, 100000), "Invalid moon offset");
    if (moon.phases != null) {
        check(array(moon.phases, 64) && moon.phases.every(phase => text(phase.name, 120) && number(phase.length, 0, 100000)), "Invalid moon phases");
    }
    const reset = moon.firstNewMoon;
    check(reset.yearReset !== "x-years" || integer(reset.yearX, 1, 100000), "Invalid moon reset");
    return moon;
}

export function validateSimple(config) {
    check(validId(config?.id) && text(config.name, 160), "Invalid Simple Calendar name or ID");
    check(array(config.months, 200) && config.months.length && config.months.every(m =>
        text(m?.name, 120) && integer(m.numberOfDays, 0, 732) && integer(m.numberOfLeapYearDays ?? m.numberOfDays, 0, 732)), "Invalid months");
    check(config.months.some(m => m.numberOfDays > 0) && config.months.some(m => (m.numberOfLeapYearDays ?? m.numberOfDays) > 0), "Empty calendar year");
    check(array(config.weekdays, 60) && config.weekdays.length && config.weekdays.every(d => text(d?.name, 120)), "Invalid weekdays");
    const {hoursInDay, minutesInHour, secondsInMinute} = config.time ?? {};
    check([hoursInDay, minutesInHour, secondsInMinute].every(value => integer(value, 1, 1440)), "Invalid calendar clock");
    const rule = config.leapYear;
    check(!rule || (["none", "gregorian", "custom"].includes(rule.rule)
        && (rule.startingYear == null || integer(rule.startingYear, -1000000, 1000000))
        && (rule.rule !== "custom" || integer(rule.customMod, 1, 100000))), "Invalid leap year rule");
    check(config.year?.firstWeekday == null || integer(config.year.firstWeekday, 0, config.weekdays.length - 1), "Invalid first weekday");
    check(config.year?.yearZero == null || integer(config.year.yearZero, -1000000, 1000000), "Invalid year zero");
    check(config.seasons == null || array(config.seasons, 200) && config.seasons.every(s =>
        text(s.name, 120) && integer(s.startingMonth, 0, config.months.length - 1) && integer(s.startingDay, 0, 731)), "Invalid seasons");
    check(config.moons == null || array(config.moons, 64), "Invalid moon list");
    for (const moon of config.moons ?? []) validateMoon(moon);
    check(validDate(config.currentDate) && integer(config.currentDate.seconds, 0, hoursInDay * minutesInHour * secondsInMinute - 1), "Invalid current date");
    const adapter = simpleCalendar(config, {date: config.currentDate, time: 0});
    dayOfDate(adapter, config.currentDate);
    return config;
}

function legacyCalendar(file) {
    const shift = date => ({...date, month: date.month - 1, day: date.day - 1});
    return {
        id: "default", name: "Simple Calendar", currentDate: shift(file.currentDate),
        general: file.generalSettings, leapYear: file.leapYearSettings,
        months: file.monthSettings, weekdays: file.weekdaySettings, year: file.yearSettings, time: file.timeSettings,
        noteCategories: file.noteCategories,
        moons: (file.moonSettings ?? []).map((moon, i) => ({...moon, id: moon.id ?? ("moon-" + i),
            firstNewMoon: shift(moon.firstNewMoon)})),
        seasons: (file.seasonSettings ?? []).map(s => ({...s, startingMonth: s.startingMonth - 1, startingDay: s.startingDay - 1}))
    };
}

function notePage(page) {
    return Object.fromEntries(["name", "type", "title", "sort", "text", "src", "image", "video", "system", "category", "ownership"]
        .filter(key => Object.hasOwn(page, key)).map(key => [key, page[key]]));
}

export function validateEvent(event) {
    check(validId(event?.id) && validId(event.calendarId) && text(event.title, 220) && validDate(event.startDate)
        && validDate(event.endDate) && integer(event.repeats, 0, 3) && array(event.pages, 250), "Invalid event");
    for (const page of event.pages) check(page && typeof page === "object" && text(page.name, 220), "Invalid journal page");
    return event;
}

function fromSimpleNote(journal, calendarId, index) {
    const data = journal.flags?.[SIMPLE]?.noteData;
    check(data, "Simple Calendar note is missing its calendar data");
    return validateEvent({
        id: validId(journal._id) ? journal._id : "note-" + (index + 1), calendarId, title: journal.name,
        startDate: data.startDate, endDate: data.endDate ?? data.startDate,
        allDay: !!data.allDay, repeats: data.repeats ?? 0, ownership: journal.ownership ?? {default: 0},
        pages: (journal.pages ?? []).map(notePage), simple: data
    });
}

export function readSimple(file, time) {
    const calendars = file.exportVersion === 2 ? file.calendars : file.exportVersion == null && file.monthSettings ? [legacyCalendar(file)] : null;
    check(array(calendars, 50) && calendars.length > 0, "Expected a Simple Calendar export with calendars (v2 or v1 configuration)");
    check(new Set(calendars.map(c => c?.id)).size === calendars.length, "Duplicate calendar ID");
    const profiles = calendars.map(data => {
        const id = "sc-" + data.id;
        validateSimple(data);
        check(validId(id), "Simple Calendar ID is too long");
        return {id, config: data, anchor: {time, date: data.currentDate}, simpleOptions: {
            globalConfig: file.globalConfig ?? {}, permissions: file.permissions ?? {}
        }};
    });
    const events = profiles.flatMap(profile => {
        const notes = Object.hasOwn(file.notes ?? {}, profile.config.id) ? file.notes[profile.config.id] : [];
        check(array(notes, 10000), "Invalid Simple Calendar notes");
        return notes.map((note, i) => fromSimpleNote(note, profile.id, i));
    });
    const extra = file.masterCalendar?.format === FORMAT && file.masterCalendar.version === VERSION ? file.masterCalendar : null;
    return {profiles, events, extra};
}

export function fromComponents(calendar, time) {
    const p = calendar.timeToComponents(time);
    return {year: p.year, month: p.month, day: p.dayOfMonth, hour: p.hour, minute: p.minute, seconds: p.second};
}

export function simpleDate(calendar, time, yearOffset = 0) {
    const date = fromComponents(calendar, time);
    return {year: date.year + yearOffset, month: date.month, day: date.day, seconds: secondsOf(date, clockUnits(calendar))};
}

export function nativeToSimple(calendar, time, name, localize, monthsToSeasons = []) {
    const yearOffset = calendar.years?.yearZero ?? 0;
    const dates = clockUnits(calendar);
    const leapYears = Array.from({length: 401}, (_, y) => y).filter(y => calendar.isLeapYear(y));
    let rule = "none", customMod = 0, startingYear = 0;
    if (leapYears.length > 1) {
        customMod = leapYears[1] - leapYears[0];
        startingYear = yearOffset + leapYears[0];
        rule = leapYears.every((y, i) => !i || y - leapYears[i - 1] === customMod) ? "custom" : "gregorian";
        if (rule === "gregorian") {
            const offset = Array.from({length: 400}, (_, i) => i).find(offset => {
                const expected = Array.from({length: 401}, (_, y) => y).filter(y => {
                    const value = y - offset;
                    return value % 4 === 0 && (value % 100 !== 0 || value % 400 === 0);
                });
                return expected.length === leapYears.length && expected.every((y, i) => y === leapYears[i]);
            });
            check(offset != null, "Calendar uses a leap rule Simple Calendar cannot represent");
            startingYear = yearOffset + offset;
        }
    } else if (leapYears.length === 1) {
        customMod = calendar.years?.leapYear?.leapInterval;
        check(integer(customMod, 1, 100000), "Calendar uses a leap rule Simple Calendar cannot represent");
        startingYear = yearOffset + leapYears[0];
        rule = "custom";
    }
    const months = calendar.months.values.map((m, i) => ({
        id: "month-" + i, name: localize(m.name), abbreviation: localize(m.abbreviation ?? m.name),
        numericRepresentation: i + 1, numericRepresentationOffset: 0, numberOfDays: m.days,
        numberOfLeapYearDays: m.leapDays ?? m.days, intercalary: false, intercalaryInclude: true, startingWeekday: null
    }));
    return validateSimple({
        id: "master-native", name, currentDate: simpleDate(calendar, time, yearOffset),
        general: {gameWorldTimeIntegration: "none"}, months,
        weekdays: calendar.days.values.map((d, i) => ({id: "weekday-" + i, name: localize(d.name), abbreviation: localize(d.abbreviation ?? d.name), numericRepresentation: i + 1})),
        year: {yearZero: yearOffset, firstWeekday: calendar.years?.firstWeekday ?? 0, numericRepresentation: calendar.timeToComponents(time).year + yearOffset},
        leapYear: {rule, customMod, startingYear},
        time: {hoursInDay: dates.hoursPerDay, minutesInHour: dates.minutesPerHour, secondsInMinute: dates.secondsPerMinute,
            gameTimeRatio: 1, updateFrequency: 1}, seasons: monthsToSeasons, moons: [], noteCategories: []
    });
}

export function toSimpleNote(event, target, yearOffset = 0) {
    const shift = date => ({...date, year: date.year + yearOffset});
    return {
        _id: event.sourceId ?? event.id, name: event.title, ownership: event.ownership,
        pages: event.pages.map(notePage),
        flags: {
            core: {sheetClass: SIMPLE + ".NoteSheet"},
            [SIMPLE]: {noteData: {...event.simple, calendarId: target, startDate: shift(event.startDate),
                endDate: shift(event.endDate), allDay: event.allDay, repeats: event.repeats, order: event.simple?.order ?? 0,
                categories: event.simple?.categories ?? [], remindUsers: event.simple?.remindUsers ?? []}}
        }
    };
}

export function newMoon(name, color, cycleLength, date, id) {
    const icons = ["new", "waxing-crescent", "first-quarter", "waxing-gibbous", "full", "waning-gibbous", "last-quarter", "waning-crescent"];
    return validateMoon({id, name, color, cycleLength, firstNewMoon: {...date, yearReset: "none", yearX: 0}, cycleDayAdjust: 0,
        phases: icons.map((icon, index) => ({icon, name: "phase-" + index, length: cycleLength / 8, singleDay: false}))});
}
