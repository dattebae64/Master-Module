import {clockUnits, dayOfDate, mod} from "./dates.js";
import {loreSetting} from "./lore.js";
import {fromComponents, newMoon} from "./transfer.js";

// Periods and epoch offsets come from the Eberron World and Planar Calendar
// Utility. The moon colors approximate the descriptions in The Moons of Eberron.
const eberron = [
    ["zarantyr", 77, 3, "#ede8da"], ["olarune", 56, 2, "#f5be8d"], ["therendor", 42, 1, "#ced2d9"],
    ["eyre", 63, 2, "#bac8d0"], ["dravago", 91, 3, "#d2b5ee"], ["nymm", 28, 0, "#ffe09a"],
    ["lharvion", 98, 4, "#cecac2"], ["barrakas", 105, 4, "#f2efe9"], ["rhaan", 49, 2, "#add7ee"],
    ["sypheros", 35, 1, "#a29fad"], ["aryth", 84, 3, "#ef9a6f"], ["vult", 70, 3, "#bcc0c4"]
];
const label = id => "master-module.masterCalendar.moonNames." + id;

export function settingMoons(context) {
    const {calendar} = context;
    const offset = calendar?.years?.yearZero ?? 0;
    const setting = loreSetting(context);
    if (setting === "faerun") {
        const month = calendar.months.values.findIndex((value, i) => !value.intercalary && (value.ordinal ?? i + 1) === 2);
        if (month < 0) return [];
        const date = {year: 1372 - offset, month, day: 14};
        return [{...newMoon(label("selune"), "#f4e3ba", 30.45, date, "faerun-selune"), preset: "faerun"}];
    }
    if (setting === "eberron") {
        if (calendar.months.values.length !== 12 || calendar.months.values.some(month => month.days !== 28)) return [];
        const base = dayOfDate(calendar, {year: 998 - offset, month: 0, day: 0});
        // 28 Vult, -2203 YK to 1 Zarantyr, 998 YK.
        const daysSinceEpoch = (998 + 2203) * 336 - 335;
        const units = clockUnits(calendar);
        return eberron.map(([id, period, delta, color], month) => {
            const untilNew = mod(-daysSinceEpoch - period / 2 - delta, period);
            const date = fromComponents(calendar, base + Math.ceil(untilNew) * units.day);
            return {...newMoon(label(id), color, period, date, "eberron-" + id),
                cycleDayAdjust: Math.ceil(untilNew) - untilNew, preset: "eberron", ascendantMonth: month};
        });
    }
    return [];
}
