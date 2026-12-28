import {integrated, currentDay, installZones, zoneInfo, zoneNormals, sendWeather} from "./calendaria.js";
import {bindRuleSearch, legacyAdvisories, legacyGuide} from "./rules-2014.js";
import {clock, installDaylight, worldRegion} from "./daylight.js";
import {
    darknessAt, lightingConfig, lightingContext, registerLighting, setLighting, solarTime, syncLighting
} from "./lighting.js";
import {registerAmbience} from "./ambience.js";
import {regions} from "./regions.js";
import {ModuleSettingsMenu} from "../module-settings-menu.js";
import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {
    calendarDay, chaosWeather, climates, editions, forecast, forms, manualWeather, parameters,
    precipitationTypes, preferences, rollWeather, seasons, visualEffect, winds
} from "./weather.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const key = "weatherReport";
const rules2024 = [
    {
        id: "travel",
        items: ["fog", "range", "navigation", "blizzard", "lightning"],
        sources: [
            {label: "DMG · Running Exploration", url: "https://roll20.net/compendium/dnd5e/Rules:Running%20Exploration?expansion=33359"},
            {label: "PHB · Vision and Light", url: "https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game#VisionandLight"},
            {label: "DMG · Improvising Damage", url: "https://www.dndbeyond.com/sources/dnd/dmg-2024/running-the-game#ImprovisingDamage"}
        ]
    },
    {
        id: "hazards",
        items: ["slippery", "thin", "frigid", "deep", "altitude", "dehydration"],
        sources: [
            {label: "DMG · Environmental Effects", url: "https://www.dndbeyond.com/sources/dnd/br-2024/dms-toolbox#EnvironmentalEffects"},
            {label: "PHB · Dehydration", url: "https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary#DehydrationHazard"}
        ]
    },
    {
        id: "icewind",
        items: ["table", "winter", "terrain"],
        sources: [
            {label: "Adventures in Faerûn · Icewind Dale", url: "https://www.dndbeyond.com/sources/dnd/fraif/icewind-dale"}
        ]
    },
    {
        id: "calim",
        items: ["table", "sand", "thunder", "mirage"],
        sources: [
            {label: "Adventures in Faerûn · Calimshan", url: "https://www.dndbeyond.com/sources/dnd/fraif/calimshan"}
        ]
    },
    {
        id: "gear",
        items: ["basic", "clothing", "items", "spells", "control"],
        sources: [
            {label: "Heroes of Faerûn · Aurora’s Whole Realms Catalog", url: "https://www.dndbeyond.com/sources/dnd/frhof/auroras-whole-realms-catalog"},
            {label: "PHB · Equipment", url: "https://www.dndbeyond.com/sources/dnd/br-2024/equipment#AdventuringGear"},
            {label: "DMG · Magic Items", url: "https://www.dndbeyond.com/sources/dnd/br-2024/magic-items-a-z"},
            {label: "PHB · Spell Descriptions", url: "https://www.dndbeyond.com/sources/dnd/br-2024/spell-descriptions"}
        ]
    },
    {
        id: "airships",
        items: ["wards", "turbulence", "lightning"],
        sources: [
            {label: "Forge of the Artificer · Elemental Airships"}
        ]
    },
    {
        id: "scenes",
        items: ["delves", "lairs", "planes"],
        sources: [
            {label: "Dragon Delves"},
            {label: "Monster Manual · Blue Dragon"},
            {label: "Monster Manual · White Dragon"},
            {label: "Monster Manual · Bronze Dragon"},
            {label: "DMG · Astral Plane", url: "https://roll20.net/compendium/dnd5e/Rules:Astral%20Plane?expansion=33359"},
            {label: "DMG · Ethereal Plane", url: "https://roll20.net/compendium/dnd5e/Rules:Ethereal%20Plane?expansion=33359"}
        ]
    }
];
const title = C.ID + "." + key + ".title";
const icon = "fa-solid fa-cloud-sun";
const label = name => localize(key + "." + name);
async function writeSceneWeather(scene, next) {
    const effect = next.effect ?? next.originalEffect;
    if (typeof effect !== "string" || effect && !CONFIG.weatherEffects[effect]) return false;
    const {originalEffect, ...data} = next;
    const updated = await scene.update({weather: effect, ["flags." + C.ID + ".weatherReport"]: data});
    return Boolean(updated && scene.weather === effect);
}

