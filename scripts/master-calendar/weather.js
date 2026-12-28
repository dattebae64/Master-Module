import {Constants as C} from "../requests/constants.js";
import {worldRegion} from "../weather-report/daylight.js";
import {calendarDay, chaosWeather, forecast, manualWeather, preferences, rollWeather, visualEffect, winds, precipitationTypes} from "../weather-report/weather.js";
import {forecastDays, startOfDay} from "./dates.js";
import {activeGM, calendarContext, calendarTime, planBucket, records, weatherEnabled, withCalendarWrite, writeRecords} from "./store.js";

export const regionNow = () => worldRegion() ?? "custom";
export const sceneNow = () => globalThis.canvas?.scene ?? game.scenes.viewed;
export const sceneWeather = scene => scene?.getFlag(C.ID, "weatherReport") ?? scene?.getFlag(C.ID, "masterWeather");
export const planFor = (context, time, region = regionNow()) => records(planBucket(context, time, region))[startOfDay(context.calendar, time)];
const localize = key => game.i18n.localize(key);
const dayData = (context, time) => calendarDay({calendar: context.calendar, worldTime: time}, localize);
let lastChange = [];

export const canUndoForecast = context => lastChange.some(item => item.id === context.id && item.region === regionNow());

export function weatherConfig(scene = sceneNow(), region = regionNow()) {
    return {...preferences(sceneWeather(scene)?.config, game.settings.get("dnd5e", "rulesVersion") === "legacy"), region};
}

export function previewRange(context, start, span, replace, region) {
    const all = forecastDays(context.calendar, start, span);
    const locked = all.filter(time => planFor(context, time, region)?.locked).length;
    const days = all.filter(time => {
        const saved = planFor(context, time, region);
        return !saved || replace && !saved.locked;
    });
    return {all, days, locked};
}

export function setForecast(context, start, span, {region, method, replace, edit = false, temperature, wind, precipitation, lock = false}) {
    return withCalendarWrite(async () => {
        if (!weatherEnabled() || calendarContext().id !== context.id) throw new Error("Calendar or weather configuration changed");
        const config = weatherConfig(sceneNow(), region);
        const range = previewRange(context, start, span, replace, region);
        const all = range.all;
        const days = edit && span === "day" ? all : range.days;
        if (!days.length) return 0;
        const buckets = new Map();
        const stage = method === "stage" && config.edition === "2024";
        const manual = method === "manual";
        const stageDice = stage && config.region !== "chaos" ? await rollWeather() : null;
        const stageConditions = stage && config.region === "chaos" ? await chaosWeather() : null;
        for (const time of days) {
            if (!activeGM()) throw new Error("Active GM changed");
            const key = planBucket(context, time, region);
            if (!buckets.has(key)) buckets.set(key, {...records(key)});
            const dice = stage ? stageDice : manual || config.region === "chaos" ? null : await rollWeather();
            let conditions = stageConditions;
            if (manual) {
                if (!winds.includes(wind) || !precipitationTypes.includes(precipitation)) throw new Error("Invalid weather");
                conditions = manualWeather(temperature, wind, precipitation);
            } else if (config.region === "chaos" && !stage) {
                conditions = await chaosWeather();
            }
            const result = forecast(config, dayData(context, stage ? all[0] : time), dice, conditions);
            buckets.get(key)[time] = {config, dice, conditions, result, locked: lock};
        }
        lastChange = [];
        for (const [key, updated] of buckets) {
            const before = records(key);
            await writeRecords(key, updated);
            lastChange.push({key, before, saved: JSON.stringify(updated), id: context.id, region});
        }
        return days.length;
    });
}

export function undoForecast(context) {
    return withCalendarWrite(async () => {
        const changes = lastChange.filter(item => item.id === context.id && item.region === regionNow());
        if (changes.some(item => JSON.stringify(records(item.key)) !== item.saved)) return false;
        for (const item of changes) {
            await writeRecords(item.key, item.before);
            lastChange = lastChange.filter(change => change !== item);
        }
        return changes.length > 0;
    });
}

export async function writeSceneWeather(scene, next) {
    const effect = next.effect ?? next.originalEffect;
    if (typeof effect !== "string" || effect && !CONFIG.weatherEffects[effect]) return false;
    const {originalEffect, ...data} = next;
    const updated = await scene.update({weather: effect, ["flags." + C.ID + ".weatherReport"]: data});
    return Boolean(updated && scene.weather === effect);
}

export function applyForecast(context, time, scene, {automatic = false} = {}) {
    return withCalendarWrite(async () => {
        if (!weatherEnabled() || !scene || scene.id !== sceneNow()?.id || !scene.canUserModify(game.user, "update")) return false;
        const actual = calendarContext();
        const today = startOfDay(actual.calendar, game.time.worldTime);
        if (actual.id !== context.id || today !== time) return false;
        const old = sceneWeather(scene);
        if (automatic && old?.effect != null && scene.weather !== old.effect) return false;
        const entry = planFor(actual, today);
        if (!entry) return false;
        const effect = visualEffect(entry.result, CONFIG.weatherEffects);
        const day = calendarDay(calendarTime(), localize).day;
        if (effect == null || automatic && old?.day === day && old.effect === effect && scene.weather === effect) return false;
        const original = typeof old?.original === "string" && old.effect === scene.weather ? old.original : scene.weather ?? "";
        return writeSceneWeather(scene, {
            weatherTable: 2, config: entry.config, dice: entry.dice,
            conditions: entry.conditions ?? {mode: "planned", celsius: entry.result.celsius, form: entry.result.form,
                wind: entry.result.wind, precipitation: entry.result.precipitation},
            day, effect, original
        });
    });
}

let lastDate;
export function syncForecast() {
    if (!activeGM() || !weatherEnabled()) return;
    const context = calendarContext();
    if (!context.calendar) return;
    const time = startOfDay(context.calendar, game.time.worldTime);
    const scene = sceneNow();
    const key = JSON.stringify([context.id, time, scene?.id, regionNow()]);
    if (key === lastDate) return;
    lastDate = key;
    if (scene?.getFlag(C.ID, "calendarAutoWeather") === true) {
        applyForecast(context, time, scene, {automatic: true}).catch(error => console.warn(C.ID + " | Master Calendar", error));
    }
}
