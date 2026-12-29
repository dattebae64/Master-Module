import {Constants as C, localize} from "../requests/constants.js";
import {zoneInfo, regionFor, mapping} from "./calendaria.js";
import {calculate, dayKey, rollDay} from "./plan.js";

const key = "weatherAutomation";
const nativeKey = "autoGenerateWeather";
const nativeEnabled = () => game.settings.get("calendaria", nativeKey);
export const automation = () => nativeEnabled() ? "native" : game.settings.get(C.ID, key) || "manual";
export const editionFor = () => game.settings.get(C.ID, "weatherPlans")?.edition ??
    (game.settings.get("dnd5e", "rulesVersion") === "legacy" ? "2014" : "2024");
export const planSlot = (calendar, zone, mode, edition, region) =>
    JSON.stringify([JSON.stringify([calendar, zone]), mode, edition, region]);
export const roll = async formula => (await new foundry.dice.Roll(formula).evaluate({allowInteractive: false})).total;

export async function setAutomation(mode) {
    if (!game.user.isGM || !["native", "manual", "enhanced", "raw"].includes(mode)) return;
    if (mode === "native") {
        await game.settings.set(C.ID, key, "manual");
        await game.settings.set("calendaria", nativeKey, true);
    } else {
        if (nativeEnabled()) await game.settings.set("calendaria", nativeKey, false);
        await game.settings.set(C.ID, key, mode);
    }
}

export function regionOf(scene, zone) {
    const legacy = scene?.getFlag(C.ID, "weatherPlus")?.region;
    return regionFor(zone) ?? (mapping[legacy] === zone?.id ? legacy : undefined);
}

const active = () => game.user.isGM && game.user.isActiveGM;
const fail = error => {
    console.error(C.ID, "Weather Report+ automation", error);
    ui.notifications.error(localize("weatherReport.plus.failed"));
};

export async function applyDay(event, draw = roll) {
    const mode = automation();
    if (!active() || !["enhanced", "raw"].includes(mode)) return;
    const {api, managers} = globalThis.CALENDARIA ?? {};
    // Calendaria records yesterday's history asynchronously even with its generator off.
    await managers?.WeatherManager?.whenDayChangeSettled?.();
    const calendar = api?.getActiveCalendar?.();
    if (!calendar || calendar.metadata.id !== event.calendar?.metadata.id) return;
    const date = calendar.timeToComponents(game.time.worldTime);
    const target = {...event.current, year: event.current.year - (calendar.years?.yearZero ?? 0)};
    const today = dayKey(target);
    if (today !== dayKey(date)) return;
    const scene = game.scenes.active;
    const info = zoneInfo(scene);
    const edition = editionFor();
    const valid = () => active() && automation() === mode && api.getActiveCalendar() === calendar &&
        dayKey(calendar.timeToComponents(game.time.worldTime)) === today && scene === game.scenes.active &&
        zoneInfo(scene).active === info.active && editionFor() === edition;
    const plans = game.settings.get(C.ID, "weatherPlans")?.plans ?? [];
    for (const zone of info.zones) {
        const current = zone.id === info.active;
        const region = regionOf(current ? scene : null, zone);
        const slot = planSlot(info.calendar, zone.id, mode, edition, region);
        const row = plans.find(plan => plan.slot === slot)?.rows.find(r => dayKey(r.date) === today);
        if (!row && !current) continue;
        if (!valid()) return;
        try {
            const previous = api.getCurrentWeather(zone.id);
            if (Number.isFinite(previous?.setAt) && dayKey(calendar.timeToComponents(previous.setAt)) === today) continue;
            const result = row ?? calculate({zone, region, mode, edition, previous,
                inertia: game.settings.get("calendaria", "weatherInertia"),
                season: calendar.getCurrentSeason(date), dice: await rollDay(mode, null, null, draw, region)});
            if (!valid()) return;
            const applied = await api.setWeather(result.preset, {
                zoneId: zone.id, allPeriods: true, temperature: result.temperature,
                wind: {...result.wind, forced: false},
                precipitation: {...result.precipitation, type: result.precipitation.type || null}
            });
            if (applied?.id !== result.preset) throw Error("Weather not applied");
        } catch (error) { fail(error); }
    }
}

export function registerAutomation() {
    game.settings.register(C.ID, key, {scope: "world", config: false, restricted: true, type: String, default: "manual"});
    let pending = Promise.resolve();
    Hooks.on("calendaria.dayChange", event => {
        if (!active() || !event.previous || !event.current) return;
        const a = event.current, b = event.previous;
        if ((a.year - b.year || a.month - b.month || a.dayOfMonth - b.dayOfMonth) <= 0) return;
        pending = pending.then(() => applyDay(event)).catch(fail);
    });
    Hooks.on("updateSetting", setting => {
        if (active() && setting.key === "calendaria." + nativeKey && nativeEnabled() &&
            game.settings.get(C.ID, key) !== "manual") game.settings.set(C.ID, key, "manual").catch(fail);
    });
}