function dateNow() {
    const day = calendarDay(game.time, name => game.i18n.localize(name));
    return integrated() ? currentDay(day) : day;
}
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
    return (dice ? parameters : ["wind", "precipitation"]).map(stat => ({
        stat, name: label("parameter." + stat), value: values[stat], icon: icons[stat],
        die: dice?.[stat], d4: stat === "temperature" ? dice?.d4 : null
    }));
}

class WeatherReport extends HandlebarsApplicationMixin(ApplicationV2) {
    static instance;

    static DEFAULT_OPTIONS = {
        id: "master-module-weather-report",
        classes: ["weather-report"],
        window: {title, icon, frame: false, positioned: false},
        actions: {
            installZones() { return this.configureZone(true); },
            bindZone() { return this.configureZone(false); },
            audio() {
                if (this.busy || this.page !== "forecast") return;
                this.config.audio = !this.config.audio;
                this.dirty = true;
                return this.refresh('[data-action="audio"]');
            },
            saveLighting() { return this.saveLighting(true); },
            restoreLighting() { return this.saveLighting(false); },
            dismiss() { return this.close(); },
            page(_event, button) { return this.changePage(button.dataset.page); },
            done() { return this.setClimate(); },
            manual() { return this.setManual(); },
            chaos() { return this.perform("chaos"); },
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
            const savedConfig = integrated() ? this.scene.getFlag(C.ID, "weatherPlus") : this.saved?.config;
            this.config = preferences(savedConfig, game.settings.get("dnd5e", "rulesVersion") === "legacy");
            if (this.canRestore && this.saved.day === this.calendar.day) {
                this.dice = this.saved.dice;
                this.conditions = this.saved.conditions;
                // Old forecasts treated 13-14 as calm/dry. Require confirmation before changing the scene.
                if (this.dice && !this.conditions && this.config.edition === "2024" && !this.saved.weatherTable
                    && [this.dice.wind, this.dice.precipitation].some(n => n === 13 || n === 14)) this.dirty = true;
            }
            if (integrated()) {
                this.calendarId = zoneInfo(this.scene).calendar;
                if (!savedConfig) this.useRegion(worldRegion());
                this.chooseZone(!savedConfig);
            } else this.useRegion(worldRegion());
            WeatherReport.instance = this;
        }
        try {
            return await super.render(...args);
        } catch (reason) {
            this.cleanup();
            throw reason;
        }
    }

    useRegion(region) {
        if (!region || this.config.region === region) return;
        this.config.region = region;
        if (this.dice) this.dirty = true;
    }

    chooseZone(suggest) {
        const info = zoneInfo(this.scene, this.config.region);
        this.zone = (suggest && info.suggestion ? info.recommended : info.active) ?? "";
        if (suggest) this.useZoneNormals(info);
    }

    useZoneNormals(info) {
        if (this.config.region !== "custom") return;
        const normals = zoneNormals(info.zones.find(z => z.id === this.zone));
        if (normals) this.config = preferences({...this.config, normals});
    }

