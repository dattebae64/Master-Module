import {Constants as C} from "../requests/constants.js";
import {settingOperation} from "../world-settings/setting-operation.js";
import {commitPlanarUpdates, day} from "./outer-effects.js";
import {format, label, report} from "./state.js";

const ledgerKey = "feywildTime";
const messageFlag = "feywildTime";
const text = key => label(`feywild.${key}`);
const durations = {minute: 60, hour: 3600, day, week: 7 * day, month: 30 * day, year: 365 * day};
let clockWrites = Promise.resolve();

export function timeWarpRatio(total) {
    if (total <= 2) return "minute";
    if (total <= 6) return "hour";
    if (total <= 13) return "day";
    if (total <= 17) return "week";
    return total <= 19 ? "month" : "year";
}

export function timeWarpSeconds(days, ratio) {
    const seconds = days * durations[ratio];
    return Number.isSafeInteger(days) && days >= 1 && Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

function formatDate(time) {
    return game.time.calendar?.format?.(time, "timestamp") ?? format("feywild.calendarFallback", {
        day: Math.floor(time / day) + 1,
        time: [24, 60].map((size, i) =>
            String(((Math.floor(time / (i ? 60 : 3600)) % size) + size) % size).padStart(2, "0")).join(":")
    });
}

function datesText(before, after, applied) {
    return format(applied ? "feywild.datesApplied" : "feywild.datesPreview", {
        before: formatDate(before), after: formatDate(after)
    });
}

export function feyMemoryImmune(actor) {
    return actor.system.details?.type?.value === "fey" || actor.system.details?.type === "fey"
        || actor.items?.some(item => item.system.identifier === "fey-ancestry"
            || [item.name, item.originalName, item.flags?.babele?.originalName].some(name => name?.split("/").some(part =>
                ["fey ancestry", "наследие фей"].includes(part.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")))));
}

const canChangeClock = () => game.user.isGM && (game.users.activeGM ?? game.user) === game.user;
const ledger = () => game.settings.get(C.ID, ledgerKey) ?? {};
const resultOf = message => message?.author?.isGM && message.getFlag(C.ID, messageFlag);


// Applied intervals are undoable even after chat deletion. Undone intervals need no receipt.
export function compactTimeHistory(entries) {
    return Object.fromEntries(Object.entries(entries).flatMap(([id, entry]) => {
        if (entry.applied) return [[id, entry]];
        return entry.cancelled ? [[id, {cancelled: true}]] : [];
    }));
}

function latestEntry(entries) {
    return Object.entries(entries).filter(([, entry]) => entry.applied)
        .reduce((latest, entry) => !latest || entry[1].sequence > latest[1].sequence ? entry : latest, undefined);
}

function changeClock(message, action) {
    const operation = clockWrites.then(async () => {
        if (!canChangeClock()) return;
        const entries = compactTimeHistory(ledger());
        const apply = action === "apply";
        const wish = action === "wish";
        const id = message?.id ?? latestEntry(entries)?.[0];
        const current = entries[id];
        const result = resultOf(message);
        const seconds = current?.seconds ?? (result && timeWarpSeconds(result.days, result.ratio));
        if (!id || !seconds || (!apply && !wish && !current?.applied)) {
            ui.notifications.info(text("nothingToUndo"));
            return;
        }
        if (current?.cancelled || (apply && current?.applied)) return;

        const delta = apply ? seconds : current?.applied ? -seconds : 0;
        const before = game.time.worldTime;
        const next = before + delta;
        if (!Number.isSafeInteger(next)) throw new Error("Feywild time is outside the world clock's range");
        const sequence = Object.values(entries).reduce((max, entry) => Math.max(max, entry.sequence ?? 0), 0) + 1;
        const history = {...entries};
        if (apply) history[id] = {applied: true, seconds, sequence, before, after: next};
        else if (wish && game.messages.has(id)) history[id] = {cancelled: true};
        else delete history[id];
        // Keep the receipt and world clock in one write so either can be recovered after chat deletion.
        const operations = delta ? [settingOperation("core.time", next)] : [];
        await commitPlanarUpdates([...operations, settingOperation(`${C.ID}.${ledgerKey}`, history)]);
        ui.notifications.info(text(wish ? "wishResolved" : apply ? "applied" : "undone"));
    });
    clockWrites = operation.catch(() => {});
    return operation;
}

export function undoFeywildTime() {
    return changeClock(null, "undo");
}

export async function wishAwayFeywildTime(actors) {
    if (!canChangeClock()) return;
    if (actors.length < 1 || actors.length > 10) return ui.notifications.warn(text("wishTargets"));
    // Resolve the most recently applied interval inside the serialized clock operation.
    await changeClock(null, "wish");
}

export async function rollFeywildTime() {
    if (!canChangeClock()) return;
    const form = document.createElement("div");
    const knownDays = document.createElement("label");
    const days = document.createElement("input");
    Object.assign(days, {name: "days", type: "number", min: "1", step: "1", required: true});
    days.setAttribute("value", "1");
    knownDays.append(text("days"), days);
    const selectRatio = document.createElement("label");
    const ratios = document.createElement("select");
    ratios.name = "ratio";
    for (const value of ["roll", ...Object.keys(durations)]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text(value === "roll" ? "roll" : `ratios.${value}`);
        ratios.append(option);
    }
    selectRatio.append(text("ratio"), ratios);
    form.append(knownDays, selectRatio);
    const choice = await foundry.applications.api.DialogV2.wait({
        window: {title: text("title")},
        content: form.outerHTML, modal: true, rejectClose: false,
        buttons: [{
            action: "resolve", label: text("resolve"), icon: "fa-solid fa-hourglass-half", default: true,
            callback: (_event, button) => ({
                days: button.form.elements.namedItem("days").valueAsNumber,
                ratio: button.form.elements.namedItem("ratio").value
            })
        }]
    });
    if (!choice || !canChangeClock()) return;
    const die = choice.ratio === "roll" ? await new foundry.dice.Roll("1d20").evaluate({allowInteractive: false}) : undefined;
    const ratio = die ? timeWarpRatio(die.total) : choice.ratio;
    const seconds = timeWarpSeconds(choice.days, ratio);
    const before = game.time.worldTime;
    if (!seconds || !Number.isSafeInteger(before + seconds)) return ui.notifications.warn(text("invalidDays"));
    const elapsed = new Intl.NumberFormat(game.i18n.lang, {style: "unit", unit: ratio, unitDisplay: "long"}).format(choice.days);
    const escape = foundry.utils.escapeHTML;
    const data = {
        flavor: text("title"),
        content: `<p>${escape(format("feywild.result", {days: choice.days, ratio: text(`ratios.${ratio}`)}))}</p>`
            + `<p>${escape(format("feywild.elapsed", {elapsed}))}</p>`
            + `<p class="mm-feywild-dates" data-preview="${escape(datesText(before, before + seconds, false))}">`
            + `${escape(datesText(before, before + seconds, false))}</p>`,
        flags: {[C.ID]: {[messageFlag]: {days: choice.days, ratio}}}
    };
    if (die) await die.toMessage(data);
    else await CONFIG.ChatMessage.documentClass.create(data);
}

export function registerFeywildSettings() {
    game.settings.register(C.ID, ledgerKey, {scope: "world", config: false, type: Object, default: {}});
}

function refreshTimeDates(messageId, dates) {
    const entry = ledger()[messageId];
    if (dates) dates.textContent = entry?.applied && Number.isFinite(entry.before) && Number.isFinite(entry.after)
        ? datesText(entry.before, entry.after, true) : dates.dataset.preview;
}

function refreshTimeActions(actions) {
    const entry = ledger()[actions.dataset.messageId];
    for (const button of actions.querySelectorAll("button")) {
        button.disabled = Boolean(entry?.cancelled) || (button.dataset.apply === "true") === Boolean(entry?.applied);
    }
}

export function registerFeywildTime() {
    const removed = new Set();
    Hooks.on("deleteChatMessage", message => {
        if (!canChangeClock() || !resultOf(message)) return;
        removed.add(message.id);
        clockWrites = clockWrites.then(async () => {
            if (!removed.size || !canChangeClock()) return;
            const entries = {...ledger()};
            let changed = false;
            for (const id of removed) {
                if (!entries[id] || entries[id].applied) continue;
                delete entries[id];
                changed = true;
            }
            removed.clear();
            if (changed) await game.settings.set(C.ID, ledgerKey, compactTimeHistory(entries));
        }).catch(report);
    });
    for (const event of ["createSetting", "updateSetting"]) {
        Hooks.on(event, setting => {
            if (setting.key !== `${C.ID}.${ledgerKey}`) return;
            document.querySelectorAll(".mm-feywild-time").forEach(refreshTimeActions);
            document.querySelectorAll(".mm-feywild-dates[data-message-id]").forEach(dates =>
                refreshTimeDates(dates.dataset.messageId, dates));
        });
    }
    Hooks.on("renderChatMessageHTML", (message, html) => {
        const result = resultOf(message);
        if (!result || !timeWarpSeconds(result.days, result.ratio)) return;
        const content = html.querySelector(".message-content");
        if (!content) return;
        const dates = content.querySelector(".mm-feywild-dates");
        if (dates) {
            dates.dataset.messageId = message.id;
            refreshTimeDates(message.id, dates);
        }
        if (!canChangeClock() || content.querySelector(".mm-feywild-time")) return;
        const actions = html.ownerDocument.createElement("div");
        actions.className = "mm-feywild-time";
        actions.dataset.messageId = message.id;
        for (const apply of [true, false]) {
            const button = html.ownerDocument.createElement("button");
            button.type = "button";
            button.dataset.apply = String(apply);
            button.textContent = text(apply ? "apply" : "undo");
            button.addEventListener("click", async () => {
                for (const control of actions.children) control.disabled = true;
                await changeClock(message, apply ? "apply" : "undo").catch(report);
                refreshTimeActions(actions);
            });
            actions.append(button);
        }
        refreshTimeActions(actions);
        content.append(actions);
    });
}
