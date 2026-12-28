export const loreSources = {
    harptos: ["Simple Calendar · Harptos", "https://github.com/vigoren/foundryvtt-simple-calendar/blob/main/src/predefined-calendars/harptos.json"],
    waterdeep: ["Waterdeep: Dragon Heist · Volo’s Waterdeep Enchiridion", "https://marketplace.dndbeyond.com/adventures/waterdeep-dragon-heist"],
    realms: ["Sword Coast Adventurer’s Guide · A Brief History", "https://www.dndbeyond.com/sources/dnd/scag"],
    eberron: ["Simple Calendar · Eberron", "https://github.com/vigoren/foundryvtt-simple-calendar/blob/main/src/predefined-calendars/eberron.json"],
    lastWar: ["Eberron: Rising from the Last War · Welcome to Eberron", "https://marketplace.dndbeyond.com/settings/eberron-rising-from-the-last-war"],
    sigil: ["Ken Lipka · Sigil’s Philosophical Calendar", "https://mimir.net/culture/philosophies/the-philosophical-year/"],
    planescape: ["Planescape: Adventures in the Multiverse · Sigil and the Outlands", "https://marketplace.dndbeyond.com/settings/planescape-adventures-in-the-multiverse"]
};

function day(id, month, date, scope, source, en, ru, end = date) {
    return {id, month, day: date, end, scope, source, en, ru};
}

export const sigilMonths = [
    ["Regula", "Регула"], ["Accordant", "Аккордант"], ["Retributus", "Ретрибутус"],
    ["Narciss", "Нарцисс"], ["Tithing", "Тайтинг"], ["Savorus", "Саворус"], ["The Pivot", "Перелом"],
    ["Catechism", "Катехизис"], ["Sacrilegion", "Сакрилегион"], ["Nihilum", "Нигилум"],
    ["Mortis", "Мортис"], ["Decadre", "Декадр"], ["Capricious", "Капричиус"]
];
export const sigilWeekdays = [
    ["Lady", "Леди"], ["Market", "Рынок"], ["Guild", "Гильдия"], ["Clerk", "Писарь"],
    ["Hive", "Улей"], ["Low", "Низина"], ["Void", "Пустота"]
];

