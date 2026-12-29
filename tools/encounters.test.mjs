import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {calculate, encounterData, proficiency, ratingName, ratings, worldEdition, xpFor} from "../scripts/encounters/rules.js";
import {Roster} from "../scripts/encounters/roster.js";
import {ratedName, scaledCopy, suggestion} from "../scripts/encounters/scaling.js";

const party = [{count: 4, level: 5}];
const enemy = (xp, count = 1, minor = false) => ({xp, count, minor});

test("2024 uses inclusive upper budgets with no monster multiplier, even for mixed levels", () => {
    const calc = total => calculate("2024", party, [enemy(total / 4, 4)]);
    assert.equal(calc(2000).difficulty, "low");
    assert.equal(calc(3000).difficulty, "moderate");
    assert.equal(calc(4400).difficulty, "high");
    assert.equal(calc(4401).difficulty, "over");
    assert.equal(calc(4600).margin, -200);
    const mixed = calculate("2024", [...party, {level: 20, count: 1}], [enemy(100, 75)]);
    assert.deepEqual(mixed.tiers.map(t => t.xp), [8400, 16200, 26400]);
    assert.equal(mixed.factor, 1);
    assert.equal(mixed.perHero, 1500);
});

test("2024 meter fills successive budget bands and caps overflow without hiding the excess", () => {
    const encounter = xp => calculate("2024", [{level: 3, count: 4}], [enemy(xp)]);
    const fills = xp => encounter(xp).tiers.map(tier => tier.fill);
    assert.deepEqual(fills(300), [50, 0, 0]);
    assert.deepEqual(fills(600), [100, 0, 0]);
    assert.deepEqual(fills(750), [100, 50, 0]);
    assert.deepEqual(fills(900), [100, 100, 0]);
    assert.deepEqual(fills(1250), [100, 100, 50]);
    assert.deepEqual(fills(1850), [100, 100, 100]);
    assert.equal(encounter(1850).difficulty, "over");
    assert.equal(encounter(1850).margin, -250);
    assert.deepEqual(calculate("2024", [], [enemy(700)]).tiers.map(t => t.fill), [0, 0, 0]);
    assert.deepEqual(calculate("2014", party, []).tiers.map(t => t.fill), [0, 0, 0, 0]);
});

test("2014 meter uses adjusted XP and highlights the last reached threshold", () => {
    const result = calculate("2014", party, [enemy(500, 2)]);
    assert.equal(result.adjusted, 1500);
    assert.equal(result.difficulty, "easy");
    assert.deepEqual(result.tiers.map(t => t.fill), [100, 50, 0, 0]);
    assert.deepEqual(result.tiers.map(t => t.active), [true, false, false, false]);
    const deadly = calculate("2014", party, [enemy(4400)]);
    assert.deepEqual(deadly.tiers.map(t => t.fill), [100, 100, 100, 100]);
});

test("the guide groups heroes of the same level and its columns add up to the displayed budgets", () => {
    const heroes = [{level: 6, count: 1}, {level: 2, count: 2}, {level: 6, count: 3}];
    for (const edition of ["2014", "2024"]) {
        const {tiers, breakdown} = calculate(edition, heroes, []);
        assert.deepEqual(breakdown.map(row => [row.level, row.count]), [[2, 2], [6, 4]]);
        for (const [i, tier] of tiers.entries()) {
            assert.equal(tier.xp, breakdown.reduce((sum, row) => sum + row.contributions[i], 0));
        }
    }
});

test("2014 compares lower thresholds to adjusted XP and awards raw XP", () => {
    const calc = total => calculate("2014", party, [enemy(total)]);
    assert.equal(calc(999).difficulty, "trivial");
    assert.equal(calc(1000).difficulty, "easy");
    assert.equal(calc(2000).difficulty, "medium");
    assert.equal(calc(3000).difficulty, "hard");
    assert.equal(calc(4400).difficulty, "deadly");
    const small = calculate("2014", party, [enemy(700, 2), enemy(50, 5, true)]);
    assert.equal(small.factor, 1.5);
    assert.equal(small.total, 1650);
    assert.equal(small.adjusted, 2475);
    assert.equal(small.perHero, 412);
    assert.equal(small.difficulty, "medium");
    assert.equal(small.monsters, 7);
    assert.equal(small.counted, 2);
});

