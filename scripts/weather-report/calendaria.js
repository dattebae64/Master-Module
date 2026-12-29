import {regions} from "./regions.js";
import {calendarSeason} from "./weather.js";


const api = () => globalThis.CALENDARIA?.api;

// Local temperatures still come from the regional tables. The zone owns shared weather.
export const mapping = {
    icewindDale: "arctic", silverMarches: "subarctic",
    neverwinter: "temperate", waterdeep: "temperate", dalelands: "temperate", cormyr: "temperate",
    baldursGate: "subtropical", anauroch: "arid", calimshan: "arid", chult: "tropical"
};

export function zoneInfo(scene) {
    const service = api();
    const zones = service?.getCalendarZones?.() ?? [];
    const templates = service?.getClimateZoneTemplates?.() ?? [];
    const override = scene?.getFlag("calendaria", "climateZoneOverride");
    const active = override || service?.getActiveZone?.()?.id;
    const matches = t => zones.find(z => z.id === t.id || z.name === t.name || z.name === game.i18n.localize(t.name));
    return {
        calendar: service?.getActiveCalendar?.()?.metadata?.id,
        zones, active: zones.find(z => z.id === active)?.id,
        missing: templates.filter(t => !matches(t))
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

export async function installZone(scene, calendarId, choice) {
    const service = api();
    if (!game.user.isGM || !calendarId || !service?.createClimateZone) return false;
    const presets = await service.getWeatherPresets();
    const templates = service.getClimateZoneTemplates();
    const pending = choice.startsWith("wr-") ? Object.entries(mapping).map(([region, climate]) => ({
        region, template: templates.find(t => t.id === climate)
    })) : zoneInfo(scene).missing.map(template => ({template}));
    for (const {region, template} of pending) {
        const calendar = service.getActiveCalendar();
        if (calendar?.metadata?.id !== calendarId) return false;
        if (!template) continue;
        const seasons = calendar.seasonsArray ?? [];
        const zone = buildZone(template, seasons, presets);
        if (region) customizeZone(zone, region, seasons);
        if (zone.id !== choice) continue;
        if (service.getCalendarZones().some(z => z.id === zone.id || game.i18n.localize(z.name) === zone.name)) continue;
        const created = await service.createClimateZone(zone);
        if (created?.id !== zone.id || !service.getCalendarZones().some(z => z.id === zone.id)) return false;
    }
    return service.getCalendarZones().some(z => z.id === choice);
}

export const regionId = region => "wr-" + region.toLowerCase();
export const regionFor = zone => Object.keys(mapping).find(region => regionId(region) === zone?.id);

// Illustrative regional variation on the native climate template, editable in Calendaria.
const geography = {
    icewindDale: ["N", 1.15], silverMarches: ["NW", 0.9],
    neverwinter: ["W", 1.25], waterdeep: ["SW", 1.1], baldursGate: ["W", 1.05],
    dalelands: ["NW", 1], cormyr: ["SE", 0.9], anauroch: ["NE", 0.35],
    calimshan: ["SW", 0.55], chult: ["SE", 1.5]
};

function customizeZone(zone, region, seasons) {
    const [direction, moisture] = geography[region];
    zone.id = regionId(region);
    zone.name = game.i18n.localize("master-module.weatherReport.region." + region);
    zone.windDirections = {...zone.windDirections, [direction]: 35};
    if (region === "chult") {
        for (const preset of zone.presets) if (["monsoon","hurricane"].includes(preset.id)) preset.enabled = true;
    }
    for (const {name, seasonalType} of [...seasons, {name: "_default"}]) {
        const key = calendarSeason(seasonalType ?? name, game.i18n.localize(name));
        const [min, , max] = regions[region][key];
        zone.temperatures[name] = {min, max};
        const override = zone.seasonOverrides[name];
        if (!override) continue;
        override.temperatures = {min, max};
        const entries = Object.values(override.presets);
        for (const entry of entries) {
            if (["rain", "snow", "drizzle", "thunderstorm", "blizzard", "sleet", "hail"].includes(entry.id)) {
                entry.chance *= moisture;
            }
        }
        if (region === "chult") {
            const rain = override.presets.rain;
            if (rain) {
                for (const [id, fraction] of [["monsoon",0.30],["hurricane",0.10]]) {
                    const entry = {id, enabled:true, chance:rain.chance * fraction};
                    override.presets[id] = entry;
                    entries.push(entry);
                }
                rain.chance *= 0.6;
            }
        }
        const total = entries.reduce((sum, entry) => sum + entry.chance, 0);
        if (total) for (const entry of entries) entry.chance = Math.round(entry.chance * 10000 / total) / 100;
    }
}
