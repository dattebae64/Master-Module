import {Constants as C, localize} from "../requests/constants.js";
import {zoneInfo} from "../weather-report/calendaria.js";
import {hazards, risks, hazardForRoll, applies, exposureSave} from "./weather-rules.js";
import {ModuleSettingsMenu} from "../module-settings-menu.js";

const key = "weatherExposure";
const text = k => localize("calendariaHelper.quick." + k);
const rule = k => localize("weatherReport.rule." + k);
const setting = id => "weatherMode_" + id;
const mode = id => game.settings.get(C.ID,setting(id));
const enabled = () => game.system.id === "dnd5e" && game.modules.get("calendaria")?.active;
const escape = s => foundry.utils.escapeHTML(String(s));
const primary = () => game.user.isGM && game.user.isActiveGM;
const fail = error => {
    console.error("Master Effects | Weather", error);
    ui.notifications.error(text("failed"));
};

function report() {
    const scene = game.scenes.active;
    const api = globalThis.CALENDARIA?.api;
    if (!scene || !api || !enabled()) return;
    const zone = zoneInfo(scene).active;
    const weather = zone && api.getCurrentWeather(zone);
    if (!weather) return;
    const edition = game.settings.get("dnd5e","rulesVersion") === "legacy" ? "2014" : "2024";
    const name = [scene.name, game.i18n.localize(weather.label ?? weather.id), api.formatTemperature(weather.temperature)].join(" · ");
    const stamp = JSON.stringify([scene.id,zone,weather.id,weather.setAt,weather.activePeriod,
        weather.temperature,weather.wind?.speed,weather.precipitation?.intensity]);
    return {scene,name,edition,stamp,ids:risks(weather),state:scene.getFlag(C.ID,key) ?? {}};
}

function actors(scene) {
    const list = new Map();
    for (const token of scene.tokens) {
        const actor = token.actor;
        if (actor?.uuid && ["character","npc"].includes(actor.type)) list.set(actor.uuid,actor);
    }
    return list;
}

export async function showWeather() {
    if (!game.user.isGM) return;
    const data = report();
    if (!data) return ui.notifications.info(text("empty"));
    const {scene,state,ids,stamp} = data;
    const block = document.createElement("section");
    const line = (tag, value) => {
        const el = document.createElement(tag);
        el.textContent = value;
        block.append(el);
    };
    line("h3", data.name);
    line("p", "D&D " + data.edition + " · " + text("advice"));
    for (const id of ids) {
        line("strong", rule(id) + " · " + text(mode(id)));
        line("p", rule(data.edition + "." + id));
    }
    if (!ids.length) line("p",text("safe"));
    const targets = [...actors(scene).values()];
    const fields = ["exposed","water","warm","blanket"];
    const interactive = hazards.some(id => mode(id) !== "reference");
    if (interactive) {
        line("p",text("scope"));
        const table = document.createElement("table");
        const header = table.insertRow();
        for (const name of ["actor",...fields]) header.insertCell().textContent = text(name);
        const selected = new Map(state.entries);
        targets.forEach((actor,i) => {
            const row = table.insertRow();
            row.insertCell().textContent = actor.name;
            for (const field of fields) {
                const input = document.createElement("input");
                input.type = "checkbox";
                input.name = field + i;
                input.defaultChecked = !!selected.get(actor.uuid)?.[field];
                row.insertCell().append(input);
            }
        });
        block.append(table);
    }
    const buttons = [{action:"close",label:localize("weatherReport.close"),default:true}];
    if (interactive) buttons.unshift({action:"save",label:text("approve"),callback:(_event,button) => {
        const form = button.form;
        return Object.fromEntries(targets.map((actor,i) => [actor.uuid,
            Object.fromEntries(fields.map(f => [f,form.elements.namedItem(f+i).checked]))]));
    }});
    const result = await foundry.applications.api.DialogV2.wait({
        window:{title:"Weather Effects"},position:{width:660}, content:block.outerHTML, rejectClose:false,buttons
    });
    if (!result || typeof result !== "object") return;
    if (stamp !== report()?.stamp) return ui.notifications.warn(localize("weatherReport.changed"));
    // Actor UUIDs contain dots, so store a list instead of dotted flag paths.
    await scene.setFlag(C.ID,key,{stamp, approved:ids.filter(id => mode(id)==="confirm"),
        entries:Object.entries(result),start:game.time.worldTime});
}

function modify(config, message, attack) {
    if (mode(attack ? "wind" : "precipitation") === "reference") return;
    const id = hazardForRoll(config,attack);
    if (!id) return;
    const actor = config.subject?.actor ?? config.subject;
    const data = report();
    if (!data?.ids.includes(id) || !actor?.uuid) return;
    const {scene,state,stamp} = data;
    const source = actor.token?.parent?.id ?? message?.data?.speaker?.scene ?? game.scenes.viewed?.id;
    if (source !== scene.id || !scene.tokens.some(t=>t.actor?.uuid === actor.uuid)) return;
    const approved = state.stamp === stamp && state.approved?.includes(id);
    if (!applies(mode(id),approved,new Map(state.entries).get(actor.uuid)?.exposed)) return;
    config.disadvantage = true;
    for (const roll of config.rolls ?? []) (roll.options ??= {}).disadvantage = true;
}