    async configureZone(install) {
        if (!integrated() || this.busy || !canEdit(this.scene) || this.scene !== viewedScene()) return;
        const info = zoneInfo(this.scene);
        if (!this.calendarId || this.calendarId !== info.calendar) return ui.notifications.warn(label("changed"));
        this.busy = true;
        this.element.setAttribute("aria-busy", "true");
        try {
            if (install) {
                if (!await installZones(this.scene, this.calendarId)) ui.notifications.warn(label("plus.failed"));
                if (!this.zone) this.chooseZone(true);
            } else {
                if (!info.zones.some(z => z.id === this.zone)) return;
                await this.scene.update({
                    "flags.calendaria.climateZoneOverride": this.zone,
                    ["flags." + C.ID + ".weatherPlus"]: this.config
                });
                if (zoneInfo(this.scene).active !== this.zone) ui.notifications.warn(label("plus.failed"));
                else ui.notifications.info(label("plus.saved"));
            }
        } catch (reason) {
            error(reason);
        } finally {
            this.busy = false;
            this.element?.removeAttribute("aria-busy");
            await this.refresh('[name="zone"]');
        }
    }

    get canRestore() {
        return !integrated() && Boolean((this.saved?.dice || this.saved?.conditions) && this.saved.effect === this.scene.weather);
    }

