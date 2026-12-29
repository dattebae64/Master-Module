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
    start: ["home", "importer", "overview", "display", "module"],
    dates: ["months", "weeks", "years", "dayLength", "eras", "cycles", "festivals", "moons", "seasons"],
    timekeeping: ["time", "timekeeper", "stopwatch", "sunDial", "cinematics"],
    interface: ["hud", "miniCal", "bigcal", "chronicle"],
    climate: ["climateEditor", "weather", "canvas"],
    players: ["permissions", "notes", "fogofwar", "chat", "macros"]
};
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
        position: {width: 1060, height: 780},
        actions: {
            async quickProfile() {
                if (this.saving || !game.user.isGM) return;
                this.saving = true;
                try {
                    const id = this.element.querySelector(".ch-profile").value;
                    await this.mounting;
                    await this.activePane?.waitForNativeSave?.();
                    const {applyProfile} = await import("./calendar-profiles.js");
                    await applyProfile(id);
                    if (this.activePane && this.activePane === this.panes.get("settingsPanel")) await this.activePane.render();
                } catch (error) {
                    console.error(error);
                    ui.notifications.error(text("progressFailed"));
                } finally { this.saving = false; }
            },
            transfer() { return this.navigate("module"); },
            jump(_event, button) { return this.navigate(button.dataset.step); },
            back() { return this.navigate(this.previous); },
            done() { return this.advance("done"); },
            skip() { return this.advance("skipped"); },
            review() {
                const remaining = this.steps.find(step => this.statuses[step.key] !== "done");
                return this.navigate(remaining?.key ?? this.steps[0]?.key);
            },
            async weatherRegions(_event, button) {
                if (this.current !== "weather" || button.disabled) return;
                button.disabled = true;
                try {
                    const {addZones} = await import("./weather-report/panel.js");
                    const calendar = globalThis.CALENDARIA?.api?.getActiveCalendar?.();
                    if (await addZones(true, calendar?.metadata?.id)) await this.activePane?.render();
                } finally { button.disabled = false; }
            },
            retry() { return this.loadPane(); }
        }
    };
    static PARTS = {body: {template: ROOT + "/templates/calendaria-helper.hbs"}};
    saving = false;
    panes = new Map();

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
            current.regions = current.key === "weather" && game.system.id === "dnd5e"
                && game.settings.get(C.ID, "components")?.weatherReport !== false;
            const instructions = text("steps." + current.key);
            current.instructions = instructions === C.ID + "." + component + ".steps." + current.key ? [text("extraGuide")] : instructions.split("\n");
        }
        const total = this.steps.length;
        const format = (key, data) => game.i18n.format(C.ID + "." + component + "." + key, data);
        return {sections, current, previous: this.previous, summary, total, done,
            progress: format("progress", {done, total}),
            stepLabel: format("stepNumber", {index: position + 1, total}),
            results: format("results", {done, skipped, pending: total - done - skipped})};
    }

    async navigate(current, status) {
        if (this.saving || this.closing || !game.user.isGM || !game.modules.get(moduleId)?.active) return;
        if (current !== summaryKey && !this.steps.some(step => step.key === current)) return;
        this.saving = true;
        try {
            await this.mounting;
            const active = this.activePane;
            await active?.waitForNativeSave?.();
            const editor = this.panes.get("calendarEditor");
            if (editor && active === editor && current !== this.current
                && destinations().get(current)?.menu !== "calendarEditor"
                && !await this.closePane("calendarEditor")) return;
            if (this.closing) return;
            const {statuses} = game.settings.get(C.ID, progressKey);
            const next = {...statuses};
            if (status) next[this.current] = status;
            await game.settings.set(C.ID, progressKey, {current, statuses: next});
            this.moveFocus = true;
            if (this.rendered && !this.closing) await this.render();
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
        const host = this.element.querySelector(".ch-native");
        for (const event of ["click", "submit"]) {
            host?.addEventListener(event, event => {
                if (event.type === "submit" || event.target.closest("[data-action]")) event.stopPropagation();
            });
        }
        this.importHook ??= Hooks.on("renderApplicationV2", this.receiveImport);
        if (host) this.loadPane();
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

    loadPane() {
        const host = this.element.querySelector(".ch-native");
        if (!host) return;
        const loading = this.showPane(host, this.current);
        this.mounting = loading;
        return loading;
    }

    async showPane(host, step) {
        this.activePane = null;
        const status = this.element.querySelector(".ch-native-status");
        const retry = this.element.querySelector('[data-action="retry"]');
        status.textContent = text("loading");
        status.hidden = false;
        retry.hidden = true;
        host.setAttribute("aria-busy", "true");
        try {
            const target = destinations().get(step);
            if (!target || !game.modules.get(moduleId)?.active) throw new Error("Missing Calendaria form");
            let app;
            if (step === "importer" && this.importEditor?.rendered) {
                app = this.importEditor;
            } else {
                app = this.panes.get(target.menu);
                if (!app || !app.rendered) {
                    app = this.createPane(target.menu, host);
                    this.panes.set(target.menu, app);
                }
                app.slot = host;
                if (target.tab) app.tabGroups.primary = target.tab;
            }

            // Reattach the same form before rendering so Foundry keeps its bindings and editor draft.
            if (app.rendered) host.replaceChildren(app.element);
            if (!app.rendered || target.menu === "settingsPanel" || target.tab) await app.render({force: true});
            if (target.tab && !app.element.querySelector(`section[data-tab="${CSS.escape(target.tab)}"]`)) {
                throw new Error("Missing Calendaria tab " + target.tab);
            }
            this.activePane = app;
            this.element.querySelector(".ch-editor-hint").hidden = target.menu !== "calendarEditor" && app !== this.importEditor;
            status.hidden = true;
        } catch (error) {
            host.replaceChildren();
            status.textContent = text("unavailable");
            retry.hidden = false;
            console.error("Calendaria Helper", error);
        } finally {
            host.removeAttribute("aria-busy");
        }
    }

    createPane(menu, slot) {
        const Type = menuType(menu);
        const wizard = this;
        const actions = menu === "settingsPanel" ? {
            openCalendarEditor() { return wizard.navigate(wizard.current === "weather" ? "climateEditor" : "overview"); },
            openImporter() { return wizard.navigate("importer"); }
        } : menu === "calendarEditor" && Type.DEFAULT_OPTIONS.actions?.saveCalendar ? {
            saveCalendar(...args) {
                return this.trackSave(() => Type.DEFAULT_OPTIONS.actions.saveCalendar.apply(this, args));
            }
        } : {};

        class EmbeddedCalendaria extends Type {
            static DEFAULT_OPTIONS = {actions};
            slot = slot;
            pending = new Set();

            async _insertElement(element) {
                element.classList.add("ch-embedded");
                this.slot.replaceChildren(element);
            }

            async trackSave(save) {
                const operation = Promise.resolve().then(save);
                this.pending.add(operation);
                try {
                    return await operation;
                } finally {
                    this.pending.delete(operation);
                }
            }

            async waitForNativeSave() {
                await Promise.allSettled(this.pending);
            }

            async _onSubmitForm(...args) {
                return this.trackSave(async () => {
                    if (menu !== "importer") return super._onSubmitForm(...args);
                    if (!await wizard.closePane("calendarEditor")) return;
                    const form = this.element;
                    wizard.importInProgress = {app: this, calendarId: form.querySelector('[name="calendarId"]')?.value};
                    try {
                        return await super._onSubmitForm(...args);
                    } finally {
                        // Calendaria closes the importer before rendering the imported draft.
                        if (this.rendered) wizard.importInProgress = null;
                    }
                });
            }
        }
        return new EmbeddedCalendaria({id: `${this.id}-${menu}`, window: {positioned: false}});
    }

    receiveImport = (app, element, context) => {
        const importing = this.importInProgress;
        if (!importing || importing.app.rendered || this.current !== "importer") return;
        const Editor = menuType("calendarEditor");
        if (!Editor || !(app instanceof Editor)) return;
        const imported = app.options?.initialData?.metadata?.importerId ||
            (importing.calendarId && context.calendar?.metadata?.suggestedId === importing.calendarId);
        if (!imported) return;
        const host = this.element?.querySelector(".ch-native");
        if (!host) return;
        this.importInProgress = null;
        this.importEditor = this.activePane = app;
        this.panes.set("calendarEditor", app);
        this.element.querySelector(".ch-editor-hint").hidden = false;
        element.classList.add("ch-embedded");
        host.replaceChildren(element);
    };

    async closePane(menu) {
        const app = this.panes.get(menu);
        if (app?.rendered) {
            await app.waitForNativeSave?.();
            try {
                await app.close({animate: false});
            } catch (error) {
                if (app.rendered) return false;
                throw error;
            }
            if (app.rendered) return false;
        }
        this.panes.delete(menu);
        if (this.importEditor === app) this.importEditor = null;
        return true;
    }

    async _preClose(options) {
        this.closing = true;
        try {
            await this.mounting;
            await this.activePane?.waitForNativeSave?.();
            // The editor's own close guard confirms whether its draft may be discarded.
            for (const menu of ["calendarEditor", "settingsPanel", "importer"]) {
                if (!await this.closePane(menu)) throw new Error("Calendaria Helper close cancelled");
            }
            return await super._preClose(options);
        } catch (error) {
            this.closing = false;
            throw error;
        }
    }

    _onClose(options) {
        if (this.importHook !== undefined) Hooks.off("renderApplicationV2", this.importHook);
        this.importHook = undefined;
        this.importInProgress = null;
        this.closing = false;
        super._onClose(options);
    }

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
