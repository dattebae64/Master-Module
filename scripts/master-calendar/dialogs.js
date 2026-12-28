import {Constants as C} from "../requests/constants.js";
import {clockUnits, dateLabel, dayOfDate, startOfDay} from "./dates.js";
import {activeGM, createEvent, importCalendars, masterBackup, moonsFor, readMaster, saveCalendarSettings, simpleBackup, withCalendarWrite, eventData} from "./store.js";
import {fromComponents, newMoon, parseFile, readSimple, FORMAT} from "./transfer.js";
import {applyForecast, planFor, previewRange, regionNow, setForecast, sceneNow, weatherConfig} from "./weather.js";
import {precipitationTypes, winds} from "../weather-report/weather.js";

export const t = (key, values) => values ? game.i18n.format(C.ID + ".masterCalendar." + key, values) : game.i18n.localize(C.ID + ".masterCalendar." + key);
export const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
export const intl = name => game.i18n.localize(name);
const dialog = () => foundry.applications.api.DialogV2;
const group = (name, control) => `<label class="mc-field"><span>${t(name)}</span>${control}</label>`;
const input = (name, value, attrs = "") => group(name, `<input name="${name}" value="${escape(value)}" ${attrs}>`);
const checkbox = (name, checked = false) => group(name, `<input type="checkbox" name="${name}" ${checked ? "checked" : ""}>`);
const select = (name, items, chosen) => group(name, `<select name="${name}">${items.map(([id, text]) =>
    `<option value="${escape(id)}" ${String(id) === String(chosen) ? "selected" : ""}>${escape(text)}</option>`).join("")}</select>`);
const title = (calendar, time) => dateLabel(calendar, time, intl, true);
const formData = form => Object.fromEntries(new FormData(form));
export function fail(error) {
    console.error(C.ID + " | Master Calendar", error);
    ui.notifications.error(t("error", {detail: error.message}));
}

export function requireGM() {
    if (!activeGM()) {
        ui.notifications.warn(t("activeGM"));
        return false;
    }
    return true;
}

export async function pickDate(calendar, selected) {
    const parts = calendar.timeToComponents(selected);
    const offset = calendar.years?.yearZero ?? 0;
    const months = calendar.months.values;
    const value = await formDialog("jump", `
        ${input("year", parts.year + offset, 'required type="number" step="1" min="-1000000" max="1000000"')}
        ${select("dateMonth", months.map((month, i) => [i, intl(month.name)]), parts.month)}
        ${input("dayNumber", parts.dayOfMonth + 1, 'required type="number" step="1" min="1"')}`, {
        action: "jump",
        prepare(form) {
            if (!form) return;
            const update = () => {
                const year = Number(form.elements.year.value) - offset;
                const month = months[Number(form.elements.dateMonth.value)];
                const days = calendar.isLeapYear(year) ? month.leapDays ?? month.days : month.days;
                const field = form.elements.dayNumber;
                field.max = days;
                field.setCustomValidity(days ? "" : t("missingMonth"));
                if (days && Number(field.value) > days) field.value = days;
            };
            update();
            form.addEventListener("change", update);
        }
    });
    if (!value || typeof value !== "object") return null;
    return dayOfDate(calendar, {year: Number(value.year) - offset, month: Number(value.dateMonth), day: Number(value.dayNumber) - 1});
}

function formDialog(name, body, {action = "save", prepare} = {}) {
    return dialog().wait({
        window: {title: t(name)}, classes: ["mc-dialog"], modal: true, rejectClose: false, content: body,
        render: (_event, app) => prepare?.(app.element.matches("form") ? app.element : app.element.querySelector("form")),
        buttons: [
            {action: "cancel", label: t("cancel")},
            {action, label: t(action), default: true,
                callback: (_event, button) => button.form.reportValidity() ? formData(button.form) : null}
        ]
    });
}

export async function goToTime(context, date) {
    if (!requireGM()) return;
    const {calendar} = context;
    const units = clockUnits(calendar);
    const parts = calendar.timeToComponents(game.time.worldTime);
    const range = (key, val, min, max) => input(key, val, `required type="number" step="1" min="${min}" max="${max}"`);
    const value = await formDialog("setTime", `<p>${escape(title(calendar, date))}</p>
        <div class="mc-columns">${range("hour", parts.hour, 0, units.hoursPerDay - 1)}${range("minute", parts.minute, 0, units.minutesPerHour - 1)}</div>
        <p>${t("timeHint")}</p>`, {action: "setTime"});
    if (!value || typeof value !== "object" || !requireGM()) return;
    const time = date + Number(value.hour) * units.hour + Number(value.minute) * units.secondsPerMinute;
    if (time < game.time.worldTime && !await dialog().confirm({window: {title: t("setTime")}, content: `<p>${t("rewind")}</p>`, rejectClose: false})) return;
    if (requireGM()) await game.time.set(time);
}

