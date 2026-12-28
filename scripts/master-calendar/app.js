import {Constants as C, ROOT} from "../requests/constants.js";
import {onComponentSetup} from "../module-selector.js";
import {clockUnits, dateLabel, lunarPhase, mod, monthGrid, secondsOf, startOfDay} from "./dates.js";
import {applyToday, download, escape, eventDialog, fail, goToTime, importDialog, intl, moonDialog, pickDate, removeMoon, requireGM, t, weatherDialog} from "./dialogs.js";
import {occursOn, prepareEvent} from "./events.js";
import {solarTime} from "../weather-report/lighting.js";
import {calendarDay, calendarSeason, forecast as calculateWeather} from "../weather-report/weather.js";
import {describeLore, loreChronicle, loreEntries, loreEntry, loreSetting, planescapeId, planescapeProfile} from "./lore.js";
import {
    activeGM, calendarContext, calendarDocumentChanged, eventData, eventsFor, invalidateIndex, moonsFor,
    readSettings, saveCalendarSettings, setting, weatherEnabled
} from "./store.js";
import {canUndoForecast, planFor, regionNow, sceneNow, syncForecast, undoForecast} from "./weather.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const key = "masterCalendar";
const labels = C.ID + "." + key + ".";
const icon = "fa-solid fa-calendar-days";
const phaseIcons = ["○", "◔", "◑", "◕", "●", "◕", "◐", "◔"];
const weatherIcons = {rain: "fa-cloud-rain", snow: "fa-snowflake", wind: "fa-wind", dry: "fa-sun"};
const date = (calendar, day) => dateLabel(calendar, day, intl, true);
const clock = ({hour, minute}) => [hour, minute].map(n => String(n).padStart(2, "0")).join(":");
const loreView = item => describeLore(item, game.i18n.lang, intl);

function showLore(title, items, setting) {
    const era = setting === "sigil" ? "" : t("lore.era." + setting);
    const content = items.map(loreView).map(item => `<article class="mc-lore-card">
        <h3>${escape(item.name)}</h3>
        <small>${[item.year != null ? item.year + " " + era : "", item.scope].filter(Boolean).map(escape).join(" · ")}</small>
        <p>${escape(item.description)}</p>
        <a href="${escape(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escape(item.sourceName)}</a>
    </article>`).join("");
    return foundry.applications.api.DialogV2.wait({
        window: {title}, position: {width: 540}, classes: ["mc-lore-dialog"], modal: true, rejectClose: false,
        content: content || `<p>${t("lore.noChronicle")}</p>`, buttons: [{action: "close", label: t("lore.close")}]
    });
}

function weatherView(entry) {
    if (!entry) return null;
    const {result} = entry;
    const precipitation = result.precipitation === "none" ? "none" : result.form + "." + result.precipitation;
    const icon = weatherIcons[precipitation !== "none" ? result.form : result.wind === "strong" ? "wind" : "dry"];
    return {icon, text: t("precip-" + precipitation.replace(".", "-")), wind: t("wind-" + result.wind),
        temperature: Math.round(result.celsius), locked: entry.locked};
}

function moonView(calendar, moon, time) {
    try {
        const phase = lunarPhase(calendar, moon, time);
        return {...phase, id: moon.id, name: moon.name, color: moon.color, glyph: phaseIcons[phase.index],
            phase: phase.name && !/^phase-[0-7]$/.test(phase.name) ? phase.name : t("phase-" + phase.index),
            fullDay: startOfDay(calendar, phase.full), newDay: startOfDay(calendar, phase.new)};
    } catch (error) {
        return {id: moon.id, name: moon.name, color: moon.color, glyph: "?", phase: t("invalidMoon")};
    }
}

function showCalendar(day) {
    const app = MasterCalendar.instance ?? new MasterCalendar();
    if (Number.isFinite(day)) app.selected = day;
    if (app.rendered) app.bringToFront();
    return app.render({force: true}).catch(fail);
}

