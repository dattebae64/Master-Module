import {Constants as C} from "../requests/constants.js";
import {clockUnits, dayOfDate, simpleCalendar} from "./dates.js";
import {FORMAT, VERSION, nativeToSimple, simpleDate, toSimpleNote, validateEvent, validateMoon, validateSimple} from "./transfer.js";
import {loreNotes, loreSetting} from "./lore.js";
import {settingMoons} from "./moon-presets.js";

export const setting = "masterCalendarData";
const eventFlag = "calendarEvent";
const planFlag = "calendarForecast";
const documentFlag = "flags." + C.ID + ".";
const DEFAULT = {active: null, profiles: [], moons: {}};
let cachedConfig, cachedProfile, cachedCalendar;
let index;
const planCache = new WeakMap();
let queue = Promise.resolve();

export const readSettings = () => {
    const data = game.settings.get(C.ID, setting);
    return Array.isArray(data?.profiles) && data.moons ? data : DEFAULT;
};
export const activeGM = () => game.user.isGM && (game.user.isActiveGM ?? true);
export const weatherEnabled = () => game.system.id === "dnd5e" && game.settings.get(C.ID, "components")?.weatherReport !== false;
export const calendarEnabled = () => game.settings.get(C.ID, "components")?.masterCalendar !== false;

function nativeId() {
    const system = game.system?.id ?? "foundry";
    const provider = system === "dnd5e" && game.settings.settings?.has("dnd5e.calendar") ? game.settings.get("dnd5e", "calendar") : "native";
    return system + "-" + provider;
}

export function calendarContext() {
    const settings = readSettings();
    const profile = calendarEnabled() && settings.profiles.find(item => item.id === settings.active);
    if (!profile) return {id: nativeId(), calendar: game.time.calendar, profile: null};
    if (cachedConfig !== settings || cachedProfile !== profile.id) {
        cachedConfig = settings;
        cachedProfile = profile.id;
        cachedCalendar = simpleCalendar(profile.config, profile.anchor);
    }
    return {id: profile.id, calendar: cachedCalendar, profile};
}

export function calendarTime(time = game.time.worldTime) {
    const {calendar, profile} = calendarContext();
    const components = !profile && time === game.time.worldTime ? game.time.components : calendar?.timeToComponents?.(time);
    return {calendar, worldTime: time, components};
}

export function moonsFor(context) {
    return readSettings().moons[context.id] ?? context.profile?.config.moons ?? settingMoons(context);
}

export function updateMoons(context, update) {
    return withCalendarWrite(() => {
        const saved = readSettings();
        return game.settings.set(C.ID, setting, {...saved, moons: {...saved.moons, [context.id]: update(moonsFor(context))}});
    });
}