export async function eventDialog(context, date, journal) {
    if (!requireGM()) return;
    const current = journal && eventData(journal);
    const {calendar} = context;
    const day = fromComponents(calendar, date);
    const units = clockUnits(calendar);
    const result = await formDialog(current ? "editEvent" : "newEvent", `<p>${escape(title(calendar, date))}</p>
        ${input("name", journal?.name ?? "", 'required maxlength="220"')}
        <div class="mc-columns">
            ${input("hour", current?.startDate.hour ?? 0, `required type="number" min="0" max="${units.hoursPerDay - 1}"`)}
            ${input("minute", current?.startDate.minute ?? 0, `required type="number" min="0" max="${units.minutesPerHour - 1}"`)}
        </div>
        ${checkbox("allDay", current?.allDay ?? true)}
        ${select("repeat", [0, 1, 2, 3].map(id => [id, t("repeat" + id)]), current?.repeats ?? 0)}
        ${checkbox("publicEvent", (journal?.ownership?.default ?? 0) >= 2)}
        ${checkbox("remind", current?.remind ?? false)}
        ${current ? "" : group("description", '<textarea name="description" rows="3" maxlength="16000"></textarea>')}`);
    if (!result || typeof result !== "object") return;
    const allDay = result.allDay === "on";
    const when = {hour: allDay ? 0 : Number(result.hour), minute: allDay ? 0 : Number(result.minute), seconds: 0};
    const startDate = {...(current?.startDate ?? day), ...when};
    const endDate = current && ["year", "month", "day"].some(key => current.startDate[key] !== current.endDate[key])
        ? current.endDate : startDate;
    const permissions = {...journal?.ownership, default: result.publicEvent === "on" ? 2 : 0};
    const fields = {startDate, endDate, allDay, repeats: Number(result.repeat), remind: result.remind === "on"};
    if (!result.name.trim()) return;
    if (journal) {
        return withCalendarWrite(() => journal.update({name: result.name.trim(), ownership: permissions,
            ["flags." + C.ID + ".calendarEvent"]: {...current, ...fields}}));
    }
    return createEvent({id: foundry.utils.randomID(), calendarId: context.id, title: result.name.trim(),
        ownership: permissions, ...fields, pages: result.description.trim()
            ? [{name: t("description"), type: "text", text: {content: "<p>" + escape(result.description).replaceAll("\n", "<br>") + "</p>", format: 1}}] : []});
}

export async function moonDialog(context, date, moon) {
    if (!requireGM()) return;
    const {calendar} = context;
    const defaultDate = fromComponents(calendar, date);
    const value = await formDialog(moon ? "editMoon" : "newMoon", `
        ${input("name", moon?.name ?? "", 'required maxlength="120"')}
        <div class="mc-columns">
            ${input("period", moon?.cycleLength ?? 30, 'required type="number" step=".001" min=".01" max="100000"')}
            ${input("color", moon?.color ?? "#f5d894", 'required type="color"')}
        </div>
        ${checkbox("anchorMoon", !moon)}
        <p>${escape(title(calendar, date))}</p>`);
    if (!value || typeof value !== "object" || !value.name.trim()) return;
    const anchor = value.anchorMoon === "on" || !moon ? defaultDate : moon.firstNewMoon;
    const entry = newMoon(value.name.trim(), value.color, Number(value.period), anchor, moon?.id ?? foundry.utils.randomID());
    if (moon?.phases?.length) {
        entry.phases = moon.phases.map(phase => ({...phase, length: phase.length * entry.cycleLength / moon.cycleLength}));
        entry.cycleDayAdjust = moon.cycleDayAdjust;
    }
    if (moon && value.anchorMoon !== "on") entry.firstNewMoon = moon.firstNewMoon;
    const all = moonsFor(context).filter(item => item.id !== entry.id);
    await saveCalendarSettings({moons: {...game.settings.get(C.ID, "masterCalendarData").moons, [context.id]: [...all, entry]}});
}

export async function removeMoon(context, id) {
    if (!requireGM() || !await dialog().confirm({window: {title: t("removeMoon")}, content: `<p>${t("removeMoon")}</p>`, rejectClose: false})) return;
    await saveCalendarSettings({moons: {...game.settings.get(C.ID, "masterCalendarData").moons,
        [context.id]: moonsFor(context).filter(moon => moon.id !== id)}});
}