class MasterCalendar extends HandlebarsApplicationMixin(ApplicationV2) {
    static instance;
    static DEFAULT_OPTIONS = {
        id: "master-module-calendar", classes: ["master-calendar"],
        position: {width: 1080, height: "auto"}, window: {title: labels + "title", icon, resizable: true},
        actions: {
            prev() { return this.navigate(-1); },
            next() { return this.navigate(1); },
            today() { return this.choose(game.time.worldTime, true); },
            async jump() {
                await this.run(async () => {
                    const time = await pickDate(calendarContext().calendar, this.selected);
                    if (time !== null) await this.choose(time, true);
                });
            },
            choose(_event, element) { return this.choose(Number(element.dataset.day), true); },
            settings() { return openSettings(); },
            chronicle() {
                const context = calendarContext();
                const setting = loreSetting(context);
                return showLore(t("lore.chronicle"), loreChronicle(setting, context.calendar,
                    context.calendar.timeToComponents(game.time.worldTime), game.user.isGM), setting);
            },
            lore(_event, element) {
                const setting = loreSetting(calendarContext());
                const entry = loreEntry(setting, element.dataset.id);
                if (!entry || !this.monthCache?.days.some(row => row.lore.some(item => item.id === entry.id))) return;
                return showLore(loreView(entry).name, [entry], setting);
            },
            async setTime() { await this.run(() => goToTime(calendarContext(), this.selected)); },
            async advance(_event, element) {
                if (!requireGM()) return;
                await this.run(() => game.time.advance(Number(element.dataset.minutes) * clockUnits(calendarContext().calendar).secondsPerMinute));
            },
            async note() { await this.run(() => eventDialog(calendarContext(), this.selected)); },
            async editEvent(_event, element) {
                const journal = game.journal.get(element.dataset.id);
                if (journal) await this.run(() => eventDialog(calendarContext(), this.selected, journal));
            },
            journal(_event, element) {
                const journal = game.journal.get(element.dataset.id);
                if (journal?.testUserPermission(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER)) journal.sheet?.render({force: true});
            },
            async moon(_event, element) {
                const context = calendarContext();
                await this.run(() => moonDialog(context, this.selected, moonsFor(context).find(moon => moon.id === element.dataset.id)));
            },
            async removeMoon(_event, element) { await this.run(() => removeMoon(calendarContext(), element.dataset.id)); },
            async forecast() { await this.run(() => weatherDialog(calendarContext(), this.selected)); },
            async manual() { await this.run(() => weatherDialog(calendarContext(), this.selected, true)); },
            async undo() {
                if (!requireGM()) return;
                await this.run(async () => {
                    if (!await undoForecast(calendarContext())) ui.notifications.warn(t("undoChanged"));
                });
            },
            async apply() { await this.run(() => applyToday(calendarContext(), this.selected)); }
        }
    };
    static PARTS = {body: {template: ROOT + "/templates/master-calendar.hbs", scrollable: [".mc-scroll", ".mc-panel"]}};

    async render(...args) {
        const open = MasterCalendar.instance;
        if (open && open !== this && open.rendered) {
            open.bringToFront();
            return open;
        }
        return super.render(...args);
    }

    async run(task) {
        if (this.busy) return;
        this.busy = true;
        try { await task(); } catch (error) { fail(error); }
        finally { this.busy = false; this.refresh(); }
    }

    async choose(time, focus = false) {
        if (!Number.isSafeInteger(time)) return;
        this.selected = startOfDay(calendarContext().calendar, time);
        this.focusDay = focus;
        await this.render();
    }

    navigate(offset) {
        const {calendar} = calendarContext();
        const grid = monthGrid(calendar, this.selected, offset);
        const day = Math.min(calendar.timeToComponents(this.selected).dayOfMonth, grid.length - 1);
        return this.choose(grid.start + day * clockUnits(calendar).day);
    }

    refresh() {
        this.monthCache = null;
        if (this.busy || !this.rendered || this.refreshFrame) return;
        this.refreshFrame = requestAnimationFrame(() => {
            this.refreshFrame = null;
            if (!this.busy && this.rendered) this.render().catch(fail);
        });
    }

    timeChanged() {
        if (!this.rendered || !this.context) return;
        const {calendar} = this.context;
        const now = game.time.worldTime;
        const today = startOfDay(calendar, now);
        if (this.today !== today) {
            if (this.selected === this.today) this.selected = today;
            return this.refresh();
        }
        const label = this.element.querySelector("[data-world-clock]");
        const value = clock(calendar.timeToComponents(now));
        if (label && label.textContent !== value) label.textContent = value;
    }