function canSee(journal) {
    return game.user.isGM || journal.testUserPermission(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
}

function lookup() {
    const user = game.user.id;
    const gm = game.user.isGM;
    if (index?.user === user && index?.gm === gm) return index;
    index = {user, gm, events: new Map(), plans: new Map()};
    for (const journal of game.journal ?? []) {
        const flags = journal.flags?.[C.ID];
        if (!flags || !canSee(journal)) continue;
        if (flags[eventFlag]) {
            const id = flags[eventFlag].calendarId;
            if (!index.events.has(id)) index.events.set(id, []);
            index.events.get(id).push(journal);
        }
        if (game.user.isGM && flags[planFlag]) index.plans.set(flags[planFlag].key, journal);
    }
    return index;
}

export const eventsFor = id => lookup().events.get(id) ?? [];
export const eventData = journal => journal.flags[C.ID][eventFlag];

export function calendarDocumentChanged(journal, changes) {
    const ours = flags => flags?.[C.ID]?.[eventFlag] || flags?.[C.ID]?.[planFlag];
    if (!ours(journal.flags) && !ours(changes?.flags)) return false;
    index = undefined;
    planCache.delete(journal);
    return true;
}

export function invalidateIndex() { index = undefined; }

export function withCalendarWrite(task) {
    const result = queue.then(async () => {
        if (!activeGM()) throw new Error(game.i18n.localize(C.ID + ".masterCalendar.activeGM"));
        return task();
    });
    queue = result.catch(() => {});
    return result;
}

function ownership(permissions) {
    return Object.fromEntries(Object.entries(permissions ?? {}).filter(([key, value]) =>
        Number.isInteger(value) && value >= 0 && value <= 3 && (key === "default" || game.users.has(key))));
}

function entrySource(event) {
    const {title, ownership: permissions, pages, calendarId, ...metadata} = event;
    return {
        name: title,
        ownership: ownership(permissions),
        pages: pages.map(({_id, ...page}) => ({...page, ownership: ownership(page.ownership)})),
        flags: {[C.ID]: {[eventFlag]: {...metadata, calendarId}}}
    };
}

const journalClass = () => CONFIG.JournalEntry?.documentClass ?? getDocumentClass("JournalEntry");

export function createEvent(event) {
    validateEvent(event);
    return withCalendarWrite(async () => {
        const entry = await journalClass().create(entrySource(event), {renderSheet: false});
        invalidateIndex();
        return entry;
    });
}

export function saveCalendarSettings(patch) {
    return withCalendarWrite(() => game.settings.set(C.ID, setting, {...readSettings(), ...patch}));
}

function planKey(id, region, month) { return JSON.stringify([id, region, month]); }
export function planBucket({id, calendar}, time, region) {
    const {year, month} = calendar.timeToComponents(time);
    return planKey(id, region, [year, month]);
}

export function records(key) {
    if (!game.user.isGM) return {};
    const journal = lookup().plans.get(key);
    if (!journal) return {};
    const data = journal.flags[C.ID][planFlag].data;
    const cached = planCache.get(journal);
    if (cached?.data === data) return cached.parsed;
    const parsed = JSON.parse(data);
    planCache.set(journal, {data, parsed});
    return parsed;
}

export async function writeRecords(key, data) {
    if (!activeGM()) throw new Error("Active GM required");
    const journal = lookup().plans.get(key);
    const value = {key, data: JSON.stringify(data)};
    if (journal) {
        await journal.update({[documentFlag + planFlag]: value});
        planCache.delete(journal);
    } else {
        const name = game.i18n.localize(C.ID + ".masterCalendar.weatherArchive");
        await journalClass().create({name, ownership: {default: 0}, flags: {[C.ID]: {[planFlag]: value}}}, {renderSheet: false});
    }
    invalidateIndex();
}

function eventExport(journal) {
    const {name, pages, ownership} = journal.toObject();
    const data = eventData(journal);
    return {...data, id: data.id ?? journal.id, title: name, pages, ownership};
}

export function masterBackup() {
    if (!game.user.isGM) throw new Error("GM required");
    const cache = lookup();
    return {
        format: FORMAT, version: VERSION, world: game.world.id, time: game.time.worldTime,
        data: readSettings(), events: Array.from(cache.events.values()).flat().map(eventExport),
        forecasts: Array.from(cache.plans.keys(), key => ({key, records: records(key)}))
    };
}

export function simpleBackup() {
    const backup = masterBackup();
    const context = calendarContext();
    const localize = value => game.i18n.localize(value);
    const calendars = backup.data.profiles.map(profile => {
        const calendar = simpleCalendar(profile.config, profile.anchor);
        const translate = item => ({...item, name: localize(item.name), ...(item.abbreviation ? {abbreviation: localize(item.abbreviation)} : {})});
        return {...profile.config, name: localize(profile.config.name), months: profile.config.months.map(translate),
            weekdays: profile.config.weekdays.map(translate), seasons: profile.config.seasons?.map(translate) ?? [],
            currentDate: simpleDate(calendar, game.time.worldTime),
            moons: moonsFor({id: profile.id, calendar, profile}).map(translate)};
    });
    const dates = game.time.calendar;
    const nativeEvents = backup.events.filter(event => event.calendarId === nativeId());
    const offset = dates.years?.yearZero ?? 0;
    const nativeContext = {id: nativeId(), calendar: dates, profile: null};
    const genericFestivals = loreSetting(nativeContext) ? [] : dates.festivals ?? [];
    for (const [i, festival] of genericFestivals.entries()) {
        const month = festival.month - 1;
        const day = festival.day - 1;
        let year = dates.timeToComponents(backup.time).year;
        let exists = false;
        for (let attempts = 0; attempts < 400; attempts++, year++) {
            try { dayOfDate(dates, {year, month, day}); exists = true; break; }
            catch { /* An intercalary festival may only exist in a leap year. */ }
        }
        if (!exists) continue;
        const date = {year, month, day, hour: 0, minute: 0, seconds: 0};
        nativeEvents.push({id: ("festival" + String(i).padStart(8, "0")), title: localize(festival.name),
            ownership: {default: 2}, pages: [], startDate: date, endDate: date, allDay: true, repeats: 3});
    }
    if (!context.profile || nativeEvents.length || (backup.data.moons[nativeId()]?.length ?? 0)) {
        const {year} = game.time.components;
        const units = clockUnits(dates);
        const seasons = (dates.seasons?.values ?? []).map((s, i) => {
            const time = Number.isInteger(s.dayStart)
                ? dates.componentsToTime({year, day: s.dayStart})
                : dayOfDate(dates, {year, month: s.startingMonth ?? Math.max(0, (s.monthStart ?? 1) - 1), day: s.startingDay ?? 0});
            const start = dates.timeToComponents(time);
            return {id: "season-" + i, name: localize(s.name), startingMonth: start.month, startingDay: start.dayOfMonth,
                sunriseTime: dates.sunrise ? dates.sunrise(start) * units.hour : units.day / 4,
                sunsetTime: dates.sunset ? dates.sunset(start) * units.hour : units.day * 3 / 4};
        });
        const native = nativeToSimple(dates, game.time.worldTime, localize(dates.name ?? "Master Calendar"), localize, seasons);
        native.moons = moonsFor(nativeContext).map(moon => ({
            ...moon, name: localize(moon.name), firstNewMoon: {...moon.firstNewMoon, year: moon.firstNewMoon.year + offset}
        }));
        calendars.push(native);
    }
    const names = new Set();
    calendars.forEach((config, index) => {
        if (names.has(config.id)) config.id = "master-copy-" + (index + 1);
        names.add(config.id);
    });
    const notes = Object.fromEntries(calendars.map((config, index) => {
        const profile = backup.data.profiles[index];
        const events = profile ? backup.events.filter(event => event.calendarId === profile.id) : nativeEvents;
        const loreContext = profile ? {id: profile.id, calendar: simpleCalendar(profile.config, profile.anchor), profile} : nativeContext;
        const supplied = new Set(events.map(event => event.title.toLowerCase().replaceAll("’", "'")));
        const ids = new Set(events.map(event => event.id));
        const builtIn = loreNotes(loreContext, backup.time, game.i18n.lang, localize)
            .filter(event => !ids.has(event.id) && !supplied.has(event.title.toLowerCase().replaceAll("’", "'")));
        return [config.id, [...events, ...builtIn].map(event => toSimpleNote(event, config.id, profile ? 0 : offset))];
    }));
    const options = context.profile?.simpleOptions;
    return {exportVersion: 2, calendars, globalConfig: options?.globalConfig ?? {}, permissions: options?.permissions ?? {},
        notes, masterCalendar: backup};
}

export function readMaster(file) {
    if (file?.format !== FORMAT || file.version !== VERSION || !Array.isArray(file.events) || file.events.length > 10000
        || !Array.isArray(file.data?.profiles) || file.data.profiles.length > 50 || !Array.isArray(file.forecasts) || file.forecasts.length > 3000) {
        throw new Error("Invalid Master Calendar backup");
    }
    for (const {id, config, anchor} of file.data.profiles) {
        if (typeof id !== "string" || !id || !Number.isSafeInteger(anchor?.time)) throw new Error("Invalid saved calendar");
        validateSimple(config);
        const calendar = simpleCalendar(config, anchor);
        dayOfDate(calendar, anchor.date);
    }
    Object.values(file.data.moons ?? {}).forEach(moons => {
        if (!Array.isArray(moons) || moons.length > 64) throw new Error("Invalid moon list");
        moons.forEach(validateMoon);
    });
    file.events.forEach(validateEvent);
    for (const {key, records: data} of file.forecasts) {
        const ids = JSON.parse(key);
        if (!Array.isArray(ids) || ids.length !== 3 || typeof ids[0] !== "string" || typeof ids[1] !== "string"
            || !Array.isArray(ids[2]) || ids[2].length !== 2 || !ids[2].every(Number.isSafeInteger)
            || !data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid forecast");
        for (const [time, record] of Object.entries(data)) {
            if (!Number.isSafeInteger(Number(time)) || !record || !record.config || !Number.isFinite(record.result?.celsius)
                || !["none", "light", "strong"].includes(record.result.wind) || !["none", "light", "strong"].includes(record.result.precipitation)
                || !["none", "rain", "snow"].includes(record.result.form)) throw new Error("Invalid forecast day");
        }
    }
    return {...file, profiles: file.data.profiles, moons: file.data.moons ?? {}, active: file.data.active};
}

export function importCalendars(data, activate) {
    return withCalendarWrite(async () => {
        const previous = readSettings();
        const profiles = new Map(previous.profiles.map(p => [p.id, p]));
        for (const profile of data.profiles) if (!profiles.has(profile.id)) profiles.set(profile.id, profile);
        const active = activate && profiles.has(activate) ? activate : previous.active;
        const seen = new Map();
        for (const {calendarId} of data.events) {
            if (!seen.has(calendarId)) seen.set(calendarId, new Set(eventsFor(calendarId).map(journal => eventData(journal).id)));
        }
        const entries = [];
        for (const event of data.events) {
            const ids = seen.get(event.calendarId);
            if (ids.has(event.id)) continue;
            entries.push(entrySource(event));
            ids.add(event.id);
        }
        for (let i = 0; i < entries.length; i += 100) {
            await journalClass().createDocuments(entries.slice(i, i + 100), {renderSheet: false});
        }
        await game.settings.set(C.ID, setting, {
            ...previous, active, profiles: Array.from(profiles.values()), moons: {...data.moons, ...previous.moons}
        });
        invalidateIndex();
        for (const {key, records: subset} of data.forecasts ?? []) {
            const existing = records(key);
            if (Object.keys(subset).some(time => !Object.hasOwn(existing, time))) await writeRecords(key, {...subset, ...existing});
        }
        return entries.length;
    });
}
