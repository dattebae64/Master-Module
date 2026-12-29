import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {modes, caption, policy, policyKey, weatherMode} from "./policy.js";
import {planeGroups} from "./alignments.js";
import {hazards} from "./weather-rules.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const hasWeather = () => game.modules.get("calendaria")?.active;
const title = C.ID + ".effects.preferences";

function fields() {
    const saved = policy();
    function row(key, label, initial = "inherit", hint) {
        const value = saved[key] ?? initial;
        const choices = (key === "base" ? modes : ["inherit", ...modes])
            .map(id => ({id, label: caption(id), selected: id === value}));
        return {key, label, choices, hint};
    }
    const groups = [
        {rows:[row("base",caption("base"),"reference"), row("planes","Planar Effects"),
            row("dissonance",localize("planarEffects.outer.dissonance"),"inherit",caption("disHint"))]},
        {fold:caption("overrides"), rows:Object.values(planeGroups).flat().map(id =>
            row("planes_"+id,localize("planarEffects.atlas.names."+id)))}
    ];
    if (hasWeather()) groups.splice(1,0,{rows:[row("weather","Weather Effects"),
        ...hazards.map(id=>row("weather_"+id, localize("weatherReport.rule."+id),
            !saved.base && weatherMode(id)!=="reference" ? weatherMode(id) : "inherit", caption(id+"Hint")))]});
    return groups;
}

export class Preferences extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        tag:"form", id:"master-effects-preferences", classes:["master-planar-effects"],
        window:{title, resizable:true}, position:{width:610,height:"auto"},
        form:{handler:Preferences.save,closeOnSubmit:true}
    };
    static PARTS = {body:{template: ROOT+"/templates/effects-settings.hbs"}};
    async _prepareContext() {
        this.snapshot = JSON.stringify(policy());
        return {groups:fields(), legacy:!policy().base, weather:hasWeather(),
            alerts:hasWeather() && game.settings.get(C.ID,"weatherAlerts")};
    }
    static async save(_event,form,{object}) {
        if (!game.user.isGM) return;
        if (this.snapshot !== JSON.stringify(policy())) return ui.notifications.warn(caption("stale"));
        const next = {...policy()};
        const before = JSON.stringify(next);
        for (const {rows} of fields()) for (const {key} of rows) {
            if (modes.includes(object[key]) || (object[key]==="inherit" && key!=="base")) next[key]=object[key];
        }
        if (hasWeather()) await game.settings.set(C.ID,"weatherAlerts",form.elements.weatherAlerts.checked);
        if (before !== JSON.stringify(next)) {
            next.revision = foundry.utils.randomID();
            await game.settings.set(C.ID,policyKey,next);
        }
    }
}

export function registerPreferences() {
    game.settings.registerMenu(C.ID,"weatherEffects",{name:title,label:C.ID+".menus.open",
        icon:"fa-solid fa-sliders", type:Preferences,restricted:true,hint:C.ID+".effects.help"});
}
