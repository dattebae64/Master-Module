import {Constants as C} from "../requests/constants.js";
import {layerDarkness} from "../planar-effects/layers.js";
import {flag as planarFlag, planarSettings, rulesChanged} from "../planar-effects/state.js";
import {daylight, worldRegion} from "./daylight.js";
import {calendarSeason} from "./weather.js";
import {calendarTime} from "../master-calendar/store.js";

const flag = "weatherLighting";
const levelPath = "environment.darknessLevel";
const defaults = {day: 0, night: 100, twilight: 60};
const validLevel = value => Number.isFinite(value) && value >= 0 && value <= 1;
const canEdit = scene => game.user.isGM && scene?.canUserModify(game.user, "update");
const activeGM = () => game.user.isGM && game.user.isActiveGM;
const warn = reason => console.warn(C.ID + " | Weather Report lighting", reason);

export function lightingConfig(scene) {
    const saved = scene.getFlag(C.ID, flag);
    return validLevel(saved?.original) && validConfig(saved) ? saved : null;
}

function validConfig({day, night, twilight}) {
    return [day, night, twilight].every(Number.isInteger) && day >= 0 && day <= night && night <= 100
        && twilight >= 0 && twilight <= 180;
}

// Use the calendar's local time, including the world's date and time offset.
// Ignore the season override used to preview a different weather forecast.
export function solarTime(time = calendarTime(), region = worldRegion()) {
    const {calendar, worldTime} = time;
    const parts = time.components ?? calendar?.timeToComponents?.(worldTime);
    const hours = calendar?.days?.hoursPerDay ?? 24;
    const perHour = calendar?.days?.minutesPerHour ?? 60;
    if (!Number.isFinite(parts?.hour) || !Number.isFinite(hours) || !Number.isFinite(perHour) || perHour <= 0) return null;
    const minute = parts.hour * perHour + (parts.minute ?? 0);
    const length = hours * perHour;
    if (!Number.isFinite(minute) || minute < 0 || minute >= length) return null;
    const name = calendar?.seasons?.values?.[parts.season]?.name;
    const regional = hours === 24 && perHour === 60 && daylight(region, calendarSeason(name));
    const eventMinute = (key, fallback) => {
        if (regional) return regional[key];
        const value = typeof calendar?.[key] === "function" ? calendar[key](parts) : fallback;
        return Math.round(value * perHour);
    };
    const sunrise = eventMinute("sunrise", hours / 4);
    const sunset = eventMinute("sunset", 3 * hours / 4);
    if (!(sunrise >= 0 && sunrise < sunset && sunset <= length)) return null;
    return {minute, sunrise, sunset, length, perHour};
}

export function darknessAt({minute, sunrise, sunset, length}, {day, night, twilight} = defaults) {
    // Centre each transition on its calendar event. The ramps cannot overlap,
    // even on very short days or when a transition crosses midnight.
    const daylight = sunset - sunrise;
    const width = Math.min(twilight, daylight, length - daylight);
    const elapsed = (minute - sunrise + length) % length;
    let light = elapsed < daylight ? 1 : 0;
    if (width > 0) {
        const distance = Math.min(elapsed, daylight - elapsed);
        const t = Math.max(0, Math.min(1, 0.5 + Math.max(distance, elapsed - length) / width));
        light = t * t * (3 - 2 * t);
    }
    return Math.round(night + (day - night) * light) / 100;
}

export function lightingBlock(scene) {
    if (scene.environment?.darknessLock) return "locked";
    if (game.settings.get(C.ID, "components")?.planarEffects !== false) {
        const state = planarSettings(scene);
        if ((state.outerPlane === "arcadia" && state.modernRules !== false)
            || layerDarkness(state) !== undefined) return "planar";
    }
    return null;
}

export function lightingContext(scene) {
    const config = lightingConfig(scene);
    const sun = solarTime();
    const block = lightingBlock(scene) ?? (!sun ? "noTime" : null);
    return {...(config ?? defaults), enabled: !!config, block, locked: block === "locked", sun};
}

// Serialize manual changes and clock ticks. A pending tick reads the newest
// time and scene flags when it starts, including after a rewind or disable.
let writes = Promise.resolve();
let scheduled = false;
let litScenes;
function refreshLighting() {
    litScenes = undefined;
    return syncLighting();
}
function enqueue(task) {
    const result = writes.then(task);
    writes = result.catch(warn);
    return result;
}

export function setLighting(scene, settings, previous) {
    return enqueue(async () => {
        if (!canEdit(scene) || scene !== (globalThis.canvas?.scene ?? game.scenes.viewed)
            || JSON.stringify(lightingConfig(scene)) !== previous) return false;
        const saved = lightingConfig(scene);
        const patch = {};
        if (settings) {
            const sun = solarTime();
            const original = saved?.original ?? scene.environment?.darknessLevel;
            if (!sun || lightingBlock(scene) || !validLevel(original) || !validConfig(settings)) return false;
            patch["flags." + C.ID + "." + flag] = {...settings, original};
            patch[levelPath] = darknessAt(sun, settings);
        } else {
            if (!saved) return false;
            patch["flags." + C.ID + ".-=" + flag] = null;
            if (!scene.environment.darknessLock) patch[levelPath] = saved.original;
        }
        const savedScene = await scene.update(patch, {animateDarkness: settings?.twilight === 0 ? false : 1000});
        litScenes = undefined;
        return Boolean(savedScene);
    });
}

export function syncLighting() {
    if (!activeGM() || scheduled) return writes;
    scheduled = true;
    return enqueue(async () => {
        scheduled = false;
        if (!activeGM()) return;
        const sun = solarTime();
        if (!sun) return;
        litScenes ??= [...game.scenes.values()].filter(scene => lightingConfig(scene));
        for (const scene of litScenes) {
            if (!activeGM()) return;
            try {
                const config = lightingConfig(scene);
                if (!config || !canEdit(scene) || lightingBlock(scene)) continue;
                const target = darknessAt(sun, config);
                if (scene.environment.darknessLevel !== target) {
                    await scene.update({[levelPath]: target}, {animateDarkness: config.twilight === 0 ? false : 1000});
                }
            } catch (reason) { warn(reason); }
        }
    });
}

export function registerLighting() {
    litScenes = undefined;
    Hooks.once("ready", refreshLighting);
    Hooks.on("updateWorldTime", syncLighting);
    for (const hook of ["canvasReady", "createScene", "deleteScene", "userConnected", rulesChanged]) Hooks.on(hook, refreshLighting);
    Hooks.on("updateScene", (_scene, changes) => {
        const flags = changes.flags?.[C.ID];
        if ((flags && (flag in flags || "-=" + flag in flags)) || changes.flags?.["-=" + C.ID] !== undefined
            || "flags." + C.ID + "." + flag in changes || "flags." + C.ID + ".-=" + flag in changes) {
            // The scene update may itself be waiting for this hook inside the lighting queue.
            // Invalidate immediately and let the next tick read the new configuration.
            litScenes = undefined;
        }
        if ("active" in changes || changes.environment?.darknessLock !== undefined || changes.flags?.[C.ID]?.[planarFlag]) {
            syncLighting();
        }
    });
}
