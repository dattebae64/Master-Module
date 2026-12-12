// Optional browser companion to audit-regressions.test.mjs. Run from the repository root.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error));
        await page.route("**/*", async route => {
            const url = new URL(route.request().url());
            if (url.hostname !== "arcadia.test") return route.abort();
            if (url.pathname === "/") return route.fulfill({contentType: "text/html", body: "<main></main>"});
            if (!/^\/scripts\/[a-z0-9/-]+\.js$/.test(url.pathname)) return route.abort();
            return route.fulfill({contentType: "text/javascript", body: await fs.readFile("." + url.pathname)});
        });
        await page.goto("https://arcadia.test/");
        await page.addScriptTag({path: process.env.HANDLEBARS_PATH ?? require.resolve("handlebars/dist/handlebars.js")});
        await page.evaluate(async template => {
            Handlebars.registerHelper("localize", key => key);
            const html = Handlebars.compile(template);
            const active = {name: "new", id: "n", getFlag: () => ({}), canUserModify: () => true};
            const rules = {outerPlane: "arcadia", arcadiaLightClock: "world"};
            const settings = {planarEffectsScope: "world", planarEffectsWorldRules: rules};
            globalThis.game = {
                system: {id: "dnd5e"}, user: {isGM: true}, time: {worldTime: 67320},
                scenes: {active, viewed: {...active, id: "old", name: "old"}},
                settings: {settings: new Map(), get: (_, key) => settings[key]}, i18n: {localize: key => key, format: key => key}
            };
            const oldStarted = Promise.withResolvers();
            class ApplicationV2 {
                element = document.querySelector("main");
                setPosition() {}
                _onRender() {}
                async render() {
                    const context = await this._prepareContext();
                    if (context.sceneName === "old") {
                        oldStarted.resolve();
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    this.element.innerHTML = html(context);
                    this._onRender(context, {});
                }
            }
            globalThis.Hooks = {once() {}};
            globalThis.CONFIG = {};
            globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}};
            const {PlanarEffectsApp} = await import("/scripts/planar-effects/app.js");
            const app = new PlanarEffectsApp();
            const old = app.render();
            await Promise.race([oldStarted.promise, old]);
            game.scenes.viewed = active;
            await Promise.all([old, app.render()]);
        }, await fs.readFile("templates/planar-effects.hbs", "utf8"));
        assert.equal(await page.locator(".pe-arcadia-modern-clock").textContent({timeout: 3000}), "18:42");
        assert.equal(await page.locator("select[name=outerPlane]").inputValue(), "arcadia");
        assert.deepEqual(errors, []);
        console.log("Arcadia clock and active plan survived overlapping scene renders.");
    } finally { await browser.close(); }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
