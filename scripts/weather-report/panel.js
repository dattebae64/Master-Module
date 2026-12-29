import {Constants as C, localize} from "../requests/constants.js";
import {automation, editionFor, planSlot, regionOf, registerAutomation, roll, setAutomation} from "./automation.js";
import {installZones, mapping, regionFor, regionId, zoneInfo} from "./calendaria.js";
import {calculate, dates, dayKey, rollDay} from "./plan.js";

const key = "weatherPlans";
const compare = (a, b) => a.year - b.year || a.month - b.month || a.dayOfMonth - b.dayOfMonth;
const states = new WeakMap();
const label = id => localize("weatherReport." + id);
const text = id => label("plus." + id);
const service = () => globalThis.CALENDARIA?.api;
const setting = name => game.settings.get("calendaria", name);
const saved = () => game.settings.get(C.ID, key);
const report = error => {
    console.error(C.ID, "Weather Report+", error);
    ui.notifications.error(text("failed"));
};

export function openPicker() {
    if (!game.user.isGM) return;
    const existing = document.getElementById("calendaria-weather-picker");
    if (existing) return existing.querySelector('[name="sceneZone"]')?.focus();
    const open = globalThis.CALENDARIA?.apps?.MiniCal?._onOpenWeatherPicker;
    if (open) return open().catch(report);
    ui.notifications.warn(text("failed"));
}

function context(root) {
    const scene = game.scenes.active;
    const calendar = service()?.getActiveCalendar?.();
    if (!scene || !calendar) return;
    const info = zoneInfo(scene);
    const zone = info.zones.find(z => z.id === info.active);
    const date = calendar.timeToComponents(game.time.worldTime);
    const today = dayKey(date);
    const period = root.querySelector(".period-tab.active")?.dataset.periodId;
    const id = JSON.stringify([info.calendar, zone?.id]);
    const stamp = JSON.stringify([scene.id, id, today, period]);
    const region = regionOf(scene, zone);
    return {calendar, zone, info, today, date, id, stamp, region};
}

function node(tag, className, value) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (value != null) item.textContent = value;
    return item;
}

function button(caption, action, css, hint) {
    const item = node("button", css, caption);
    item.type = "button";
    if (hint) item.title = hint;
    item.addEventListener("click", event => {
        event.stopPropagation();
        Promise.resolve().then(action).catch(report);
    });
    return item;
}

function select(title, values, current, action) {
    const field = node("select");
    field.setAttribute("aria-label", title);
    for (const [value, name] of values) field.add(new Option(name, value, false, value === current));
    field.addEventListener("change", () => action(field.value));
    return field;
}

function dateLabel(calendar, date) {
    const month = calendar.monthsArray?.[date.month]?.name;
    return [date.dayOfMonth + 1, month && game.i18n.localize(month)].filter(Boolean).join(" ");
}

function nativeLabel(root, field, value) {
    const options = root.querySelector('[name="' + field + '"]')?.options;
    return Array.from(options ?? []).find(o => o.value === String(value))?.text.trim() ?? String(value);
}

// Selecting a native preset renders the form again. Only overlay values after that render.
// Calendaria handles Save, including period selection, units, effects, permissions and history.
export function fillFields(root, day, fahrenheit) {
    const values = {
        customTemp: fahrenheit ? Math.round(day.temperature * 9 / 5 + 32) : day.temperature,
        windSpeed: day.wind.speed, windDirectionCompass: day.wind.direction,
        precipType: day.precipitation.type, precipIntensity: day.precipitation.intensity
    };
    const fields = Object.keys(values).map(name => root.querySelector('[name="' + name + '"]'));
    if (fields.some(el => !el || (el.options && !Array.from(el.options).some(o => o.value === String(values[el.name]))))) return false;
    for (const field of fields) field.value = values[field.name];
    // An input event on .details switches the picker into custom weather mode.
    const intensity = root.querySelector(".precip-intensity-label");
    if (intensity) intensity.textContent = Math.round(values.precipIntensity * 100) + "%";
    fields[0].dispatchEvent(new Event("change", {bubbles: true}));
    return true;
}

