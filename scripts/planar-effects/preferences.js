import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {modes, caption, policy, policyKey, weatherMode, resolveMode} from "./policy.js";
import {planarSettings,worldScope} from "./state.js";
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
        const saved = policy();
        const next = {...saved};
        let changed = false;
        for (const {rows} of fields()) for (const {key,choices} of rows) {
            if (!choices.some(c=>c.id===object[key])) continue;
            if (!choices.some(c=>c.selected && c.id===object[key])) changed = true;
            next[key] = object[key];
        }
        if (hasWeather() && form.elements.weatherAlerts && form.elements.weatherAlerts.checked !== Boolean(game.settings.get(C.ID,"weatherAlerts"))) {
            await game.settings.set(C.ID,"weatherAlerts",form.elements.weatherAlerts.checked);
        }
        if (!changed && !form.elements.migrate?.checked) return;
        if (!saved.base) {
            const scenes = worldScope() ? [game.scenes.active] : [...game.scenes.values()];
            const list = document.createElement("ul");
            for (const scene of scenes.filter(Boolean)) {
                const state = planarSettings(scene);
                if (!state.outerPlane) continue;
                const line = document.createElement("li");
                line.textContent = scene.name + " · " + localize("planarEffects.atlas.names."+state.outerPlane)
                    + " → " + caption(resolveMode(next,"planes",state.outerPlane));
                list.append(line);
            }
            if (list.childElementCount && !await foundry.applications.api.DialogV2.confirm({
                window:{title:caption("migrate")}, content:"<p>"+caption("migration")+"</p>"+list.outerHTML,
                modal:true, rejectClose:false
            })) return;
        }
        if (this.snapshot !== JSON.stringify(policy())) return ui.notifications.warn(caption("stale"));
        if (JSON.stringify(next) !== this.snapshot) {
            next.revision ??= foundry.utils.randomID();
            next.revisions = {...saved.revisions};
            for (const [group,ids] of [["planes",Object.values(planeGroups).flat()],["weather",hazards]]) {
                for (const id of ids) {
                    if (resolveMode(saved,group,id) !== resolveMode(next,group,id)) {
                        next.revisions[group+"_"+id] = foundry.utils.randomID();
                    }
                }
            }
            await game.settings.set(C.ID,policyKey,next);
        }
    }
}

export function registerPreferences() {
    game.settings.registerMenu(C.ID,"weatherEffects",{name:title,label:C.ID+".menus.open",
        icon:"fa-solid fa-sliders", type:Preferences,restricted:true,hint:C.ID+".effects.help"});
}
