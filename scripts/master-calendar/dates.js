export const mod = (value, period) => ((value % period) + period) % period;

export function clockUnits(calendar) {
    const {hoursPerDay = 24, minutesPerHour = 60, secondsPerMinute = 60} = calendar.days ?? {};
    if (![hoursPerDay, minutesPerHour, secondsPerMinute].every(n => Number.isSafeInteger(n) && n > 0)) {
        throw new RangeError("Invalid calendar clock");
    }
    const hour = minutesPerHour * secondsPerMinute;
    return {hoursPerDay, minutesPerHour, secondsPerMinute, hour, day: hoursPerDay * hour};
}

export function secondsOf(parts, units) {
    return (parts.hour ?? 0) * units.hour + (parts.minute ?? 0) * units.secondsPerMinute + (parts.second ?? parts.seconds ?? 0);
}

export function startOfDay(calendar, time) {
    const second = Math.floor(time);
    return second - secondsOf(calendar.timeToComponents(second), clockUnits(calendar));
}

export function dayOfDate(calendar, {year, month, day}) {
    const months = calendar.months.values;
    if (![year, month, day].every(Number.isSafeInteger) || !months[month] || day < 0) throw new RangeError("Invalid date");
    const leap = calendar.isLeapYear(year);
    const length = item => leap ? item.leapDays ?? item.days : item.days;
    const dayOfYear = months.slice(0, month).reduce((sum, item) => sum + length(item), day);
    if (day >= length(months[month])) throw new RangeError("Invalid day of month");
    const time = calendar.componentsToTime({year, day: dayOfYear, month, dayOfMonth: day, hour: 0, minute: 0, second: 0});
    const result = calendar.timeToComponents(time);
    if (result.year !== year || result.month !== month || result.dayOfMonth !== day) throw new RangeError("Date does not round trip");
    return startOfDay(calendar, time);
}

export function monthGrid(calendar, time, offset = 0) {
    const now = calendar.timeToComponents(time);
    const months = calendar.months.values;
    let year = now.year + Math.floor((now.month + offset) / months.length);
    let month = mod(now.month + offset, months.length);
    const length = () => calendar.isLeapYear(year) ? months[month].leapDays ?? months[month].days : months[month].days;
    // Some Simple Calendar months exist only in leap years.
    while (!length()) {
        const step = Math.sign(offset) || 1;
        year += Math.floor((month + step) / months.length);
        month = mod(month + step, months.length);
    }
    const start = dayOfDate(calendar, {year, month, day: 0});
    const {day} = clockUnits(calendar);
    return {year, month, start, length: length(), end: start + length() * day, weekday: calendar.timeToComponents(start).dayOfWeek};
}

export function dateLabel(calendar, time, localize, full = false) {
    const parts = calendar.timeToComponents(time);
    if (calendar.findFestivalDay) {
        const festival = calendar.findFestivalDay(parts);
        if (festival) return localize(festival.name);
    }
    const month = calendar.months.values[parts.month];
    const year = parts.year + (calendar.years?.yearZero ?? 0);
    return [parts.dayOfMonth + 1, localize(month.name), full ? year : null].filter(value => value != null).join(" ");
}

export function forecastDays(calendar, selected, span) {
    const day = clockUnits(calendar).day;
    let start = startOfDay(calendar, selected);
    let count = 1;
    if (span === "week") count = calendar.days.values?.length;
    if (span === "month" || span === "whole") {
        const current = monthGrid(calendar, start);
        if (span === "whole") {
            start = current.start;
            count = current.length;
        } else {
            const next = monthGrid(calendar, start, 1);
            const end = next.start + Math.min((start - current.start) / day, next.length) * day;
            count = (end - start) / day;
        }
    }
    if (!Number.isSafeInteger(count) || count < 1 || count > 732) throw new RangeError("Invalid forecast range");
    return Array.from({length: count}, (_, i) => start + i * day);
}

function multiplesBefore(year, interval, offset) {
    return Math.floor((year - 1 - offset) / interval) - Math.floor((-1 - offset) / interval);
}

