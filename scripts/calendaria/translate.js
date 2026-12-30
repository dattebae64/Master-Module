import {fields, locale} from "./ru.js";

const systems = {harptos:"Harptos",galifar:"Khorvaire",greyhawk:"Greyhawk"};
const festivalMonths = new Set(["Midwinter","Greengrass","Midsummer","Highharvestide","Feast of the Moon",
    "Needfest","Growfest","Richfest","Brewfest"]);

function systemName(id, path, original) {
    if (game.system.id !== "dnd5e" || !path.endsWith(".name")) return;
    let group;
    let key = original.replaceAll("'","");
    if (path.startsWith("days.")) {
        group = "Day";
        if (id === "harptos") key = original.replace(/s?day$/, "");
    } else if ((id === "harptos" || id === "greyhawk") && (festivalMonths.has(original) || original === "Shieldmeet")) {
        group = "Festival";
        if (original === "Feast of the Moon") key = "FeastOfTheMoon";
    } else if (path.startsWith("months.") || (id === "galifar" && path.startsWith("moons."))) {
        group = "Month";
        if (original === "Goodmonth") key = "Godmonth";
    } else return;
    const value = game.i18n.localize(`DND5E.CALENDAR.${systems[id]}.${group}.${key}`);
    if (typeof value === "string" && /[А-Яа-яЁё]/.test(value)) return value;
}

function apply(id, calendar) {
    if (!calendar?.updateSource) return;
    const source = calendar.toObject();
    const changes = {};
    for (const [path,[original,translation]] of Object.entries(fields[id])) {
        if (foundry.utils.getProperty(source,path) !== original) continue;
        foundry.utils.setProperty(changes,path,systemName(id,path,original) ?? translation);
    }
    if (!Object.keys(changes).length) return;
    // Foundry normalizes these collections when the calendar becomes active.
    const normalized = ["months","days","seasons"].filter(key=>Array.isArray(calendar[key]?.values));
    calendar.updateSource(changes);
    for (const key of normalized) {
        if (!Array.isArray(calendar[key].values)) calendar[key].values = Object.values(calendar[key].values);
    }
}

export function localizeCalendars() {
    for (const [key,value] of Object.entries(locale)) {
        if (!/[А-Яа-яЁё]/.test(game.i18n.localize(key))) foundry.utils.setProperty(game.i18n.translations,key,value);
    }
    function translate(id, calendar) {
        if (!Object.hasOwn(fields,id)) return;
        try {
            apply(id,calendar);
            const active = game.time.calendar;
            if (active !== calendar && active?.metadata?.id === id) apply(id,active);
        } catch (error) {
            console.warn("Calendaria+ | "+id,error);
        }
    }
    function refresh() {
        for (const [id,calendar] of globalThis.CALENDARIA?.api?.getAllCalendars?.() ?? []) translate(id,calendar);
    }
    Hooks.on("calendaria.calendarSwitched",translate);
    Hooks.once("calendaria.ready",refresh);
    Hooks.once("ready",refresh);
}
