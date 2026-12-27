// Optional Chromium check with real PIXI 7, a synthetic map, and in-memory Foundry document/file APIs.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

async function check() {
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH,
        args: ["--enable-unsafe-swiftshader"]});
    try {
        const page = await browser.newPage({viewport: {width: 900, height: 600}});
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on("pageerror", err => errors.push(err));
        page.on("console", msg => { if (msg.type() === "error") console.log(msg.text()); });
        await page.route("**/*", async r => {
            const url = new URL(r.request().url());
            if (url.hostname !== "snapshot.test") return r.abort();
            if (url.pathname === "/") return r.fulfill({contentType: "text/html", body: "<body style='margin:0'></body>"});
            if (!/^\/scripts\/[a-z0-9/-]+\.js$/.test(url.pathname)) return r.abort();
            return r.fulfill({contentType: "text/javascript", body: await fs.readFile("." + url.pathname)});
        });
        await page.goto("https://snapshot.test/");
        await page.addStyleTag({path: "styles/master-macros.css"});
        await page.addScriptTag({path: process.env.PIXI_PATH});
        await page.evaluate(async () => {
            const app = new PIXI.Application({width: 900, height: 600, autoStart: false, resolution: 2, autoDensity: true});
            document.body.append(app.view);
            const primary = app.stage.addChild(new PIXI.Container());
            app.stage.position.set(15, 50);
            app.stage.scale.set(1.25);
            const sprite = (x, y, width, height, tint) => {
                const child = primary.addChild(new PIXI.Sprite(PIXI.Texture.WHITE));
                child.position.set(x, y);
                child.width = width;
                child.height = height;
                child.tint = tint;
                return child;
            };
            primary.background = sprite(100, 100, 500, 300, 0x0044ff);
            primary.levelTextures = [primary.background];
            const tile = sprite(350, 150, 100, 100, 0x00ee00);
            tile.anchor.set(0.5);
            tile.rotation = Math.PI / 2;
            const hidden = sprite(100, 100, 500, 300, 0xcc0000);
            const other = sprite(100, 100, 500, 300, 0xff00ff);
            sprite(100, 100, 500, 300, 0xffff00); // unrelated object in the GM view
            app.render();
            const placed = [], uploaded = [], dirs = new Set(["assets"]), events = [], messages = [];
            const level = {id: "L", elevation: {bottom: 10}};
            const scene = {
                canUserModify: () => true,
                async createEmbeddedDocuments(type, [data]) {
                    placed.push({type, data});
                    return [{object: {control() { events.push("control"); }}}];
                }
            };
            globalThis.canvas = {
                ready: true, scene, level, app, primary,
                dimensions: {sceneRect: new PIXI.Rectangle(100, 100, 500, 300)},
                tiles: {activate() { events.push("activate"); }, placeables: [
                    {mesh: tile, document: {levels: new Set(["L"]), elevation: 10, sort: 24}},
                    {mesh: hidden, document: {levels: new Set(["L"]), hidden: true}},
                    {mesh: other, document: {levels: new Set(["other"])}}
                ]},
                grid: {isSquare: true, sizeX: 100, sizeY: 100, getVertices(p) {
                    const x = 100 * Math.floor(p.x / 100), y = 100 * Math.floor(p.y / 100);
                    return [{x, y}, {x: x + 100, y}, {x: x + 100, y: y + 100}, {x, y: y + 100}];
                }},
                canvasCoordinatesFromClient: p => app.stage.toLocal(p),
                clientCoordinatesFromCanvas: p => app.stage.toGlobal(p)
            };
            const picker = {
                async browse(source, path) { if (!dirs.has(path)) throw Error("missing"); },
                async createDirectory(source, path) { dirs.add(path); },
                async upload(source, path, file) {
                    const bitmap = await createImageBitmap(file);
                    const ctx = document.createElement("canvas").getContext("2d");
                    ctx.canvas.width = bitmap.width;
                    ctx.canvas.height = bitmap.height;
                    ctx.drawImage(bitmap, 0, 0);
                    const color = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
                    uploaded.push({source, path, name: file.name, size: file.size, type: file.type,
                        width: bitmap.width, height: bitmap.height, pixels: [color(50, 50), color(150, 50), color(150, 150)]});
                    if (globalThis.switchLevel) canvas.level = {id: "next"};
                    return {path: encodeURI(path + "/" + file.name)};
                }
            };
            globalThis.foundry = {utils: {randomID: () => "unique"}, applications: {apps: {FilePicker: {implementation: picker}}}};
            globalThis.game = {world: {title: "Моя игра"}, user: {isGM: true, can: () => true},
                i18n: {localize: key => key, format: (key, values) => key + JSON.stringify(values)}};
            globalThis.Hooks = {once(key, handler) { globalThis.teardown = handler; }, off() { globalThis.teardown = null; }};
            globalThis.ui = {notifications: Object.fromEntries(["info", "warn", "error"].map(k => [k, m => messages.push(m)]))};
            const {captureTile} = await import("/scripts/master-macros/tile-snapshot.js");
            const launcher = {rendered: true, minimize() { this.minimized = true; }, maximize() { this.minimized = false; }};
            globalThis.run = () => { globalThis.finished = captureTile(launcher); };
            globalThis.results = () => ({placed, uploaded, events, messages, dirs: [...dirs], minimized: launcher.minimized});
        });
        const start = async () => {
            await page.evaluate(() => run());
            await page.locator(".mm-snapshot").waitFor();
        };
        const finish = async (minimized = false) => {
            await page.evaluate(() => finished);
            assert.equal(await page.locator(".mm-snapshot").count(), 0);
            const result = await page.evaluate(() => results());
            assert.equal(result.minimized, minimized);
            return result;
        };
        for (const cancel of [() => page.keyboard.press("Escape"), () => page.mouse.click(100, 100, {button: "right"}),
            () => page.evaluate(() => teardown())]) {
            await start();
            await cancel();
            assert.equal((await finish()).uploaded.length, 0);
        }
        await start();
        await page.mouse.move(617, 410);
        await page.mouse.down();
        await page.mouse.move(275, 194);
        assert.deepEqual(await page.locator(".mm-snapshot > div").first().boundingBox(), {x: 265, y: 175, width: 375, height: 250});
        await page.mouse.up();
        const result = await finish(true);
        assert.equal(result.uploaded.length, 1, JSON.stringify(result));
        const [file] = result.uploaded;
        assert.equal(file.type, "image/png");
        assert.ok(file.size > 0 && file.size < 10000);
        assert.equal(file.source, "data");
        assert.equal(file.path, "assets/master-module/Моя игра");
        assert.deepEqual([file.width, file.height], [300, 200]);
        assert.deepEqual(file.pixels, [[0, 68, 255, 255], [0, 238, 0, 255], [0, 68, 255, 255]]);
        assert.deepEqual(result.placed, [{type: "Tile", data: {
            x: 200, y: 100, width: 300, height: 200, levels: ["L"], elevation: 10, sort: 25, hidden: false, locked: false,
            alpha: 1, texture: {tint: "#ffffff", src: encodeURI(file.path + "/tile-unique.png"), anchorX: 0, anchorY: 0, fit: "fill"}
        }}]);
        assert.deepEqual(result.events, ["activate", "control"]);
        await page.evaluate(() => { globalThis.switchLevel = true; });
        await start();
        await page.mouse.click(365, 270);
        const stale = await finish();
        assert.equal(stale.placed.length, 1);
        assert.equal(stale.uploaded.length, 2);
        assert.match(stale.messages.at(-1), /savedOnly.*tile-unique.png/);
        // Match a direct primary pass, including the scene backdrop, tint, transparency
        // and a non-normal blend. Compare every channel again after placing the PNG.
        const comparison = await page.evaluate(async () => {
            const {renderMap} = await import("/scripts/master-macros/tile-snapshot.js");
            const {renderer} = canvas.app;
            const primary = new PIXI.Container();
            const background = primary.addChild(new PIXI.Sprite(PIXI.Texture.WHITE));
            const width = 391, height = 303;
            primary.background = background;
            primary.clearColor = [0.18, 0.1, 0.05, 1];
            primary.levelTextures = [background];
            Object.assign(background, {width, height, tint: 0xcd8b4d, alpha: 0.63});
            const overlay = primary.addChild(new PIXI.Sprite(PIXI.Texture.WHITE));
            Object.assign(overlay, {width: 131, height: 118, x: 90, y: 25,
                tint: 0x855634, alpha: 0.7, blendMode: PIXI.BLEND_MODES.MULTIPLY});
            const board = {...canvas, primary, tiles: {placeables: [{mesh: overlay, document: {levels: new Set()}}]}};
            const target = PIXI.RenderTexture.create({width, height, resolution: 1});
            target.baseTexture.clearColor = primary.clearColor;
            const pixels = () => {
                renderer.render(primary, {renderTexture: target, clear: true});
                return renderer.extract.pixels(target);
            };
            const original = pixels();
            const image = renderMap(board, {x: 0, y: 0, width, height});
            const blob = await new Promise(resolve => image.toBlob(resolve, "image/png"));
            const source = new Image();
            source.src = URL.createObjectURL(blob);
            await source.decode();
            const placed = primary.addChild(new PIXI.Sprite(PIXI.Texture.from(source)));
            const after = pixels();
            const different = after.reduce((n, byte, i) => n + (byte !== original[i]), 0);
            URL.revokeObjectURL(source.src);
            placed.destroy({texture: true, baseTexture: true});
            target.destroy(true);
            primary.destroy({children: true});
            return {different, channels: after.length};
        });
        assert.deepEqual(comparison, {different: 0, channels: 391 * 303 * 4});
        console.log("RGBA comparison after placing the tile", comparison);

        // A non-uniform source larger than both old limits, with partial blocks at both edges.
        const large = await page.evaluate(async () => {
            const {renderMap} = await import("/scripts/master-macros/tile-snapshot.js");
            const primary = new PIXI.Container();
            const width = 4139, height = 2059;
            const bytes = new Uint8Array(width * height * 4);
            for (let y = 0, i = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    bytes[i++] = x + y;
                    bytes[i++] = y;
                    bytes[i++] = x;
                    bytes[i++] = 255;
                }
            }
            const map = primary.addChild(new PIXI.Sprite(PIXI.Texture.fromBuffer(bytes, width, height)));
            map.position.set(17, 26);
            map.transform.updateLocalTransform();
            primary.background = map;
            primary.levelTextures = [map];
            const image = renderMap({...canvas, primary, tiles: {placeables: []}}, {x: 17, y: 26, width, height});
            const ctx = image.getContext("2d");
            let different = 0;
            for (let y = 0; y < height; y += 128) {
                const data = ctx.getImageData(0, y, width, Math.min(128, height - y)).data;
                for (let i = 0; i < data.length; i++) different += Number(data[i] !== bytes[y * width * 4 + i]);
            }
            primary.destroy({children: true, texture: true, baseTexture: true});
            return {width: image.width, height: image.height, different};
        });
        assert.deepEqual(large, {width: 4139, height: 2059, different: 0});
        console.log("Full-size map pixel comparison", large);
        assert.deepEqual(errors, []);
        console.log("Snapshot, PNG, grid, hidden objects, cancellation and level change OK", file);
    } finally { await browser.close(); }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
