import {Constants as C} from "../requests/constants.js";
import {regions} from "./regions.js";
import {calendarSeason} from "./weather.js";

// Approximate winter/summer shift of sunrise from 06:00, in minutes.
const shifts = {
    icewindDale: 180, silverMarches: 120, neverwinter: 100, waterdeep: 90,
    baldursGate: 70, dalelands: 80, cormyr: 60, anauroch: 65, calimshan: 35, chult: 10
};

export function worldRegion() {
    const value = game.settings.get(C.ID, "weatherRegion");
    return Object.hasOwn(regions, value) || value === "custom" ? value : null;
}

export function daylight(region, season) {
    if (!Object.hasOwn(shifts, region) || season === "other") return null;
    const shift = shifts[region] * ({winter: 1, spring: -0.5, summer: -1, autumn: 0.5}[season] ?? 0);
    return {sunrise: 360 + shift, sunset: 1080 - shift};
}

export function clock(minutes, perHour = 60) {
    minutes = Math.round(minutes);
    return [Math.floor(minutes / perHour), minutes % perHour].map(n => String(n).padStart(2, "0")).join(":");
}

const installed = new WeakSet();

export function installDaylight() {
    const calendar = game.time.calendar;
    if (!calendar || installed.has(calendar) || calendar.days?.hoursPerDay !== 24
        || calendar.days.minutesPerHour !== 60 || typeof calendar.sunrise !== "function"
        || typeof calendar.sunset !== "function") return;
    const target = Object.isExtensible(calendar) ? calendar : Object.getPrototypeOf(calendar);
    if (target === Object.prototype || installed.has(target) || !Object.isExtensible(target)) return;
    const methods = {};
    for (const key of ["sunrise", "sunset", "progressDay", "progressNight"]) {
        const original = calendar[key];
        if (typeof original !== "function") continue;
        methods[key] = {configurable: true, writable: true, value: function(time = game.time.components) {
            const parts = typeof time === "number" ? this.timeToComponents(time) : time;
            const name = this.seasons?.values?.[parts?.season]?.name;
            const hours = daylight(worldRegion(), calendarSeason(name));
            if (!hours) return original.call(this, time);
            if (key === "sunrise" || key === "sunset") return hours[key] / 60;
            // Keep each half of the HUD orbit in sync even for very short days.
            const minutes = parts.hour * 60 + (parts.minute ?? 0) + (parts.second ?? 0) / 60;
            const length = hours.sunset - hours.sunrise;
            let day = (minutes - hours.sunrise) / length;
            if (minutes < hours.sunrise) day = (minutes - hours.sunrise) / (1440 - length);
            if (minutes > hours.sunset) day = 1 + (minutes - hours.sunset) / (1440 - length);
            if (key === "progressDay") return day;
            return day + (minutes < 720 ? 1 : -1);
        }};
    }
    Object.defineProperties(target, methods);
    installed.add(target);
}