    async _prepareContext() {
        const {config, calendar, dice, conditions} = this;
        const hasForecast = Boolean(dice || conditions);
        const result = forecast(config, calendar, dice, conditions);
        const {form, precipitation, wind, extreme, season} = result;
        const wet = hasForecast && precipitation !== "none";
        const symbol = wet ? (form === "snow" ? "snowflake" : "cloud-showers-heavy")
            : wind === "strong" ? "wind" : "cloud-sun";
        const seasonName = config.season === "auto" && calendar.name ? calendar.name : label("season." + season);
        const legacy = config.edition === "2014";
        const plus = integrated();
        const info = plus && zoneInfo(this.scene, config.region);
        const target = plus && info.zones.find(z => z.id === this.zone);
        const bound = target && info.active === target.id;
        const light = plus ? {} : lightingContext(this.scene);
        const {sun} = light;
        if (this.page === "lighting") this.lightSnapshot = JSON.stringify(lightingConfig(this.scene));
        const profile = regions[config.region];
        const bounds = profile?.[season];
        const notes = [];
        if (extreme) notes.push({
            icon: extreme === "cold" ? "temperature-low" : "temperature-high",
            cause: label("cause." + extreme), text: label("extreme." + extreme)
        });
        if (wind === "strong") notes.push({
            icon: "wind", cause: label("cause.wind"), text: label("windWarning" + config.edition)
        });
        if (precipitation === "strong") notes.push({
            icon: form === "snow" ? "snowflake" : "cloud-showers-heavy",
            cause: label("precipitation." + form + ".strong"), text: label(form + "Warning" + config.edition)
        });
        if (hasForecast) for (const id of legacyAdvisories(config, result, conditions)) {
            notes.push({icon: "book-open", cause: label("legacyGuide." + id + ".title"), text: label("legacyGuide." + id + ".text")});
        }
        const type = precipitation && precipitation !== "none" ? form + "." + precipitation : "none";
        return {
            plus, suggestion: info.suggestion, missing: info.missing?.length,
            unavailable: plus && (!info.ready || !info.calendar),
            inactive: plus && this.scene !== game.scenes.active,
            zones: info.zones?.map(z => ({value: z.id, name: game.i18n.localize(z.name), selected: z === target})),
            target, needsBinding: target && (!bound ||
                JSON.stringify(this.scene.getFlag(C.ID, "weatherPlus")) !== JSON.stringify(config)),
            legacyGuide: legacyGuide(config.edition, this.page, game.i18n.lang),
            lighting: this.page === "lighting", light,
            lightStatus: label("light." + (light.enabled ? light.block ? "paused" : "auto" : "manual")),
            lightBlock: light.block && label("light." + light.block),
            sunrise: sun && clock(sun.sunrise, sun.perHour), sunset: sun && clock(sun.sunset, sun.perHour),
            editor: this.page === "editor",
            conditions, chaos: conditions?.mode === "chaos", manualMode: conditions?.mode === "manual",
            rawCelsius: result.celsius, editC: Number(result.celsius.toFixed(1)), editF: Number(result.fahrenheit.toFixed(1)),
            winds: options(winds, wind ?? "none", "wind"),
            precipitations: options(precipitationTypes, type, "precipitation"),
            showAudio: !plus && this.page === "forecast",
            audioHint: label(config.audio ? "mute" : "unmute"),
            help: this.page === "help", climate: this.page === "climate", scene: this.scene.name,
            calendar, seasonName, config, legacy, symbol, wet, notes, extreme,
            regions: options(["custom", ...Object.keys(regions)], conditions ? null : config.region, "region"),
            regionName: label("region." + config.region),
            regional: Boolean(profile),
            normal: conditions ? null : number(result.normal),
            range: bounds && config.limits ? bounds[0] + "…" + bounds[2] + " °C" : null,
            limited: result.limited,
            rolledC: conditions ? null : number(result.rolledC),
            adjustment: config.adjustment ? number(config.adjustment) : null,
            status: label(!hasForecast ? "baseline" : this.dirty ? "preview" : plus ? "plus.applied" : "applied"),
            celsius: number(result.celsius), fahrenheit: number(result.fahrenheit),
            rows: hasForecast && readings(result, dice), canApply: hasForecast && this.dirty
                && (!plus || (info.ready && bound && this.scene === game.scenes.active)),
            canRestore: this.canRestore, editions: options(editions, config.edition, "edition"),
            climates: options(Object.keys(climates), config.climate, "climate"),
            seasons: options(["auto", ...seasons], config.season, "season"),
            forms: options(forms, config.form, "form"),
            normals: seasons.map(id => ({
                id, name: label("season." + id), value: config.normals[id], current: id === season,
                low: profile?.[id][0], normal: profile?.[id][1], high: profile?.[id][2]
            })),
            references: this.page === "help" && !legacy ? rules2024.map(({id, items, sources}) => ({
                name: label("reference2024." + id + ".title"),
                items: items.map(item => ({
                    name: label("reference2024." + id + "." + item + ".name"),
                    text: label("reference2024." + id + "." + item + ".text")
                })),
                sources
            })) : [],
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
        if (context.help) bindRuleSearch(root);
        if (context.lighting) {
            root.querySelector(".wr-lighting").addEventListener("input", () => this.previewLighting());
            this.previewLighting();
        }
        if (context.editor) {
            const c = root.querySelector('[name="celsius"]');
            const f = root.querySelector('[name="fahrenheit"]');
            this.editCelsius = context.rawCelsius;
            c.addEventListener("input", () => {
                this.editCelsius = c.valueAsNumber;
                f.value = c.validity.valid ? (c.valueAsNumber * 9 / 5 + 32).toFixed(1) : "";
            });
            f.addEventListener("input", () => {
                this.editCelsius = (f.valueAsNumber - 32) * 5 / 9;
                c.value = f.validity.valid ? this.editCelsius.toFixed(1) : "";
            });
        }
        root.querySelector('[name="zone"]')?.addEventListener("change", event => {
            this.zone = event.target.value;
            this.useZoneNormals(zoneInfo(this.scene));
            this.dirty = true;
            this.refresh('[name="zone"]').catch(error);
        });
        for (const name of ["edition", "region"]) {
            const selector = '[name="' + name + '"]';
            root.querySelector(selector)?.addEventListener("change", event => {
                if (this.busy) return;
                if (name === "region") {
                    if (event.target.value === "chaos") return this.perform("chaos", "region");
                    return this.selectRegion(event.target.value).catch(error);
                }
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
        if (this.busy || (integrated() && ["editor", "lighting"].includes(page))) return;
        const previous = this.page;
        this.page = page === previous ? "forecast" : page;
        if (this.page === "editor") return this.refresh('[name="celsius"]');
        if (this.page === "lighting") return this.refresh('[name="day"]');
        return this.refresh('[data-page="' + (this.page === "forecast" ? previous : page) + '"]');
    }

    lightValues() {
        return Object.fromEntries(["day", "night", "twilight"].map(name =>
            [name, this.element.querySelector('[name="' + name + '"]').valueAsNumber]));
    }

    previewLighting() {
        if (!this.element || this.page !== "lighting") return;
        const sun = solarTime();
        const panel = this.element.querySelector(".wr-lighting");
        if (!sun || !panel?.querySelector("[data-time]")) return;
        const values = this.lightValues();
        const night = panel.querySelector('[name="night"]');
        night.setCustomValidity(values.day > values.night ? label("light.invalid") : "");
        const valid = [...panel.querySelectorAll("input")].every(input => input.validity.valid);
        panel.querySelector("[data-time]").textContent = clock(sun.minute, sun.perHour);
        panel.querySelector("[data-preview]").textContent = valid ? Math.round(100 * darknessAt(sun, values)) + "%" : "—";
        for (const key of ["sunrise", "sunset"]) {
            panel.querySelector("[data-" + key + "]").textContent = clock(sun[key], sun.perHour);
        }
        for (const key of ["minute", "sunrise", "sunset"]) {
            panel.style.setProperty("--wr-" + key, 100 * sun[key] / sun.length + "%");
        }
    }

    async saveLighting(enable) {
        if (integrated() || this.busy || this.page !== "lighting" || !canEdit(this.scene)) return;
        if (enable) {
            for (const input of this.element.querySelectorAll(".wr-lighting input")) if (!input.reportValidity()) return;
        }
        this.busy = true;
        this.element.setAttribute("aria-busy", "true");
        try {
            const saved = await setLighting(this.scene, enable ? this.lightValues() : null, this.lightSnapshot);
            if (!saved) ui.notifications.warn(label("light.changed"));
            this.page = "forecast";
            await this.refresh('[data-page="lighting"]');
        } catch (reason) {
            error(reason);
        } finally {
            this.busy = false;
            this.element?.removeAttribute("aria-busy");
        }
    }

    async selectRegion(value) {
        if (!game.user.isGM || this.busy) return;
        this.busy = true;
        this.element.setAttribute("aria-busy", "true");
        try {
            if (!integrated()) await game.settings.set(C.ID, "weatherRegion", value);
            this.conditions = null;
            this.useRegion(value);
            if (integrated()) this.chooseZone(true);
            this.dirty = true;
        } finally {
            this.busy = false;
            this.element?.removeAttribute("aria-busy");
            await this.refresh('[name="region"]');
        }
    }

    setManual() {
        if (this.busy || this.page !== "editor" || !game.user.isGM) return;
        const field = name => this.element.querySelector('[name="' + name + '"]');
        if (!field("celsius").reportValidity() || !field("fahrenheit").reportValidity()) return;
        this.conditions = manualWeather(this.editCelsius ?? field("celsius").valueAsNumber, field("wind").value, field("precipitation").value);
        this.dice = null;
        this.dirty = true;
        return this.changePage("forecast");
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
            if (action === "chaos") {
                this.conditions = await chaosWeather();
                this.dice = null;
                this.dirty = true;
            } else if (action === "roll") {
                this.dice = await rollWeather(this.dice, stat);
                this.conditions = null;
                this.dirty = true;
            } else if (integrated()) {
                if (action !== "apply" || (!this.dice && !this.conditions) || !this.dirty) return;
                const result = forecast(this.config, this.calendar, this.dice, this.conditions);
                if (!await sendWeather(this.scene, this.calendarId, this.zone, result, this.config.edition)) {
                    ui.notifications.warn(label("plus.failed"));
                } else {
                    this.dirty = false;
                    ui.notifications.info(label("plus.sent"));
                }
            } else {
                const restore = action === "restore";
                if (restore ? !this.canRestore : (!this.dice && !this.conditions) || !this.dirty) return;
                const effect = restore ? this.saved.original : visualEffect(forecast(this.config, this.calendar, this.dice, this.conditions), CONFIG.weatherEffects);
                if (typeof effect !== "string" || (effect && !CONFIG.weatherEffects[effect])) {
                    return ui.notifications.warn(label("unavailable"));
                }
                const original = this.canRestore ? this.saved.original : this.scene.weather;
                const next = restore ? {config: this.saved.config, dice: null, conditions: null, effect: null, original: null, day: null}
                    : {weatherTable: 2, config: this.config, dice: this.dice, conditions: this.conditions, day: this.calendar.day, effect, original};
                const updated = await writeSceneWeather(this.scene, restore ? {...next, originalEffect: effect} : next);
                if (!updated) return ui.notifications.warn(label("failed"));
                this.saved = stateOf(this.scene);
                this.snapshot = snapshot(this.scene);
                this.dice = next.dice;
                this.conditions = next.conditions;
                this.config = preferences(next.config);
                this.useRegion(worldRegion());
                this.dirty = false;
            }
            if (action === "chaos") return await this.refresh(stat === "region" ? '[name="region"]' : '[data-action="chaos"]');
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

class WeatherReportSettings extends ModuleSettingsMenu {
    static get settingKeys() {
        return integrated() ? [] : ["weatherRegion", "weatherWindTrack", "weatherVolume"];
    }

    get title() {
        return integrated() ? label("plus.title") : super.title;
    }

    static DEFAULT_OPTIONS = {
        id: "master-module-weather-settings",
        window: {title, icon},
        actions: {
            openWeatherReport() {
                if (!game.user.isGM) return;
                const current = WeatherReport.instance;
                if (current?.rendered) return current.bringToFront();
                return new WeatherReport().render({force: true}).catch(error);
            }
        }
    };

    async _prepareContext() {
        return {weatherReport: true, plus: integrated()};
    }
}

onComponentSetup(key, () => {
    if (game.system.id !== "dnd5e") return;
    game.settings.register(C.ID, "weatherRegion", {
        scope: "world", config: false, restricted: true, type: String, default: "",
        name: C.ID + ".weatherReport.worldRegion", hint: C.ID + ".weatherReport.worldHint",
        choices: {"": label("legacyRegion"), ...Object.fromEntries(["custom", ...Object.keys(regions)]
            .map(id => [id, label("region." + id)]))},
        onChange(value) {
            if (integrated()) return;
            const app = WeatherReport.instance;
            if (app && !app.busy) {
                app.useRegion(value || app.saved?.config?.region || "custom");
                if (app.page === "forecast") app.render().catch(error);
                else app.previewLighting();
            }
            refreshClock();
            syncLighting();
        }
    });
    function refreshClock() {
        const hud = (globalThis.dnd5e ?? game.dnd5e)?.ui?.calendar;
        if (hud?.rendered) hud.renderCore?.();
    }
    const plus = integrated();
    registerAmbience(!plus);
    if (!plus) {
        Hooks.once("ready", () => {
            installDaylight();
            refreshClock();
        });
        Hooks.on("updateWorldTime", installDaylight);
        registerLighting();
    } else {
        Hooks.on("renderApplicationV2", (app, html) => {
            if (app.id !== "calendaria-weather-picker" || !game.user.isGM || html.querySelector(".wr-launch")) return;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "wr-launch";
            button.textContent = label("plus.title");
            button.addEventListener("click", () => WeatherReportSettings.DEFAULT_OPTIONS.actions.openWeatherReport());
            html.querySelector(".window-content")?.prepend(button);
        });
    }
    game.settings.registerMenu(C.ID, key, {
        name: plus ? C.ID + ".weatherReport.plus.title" : title, label: C.ID + ".menus.open",
        hint: C.ID + "." + key + (plus ? ".plus.hint" : ".settingsHint"),
        icon, type: WeatherReportSettings, restricted: true
    });
    Hooks.on("dnd5e.prepareCalendarButtons", (_hud, buttons) => {
        if (!game.user.isGM || buttons.some(button => button.action === key)) return;
        buttons.push({
            action: key, icon, position: "end", tooltip: label(plus ? "plus.title" : "title"),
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
        else app?.previewLighting();
    });
    Hooks.on("updateUser", user => {
        if (user.id === game.user.id && !user.isGM) close();
    });
});
