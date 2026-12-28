import {Constants as C} from "../requests/constants.js";
import {dayOfDate} from "./dates.js";
import {chronicles, loreSources, observances, sigilMonths, sigilWeekdays} from "./lore-data.js";

export const planescapeId = "master-planescape";
const prefix = C.ID + ".masterCalendar.lore.";
const key = (part, index) => prefix + part + "." + index;

export function planescapeProfile(time, seconds = 0) {
    const currentDate = {year: 1, month: 0, day: 0, seconds};
    const config = {
        id: planescapeId, name: prefix + "planescape",
        currentDate, months: sigilMonths.map((_, i) => ({
            id: "sigil-month-" + i, name: key("months", i), abbreviation: key("months", i),
            numericRepresentation: i + 1, numberOfDays: 28, numberOfLeapYearDays: 28,
            intercalary: false, intercalaryInclude: true
        })),
        weekdays: sigilWeekdays.map((_, i) => ({
            id: "sigil-day-" + i, name: key("weekdays", i), abbreviation: key("weekdays", i),
            numericRepresentation: i + 1
        })),
        leapYear: {rule: "none", customMod: 0, startingYear: 0}, moons: [],
        time: {hoursInDay: 24, minutesInHour: 60, secondsInMinute: 60, gameTimeRatio: 1, updateFrequency: 1},
        year: {yearZero: 1, firstWeekday: 0, numericRepresentation: 1},
        seasons: [[0, "spring"], [3, "summer"], [6, "pivot"], [7, "autumn"], [10, "winter"]].map(([month, season]) => ({
            id: "sigil-" + season, name: prefix + "season-" + season, startingMonth: month, startingDay: 0,
            sunriseTime: 21600, sunsetTime: 64800
        }))
    };
    return {id: planescapeId, config, anchor: {time, date: currentDate}};
}

export function loreSetting({id, calendar, profile}) {
    if (id === planescapeId || profile?.config.id === planescapeId) return "sigil";
    if (id === "dnd5e-harptos" || calendar?.name === "Calendar of Harptos") return "faerun";
    if (id === "dnd5e-khorvaire" || ["Common Calendar of Khorvaire", "Calendar of Khorvaire"].includes(calendar?.name)) return "eberron";
    const names = calendar?.months?.values?.map(month => month.name.toLowerCase()) ?? [];
    const includes = value => names.some(name => name === value || name.endsWith("." + value));
    if (["hammer", "ches", "nightal"].every(includes) || ["хаммер", "чес", "найтол"].every(includes)) return "faerun";
    if (["zarantyr", "olarune", "vult"].every(includes) || ["зарантир", "оларун", "вульт"].every(includes)) return "eberron";
    // A Simple Calendar export can rename the profile and still carry the Sigil months.
    if (["regula", "retributus", "capricious"].every(includes) || ["регула", "ретрибутус", "капричиус"].every(includes)) return "sigil";
    return null;
}

const intercalary = new Map([
    ["midwinter", [1, 31]], ["серединазимы", [1, 31]],
    ["greengrass", [4, 31]], ["зеленотравье", [4, 31]],
    ["midsummer", [7, 31]], ["серединалета", [7, 31]],
    ["shieldmeet", [7, 32]], ["щитовойсход", [7, 32]],
    ["higharvestide", [9, 31]], ["highharvestide", [9, 31]], ["праздникурожая", [9, 31]],
    ["feastofthemoon", [11, 31]], ["пирлуны", [11, 31]]
]);

function harptosDate(calendar, parts) {
    const month = calendar.months.values[parts.month];
    if (month.intercalary) {
        const name = month.name.toLowerCase().replace(/[^\p{L}]/gu, "");
        return intercalary.get(name) ?? [0, 0];
    }
    return [month.ordinal || parts.month + 1, parts.dayOfMonth + 1];
}