test("2014 adjusts each monster-count band for parties below three and above five", () => {
    const factors = count => [1,2,3,6,7,10,11,14,15,20].map(n =>
        calculate("2014", [{level: 1, count}], [enemy(10, n)]).factor);
    assert.deepEqual(factors(2), [1.5,2,2.5,2.5,3,3,4,4,5,5]);
    assert.deepEqual(factors(3), [1,1.5,2,2,2.5,2.5,3,3,4,4]);
    assert.deepEqual(factors(5), factors(3));
    assert.deepEqual(factors(6), [0.5,1,1.5,1.5,2,2,2.5,2.5,3,3]);
});

test("calculator rejects invalid levels and counts and waits for both sides", () => {
    assert.equal(calculate("2014", party, []).difficulty, "incomplete");
    assert.equal(calculate("2024", [], [enemy(0)]).difficulty, "incomplete");
    assert.throws(() => calculate("2024", [{level: 21, count: 1}], []));
    assert.throws(() => calculate("2014", party, [enemy(10, -1)]));
    assert.throws(() => encounterData("ambush", []));
    assert.throws(() => encounterData("ambush", [{actor: {type: "character"}, count: 1}]));
});

function npc(uuid = "Actor.orc", cr = 4) {
    const source = {
        _id: "orc", name: "Orc", type: "npc", folder: "abc", ownership: {default: 3},
        system: {
            details: {cr}, attributes: {hp: {value: 2, max: 80, formula: "9d10 + 31", temp: 4}, ac: {value: 14, override: null}},
            abilities: {con: {mod: 3}, str: {mod: 4}}
        },
        prototypeToken: {actorLink: true, name: "Orc", texture: {src: "orc.webp"}},
        items: [
            {_id: "sword", name: "Sword", type: "weapon", system: {
                damage: {base: {number: 2, denomination: 6, bonus: ""}},
                activities: {a: {type: "attack", attack: {flat: true, bonus: "6", ability: "str"}}}
            }},
            {_id: "p", name: "Poison", type: "feat", system: {activities: {
                p: {type: "save", save: {dc: {calculation: "", formula: "14"}}, damage: {parts: [
                    {number: 1, denomination: 8, bonus: "@abilities.str.mod"},
                    {custom: {enabled: true, formula: "2d8+2"}},
                    {number: 2, denomination: 4, types: ["healing"]},
                    {custom: {enabled: true, formula: "2d6 + @prof"}}
                ]}},
                q: {type: "attack", attack: {flat: false, bonus: "1"}},
                r: {type: "save", save: {dc: {calculation: "str", formula: "12"}}}
            }}},
            {name: "Spell", type: "spell", system: {activities: {a: {damage: {parts: [{number: 1, denomination: 4}]}}}}}
        ]
    };
    return {...source, uuid, toObject: () => structuredClone(source)};
}

test("auto reads the world rules while the manual override stays local", () => {
    const roster = new Roster();
    let version = "legacy";
    globalThis.game = {settings: {get: (id, key) => {
        assert.equal(id, "dnd5e");
        assert.equal(key, "rulesVersion");
        return version;
    }}};
    assert.equal(worldEdition(), "2014");
    assert.equal(roster.result().legacy, true);
    version = "modern";
    assert.equal(roster.result().legacy, false);
    roster.edition = "2014";
    assert.equal(roster.result().legacy, true);
});

test("creation keeps quantities and UUIDs in a single native encounter, never adding heroes", async () => {
    const roster = new Roster();
    const hero = {type: "character", uuid: "Actor.hero", system: {details: {level: 5}}};
    const orc = npc(), wolf = npc("Compendium.dnd5e.actors24.Actor.wolf", 1/4);
    for (const actor of [hero, hero, orc, wolf, wolf]) assert.ok(roster.add(actor));
    assert.equal(roster.party.length, 1);
    assert.equal(roster.enemies.length, 2);
    assert.equal(roster.enemies[1].xp, 50);
    roster.name = "  Wolves  ";
    globalThis.game = {user: {isGM: true}, system: {id: "dnd5e"}};
    globalThis.foundry = {utils: {fromUuid: async uuid => [orc, wolf].find(a => a.uuid === uuid)}};
    globalThis.CONFIG = {Actor: {documentClass: {canUserCreate: () => true, create: data => data}}};
    assert.deepEqual(await roster.create(), {name: "Wolves", type: "encounter", system: {members: [
        {uuid: orc.uuid, quantity: {value: 1}}, {uuid: wolf.uuid, quantity: {value: 2}}
    ]}});
    wolf.system.details.cr = 5;
    assert.equal(await roster.create(), null);
    game.user.isGM = false;
    await assert.rejects(roster.create());
});