const faerun = [
    day("midwinter", 1, 31, "realms", "harptos", ["Midwinter", "A festival between Hammer and Alturiak. It marks the middle of winter."],
        ["Середина зимы", "Праздничный день между Хаммером и Альтуриаком. Отмечает середину зимы."]),
    day("spring-equinox", 3, 19, "realms", "harptos", ["Spring Equinox", "The spring equinox in the Calendar of Harptos."],
        ["Весеннее равноденствие", "День весеннего равноденствия по Харптосу."]),
    day("greengrass", 4, 31, "realms", "harptos", ["Greengrass", "A spring festival between Tarsakh and Mirtul, often marked with flowers and celebrations outdoors."],
        ["Зеленотравье", "Весенний праздник между Тарсаком и Миртулом. Его встречают цветами и гуляньями."]),
    day("summer-solstice", 6, 20, "realms", "harptos", ["Summer Solstice", "The summer solstice in the Calendar of Harptos."],
        ["Летнее солнцестояние", "День летнего солнцестояния по Харптосу."]),
    day("midsummer", 7, 31, "realms", "harptos", ["Midsummer", "A festival of summer feasting between Flamerule and Eleasis."],
        ["Середина лета", "День летних пиров между Флеймрулом и Элеасисом."]),
    day("shieldmeet", 7, 32, "realms", "harptos", ["Shieldmeet", "An extra day after Midsummer in leap years. Communities use it for games, public gatherings and renewing agreements."],
        ["Щитовой сход", "Дополнительный день после Середины лета в високосный год. В это время устраивают игры, сходы и возобновляют договоры."]),
    day("autumn-equinox", 9, 21, "realms", "harptos", ["Autumn Equinox", "The autumn equinox in the Calendar of Harptos."],
        ["Осеннее равноденствие", "День осеннего равноденствия по Харптосу."]),
    day("highharvestide", 9, 31, "realms", "harptos", ["Highharvestide", "A harvest festival between Eleint and Marpenoth. It is also a traditional time to set out before winter."],
        ["Праздник урожая", "Праздник между Элейнтом и Марпенотом. По традиции после сбора урожая ещё можно отправиться в дорогу до зимы."]),
    day("feast-of-the-moon", 11, 31, "realms", "harptos", ["Feast of the Moon", "A day between Uktar and Nightal to remember the dead and tell stories of ancestors."],
        ["Пир Луны", "День между Уктаром и Найтолом. Вспоминают умерших и рассказывают истории о предках."]),
    day("winter-solstice", 12, 20, "realms", "harptos", ["Winter Solstice", "The winter solstice in the Calendar of Harptos."],
        ["Зимнее солнцестояние", "День зимнего солнцестояния по Харптосу."]),
    day("fleetwake", 3, 21, "waterdeep", "waterdeep", ["Fleetwake", "Waterdeep celebrates its ships and sailors with harbor festivities, races and remembrance."],
        ["Праздник флота", "Уотердип чествует корабли и моряков. В гавани устраивают гонки и поминают погибших в море."], 30),
    day("trolltide", 6, 1, "waterdeep", "waterdeep", ["Trolltide", "Children dress as trolls and roam Waterdeep to commemorate the city’s victory in the Second Trollwar."],
        ["День троллей", "Дети наряжаются троллями и обходят улицы Уотердипа в память о победе во Второй войне с троллями."]),
    day("dragondown", 6, 20, "waterdeep", "waterdeep", ["Dragondown", "Waterdeep remembers past battles with dragons, often with bonfires and dragon effigies."],
        ["День падения драконов", "Уотердип вспоминает битвы с драконами. На празднике разводят костры и сжигают драконьи чучела."]),
    day("founders-day", 7, 1, "waterdeep", "waterdeep", ["Founders’ Day", "Waterdeep marks its founding with public festivities and displays of civic history."],
        ["День основания", "Уотердип отмечает основание города. На улицах пересказывают и разыгрывают истории из его прошлого."]),
    day("ahghairon", 8, 1, "waterdeep", "waterdeep", ["Ahghairon’s Day", "Waterdeep honors Ahghairon, the founding Open Lord of its system of government."],
        ["День Агхайрона", "Уотердип чтит Агхайрона, первого Открытого лорда при нынешней системе правления."]),
    day("brightswords", 9, 21, "waterdeep", "waterdeep", ["Brightswords", "The City Watch, City Guard and other defenders of Waterdeep put their skills on public display."],
        ["Светлые клинки", "Городская стража, гарнизон и другие защитники Уотердипа устраивают публичные состязания и показы."]),
    day("day-of-wonders", 10, 3, "waterdeep", "waterdeep", ["Day of Wonders", "Waterdeep’s followers of Gond parade inventions through the city."],
        ["День чудес", "Последователи Гонда проносят по улицам Уотердипа свои изобретения."]),
    day("liars-night", 10, 30, "waterdeep", "waterdeep", ["Liar’s Night", "Masks, disguises and tricks mark the festivities in Waterdeep."],
        ["Ночь лжецов", "В Уотердипе в эту ночь надевают маски, меняют обличья и устраивают розыгрыши."]),
    day("simril", 12, 20, "waterdeep", "waterdeep", ["Simril", "Waterdeep marks the long winter night by staying up to watch for lucky stars."],
        ["Симрил", "Жители Уотердипа проводят долгую зимнюю ночь под открытым небом и ищут счастливые звёзды."])
];

