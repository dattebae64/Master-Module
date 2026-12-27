import {regions} from "./regions.js";

// Illustrative normals in °C, adjustable per scene. The DMG specifies deviations, not local temperatures.
export const climates = {
    temperate: {winter: -4, spring: 11, summer: 23, autumn: 10, other: 12},
    cold: {winter: -22, spring: -5, summer: 9, autumn: -4, other: -6},
    tropical: {winter: 25, spring: 28, summer: 30, autumn: 27, other: 28},
    desert: {winter: 15, spring: 27, summer: 40, autumn: 29, other: 28}
};

export const parameters = ["temperature", "wind", "precipitation"];
export const editions = ["2014", "2024"];
export const forms = ["auto", "rain", "snow"];
export const seasons = Object.keys(climates.temperate);

export function seasonKey(name) {
    switch (name?.split(".").at(-1).trim().toLowerCase()) {
        case "winter": case "зима": return "winter";
        case "spring": case "весна": return "spring";
        case "summer": case "лето": return "summer";
        case "autumn": case "fall": case "осень": return "autumn";
        default: return "other";
    }
}

export function calendarSeason(raw, translated) {
    const key = seasonKey(raw);
    if (!raw || key !== "other") return key;
    return seasonKey(translated ?? globalThis.game?.i18n?.localize?.(raw));
}

export function calendarDay(time, localize) {
    const {calendar, worldTime} = time;
    const parts = time.components ?? calendar?.timeToComponents?.(worldTime);
    const raw = calendar?.seasons?.values?.[parts?.season]?.name;
    const name = raw ? localize(raw) : "";
    const season = calendarSeason(raw, name);
    let date;
    try {
        date = calendar?.format?.(parts, "formatMonthDay");
    } catch { /* Custom calendars need not implement the D&D date formatter. */ }
    const day = parts ? [parts.year, parts.day, parts.season, raw].join("/") : String(Math.floor(worldTime / 86400));
    return {day, date, name, season};
}

export function preferences(saved, legacy) {
    const climate = Object.hasOwn(climates, saved?.climate) ? saved.climate : "temperate";
    const valid = value => Number.isFinite(value) && Math.abs(value) <= 150;
    return {
        region: Object.hasOwn(regions, saved?.region) ? saved.region : "custom",
        audio: saved?.audio !== false,
        limits: saved?.limits !== false,
        edition: editions.includes(saved?.edition) ? saved.edition : legacy ? "2014" : "2024",
        season: seasons.includes(saved?.season) ? saved.season : "auto",
        form: forms.includes(saved?.form) ? saved.form : "auto",
        climate, adjustment: valid(saved?.adjustment) ? saved.adjustment : 0,
        normals: Object.fromEntries(seasons.map(key => {
            const value = saved?.normals?.[key];
            return [key, valid(value) ? value : climates[climate][key]];
        }))
    };
}

async function foundryRoll(formula) {
    const result = await new foundry.dice.Roll(formula).evaluate({allowInteractive: false});
    return result.total;
}

export async function rollWeather(previous, key, roll = foundryRoll) {
    const dice = {...previous};
    const keys = previous && parameters.includes(key) ? [key] : parameters;
    for (const stat of keys) dice[stat] = await roll("1d20");
    if (keys.includes("temperature")) dice.d4 = dice.temperature > 14 ? await roll("1d4") : 0;
    return dice;
}

export function intensity(d20) {
    if (d20 <= 12) return "none";
    return d20 <= 17 ? "light" : "strong";
}

export const winds = ["none", "light", "strong"];
export const precipitationTypes = ["none", "rain.light", "rain.strong", "snow.light", "snow.strong"];

export function manualWeather(celsius, wind, type) {
    if (!Number.isFinite(celsius) || Math.abs(celsius) > 150 || !winds.includes(wind)
        || !precipitationTypes.includes(type)) throw new RangeError("Invalid weather conditions");
    const [form, precipitation = "none"] = type.split(".");
    return {mode: "manual", celsius, wind, form, precipitation};
}

export async function chaosWeather(roll = foundryRoll) {
    const celsius = await roll("1d111") - 56;
    const wind = winds[await roll("1d3") - 1];
    const type = precipitationTypes[await roll("1d5") - 1];
    return {...manualWeather(celsius, wind, type), mode: "chaos"};
}

function exposure(fahrenheit) {
    return fahrenheit <= 0 ? "cold" : fahrenheit >= 100 ? "heat" : null;
}

export function forecast(config, calendar, dice, conditions) {
    const season = config.season === "auto" ? calendar.season : config.season;
    if (conditions) {
        const fahrenheit = conditions.celsius * 9 / 5 + 32;
        return {...conditions, season, fahrenheit, extreme: exposure(fahrenheit)};
    }
    const profile = regions[config.region]?.[season];
    const normal = profile?.[1] ?? config.normals[season];
    const baseline = normal + config.adjustment;
    const deviation = !dice || dice.temperature <= 14 ? 0 : dice.d4 * (dice.temperature <= 17 ? -10 : 10);
    // Keep the DMG roll intact for rerolls, region changes and the uncapped option.
    const rolledC = baseline + deviation * 5 / 9;
    const celsius = profile && config.limits
        ? Math.max(profile[0], Math.min(profile[2], rolledC)) : rolledC;
    const limited = celsius !== rolledC;
    const fahrenheit = limited ? celsius * 9 / 5 + 32 : baseline * 9 / 5 + 32 + deviation;
    const extreme = exposure(fahrenheit);
    const form = config.form === "auto" ? (fahrenheit <= 32 ? "snow" : "rain") : config.form;
    const wind = dice && intensity(dice.wind);
    const precipitation = dice && intensity(dice.precipitation);
    return {season, normal, baseline, deviation, rolledC, limited, fahrenheit, celsius, extreme, form, wind, precipitation};
}

// Foundry 14 stores one weather effect on the Scene, shared by its levels.
export function visualEffect({precipitation, form}, effects) {
    if (precipitation === "none") return "";
    const heavy = form === "snow" ? "blizzard" : "rainStorm";
    if (precipitation === "strong" && effects[heavy]) return heavy;
    return effects[form] ? form : null;
}