test("Monster Up supports every CR including zero, fractions and 30, with rising and falling stats", () => {
    assert.deepEqual(ratings.slice(0, 5).map(ratingName), ["0", "1/8", "1/4", "1/2", "1"]);
    assert.deepEqual(ratings.slice(0, 5).map(xpFor), [10, 25, 50, 100, 200]);
    assert.equal(xpFor(30), 155000);
    assert.equal(proficiency(0), 2);
    assert.equal(proficiency(30), 9);
    const actor = npc();
    for (const target of ratings.filter(cr => cr !== 4)) {
        const draft = suggestion(actor, target);
        const {data} = scaledCopy(actor, {...draft, name: "Copy"});
        assert.equal(data.system.details.cr, target);
        assert.equal(draft.hp > 80, target > 4);
        assert.equal(draft.damage > 100, target > 4);
        assert.ok(draft.hp >= 1);
    }
    assert.throws(() => suggestion(actor, 31));
    assert.throws(() => scaledCopy(actor, {...suggestion(actor, 3), name: "test", hp: 0}));
});

test("Monster Up makes an independent copy and adjusts simple damage, attack and save formulas once", () => {
    const actor = npc(), before = actor.toObject();
    const {data, review} = scaledCopy(actor, {name: " Boss ", hp: 99, ac: 17, damage: 200, target: 5});
    assert.deepEqual(actor.toObject(), before);
    assert.equal(data._id, undefined);
    assert.equal(data.ownership, undefined);
    assert.equal(data.name, "Boss");
    assert.equal(data.prototypeToken.name, before.prototypeToken.name);
    assert.equal(data.prototypeToken.actorLink, false);
    assert.equal(data.system.attributes.ac.override, 17);
    assert.equal(data.system.attributes.hp.value, 99);
    assert.equal(data.system.attributes.hp.max, 99);
    assert.equal(data.system.attributes.hp.temp, 0);
    assert.equal(data.items[0]._id, "sword");
    assert.equal(data.items[0].system.activities.a.attack.bonus, "7");
    assert.equal(data.items[0].system.damage.base.number, 5);
    const {p, q, r} = data.items[1].system.activities;
    assert.equal(p.save.dc.formula, "15");
    assert.equal(q.attack.bonus, "1");
    assert.equal(r.save.dc.formula, "12");
    assert.match(p.damage.parts[0].bonus, /^@abilities.str.mod/);
    assert.equal(p.damage.parts[1].custom.formula, "4d8 + 4");
    assert.deepEqual(p.damage.parts.slice(2), before.items[1].system.activities.p.damage.parts.slice(2));
    assert.deepEqual(data.items[2], before.items[2]);
    assert.deepEqual(review, ["Poison", "Spell"]);
});

test("Monster Up replaces trailing rating tags without losing non-rating qualifiers or custom token names", () => {
    assert.equal(ratedName("Огр (ПО 4)", 5, "ПО"), "Огр (ПО 5)");
    assert.equal(ratedName("Огр (вождь) (ПО 4) (CR 5)", 0.5, "ПО"), "Огр (вождь) (ПО 1/2)");
    assert.equal(ratedName("Orc (по 1/4) ", 0, "CR"), "Orc (CR 0)");
    assert.equal(ratedName("Orc (CR 0.5)", 1/8, "CR"), "Orc (CR 1/8)");
    assert.equal(ratedName("Тень (вариант 4)", 4, "ПО"), "Тень (вариант 4) (ПО 4)");
    const actor = npc();
    actor.name = "Огр (ПО 4)";
    actor.prototypeToken.name = "Страж ворот";
    const multiattack = {name: "Мультиатака", type: "feat", system: {
        identifier: "multiattack", description: {value: "Огр совершает две атаки."},
        activities: {a: {type: "utility"}}
    }};
    actor.items.push(multiattack);
    const {data} = scaledCopy(actor, {...suggestion(actor, 5), name: ratedName(actor.name, 5, "ПО")});
    assert.equal(data.name, "Огр (ПО 5)");
    assert.equal(data.prototypeToken.name, "Страж ворот");
    assert.deepEqual(data.items.at(-1), multiattack);
    assert.equal(actor.name, "Огр (ПО 4)");
    actor.isToken = true;
    actor.token = {name: "Часовой"};
    assert.equal(scaledCopy(actor, {...suggestion(actor, 3), name: "Огр (ПО 3)"}).data.prototypeToken.name, "Часовой");
    actor.isToken = false;
    delete actor.token;
    actor.prototypeToken.name = "";
    assert.equal(scaledCopy(actor, {...suggestion(actor, 3), name: "Огр (ПО 3)"}).data.prototypeToken.name, "Огр");
});

