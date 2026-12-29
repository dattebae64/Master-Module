import {localize} from "./requests/constants.js";

// Each recipe changes only the settings relevant to the selected task.
export const profiles = {
    table: {hudShowWeather:true, miniCalShowWeather:true, bigCalShowWeather:true,
        hudShowSeason:true, miniCalShowSeason:true, bigCalShowSeason:true, bigCalShowCycles:true},
    journey: {autoGenerateWeather:true, intradayWeather:false, forecastDays:7, weatherInertia:0.35,
        chronicleShowWeather:true, bigCalShowWeather:true, gmOverrideClearsForecast:false},
    campaign: {autoGenerateWeather:true, intradayWeather:true, forecastDays:30, weatherInertia:0.45,
        chronicleShowWeather:true, bigCalShowWeather:true, gmOverrideClearsForecast:false},
    atmosphere: {darknessSync:true, darknessWeatherSync:true, darknessMoonSync:true, weatherSoundFx:true},
    manual: {autoGenerateWeather:false, intradayWeather:false}
};
const read = k => game.settings.get("calendaria", k);
const write = (k, v) => game.settings.set("calendaria", k, v);
const text = k => localize("calendariaHelper.quick." + k);
export async function applyProfile(id) {
    if (!game.user.isGM || !profiles[id]) return;
    const changes = [], missing = [];
    const list = document.createElement("ul");
    for (const [k,v] of Object.entries(profiles[id])) {
        const setting = game.settings.settings.get("calendaria." + k);
        if (!setting) { missing.push(k); continue; }
        const old = read(k);
        if (old === v) continue;
        const li = document.createElement("li");
        const name = game.i18n.localize(setting.name);
        const display = x => typeof x === "boolean" ? (x ? "✓" : "×") : x;
        li.textContent = name + " · " + display(old) + " → " + display(v);
        list.append(li);
        changes.push([k,v,old]);
    }
    const total = Object.keys(profiles[id]).length;
    const summary = localize("calendariaHelper.matched")+" "+(total-missing.length-changes.length)
        +" · "+localize("calendariaHelper.changes")+" "+changes.length
        +" · "+localize("calendariaHelper.unavailable")+" "+missing.length;
    if (missing.length === total) return ui.notifications.warn(localize("calendariaHelper.incompatible"));
    if (!changes.length) return missing.length ? ui.notifications.warn(summary) : ui.notifications.info(text("same"));
    const ok = await foundry.applications.api.DialogV2.confirm({
        window: {title: text(id)}, content: "<p>"+summary+"</p>"+list.outerHTML, rejectClose: false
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