const eberron = [
    day("rebirth-eve", 1, 14, "flame", "eberron", ["Rebirth Eve", "A Silver Flame observance at the winter solstice, with vigils through the long night."],
        ["Канун Возрождения", "Последователи Серебряного Пламени встречают зимнее солнцестояние ночным бдением."]),
    day("revelation", 1, 13, "vol", "eberron", ["Revelation Day", "A holy day of the Blood of Vol."], ["День Откровения", "Священный день Крови Вол."]),
    day("crystalfall", 2, 9, "sharn", "eberron", ["Crystalfall", "Sharn remembers the fall of the Glass Tower. Glasswork is a feature of the commemoration."],
        ["Падение Кристалла", "В Шарне вспоминают гибель Стеклянной башни. Часть поминовения посвящена изделиям из стекла."]),
    day("bright-soul", 2, 18, "flame", "eberron", ["Bright Soul’s Day", "The faithful of the Silver Flame remember the departed."],
        ["День Светлой Души", "Последователи Серебряного Пламени поминают ушедших."]),
    {...day("mourning", 2, 20, "khorvaire", "lastWar", ["The Mourning", "The destruction of Cyre is widely remembered on this date. Observances vary by community."],
        ["Скорбь", "В этот день вспоминают гибель Сайра. В разных землях память о катастрофе чтут по-разному."]), fromYear: 995},
    day("tirasday", 3, 5, "flame", "eberron", ["Tirasday", "A Silver Flame day honoring Tira Miron."], ["День Тиры", "Серебряное Пламя чтит память Тиры Мирон."]),
    day("sun-blessing", 3, 15, "host", "eberron", ["Sun’s Blessing", "Devotees of the Sovereign Host honor Dol Arrah."],
        ["Благословение Солнца", "Почитатели Верховного Воинства чтят Дол Арру."]),
    day("initiation", 4, 11, "flame", "eberron", ["Initiation Day", "A day of initiation for the faithful of the Silver Flame."],
        ["День Посвящения", "День посвящения новых последователей Серебряного Пламени."]),
    day("spring-equinox", 4, 15, "khorvaire", "eberron", ["Spring Equinox", "The spring equinox on the Khorvaire calendar."],
        ["Весеннее равноденствие", "Весеннее равноденствие по календарю Хорвайра."]),
    day("bakers-night", 5, 6, "flame", "eberron", ["Baker’s Night", "Families and friends of the Silver Flame share pastries and other sweets."],
        ["Ночь пекарей", "Последователи Серебряного Пламени собираются с семьёй и друзьями за выпечкой и сладостями."]),
    day("aureon", 5, 26, "host", "eberron", ["Aureon’s Crown", "Devotees of Aureon celebrate learning and scholarship."],
        ["Корона Ауреона", "Почитатели Ауреона отмечают день учёности и знаний."]),
    day("promisetide", 5, 28, "flame", "eberron", ["Promisetide", "An observance of the Silver Flame."], ["День Обета", "Памятный день Серебряного Пламени."]),
    day("brightblade", 6, 12, "host", "eberron", ["Brightblade", "Tournaments and displays of martial skill honor Dol Dorn."],
        ["Светлый клинок", "В честь Дол Дорна устраивают турниры и показы боевого мастерства."]),
    day("first-dawn", 6, 21, "flame", "eberron", ["First Dawn", "A holy day of the Silver Flame."], ["Первый рассвет", "Священный день Серебряного Пламени."]),
    day("silvertide", 7, 14, "flame", "eberron", ["Silvertide", "The Silver Flame looks back to its origins in the struggle against the overlords."],
        ["Серебряный прилив", "Серебряное Пламя вспоминает своё происхождение и борьбу с повелителями демонов."]),
    day("summer-solstice", 7, 15, "khorvaire", "eberron", ["Summer Solstice", "The summer solstice on the Khorvaire calendar."],
        ["Летнее солнцестояние", "Летнее солнцестояние по календарю Хорвайра."]),
    day("eight-winds", 7, 23, "sharn", "eberron", ["Race of the Eight Winds", "Flying mounts and their riders race in Sharn, cheered on by competing districts."],
        ["Гонка восьми ветров", "В Шарне состязаются всадники на летающих скакунах. Районы города болеют за своих участников."]),
    day("hunt", 8, 4, "host", "eberron", ["The Hunt", "Hunters mark the day in honor of Balinor."], ["Охота", "Охотники отмечают день в честь Балинора."]),
    day("victory", 8, 9, "flame", "eberron", ["Victory Day", "The Silver Flame commemorates victory in its crusade against lycanthropes."],
        ["День Победы", "Серебряное Пламя отмечает победу в походе против ликантропов."]),
    day("fathen", 8, 25, "sharn", "eberron", ["Fathen’s Fall", "Sharn’s faithful commemorate a priest of the Silver Flame who died exposing lycanthropes in the city."],
        ["Гибель Фатена", "Верующие Шарна поминают жреца Серебряного Пламени, погибшего при разоблачении ликантропов в городе."]),
    day("boldrei", 9, 9, "host", "eberron", ["Boldrei’s Feast", "Neighbors share food in honor of Boldrei, patron of hearth and community."],
        ["Пир Болдрей", "Соседи делят трапезу в честь Болдрей, покровительницы очага и общины."]),
    day("ascension", 10, 1, "flame", "eberron", ["The Ascension", "The faithful commemorate Tira Miron’s union with the Silver Flame."],
        ["Вознесение", "Верующие вспоминают, как Тира Мирон соединилась с Серебряным Пламенем."]),
    day("wildnight", 10, 18, "sharn", "eberron", ["Wildnight", "Sharn gives itself over to revelry from the evening of 18 Sypheros into the following morning."],
        ["Дикая ночь", "В Шарне гулянья начинаются вечером 18 Сифероса и продолжаются до следующего утра."], 19),
    day("valtros", 10, 25, "flame", "eberron", ["Saint Valtros’s Day", "An observance of the Silver Flame in honor of Saint Valtros."],
        ["День святого Валтроса", "Праздник Серебряного Пламени в честь святого Валтроса."]),
    {...day("thronehold", 11, 11, "khorvaire", "lastWar", ["Treaty of Thronehold", "The anniversary of the treaty that formally ended the Last War."],
        ["Тронхолдский договор", "Годовщина подписания договора, официально завершившего Последнюю войну."]), fromYear: 997},
    day("rampartide", 11, 24, "flame", "eberron", ["Rampartide", "An observance of the Silver Flame."], ["День Бастиона", "Памятный день Серебряного Пламени."]),
    day("khybersef", 12, 21, "flame", "eberron", ["Khybersef", "A Silver Flame holy day late in Vult."], ["Хайберсеф", "Священный день Серебряного Пламени в конце Вульта."]),
    day("long-shadows", 12, 26, "sharn", "eberron", ["Long Shadows", "Three nights associated with the Shadow and dark magic. People in Sharn take extra care after dark."],
        ["Долгие тени", "Три ночи связывают с Тенью и тёмной магией. В Шарне после наступления темноты соблюдают особую осторожность."], 28)
];

