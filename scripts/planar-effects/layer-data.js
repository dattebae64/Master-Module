// Layers v2. Keep the original layer IDs in scene flags.
export const layers = {
    "bytopia": [
        {
            "id": "bytopia.1",
            "number": 1,
            "name": "Дотион",
            "en": "Dothion",
            "physical": "Обжитые поля и пастбища. Над головой видна дикая сторона Шуррока.",
            "references": [
                "flip"
            ],
            "source": "M3 ch.7 / Dothion",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "bytopia.2",
            "number": 2,
            "name": "Шуррок",
            "en": "Shurrock",
            "physical": "Горы, быстрые реки, внезапные бури. С поверхности видны поселения Дотиона.",
            "references": [
                "flip",
                "wind"
            ],
            "source": "M3 ch.7 / Shurrock",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "elysium": [
        {
            "id": "elysium.1",
            "number": 1,
            "name": "Амория",
            "en": "Amoria",
            "physical": "Умеренные луга вдоль Океануса. Отсюда река уходит в Звериные Земли.",
            "references": [],
            "source": "M3 ch.7 / Amoria",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "elysium.2",
            "number": 2,
            "name": "Эрония",
            "en": "Eronia",
            "physical": "Высокие горы, пороги и водопады. Плавание по реке прерывается наземными обходами.",
            "references": [
                "water"
            ],
            "source": "M3 ch.7 / Eronia",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "elysium.3",
            "number": 3,
            "name": "Белиэрин",
            "en": "Belierin",
            "physical": "Заболоченные низины и туманы. Отмечать непроходимую воду и сухие островки раздельно.",
            "references": [
                "fog",
                "water"
            ],
            "source": "M3 ch.7 / Belierin",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "elysium.4",
            "number": 4,
            "name": "Таласия",
            "en": "Thalasia",
            "physical": "Океан с островами, исток Океануса. Порядок течения: IV → III → II → I.",
            "references": [
                "water"
            ],
            "source": "M3 ch.7 / Thalasia",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "beastlands": [
        {
            "id": "beastlands.1",
            "number": 1,
            "name": "Кригала",
            "en": "Krigala",
            "physical": "Вечный послеполуденный свет. Под пологом леса может быть тень.",
            "references": [
                "day"
            ],
            "source": "M3 ch.7 / Krigala",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "beastlands.2",
            "number": 2,
            "name": "Брукс",
            "en": "Brux",
            "physical": "Вечные сумерки. Свет не переходит сам собой ни в день, ни в ночь.",
            "references": [
                "twilight"
            ],
            "source": "M3 ch.7 / Brux",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "beastlands.3",
            "number": 3,
            "name": "Карасутра",
            "en": "Karasuthra",
            "physical": "Вечная ночь под луной и звёздами. Естественная тьма не равна магической.",
            "references": [
                "night"
            ],
            "source": "M3 ch.7 / Karasuthra",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "arborea": [
        {
            "id": "arborea.1",
            "number": 1,
            "name": "Арвандор",
            "en": "Arvandor",
            "physical": "Лесистые горы и долины. Название Олимп также встречается в традиции этого слоя; не создавать отдельный четвёртый слой.",
            "references": [],
            "source": "M3 ch.7 / Arvandor",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "arborea.2",
            "number": 2,
            "name": "Акваллор",
            "en": "Aquallor",
            "physical": "Море с подводными владениями. Условия на поверхности и под водой различаются.",
            "references": [
                "water"
            ],
            "source": "M3 ch.7 / Aquallor",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "arborea.3",
            "number": 3,
            "name": "Митардир",
            "en": "Mithardir",
            "physical": "Белая пыль и погребённые руины. Ветер поднимает завесы пыли.",
            "references": [
                "fog"
            ],
            "source": "M3 ch.7 / Mithardir",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "ysgard": [
        {
            "id": "ysgard.1",
            "number": 1,
            "name": "Исгард",
            "en": "Ysgard",
            "physical": "Обитаемые поверхности дрейфующих земляных глыб. Огонь преимущественно снизу, а не на дорогах поселений.",
            "references": [],
            "source": "M3 ch.7 / Ysgard",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "ysgard.2",
            "number": 2,
            "name": "Муспельхейм",
            "en": "Muspelheim",
            "physical": "Горящие глыбы. Огненная доминанта 3e относится к огненным областям; защищённые места отмечаются отдельно.",
            "references": [
                "fire"
            ],
            "source": "M3 ch.7 / Muspelheim",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "ysgard.3",
            "number": 3,
            "name": "Нидавеллир",
            "en": "Nidavellir",
            "physical": "Подземные ходы, пещеры, кузницы. Темнота зависит от местного освещения; низ не переворачивается из-за подземного положения.",
            "references": [],
            "source": "M3 ch.7 / Nidavellir",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "pandemonium": [
        {
            "id": "pandemonium.1",
            "number": 1,
            "name": "Пандесмос",
            "en": "Pandesmos",
            "physical": "Огромные тоннели и обитаемые пещеры. В узких проходах встречается взаимная компенсация притяжения стен.",
            "references": [
                "wall"
            ],
            "source": "M3 ch.7 / Pandesmos",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "pandemonium.2",
            "number": 2,
            "name": "Коцит",
            "en": "Cocytus",
            "physical": "Узкие каналы усиливают вой. Усиление звука не удваивает частоту проверок истощения.",
            "references": [
                "wall"
            ],
            "source": "M3 ch.7 / Cocytus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "pandemonium.3",
            "number": 3,
            "name": "Флегетон",
            "en": "Phlegethon",
            "physical": "Камень поглощает свет и тепло. В отличие от прочих слоёв здесь есть постоянный пол и потолок.",
            "references": [
                "floor",
                "dim"
            ],
            "source": "M3 ch.7 / Phlegethon",
            "gravityOverride3e": "normal",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "pandemonium.4",
            "number": 4,
            "name": "Агатион",
            "en": "Agathion",
            "physical": "Изолированные полости внутри камня. Не все связаны тоннелями, своевременный выход зависит от порталов.",
            "references": [
                "wall"
            ],
            "source": "M3 ch.7 / Agathion",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "carceri": [
        {
            "id": "carceri.1",
            "number": 1,
            "name": "Отрис",
            "en": "Orthrys",
            "physical": "Болота и горы. Соседние сферы особенно близки, но переход между ними всё равно требует движения.",
            "references": [
                "void"
            ],
            "source": "M3 ch.7 / Orthrys",
            "aliases": [
                "Othrys"
            ],
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "carceri.2",
            "number": 2,
            "name": "Катрис",
            "en": "Cathrys",
            "physical": "Едкие заросли и алые равнины. Воздух разъедает плоть именно среди деревьев.",
            "references": [
                "jungle",
                "void",
                "grass"
            ],
            "source": "M3 ch.7 / Cathrys",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "carceri.3",
            "number": 3,
            "name": "Минетис",
            "en": "Minethys",
            "physical": "Песчаные пустыни. Буря — отдельное событие для области, не постоянная помеха.",
            "references": [
                "sand",
                "void"
            ],
            "source": "M3 ch.7 / Minethys",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "carceri.4",
            "number": 4,
            "name": "Колотис",
            "en": "Colothys",
            "physical": "Горы, ущелья и узкие тропы. Отдельно размечать падения и безопасные уступы.",
            "references": [
                "void",
                "cliffs"
            ],
            "source": "M3 ch.7 / Colothys",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "carceri.5",
            "number": 5,
            "name": "Порфатис",
            "en": "Porphatys",
            "physical": "Чёрный снег и холодное мелкое море. Кислота действует при прямом контакте с водой или снегом.",
            "references": [
                "acidsea",
                "void"
            ],
            "source": "M3 ch.7 / Porphatys",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "carceri.6",
            "number": 6,
            "name": "Агатис",
            "en": "Agathys",
            "physical": "Один ледяной мир с вмёрзшими узниками. Не путать с Агатионом Пандемониума.",
            "references": [
                "cold",
                "void",
                "negMinor",
                "agathysCold"
            ],
            "source": "M3 ch.7 / Agathys",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "hades": [
        {
            "id": "hades.1",
            "number": 1,
            "name": "Ойнос",
            "en": "Oinos",
            "physical": "Первый мрак. Поля Кровавой войны и очаги болезней. Для заражения нужно выбрать конкретную болезнь.",
            "references": [],
            "source": "M3 ch.7 / Oinos",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "hades.2",
            "number": 2,
            "name": "Нифльхейм",
            "en": "Niflheim",
            "physical": "Второй мрак. Холодные туманы окутывают леса; границу видимости задаёт конкретный туман.",
            "references": [
                "fog"
            ],
            "source": "M3 ch.7 / Niflheim",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "hades.3",
            "number": 3,
            "name": "Плутон",
            "en": "Pluton",
            "physical": "Третий мрак. Чёрные тополя, увядшие сады и владения мёртвых. Утрата красок не означает слепоту.",
            "references": [],
            "source": "M3 ch.7 / Pluton",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "gehenna": [
        {
            "id": "gehenna.1",
            "number": 1,
            "name": "Халас",
            "en": "Khalas",
            "physical": "Раскалённые потоки пересекают склоны, Стикс обрывается водопадами. Есть пригодные для пути площадки.",
            "references": [
                "lava"
            ],
            "source": "M3 ch.7 / Khalas",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "gehenna.2",
            "number": 2,
            "name": "Чамада",
            "en": "Chamada",
            "physical": "Самый активный вулканический слой. Извержения, пепел и лава затрудняют поиск постоянного убежища.",
            "references": [
                "lava",
                "heat"
            ],
            "source": "M3 ch.7 / Chamada",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "gehenna.3",
            "number": 3,
            "name": "Мунгот",
            "en": "Mungoth",
            "physical": "Пепел смешан со снегом. Долговременное укрытие дают здания и пещеры.",
            "references": [
                "acidsnow"
            ],
            "source": "M3 ch.7 / Mungoth",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "gehenna.4",
            "number": 4,
            "name": "Крангат",
            "en": "Krangath",
            "physical": "Потухшая гора. Темно и холодно, активного вулканического освещения нет.",
            "references": [
                "cold"
            ],
            "source": "M3 ch.7 / Krangath",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "acheron": [
        {
            "id": "acheron.1",
            "number": 1,
            "name": "Авалас",
            "en": "Avalas",
            "physical": "Войска сражаются на гранях сталкивающихся железных кубов. Низ меняется при переходе через ребро.",
            "references": [
                "face"
            ],
            "source": "M3 ch.7 / Avalas",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "acheron.2",
            "number": 2,
            "name": "Тулданин",
            "en": "Thuldanin",
            "physical": "Свалки сломанных устройств. Вещи и существа могут окаменеть при длительном пребывании.",
            "references": [
                "face",
                "stone"
            ],
            "source": "M3 ch.7 / Thuldanin",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "acheron.3",
            "number": 3,
            "name": "Тинтибул",
            "en": "Tintibulus",
            "physical": "Преобладают многогранники, а не кубы. Низ задаёт текущая грань.",
            "references": [
                "face"
            ],
            "source": "M3 ch.7 / Tintibulus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "acheron.4",
            "number": 4,
            "name": "Окантус",
            "en": "Ocanthus",
            "physical": "Тьма, метель осколков чёрного льда. Притяжение подтверждено у крупных осколков и нижней плиты.",
            "references": [
                "shard",
                "blades"
            ],
            "source": "M3 ch.7 / Ocanthus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "arcadia": [
        {
            "id": "arcadia.1",
            "number": 1,
            "name": "Абеллио",
            "en": "Abellio",
            "physical": "Ровные поля, упорядоченные леса и дороги. День и ночь меняются резко, без сумерек.",
            "references": [
                "orb"
            ],
            "source": "M3 ch.7 / Abellio",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "arcadia.2",
            "number": 2,
            "name": "Буксенус",
            "en": "Buxenus",
            "physical": "Упорядоченная местность и военные лагеря. Не добавлять автоматически отдельный штраф за нарушение закона.",
            "references": [
                "orb"
            ],
            "source": "M3 ch.7 / Buxenus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "abyss": [
        {
            "id": "abyss.1",
            "number": 1,
            "name": "Равнина Бесконечных Порталов",
            "en": "Plain of Infinite Portals",
            "physical": "Пропасти и проходы на иные слои. Обычная гравитация этого слоя не является свойством всей Бездны.",
            "references": [
                "floor"
            ],
            "source": "M3 ch.7 / Abyss Traits, Plain of Infinite Portals",
            "gravityOverride3e": "normal",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.45",
            "number": 45,
            "name": "Аззаграт — первый ярус",
            "en": "Azzagrat",
            "physical": "Одна из трёх частей владения Граз’зта. Номера слоёв сохраняются раздельно. Общие ориентиры: Соляная река и переходы среди деревьев-гадюк и печей зелёного огня.",
            "references": [],
            "source": "M3 ch.7 / Azzagrat",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.46",
            "number": 46,
            "name": "Аззаграт — второй ярус",
            "en": "Azzagrat",
            "physical": "Средняя часть тройного владения. Переход не считается выходом из Бездны. Общие ориентиры: Соляная река и переходы среди деревьев-гадюк и печей зелёного огня.",
            "references": [],
            "source": "M3 ch.7 / Azzagrat",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.47",
            "number": 47,
            "name": "Аззаграт — третий ярус",
            "en": "Azzagrat",
            "physical": "Третья часть владения. Не применять свойства дворца ко всему слою. Общие ориентиры: Соляная река и переходы среди деревьев-гадюк и печей зелёного огня.",
            "references": [],
            "source": "M3 ch.7 / Azzagrat",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.66",
            "number": 66,
            "name": "Паутина Демонов",
            "en": "Demonweb Pits",
            "physical": "Переплетение ходов и порталов Лолс в версии Великого Колеса. Паутина не означает автоматического опутывания.",
            "references": [],
            "source": "M3 ch.7 / Demonweb Pits",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.88",
            "number": 88,
            "name": "Зияющая Пасть",
            "en": "Gaping Maw",
            "physical": "Владения Демогоргона: море, джунгли и побережье. Подводные условия только ниже поверхности.",
            "references": [
                "water"
            ],
            "source": "M3 ch.7 / Gaping Maw",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.113",
            "number": 113,
            "name": "Танатос",
            "en": "Thanatos",
            "physical": "Танатос Оркуса: лёд, разреженный воздух и лунное освещение. Опасность для живых исходит от самого слоя.",
            "references": [
                "cold",
                "negMinor"
            ],
            "source": "M3 ch.7 / Thanatos",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "abyss.222",
            "number": 222,
            "name": "Ямы Слизи",
            "en": "Slime Pits",
            "physical": "Слой Джуиблекса и Зуггтмой. Вязкие области размечаются отдельно.",
            "references": [
                "mud"
            ],
            "source": "M3 ch.7 / Slime Pits",
            "aliases": [
                "Shedaklah"
            ],
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "mount-celestia": [
        {
            "id": "celestia.1",
            "number": 1,
            "name": "Луния",
            "en": "Lunia",
            "physical": "Серебряное море под звёздным небом. Обычный вход ведёт в воду; на берегу начинаются пути наверх.",
            "references": [
                "water"
            ],
            "source": "M3 ch.7 / Lunia",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.2",
            "number": 2,
            "name": "Меркурия",
            "en": "Mercuria",
            "physical": "Золотой свет, горные склоны и усыпальницы героев. Подъём идёт по тропам между плато.",
            "references": [],
            "source": "M3 ch.7 / Mercuria",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.3",
            "number": 3,
            "name": "Венья",
            "en": "Venya",
            "physical": "Снежные вершины, ручьи и обжитые долины. Снег на перевале не означает смертельный холод везде.",
            "references": [
                "cold"
            ],
            "source": "M3 ch.7 / Venya",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.4",
            "number": 4,
            "name": "Солания",
            "en": "Solania",
            "physical": "Туманные долины, монастыри, подземные залы и богатые рудой пики.",
            "references": [
                "fog"
            ],
            "source": "M3 ch.7 / Solania",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.5",
            "number": 5,
            "name": "Мертион",
            "en": "Mertion",
            "physical": "Горные равнины и цитадели. Здесь просторнее, чем на узких тропах нижних слоёв.",
            "references": [],
            "source": "M3 ch.7 / Mertion",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.6",
            "number": 6,
            "name": "Йовар",
            "en": "Jovar",
            "physical": "Драгоценные камни отражают свет. Через небесный город ведёт путь к вершине.",
            "references": [],
            "source": "M3 ch.7 / Jovar",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "celestia.7",
            "number": 7,
            "name": "Хрониас",
            "en": "Chronias",
            "physical": "Вершина скрыта сиянием. Не назначать персонажам автоматическое исчезновение или ослепление.",
            "references": [],
            "source": "M3 ch.7 / Chronias",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ],
    "nine-hells": [
        {
            "id": "baator.1",
            "number": 1,
            "name": "Авернус",
            "en": "Avernus",
            "physical": "Выжженные равнины под красным небом. Огненные взрывы на открытом месте — версия 3e.",
            "references": [
                "meteor"
            ],
            "source": "M3 ch.7 / Avernus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.2",
            "number": 2,
            "name": "Дис",
            "en": "Dis",
            "physical": "Железные горы и раскалённые стены Железного города. Контакт с металлом не равен урону от всего воздуха.",
            "references": [],
            "source": "M3 ch.7 / Dis",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.3",
            "number": 3,
            "name": "Минаврос",
            "en": "Minauros",
            "physical": "Болота, грязевые провалы, осадки. Скорость снижать на отмеченных вязких участках.",
            "references": [
                "mud"
            ],
            "source": "M3 ch.7 / Minauros",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.4",
            "number": 4,
            "name": "Флегетос",
            "en": "Phlegethos",
            "physical": "Огненные реки и воспламенённый воздух. В 3e огненная доминанта, не только обычная жара.",
            "references": [
                "fire"
            ],
            "source": "M3 ch.7 / Phlegethos",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.5",
            "number": 5,
            "name": "Стигия",
            "en": "Stygia",
            "physical": "Замёрзшее море, льдины и Стикс. Влияние Стикса не распространяется на всю воду слоя.",
            "references": [
                "cold",
                "water"
            ],
            "source": "M3 ch.7 / Stygia",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.6",
            "number": 6,
            "name": "Малболг",
            "en": "Malbolge",
            "physical": "Неустойчивые склоны и обвалы. Камнепад разыгрывается в зоне траектории, а не одновременно на всей сцене.",
            "references": [],
            "source": "M3 ch.7 / Malbolge",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.7",
            "number": 7,
            "name": "Маладомини",
            "en": "Maladomini",
            "physical": "Заброшенные города и выработки. Нет единого урона за присутствие в руинах.",
            "references": [],
            "source": "M3 ch.7 / Maladomini",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.8",
            "number": 8,
            "name": "Кания",
            "en": "Cania",
            "physical": "Быстро движущиеся ледники и сверхъестественный холод. В 3e обычной зимней одежды недостаточно.",
            "references": [
                "cania",
                "pit"
            ],
            "source": "M3 ch.7 / Cania",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        },
        {
            "id": "baator.9",
            "number": 9,
            "name": "Нессус",
            "en": "Nessus",
            "physical": "Плато прорезано глубокими пропастями. Условия в крепости и над ущельем задаются отдельно.",
            "references": [],
            "source": "M3 ch.7 / Nessus",
            "gravityOverride3e": "inherit",
            "timeOverride3e": "inherit",
            "inheritParent": true
        }
    ]
};
export const borders = {
    "ice": {
        "id": "ice",
        "kind": "para",
        "parentHint": "ice",
        "name": "Лёд",
        "composition": "Вода + Воздух",
        "physical": "Сплошной лёд, полости и трещины. В туннелях возможен воздух, внутри льда дышать нечем.",
        "hazard2e": "Незащищённый путник получает 1к6 за раунд от холода. Протопленный проход может снова замёрзнуть.",
        "magic2e": "Индивидуально огранённые стекло или кристалл под мага и заклинание.",
        "references": [
            "cold"
        ],
        "source": "IP / Ice",
        "autoApply": false,
        "profileId": "ice",
        "gravity2e": "present"
    },
    "magma": {
        "id": "magma",
        "kind": "para",
        "parentHint": "magma",
        "name": "Магма",
        "composition": "Земля + Огонь",
        "physical": "Есть тяжесть, лавовые моря и непригодная для дыхания атмосфера. Полёт спасает от погружения, но не обеспечивает воздух.",
        "hazard2e": "Жар зависит от естественного КД по старой таблице. Сопротивление урону не создаёт дыхательную среду.",
        "magic2e": "Хрупкая фигурка пламени из обсидиана, базальта или иной вулканической породы.",
        "references": [
            "lava",
            "heat"
        ],
        "source": "IP / Magma",
        "autoApply": false,
        "profileId": "magma",
        "gravity2e": "present"
    },
    "ooze": {
        "id": "ooze",
        "kind": "para",
        "parentHint": "ooze",
        "name": "Слизь",
        "composition": "Земля + Вода",
        "physical": "В массе грязи нет гравитации, исключение — Шлаковые болота. Течения уносят неподвижных. Встречаются воздушные полости.",
        "hazard2e": "Приходится плыть; вязкая среда и отсутствие воздуха — разные препятствия.",
        "magic2e": "Огонь обычно наносит половину урона или не действует. Ключи — густые масла, настойки и эликсиры.",
        "references": [
            "mud"
        ],
        "source": "IP / Ooze",
        "autoApply": false,
        "profileId": "ooze",
        "gravity2e": "none"
    },
    "ash-smoke": {
        "id": "smoke",
        "kind": "para",
        "parentHint": "ash",
        "name": "Дым",
        "composition": "Воздух + Огонь",
        "physical": "Нет постоянного низа. Горячие взвеси и ядовитые облака, воздух для обычного дыхания непригоден.",
        "hazard2e": "У границы Огня особо горячие области. Не считать весь объём лавой или зоной огненной доминанты.",
        "magic2e": "Вдыхаемые при колдовстве пары, часто от специально приготовленного благовония.",
        "references": [
            "fog"
        ],
        "source": "IP / Smoke",
        "autoApply": false,
        "variantOf": "ash",
        "notAliasOf": "quasi-ash",
        "profileId": "ash",
        "gravity2e": "subjective"
    },
    "lightning": {
        "id": "quasi-lightning",
        "kind": "quasi",
        "parentHint": "quasi-lightning",
        "name": "Молния",
        "composition": "Воздух + Позитивная энергия",
        "physical": "Облака и разряды. Передвижение как на Плане Воздуха 2e. Внутри облаков возможны плазменные карманы.",
        "hazard2e": "Каждый раунд 10% для чужака; металла больше, чем в кинжале, — попадание гарантировано. Удар 1к8 × 10; плазменный карман отдельно 20к10. Спасбросок против жезлов уменьшает урон молнией вдвое. Второй спасбросок против жезлов — от глухоты на 2к4 часа; защита от электричества не гасит гром.",
        "magic2e": "Контролируемый выброс энергии из накопителя.",
        "references": [],
        "source": "IP / Lightning",
        "autoApply": false,
        "profileId": "quasi-lightning",
        "gravity2e": "subjective"
    },
    "radiance": {
        "id": "quasi-radiance",
        "kind": "quasi",
        "parentHint": "quasi-radiance",
        "name": "Сияние",
        "composition": "Огонь + Позитивная энергия",
        "physical": "Свет со всех сторон. Защита глаз и защита от жара решают разные задачи.",
        "hazard2e": "Ослепляющее сияние и нагрев тела. Таблица естественного КД 2e задаёт от 0 до 6к6 за раунд. Не подставлять КД 5e.",
        "magic2e": "Определённый цвет, зависящий от изменяемого заклинания.",
        "references": [],
        "source": "IP / Radiance",
        "autoApply": false,
        "profileId": "quasi-radiance",
        "gravity2e": "subjective"
    },
    "minerals": {
        "id": "quasi-mineral",
        "kind": "quasi",
        "parentHint": "quasi-mineral",
        "name": "Минералы",
        "composition": "Земля + Позитивная энергия",
        "physical": "Сплошной кристалл, жилы и воздушные полости. В узких проходах острые грани ранят движущихся.",
        "hazard2e": "Ежедневный спасбросок от окаменения. В тесном проходе движение причиняет 1к4 за раунд до поправок магической защиты. Эфирное существо слышно с 60 футов, при обострённом слухе — с 90.",
        "magic2e": "Тон, возникающий при вибрации кристалла.",
        "references": [],
        "source": "IP / Mineral",
        "autoApply": false,
        "profileId": "quasi-mineral",
        "gravity2e": "unspecified"
    },
    "steam": {
        "id": "quasi-steam",
        "kind": "quasi",
        "parentHint": "quasi-steam",
        "name": "Пар",
        "composition": "Вода + Позитивная энергия",
        "physical": "Основная среда — прохладная влажная взвесь. Горячие карманы локальны. В тумане можно плыть вместо управляемого падения.",
        "hazard2e": "Дышащие существа замедлены как при Slow в 2e. Water Breathing устраняет затруднение. Не применять полный набор штрафов заклинания 5e.",
        "magic2e": "Булькающие звуки добавляют словесный компонент и увеличивают время сотворения в старой системе.",
        "references": [
            "fog"
        ],
        "source": "IP / Steam",
        "autoApply": false,
        "profileId": "quasi-steam",
        "gravity2e": "subjective"
    },
    "dust": {
        "id": "quasi-dust",
        "kind": "quasi",
        "parentHint": "quasi-dust",
        "name": "Пыль",
        "composition": "Земля + Негативная энергия",
        "physical": "Нет тяжести. Облака истёртого вещества; естественного освещения нет. Движение требует толчка или магии. В Tumbling Rocks притяжение к Плану Земли. Воздух без магической помощи непригоден.",
        "hazard2e": "Каждый turn 2e (10 минут) чужак получает 2к6, спасбросок от дыхания уменьшает вдвое. При 0 хитов — распад. Страдают и предметы. Предметы спасаются от дезинтеграции; обычное магическое лечение этих ран на плане требует также Restoration, Negative Plane Protection или аналога.",
        "magic2e": "Шёпот погребального плача. Обычное пламя быстро гаснет.",
        "references": [],
        "source": "IP / Dust",
        "autoApply": false,
        "profileId": "quasi-dust",
        "gravity2e": "none"
    },
    "vacuum": {
        "id": "quasi-vacuum",
        "kind": "quasi",
        "parentHint": "quasi-vacuum",
        "name": "Вакуум",
        "composition": "Воздух + Негативная энергия",
        "physical": "Нет воздуха, звука через пустоту и среды, которую можно преобразовать в воздух. Можно выбрать низ и падать в его сторону. Крылья без воздуха не обеспечивают тяги.",
        "hazard2e": "Сочленённые механизмы раз в час проходят спасбросок предмета от кислоты: простые +4, сложные −4. Это слипание деталей, не кислотный урон. При провале механизм заклинивает; ремонт возможен вне вакуума в пригодной атмосфере.",
        "magic2e": "Ключ — выпускаемый пар. Превращать окружающую среду в воздух нечем; магия, устраняющая нужду дышать, решает другую задачу.",
        "references": [],
        "source": "IP / Vacuum",
        "autoApply": false,
        "profileId": "quasi-vacuum",
        "gravity2e": "subjective"
    },
    "quasi-ash": {
        "id": "quasi-ash",
        "kind": "quasi",
        "parentHint": "quasi-ash",
        "name": "Пепел",
        "composition": "Огонь + Негативная энергия",
        "physical": "Есть гравитация. Холодная зола отнимает тепло даже у вещей. Не путать с горячей границей Огня и Воздуха 5e.",
        "hazard2e": "Без магической защиты 2к6 за turn 2e (10 минут). Обычная природная невосприимчивость к холоду в этом описании не спасает.",
        "magic2e": "Пепел конкретного материала возвращает отдельные мгновенные огненные эффекты. Длительное горение не поддерживается.",
        "references": [],
        "source": "IP / Ash",
        "autoApply": false,
        "profileId": "quasi-ash",
        "gravity2e": "present"
    },
    "salt": {
        "id": "quasi-salt",
        "kind": "quasi",
        "parentHint": "quasi-salt",
        "name": "Соль",
        "composition": "Вода + Негативная энергия",
        "physical": "Есть тяжесть, нет естественного света. Соляные отложения вытягивают влагу. Высыхание — самостоятельная опасность, не следствие высокой температуры.",
        "hazard2e": "Без магической защиты 2к6 за раунд, для водных существ вдвое больше. Не путать с обычным учётом питья.",
        "magic2e": "Дополнительные жидкости, которые среда быстро поглощает.",
        "references": [],
        "source": "IP / Salt",
        "autoApply": false,
        "profileId": "quasi-salt",
        "gravity2e": "present"
    }
};
export const laws = {
    "flip": {
        "edition": "3e",
        "name": "Переход через середину",
        "text": "При подъёме по скале через границу слоёв Реакция Сл 20 против падения. Заранее закрепившиеся обходятся без проверки. Полёт и левитация не требуют её.",
        "scope": "boundary",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Cross the midpoint"
    },
    "wall": {
        "edition": "3e",
        "name": "Направленная тяжесть",
        "text": "Вниз к ближайшей стене. Нулевая тяжесть только в отмеченном узком месте, где притяжение уравновешено.",
        "scope": "surface",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Wall gravity"
    },
    "floor": {
        "edition": "3e",
        "name": "Обычная тяжесть",
        "text": "Заменить унаследованное направление на обычное. Не добавлять второй эффект.",
        "scope": "layer",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "gravityOverride": "normal",
        "en": "Normal gravity"
    },
    "dim": {
        "edition": "3e",
        "name": "Поглощение света",
        "text": "Дальность естественного и магического света ×0,5. Не менять дальность тёмного зрения и интенсивность света.",
        "scope": "layer",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "radiusMultiplier": 0.5,
        "en": "Half light range"
    },
    "void": {
        "edition": "3e",
        "name": "Пространство между сферами",
        "text": "Более 100 футов от поверхности ближайшей сферы — невесомость без движения мыслью. На 100 футах ещё действует обычная тяжесть.",
        "scope": "altitude",
        "autoApply": false,
        "source": "M3 гл. 7, Carceri / Movement and Combat",
        "thresholdFeet": 100,
        "operator": ">",
        "distanceFrom": "nearestOrbSurface",
        "gravityOverride": "none",
        "en": "Weightlessness between orbs"
    },
    "jungle": {
        "edition": "3e",
        "name": "Воздух джунглей",
        "text": "1к4 кислотой за минуту в джунглях. Не на равнинах.",
        "scope": "zone",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "1d4",
        "period": "exposure",
        "intervalSeconds": 60,
        "damageType": "acid",
        "resolution": "exposure",
        "en": "Acidic air"
    },
    "sand": {
        "edition": "3e",
        "name": "Песчаная буря",
        "text": "Один шанс 10% за 24 часа на область, не на каждого персонажа.",
        "scope": "region",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "chancePercent": 10,
        "intervalDays": 1,
        "en": "Sandstorm"
    },
    "acidsea": {
        "edition": "3e",
        "name": "Кислотный контакт",
        "text": "1к6 кислотой за 10 минут прямого воздействия снега или воды. Одновременный контакт не удваивать.",
        "scope": "contact",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "1d6",
        "period": "exposure",
        "intervalSeconds": 600,
        "damageType": "acid",
        "resolution": "exposure",
        "en": "Acid contact"
    },
    "acidsnow": {
        "edition": "3e",
        "name": "Кислотный снег",
        "text": "Снегопад занимает около 80% времени; 1к4 кислотой за минуту воздействия. Пещера или строение укрывает. Не бросать 80% каждую минуту.",
        "scope": "exposed",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "1d4",
        "period": "exposure",
        "intervalSeconds": 60,
        "damageType": "acid",
        "resolution": "exposure",
        "en": "Acid snow"
    },
    "meteor": {
        "edition": "3e",
        "name": "Огненный взрыв",
        "text": "Для путников вне зданий и пещер 10% в сутки оказаться в центре взрыва 6к6 огнём. Событие общее для группы.",
        "scope": "exposedTravellers",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "chancePercent": 10,
        "intervalDays": 1,
        "formula": "6d6",
        "en": "Fireburst"
    },
    "cania": {
        "edition": "3e",
        "name": "Пронизывающий холод",
        "text": "3к10 холодом каждый раунд вне укрытия. Обычная одежда не помогает. Не складывать автоматически с проверкой холода 5e.",
        "scope": "exposed",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "3d10",
        "period": "round",
        "intervalSeconds": 6,
        "damageType": "cold",
        "resolution": "exposure",
        "en": "Piercing cold"
    },
    "fire": {
        "edition": "3e",
        "name": "Огненная доминанта",
        "text": "3к10 огнём за раунд в области огненной доминанты, горючее воспламеняется; существа из воды получают двойной урон. На Флегетосе доминанта всего слоя, в Муспельхейме — только отдельных мест.",
        "scope": "fireDominantArea",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке; M3 гл. 1, Elemental and Energy Traits",
        "formula": "3d10",
        "period": "round",
        "intervalSeconds": 6,
        "damageType": "fire",
        "resolution": "exposure",
        "en": "Fire dominance"
    },
    "face": {
        "edition": "3e",
        "name": "Грани",
        "text": "Притяжение к опорной грани. Меняется ориентация, не сила тяжести.",
        "scope": "surface",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Cube faces"
    },
    "stone": {
        "edition": "3e",
        "name": "Консервация",
        "text": "Каждые 30 дней 1% на каждый предмет или существо, включая нежить. При срабатывании существо делает спасбросок Стойкости Сл 18. Отмена окаменения требует магии уровня Wish или Miracle.",
        "scope": "objectOrCreature",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "chancePercent": 1,
        "intervalDays": 30,
        "saveAfterTrigger": "Fortitude 18 (только существо)",
        "en": "Petrification"
    },
    "shard": {
        "edition": "3e",
        "name": "Осколки",
        "text": "Притяжение к поверхности крупных осколков и нижнего ледяного листа. Не назначать единую нормаль всей сцене.",
        "scope": "surface",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Shard gravity"
    },
    "blades": {
        "edition": "3e",
        "name": "Ледяная буря",
        "text": "По незащищённым существам и предметам атака +10 за раунд, 2к6 при попадании. В 3e игнорирует снижение урона, но не твёрдость.",
        "scope": "exposed",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "2d6",
        "period": "round",
        "intervalSeconds": 6,
        "damageType": "physical3e",
        "resolution": "attack",
        "attackBonus": 10,
        "en": "Ice blades"
    },
    "day": {
        "edition": "visual",
        "name": "Постоянный день",
        "text": "Не синхронизировать с мировыми часами. Не выдавать автоматически эффект заклинания дневного света.",
        "scope": "layer",
        "autoApply": false,
        "source": "Визуальная настройка по описанию слоя; не числовое правило",
        "en": "Day"
    },
    "twilight": {
        "edition": "visual",
        "name": "Постоянные сумерки",
        "text": "Отдельная настройка освещения без автоматической ночи.",
        "scope": "layer",
        "autoApply": false,
        "source": "Визуальная настройка по описанию слоя; не числовое правило",
        "en": "Twilight"
    },
    "night": {
        "edition": "visual",
        "name": "Постоянная ночь",
        "text": "Сохранить локальные источники света и зрение токенов.",
        "scope": "layer",
        "autoApply": false,
        "source": "Визуальная настройка по описанию слоя; не числовое правило",
        "en": "Night"
    },
    "orb": {
        "edition": "visual",
        "name": "Шар дня и ночи",
        "text": "Резко сменять две фазы по местному расписанию. 24 реальные минуты — настройка ведущего, не длительность из книги.",
        "scope": "layer",
        "autoApply": false,
        "source": "Визуальная настройка по описанию слоя; не числовое правило",
        "en": "Day and night orb"
    },
    "water": {
        "edition": "5e14",
        "name": "Вода",
        "text": "Только при плавании без скорости плавания: за каждый час спасбросок Телосложения Сл 10 или степень истощения. Глубже 100 футов час за два, глубже 200 — за четыре. Дыхание учитывать отдельно.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "en": "Swimming"
    },
    "wind": {
        "edition": "5e14",
        "name": "Сильный ветер",
        "text": "Помеха дальнобойным атакам оружием и проверкам Внимательности на слух. Гасит открытое пламя, рассеивает туман. Летящему нужно приземлиться к концу хода или упасть.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "en": "Strong wind"
    },
    "fog": {
        "edition": "5e14",
        "name": "Плохая видимость",
        "text": "Только в отмеченной зоне: слабая заслонённость даёт помеху Внимательности на зрение, сильная блокирует зрение сквозь неё.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "en": "Poor visibility"
    },
    "cold": {
        "edition": "5e14",
        "name": "Чрезвычайный холод",
        "text": "При температуре 0 °F (около −18 °C) или ниже: каждый час Телосложение Сл 10 или степень истощения. Сопротивление или иммунитет к холоду, адаптация либо зимняя одежда дают автоуспех.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "exclusiveWith": [
            "agathysCold",
            "cania"
        ],
        "en": "Extreme cold"
    },
    "heat": {
        "edition": "5e14",
        "name": "Чрезвычайная жара",
        "text": "От 100 °F (около 38 °C) без питьевой воды: каждый час Телосложение Сл 5, затем +1 за час. Провал — степень истощения. Средняя или тяжёлая броня, плотная одежда — помеха. Адаптация, сопротивление или иммунитет к огню — автоуспех.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "exclusiveWith": [
            "fire"
        ],
        "en": "Extreme heat"
    },
    "mud": {
        "edition": "5e14",
        "name": "Труднопроходимая местность",
        "text": "Только на отмеченных клетках каждый фут стоит ещё один фут движения. Не делить скорость актёра на два для всей сцены.",
        "scope": "zone",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "en": "Difficult terrain"
    },
    "lava": {
        "edition": "5e14",
        "name": "Контакт с лавой",
        "text": "Ориентир импровизированного урона: 10к10 вброд, 18к10 погружение. Конкретный момент назначает мастер.",
        "scope": "contact",
        "autoApply": false,
        "source": "D 110, 116–117, 249; PH гл. 8",
        "en": "Lava"
    },
    "negMinor": {
        "name": "Малая негативная доминанта",
        "text": "Живые получают 1к6 за раунд. При 0 хитов или ниже рассыпаются в пепел. Не приравнивать автоматически к урону некротической энергией 5e.",
        "edition": "3e",
        "scope": "living",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке; M3 гл. 1, Elemental and Energy Traits",
        "formula": "1d6",
        "period": "round",
        "intervalSeconds": 6,
        "damageType": "negative3e",
        "resolution": "exposure",
        "en": "Minor negative dominance"
    },
    "agathysCold": {
        "name": "Холод Агатиса",
        "text": "Ледяной воздух причиняет 1к2 холодом за раунд, отдельно от негативной энергии.",
        "edition": "3e",
        "scope": "exposed",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "formula": "1d2",
        "period": "round",
        "intervalSeconds": 6,
        "damageType": "cold",
        "resolution": "exposure",
        "en": "Agathys frost"
    },
    "grass": {
        "name": "Режущие травы",
        "text": "На равнине при двойном движении или беге каждый раунд Реакция Сл 20, при провале 1к4 урона.",
        "edition": "3e",
        "scope": "zone",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Cathrys grass"
    },
    "cliffs": {
        "name": "Вне торговых троп",
        "text": "Лазание Сл 15, за полный раунд продвижение на половину скорости.",
        "edition": "3e",
        "scope": "zone",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Climbing off the trade routes"
    },
    "pit": {
        "name": "Спуск к Нессусу",
        "text": "При первом входе в нисходящий поток над Ямой летящий совершает спасбросок Реакции Сл 30. Провал: удар о лёд на 20к6; успех: безопасный воздушный коридор.",
        "edition": "3e",
        "scope": "zone",
        "autoApply": false,
        "source": "M3 гл. 7, слой по ссылке",
        "en": "Descent to Nessus"
    }
};
