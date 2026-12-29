import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";

test("Outlands Roulette preserves the original map, glyphs and odds before the new dialog controls", async () => {
    const file = await readFile(new URL("../scripts/master-macros/outlands-roulette.js", import.meta.url));
    const start = Buffer.from("// BEGIN Outlands-Roulette-v2.txt\n");
    const source = file.subarray(file.indexOf(start) + start.length, file.indexOf("  const content=document.createElement"));
    assert.equal(createHash("sha256").update(source).digest("hex"),
        "b3e844de0c86b762f775cc080f403c0a0c32a18cc6c822ae3cdb6f57e9474269");
});

test("Master Macros gates the roulette separately from scene imports and external packs", async () => {
    let Menu, controls, raised = 0;
    const setup = [];
    globalThis.Hooks = {
        once(hook, fn) { if (hook === "setup") setup.push(fn); },
        on(hook, fn) { if (hook === "getSceneControlButtons") controls = fn; }
    };
    class ApplicationV2 {
        tabGroups = {};
        _prepareTabs() { return {}; }
    }
    globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}};
    globalThis.CONFIG = {Scene: {documentClass: {canUserCreate: user => user.createScenes}}};
    globalThis.game = {
        modules: new Map(), user: {isGM: true, createScenes: false}, i18n: {localize: key => key},
        settings: {get: () => ({}), registerMenu(_, name, menu) { if (name === "masterMacros") Menu = menu.type; }}
    };
    await import("../scripts/master-macros/app.js");
    for (const init of setup) init();
    const tools = () => {
        const buttons = {tokens: {tools: {}}};
        controls(buttons);
        return buttons.tokens.tools["master-macros"];
    };
    const app = new Menu();
    const cards = async () => (await app._prepareContext({isFirstRender: true})).ownMacros.map(card => card.action);
    assert.ok(tools());
    assert.deepEqual(await cards(), ["outlandsRoulette", "exportPlayerCharacters", "captureTile"]);
    assert.equal(app.tabGroups.macros, "own");
    game.user.createScenes = true;
    assert.deepEqual(await cards(), ["importScene", "importScenes", "outlandsRoulette", "exportPlayerCharacters", "captureTile"]);

    // The script brings a previously opened dialog forward, including on a second launch.
    globalThis.__outlandsRoulette = {rendered: true, bringToFront() { raised++; }};
    const launch = () => Menu.DEFAULT_OPTIONS.actions.outlandsRoulette.call(app);
    await launch();
    await launch();
    assert.equal(raised, 2);

    game.user.isGM = false;
    assert.deepEqual(await cards(), ["importScene", "importScenes"]);
    await launch();
    Menu.DEFAULT_OPTIONS.actions.exportPlayerCharacters.call(app);
    await Menu.DEFAULT_OPTIONS.actions.captureTile.call(app);
    assert.equal(raised, 2, "a stale GM card must not launch the roulette as a player");
    game.user.createScenes = false;
    assert.deepEqual(await cards(), []);
    assert.equal(tools(), undefined);
});

test("player characters include offline assignments and group shared actors, regardless of ownership", async () => {
    const {playerCharacters} = await import("../scripts/master-macros/player-characters.js");
    const shared = {id: "a"}, offline = {id: "b"}, unassigned = {id: "c", hasPlayerOwner: true};
    globalThis.game = {
        actors: new Map([shared, offline, unassigned].map(actor => [actor.id, actor])),
        users: [
            {name: "Sam", character: shared, active: true},
            {name: "Ari", character: shared, active: false},
            {name: "Lee", character: offline, active: false},
            {name: "GM", character: unassigned, isGM: true},
            {name: "Guest", character: null},
            {name: "Old", character: {id: "deleted"}}
        ]
    };
    assert.deepEqual([...playerCharacters().values()], [shared, offline]);
});

