import {registerAmbience} from "./ambience.js";
import {regions} from "./regions.js";
import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {calendarDay, climates, editions, forecast, forms, parameters, preferences, rollWeather, seasons, visualEffect} from "./weather.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const key = "weatherReport";
const title = C.ID + "." + key + ".title";
const icon = "fa-solid fa-cloud-sun";
const label = name => localize(key + "." + name);
const dateNow = () => calendarDay(game.time, name => game.i18n.localize(name));
const viewedScene = () => globalThis.canvas?.scene ?? game.scenes.viewed;
const canEdit = scene => game.user.isGM && scene?.canUserModify(game.user, "update");
const stateOf = scene => scene.getFlag(C.ID, key) ?? scene.getFlag(C.ID, "masterWeather");
const snapshot = scene => JSON.stringify([scene.weather, stateOf(scene)]);
const number = value => value.toLocaleString(game.i18n.lang, {maximumFractionDigits: 1});
const options = (values, chosen, prefix) => values.map(value => ({
    value, selected: value === chosen, name: label(prefix + "." + value)
}));

function error(reason) {
    console.error(C.ID + " | Weather Report", reason);
    ui.notifications.error(label("failed"));
}

function readings(result, dice) {
    const {deviation, wind, precipitation, form} = result;
    const sign = deviation < 0 ? "−" : "+";
    const values = {
        temperature: deviation ? sign + number(Math.abs(deviation) * 5 / 9) + " °C / " + sign + Math.abs(deviation) + " °F"
            : label("normal"),
        wind: label("wind." + wind),
        precipitation: label("precipitation." + (precipitation === "none" ? "none" : form + "." + precipitation))
    };
    const icons = {temperature: "temperature-half", wind: "wind", precipitation: form === "snow" ? "snowflake" : "cloud-rain"};
    return parameters.map(stat => ({
        stat, name: label("parameter." + stat), value: values[stat], icon: icons[stat],
        die: dice[stat], d4: stat === "temperature" ? dice.d4 : null
    }));
}

class WeatherReport extends HandlebarsApplicationMixin(ApplicationV2) {
    static instance;

    static DEFAULT_OPTIONS = {
        id: "master-module-weather-report",
        classes: ["weather-report"],
        window: {title, icon, frame: false, positioned: false},
        actions: {
            audio() {
                if (this.busy || this.page !== "forecast") return;
                this.config.audio = !this.config.audio;
                this.dirty = true;
                return this.refresh('[data-action="audio"]');
            },
            dismiss() { return this.close(); },
            page(_event, button) { return this.changePage(button.dataset.page); },
            done() { return this.setClimate(); },
            roll(_event, button) { return this.perform("roll", button.dataset.stat); },
            apply() { return this.perform("apply"); },
            restore() { return this.perform("restore"); }
        }
    };

    static PARTS = {body: {template: ROOT + "/templates/weather-report.hbs"}};
    page = "forecast";
    dirty = false;
    busy = false;
    listeners = new AbortController();

    async render(...args) {
        if (!game.user.isGM) return this;
        if (!this.scene) {
            if (WeatherReport.instance) {
                WeatherReport.instance.bringToFront();
                return WeatherReport.instance;
            }
            this.scene = viewedScene();
            if (!canEdit(this.scene)) {
                ui.notifications.warn(label("noScene"));
                return this;
            }
            this.calendar = dateNow();
            this.snapshot = snapshot(this.scene);
            this.saved = stateOf(this.scene);
            this.config = preferences(this.saved?.config, game.settings.get("dnd5e", "rulesVersion") === "legacy");
            if (this.canRestore && this.saved.day === this.calendar.day) this.dice = this.saved.dice;
            WeatherReport.instance = this;
        }
        try {
            return await super.render(...args);
        } catch (reason) {
            this.cleanup();
            throw reason;
        }
    }

    get canRestore() {
        return Boolean(this.saved?.dice && this.saved.effect === this.scene.weather);
    }

