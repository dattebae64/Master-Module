import {registerGuide} from "./calendaria/events.js";
import {sigil} from "./calendaria/sigil.js";
import {localizeCalendars} from "./calendaria/translate.js";
import {onComponentSetup} from "./module-selector.js";
import {localize} from "./requests/constants.js";
import {planescapeCalendar, planescapeId, outlandsZone, outlandsId} from "./almanac-data.js";

const russian = () => /^ru(?:-|$)/i.test(game.i18n.lang);
const text = key => localize("almanac."+key);
const hasZone = api => api.getCalendarZones().some(zone=>zone.id===outlandsId);
let creating = false;

function failure(error) {
    console.error("Calendaria+",error);
    if (game.user.isGM) ui.notifications.error(text("failed"));
}

async function register(api) {
    const calendars = api.getAllCalendars();
    if (calendars.has(sigil.id) && calendars.has(planescapeId)) return;
    const presets = await api.getWeatherPresets();
    if (!calendars.has(sigil.id)) {
        // Calendaria stores notes separately. Only the GM installs them from the guide.
        const {notes,...calendar} = structuredClone(sigil);
        calendar.metadata.id = calendar.id;
        calendar.metadata.system = "Planescape";
        const zone = outlandsZone(presets,Object.values(calendar.seasons.values),russian());
        calendar.weather = {activeZone:zone.id,zones:{outlands00000000:zone}};
        if (!await api.addCalendar(calendar.id,calendar)) throw Error("Sigil registration failed");
    }
    // Existing worlds may still reference the 16.0 calendar and its journal.
    if (!calendars.has(planescapeId)) {
        const previous = planescapeCalendar(russian(),presets);
        previous.name += " (16.0)";
        if (!await api.addCalendar(planescapeId,previous)) throw Error("Legacy calendar registration failed");
    }
}

async function addZone(api, app) {
    const id = api.getActiveCalendar()?.metadata?.id;
    if (!id || hasZone(api)) return;
    const accepted = await foundry.applications.api.DialogV2.confirm({
        window:{title:text("add")},content:text("hint"),rejectClose:false
    });
    if (!accepted) return;
    const presets = await api.getWeatherPresets();
    const calendar = api.getActiveCalendar();
    if (!game.user.isGM || calendar?.metadata?.id!==id || hasZone(api)) return;
    const zone = outlandsZone(presets,calendar.seasonsArray ?? [],russian());
    if ((await api.createClimateZone(zone))?.id!==outlandsId) throw Error("Zone creation failed");
    if (app.rendered) await app.render();
}

onComponentSetup("almanac",()=>{
    if (!game.modules.get("calendaria")?.active) return;
    registerGuide();
    if (russian()) localizeCalendars();
    const start = () => {
        const api = globalThis.CALENDARIA?.api;
        if (api?.addCalendar) register(api).catch(failure);
    };
    start();
    Hooks.once("calendaria.ready",start);
    Hooks.on("renderApplicationV2",(app,root)=>{
        if (app.id!=="calendaria-weather-picker" || !game.user.isGM) return;
        const api = globalThis.CALENDARIA?.api;
        const select = root.querySelector('select[name="sceneZone"]');
        if (!select || !api?.createClimateZone || root.querySelector(".mm-outlands") || hasZone(api)) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "mm-outlands icon fa-solid fa-plus";
        button.style.flex = "0 0 30px";
        button.title = text("add");
        button.setAttribute("aria-label",button.title);
        button.addEventListener("click",async()=>{
            if (creating) return;
            creating = button.disabled = true;
            try { await addZone(api,app); }
            catch (error) { failure(error); }
            finally { creating = button.disabled = false; }
        });
        select.after(button);
    });
});
