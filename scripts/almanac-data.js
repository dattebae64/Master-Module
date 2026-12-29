export const planescapeId = "master-planescape";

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

const stableKey = (prefix, index) => (prefix + String(index + 1).padStart(prefix === "weather" ? 6 : 2, "0")).padEnd(16, "0");

export function planescapeCalendar(inRussian, presets) {
    const language = inRussian ? 1 : 0;
    const named = (names, prefix, properties = {}) => Object.fromEntries(names.map((names, index) => [
        stableKey(prefix, index), {name: names[language], abbreviation: names[language].slice(0, 3), ordinal: index + 1, ...properties}
    ]));
    const festivals = {};
    function addFestival(key, month, day, names, descriptions) {
        festivals[key] = {
            name: names[language], description: descriptions[language], month: month - 1, dayOfMonth: day - 1,
            duration: 1, leapYearOnly: false, countsForWeekday: true, icon: "fa-star",
            conditionTree: {type: "group", mode: "and", children: [
                {type: "condition", field: "month", op: "==", value: month},
                {type: "condition", field: "day", op: "==", value: day}
            ]}
        };
    }

    addFestival("yawning000000000", 1, 1, ["Day of Yawning", "День Зевоты"],
        ["The Fraternity of Order marks the first day of the year.", "Братство Порядка отмечает первый день года."]);
    const observances = [
        ["Accordant · Harmonium", "Аккордант · Гармониум", "The Harmonium rewards service at a public muster.", "На общем смотре Гармониум награждает отличившихся стражей."],
        ["Retributus · Mercykillers", "Ретрибутус · Убийцы Милосердия", "The Mercykillers renew their oaths at the Prison.", "У Тюрьмы Убийцы Милосердия возобновляют клятвы."],
        ["Narciss · Sign of One", "Нарцисс · Знак Единого", "The Signers give thanks for the world they imagine.", "Знак Единого благодарит за мир, созданный воображением."],
        ["Tithing · Fated", "Тайтинг · Обречённые", "The Fated compete to prove their self-reliance.", "Обречённые состязаются в самостоятельности и находчивости."],
        ["Savorus · Society of Sensation", "Саворус · Общество Восприятия", "The Civic Festhall opens its doors to curious visitors.", "Городской Фестхолл приглашает гостей испытать новые ощущения."],
        ["The Pivot · Transcendent Order", "Перелом · Внутренний Порядок", "Ciphers act on impulse throughout the city.", "Члены ордена следуют первому порыву. Праздник проходит без расписания."],
        ["The Smithing", "Ковка", "The Godsmen stop the Great Foundry to make vows of self-improvement.", "Верящие в Источник гасят горны Великой Литейной и дают обеты самосовершенствования."],
        ["Sacrilegion · Athar", "Сакрилегион · Атар", "The Athar gather at the Shattered Temple to debate faith.", "В Разрушенном храме Атар ведут споры о вере."],
        ["Nihilum · Bleak Cabal", "Нигилум · Мрачная Кабала", "The Bleakers keep their ordinary routine at the Gatehouse.", "Мрачная Кабала проводит день за обычными делами в Привратном доме."],
        ["Day Macabre", "День макабра", "The Dustmen hold a symbolic funeral for the city.", "Тленные устраивают символические похороны Сигила."],
        ["Decadre · Doomguard", "Декадр · Стражи Рока", "The Doomguard stage a public demolition.", "Стражи Рока на глазах у толпы разбирают здание в честь энтропии."]
    ];
    for (const [index, [en,ru,description,translation]] of observances.entries()) {
        addFestival(stableKey("factolsday",index+1), index+2, 1,
            ["Factol’s Day · "+en,"День фактола · "+ru], [description,translation]);
    }
    function celebration(id, month, day, duration, names, descriptions) {
        const key = id.padEnd(16,"0");
        addFestival(key,month,day,names,descriptions);
        festivals[key].duration = duration;
        return festivals[key];
    }
    celebration("arts",4,22,7,["Festival of the Arts","Фестиваль искусств"],
        ["Artists seek patrons during the final week of Narciss.","В последнюю неделю Нарцисса художники ищут покровителей."]);
    // The setting gives a month for these events. The dates are campaign defaults.
    celebration("waiting",6,7,1,["Waiting…","Ожидание…"],
        ["The Bleak Cabal stages its annual play.","Ежегодная постановка Мрачной Кабалы."]);
    celebration("race",6,14,1,["Entropy Race","Гонка энтропии"],
        ["The Doomguard race through the Hive.","Стражи Рока устраивают гонку по Улью."]);
    celebration("zadara",6,21,1,["Zadara’s Exhibition","Выставка Задары"],
        ["Zadara sponsors a citywide art exhibition.","Титанида Задара собирает работы мастеров со всего города."]);
    // A repeatable rotation keeps moving observances in sync across clients and years.
    const rotation = [[2,4,19],[9,6,3],[5,1,26],[11,8,11],[3,7,22],[8,2,6],[6,5,15]];
    for (const [offset,[month,day,chaosDay]] of rotation.entries()) {
        const moving = [
            celebration("league"+offset,month,day,21,["Leagueheim","Лигхейм"],
                ["Clear skies return to Sigil for three weeks of free trade.","На три недели небо Сигила проясняется. В город стекаются вольные торговцы."]),
            celebration("gather"+offset,month,day+2,8,["The Gathering","Слет Свободной Лиги"],
                ["The Free League exchanges news at the Great Bazaar.","Независимые обмениваются новостями на Большом базаре."]),
            celebration("havoc"+offset,13,chaosDay,1,["Factol’s Day · Capricious","День фактола · Капричиус"],
                ["A spontaneous celebration of chaos sweeps through the wards.","Стихийный праздник хаоса захватывает кварталы Сигила."])
        ];
        for (const festival of moving) {
            festival.conditionTree.children.push({type:"condition",field:"year",op:"%",value:rotation.length,offset});
        }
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

    const periods = [
        ["Philosophical Spring","Философская весна",0,83,"spring"],
        ["Philosophical Summer","Философское лето",84,167,"summer"],
        ["The Pivot","Перелом",168,195,null],
        ["Philosophical Autumn","Философская осень",196,279,"autumn"],
        ["Philosophical Winter","Философская зима",280,363,"winter"]
    ];
    const seasons = Object.fromEntries(periods.map(([en,ru,dayStart,dayEnd,seasonalType],index)=>
        [stableKey("sigilseason",index),{name:inRussian?ru:en,dayStart,dayEnd,seasonalType}]));
    const peak = inRussian ? "Пик" : "Peak";
    const antipeak = inRussian ? "Антипик" : "Antipeak";
    return {
        id: planescapeId,
        name: inRussian ? "Плейнскейп · Сигил" : "Planescape · Sigil",
        years: {yearZero: 1, firstWeekday: 0},
        months: {values: named(months, "sigilmonth", {days: 28})},
        days: {values: named(weekdays, "sigilday"), daysPerYear: 364, hoursPerDay: 24, minutesPerHour: 60, secondsPerMinute: 60},
        seasons: {values: seasons}, moons: {}, festivals,
        weather: {activeZone:outlandsId,zones:{outlands00000000:outlandsZone(presets,Object.values(seasons),inRussian)}},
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

export const outlandsId = "master-outlands";

export function outlandsZone(presets, seasons, inRussian) {
    const available = new Map(presets.filter(p=>p.id).map(p=>[p.id,p]));
    if (!available.size) throw Error("Calendaria returned no weather presets");
    const conditions = {};
    const chances = {};
    let min = -40;
    let max = 50;
    let index = 0;
    for (const [id,preset] of available) {
        const tempMin = Number.isFinite(preset.tempMin) ? preset.tempMin : null;
        const tempMax = Number.isFinite(preset.tempMax) ? preset.tempMax : null;
        min = Math.min(min,tempMin ?? min);
        max = Math.max(max,tempMax ?? max);
        conditions[stableKey("weather",index++)] = {
            id, enabled:true, tempMin:tempMin?.toString() ?? null, tempMax:tempMax?.toString() ?? null
        };
        chances[id] = {id,enabled:true,chance:100/available.size};
    }
    const directions = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
    return {
        id:outlandsId, name:inRussian ? "Внешние Земли" : "Outlands",
        description:inRussian ? "Все виды погоды имеют равный базовый шанс в любое время года."
            : "All weather presets have equal base weights throughout the year.",
        windSpeedRange:{min:0,max:5},
        windDirections:Object.fromEntries(directions.map(d=>[d,100/directions.length])),
        temperatures:{_default:{min,max}},presets:conditions,
        seasonOverrides:Object.fromEntries(seasons.map(({name})=>[name,{
            temperatures:{min,max},presets:structuredClone(chances)
        }]))
    };
}
