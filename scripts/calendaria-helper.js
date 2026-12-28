import {Constants as C, ROOT, localize} from "./requests/constants.js";
import {onComponentSetup} from "./module-selector.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const component = "calendariaHelper";
const title = C.ID + "." + component + ".title";
const icon = "fa-solid fa-calendar-check";
const text = key => localize(component + "." + key);
const moduleId = "calendaria";
const menuType = key => game.settings.menus.get(moduleId + "." + key)?.type;
const groups = {
    start: ["home", "importer", "overview", "display", "module"],
    dates: ["months", "weeks", "years", "dayLength", "eras", "cycles", "festivals", "moons", "seasons"],
    timekeeping: ["time", "timekeeper", "stopwatch", "sunDial", "cinematics"],
    interface: ["hud", "miniCal", "bigcal", "chronicle"],
    climate: ["climateEditor", "weather", "canvas"],
    players: ["notes", "permissions", "fogofwar", "chat", "macros"]
};
const switches = {
    time: ["syncClockPause", "clockRunDuringCombat"],
    cinematics: ["cinematicEnabled"],
    hud: ["showCalendarHUD", "hudShowWeather", "hudShowSeason", "hudShowAllMoons"],
    miniCal: ["showMiniCal", "miniCalConfirmSetDate"],
    bigcal: ["bigCalShowWeather"],
    weather: ["autoGenerateWeather", "intradayWeather", "weatherSoundFx"],
    canvas: ["darknessSync"],
    permissions: ["hideMoonsFromPlayers"],
    fogofwar: ["fogOfWarEnabled"],
    notes: ["showJournalFooter"]
};
const quickKeys = new Set(Object.values(switches).flat());

function destinations() {
    const links = new Map();
    for (const menu of ["settingsPanel", "calendarEditor", "importer"]) {
        const type = menuType(menu);
        if (!type) continue;
        const tabs = menu === "importer" ? null : type.TABS?.primary?.tabs;
        if (!Array.isArray(tabs) || !tabs.length) {
            const id = {settingsPanel: "home", calendarEditor: "overview", importer: "importer"}[menu];
            links.set(id, {menu, icon: type.DEFAULT_OPTIONS?.window?.icon ?? icon});
            continue;
        }
        for (const tab of tabs) {
            const alias = menu === "calendarEditor" && {time: "dayLength", weather: "climateEditor"}[tab.id];
            const id = alias || tab.id;
            links.set(id, {menu, tab: tab.id, icon: tab.icon ?? icon, label: tab.label});
        }
    }
    return links;
}

function quickSetting(key) {
    if (!quickKeys.has(key)) return null;
    const setting = game.settings.settings.get(moduleId + "." + key);
    if (!setting) return null;
    const value = game.settings.get(moduleId, key);
    if (typeof value !== "boolean") return null;
    return {key, value, name: text("quick." + key), scope: text(setting.scope === "world" ? "world" : "personal"),
        hint: setting.hint ? game.i18n.localize(setting.hint) : ""};
}

class CalendariaHelper extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-calendaria-helper", window: {title, icon, resizable: true},
        position: {width: 780, height: 600},
        actions: {
            section(_event, button) {
                this.section = button.dataset.section;
                this.element.querySelector("[type=search]").value = "";
                this.filter();
            },
            async open(_event, button) {
                if (!game.user.isGM) return;
                const target = destinations().get(button.dataset.link);
                if (!target) return ui.notifications.warn(text("unavailable"));
                try {
                    const Type = menuType(target.menu);
                    const existing = foundry.applications.instances.get(Type.DEFAULT_OPTIONS?.id);
                    const app = existing ?? new Type();
                    if (!app.rendered) await app.render({force: true});
                    app.bringToFront();
                    if (target.tab) {
                        const tab = app.element.querySelector('section[data-tab="' + CSS.escape(target.tab) + '"]');
                        if (tab) app.changeTab(target.tab, "primary");
                        else ui.notifications.warn(text("unavailable"));
                    }
                } catch (error) {
                    console.error("Calendaria Helper", error);
                    ui.notifications.error(text("unavailable"));
                }
            }
        }
    };
    static PARTS = {body: {template: ROOT + "/templates/calendaria-helper.hbs"}};
    section = "start";

    async _prepareContext() {
        const addon = game.modules.get(moduleId);
        if (!addon?.active || !game.user.isGM) return {notice: text(addon ? "enable" : "install")};
        const links = destinations();
        if (!links.size) return {notice: text("unavailable")};
        const sections = Object.entries(groups).map(([id, ids]) => {
            const rows = ids.filter(key => links.has(key)).map(key => {
                const link = links.get(key);
                links.delete(key);
                return {key, icon: link.icon, name: text("links." + key),
                    options: (switches[key] ?? []).map(quickSetting).filter(Boolean)};
            });
            return {id, label: text("groups." + id), guide: text("guide." + id), rows};
        }).filter(section => section.rows.length);
        if (links.size) sections.push({id: "extra", label: text("extra"), rows: Array.from(links, ([key, link]) =>
            ({key, icon: link.icon, name: game.i18n.localize(link.label ?? key)}))});
        if (!sections.some(item => item.id === this.section)) this.section = sections[0].id;
        const lighting = game.settings.get(C.ID, "components")?.weatherReport !== false
            && game.scenes?.viewed?.getFlag(C.ID, "weatherLighting");
        return {sections, lighting, version: addon.version};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const search = this.element.querySelector("[type=search]");
        if (!search) return;
        search.addEventListener("input", () => this.filter());
        for (const input of this.element.querySelectorAll("[data-quick]")) {
            input.addEventListener("change", async () => {
                const key = input.dataset.quick;
                const setting = quickSetting(key);
                if (!setting || !game.user.isGM) return;
                input.disabled = true;
                try {
                    await game.settings.set(moduleId, key, input.checked);
                } catch (error) {
                    console.error("Calendaria Helper", error);
                    ui.notifications.error(text("failed") + " " + setting.name);
                } finally {
                    input.checked = quickSetting(key)?.value ?? setting.value;
                    input.disabled = false;
                }
            });
        }
        this.element.querySelector(".ch-root").addEventListener("focusin", this.syncSwitches);
        this.filter();
    }

    syncSwitches = event => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        for (const input of this.element.querySelectorAll("[data-quick]")) {
            if (input.disabled) continue;
            const setting = quickSetting(input.dataset.quick);
            if (setting) input.checked = setting.value;
        }
    };

    filter() {
        const query = this.element.querySelector("[type=search]").value.trim().toLowerCase();
        for (const button of this.element.querySelectorAll("[data-section]")) {
            button.setAttribute("aria-pressed", String(!query && button.dataset.section === this.section));
        }
        let count = 0;
        for (const section of this.element.querySelectorAll("[data-group-id]")) {
            const active = query || section.dataset.groupId === this.section;
            for (const row of section.querySelectorAll("article")) {
                row.hidden = !active || !row.textContent.toLowerCase().includes(query);
                if (!row.hidden) count++;
            }
            section.hidden = !section.querySelector("article:not([hidden])");
        }
        this.element.querySelector("[data-empty]").hidden = count > 0;
        this.element.querySelector(".ch-list").scrollTop = 0;
    }
}

onComponentSetup(component, () => {
    game.settings.registerMenu(C.ID, component, {
        name: title, label: title, icon, type: CalendariaHelper, restricted: true, hint: C.ID + "." + component + ".hint"
    });
});
