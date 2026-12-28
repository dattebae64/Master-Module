import {clockUnits, dayOfDate, mod} from "./dates.js";

function tryDay(calendar, date) {
    try { return dayOfDate(calendar, date); } catch { return null; }
}

export function prepareEvent(calendar, data) {
    const start = tryDay(calendar, data.startDate);
    const end = tryDay(calendar, data.endDate);
    if (start == null || end == null || end < start) return null;
    const importedWeek = data.simple && data.repeats === 1
        ? [calendar.timeToComponents(start).dayOfWeek, calendar.timeToComponents(end).dayOfWeek] : null;
    return {start, end, repeats: data.repeats, date: data.startDate, importedWeek};
}

export function occursOn(calendar, event, time) {
    if (time < event.start) return false;
    if (time <= event.end) return true;
    if (!event.repeats) return false;
    const day = clockUnits(calendar).day;
    const length = event.end - event.start;
    if (event.repeats === 1) {
        const period = (calendar.days.values?.length || 0) * day;
        if (event.importedWeek && period > 0) {
            const [start, end] = event.importedWeek;
            const count = calendar.days.values.length;
            return mod(calendar.timeToComponents(time).dayOfWeek - start, count) <= mod(end - start, count);
        }
        return period > 0 && mod(time - event.start, period) <= length;
    }
    const parts = calendar.timeToComponents(time);
    const months = calendar.months.values.length;
    const monthly = event.repeats === 2;
    const offset = monthly ? parts.month - 1 : event.date.month;
    for (const [year, month] of [
        [parts.year, monthly ? parts.month : event.date.month],
        [parts.year + (monthly ? Math.floor(offset / months) : -1), mod(offset, months)]
    ]) {
        const date = tryDay(calendar, {year, month, day: event.date.day});
        if (date != null && date <= time && time - date <= length) return true;
    }
    return false;
}