    async _prepareContext() {
        const {config, calendar, dice} = this;
        const result = forecast(config, calendar, dice);
        const {form, precipitation, wind, extreme, season} = result;
        const wet = dice && precipitation !== "none";
        const symbol = wet ? (form === "snow" ? "snowflake" : "cloud-showers-heavy")
            : wind === "strong" ? "wind" : "cloud-sun";
        const seasonName = config.season === "auto" && calendar.name ? calendar.name : label("season." + season);
        const legacy = config.edition === "2014";
        const profile = regions[config.region];
        const bounds = profile?.[season];
        const notes = [];
        if (extreme) notes.push(label("extreme." + extreme));
        if (wind === "strong") notes.push(label("windWarning" + config.edition));
        if (precipitation === "strong") notes.push(label(form + "Warning" + config.edition));
        return {
            showAudio: this.page === "forecast",
            audioHint: label(config.audio ? "mute" : "unmute"),
            help: this.page === "help", climate: this.page === "climate", scene: this.scene.name,
            calendar, seasonName, config, legacy, symbol, wet, notes, extreme,
            regions: options(["custom", ...Object.keys(regions)], config.region, "region"),
            regionName: label("region." + config.region),
            regional: Boolean(profile),
            normal: number(result.normal),
            range: bounds && config.limits ? bounds[0] + "…" + bounds[2] + " °C" : null,
            limited: result.limited,
            rolledC: number(result.rolledC),
            adjustment: config.adjustment ? number(config.adjustment) : null,
            status: label(!dice ? "baseline" : this.dirty ? "preview" : "applied"),
            celsius: number(result.celsius), fahrenheit: number(result.fahrenheit),
            rows: dice && readings(result, dice), canApply: dice && this.dirty,
            canRestore: this.canRestore, editions: options(editions, config.edition, "edition"),
            climates: options(Object.keys(climates), config.climate, "climate"),
            seasons: options(["auto", ...seasons], config.season, "season"),
            forms: options(forms, config.form, "form"),
            normals: seasons.map(id => ({
                id, name: label("season." + id), value: config.normals[id], current: id === season,
                low: profile?.[id][0], normal: profile?.[id][1], high: profile?.[id][2]
            })),
            rules: ["precipitation", "wind", "cold", "heat"].map(id => ({
                name: label("rule." + id), text: label("rule." + config.edition + "." + id)
            }))
        };
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        const root = this.element;
        if (options.isFirstRender) {
            const {signal} = this.listeners;
            window.addEventListener("resize", () => this.positionMenu(), {signal});
            document.addEventListener("keydown", event => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                this.close();
                this.anchor?.focus();
            }, {capture: true, signal});
            if (this.anchor) document.addEventListener("pointerdown", event => {
                if (!root.contains(event.target) && !event.target.closest("#calendar-hud [data-action=weatherReport]")) this.close();
            }, {capture: true, signal});
        }
        this.positionMenu();
        for (const name of ["edition", "region"]) {
            const selector = '[name="' + name + '"]';
            root.querySelector(selector)?.addEventListener("change", event => {
                if (this.busy) return;
                this.config = preferences({...this.config, [name]: event.target.value});
                this.dirty = true;
                this.refresh(selector).catch(error);
            });
        }
        root.querySelector('[name="season"]')?.addEventListener("change", event => {
            const value = event.target.value;
            const season = value === "auto" ? this.calendar.season : value;
            for (const row of root.querySelectorAll("tr[data-season]")) {
                row.classList.toggle("wr-current", row.dataset.season === season);
            }
        });
        root.querySelector('[name="climate"]')?.addEventListener("change", event => {
            const preset = climates[event.target.value];
            for (const id of seasons) root.querySelector('[name="' + id + '"]').value = preset[id];
        });
        if (options.isFirstRender) root.querySelector('[data-action="roll"]:not([data-stat])')?.focus({preventScroll: true});
    }

    positionMenu() {
        const anchor = this.anchor?.isConnected ? this.anchor : document.getElementById("calendar-hud");
        const rect = anchor?.getBoundingClientRect();
        const width = this.element.offsetWidth;
        const x = (rect ? rect.left + rect.width / 2 : innerWidth / 2) - width / 2;
        const top = Math.min((rect?.bottom ?? 6) + 6, Math.max(6, innerHeight - 190));
        this.element.style.left = Math.round(Math.max(6, Math.min(innerWidth - width - 6, x))) + "px";
        this.element.style.top = Math.round(top) + "px";
        this.element.style.maxHeight = Math.max(120, innerHeight - top - 8) + "px";
    }

    async refresh(focus) {
        if (!this.rendered) return;
        await this.render();
        this.element?.querySelector(focus)?.focus({preventScroll: true});
    }

    changePage(page) {
        if (this.busy) return;
        const previous = this.page;
        this.page = page === previous ? "forecast" : page;
        return this.refresh('[data-page="' + (this.page === "forecast" ? previous : page) + '"]');
    }

    setClimate() {
        const field = name => this.element.querySelector('[name="' + name + '"]');
        for (const input of this.element.querySelectorAll("input")) if (!input.reportValidity()) return;
        const changes = field("limits") ? {limits: field("limits").value === "region"} : {
            climate: field("climate").value,
            normals: Object.fromEntries(seasons.map(id => [id, field(id).valueAsNumber]))
        };
        this.config = preferences({
            ...this.config, ...changes, season: field("season").value, form: field("form").value,
            adjustment: field("adjustment").valueAsNumber
        });
        this.dirty = true;
        return this.changePage("forecast");
    }

    async perform(action, stat) {
        if (this.busy || this.page !== "forecast" || !game.user.isGM) return;
        if (!canEdit(this.scene) || this.scene !== viewedScene() || this.calendar.day !== dateNow().day
            || this.snapshot !== snapshot(this.scene)) {
            ui.notifications.warn(label("changed"));
            return this.close();
        }
        this.busy = true;
        this.element.setAttribute("aria-busy", "true");
        try {
            if (action === "roll") {
                this.dice = await rollWeather(this.dice, stat);
                this.dirty = true;
            } else {
                const restore = action === "restore";
                if (restore ? !this.canRestore : !this.dice || !this.dirty) return;
                const effect = restore ? this.saved.original : visualEffect(forecast(this.config, this.calendar, this.dice), CONFIG.weatherEffects);
                if (typeof effect !== "string" || (effect && !CONFIG.weatherEffects[effect])) {
                    return ui.notifications.warn(label("unavailable"));
                }
                const original = this.canRestore ? this.saved.original : this.scene.weather;
                const next = restore ? {config: this.saved.config, dice: null, effect: null, original: null, day: null}
                    : {config: this.config, dice: this.dice, day: this.calendar.day, effect, original};
                const updated = await this.scene.update({weather: effect, ["flags." + C.ID + "." + key]: next});
                if (!updated || this.scene.weather !== effect) return ui.notifications.warn(label("failed"));
                this.saved = stateOf(this.scene);
                this.snapshot = snapshot(this.scene);
                this.dice = next.dice;
                this.config = preferences(next.config);
                this.dirty = false;
            }
            await this.refresh(stat ? '[data-stat="' + stat + '"]' : '[data-action="roll"]:not([data-stat])');
        } catch (reason) {
            error(reason);
        } finally {
            this.busy = false;
            this.element?.removeAttribute("aria-busy");
        }
    }

    close(options = {}) {
        // A collapsed frameless application still paints a border and a shadow during the default animation.
        const target = game.tooltips?.element;
        if (target && (target === this.anchor || this.element?.contains?.(target))) game.tooltips.deactivate();
        return super.close({...options, animate: false});
    }

    cleanup() {
        this.listeners.abort();
        if (WeatherReport.instance === this) WeatherReport.instance = undefined;
    }

    _onClose(options) {
        this.cleanup();
        return super._onClose(options);
    }
}

onComponentSetup(key, () => {
    if (game.system.id !== "dnd5e") return;
    registerAmbience();
    game.settings.registerMenu(C.ID, key, {
        name: title, label: title, hint: C.ID + "." + key + ".hint", icon, type: WeatherReport, restricted: true
    });
    Hooks.on("dnd5e.prepareCalendarButtons", (_hud, buttons) => {
        if (!game.user.isGM || buttons.some(button => button.action === key)) return;
        buttons.push({
            action: key, icon, position: "end", tooltip: label("title"),
            onClick(event) {
                const anchor = event.target?.closest?.("button");
                if (anchor && game.tooltips?.element === anchor) game.tooltips.deactivate();
                if (WeatherReport.instance) return WeatherReport.instance.close();
                const app = new WeatherReport();
                app.anchor = anchor;
                return app.render({force: true}).catch(error);
            }
        });
    });
    const close = () => WeatherReport.instance?.close();
    Hooks.on("canvasTearDown", close);
    Hooks.on("updateWorldTime", () => {
        const app = WeatherReport.instance;
        if (app && app.calendar.day !== dateNow().day) close();
    });
    Hooks.on("updateUser", user => {
        if (user.id === game.user.id && !user.isGM) close();
    });
});