let installing = false;
export async function addZones(regional, calendarId) {
    if (installing || !game.user.isGM) return false;
    installing = true;
    try {
        if (!await installZones(game.scenes.active, calendarId, regional)) throw Error("Zone installation failed");
        ui.notifications.info(text("installed"));
        return true;
    } catch (error) {
        report(error);
        return false;
    } finally {
        installing = false;
    }
}

const expanded = new WeakSet();

function attachDrawer(app) {
    const root = app.element;
    const bar = root.querySelector(".zone-info-bar .form-fields");
    if (!bar) return;
    root.querySelector(".wrp-toggle")?.remove();
    const toggle = button("WR+", () => {
        if (expanded.has(app)) {
            expanded.delete(app);
            root.querySelector(".wrp")?.remove();
            toggle.focus({preventScroll: true});
        } else {
            expanded.add(app);
            renderPanel(app);
            const panel = root.querySelector(".wrp");
            panel?.classList.add("wrp-enter");
            panel?.focus({preventScroll: true});
        }
        toggle.setAttribute("aria-expanded", String(expanded.has(app)));
    }, "wrp-toggle", "Weather Report+");
    toggle.prepend(node("i", "fa-solid fa-dice-d20"));
    toggle.setAttribute("aria-expanded", String(expanded.has(app)));
    toggle.setAttribute("aria-controls", "master-weather-drawer");
    bar.prepend(toggle);
    if (expanded.has(app) || states.get(app)?.pending) {
        renderPanel(app);
        if (!expanded.has(app)) root.querySelector(".wrp")?.remove();
    }
}

