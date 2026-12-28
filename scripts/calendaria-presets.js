import {calendarFields, calendarLocaleKeys} from "./calendaria-ru.js";

const planescapeId = "master-planescape";
const russian = () => /^ru(?:-|$)/i.test(game.i18n.lang);
const months = [
    ["Regula", "Регула"], ["Accordant", "Аккордант"], ["Retributus", "Ретрибутус"],
    ["Narciss", "Нарцисс"], ["Tithing", "Тайтинг"], ["Savorus", "Саворус"], ["The Pivot", "Перелом"],
    ["Catechism", "Катехизис"], ["Sacrilegion", "Сакрилегион"], ["Nihilum", "Нигилум"],
    ["Mortis", "Мортис"], ["Decadre", "Декадр"], ["Capricious", "Капричиус"]
];
const weekdays = [
    ["Lady", "Леди"], ["Market", "Рынок"], ["Guild", "Гильдия"], ["Clerk", "Писарь"],
    ["Hive", "Улей"], ["Low", "Низина"], ["Void", "Пустота"]
];

const stableKey = (prefix, index) => (prefix + String(index + 1).padStart(2, "0")).padEnd(16, "0");

export function planescapeCalendar(inRussian) {
    const language = inRussian ? 1 : 0;
    const named = (names, prefix, properties = {}) => Object.fromEntries(names.map((names, index) => [
        stableKey(prefix, index), {name: names[language], abbreviation: names[language].slice(0, 3), ordinal: index + 1, ...properties}
    ]));
    const festivals = {};
    function addFestival(key, month, day, names, descriptions) {
        festivals[key] = {
            name: names[language], description: descriptions[language], month: month - 1, dayOfMonth: day - 1,
            duration: 1, leapYearOnly: false, countsForWeekday: true, icon: "fa-solid fa-star",
            conditionTree: {type: "group", mode: "and", children: [
                {type: "condition", field: "month", op: "==", value: month},
                {type: "condition", field: "day", op: "==", value: day}
            ]}
        };
    }

    addFestival("yawning000000000", 1, 1, ["Day of Yawning", "День Зевоты"],
        ["The Fraternity of Order marks the first day of the year.", "Братство Порядка отмечает первый день года."]);
    for (let month = 2; month < 13; month++) {
        const [en, ru] = months[month - 1];
        addFestival(stableKey("factolsday", month - 1), month, 1, ["Factol’s Day · " + en, "День фактора · " + ru],
            ["Sigil honors the faction associated with the month.", "В Сигиле чтят фракцию, связанную с этим месяцем."]);
    }
    addFestival("indulgous0000000", 3, 28, ["Day of Indulgous", "День Снисхождения"],
        ["The Mercykillers observe the final day of Retributus.", "Убийцы Милосердия отмечают последний день Ретрибутуса."]);
    addFestival("grace00000000000", 13, 28, ["Day of Grace", "День Милости"],
        ["Sigil closes the year with a parade and public celebrations.", "Жители Сигила завершают год парадом и гуляньями."]);
    for (let month = 1; month <= 13; month++) {
        for (const [index, day] of [11, 25].entries()) {
            addFestival(stableKey("takersday", (month - 1) * 2 + index), month, day, ["Taker’s Day", "День Берущих"],
                ["The Fated collect taxes on the second and fourth Clerk.", "Обречённые собирают налоги во второй и четвёртый день Писаря."]);
        }
    }

    const peak = inRussian ? "Пик" : "Peak";
    const antipeak = inRussian ? "Антипик" : "Antipeak";
    return {
        id: planescapeId,
        name: inRussian ? "Плейнскейп · Сигил" : "Planescape · Sigil",
        years: {yearZero: 1, firstWeekday: 0},
        months: {values: named(months, "sigilmonth", {days: 28})},
        days: {values: named(weekdays, "sigilday"), daysPerYear: 364, hoursPerDay: 24, minutesPerHour: 60, secondsPerMinute: 60},
        seasons: {values: {}}, moons: {}, festivals,
        daylight: {enabled: false},
        canonicalHours: {
            sigilpeak0000000: {name: peak, abbreviation: peak, startHour: 12, endHour: 13},
            sigilantipeak000: {name: antipeak, abbreviation: antipeak, startHour: 0, endHour: 1}
        },
        dateFormats: {
            short: "D MMM", long: "D MMMM, Y", full: "EEEE, D MMMM, Y", time: "HH:mm", time12: "h:mm a",
            weekHeader: inRussian ? "[Неделя] W · MMMM, Y" : "[Week] W [of] MMMM, Y", yearHeader: "Y", yearLabel: "Y"
        },
        metadata: {
            id: planescapeId, system: inRussian ? "Плейнскейп" : "Planescape", author: "Master Module",
            description: inRussian ? "Философский календарь Сигила. Тринадцать месяцев по 28 дней, семь дней в неделе."
                : "Sigil’s Philosophical Calendar. Thirteen 28-day months with a seven-day week."
        }
    };
}

function installLocaleKeys() {
    if (!russian() || !game.modules.get("calendaria")?.active) return;
    const {setProperty} = foundry.utils;
    for (const [key, value] of Object.entries(calendarLocaleKeys)) {
        setProperty(game.i18n.translations, key, value);
    }
}

export function translatedCalendarChanges(source, fields) {
    const changes = {};
    for (const [path, [original, translated]] of Object.entries(fields)) {
        if (foundry.utils.getProperty(source, path) === original) foundry.utils.setProperty(changes, path, translated);
    }
    return changes;
}

function translateCalendar(id, calendar) {
    if (!russian() || !calendar?.updateSource || !Object.hasOwn(calendarFields, id)) return;
    const source = calendar.toObject();
    const changes = translatedCalendarChanges(source, calendarFields[id]);
    if (!Object.keys(changes).length) return;
    // Calendaria normalizes the active Foundry calendar's keyed collections to arrays after initialization.
    const normalized = ["months", "days", "seasons"].filter(key => Array.isArray(calendar[key]?.values));
    calendar.updateSource(changes);
    for (const key of normalized) {
        if (!Array.isArray(calendar[key].values)) calendar[key].values = Object.values(calendar[key].values);
    }
}

function translate(id, calendar) {
    try {
        translateCalendar(id, calendar);
        const active = game.time.calendar;
        if (active !== calendar && active?.metadata?.id === id) translateCalendar(id, active);
    } catch (error) {
        console.warn("Master Module | Calendaria | " + id, error);
    }
}

Hooks.once("i18nInit", installLocaleKeys);

Hooks.once("setup", () => {
    const api = globalThis.CALENDARIA?.api;
    if (!game.modules.get("calendaria")?.active || !api?.addCalendar) return;
    installLocaleKeys();
    // Register the preset before Calendaria reads the world's saved active calendar on ready.
    void api.addCalendar(planescapeId, planescapeCalendar(russian())).catch(error =>
        console.error("Master Module | Calendaria | Planescape", error));
    Hooks.on("calendaria.calendarSwitched", translate);
    Hooks.once("calendaria.ready", () => {
        for (const [id, calendar] of api.getAllCalendars()) translate(id, calendar);
    });
});
