import {Constants as C, ROOT, localize} from "./requests/constants.js";
import {onComponentSetup} from "./module-selector.js";
import {applyProfile, profiles} from "./calendar-profiles.js";
import {installZone, zoneInfo, regionId, mapping} from "./calendaria-zones.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const component = "calendariaHelper";
const title = C.ID + "." + component + ".title";
const icon = "fa-solid fa-calendar-check";
const text = key => localize(component + ".quick." + key);
const viewed = () => game.scenes.viewed ?? game.scenes.active;

class CalendariaPlus extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id:"master-calendaria-helper", window:{title,icon,resizable:true}, position:{width:760,height:680},
        actions:{
            profile(_e,b) { return this.run(() => applyProfile(b.dataset.id)); },
            addZone() {
                const choice = this.element.querySelector(".cp-choice").value;
                return this.run(async () => {
                    if (!await installZone(viewed(), this.calendarId, choice)) throw Error("Zone unavailable");
                    ui.notifications.info(text("created"));
                });
            },
            assign() {
                const zone = this.element.querySelector(".cp-zone").value;
                return this.run(async () => {
                    const scene = viewed();
                    if (!scene || scene.id !== this.sceneId || zoneInfo(scene).calendar !== this.calendarId || (zone && !zoneInfo(scene).zones.some(z => z.id === zone))) throw Error("Scene changed");
                    if (zone) await scene.setFlag("calendaria","climateZoneOverride",zone);
                    else await scene.unsetFlag("calendaria","climateZoneOverride");
                    ui.notifications.info(text("assigned"));
                });
            },
            native(_e,b) {
                const Type = game.settings.menus.get("calendaria." + b.dataset.menu)?.type;
                if (Type) return new Type().render({force:true});
                ui.notifications.warn(text("failed"));
            }
        }
    };
    static PARTS = {body:{template: ROOT + "/templates/calendaria-helper.hbs"}};
    async run(fn) {
        if (this.busy || !game.user.isGM || zoneInfo(viewed()).calendar !== this.calendarId) return;
        this.busy = true;
        this.element.inert = true;
        try { await fn(); }
        catch (error) { console.error("Calendaria+",error); ui.notifications.error(text("failed")); }
        finally { this.busy = false; this.element.inert = false; await this.render(); }
    }
    async _prepareContext() {
        const calendar = globalThis.CALENDARIA?.api?.getActiveCalendar?.();
        if (!calendar || !game.user.isGM) return {notice:text("failed")};
        const scene = viewed();
        const info = zoneInfo(scene);
        this.calendarId = info.calendar;
        this.sceneId = scene?.id;
        const counts = new Map();
        const fallback = CALENDARIA.api.getActiveZone()?.id;
        for (const map of game.scenes) {
            const id = map.getFlag("calendaria","climateZoneOverride") || fallback;
            counts.set(id,(counts.get(id) ?? 0)+1);
        }
        const zones = info.zones.map(z => ({id:z.id,name:game.i18n.localize(z.name),
            count:counts.get(z.id) ?? 0, selected:z.id === scene?.getFlag("calendaria","climateZoneOverride")}));
        const choices = info.missing.map(t => ({id:t.id,name:game.i18n.localize(t.name)}));
        for (const region of Object.keys(mapping)) {
            const id = regionId(region), name = localize("weatherReport.region."+region);
            if (!zones.some(z => z.id === id || z.name === name)) choices.push({id,name});
        }
        const get = k => game.settings.settings.has("calendaria."+k) ? game.settings.get("calendaria", k) : undefined;
        return {zones,choices,defaultZone:zones.find(z=>z.id===fallback)?.name,scene:scene?.name,calendar:game.i18n.localize(calendar.name ?? info.calendar),
            auto:get("autoGenerateWeather"),days:get("forecastDays"),periods:get("intradayWeather"),
            profiles:Object.keys(profiles).map(id => ({id,name:text(id),hint:text(id+"Hint"),
                active:Object.entries(profiles[id]).every(([k,v])=>game.settings.settings.has("calendaria."+k) && get(k)===v)}))};
    }
}
onComponentSetup(component, () => {
    game.settings.registerMenu(C.ID,component,{name:title,label:title,icon,type:CalendariaPlus,restricted:true,hint:C.ID+"."+component+".hint"});
});
