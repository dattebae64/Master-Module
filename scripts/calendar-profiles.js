import {localize} from "./requests/constants.js";
import {automation, setAutomation} from "./weather-report/automation.js";

const common = {
    hudShowWeather: true, bigCalShowWeather: true, miniCalShowWeather: true,
    hudShowSeason: true, bigCalShowSeason: true, miniCalShowSeason: true,
    chronicleShowWeather: true, bigCalShowCycles: true, temperatureUnit: "celsius",
    forecastDays: 30, weatherInertia: 0.3, forecastAccuracy: 80, gmOverrideClearsForecast: false
};

export const profiles = {
    travel: {...common, intradayWeather: false, weatherSoundFx: true, darknessSync: true, generation: "enhanced"},
    living: {...common, intradayWeather: true, weatherSoundFx: true, darknessSync: true, generation: "native"},
    quiet: {...common, hudAutoFade: true, intradayWeather: false, weatherSoundFx: false, darknessSync: false, generation: "manual"}
};

const read = k => k === "generation" ? automation() : game.settings.get("calendaria", k);
const write = (k, v) => k === "generation" ? setAutomation(v) : game.settings.set("calendaria", k, v);
const text = k => localize("calendariaHelper.quick." + k);
export async function applyProfile(id) {
    if (!game.user.isGM || !profiles[id]) return;
    const changes = [];
    const list = document.createElement("ul");
    for (const [k,v] of Object.entries(profiles[id])) {
        const setting = game.settings.settings.get(k === "generation" ? "master-module.weatherAutomation" : "calendaria." + k);
        if (!setting) continue;
        const old = read(k);
        if (old === v) continue;
        const li = document.createElement("li");
        const name = k === "generation" ? text("source") : game.i18n.localize(setting.name);
        const display = x => typeof x === "boolean" ? (x ? "✓" : "×") : x;
        li.textContent = name + " · " + display(old) + " → " + display(v);
        list.append(li);
        changes.push([k,v,old]);
    }
    if (!changes.length) return ui.notifications.info(text("same"));
    const ok = await foundry.applications.api.DialogV2.confirm({
        window: {title: text(id)}, content: list.outerHTML, rejectClose: false
    });
    if (!ok) return;
    const undo = [];
    try {
        for (const [k,v,old] of changes) {
            undo.unshift([k,old]);
            await write(k,v);
        }
        ui.notifications.info(text("done"));
    } catch (error) {
        for (const [k,v] of undo) await write(k,v).catch(console.error);
        throw error;
    }
}