test("character exports retain actor data and distinguish equal names, with local date, world and optional party", async () => {
    const {characterExport} = await import("../scripts/master-macros/player-characters.js");
    const make = id => ({
        id, name: "Лис/Следопыт", type: "character",
        toCompendium(pack, options) {
            assert.equal(options.clearOwnership, true);
            assert.equal(options.clearState, false);
            return {name: this.name, type: this.type, items: [{name: id}], flags: {example: true}};
        }
    });
    const first = make("one"), second = make("two");
    const actors = new Map([[first.id, first], [second.id, second]]);
    globalThis.game = {
        actors: new Map(actors), world: {title: "Мир: Тест", id: "world"},
        version: "14", system: {id: "dnd5e", version: "test"}
    };
    const build = () => characterExport(actors, new Date(2026, 0, 3, 0, 1));
    assert.equal(build().name, "2026-01-03 - Мир- Тест.zip");
    game.actors.set("party", {type: "group", name: "Волки", system: {members: [{actor: first}]}});
    assert.equal(build().name, "2026-01-03 - Мир- Тест.zip");
    game.actors.get("party").system.members.push({actor:second});
    assert.equal(build().name, "2026-01-03 - Мир- Тест - Волки.zip");
    game.actors.get("party").system.members.pop();
    game.actors.set("other", {type: "group", name: "Совы", system: {members: [{actor: second}]}});
    assert.equal(build().name, "2026-01-03 - Мир- Тест.zip");
    game.actors.party = game.actors.get("other");
    assert.equal(build().name, "2026-01-03 - Мир- Тест.zip");
    game.actors.party.system.members.push({actor:first});
    const {files, failed, name} = build();
    assert.equal(name, "2026-01-03 - Мир- Тест - Совы.zip");
    assert.equal(failed, 0);
    assert.deepEqual(files.map(f => f.name), ["01", "02"].map(n => n + " - Лис-Следопыт - 2026-01-03 - Мир- Тест - Совы.json"));
    const data = files.map(f => JSON.parse(f.json));
    assert.deepEqual(data.map(a => a.items[0].name), ["one", "two"]);
    assert.equal(data[0].flags.example, true);
    assert.equal(data[0]._stats.exportSource.systemId, "dnd5e");
    game.world.title = "🦊".repeat(200);
    game.actors.party.name = "Я".repeat(150);
    first.name = "Ф".repeat(150);
    assert.ok(Buffer.byteLength(build().files[0].name) <= 255);
    assert.ok(!build().files[0].name.includes("�"));
});

test("character ZIP directory points to intact UTF-8 JSON files with valid checksums", async () => {
    const {jsonArchive} = await import("../scripts/master-macros/json-archive.js");
    const {crc32} = await import("node:zlib");
    const files = ["Лис", "Гроза"].map(name => ({name: name + ".json", json: JSON.stringify({name})}));
    const bytes = Buffer.from(await jsonArchive(files).arrayBuffer());
    const end = bytes.length - 22;
    assert.equal(bytes.readUInt32LE(end), 0x06054b50);
    assert.equal(bytes.readUInt16LE(end + 10), files.length);
    let offset = bytes.readUInt32LE(end + 16);
    for (const file of files) {
        assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
        assert.equal(bytes.readUInt16LE(offset + 8), 0x800);
        const length = bytes.readUInt16LE(offset + 28);
        const local = bytes.readUInt32LE(offset + 42);
        assert.equal(bytes.readUInt32LE(local), 0x04034b50);
        assert.equal(bytes.toString("utf8", offset + 46, offset + 46 + length), file.name);
        assert.equal(bytes.toString("utf8", local + 30, local + 30 + length), file.name);
        const start = local + 30 + length;
        const data = bytes.subarray(start, start + bytes.readUInt32LE(offset + 24));
        assert.equal(data.toString(), file.json);
        assert.equal(bytes.readUInt32LE(offset + 16), crc32(data));
        offset += 46 + length;
    }
    assert.equal(offset, end);
});

test("Foundry v14 read-only flags.exportSource does not block a four-character archive", async () => {
    const {characterExport} = await import("../scripts/master-macros/player-characters.js");
    const {jsonArchive} = await import("../scripts/master-macros/json-archive.js");
    const flags = Object.defineProperty({example: true}, "exportSource", {
        get() { throw new Error("Legacy getter should not be read"); }
    });
    const actors = new Map(Array.from({length: 4}, (_, i) => [i, {
        name: "Hero " + i,
        toCompendium() { return {name: this.name, flags, _stats: {systemId: "dnd5e"}}; }
    }]));
    globalThis.game = {actors, world: {title: "Test"}, system: {id: "dnd5e"}};
    const {files, failed} = characterExport(actors);
    assert.equal(failed, 0);
    assert.equal(files.length, 4);
    for (const file of files) {
        const data = JSON.parse(file.json);
        assert.equal(data.flags.example, true);
        assert.equal(data._stats.systemId, "dnd5e");
    }
    const zip = Buffer.from(await jsonArchive(files).arrayBuffer());
    assert.equal(zip.readUInt16LE(zip.length - 12), 4);
});