test("Monster Up handles older AC fields and compendium imports without changing the source", () => {
    const actor = npc();
    actor.pack = "test.monsters";
    delete actor.system.attributes.ac.override;
    globalThis.game = {actors: {fromCompendium: doc => doc.toObject()}};
    const {data} = scaledCopy(actor, {name: "Weak", hp: 30, ac: 12, damage: 50, target: 1/2});
    assert.equal(data.folder, undefined);
    assert.equal(data.system.attributes.ac.flat, 12);
    assert.equal(data.system.attributes.ac.calc, "flat");
    assert.equal(data.system.details.cr, 1/2);
    assert.equal(actor.system.details.cr, 4);
});

test("both encounter tools have the same EN/RU keys and translated template labels", () => {
    const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
    const [ru, en] = ["ru", "en"].map(lang => JSON.parse(read("language/" + lang + ".json"))["master-module"].encounters);
    assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort());
    for (const [, key] of read("templates/encounter-tool.hbs").matchAll(/master-module\.encounters\.(\w+)/g)) {
        assert.ok(ru[key] && en[key], key);
    }
});

test("the two GM tools respect the world system and independent Module Selector switches", async () => {
    const setup = [], controls = [], menus = [];
    globalThis.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
    globalThis.Hooks = {
        once(key, fn) { if (key === "setup") setup.push(fn); },
        on(key, fn) { if (key === "getSceneControlButtons") controls.push(fn); }
    };
    const components = {monsterUp: false};
    globalThis.game = {
        user: {isGM: false}, system: {id: "other"},
        settings: {
            get: () => components,
            registerMenu(_id, name, menu) { assert.ok(menu.restricted); menus.push(name); }
        }
    };
    await import("../scripts/encounters/app.js");
    setup.forEach(fn => fn());
    assert.deepEqual(menus, []);
    game.system.id = "dnd5e";
    setup.forEach(fn => fn());
    assert.deepEqual(menus, ["masterCalculator"]);
    components.monsterUp = true;
    components.masterCalculator = false;
    setup.forEach(fn => fn());
    assert.deepEqual(menus, ["masterCalculator", "monsterUp"]);
    const tokens = {tools: {}};
    controls.forEach(fn => fn({tokens}));
    assert.deepEqual(tokens.tools, {});
    game.user.isGM = true;
    controls.forEach(fn => fn({tokens}));
    assert.deepEqual(Object.keys(tokens.tools), ["masterCalculator", "monsterUp"]);
});

test("Calculator reads native encounters without importing NPCs and treats group NPCs as allies", async () => {
    const {rosterEntries} = await import("../scripts/encounters/roster.js");
    const hero = {type: "character", uuid: "Actor.h", system: {details: {level: 4}}};
    const ally = npc("Actor.ally");
    const wolf = npc("Compendium.demo.bestiary.Actor.wolf", 1/4);
    const group = {type: "group", system: {members: [{actor: hero}, {actor: ally}]}};
    const members = [
        {uuid: wolf.uuid, quantity: {value: 3, formula: "4d4"}},
        {uuid: wolf.uuid, quantity: {value: null, formula: "1d4"}},
        {uuid: ally.uuid, quantity: {value: 0}},
        {uuid: hero.uuid, quantity: {value: 1}},
        {uuid: "Actor.deleted", quantity: {value: 2}}
    ];
    const snapshot = structuredClone(members);
    const encounter = {type: "encounter", system: {members, getMembers: async () => [hero, wolf, ally].map(actor => ({uuid: actor.uuid, actor}))}};
    const rolls = [];
    globalThis.foundry = {dice: {Roll: class {
        constructor(formula) { rolls.push(formula); }
        async evaluate() { return {total: 2}; }
    }}};
    const {entries, skipped} = await rosterEntries([group, encounter]);
    assert.deepEqual(rolls, ["1d4"]);
    assert.equal(skipped, 2);
    assert.deepEqual(members, snapshot);
    const roster = new Roster();
    for (const {actor, count} of entries) roster.add(actor, count);
    assert.deepEqual(roster.party.map(row => row.actor), [hero]);
    assert.deepEqual(encounterData("Night", roster.enemies).system.members, [{uuid: wolf.uuid, quantity: {value: 5}}]);
    roster.add(ally);
    assert.equal(roster.enemies.length, 2);
    roster.add(wolf, 999);
    roster.add(wolf);
    assert.equal(roster.enemies[0].count, 999);
    assert.throws(() => encounterData("Night", [{actor: wolf, count: 1000}]));
    encounter.system.getMembers = async () => { throw Error("unavailable pack"); };
    foundry.utils = {fromUuid: async uuid => uuid === wolf.uuid ? wolf : undefined};
    assert.equal((await rosterEntries([encounter])).entries.length, 2);
});