export function simpleCalendar(config, anchor) {
    const months = config.months.map((month, index) => ({
        name: month.name, abbreviation: month.abbreviation, days: month.numberOfDays,
        leapDays: month.numberOfLeapYearDays ?? month.numberOfDays, ordinal: month.numericRepresentation ?? index + 1,
        intercalary: month.intercalary, includeWeekdays: !month.intercalary || month.intercalaryInclude,
        startingWeekday: month.startingWeekday
    }));
    const rule = config.leapYear ?? {};
    const offset = rule.startingYear ?? 0;
    const interval = rule.rule === "gregorian" ? 4 : rule.rule === "custom" ? rule.customMod : null;
    const leapCount = year => {
        if (!interval) return 0;
        const base = multiplesBefore(year, interval, offset);
        return rule.rule === "gregorian" ? base - multiplesBefore(year, 100, offset) + multiplesBefore(year, 400, offset) : base;
    };
    const isLeapYear = year => leapCount(year + 1) !== leapCount(year);
    const total = (key, filter = () => true) => months.filter(filter).reduce((sum, month) => sum + month[key], 0);
    const yearLength = total("days");
    const leapDelta = total("leapDays") - yearLength;
    const weekYearLength = total("days", month => month.includeWeekdays);
    const weekLeapDelta = total("leapDays", month => month.includeWeekdays) - weekYearLength;
    const weekdayEpoch = config.year?.yearZero ?? 0;
    const yearStart = year => year * yearLength + leapCount(year) * leapDelta;
    const monthStart = (year, month) => months.slice(0, month).reduce((sum, item) => sum + item[isLeapYear(year) ? "leapDays" : "days"], 0);
    const days = {
        values: config.weekdays.map(day => ({name: day.name, abbreviation: day.abbreviation})),
        hoursPerDay: config.time.hoursInDay, minutesPerHour: config.time.minutesInHour, secondsPerMinute: config.time.secondsInMinute
    };
    const units = clockUnits({days});
    const origin = (yearStart(anchor.date.year) + monthStart(anchor.date.year, anchor.date.month) + anchor.date.day) * units.day
        + anchor.date.seconds - anchor.time;
    const seasons = [...(config.seasons ?? [])].sort((a, b) => a.startingMonth - b.startingMonth || a.startingDay - b.startingDay);
    const parts = time => {
        const dayNumber = Math.floor((time + origin) / units.day);
        const seconds = mod(time + origin, units.day);
        const mean = yearLength + (interval ? leapDelta * (rule.rule === "gregorian" ? 97 / 400 : 1 / interval) : 0);
        let year = Math.floor(dayNumber / mean);
        while (yearStart(year) > dayNumber) year--;
        while (yearStart(year + 1) <= dayNumber) year++;
        const day = dayNumber - yearStart(year);
        const key = isLeapYear(year) ? "leapDays" : "days";
        let month = 0, dayOfMonth = day;
        while (dayOfMonth >= months[month][key]) dayOfMonth -= months[month++][key];
        const preceding = months.slice(0, month).filter(item => item.includeWeekdays)
            .reduce((sum, item) => sum + item[key], 0);
        const firstWeekday = config.year?.firstWeekday ?? 0;
        const weekday = months[month].startingWeekday;
        const weekDaysElapsed = (year - weekdayEpoch) * weekYearLength
            + (leapCount(year) - leapCount(weekdayEpoch)) * weekLeapDelta + preceding;
        const dayOfWeek = mod((Number.isInteger(weekday) && weekday >= 1 ? weekday - 1 : firstWeekday + weekDaysElapsed)
            + dayOfMonth, days.values.length);
        const last = seasons.findLastIndex(season => month > season.startingMonth || month === season.startingMonth && dayOfMonth >= season.startingDay);
        return {year, month, day, dayOfMonth, dayOfWeek, leapYear: key === "leapDays", season: last < 0 ? seasons.length - 1 : last,
            hour: Math.floor(seconds / units.hour), minute: Math.floor(seconds / units.secondsPerMinute) % units.minutesPerHour, second: seconds % units.secondsPerMinute};
    };
    return {
        name: config.name, days, months: {values: months}, years: {yearZero: 0},
        seasons: {values: seasons}, isLeapYear,
        timeToComponents: parts,
        format(time) {
            const value = typeof time === "number" ? parts(time) : time;
            const name = months[value.month].name;
            return (value.dayOfMonth + 1) + " " + (globalThis.game?.i18n?.localize(name) ?? name);
        },
        componentsToTime(value) {
            return (yearStart(value.year) + value.day) * units.day + secondsOf(value, units) - origin;
        },
        findFestivalDay(value) { return months[value.month].intercalary ? months[value.month] : null; },
        sunrise(value) { return (seasons[value.season]?.sunriseTime ?? units.day / 4) / units.hour; },
        sunset(value) { return (seasons[value.season]?.sunsetTime ?? units.day * 3 / 4) / units.hour; }
    };
}

export function lunarPhase(calendar, moon, time) {
    const {day} = clockUnits(calendar);
    const cycle = moon.cycleLength * day;
    const date = calendar.timeToComponents(time);
    const months = calendar.months.values;
    const month = Math.min(months.length - 1, Math.max(0, moon.firstNewMoon.month));
    const value = {...moon.firstNewMoon, month};
    // Simple Calendar counts the reference day from the month's start even
    // when the date exceeds an intercalary month's length (e.g. Harptos).
    const reference = year => {
        const leap = calendar.isLeapYear(year);
        const length = item => leap ? item.leapDays ?? item.days : item.days;
        const dayOfYear = months.slice(0, month).reduce((sum, item) => sum + length(item), 0);
        return startOfDay(calendar, calendar.componentsToTime({year, day: dayOfYear})) + value.day * day;
    };
    const origin = reference(value.year);
    let anchor = origin;
    let adjustment = 0;
    if (value.yearReset === "x-years" && value.yearX > 0) {
        const years = mod(date.year, value.yearX);
        if (years) {
            anchor = reference(date.year - years);
            adjustment = years / value.yearX;
        }
    } else if (value.yearReset === "leap-year") {
        let year = date.year;
        for (let i = 0; i < 400; i++, year--) {
            if (!calendar.isLeapYear(year)) continue;
            anchor = reference(year);
            let interval = 1;
            while (interval < 400 && !calendar.isLeapYear(year + interval)) interval++;
            adjustment = (date.year - year) / interval;
            break;
        }
    }
    anchor -= adjustment * day;
    const elapsed = mod(time - anchor, cycle);
    const shifted = elapsed / day + (moon.cycleDayAdjust ?? 0);
    const phase = mod(shifted / moon.cycleLength, 1);
    const customDay = mod(startOfDay(calendar, time) - anchor, cycle) / day + (moon.cycleDayAdjust ?? 0);
    let end = 0;
    const custom = moon.phases?.find(phase => {
        end += phase.length;
        return customDay >= end - phase.length && customDay < end;
    }) ?? moon.phases?.[0];
    const next = step => time + (mod((step * moon.cycleLength - shifted) * day, cycle) || cycle);
    return {index: Math.round(phase * 8) % 8, name: custom?.name,
        illumination: Math.round(50 * (1 - Math.cos(2 * Math.PI * phase))), full: next(0.5), new: next(0)};
}