let clock;
let pending = Promise.resolve();
async function advance(now) {
    if (!primary() || !enabled() || (mode("heat") === "reference" && mode("cold") === "reference")) {
        clock = undefined;
        return;
    }
    const data = report();
    const hazard = data?.ids.find(id => ["cold","heat"].includes(id));
    if (!hazard || mode(hazard) === "reference" || !data.state.entries?.some(([,options])=>options.exposed)) {
        clock = undefined;
        return;
    }
    const {scene,state} = data;
    const control = mode(hazard);
    const signature = JSON.stringify([scene.id,state.start,hazard,control,state.entries]);
    const days = game.time.calendar?.days;
    const hour = (days?.secondsPerMinute ?? 60) * (days?.minutesPerHour ?? 60);
    if (clock?.signature !== signature || now < clock.last) {
        clock = {signature,last:now,hours:0};
        return;
    }
    if (!(hour > 0) || now - clock.last > 24 * hour) {
        clock = {signature,last:now,hours:0};
        ui.notifications.warn(text("jump"));
        return;
    }
    const valid = () => {
        const current = report();
        return primary() && scene === current?.scene && current.ids.includes(hazard)
            && current.state.start === state.start && mode(hazard) === control
            && JSON.stringify(current.state.entries) === JSON.stringify(state.entries);
    };
    while (now - clock.last >= hour && valid()) {
        clock.last += hour;
        const elapsed = clock.hours++;
        const list = actors(scene);
        const saves = [];
        for (const [uuid,options] of state.entries) {
            const actor = list.get(uuid);
            if (!actor || actor.system.attributes?.hp?.value <= 0 || actor.system.attributes?.exhaustion >= 6) continue;
            const config = exposureSave(actor,options,hazard,elapsed,data.edition);
            if (config) saves.push({actor,config});
        }
        if (!saves.length) { clock.last = now; return; }
        if (control === "confirm" && !await foundry.applications.api.DialogV2.confirm({
            window:{title:"Weather Effects"},rejectClose:false,
            content:"<p>"+escape(rule(hazard))+" · DC "+saves[0].config.target+"</p><p>"+
                saves.map(s=>escape(s.actor.name)).join(", ")+"</p><p>"+escape(text("failure"))+"</p>"
        })) continue;
        for (const {actor,config} of saves) {
            if (!valid()) return;
            if (!scene.tokens.some(t=>t.actor?.uuid === actor.uuid)) continue;
            const [save] = await actor.rollSavingThrow(config,{configure:false},{data:{flavor:rule(hazard)}}) ?? [];
            if (!Number.isFinite(save?.total) || save.total >= config.target || !valid()) continue;
            const level = Number(actor.system.attributes.exhaustion ?? 0);
            if (level < 6) await actor.update({"system.attributes.exhaustion":level+1});
        }
    }
}

class WeatherSettings extends ModuleSettingsMenu {
    static settingKeys = [...hazards.map(setting),"weatherAlerts"];
    static DEFAULT_OPTIONS = {id:"master-weather-rules",window:{title:"Weather Effects",icon:"fa-solid fa-cloud-bolt"}};
}

export function registerWeather() {
    if (!enabled()) return;
    const prefix = C.ID+".calendariaHelper.quick.";
    const choices = Object.fromEntries(["reference","confirm","auto"].map(id=>[id,prefix+id]));
    const tick = () => {
        if (!primary()) return;
        const now = game.time.worldTime;
        pending = pending.then(()=>advance(now)).catch(fail);
    };
    for (const id of hazards) game.settings.register(C.ID,setting(id),{
        name:C.ID+".weatherReport.rule."+id, hint:prefix+id+"Hint",scope:"world",config:false,
        restricted:true,type:String,choices,default:"reference",onChange:tick
    });
    game.settings.register(C.ID,"weatherAlerts",{name:prefix+"alerts",scope:"user",config:false,type:Boolean,default:false});
    game.settings.registerMenu(C.ID,"weatherEffects",{name:"Master Effects · Weather Effects",label:C.ID+".menus.open",
        icon:"fa-solid fa-cloud-bolt",type:WeatherSettings,restricted:true,hint:prefix+"scope"});
    Hooks.on("dnd5e.preRollAttackV2",(config,_dialog,message)=>modify(config,message,true));
    Hooks.on("dnd5e.preRollSkillV2",(config,_dialog,message)=>modify(config,message,false));
    Hooks.on("updateWorldTime",tick);
    Hooks.on("updateScene",(scene,changes)=>{
        if ("active" in changes || changes.flags?.[C.ID]?.[key] || changes.flags?.calendaria) tick();
    });
    let last;
    function check() {
        tick();
        if (!game.user.isGM || !game.settings.get(C.ID,"weatherAlerts")) return;
        const data = report();
        const tag = JSON.stringify([game.scenes.active?.id,data?.ids]);
        if (tag === last) return;
        last = tag;
        if (data?.ids.length) ui.notifications.warn(escape(data.name+" · "+data.ids.map(rule).join(", ")));
    }
    Hooks.on("calendaria.weatherChange",check);
    Hooks.on("calendaria.weatherPeriodChange",check);
    Hooks.on("canvasReady",check);
}