    async _prepareContext() {
        const context = calendarContext();
        const {id, calendar} = context;
        this.context = context;
        if (!calendar?.months?.values?.length) return {missing: true};
        const now = game.time.worldTime;
        this.today = startOfDay(calendar, now);
        if (this.calendarId !== id || this.selected == null) {
            if (this.calendarId) this.selected = undefined;
            this.selected ??= this.today;
            this.calendarId = id;
        }
        this.selected = startOfDay(calendar, this.selected);
        const month = monthGrid(calendar, this.selected);
        const units = clockUnits(calendar);
        const allowWeather = weatherEnabled() && game.user.isGM;
        const region = allowWeather ? regionNow() : "";
        const setting = loreSetting(context);
        const cacheKey = JSON.stringify([id, month.start, this.today, region, game.i18n.lang, game.user.isGM]);
        if (this.monthCache?.key !== cacheKey) {
            const occurrences = new Map();
            for (const journal of eventsFor(id)) {
                const metadata = eventData(journal);
                const event = prepareEvent(calendar, metadata);
                if (!event || event.start >= month.end || !event.repeats && event.end < month.start) continue;
                const row = {id: journal.id, name: journal.name, allDay: metadata.allDay,
                    hour: clock({hour: metadata.startDate.hour ?? 0, minute: metadata.startDate.minute ?? 0}),
                    private: (journal.ownership?.default ?? 0) < 2};
                const end = event.repeats ? month.end - units.day : Math.min(event.end, month.end - units.day);
                for (let time = Math.max(month.start, event.start); time <= end; time += units.day) {
                    if (event.repeats && !occursOn(calendar, event, time)) continue;
                    if (!occurrences.has(time)) occurrences.set(time, []);
                    occurrences.get(time).push(row);
                }
            }
            const moons = moonsFor(context);
            const days = Array.from({length: month.length}, (_, index) => {
                const day = month.start + index * units.day;
                const p = calendar.timeToComponents(day);
                const festival = calendar.findFestivalDay?.(p);
                const weather = allowWeather ? weatherView(planFor(context, day, region)) : null;
                const notes = occurrences.get(day) ?? [];
                const normalize = name => name.toLowerCase().replaceAll("’", "'");
                const lore = loreEntries(setting, calendar, p)
                    .filter(item => item.year == null || game.user.isGM || day <= this.today)
                    .filter(item => !notes.some(note => [item.en[0], item.ru[0]].some(name => normalize(name) === normalize(note.name))))
                    .map(loreView);
                const phases = moons.map(moon => moonView(calendar, moon, day + units.day / 2));
                return {day, number: index + 1, date: date(calendar, day), weather, festival: festival && intl(festival.name),
                    events: notes, lore, phases, today: day === this.today};
            });
            this.monthCache = {key: cacheKey, days};
        }
        const all = this.monthCache.days;
        const selected = all.find(entry => entry.day === this.selected);
        const columns = Math.min(calendar.days.values?.length || 7, 60);
        const festivalMonth = calendar.months.values[month.month].intercalary;
        const cells = all.filter(day => festivalMonth || !day.festival).map(day => ({...day, selected: day.day === this.selected}));
        const current = calendar.timeToComponents(now);
        const p = calendar.timeToComponents(this.selected);
        const sunlight = (fn, fraction) => {
            const hours = calendar[fn]?.(p) ?? units.hoursPerDay * fraction;
            const minutes = Math.round(hours * units.minutesPerHour);
            return clock({hour: Math.floor(minutes / units.minutesPerHour), minute: minutes % units.minutesPerHour});
        };
        const sun = weatherEnabled() && solarTime({calendar, worldTime: this.selected, components: p}, regionNow());
        const formatSolar = minutes => clock({hour: Math.floor(minutes / units.minutesPerHour), minute: minutes % units.minutesPerHour});
        const agenda = all.flatMap(entry => entry.events.map(e => ({...e, day: entry.day, number: entry.number})));
        const loreAgenda = new Map();
        for (const entry of all) for (const item of entry.lore) {
            if (!loreAgenda.has(item.id)) loreAgenda.set(item.id, {...item, number: entry.number});
        }
        const name = calendar.seasons?.values?.[p.season]?.name;
        const season = calendarSeason(name, name && intl(name));
        const scene = sceneNow();
        const shown = scene?.getFlag(C.ID, "weatherReport");
        const currentDay = calendarDay({calendar, worldTime: now, components: current}, intl);
        const actual = !game.user.isGM && weatherEnabled() && selected?.today && shown?.day === currentDay.day && shown.effect === scene.weather
            && shown.config && (shown.dice || shown.conditions) ? weatherView({
                result: calculateWeather(shown.config, currentDay, shown.dice, shown.conditions)
            }) : null;
        return {
            gm: game.user.isGM, allowWeather, selected, title: intl(calendar.months.values[month.month].name),
            year: month.year + (calendar.years?.yearZero ?? 0), currentDate: date(calendar, this.today), time: clock(current),
            era: setting && setting !== "sigil" ? t("lore.era." + setting) : null,
            chronicle: Boolean(setting), sigil: setting === "sigil", loreAgenda: Array.from(loreAgenda.values()),
            columns, headings: Array.from({length: columns}, (_, i) => intl(calendar.days.values?.[i]?.abbreviation || calendar.days.values?.[i]?.name || String(i + 1))),
            pad: Array.from({length: festivalMonth ? 0 : Math.max(0, Math.min(columns - 1, month.weekday ?? 0))}),
            cells, festivals: festivalMonth ? [] : all.filter(day => day.festival).map(day => ({...day, selected: day.day === this.selected})),
            agenda: agenda.slice(0, 40), extraEvents: Math.max(0, agenda.length - 40),
            season: season !== "other" ? t("season-" + season) : name ? intl(name) : t("noSeason"),
            sunrise: sun ? formatSolar(sun.sunrise) : sunlight("sunrise", .25),
            sunset: sun ? formatSolar(sun.sunset) : sunlight("sunset", .75),
            moons: selected?.phases.map(moon => ({...moon, fullDate: Number.isFinite(moon.fullDay) ? date(calendar, moon.fullDay) : null,
                newDate: Number.isFinite(moon.newDay) ? date(calendar, moon.newDay) : null})),
            region: allowWeather ? intl(C.ID + ".weatherReport.region." + region) : null,
            canUndo: allowWeather && canUndoForecast(context), actual
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        MasterCalendar.instance = this;
        const grid = this.element.querySelector(".mc-grid");
        const day = this.context.calendar && clockUnits(this.context.calendar).day;
        grid?.addEventListener("keydown", event => {
            const step = {ArrowLeft: -1, ArrowRight: 1, ArrowDown: context.columns, ArrowUp: -context.columns}[event.key];
            const target = event.target.closest("[data-day]");
            if (!step || !target) return;
            event.preventDefault();
            this.choose(Number(target.dataset.day) + day * step, true).catch(fail);
        });
        if (this.focusDay) {
            this.focusDay = false;
            this.element.querySelector(`[data-day="${this.selected}"]`)?.focus({preventScroll: true});
        }
    }

    _onClose(options) {
        cancelAnimationFrame(this.refreshFrame);
        this.refreshFrame = null;
        if (MasterCalendar.instance === this) MasterCalendar.instance = null;
        return super._onClose(options);
    }
}

class CalendarSettings extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-calendar-settings", classes: ["master-calendar-settings"],
        position: {width: 520, height: "auto"}, window: {title: labels + "settings", icon},
        actions: {
            open() { return showCalendar(); },
            exportMaster() { try { download(false); } catch (error) { fail(error); } },
            exportSimple() { try { download(true); } catch (error) { fail(error); } },
            importFile() { this.element.querySelector("[data-import-file]").click(); },
            async useCalendar() {
                if (!requireGM()) return;
                const select = this.element.querySelector("[name=calendar]");
                try {
                    const active = select.value || null;
                    const profiles = readSettings().profiles;
                    if (active === planescapeId && !profiles.some(profile => profile.id === active)) {
                        const seconds = mod(secondsOf(game.time.components, {hour: 3600, secondsPerMinute: 60}), 86400);
                        await saveCalendarSettings({active, profiles: [...profiles, planescapeProfile(game.time.worldTime, seconds)]});
                    } else {
                        await saveCalendarSettings({active});
                    }
                    await this.render();
                } catch (error) { fail(error); }
            },
            async sceneWeather() {
                if (!requireGM()) return;
                const scene = sceneNow();
                try {
                    const value = this.element.querySelector("[name=autoWeather]").checked;
                    if (scene?.canUserModify(game.user, "update")) await scene.setFlag(C.ID, "calendarAutoWeather", value);
                } catch (error) { fail(error); }
            }
        }
    };
    static PARTS = {body: {template: ROOT + "/templates/master-calendar-settings.hbs"}};
    async _prepareContext() {
        const data = readSettings();
        const scene = sceneNow();
        return {profiles: data.profiles.map(profile => ({id: profile.id, name: intl(profile.config.name), selected: data.active === profile.id})),
            planescapeAvailable: !data.profiles.some(profile => profile.id === planescapeId), native: !data.active,
            scene: weatherEnabled() && scene?.name, auto: scene?.getFlag(C.ID, "calendarAutoWeather") === true};
    }
    _onRender(context, options) {
        super._onRender(context, options);
        this.element.querySelector("[data-import-file]").addEventListener("change", async event => {
            const file = event.target.files[0];
            event.target.value = "";
            if (this.importing) return;
            this.importing = true;
            try { await importDialog(file); } catch (error) { fail(error); }
            finally { this.importing = false; if (this.rendered) this.render().catch(fail); }
        });
    }
}
const openSettings = () => new CalendarSettings().render({force: true}).catch(fail);