test("Monster Up keeps the minimum HP positive and the rounded-down mean at the requested HP", () => {
    const actor = npc();
    const draft = {...suggestion(actor, 3), name: "Copy"};
    for (const die of [4, 6, 8, 10, 12, 20]) {
        actor.system.attributes.hp.formula = "3d" + die;
        for (const con of [-4, 0, 3]) {
            actor.system.abilities.con.mod = con;
            for (const hp of [1, 2, 3, 5, 6, 10, 13, 23, 80, 999]) {
                const {formula} = scaledCopy(actor, {...draft, hp}).data.system.attributes.hp;
                const match = formula.replaceAll(" ", "").match(/^(\d+)d(\d+)([+-]\d+)?$/);
                if (!match) { assert.equal(Number(formula), hp); continue; }
                const dice = Number(match[1]), bonus = Number(match[3] ?? 0);
                assert.ok(dice + bonus >= 1);
                assert.equal(Math.floor(dice * (die + 1) / 2 + bonus), hp);
            }
        }
    }
});

test("Monster Up uses lair XP and supports its own signed @mod offsets on the next copy", async () => {
    const {monsterXP} = await import("../scripts/encounters/rules.js");
    const actor = npc("Actor.5", 5);
    actor.system.resources = {lair: {value: true, inside: true}};
    assert.deepEqual([monsterXP(actor), monsterXP(actor, 6)], [2300, 2900]);
    actor.system.abilities.str.mod = 3;
    actor.items = actor.items.slice(0, 1);
    const part = actor.items[0].system.damage.base;
    Object.assign(part, {number: 1, denomination: 8, bonus: "@mod"});
    const draft = {...suggestion(actor, 6), name: "Copy", damage: 200};
    const first = scaledCopy({...actor, toObject: () => structuredClone({...actor, toObject: null})}, draft);
    assert.equal(first.data.items[0].system.damage.base.bonus, "@mod - 1");
    const next = scaledCopy({...first.data, toObject: () => structuredClone(first.data)}, {...draft, target: 7, damage: 150});
    assert.deepEqual(next.review, []);
    assert.equal(next.changes.find(row => row.kind === "damage").before, "3d8 + @mod - 1");
});

test("Calculator retains unlinked variants, materializing only approved token copies", async () => {
    const {rosterEntries} = await import("../scripts/encounters/roster.js");
    const base = {id:"a", uuid:"Actor.a", type:"npc", name:"Troll", system:{details:{cr:1,xp:{value:200}}}};
    const elite = {...base, uuid:"Scene.s.Token.t.Actor.a", isToken:true, token:{name:"Elite"},
        system:{details:{cr:5,xp:{value:1800}}},toObject(){return {name:this.name,system:this.system,type:this.type};}};
    const documents = new Map([base,elite].map(a=>[a.uuid,a]));
    globalThis.game = {actors:new Map([[base.id,base]]), user:{isGM:true},system:{id:"dnd5e"}};
    globalThis.foundry = {utils:{fromUuid:id=>documents.get(id)}};
    const writes = [];
    globalThis.CONFIG = {Actor:{documentClass:{canUserCreate:()=>true,create:data=>{
        writes.push(data);
        return {...data,uuid:"Actor.copy"};
    }}}};
    const roster = new Roster();
    roster.edition="2024";
    roster.name="Test";
    for (const row of (await rosterEntries([base,elite])).entries) roster.add(row.actor);
    assert.equal(roster.enemies.length,2);
    assert.equal(roster.result().total,2000);
    assert.equal(await roster.create(),null);
    assert.equal(writes.length,0);
    const result = await roster.create({copyTokens:true});
    assert.equal(writes[0].name,"Elite");
    assert.equal(writes[0].system.details.cr,5);
    assert.deepEqual(result.system.members.map(m=>m.uuid),["Actor.a","Actor.copy"]);
    assert.equal(writes.length,2);
});
