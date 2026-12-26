import test from "node:test";
import assert from "node:assert/strict";

test("both pickers show world and indexed compendium CR, preserving zero and fractions", async () => {
    const setup = [], menus = {};
    globalThis.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
    globalThis.Hooks = {once(key, fn) { if (key === "setup") setup.push(fn); }, on() {}};
    const actor = (name, type, cr) => ({name, type, uuid: "Actor." + name, system: {details: {cr}}});
    const pack = {
        visible: true, documentName: "Actor", collection: "test.npcs", title: "Test pack",
        async getIndex({fields}) {
            if (!fields.includes("system.details.cr")) return [];
            return [{...actor("Wolf", "npc", 1/4), _id: "wolf"}];
        }
    };
    globalThis.game = {
        settings: {get: () => ({}), registerMenu(_id, key, data) { menus[key] = data.type; }},
        user: {isGM: true}, system: {id: "dnd5e"},
        actors: [actor("Wisp", "npc", 0), actor("Witch", "npc", 5), actor("Will", "character", 2),
            actor("Warriors", "group"), actor("Water", "npc", null)],
        packs: [pack], i18n: {lang: "ru", localize: key => key.endsWith(".cr") ? "ПО" : key}
    };
    await import("../scripts/encounters/app.js");
    setup.forEach(fn => fn());
    const results = {
        ownerDocument: {createElement: tag => ({
            tag, dataset: {}, children: [], append(node) { this.children.push(node); }
        })},
        append(child) { this.rows.push(child); },
        replaceChildren() { this.rows = []; }
    };
    for (const key of ["masterCalculator", "monsterUp"]) {
        const app = new menus[key]();
        await app.search("W", results);
        const row = name => results.rows.find(button => button.children[0].textContent.startsWith(name + " · "));
        assert.equal(row("Wisp").children[1].textContent, "ПО 0");
        assert.equal(row("Witch").children[1].textContent, "ПО 5");
        assert.equal(row("Wolf").children[1].textContent, "ПО 1/4");
        assert.equal(row("Wolf").dataset.uuid, "Compendium.test.npcs.Actor.wolf");
        assert.equal(row("Water").children.length, 1);
        for (const hero of ["Will", "Warriors"]) {
            if (key === "masterCalculator") assert.equal(row(hero).children.length, 1);
            else assert.equal(row(hero), undefined);
        }
    }
});