export function openForecastPlanner() {
    const context = calendarContext();
    if (!context.calendar) return;
    return weatherDialog(context, startOfDay(context.calendar, game.time.worldTime)).catch(fail);
}

const notified = new Set();
function remindEvents(time, change) {
    if (!activeGM() || !Number.isFinite(change) || change <= 0) return;
    const {id, calendar} = calendarContext();
    if (!calendar) return;
    const units = clockUnits(calendar);
    const day = startOfDay(calendar, time);
    for (const journal of eventsFor(id)) {
        const data = eventData(journal);
        if (!data.remind) continue;
        const event = prepareEvent(calendar, data);
        if (!event || !occursOn(calendar, event, day)) continue;
        const moment = day + (data.allDay ? 0 : secondsOf(data.startDate, units));
        const key = journal.id + ":" + moment;
        if (moment <= time && moment > time - change && !notified.has(key)) {
            notified.add(key);
            ui.notifications.info(t("eventReminder", {name: journal.name}));
        }
    }
}

Hooks.once("init", () => {
    game.settings.register(C.ID, setting, {scope: "world", config: false, type: Object,
        default: {active: null, profiles: [], moons: {}}, onChange: () => MasterCalendar.instance?.refresh()});
});

onComponentSetup(key, () => {
    game.settings.registerMenu(C.ID, key, {
        name: labels + "title", label: labels + "open", hint: labels + "hint", icon, type: MasterCalendar, restricted: false
    });
    game.settings.registerMenu(C.ID, "masterCalendarSettings", {
        name: labels + "settings", label: labels + "manage", hint: labels + "transferHint", icon, type: CalendarSettings, restricted: true
    });
    Hooks.on("dnd5e.prepareCalendarButtons", (_hud, buttons) => {
        if (!buttons.some(button => button.action === key)) buttons.push({action: key, icon, position: "end", tooltip: t("title"), onClick: () => showCalendar()});
    });
    const refresh = (journal, changes) => {
        if (calendarDocumentChanged(journal, changes)) MasterCalendar.instance?.refresh();
    };
    for (const hook of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) Hooks.on(hook, refresh);
    Hooks.on("updateUser", user => {
        if (user.id === game.user.id) {
            invalidateIndex();
            MasterCalendar.instance?.refresh();
        }
    });
    Hooks.on("updateSetting", doc => {
        if (doc.key === C.ID + ".weatherRegion") { MasterCalendar.instance?.refresh(); syncForecast(); }
    });
    Hooks.on("updateScene", (scene, changes) => {
        if (!game.user.isGM && scene.id === sceneNow()?.id
            && (Object.hasOwn(changes, "weather") || changes.flags?.[C.ID]?.weatherReport)) MasterCalendar.instance?.refresh();
    });
    Hooks.on("updateWorldTime", (time, change) => {
        MasterCalendar.instance?.timeChanged();
        syncForecast();
        remindEvents(time, change);
    });
    Hooks.on("canvasReady", syncForecast);
});
