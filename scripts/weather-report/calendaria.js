import {calendarSeason} from "./weather.js";

export const integrated = () => Boolean(game.modules?.get("calendaria")?.active);
const api = () => globalThis.CALENDARIA?.api;

// Local temperatures still come from the regional tables. The zone owns shared weather.
const mapping = {
    icewindDale: "arctic", silverMarches: "subarctic",
    neverwinter: "temperate", waterdeep: "temperate", dalelands: "temperate", cormyr: "temperate",
    baldursGate: "subtropical", anauroch: "arid", calimshan: "arid", chult: "tropical"
};

export function currentDay(base) {
    const season = api()?.getActiveCalendar?.()?.getCurrentSeason?.(game.time.components);
    if (!season?.name) return base;
    const name = game.i18n.localize(season.name);
    return {...base, season: calendarSeason(season.seasonalType ?? season.name, name), name, day: base.day + "/" + season.name};
}

export function zoneInfo(scene, region) {
    const service = api();
    const zones = service?.getCalendarZones?.() ?? [];
    const templates = service?.getClimateZoneTemplates?.() ?? [];
    const override = scene.getFlag("calendaria", "climateZoneOverride");
    const active = override || service?.getActiveZone?.()?.id;
    const matches = t => zones.find(z => z.id === t.id || z.name === t.name || z.name === game.i18n.localize(t.name));
    const template = templates.find(t => t.id === mapping[region]);
    const recommended = template && matches(template);
    return {
        calendar: service?.getActiveCalendar?.()?.metadata?.id,
        zones, active: zones.find(z => z.id === active)?.id,
        recommended: recommended?.id, suggestion: template && game.i18n.localize(template.name),
        missing: templates.filter(t => !matches(t)),
        ready: Boolean(service?.setWeather && service.getCalendarZones)
    };
}

// Calendaria exposes template weights, but createClimateZone expects percentages by calendar season.
export function buildZone(template, seasons, presets) {
    const {weather, temperatures, ...zone} = template;
    zone.name = game.i18n.localize(template.name);
    zone.description = game.i18n.localize(template.description);
    zone.temperatures = {_default: temperatures._default};
    zone.presets = presets.map(({id}) => ({
        id, enabled: Object.values(weather).some(weights => weights[id] > 0), tempMin: null, tempMax: null
    }));
    zone.seasonOverrides = {};
    for (const {name, seasonalType} of seasons) {
        const key = calendarSeason(seasonalType ?? name, game.i18n.localize(name));
        const range = temperatures[key[0].toUpperCase() + key.slice(1)] ?? temperatures._default;
        zone.temperatures[name] = {...range};
        const weights = weather[key] ?? weather.default ?? {};
        const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
        if (!total) continue;
        const chances = Object.entries(weights).map(([id, weight]) =>
            [id, {id, enabled: weight > 0, chance: Math.round(weight * 10000 / total) / 100}]);
        zone.seasonOverrides[name] = {temperatures: {...range}, presets: Object.fromEntries(chances)};
    }
    return zone;
}

export async function installZones(scene, calendarId) {
    const service = api();
    if (!game.user.isGM || !calendarId || !service?.createClimateZone) return false;
    const presets = await service.getWeatherPresets();
    for (const template of zoneInfo(scene).missing) {
        const calendar = service.getActiveCalendar();
        if (calendar?.metadata?.id !== calendarId) return false;
        if (!zoneInfo(scene).missing.some(t => t.id === template.id)) continue;
        const created = await service.createClimateZone(buildZone(template, calendar.seasonsArray ?? [], presets));
        if (created?.id !== template.id || !service.getCalendarZones().some(z => z.id === template.id)) return false;
    }
    return true;
}

export async function sendWeather(scene, calendar, zoneId, result, edition) {
    const info = zoneInfo(scene);
    if (!game.user.isGM || !info.ready || !calendar || calendar !== info.calendar ||
        !zoneId || zoneId !== info.active || scene !== game.scenes.active) return false;
    const {form, precipitation, wind, celsius} = result;
    const dry = precipitation === "none";
    const heavy = precipitation === "strong";
    const preset = dry ? (wind === "strong" ? "windy" : "clear")
        : form === "snow" ? (heavy && wind === "strong" ? "blizzard" : "snow")
        : heavy ? "rain" : "drizzle";
    const options = {
        zoneId, allPeriods: edition === "2014", temperature: celsius,
        wind: {speed: {none: 0, light: 1, strong: 3}[wind], direction: null, forced: false},
        precipitation: {type: dry ? null : form, intensity: dry ? 0 : heavy ? 1 : 0.3}
    };
    const applied = await api().setWeather(preset, options);
    return applied?.id === preset && applied.temperature === celsius && applied.wind?.speed === options.wind.speed
        && applied.precipitation?.type === options.precipitation.type
        && applied.precipitation?.intensity === options.precipitation.intensity;
}

// Seed the editable local baseline for a location without a regional temperature table.
export function zoneNormals(zone) {
    if (!zone?.temperatures) return;
    const midpoint = range => (range.min + range.max) / 2;
    const fallback = zone.temperatures._default;
    const normals = {};
    if (fallback) for (const key of ["winter", "spring", "summer", "autumn", "other"]) normals[key] = midpoint(fallback);
    for (const {name, seasonalType} of api().getActiveCalendar().seasonsArray ?? []) {
        const key = calendarSeason(seasonalType ?? name, game.i18n.localize(name));
        const range = zone.seasonOverrides?.[name]?.temperatures ?? zone.temperatures[name];
        if (range) normals[key] = midpoint(range);
    }
    return normals;
}
