import {Constants as C, localize} from "../requests/constants.js";
import {hazards, risks, hazardForRoll, applies, exposureSave} from "./weather-rules.js";
import {caption as text, ruleRevision, weatherMode as mode} from "./policy.js";
import {rulesChanged, viewedScene} from "./state.js";
import {record} from "./history.js";

const key = "weatherExposure";

const rule = k => localize("weatherReport.rule." + k);
const setting = id => "weatherMode_" + id;

const enabled = () => game.system.id === "dnd5e" && game.modules.get("calendaria")?.active;
const escape = s => foundry.utils.escapeHTML(String(s));
const primary = () => game.user.isGM && game.user.isActiveGM;
const fail = error => {
    console.error("Master Effects | Weather", error);
    ui.notifications.error(localize("weatherReport.effectsFailed"));
};

function report(scene = game.scenes.active) {
    const api = globalThis.CALENDARIA?.api;
    if (!scene || !api || !enabled()) return;
    const zone = scene.getFlag("calendaria","climateZoneOverride") || api.getActiveZone?.()?.id;
    if (!zone || zone==="none" || !api.getCalendarZones?.().some(z=>z.id===zone)) return;
    const weather = api.getCurrentWeather(zone);
    if (!weather) return;
    const edition = game.settings.get("dnd5e","rulesVersion") === "legacy" ? "2014" : "2024";
    const name = [game.i18n.localize(weather.label ?? weather.id),
        Number.isFinite(weather.temperature) && api.formatTemperature(weather.temperature)].filter(Boolean).join(" · ");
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

const fields = ["exposed","water","warm","blanket"];
const approved = (data,id) => data.state.stamp === data.stamp &&
    (data.state.revisions?.[id] ?? data.state.revision ?? null) === ruleRevision("weather", id) && data.state.approved?.includes(id);

export function weatherContext(scene, roster) {
    if (!scene || !enabled()) return;
    const data = report(scene);
    const entries = new Map(scene.getFlag(C.ID,key)?.entries);
    for (const row of roster) row.conditions = fields.map(field=>({
        field, label:text(field), checked:!!entries.get(row.uuid)?.[field]
    }));
    return {
        snapshot:JSON.stringify(scene.getFlag(C.ID,key) ?? {}), name:data?.name ?? text("empty"), edition:data?.edition, stamp:data?.stamp,
        needsApproval:data?.ids.some(id=>mode(id)==="confirm" && ["wind","precipitation"].includes(id) && !approved(data,id)) && scene.id===game.scenes.active?.id,
        names:roster.filter(r=>entries.get(r.uuid)?.exposed).map(r=>r.name).join(", "),
        count:roster.filter(r=>entries.get(r.uuid)?.exposed).length,
        risks:(data?.ids ?? []).map(id=>({
            title:rule(id), description:rule(data.edition+"."+id), mode:text(mode(id)),
            pending:mode(id)==="confirm" && ["wind","precipitation"].includes(id) && !approved(data,id)
        }))
    };
}

export async function saveExposure(root, operation) {
    const scene = viewedScene();
    const sheet = root.querySelector("[data-exposure]");
    if (!game.user.isGM || !scene || scene.id!==sheet?.dataset.exposure || !scene.canUserModify(game.user,"update")) return;
    const data = report(scene);
    const previous = scene.getFlag(C.ID,key) ?? {};
    if ((data?.stamp ?? "")!==sheet.dataset.stamp || JSON.stringify(previous)!==sheet.dataset.snapshot) {
        return ui.notifications.warn(text("stale"));
    }
    const entries = operation==="approve" ? previous.entries ?? [] : operation==="clear" ? [] : [...sheet.querySelectorAll("[data-creature]")].map(row=>[
        row.dataset.creature, Object.fromEntries(fields.map(f=>[f,f==="exposed" && operation==="copy" ? row.querySelector("[data-uuid]").getAttribute("aria-pressed")==="true" : row.querySelector('[data-condition="'+f+'"]').checked]))
    ]);
    await scene.setFlag(C.ID,key,{entries,
        revisions:Object.fromEntries(hazards.map(id=>[id,ruleRevision("weather",id)])), stamp:data?.stamp ?? "",
        approved:operation!=="approve" ? [] : (data?.ids ?? []).filter(id=>mode(id)==="confirm")});
}

function modify(config, message, attack) {
    if (mode(attack ? "wind" : "precipitation") === "reference") return;
    const id = hazardForRoll(config,attack);
    if (!id) return;
    const actor = config.subject?.actor ?? config.subject;
    const data = report();
    if (!data?.ids.includes(id) || !actor?.uuid) return;
    const {scene,state} = data;
    const source = actor.token?.parent?.id ?? message?.data?.speaker?.scene ?? game.scenes.viewed?.id;
    if (source !== scene.id || !scene.tokens.some(t=>t.actor?.uuid === actor.uuid)) return;
    if (!applies(mode(id),approved(data,id),new Map(state.entries).get(actor.uuid)?.exposed)) return;
    config.disadvantage = true;
    for (const roll of config.rolls ?? []) (roll.options ??= {}).disadvantage = true;
}

const clockKey = "weatherClock";
let pending = Promise.resolve();
async function advance(now) {
    if (!primary() || !enabled()) return;
    const scene = game.scenes.active;
    if (!scene) return;
    const previous = scene.getFlag(C.ID,clockKey);
    if (!previous?.signature && mode("heat")==="reference" && mode("cold")==="reference") return;
    const data = report();
    const hazard = data?.ids.find(id => ["cold","heat"].includes(id));
    if (!hazard || mode(hazard)==="reference" || !data.state.entries?.some(([,options])=>options.exposed)) {
        if (previous?.signature) await scene.setFlag(C.ID,clockKey,{signature:""});
        return;
    }
    const {state} = data;
    const control = mode(hazard);
    const signature = JSON.stringify([scene.id,hazard,control]);
    const days = game.time.calendar?.days;
    const hour = (days?.secondsPerMinute ?? 60) * (days?.minutesPerHour ?? 60);
    if (!(hour>0) || !Number.isFinite(now)) return;
    const list = actors(scene);
    const old = new Map(previous?.signature===signature ? previous.rows : []);
    const rows = [];
    const due = [];
    const saveClock = () => scene.setFlag(C.ID,clockKey,{signature,rows:structuredClone(rows)});
    for (const [uuid,options] of state.entries) {
        const actor = list.get(uuid);
        if (!actor || !options.exposed || (hazard==="heat" ? options.water : options.warm)) continue;
        const prior = old.get(uuid);
        const clock = prior && now>=prior.last ? {...prior} : {last:now,hours:0};
        rows.push([uuid,clock]);
        const hours = Math.floor((now-clock.last)/hour);
        if (hours>0) due.push({actor,options,clock,hours});
    }
    if (!due.length) {
        if (signature!==previous?.signature || JSON.stringify(rows)!==JSON.stringify(previous.rows)) await saveClock();
        return;
    }
    const valid = () => {
        const current = report();
        return primary() && scene === current?.scene && current.stamp===data.stamp &&
            mode(hazard)===control && JSON.stringify(current.state.entries)===JSON.stringify(state.entries);
    };
    const total = Math.max(...due.map(row=>row.hours));
    const eligible = actor => !(actor.system.attributes?.hp?.value<=0 || actor.system.attributes?.exhaustion>=6);
    const saves = due.filter(({actor,options,clock})=>eligible(actor) &&
        exposureSave(actor,options,hazard,clock.hours,data.edition));
    let proceed = saves.length>0;
    if (proceed && (control==="confirm" || total>1)) {
        const summary = saves.map(({actor,options,clock,hours})=>{
            const target = exposureSave(actor,options,hazard,clock.hours,data.edition).target;
            const last = hazard==="heat" && hours>1 ? "–"+(target+Math.min(24,hours)-1) : "";
            return escape(actor.name)+" · "+Math.min(hours,24)+" × DC "+target+last;
        });
        proceed = await foundry.applications.api.DialogV2.confirm({
            window:{title:"Weather Effects"},rejectClose:false,defaultYes:false,
            content:"<p>"+escape(rule(hazard))+"</p>"+(total>1 ? "<p>"+total+" "+escape(text("batch"))+"</p>" : "")+
                "<p>"+summary.join("<br>")+"</p><p>"+escape(text("failure"))+"</p>"
        });
    }
    if (!valid()) return;
    const limit = proceed ? Math.min(24,total) : 0;
    if (proceed && total>limit) ui.notifications.warn(text("jump"));
    // Claim each round before rolling. A reconnect cannot replay a claimed hour.
    for (let round=0; round<limit; round++) {
        const rolls = [];
        for (const {actor,options,clock,hours} of due) {
            if (round>=hours) continue;
            const config = exposureSave(actor,options,hazard,clock.hours,data.edition);
            if (config && eligible(actor)) rolls.push({actor,config});
            clock.last += hour;
            clock.hours++;
        }
        await saveClock();
        for (const {actor,config} of rolls) {
            if (!valid()) return;
            if (!scene.tokens.some(t=>t.actor?.uuid===actor.uuid)) continue;
            try {
                const [save] = await actor.rollSavingThrow(config,{configure:false},{data:{flavor:rule(hazard)}}) ?? [];
                if (!Number.isFinite(save?.total) || save.total>=config.target || !valid()) continue;
                const level = Number(actor.system.attributes.exhaustion ?? 0);
                if (level>=6) continue;
                await actor.update({"system.attributes.exhaustion":level+1});
                await record(scene,actor,"exhausted",rule(hazard),{level:level+1,modified:actor._stats?.modifiedTime});
            } catch (error) { fail(error); }
        }
        if (!valid()) return;
    }
    if (total>limit) {
        for (const {clock,hours} of due) {
            const skipped = Math.max(0,hours-limit);
            clock.last += skipped*hour;
            clock.hours += skipped;
        }
        await saveClock();
    }
}

export function registerWeather(refresh=()=>{}) {
    if (!enabled()) return;
    const prefix = C.ID+".effects.";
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
    Hooks.on(rulesChanged,tick);
    Hooks.on("dnd5e.preRollAttackV2",(config,_dialog,message)=>modify(config,message,true));
    Hooks.on("dnd5e.preRollSkillV2",(config,_dialog,message)=>modify(config,message,false));
    Hooks.on("updateWorldTime",tick);
    Hooks.on("userConnected",tick);
    Hooks.on("updateScene",(scene,changes)=>{
        if (changes.active===false && primary() && scene.getFlag(C.ID,clockKey)?.signature) {
            scene.setFlag(C.ID,clockKey,{signature:""}).catch(fail);
        }
        if ("active" in changes || changes.flags?.[C.ID]?.[key] || changes.flags?.calendaria) tick();
    });
    let last;
    function check() {
        tick();
        refresh();
        if (!game.user.isGM || !game.settings.get(C.ID,"weatherAlerts")) return;
        const data = report();
        const tag = JSON.stringify([game.scenes.active?.id,data?.ids]);
        if (tag === last) return;
        last = tag;
        if (data?.ids.length) ui.notifications.warn(escape(data.scene.name+" · "+data.name+" · "+data.ids.map(rule).join(", ")));
    }
    Hooks.on("calendaria.weatherChange",check);
    Hooks.on("calendaria.weatherPeriodChange",check);
    Hooks.on("canvasReady",check);
}