function renderPanel(app) {
    const root = app.element;
    const columns = root?.querySelector(".content .columns");
    if (!columns || !game.user.isGM) return;
    root.querySelector(".wrp")?.remove();
    const panel = node("aside", "wrp");
    panel.id = "master-weather-drawer";
    panel.tabIndex = -1;
    panel.setAttribute("aria-label", "Weather Report+");
    const dismiss = () => root.querySelector(".wrp-toggle")?.click();
    panel.addEventListener("keydown", event => {
        if (event.key !== "Escape" || event.target.tagName === "SELECT") return;
        event.preventDefault();
        event.stopPropagation();
        dismiss();
    });
    columns.prepend(panel);
    const ctx = context(root);
    if (!ctx) return panel.append(node("p", null, text("failed")));
    const {info, calendar, zone, today, region} = ctx;
    let state = states.get(app);
    if (state?.stamp !== ctx.stamp) {
        state = {stamp: ctx.stamp, mode: state?.mode ?? saved().mode ?? "enhanced",
            edition: state?.edition ?? editionFor()};
        states.set(app, state);
    }
    const valid = () => game.user.isGM && app.rendered && context(root)?.stamp === state.stamp &&
        states.get(app) === state;
    const refresh = () => { if (expanded.has(app)) renderPanel(app); };
    const title = node("div", "wrp-title");
    title.append(node("i", "fa-solid fa-cloud-sun"), node("strong", null, "Weather Report+"));
    const close = button("", dismiss, "wrp-close", label("close"));
    close.setAttribute("aria-label", label("close"));
    close.append(node("i", "fa-solid fa-chevron-left"));
    title.append(close);
    panel.append(title);
    const controls = node("div", "wrp-row");
    controls.append(select(text("mode"), [["enhanced","D&D Enhanced"], ["raw","D&D RAW"], ["native","Calendaria"]],
        state.mode, mode => {
            state.mode = mode;
            state.selected = null;
            game.settings.set(C.ID, key, {...saved(), mode}).catch(report);
            refresh();
        }));
    if (state.mode !== "native") controls.append(select(label("rules"), [["2014","2014"],["2024","2024"]],
        state.edition, value => { state.edition = value; game.settings.set(C.ID, key, {...saved(), edition: value}).catch(report); refresh(); }));
    panel.append(controls);
    const auto = node("label", "wrp-row");
    auto.append(node("strong", null, text("auto")), select(text("auto"), [
        ["manual", text("manual")], ["native", "Calendaria"], ["enhanced", "WR+ Enhanced"], ["raw", "WR+ RAW"]
    ], automation(), async value => {
        panel.inert = true;
        try {
            await setAutomation(value);
            if (["enhanced", "raw"].includes(value)) {
                state.mode = value;
                await game.settings.set(C.ID, key, {...saved(), mode: value, edition: state.edition});
            }
        } catch (error) { report(error); }
        finally { panel.inert = false; refresh(); }
    }));
    auto.title = text("autoHint");
    panel.append(auto);
    if (["enhanced", "raw"].includes(automation()) && automation() !== state.mode) {
        panel.append(node("small", null, text("different")));
    }
    const install = async regional => {
        panel.inert = true;
        try {
            if (await addZones(regional, info.calendar) && app.rendered) await app.render();
        } finally { panel.inert = false; }
    };
    const missing = Object.keys(mapping).filter(r => !info.zones.some(z => z.id === regionId(r) ||
        game.i18n.localize(z.name) === label("region." + r)));
    if (missing.length || info.missing.length) {
        const setup = node("details", "wrp-setup");
        setup.open = !zone;
        setup.append(node("summary", null, text("zones")));
        if (missing.length) setup.append(button(text("regions") + " · " + missing.length, () => install(true)));
        if (info.missing.length) setup.append(button(text("install") + " · " + info.missing.length, () => install(false)));
        setup.append(node("small", null, text("choose")));
        panel.append(setup);
    }
    if (!zone) return panel.append(node("p", null, text("choose")));
    const format = row => service().formatTemperature(row.temperature);
    if (region && !regionFor(zone)) panel.append(node("small", null, label("region." + region)));
    if (state.mode === "native") {
        panel.append(node("p", null, text("native")));
        const days = service().getWeatherForecast({zoneId: zone.id});
        for (const day of days) panel.append(node("div", "wrp-native", [dateLabel(calendar, day),
            game.i18n.localize(day.preset.label), format(day)].join(" · ")));
        return;
    }

    const slot = planSlot(info.calendar, zone.id, state.mode, state.edition, region);
    const plan = saved().plans?.find(p => p.slot === slot);
    const rows = plan?.rows?.filter(row => compare(row.date, ctx.date) >= 0) ?? [];
    const current = rows.findIndex(row => dayKey(row.date) === today);
    const selected = rows.findIndex(row => dayKey(row.date) === state.selected);
    const index = selected >= 0 ? selected : Math.max(current, 0);
    const day = rows[index];
    const load = row => {
        if (!valid() || dayKey(row.date) !== today) return ui.notifications.warn(label("changed"));
        const preset = Array.from(root.querySelectorAll('[data-action="selectWeather"]'))
            .find(b => b.dataset.presetId === row.preset);
        if (!preset || preset.disabled) return ui.notifications.warn(text("failed"));
        state.pending = row;
        preset.click();
    };
    let filled = false;
    if (state.pending) {
        const row = state.pending;
        delete state.pending;
        if (root.querySelector(".weather-btn.active")?.dataset.presetId !== row.preset ||
            !fillFields(root, row, setting("temperatureUnit") === "fahrenheit")) ui.notifications.warn(text("failed"));
        else {
            filled = true;
            // Do not submit a staged roll to another scene if the GM changes maps mid-edit.
            const form = root.matches("form") ? root : root.querySelector("form");
            if (form && !state.guard) {
                state.guard = event => {
                    if (states.get(app) !== state) {
                        form.removeEventListener("submit", state.guard, true);
                        return;
                    }
                    if (valid()) return;
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    ui.notifications.warn(label("changed"));
                    app.render().catch(report);
                };
                form.addEventListener("submit", state.guard, true);
            }
        }
    }

    async function generate(span, stat) {
        if (!valid() || state.busy) return ui.notifications.warn(label("changed"));
        state.busy = true;
        panel.inert = true;
        panel.setAttribute("aria-busy", "true");
        try {
            const days = stat ? [day.date] : dates(calendar, game.time.worldTime, span);
            const next = rows.slice();
            let previous = stat ? day.before : service().getCurrentWeather(zone.id);
            for (const date of days) {
                if (!valid()) return ui.notifications.warn(label("changed"));
                const dice = await rollDay(state.mode, day?.dice, stat, roll, region);
                const before = previous && {temperature: previous.temperature, wind: previous.wind};
                const weather = calculate({zone, region, mode: state.mode, edition: state.edition, previous: before,
                    inertia: setting("weatherInertia"), season: calendar.getCurrentSeason(date), dice});
                const row = {...weather, date, before};
                const old = next.findIndex(entry => dayKey(entry.date) === dayKey(date));
                if (old >= 0) next[old] = row;
                else next.push(row);
                previous = row;
            }
            if (!valid()) return ui.notifications.warn(label("changed"));
            next.sort((a, b) => compare(a.date, b.date));
            const data = saved();
            const plans = (data.plans ?? []).filter(p => p.slot !== slot);
            plans.push({slot, rows: next});
            await game.settings.set(C.ID, key, {...data, plans, mode: state.mode});
            globalThis.foundry?.applications?.instances?.get("calendaria-big-cal")?.render();
            state.selected = dayKey(days[0]);
            if (state.selected === today) load(next.find(row => dayKey(row.date) === today));
            else refresh();
        } finally {
            state.busy = false;
            panel.inert = false;
            panel.removeAttribute("aria-busy");
        }
    }

    const spans = node("div", "wrp-row wrp-roll");
    for (const span of ["day","week","month"]) {
        if (span === "month" && calendar.isMonthless) continue;
        const b = button(text(span), () => generate(span), null, text("generate"));
        b.prepend(node("i", "fa-solid fa-dice-d20"));
        spans.append(b);
    }
    panel.append(spans);
    if (!rows.length) panel.append(node("small", null, text("draft")));
    if (rows.length) {
        const entries = rows.map(row => {
            const preset = service().getPreset(row.preset);
            const description = preset ? game.i18n.localize(preset.label) : row.preset;
            return [dayKey(row.date), [dateLabel(calendar, row.date), format(row), description].join(" · ")];
        });
        const picker = select(text("plan"), entries, dayKey(day.date), value => {
            state.selected = value;
            refresh();
        });
        panel.append(picker);
        if (rows.length > 1) {
            const grid = node("div", "wrp-days");
            for (const [i, row] of rows.entries()) {
                const b = button("", () => { state.selected = dayKey(row.date); refresh(); }, "", entries[i][1]);
                b.setAttribute("aria-label", entries[i][1]);
                b.setAttribute("aria-pressed", String(i === index));
                b.append(node("strong", null, row.date.dayOfMonth + 1),
                    node("i", "fas " + service().getPreset(row.preset)?.icon),
                    node("span", null, format(row).split(" ")[0]));
                grid.append(b);
            }
            panel.append(grid);
        }
    }
    if (day) {
        const {dice, wind, precipitation} = day;
        const values = {temperature: format(day), wind: nativeLabel(root, "windSpeed", wind.speed),
            direction: nativeLabel(root, "windDirectionCompass", wind.direction),
            precipitation: nativeLabel(root, "precipType", precipitation.type)};
        for (const [stat, value] of Object.entries(values)) {
            const name = ["direction", "temperature"].includes(stat) ? text(stat) : label("parameter." + stat);
            const b = button("", () => generate(null, stat), "wrp-stat", label("reroll") + " · " + name);
            const extra = stat === "temperature" && dice.d4 ? " · d4 " + dice.d4 :
                stat === "precipitation" && day.modifier ? " " + (day.modifier > 0 ? "+" : "") + day.modifier : "";
            b.append(node("span", null, name), node("code", null, dice[stat] + extra), node("b", null, value));
            panel.append(b);
        }
        if (filled) {
            panel.append(node("small", "wrp-filled", text("filled")));
            if (setting("gmOverrideClearsForecast")) panel.append(node("small", null, text("scope")));
        } else if (index === current) panel.append(button(text("load"), () => load(day), "wrp-load"));
        else panel.append(node("small", null, text("preview")));
        if (dice.storm && ["monsoon","hurricane"].includes(day.preset)) {
            panel.append(node("small", null, "1d4 · " + dice.storm + " — " + text("storm")));
        }
        const warnings = [];
        if (wind.speed >= 3) warnings.push("windWarning" + state.edition);
        if (precipitation.intensity >= 0.75 && ["snow","rain"].includes(precipitation.type)) warnings.push((precipitation.type === "snow" ? "snow" : "rain") + "Warning" + state.edition);
        if (day.temperature <= -18) warnings.push("extreme.cold");
        if (day.temperature >= 38) warnings.push("extreme.heat");
        for (const warning of warnings) panel.append(node("p", "wrp-warning", label(warning)));
    }
    const guide = node("details");
    guide.append(node("summary", null, label("help")), node("p", null, text("draft")), node("p", null, text("autoHint")),
        node("p", null, label(state.edition === "2014" ? "daily" : "stage")), node("p", null, label("rolls")),
        node("p", null, label(state.edition === "2014" ? "ranges14" : "ranges24")),
        node("p", null, text(state.mode)));
    for (const stat of ["wind","precipitation","cold","heat"]) {
        guide.append(node("strong", null, label("rule." + stat)), node("p", null, label("rule." + state.edition + "." + stat)));
    }
    panel.append(guide);
}

