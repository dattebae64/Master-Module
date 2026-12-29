import {Constants as C} from "../requests/constants.js";
import {effectState} from "./outer-effects.js";
import {caption} from "./policy.js";

const key = "effectsHistory";
const items = () => game.settings.get(C.ID,key) ?? [];
let pending = Promise.resolve();
function enqueue(fn) {
    pending = pending.then(fn).catch(error=>console.error("Master Effects | History",error));
    return pending;
}
export function record(scene, actor, kind, name, extra = {}) {
    if (!scene || !game.user.isActiveGM || !game.settings.set) return;
    const entry = {id:foundry.utils.randomID(),scene:scene.id,actor:actor.uuid,who:actor.name,
        kind,name,when:game.time.worldTime,...extra};
    return enqueue(()=>game.settings.set(C.ID,key,[entry,...items()].slice(0,100)));
}

export function history(scene) {
    return items().filter(e=>e.scene===scene?.id).map(e=>{
        const calendar = game.time.calendar;
        const t = calendar?.timeToComponents?.(e.when);
        const date = t ? [t.year, t.day+1].join("/")+" "+
            [t.hour,t.minute].map(n=>String(n).padStart(2,"0")).join(":") : String(e.when);
        return {...e, action:caption(e.kind), date};
    });
}

export async function undoWeather(scene,id) {
    if (!game.user.isActiveGM || !scene) return;
    const entry = items().find(e=>e.id===id && e.scene===scene.id && e.kind==="exhausted");
    if (!entry || !await foundry.applications.api.DialogV2.confirm({
        window:{title:caption("undo")},content:caption("undoHint"),rejectClose:false
    })) return;
    await enqueue(async()=>{
        const actor = scene.tokens.find(t=>t.actor?.uuid===entry.actor)?.actor;
        if (!actor || actor.system.attributes.exhaustion!==entry.level || !entry.modified ||
            actor._stats?.modifiedTime!==entry.modified || !items().some(e=>e.id===id && e.kind==="exhausted")) {
            return ui.notifications.warn(caption("stale"));
        }
        await actor.update({"system.attributes.exhaustion":entry.level-1});
        await game.settings.set(C.ID,key,items().map(e=>e.id===id?{...e,kind:"undone"}:e));
    });
}

export function registerHistory(refresh) {
    game.settings.register(C.ID,key,{scope:"user",config:false,type:Array,default:[],onChange:refresh});
    for (const [hook,kind] of [["createActiveEffect","applied"],["deleteActiveEffect","removed"]]) {
        Hooks.on(hook,effect=>{
            const state = effectState(effect);
            const actor = effect.parent;
            if (!state || !actor?.uuid || !game.user.isActiveGM) return;
            const scene = state.sceneId ? game.scenes.get(state.sceneId) : actor.token?.parent ?? game.scenes.active;
            record(scene,actor,kind,effect.name);
        });
    }
}
