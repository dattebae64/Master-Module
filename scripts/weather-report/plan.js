import {calendarSeason, forecast, preferences, rollWeather} from "./weather.js";
import {regions} from "./regions.js";

export const compass = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const wet = ["rain", "snow", "sleet", "hail", "drizzle", "blizzard", "thunderstorm", "monsoon", "ice-storm"];
export const dayKey = date => [date.year, date.month, date.dayOfMonth].join("/");

export function dates(calendar, now, span) {
    const {secondsPerMinute = 60, minutesPerHour = 60, hoursPerDay = 24} = calendar.days ?? {};
    const seconds = secondsPerMinute * minutesPerHour * hoursPerDay;
    const start = calendar.timeToComponents(now);
    const count = span === "week" ? calendar.daysInWeek
        : span === "month" ? calendar.getDaysInMonth(start.month, start.year) : 1;
    if (!Number.isSafeInteger(count) || count < 1 || count > 366) throw new RangeError("Invalid calendar span");
    return Array.from({length: count}, (_, i) => {
        const {year, month, dayOfMonth} = calendar.timeToComponents(now + seconds * i);
        return {year, month, dayOfMonth};
    });
}

export async function rollDay(mode, prior, stat, roll, region) {
    const dice = stat === "direction" ? {...prior} : await rollWeather(prior, stat, roll);
    if (!stat || stat === "direction") dice.direction = await roll(mode === "raw" ? "1d8" : "1d100");
    if (region === "chult" && mode === "enhanced" && (!stat || stat === "precipitation" || !dice.storm)) {
        dice.storm = await roll("1d4");
    }
    return dice;
}

function heading(weights, die) {
    const values = compass.map(key => Math.max(0, Number(weights?.[key]) || 0));
    const total = values.reduce((a, b) => a + b, 0);
    if (!total) return Math.floor((die - 1) * 16 / 100);
    let point = (die - 0.5) * total / 100;
    return values.findIndex(value => (point -= value) < 0);
}

function moisture(override) {
    const entries = Object.values(override?.presets ?? {}).filter(entry => entry.enabled !== false);
    const chance = entry => Math.max(0, Number(entry.chance) || 0);
    const sum = entries.reduce((s, entry) => s + chance(entry), 0);
    const rain = entries.filter(entry => wet.includes(entry.id)).reduce((s, entry) => s + chance(entry), 0);
    // Homebrew modifier, centred on the DMG's 40% chance of precipitation.
    return sum ? clamp(Math.round(10 * (rain / sum - 0.4)), -4, 4) : 0;
}

export function calculate({zone, region, mode, edition, inertia, previous, season, dice}) {
    const enhanced = mode === "enhanced";
    const key = calendarSeason(season?.seasonalType ?? season?.name);
    const override = zone.seasonOverrides?.[season?.name];
    const range = override?.temperatures ?? zone.temperatures?.[season?.name] ?? zone.temperatures?._default;
    const local = regions[region]?.[key];
    const baseline = local?.[1] ?? (range ? (range.min + range.max) / 2 : undefined);
    const config = preferences({edition, normals: {[key]: baseline}});
    const modifier = enhanced ? moisture(override) : 0;
    const result = forecast(config, {season: key}, {...dice, precipitation: dice.precipitation + modifier});
    const mix = enhanced ? clamp(inertia ?? 0.3, 0, 1) : 0;
    const blend = (value, last) => Number.isFinite(last) ? value + (last - value) * mix : value;
    let temperature = blend(result.celsius, previous?.temperature);
    if (enhanced && range) temperature = clamp(temperature, range.min, range.max);
    temperature = Math.round(temperature);
    let speed = {none: 0, light: 1, strong: 3}[result.wind];
    let index = (dice.direction - 1) * 2;
    if (enhanced) {
        const bounds = zone.windSpeedRange;
        speed = dice.wind <= 12 ? 0 : dice.wind <= 15 ? 1 : dice.wind <= 17 ? 2 : dice.wind - 15;
        speed = clamp(Math.round(blend(speed, previous?.wind?.speed)), bounds?.min ?? 0, bounds?.max ?? 5);
        index = heading(zone.windDirections, dice.direction);
        const last = previous?.wind?.direction;
        if (Number.isFinite(last) && previous.wind.speed) {
            // Follow the shorter arc across north.
            const delta = (last / 22.5 - index + 24) % 16 - 8;
            index = (Math.round(index + mix * delta) + 16) % 16;
        }
    }
    const heavy = result.precipitation === "strong";
    const dry = result.precipitation === "none";
    let type = dry ? "" : temperature <= 0 ? "snow" : "rain";
    if (enhanced && !dry) {
        if (temperature > 0 && temperature <= 2) type = "sleet";
        else if (temperature > 2 && dice.precipitation === 20 && speed >= 3) type = "hail";
        else if (type === "rain" && !heavy) type = "drizzle";
    }
    let preset = type || (speed >= 3 ? "windy" : "clear");
    if (type === "snow" && speed >= 3 && heavy) preset = "blizzard";
    if (!enhanced && type === "rain" && !heavy) preset = "drizzle";
    // ToA gives heavy rain a 25% chance of a tropical storm. The visual mapping is homebrew.
    if (enhanced && region === "chult" && heavy && temperature > 2) {
        type = "rain";
        preset = dice.storm === 1 ? "hurricane" : "monsoon";
        speed = dice.storm === 1 ? 5 : 4;
    }
    const intensity = dry ? 0 : heavy ? 1 : 0.3;
    return {temperature, wind: {speed, direction: index * 22.5}, precipitation: {type, intensity},
        preset, dice, modifier, normal: result.normal};
}
