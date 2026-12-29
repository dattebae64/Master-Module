import {caption, planeControl, permitted, policy} from "./policy.js";
import {characterAlignment, hasDissonance, parseAlignment} from "./alignments.js";
import {label, canEditScene, worldScope} from "./state.js";
import {targetContext} from "./targets.js";
import {weatherContext} from "./weather.js";
import {history} from "./history.js";
import {effectState} from "./outer-effects.js";
import {ROOT} from "../requests/constants.js";

const pages = {overview:"house", planes:"compass", weather:"cloud-sun", actors:"users",
    effects:"wand-magic-sparkles", catalog:"book-open"};

export function dashboard(scene,settings,section) {
    const id = settings.outerPlane;
    const recipients = targetContext(scene, settings);
    const weather = weatherContext(scene,recipients.list);
    const tabs = Object.entries(pages).filter(([key])=>key!=="weather" || weather)
        .map(([key,icon])=>({key,icon,title:caption(key),selected:key===section}));
    const mode = planeControl(settings);
    const running = !!id && permitted(settings);
    const ctx = {
        isGM:true,dnd5e:true,sceneName:scene?.name,sceneId:scene?.id,canEditScene:canEditScene(scene),
        active:scene?.id===game.scenes.active?.id,worldScope:worldScope(),section,tabs,weather,recipients,
        planeName:id ? label("atlas.names."+id) : label("outer.noPlane"),
        planeArt:id && !["chaos","sigil","far","demiplanes"].includes(id) && ROOT+"/assets/planar-portals/icons/"+id+".png",
        modeName:caption(mode), running, waiting:!!id && mode==="confirm", hasPlane:!!id,
        planePage:["planes","catalog"].includes(section), overview:section==="overview",
        weatherPage:section==="weather", participants:section==="actors", log:section==="effects",
        targetButtons:[["only","pick"],["except","exclude"],["all","allButton"],["none","noneButton"]]
            .map(([key,name])=>({id:key,name:label("targets."+name)}))
    };
    if (ctx.log) ctx.history = history(scene).map(e=>({...e,undo:game.user.isActiveGM && e.kind==="exhausted" && e.modified}));
    if (!ctx.log && !ctx.overview) return ctx;
    const actors = new Map();
    for (const token of scene?.tokens ?? []) if (token.actor) actors.set(token.actor.uuid,token.actor);
    ctx.included = recipients.list.filter(row=>row.included);
    if (running && settings.modernRules!==false && settings.dissonanceRules!==false && policy().dissonance!=="reference") {
        ctx.opposed = ctx.included.filter(row=>hasDissonance(parseAlignment(characterAlignment(actors.get(row.uuid))),id)).map(r=>r.name).join(", ");
    }
    ctx.applied = recipients.list.flatMap(row=>{
        const actor = actors.get(row.uuid);
        const rows = [...(actor.effects ?? [])].filter(e=>!e.disabled && effectState(e))
            .map(e=>({who:row.name, name:e.name, image:e.img, source:effectState(e).plane && label("atlas.names."+effectState(e).plane),
                remaining:e.duration?.label}));
        const level = actor.system?.attributes?.exhaustion;
        if (level>0) rows.push({who:row.name, name:caption("exhausted")+" · "+level});
        return rows;
    });
    return ctx;
}
