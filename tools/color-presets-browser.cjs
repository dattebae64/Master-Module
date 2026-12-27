// Optional Chromium regression check against the extracted Dice So Nice 7 module.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Handlebars = require("handlebars");
const {chromium} = require("playwright");

const dsn = process.env.DSN_PATH;
const read = file => fs.readFileSync(path.join(dsn, file), "utf8");
const lang = JSON.parse(read("lang/ru.json"));
Handlebars.registerHelper("localize", key => lang[key] || key);
Handlebars.registerHelper("selectOptions", () => "");
const render = (name, data) => Handlebars.compile(read(`templates/${name}.hbs`))(data);

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    try {
        const page = await browser.newPage({viewport: {width: 960, height: 820}});
        await page.route("**/*", route => {
            const {hostname, pathname} = new URL(route.request().url());
            if (hostname !== "presets.test") return route.abort();
            if (pathname === "/") return route.fulfill({contentType: "text/html", body: "<body></body>"});
            if (!/^\/scripts\/[a-z\d/-]+\.js$/.test(pathname)) return route.abort();
            return route.fulfill({path: "." + pathname, contentType: "text/javascript"});
        });
        await page.goto("https://presets.test/");
        await page.addStyleTag({content: read("css/style.css")});
        await page.addStyleTag({path: "styles/color-presets.css"});
        await page.evaluate(async () => {
            const hooks = {};
            window.Hooks = {once: (key, fn) => hooks[key] = fn, on: (key, fn) => hooks[key] = fn};
            window.foundry = {applications: {api: {ApplicationV2: class {}, HandlebarsApplicationMixin: base => base}}};
            window.game = {settings: {get: (_, key) => key === "components" ? {} : true}, i18n: {localize: key => key}};
            await import("/scripts/color-presets.js");
            hooks.setup();
            game.modules = new Map([["dice-so-nice", {active: true, version: "7.0.0"}]]);
            await import("/scripts/master-dice/index.js");
            hooks.setup();
            class DiceSystem {
                setMesh() { return this; }
                setPicture() {}
            }
            hooks.diceSoNiceReady({
                exports: {DiceSystem}, addSystem() {}, addTexture() {}, addColorset() {}, addDicePreset() {}
            });
            window.renderDiceConfig = hooks.renderDiceConfig;
            window.redraw = (root, app = {}) => {
                hooks.renderApplicationV2(app, root);
                hooks.renderApplicationV1(app, [root]);
                hooks.renderApplication(app, [root]);
            };
        });

        const appearance = render("partial-appearance", {dicetype: "global"});
        for (const [id, html] of [
            ["dice-config", appearance],
            ["dice-config-actor", render("partial-appearance", {dicetype: "d20", isPerDie: true})],
            ["dice-config-role-basic", render("dice-config-tray", {tray: {isGM: true}})],
            ["dice-editor-1", render("dice-editor", {})]
        ]) {
            const result = await page.evaluate(({id, html}) => {
                document.body.innerHTML = `<form class="dice-so-nice" id="${id}" style="width:740px">${html}</form>`;
                const form = document.forms[0];
                const grid = form.querySelector(".dsn-appearance-grid");
                const layout = () => grid ? getComputedStyle(grid).gridTemplateColumns : "";
                const before = form.outerHTML;
                const columns = layout();
                redraw(form, {id, options: {classes: ["dice-so-nice"]}});
                redraw(form.querySelector(".dsn-appearance"));
                redraw(document.body);
                return {fields: form.querySelectorAll('input[type="color"]').length, columns, after: layout(),
                    unchanged: before === form.outerHTML, buttons: form.querySelectorAll(".master-color-toggle").length};
            }, {id, html});
            console.log(id, result);
            assert.ok(result.fields > 0);
            assert.equal(result.buttons, 0);
            assert.equal(result.after, result.columns);
            assert.ok(result.unchanged);
        }

        // Detached controls in DSN dialogs may only have the app's class to identify them.
        const dialogButtons = await page.evaluate(() => {
            const fragment = document.createElement("section");
            fragment.innerHTML = '<div class="form-group"><input type="color"></div>';
            redraw(fragment, {options: {classes: ["dice-so-nice"]}});
            fragment.classList.add("dice-so-nice");
            redraw(fragment);
            return fragment.querySelectorAll(".master-color-toggle").length;
        });
        assert.equal(dialogButtons, 0);

        // An appearance partial can share a render root with an ordinary Foundry form.
        const ordinary = await page.evaluate(html => {
            document.body.innerHTML = html + `<form id="folder"><div class="form-group">
                <input type="text" name="color" value="#000000"><input type="color" data-edit="color">
            </div></form>`;
            redraw(document.body);
            const buttons = document.querySelectorAll(".master-color-toggle");
            document.querySelector("#folder .master-color-toggle").click();
            document.querySelector('#folder [data-hex="#B22222"]').click();
            return {count: buttons.length, values: Array.from(document.forms[0].elements)
                .filter(field => field.localName === "input").map(field => field.value.toLowerCase())};
        }, appearance);
        assert.deepEqual(ordinary, {count: 1, values: ["#b22222", "#b22222"]});

        // A new pack supplies a starting theme for that tab only. Opening the form
        // again must not restore the preset over a saved custom color.
        const theme = await page.evaluate(html => {
            document.body.innerHTML = `<form class="dice-so-nice">${html}${html}</form>`;
            const form = document.forms[0];
            const [all, die] = form.querySelectorAll(".dsn-appearance");
            const dragon = "master-dice-dragon", elemental = "master-dice-elemental", water = elemental + "-water";
            const field = name => die.querySelector(`[data-${name}]`);
            for (const [name, values] of Object.entries({
                system: ["standard", dragon, elemental], colorset: ["custom", dragon, elemental, water], texture: ["old", "none", elemental],
                material: ["wood", "auto"], labelInk: ["metal", "auto"], font: ["Signika", "auto"]
            })) {
                for (const value of values) field(name).add(new Option(value, value));
            }
            const untouched = all.outerHTML;
            let count = 0;
            field("colorset").addEventListener("change", () => count++);
            const choose = id => {
                field("system").value = id;
                field("system").dispatchEvent(new Event("change", {bubbles: true}));
            };
            renderDiceConfig({}, form);
            choose(dragon);
            const selected = ["colorset", "texture", "material", "labelInk", "font"].map(k => field(k).value);
            choose(elemental);
            field("colorset").value = "custom";
            field("texture").value = elemental;
            field("material").value = "wood";
            field("colorset").value = water;
            field("colorset").dispatchEvent(new Event("change", {bubbles: true}));
            const switched = ["colorset", "texture", "material"].map(k => field(k).value);
            field("colorset").value = "custom";
            field("diceColor").value = "#004bb7";
            renderDiceConfig({}, form);
            choose("standard");
            return {selected, switched, count, custom: field("colorset").value, blue: field("diceColor").value,
                untouched: all.outerHTML === untouched};
        }, appearance);
        assert.deepEqual(theme, {selected: ["master-dice-dragon", "none", "auto", "auto", "auto"],
            switched: ["master-dice-elemental-water", "none", "auto"],
            count: 3, custom: "custom", blue: "#004bb7", untouched: true});
    } finally {
        await browser.close();
    }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