export async function weatherDialog(context, selected, editing = false) {
    if (!requireGM()) return;
    const region = regionNow();
    const {calendar} = context;
    const now = startOfDay(calendar, game.time.worldTime);
    const tomorrow = now + clockUnits(calendar).day;
    const entry = planFor(context, selected, region);
    const opts = [[String(selected), title(calendar, selected)]];
    if (tomorrow !== selected) opts.push([String(tomorrow), t("tomorrow") + " · " + title(calendar, tomorrow)]);
    const method = [["roll", t("roll")], ["manual", t("manual")]];
    if (weatherConfig().edition === "2024") method.splice(1, 0, ["stage", t("stage")]);
    const spans = ["day", "week", "month", "whole"].filter(span => span !== "week" || calendar.days.values?.length);
    const result = await formDialog(editing ? "manual" : "forecast", `
        <p>${escape(intl(C.ID + ".weatherReport.region." + region))} · D&amp;D ${weatherConfig().edition}</p>
        ${editing ? `<p>${escape(title(calendar, selected))}</p>` : select("start", opts, selected === now ? tomorrow : selected) +
            select("span", spans.map(span => [span, t(span)]), "day") + select("method", method, "roll")}
        <section data-manual>${input("temperature", Number((entry?.result.celsius ?? 12).toFixed(1)), 'required type="number" step=".1" min="-150" max="150"')}
            ${select("wind", winds.map(w => [w, t("wind-" + w)]), entry?.result.wind)}
            ${select("precipitation", precipitationTypes.map(p => [p, t("precip-" + p.replace(".", "-"))]),
                entry?.result.precipitation === "none" ? "none" : entry && entry.result.form + "." + entry.result.precipitation)}
            ${checkbox("lock", true)}
        </section>
        ${editing ? "" : checkbox("replace")}
        <p class="mc-range-summary" data-summary aria-live="polite"></p>`, {
        prepare(form) {
            if (!form) return;
            function update() {
                const f = formData(form);
                const manual = editing || f.method === "manual";
                form.querySelector("[data-manual]").hidden = !manual;
                for (const control of form.querySelectorAll("[data-manual] input, [data-manual] select")) control.disabled = !manual;
                if (editing) return;
                const range = previewRange(context, Number(f.start), f.span, f.replace === "on", region);
                form.querySelector("[data-summary]").textContent = t("range", {
                    start: title(calendar, range.all[0]), end: title(calendar, range.all.at(-1)), count: range.days.length, locked: range.locked
                });
            }
            update();
            form.addEventListener("change", update);
        }
    });
    if (!result || typeof result !== "object") return;
    const count = await setForecast(context, editing ? selected : Number(result.start), editing ? "day" : result.span, {
        region, method: editing ? "manual" : result.method, edit: editing, replace: result.replace === "on", temperature: Number(result.temperature),
        wind: result.wind, precipitation: result.precipitation, lock: result.lock === "on"
    });
    ui.notifications.info(t("forecastSaved", {count}));
}

export async function applyToday(context, day) {
    if (!requireGM()) return;
    if (await applyForecast(context, day, sceneNow())) ui.notifications.info(t("applied"));
    else ui.notifications.warn(t("applyHint"));
}

export function download(simple) {
    if (!game.user.isGM) return;
    const safeWorld = game.world.id.replace(/[^\w-]/g, "-");
    const suffix = new Date().toISOString().slice(0, 10);
    const data = simple ? simpleBackup() : masterBackup();
    foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json",
        (simple ? "simple-calendar" : "master-calendar") + "-" + safeWorld + "-" + suffix + ".json");
}

export async function importDialog(file) {
    if (!requireGM() || !file) return;
    if (file.size > 32 * 1024 * 1024) throw new RangeError(t("fileSize"));
    const json = parseFile(await file.text());
    const fromMaster = json.format === FORMAT;
    const data = fromMaster ? readMaster(json) : readSimple(json, game.time.worldTime);
    const extra = !fromMaster && data.extra ? readMaster(data.extra) : null;
    const profiles = new Map([...extra?.profiles ?? [], ...data.profiles].map(p => [p.id, p.config.name]));
    const backup = fromMaster ? data : extra;
    const value = await formDialog("import", `
        <p>${t("importSummary", {calendars: data.profiles.length, events: data.events.length, weather: (extra ?? data).forecasts?.length ?? 0})}</p>
        <p>${t("importHint")}</p>
        ${select("activate", [["", t("keepClock")], ...profiles], "")}
        ${Number.isSafeInteger(backup?.time) ? checkbox("restoreClock") : ""}
        ${extra ? checkbox("masterExtras", true) : ""}`, {action: "import"});
    if (!value || typeof value !== "object") return;
    let payload = data;
    if (extra && value.masterExtras === "on") {
        const chosen = data.profiles.find(p => p.id === value.activate && !extra.profiles.some(profile => profile.id === p.id));
        payload = chosen ? {
            ...extra, profiles: [...extra.profiles, chosen],
            events: [...extra.events, ...data.events.filter(e => e.calendarId === chosen.id)]
        } : extra;
    }
    const count = await importCalendars(payload, value.activate);
    if (value.restoreClock === "on" && Number.isSafeInteger(backup?.time) && requireGM()) await game.time.set(backup.time);
    ui.notifications.info(t("imported", {count}));
}
