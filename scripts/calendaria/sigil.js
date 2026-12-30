export const sigil = {
  "id": "planescape-sigil-ru",
  "name": "Planescape · Сигил",
  "years": {
    "yearZero": 1,
    "firstWeekday": 0,
    "weekStartWeekdayId": "weekday010000000",
    "resetWeekdays": false,
    "allowNegativeYears": false,
    "leapYear": null
  },
  "months": {
    "values": {
      "month01000000000": {
        "name": "Порядок",
        "abbreviation": "Пор",
        "ordinal": 1,
        "days": 28
      },
      "month02000000000": {
        "name": "Согласие",
        "abbreviation": "Сог",
        "ordinal": 2,
        "days": 28
      },
      "month03000000000": {
        "name": "Воздаяние",
        "abbreviation": "Воз",
        "ordinal": 3,
        "days": 28
      },
      "month04000000000": {
        "name": "Самость",
        "abbreviation": "Сам",
        "ordinal": 4,
        "days": 28
      },
      "month05000000000": {
        "name": "Десятина",
        "abbreviation": "Дес",
        "ordinal": 5,
        "days": 28
      },
      "month06000000000": {
        "name": "Наслаждение",
        "abbreviation": "Нас",
        "ordinal": 6,
        "days": 28
      },
      "month07000000000": {
        "name": "Поворот",
        "abbreviation": "Пов",
        "ordinal": 7,
        "days": 28
      },
      "month08000000000": {
        "name": "Катехизис",
        "abbreviation": "Кат",
        "ordinal": 8,
        "days": 28
      },
      "month09000000000": {
        "name": "Святотатство",
        "abbreviation": "Свя",
        "ordinal": 9,
        "days": 28
      },
      "month10000000000": {
        "name": "Ничто",
        "abbreviation": "Нич",
        "ordinal": 10,
        "days": 28
      },
      "month11000000000": {
        "name": "Смерть",
        "abbreviation": "Сме",
        "ordinal": 11,
        "days": 28
      },
      "month12000000000": {
        "name": "Упадок",
        "abbreviation": "Упа",
        "ordinal": 12,
        "days": 28
      },
      "month13000000000": {
        "name": "Каприз",
        "abbreviation": "Кап",
        "ordinal": 13,
        "days": 28
      }
    }
  },
  "days": {
    "values": {
      "weekday010000000": {
        "name": "День Леди",
        "abbreviation": "Лед",
        "ordinal": 1
      },
      "weekday020000000": {
        "name": "Рыночный",
        "abbreviation": "Рын",
        "ordinal": 2
      },
      "weekday030000000": {
        "name": "Гильдейский",
        "abbreviation": "Гил",
        "ordinal": 3
      },
      "weekday040000000": {
        "name": "Административный",
        "abbreviation": "Адм",
        "ordinal": 4
      },
      "weekday050000000": {
        "name": "День Улья",
        "abbreviation": "Улй",
        "ordinal": 5
      },
      "weekday060000000": {
        "name": "Нижний",
        "abbreviation": "Ниж",
        "ordinal": 6
      },
      "weekday070000000": {
        "name": "День Пустоты",
        "abbreviation": "Пус",
        "ordinal": 7
      }
    },
    "daysPerYear": 364,
    "hoursPerDay": 24,
    "minutesPerHour": 60,
    "secondsPerMinute": 60
  },
  "festivals": {
    "festival01000000": {
      "name": "День милости · Новый год",
      "description": "Общегородское перемирие по обычаю: публичные наказания откладывают, некоторые прощают старые долги. С первым светом по улицам идёт парад Гармониума. Это обычай горожан; здесь никто не поклоняется Леди Боли. Враждующие семьи садятся за один стол. Должнику стоит принести расписку: пока кредитор готов к примирению, можно попросить его при свидетелях перечеркнуть сумму. Сам по себе праздник долга не отменяет.",
      "month": 0,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-dove",
      "color": "#caa04e",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 1
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival02000000": {
      "name": "День зевоты",
      "description": "Братство порядка оглашает главную правовую находку прошлого года и отмечает отличившихся. Горожане отсыпаются после Каприза и зовут торжество Днём зевоты. В Городском суде Хашкар разбирает, как открытие меняет привычное толкование закона. Пока одни слушатели дремлют, другие сверяют формулировку со своими делами: даже одно исключение может стать основанием для пересмотра приговора. — Братство порядка. Изучают законы мультивселенной и вершат суд в Сигиле.",
      "month": 0,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-scale-balanced",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 1
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival03000000": {
      "name": "Парад Гармониума",
      "description": "Гармониум собирается в Казармах; речь фактола, награды и парад, который отправляется в кульминацию. Маршрут может выйти к Улью. От Казарм расходятся герольды, лавочники убирают с улиц лотки. Сарин чествует отличившихся патрульных и принимает новобранцев. Для одних это праздник безопасных улиц, для других — демонстрация силы у самых дверей. — Гармониум. Видят путь к миру в единстве убеждений. Патрулируют улицы и задерживают нарушителей.",
      "month": 1,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-flag",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 2
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival04000000": {
      "name": "День приговора",
      "description": "Убийцы милосердия обновляют клятвы фракции в присутствии фактола Элисон Найлесии. У Тюрьмы оглашают решения Городского суда. Родным дают услышать, за что осуждён близкий, а затем палачи исполняют приговор. Просьбу о пересмотре несут судьям Братства порядка: Убийцы милосердия отвечают за исполнение, а не за установление вины. — Убийцы милосердия. Считают исполнение приговора необходимым условием справедливости. Заведуют Тюрьмой и разыскивают беглецов.",
      "month": 2,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-gavel",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 3
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival05000000": {
      "name": "День снисхождения",
      "description": "Убийцы милосердия продают обещания смягчить будущие приговоры. Старое описание включает одну публичную казнь в кульминацию. День милости в начале года — отдельный обычай. У Тюрьмы выстраиваются очереди за письменными обещаниями. Перед покупкой выясняют, на какие проступки распространяется уступка и кому она выдана. Даже подлинная бумага смягчает наказание, но не делает владельца невиновным. — Убийцы милосердия. Считают исполнение приговора необходимым условием справедливости. Заведуют Тюрьмой и разыскивают беглецов.",
      "month": 2,
      "dayOfMonth": 27,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-scroll",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 3
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 28
          }
        ]
      }
    },
    "festival06000000": {
      "name": "День рождения каждого",
      "description": "Око разума сохраняет обычай Знака единого: сегодня каждый вправе праздновать свой день рождения, независимо от настоящей даты. За одним столом оказываются те, кто забыл дату своего рождения, и те, кто помнит несколько собственных жизней. Вместо рассказа о прошлом именинника просят назвать то, кем он намерен стать к следующей Самости. — Око разума. Через созидание и самосовершенствование стремятся обрести божественность.",
      "month": 3,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-cake-candles",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 4
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival07000000": {
      "name": "День фактола Обречённых",
      "description": "Зал записей не проводит общего торжества: каждый Обречённый проводит день, добиваясь того, на что считает себя вправе претендовать. Утром кто-то требует долю в торговом доме, другой выкупает мастерскую, третий добивается должности. В Зал записей несут завещания и купчие: сегодня особенно важно первым подтвердить своё право на спорное имущество. — Обречённые. Верят в право завоевать и удержать желаемое. Ведут городские реестры и собирают налоги.",
      "month": 4,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-coins",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 5
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival08000000": {
      "name": "День ощущений",
      "description": "Зал празднеств закрыт для большинства посетителей: Общество восприятия делится новыми переживаниями. Чувствующие приносят переживания, которых ещё нет в собрании фракции: первый полёт, страх перед собственным двойником, вкус воды с другого плана. Чужаку проще попасть внутрь, если он найдёт поручителя и предложит редкое воспоминание. — Общество восприятия. Познают мир через ощущения. Собирают чужие переживания и покровительствуют искусствам.",
      "month": 5,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-masks-theater",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 6
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival09000000": {
      "name": "Спектакль «В ожидании…»",
      "description": "Ежегодная постановка Мрачной клики. На сцене двое ждут того, кто обещал прийти. Действие продолжается и во время долгих пауз; зрители спорят, закончилась ли пьеса. Уйти, остаться или выйти на сцену и стать тем, кого ждали, — выбор самого зрителя. Дата выбрана для кампании. — Мрачная клика. Не находят в мироздании высшего смысла, но кормят голодных и заботятся о тех, кому больше некуда идти.",
      "month": 5,
      "dayOfMonth": 7,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-masks-theater",
      "color": "#bc6d47",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 6
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 8
          }
        ]
      }
    },
    "festival10000000": {
      "name": "Забег энтропии",
      "description": "Стражи судьбы устраивают забег по Улью. Бегуны стартуют вместе, но по дороге жители Улья разбирают ограждения, исчезают указатели и меняются проходы. Зрители заключают пари, кто первым доберётся до финиша и останется ли к тому времени сам финиш. Дата выбрана для кампании. — Стражи судьбы. Видят в распаде естественный ход вещей. Спорят, следует ли ускорять разрушение или дать ему идти своим чередом.",
      "month": 5,
      "dayOfMonth": 14,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-person-running",
      "color": "#bc6d47",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 6
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 15
          }
        ]
      }
    },
    "festival11000000": {
      "name": "Художественная выставка Задары",
      "description": "Титан Задара устраивает ежегодную выставку и находит новых подопечных. Рядом с известными мастерами выставляются дебютанты. Задара расспрашивает авторов о следующем замысле: её покровительство может оплатить целую экспедицию за редким материалом. Участнику стоит приготовить и работу, и убедительный ответ. Дата выбрана для кампании.",
      "month": 5,
      "dayOfMonth": 21,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-palette",
      "color": "#bc6d47",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 6
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 22
          }
        ]
      }
    },
    "festival12000000": {
      "name": "День фактола Совершенного ордена",
      "description": "У Совершенного ордена нет обязательной церемонии: каждый сам решает, как отметить праздник. В Великой гимназии можно присоединиться к упражнениям без объявления начала. Наставник внезапно бросает ученику мяч или уступает место на помосте: здесь ценят верное действие в нужный миг больше, чем заранее подготовленную речь. — Совершенный орден. Тренируют тело и разум, чтобы действовать без промедления в согласии с мультивселенной.",
      "month": 6,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-hand",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 7
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival13000000": {
      "name": "Ковка",
      "description": "В Великой литейной прекращают обычную работу и обсуждают, чего сумели достичь и чему научились. Око разума унаследовало обычай от Верящих в первоисточник. Мастера приносят две вещи: раннюю неудачную работу и ту, которую теперь умеют делать. Ученику предлагают повторить трудный приём при всех. Ценится перемена в самом создателе, даже если его изделие не предназначено для продажи. — Око разума. Через созидание и самосовершенствование стремятся обрести божественность.",
      "month": 7,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-hammer",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 8
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival14000000": {
      "name": "День фактола Атар",
      "description": "В Разрушенном храме Терренс собирает Атар для внутренних споров. Снаружи члены фракции раздают листовки и ведут открытые диспуты о природе богов. Пришедшим предлагают назвать поступок, доступный только божеству. Оппонент пытается объяснить его магией или силой смертного. Жрец с убедительным ответом легко соберёт вокруг себя толпу, даже если никого не переубедит. — Атар. Оспаривают притязания богов на поклонение: могущество ещё не доказывает божественность.",
      "month": 8,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-book-open",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 9
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival15000000": {
      "name": "Обычный день Мрачной клики",
      "description": "По календарю сегодня день фактола, но Мрачная клика отказывается его отмечать. Застава продолжает обычную работу. Вместо шествия у ворот Заставы стоит очередь за похлёбкой. Тому, кто пришёл поздравить Лара, скорее вручат половник или попросят найти ночлег для незнакомца. Помочь можно и без веры в великий замысел. — Мрачная клика. Не находят в мироздании высшего смысла, но кормят голодных и заботятся о тех, кому больше некуда идти.",
      "month": 9,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-door-open",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 10
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival16000000": {
      "name": "День мнимых похорон",
      "description": "Вестники праха устраивают символические похороны Сигила. Утром идут поминальные речи в Морге, после кульминации — процессия с гробом. В гроб кладут символы исчезнувших лавок, разрушенных домов и забытых обычаев. Прохожие могут присоединиться и произнести надгробную речь о той части города, которой им особенно недостаёт. — Вестники праха. Считают нынешнее существование подобием смерти. Заботятся об умерших и стремятся избавиться от страстей.",
      "month": 10,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-skull",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 11
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    },
    "festival17000000": {
      "name": "Ритуал энтропии",
      "description": "Стражи судьбы устраивают публичную демонстрацию распада: от разборки здания до ускоренного выветривания статуи. Что именно выберут, зависит от организаторов. У Арсенала объявляют, что именно обречено на разрушение. Пока мастера готовят показ, хозяева соседних домов спасают ценности, а собравшиеся спорят, следует ли вмешаться, если распад перекинется за границы площадки. — Стражи судьбы. Видят в распаде естественный ход вещей. Спорят, следует ли ускорять разрушение или дать ему идти своим чередом.",
      "month": 11,
      "dayOfMonth": 0,
      "duration": 1,
      "countsForWeekday": true,
      "icon": "fa-hourglass-end",
      "color": "#8666ae",
      "conditionTree": {
        "type": "group",
        "mode": "and",
        "children": [
          {
            "type": "condition",
            "field": "month",
            "op": "==",
            "value": 12
          },
          {
            "type": "condition",
            "field": "day",
            "op": "==",
            "value": 1
          }
        ]
      }
    }
  },
  "seasons": {
    "type": "dated",
    "values": {
      "season0100000000": {
        "name": "Философская весна",
        "abbreviation": "Вес",
        "dayStart": 0,
        "dayEnd": 27,
        "monthStart": 0,
        "monthEnd": 2,
        "duration": 84,
        "color": "#77905f",
        "icon": "fa-seedling",
        "seasonalType": "spring"
      },
      "season0200000000": {
        "name": "Философское лето",
        "abbreviation": "Лет",
        "dayStart": 0,
        "dayEnd": 27,
        "monthStart": 3,
        "monthEnd": 5,
        "duration": 84,
        "color": "#c79854",
        "icon": "fa-sun",
        "seasonalType": "summer"
      },
      "season0300000000": {
        "name": "Месяц Поворота",
        "abbreviation": "Пов",
        "dayStart": 0,
        "dayEnd": 27,
        "monthStart": 6,
        "monthEnd": 6,
        "duration": 28,
        "color": "#a396b4",
        "icon": "fa-compass"
      },
      "season0400000000": {
        "name": "Философская осень",
        "abbreviation": "Осе",
        "dayStart": 0,
        "dayEnd": 27,
        "monthStart": 7,
        "monthEnd": 9,
        "duration": 84,
        "color": "#a26e57",
        "icon": "fa-leaf",
        "seasonalType": "autumn"
      },
      "season0500000000": {
        "name": "Философская зима",
        "abbreviation": "Зим",
        "dayStart": 0,
        "dayEnd": 27,
        "monthStart": 10,
        "monthEnd": 12,
        "duration": 84,
        "color": "#637aa1",
        "icon": "fa-snowflake",
        "seasonalType": "winter"
      }
    }
  },
  "moons": {},
  "daylight": {
    "enabled": false
  },
  "eras": {
    "hashkar000000000": {
      "name": "год правления фактола Хашкара",
      "abbreviation": "г. Х.",
      "startYear": 1,
      "endYear": null
    }
  },
  "cycles": {},
  "weeks": {
    "enabled": false,
    "type": "year-based",
    "names": {},
    "cycle": {}
  },
  "canonicalHours": {
    "clock01000000000": {
      "name": "Антикульминация",
      "abbreviation": "Анти",
      "startHour": 0,
      "endHour": 1
    },
    "clock02000000000": {
      "name": "Первый свет",
      "abbreviation": "Свет",
      "startHour": 6,
      "endHour": 7
    },
    "clock03000000000": {
      "name": "Кульминация",
      "abbreviation": "Кульм",
      "startHour": 12,
      "endHour": 13
    },
    "clock04000000000": {
      "name": "Сумерки",
      "abbreviation": "Сум",
      "startHour": 18,
      "endHour": 19
    }
  },
  "dateFormats": {
    "short": "D MMM",
    "long": "D MMMM, YYYY GGGG",
    "full": "dddd, D MMMM, YYYY GGGG",
    "time": "HH:mm"
  },
  "metadata": {
    "description": "Торговый календарь Сигила: 13 месяцев по 28 дней. Основа — Кен Липка; термины — русская версия троекнижия 2023 года."
  },
  "notes": [
    {
      "id": "tax",
      "name": "День Стяжателей",
      "content": "<p><strong>Сигил · 11-е и 25-е каждого месяца.</strong> Обречённые обходят город и взимают сборы. Это второй и четвёртый Административный день месяца. Срок и размер конкретного долга могут отличаться.</p><p>Сборщики сверяют имена и адреса с выписками Зала записей. Держите наготове квитанции: если за помещение уже заплатил прежний владелец, проще показать его расписку, чем искать чиновника после обхода.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 0,
          "minute": 0
        },
        "allDay": true,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "or",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": "==",
              "value": 11
            },
            {
              "type": "condition",
              "field": "day",
              "op": "==",
              "value": 25
            }
          ]
        },
        "categories": [],
        "color": "#8666ae",
        "icon": "fas fa-coins",
        "visibility": "visible",
        "displayStyle": "icon",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "heart",
      "name": "Сигил · Храм Пламени сердца",
      "content": "<p><strong>Сигил · Ежедневно, 06:00.</strong> Храм, который называют Солнцем Сигила, загорается с первым светом. Час — ориентир по сигильским часам.</p><p>Лучи сходятся в витражах, а золотые рёбра крыши вспыхивают, словно языки огня. Здесь чтят богов огня, правды и света. Сияние служит утренним сигналом для всего Храмового района, даже когда улицы затянуты дымом.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 6,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "and",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": ">=",
              "value": 1
            }
          ]
        },
        "categories": [],
        "color": "#38797d",
        "icon": "fas fa-fire",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "casino",
      "name": "Сигил · Вечерняя сцена «Колеса Фортуны»",
      "content": "<p><strong>Сигил · Ежедневно, 19:00.</strong> На сцене казино дают вечерние представления. 19:00 — рабочий ориентир.</p><p>Пока публика поворачивается к сцене, опоздавшие занимают места у игровых столов. Завсегдатаи назначают встречи к первому номеру: аплодисменты заглушают разговор, но уединённого места в зале уже не найти.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 19,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "and",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": ">=",
              "value": 1
            }
          ]
        },
        "categories": [],
        "color": "#38797d",
        "icon": "fas fa-dice",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "syl",
      "name": "Сильвания · Новая тема фестиваля",
      "content": "<p><strong>Сильвания · Ежедневно; без обязательного часа.</strong> В Сильвании праздник не прекращается; каждый день у празднеств новая тема.</p><p>Вчера гости могли чествовать забытые имена, а сегодня — явиться в масках своих злейших врагов. Тему узнают по костюмам первой встречной процессии. Подхватив её игру, приезжие могут сразу влиться в толпу.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 0,
          "minute": 0
        },
        "allDay": true,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "and",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": ">=",
              "value": 1
            }
          ]
        },
        "categories": [],
        "color": "#38797d",
        "icon": "fas fa-music",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "ecstasy-am",
      "name": "Экстазия · Двор Призывающего Свет",
      "content": "<p><strong>Экстазия · Ежедневно на рассвете; ориентир 06:00.</strong> Рассвет открывает дневной двор Призывающего Свет. Местный рассвет имеет приоритет, если он расходится с текущими часами Сигила.</p><p>Правитель в маске золотого диска принимает просителей при свете дня. Ночной владыка к этому часу уже удалился. Желающим обратиться к обоим придётся дождаться смены двора.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 6,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "and",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": ">=",
              "value": 1
            }
          ]
        },
        "categories": [],
        "color": "#38797d",
        "icon": "fas fa-sun",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "ecstasy-pm",
      "name": "Экстазия · Двор Шепчущего в Ночи",
      "content": "<p><strong>Экстазия · Ежедневно на закате; ориентир 18:00.</strong> На закате заканчивается дневное правление, открывается ночной двор Шепчущего в Ночи. Местный закат имеет приоритет над сигильскими часами.</p><p>Владыка в зеркальном шлеме принимает тех, кто не спит, если городу не угрожает опасность. Перед рассветом он возвращается в башню. В сумерках между двумя правлениями ни один монарх не ведёт приём.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 18,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "and",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": ">=",
              "value": 1
            }
          ]
        },
        "categories": [],
        "color": "#38797d",
        "icon": "fas fa-moon",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "speakers",
      "name": "Сигил · Открытые дебаты в Зале ораторов",
      "content": "<p><strong>Сигил · 4-е и 18-е, 12:00.</strong> На публичных дебатах говорят члены Совета ораторов и их представители, зрители могут присутствовать. Для выступления обычных горожан подходит Трианиум. Числа и час — расписание кампании.</p><p>Перед заседанием ищут представителя, готового озвучить прошение. С галереи удобно следить, кто поддержит предложение и с кем стоит переговорить после прений. Публичное обсуждение ещё не означает принятия решения.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 12,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "or",
          "children": [
            {
              "type": "condition",
              "field": "day",
              "op": "==",
              "value": 4
            },
            {
              "type": "condition",
              "field": "day",
              "op": "==",
              "value": 18
            }
          ]
        },
        "categories": [],
        "color": "#bc6d47",
        "icon": "fas fa-comments",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    },
    {
      "id": "confess",
      "name": "Стойкость · Исповеди в Павильоне чистоты",
      "content": "<p><strong>Стойкость · Рыночный, Административный и Нижний; 12:00.</strong> Несколько раз в неделю жители признаются в проступках публично. Книга не называет дни. Три отметки в неделю и час — расписание кампании.</p><p>При исповеди вина стекает с человека тёмной тенью и исчезает в решётках сцены. Среди зрителей сидит хотя бы один член Безупречной семёрки. Наказание определяет толпа: от выговора до изгнания или хуже.</p>",
      "system": {
        "startDate": {
          "year": 1,
          "month": 0,
          "dayOfMonth": 0,
          "hour": 12,
          "minute": 0
        },
        "allDay": false,
        "repeat": "never",
        "conditionTree": {
          "type": "group",
          "mode": "or",
          "children": [
            {
              "type": "condition",
              "field": "weekday",
              "op": "==",
              "value": 2
            },
            {
              "type": "condition",
              "field": "weekday",
              "op": "==",
              "value": 4
            },
            {
              "type": "condition",
              "field": "weekday",
              "op": "==",
              "value": 6
            }
          ]
        },
        "categories": [],
        "color": "#bc6d47",
        "icon": "fas fa-comment",
        "visibility": "visible",
        "displayStyle": "pip",
        "reminderType": "none",
        "silent": true
      }
    }
  ]
};