function showCalendarPlan(root) {
    root.querySelectorAll(".wrp-forecast").forEach(el => el.remove());
    const ctx = context(root);
    if (!ctx?.zone || !setting("bigCalShowWeather") || saved().mode === "native") return;
    const mode = saved().mode ?? "enhanced";
    const slot = planSlot(ctx.info.calendar, ctx.zone.id, mode, editionFor(), ctx.region);
    const plan = saved().plans?.find(p => p.slot === slot);
    if (!plan) return;
    const days = new Map(plan.rows.filter(row => compare(row.date, ctx.date) >= 0).map(row => [dayKey(row.date), row]));
    for (const cell of root.querySelectorAll('[data-action="selectDay"][data-year][data-month][data-day]')) {
        const {year, month, day} = cell.dataset;
        const row = days.get([Number(year) - (ctx.calendar.years?.yearZero ?? 0), month, day].join("/"));
        const bottom = cell.querySelector(".day-bottom");
        if (!row || !bottom || bottom.querySelector(".day-weather-pill")) continue;
        const preset = service().getPreset(row.preset);
        if (!preset) continue;
        const badge = node("div", "day-weather-pill forecast wrp-forecast");
        badge.title = "WR+ · " + game.i18n.localize(preset.label);
        badge.append(node("small", null, "WR+"), node("i", "fas " + preset.icon), node("span", "pill-temp", service().formatTemperature(row.temperature)));
        bottom.prepend(badge);
    }
}

export function registerPanel() {
    registerAutomation();
    Hooks.on("closeApplicationV2", app => {
        expanded.delete(app);
        states.delete(app);
    });
    game.settings.register(C.ID, key, {scope: "user", config: false, type: Object, default: {}});
    Hooks.on("renderApplicationV2", app => {
        if (app.id === "calendaria-big-cal" && game.user.isGM) return showCalendarPlan(app.element);
        if (app.id !== "calendaria-weather-picker" || !game.user.isGM) return;
        try { attachDrawer(app); } catch (error) { report(error); }
    });
}