export function loreEntries(setting, calendar, parts) {
    if (!setting) return [];
    const year = parts.year + (calendar.years?.yearZero ?? 0);
    const [month, date] = setting === "faerun" ? harptosDate(calendar, parts) : [parts.month + 1, parts.dayOfMonth + 1];
    const holidays = observances[setting].filter(item => item.month === month && item.day <= date && date <= item.end
        && (item.fromYear == null || year >= item.fromYear));
    const historical = chronicles[setting].filter(item => item.year === year && item.date?.[0] === month && item.date[1] === date);
    return [...holidays, ...historical];
}

export function loreChronicle(setting, calendar, now, gm) {
    if (!setting) return [];
    const year = now.year + (calendar.years?.yearZero ?? 0);
    const [month, date] = setting === "faerun" ? harptosDate(calendar, now) : [now.month + 1, now.dayOfMonth + 1];
    return chronicles[setting].filter(item => gm || item.year == null || item.year < year || item.year === year
        && (!item.date || item.date[0] < month || item.date[0] === month && item.date[1] <= date));
}

export function loreEntry(setting, id) {
    return observances[setting]?.find(item => item.id === id) ?? chronicles[setting]?.find(item => item.id === id);
}

export function describeLore(item, locale, localize) {
    const [name, description] = /^ru(?:-|$)/i.test(locale) ? item.ru : item.en;
    const [sourceName, sourceUrl] = loreSources[item.source];
    return {id: item.id, name, description, scope: localize(prefix + "scope." + item.scope), sourceName, sourceUrl, year: item.year};
}

function noteDate(setting, calendar, year, month, day) {
    if (setting === "faerun") {
        const index = calendar.months.values.findIndex((monthData, i) => {
            const [number, date] = harptosDate(calendar, {month: i, dayOfMonth: day - 1});
            return number === month && date === day && (monthData.intercalary || day <= (monthData.leapDays ?? monthData.days));
        });
        if (index < 0) return null;
        const offset = calendar.months.values[index].intercalary ? 0 : day - 1;
        return {year, month: index, day: offset, hour: 0, minute: 0, seconds: 0};
    }
    return {year, month: month - 1, day: day - 1, hour: 0, minute: 0, seconds: 0};
}

export function loreNotes(context, timestamp, locale, localize) {
    const setting = loreSetting(context);
    if (!setting) return [];
    const {calendar} = context;
    const current = calendar.timeToComponents(timestamp).year;
    const book = observances[setting];
    return [...book, ...chronicles[setting].filter(item => item.date)].flatMap((item, index) => {
        const [month, day] = item.date ?? [item.month, item.day];
        const annual = item.year == null;
        const offset = calendar.years?.yearZero ?? 0;
        const firstYear = annual ? Math.max(current, (item.fromYear ?? -Infinity) - offset) : item.year - offset;
        let startDate = null;
        let endDate = null;
        // Shieldmeet can be absent this year. Search for the first valid
        // occurrence and retain its annual recurrence in the target calendar.
        for (let year = firstYear; year <= firstYear + (annual ? 8 : 0); year++) {
            const start = noteDate(setting, calendar, year, month, day);
            const end = noteDate(setting, calendar, year, month, item.end ?? day);
            if (!start || !end) break;
            try {
                dayOfDate(calendar, start);
                dayOfDate(calendar, end);
                startDate = start;
                endDate = end;
                break;
            } catch { /* The date is outside this year. */ }
        }
        if (!startDate) return [];
        const view = describeLore(item, locale, localize);
        return [{
            id: "Lore" + setting.slice(0, 3) + String(index + 1).padStart(9, "0"), title: view.name,
            startDate, endDate, repeats: annual ? 3 : 0, allDay: true,
            ownership: {default: 2},
            pages: [{name: view.name, type: "text", text: {
                content: `<p>${view.description}</p><p><a href="${view.sourceUrl}">${view.sourceName}</a></p>`, format: 1
            }}]
        }];
    });
}
