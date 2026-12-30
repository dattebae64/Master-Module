import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {sigil} from "./sigil.js";
import {chooseCycle} from "./cycles.js";

const {ApplicationV2, HandlebarsApplicationMixin, DialogV2} = foundry.applications.api;
const text = key => localize("almanac."+key);
let busy = false;

function alreadyAdded(api,calendarId,event) {
    return api.getAllNotes().some(note=>{
        if (note.calendarId !== calendarId || note.name !== event.name) return false;
        if (event.conditionTree && !event.endDate) return true;
        const date = note.flagData?.startDate;
        return ["year","month","day"].every(key=>date?.[key]===event.startDate[key]);
    });
}

async function schedules(api,id) {
    const choices = document.createElement("div");
    for (const note of sigil.notes) {
        const label = document.createElement("label");
        label.style.display = "block";
        const box = document.createElement("input");
        box.type = "checkbox";
        box.name = "schedule";
        box.value = note.id;
        box.disabled = alreadyAdded(api,id,{...note.system,name:note.name});
        box.defaultChecked = box.disabled || note.id==="tax";
        label.append(box," "+note.name);
        choices.append(label);
    }
    const selected = await DialogV2.prompt({
        window:{title:text("schedule")},position:{width:520},rejectClose:false,
        content:choices.outerHTML,
        ok:{label:text("install"),callback:(_,button)=>new FormData(button.form).getAll("schedule")}
    });
    return sigil.notes.filter(n=>selected?.includes(n.id)).map(({name,content,system})=>{
        const {year,month,dayOfMonth,hour,minute} = system.startDate;
        return {...structuredClone(system),name,content,startDate:{year,month:month+1,day:dayOfMonth+1,hour,minute}};
    });
}

async function recordEvents(cycles) {
    if (busy || !game.user.isGM) return;
    const api = globalThis.CALENDARIA?.api;
    const calendar = api?.getActiveCalendar();
    const id = calendar?.metadata?.id;
    const months = calendar?.monthsArray;
    if (!id || months?.length!==13 || !months.every((m,i)=>m.days===28 && m.name===Object.values(sigil.months.values)[i].name)) {
        return ui.notifications.warn(text("activate"));
    }
    busy = true;
    try {
        const events = cycles ? await chooseCycle(api,calendar) : await schedules(api,id);
        if (!Array.isArray(events) || !events.length) return;
        let added = 0;
        for (const event of events) {
            if (!game.user.isGM || api.getActiveCalendar()?.metadata?.id!==id) throw Error("Calendar changed");
            if (alreadyAdded(api,id,event)) continue;
            const page = await api.createNote({...event,openSheet:false});
            if (!page) throw Error("Calendaria could not save "+event.name);
            added++;
        }
        ui.notifications.info(game.i18n.format("master-module.almanac.result",{added,skipped:events.length-added}));
    } catch (error) {
        console.error("Calendaria+",error);
        ui.notifications.error(text("failed"));
    } finally { busy = false; }
}

class SigilGuide extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id:"mm-sigil-guide", window:{title:"master-module.almanac.guide",resizable:true},
        position:{width:780,height:650},actions:{
            schedule:()=>recordEvents(false),cycles:()=>recordEvents(true)
        }
    };
    static PARTS = {body:{template:ROOT+"/templates/sigil.hbs"}};
    async _prepareContext() {
        const {sections} = await import("./guide.js");
        return {sections};
    }
}

export function registerGuide() {
    game.settings.registerMenu(C.ID,"sigilGuide",{
        name:"master-module.almanac.title",label:"master-module.almanac.guide",
        icon:"fa-solid fa-book-open",type:SigilGuide,restricted:true
    });
}
