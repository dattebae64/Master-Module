import {Constants as C, ROOT, localize} from "./requests/constants.js";
import {onComponentSetup} from "./module-selector.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const component = "calendariaHelper";
const title = C.ID + "." + component + ".title";
const icon = "fa-solid fa-calendar-check";
const text = key => localize(component + "." + key);
const moduleId = "calendaria";
const progressKey = "calendariaHelperProgress";
const summaryKey = "summary";
const menuType = key => game.settings.menus.get(moduleId + "." + key)?.type;
const groups = {
    start: ["module", "importer", "home", "overview", "display"],
    dates: ["months", "weeks", "years", "dayLength", "eras", "cycles", "festivals", "moons", "seasons"],
    timekeeping: ["time", "timekeeper", "stopwatch", "sunDial", "cinematics"],
    interface: ["hud", "miniCal", "bigcal", "chronicle"],
    climate: ["climateEditor", "weather", "canvas"],
    players: ["permissions", "notes", "fogofwar", "chat", "macros"]
};
const switches = {
    time: ["syncClockPause", "clockRunDuringCombat"],
    timekeeper: ["showTimeKeeper"],
    stopwatch: ["showStopwatch"],
    sunDial: ["showSunDial"],
    cinematics: ["cinematicEnabled"],
    hud: ["showCalendarHUD", "hudShowWeather", "hudShowSeason", "hudShowAllMoons"],
    miniCal: ["showMiniCal", "miniCalConfirmSetDate"],
    bigcal: ["showBigCal", "bigCalShowWeather"],
    chronicle: ["showChronicle"],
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

function getSections() {
    const links = destinations();
    const sections = Object.entries(groups).map(([id, keys]) => {
        const steps = keys.flatMap(key => {
            const link = links.get(key);
            if (!link) return [];
            links.delete(key);
            return [{key, icon: link.icon, name: text("links." + key)}];
        });
        return {id, label: text("groups." + id), steps};
    }).filter(section => section.steps.length);
    if (links.size) {
        sections.push({id: "extra", label: text("extra"), steps: Array.from(links, ([key, link]) =>
            ({key, icon: link.icon, name: game.i18n.localize(link.label ?? key)}))});
    }
    return sections;
}

class CalendariaHelper extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-calendaria-helper", window: {title, icon, resizable: true},
        position: {width: 860, height: 660},
        actions: {
            jump(_event, button) { return this.navigate(button.dataset.step); },
            back() { return this.navigate(this.previous); },
            done() { return this.advance("done"); },
            skip() { return this.advance("skipped"); },
            review() {
                const remaining = this.steps.find(step => this.statuses[step.key] !== "done");
                return this.navigate(remaining?.key ?? this.steps[0]?.key);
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
    saving = false;

    async _prepareContext() {
        const addon = game.modules.get(moduleId);
        if (!game.user.isGM) return {notice: text("gmOnly")};
        if (!addon?.active) return {notice: text(addon ? "enable" : "install")};
        const sections = getSections();
        this.steps = sections.flatMap(section => section.steps);
        if (!this.steps.length) return {notice: text("unavailable")};

        const saved = game.settings.get(C.ID, progressKey);
        this.statuses = saved.statuses ?? {};
        const index = this.steps.findIndex(step => step.key === saved.current);
        const summary = saved.current === summaryKey;
        const position = summary ? this.steps.length : Math.max(0, index);
        const current = this.steps[position];
        this.current = current?.key ?? summaryKey;
        this.previous = this.steps[position - 1]?.key;
        let done = 0;
        let skipped = 0;
        for (const step of this.steps) {
            step.active = step.key === this.current;
            step.done = this.statuses[step.key] === "done";
            step.skipped = this.statuses[step.key] === "skipped";
            if (step.done) done++;
            if (step.skipped) skipped++;
        }
        if (current) {
            const instructions = text("steps." + current.key);
            current.instructions = instructions === C.ID + "." + component + ".steps." + current.key ? [text("extraGuide")] : instructions.split("\n");
            current.options = (switches[current.key] ?? []).map(quickSetting).filter(Boolean);
            current.lighting = current.key === "canvas" && game.settings.get(C.ID, "components")?.weatherReport !== false
                && game.scenes?.viewed?.getFlag(C.ID, "weatherLighting");
        }
        const total = this.steps.length;
        const format = (key, data) => game.i18n.format(C.ID + "." + component + "." + key, data);
        return {sections, current, previous: this.previous, summary, total, done,
            progress: format("progress", {done, total}),
            stepLabel: format("stepNumber", {index: position + 1, total}),
            results: format("results", {done, skipped, pending: total - done - skipped})};
    }

    async navigate(current, status) {
        if (this.saving || !game.user.isGM || !game.modules.get(moduleId)?.active) return;
        if (current !== summaryKey && !this.steps.some(step => step.key === current)) return;
        this.saving = true;
        try {
            const {statuses} = game.settings.get(C.ID, progressKey);
            const next = {...statuses};
            if (status) next[this.current] = status;
            await game.settings.set(C.ID, progressKey, {current, statuses: next});
            this.moveFocus = true;
            if (this.rendered) await this.render();
        } catch (error) {
            console.error("Calendaria Helper", error);
            ui.notifications.error(text("progressFailed"));
        } finally {
            this.saving = false;
        }
    }

    advance(status) {
        const index = this.steps.findIndex(step => step.key === this.current);
        if (index >= 0) return this.navigate(this.steps[index + 1]?.key ?? summaryKey, status);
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
        const active = this.element.querySelector("[aria-current=step]");
        if (active) {
            const nav = active.closest("nav");
            const offset = active.getBoundingClientRect().top - nav.getBoundingClientRect().top;
            if (offset + active.offsetHeight > nav.clientHeight) nav.scrollTop += offset - 30;
        }
        if (this.moveFocus) {
            this.moveFocus = false;
            this.element.querySelector(".ch-step h2")?.focus({preventScroll: true});
        }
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
        let count = 0;
        for (const section of this.element.querySelectorAll("[data-group-id]")) {
            for (const button of section.querySelectorAll("[data-step]")) {
                button.hidden = !button.textContent.toLowerCase().includes(query);
                if (!button.hidden) count++;
            }
            section.hidden = !section.querySelector("[data-step]:not([hidden])");
        }
        this.element.querySelector("[data-empty]").hidden = count > 0;
    }
}

onComponentSetup(component, () => {
    game.settings.register(C.ID, progressKey, {
        scope: "user", config: false, type: Object, default: {current: "", statuses: {}}
    });
    game.settings.registerMenu(C.ID, component, {
        name: title, label: title, icon, type: CalendariaHelper, restricted: true, hint: C.ID + "." + component + ".hint"
    });
});