const sigil = [
    day("yawning", 1, 1, "sigil", "sigil", ["Day of Yawning", "Regula opens the new year with the Fraternity of Order’s observance."],
        ["День Зевоты", "Регула открывает новый год праздником Братства Порядка."]),
    ...sigilMonths.slice(1, -1).map(([en, ru], index) => day("factol-" + (index + 2), index + 2, 1, "sigil", "sigil",
        ["Factol’s Day · " + en, "The faction associated with this month is honored at the start of the month."],
        ["День фактора · " + ru, "В начале месяца чтят фракцию, с которой он связан."])),
    day("indulgous", 3, 28, "sigil", "sigil", ["Day of Indulgous", "An observance of the Mercykillers closes Retributus."],
        ["День Снисхождения", "Праздник Убийц Милосердия приходится на последний день Ретрибутуса."]),
    day("grace", 13, 28, "sigil", "sigil", ["Day of Grace", "A parade and public celebrations mark the last day of the year in the Cage."],
        ["День Милости", "Парадом и гуляньями жители Клетки отмечают последний день года."])
].concat(sigilMonths.flatMap((_, index) => [11, 25].map(date =>
    day("takers-" + (index + 1) + "-" + date, index + 1, date, "sigil", "sigil",
        ["Taker’s Day", "The Fated make their rounds to collect taxes on the second and fourth Clerk."],
        ["День Берущих", "Фракция Обречённых собирает налоги во второй и четвёртый день Писаря."]))));

export const observances = {faerun, eberron, sigil};

function history(id, year, scope, source, en, ru, date) {
    return {id, year, scope, source, en, ru, date};
}

export const chronicles = {
    faerun: [
        history("standing-stone", 1, "realms", "realms", ["Beginning of Dale Reckoning", "The raising of the Standing Stone marks the start of Dale Reckoning and recalls the agreement between the elves and the Dalesfolk."],
            ["Начало Летоисчисления Долин", "Возведение Стоячего Камня отмечает начало Летоисчисления Долин и напоминает о соглашении эльфов с жителями Долин."]),
        history("time-of-troubles", 1358, "realms", "realms", ["Time of Troubles", "The gods walked Toril in mortal forms, and magic became unreliable."],
            ["Смутное время", "Боги сошли на Торил в смертных обличьях, а магия перестала действовать предсказуемо."]),
        history("spellplague", 1385, "realms", "realms", ["Spellplague", "The collapse of the Weave triggered years of upheaval across Toril."],
            ["Магическая чума", "Крушение Плетения стало началом многолетних потрясений на Ториле."]),
        history("second-sundering", 1487, "realms", "realms", ["Second Sundering", "A period of upheaval in the 1480s DR reshaped the Realms and separated Abeir and Toril again."],
            ["Второй Раскол", "В 1480-х годах ЛД череда потрясений изменила Забытые Королевства и вновь разделила Абейр и Торил."])
    ],
    eberron: [
        history("galifar", 1, "khorvaire", "lastWar", ["Founding of Galifar", "Galifar I united the Five Nations. The event marks the beginning of the YK date system."],
            ["Основание Галифара", "Галифар I объединил Пять Наций. С этого события отсчитывают годы Королевства."]),
        history("war-start", 894, "khorvaire", "lastWar", ["The Last War begins", "A succession dispute after King Jarot’s death brought the Five Nations to war."],
            ["Начало Последней войны", "После смерти короля Джарота спор о наследовании престола перерос в войну Пяти Наций."]),
        history("day-of-mourning", 994, "khorvaire", "lastWar", ["Day of Mourning", "A catastrophe destroyed Cyre. The surviving gray mists mark the borders of the Mournland, and the cause remains unknown."],
            ["День Скорби", "Катастрофа уничтожила Сайр. Его земли стали Землями Скорби, а причина бедствия остаётся неизвестной."], [2, 20]),
        history("treaty-signed", 996, "khorvaire", "lastWar", ["Signing of the Treaty of Thronehold", "The treaty ended the Last War and established the political settlement of modern Khorvaire."],
            ["Подписание Тронхолдского договора", "Договор завершил Последнюю войну и закрепил политическое устройство послевоенного Хорвайра."], [11, 11])
    ],
    sigil: [
        history("great-upheaval", null, "sigil", "planescape", ["The Great Upheaval", "Sigil’s factions were forced to reduce their number. The upheaval still informs how residents talk about the limits of faction power."],
            ["Великий переворот", "Фракции Сигила заставили сократить своё число. Это событие до сих пор вспоминают, когда обсуждают границы их власти."]),
        history("faction-war", null, "sigil", "sigil", ["Faction War", "A conflict between factions reshaped the government of the City of Doors in classic Planescape."],
            ["Война фракций", "В классическом Planescape конфликт фракций изменил управление Городом Дверей."]),
        history("modron-march", null, "sigil", "planescape", ["Great Modron March", "Planar travelers know of the long modron procession between the planes. Its timing belongs to the campaign’s chronology."],
            ["Великий поход модронов", "Планарным путешественникам известно о шествии модронов через планы. Его дату мастер определяет для своей кампании."]),
        history("peak", null, "sigil", "sigil", ["Peak and Antipeak", "Cagers use Peak and Antipeak for the brightest and darkest parts of the city’s daily cycle."],
            ["Пик и Антипик", "В Клетке Пиком и Антипиком называют самое светлое и самое тёмное время местных суток."])
    ]
};
