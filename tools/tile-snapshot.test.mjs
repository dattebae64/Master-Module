import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {captureTile, snapshotBounds, snapshotDirectory, snapshotSize} from "../scripts/master-macros/tile-snapshot.js";

const rect = {x: 150, y: 120, width: 675, height: 480};
const square = {
    getVertices(p) {
        const x = 150 + 75 * Math.floor((p.x - 150) / 75);
        const y = 120 + 75 * Math.floor((p.y - 120) / 75);
        return [{x, y}, {x: x + 75, y}, {x: x + 75, y: y + 75}, {x, y: y + 75}];
    }
};

test("map snapshots respect grid origin, exact edges, reverse drags and partial boundary cells", () => {
    const a = {x: 225, y: 195}, b = {x: 450, y: 345};
    for (const [from, to] of [[a, b], [b, a], [{x: 449, y: 210}, {x: 230, y: 340}]]) {
        assert.deepEqual(snapshotBounds(square, rect, from, to), {...a, width: 225, height: 150});
    }
    assert.deepEqual(snapshotBounds(square, rect, a, a), {...a, width: 75, height: 75});
    assert.deepEqual(snapshotBounds(square, rect, {x: 799, y: 590}, {x: 1200, y: 880}),
        {x: 750, y: 570, width: 75, height: 30});
});

test("gridless capture uses pixels and hex capture encloses the grid vertices", () => {
    const p = {x: 207.8, y: 271.4};
    assert.deepEqual(snapshotBounds({isGridless: true}, rect, p, {x: 349, y: 140}),
        {x: 208, y: 140, width: 141, height: 131});
    assert.equal(snapshotBounds({isGridless: true}, rect, p, p), null);
    const grid = {getVertices: () => [{x: 210, y: 220}, {x: 250, y: 245}, {x: 250, y: 295},
        {x: 210, y: 320}, {x: 170, y: 295}, {x: 170, y: 245}]};
    assert.deepEqual(snapshotBounds(grid, rect, p, p), {x: 170, y: 220, width: 80, height: 100});
});

test("WebP bounds limit memory without upscaling small selections or mutating the tile", () => {
    assert.deepEqual(snapshotSize(rect), {width: 675, height: 480});
    const area = {width: 8192, height: 2048};
    assert.deepEqual(snapshotSize(area), {width: 4096, height: 1024});
    assert.equal(area.width, 8192);
    const {width, height} = snapshotSize({width: 12000, height: 12000});
    assert.ok(width * height <= 8_388_608);
    assert.equal(width, height);
});

test("the data directory keeps Cyrillic world names in one safe path segment", () => {
    assert.equal(snapshotDirectory({title: "Мир героев"}), "assets/master-module/Мир героев");
    assert.equal(snapshotDirectory({title: "..", id: "campaign"}), "assets/master-module/campaign");
    assert.equal(snapshotDirectory({title: "NUL"}), "assets/master-module/_NUL");
    const dir = snapshotDirectory({title: "../A/B\\C%2f#:*?"});
    assert.equal(dir.split("/").length, 3);
    assert.doesNotMatch(dir, /[\\%#:*?]/);
    assert.ok(Buffer.byteLength(snapshotDirectory({title: "Я".repeat(500)})) <= 255);
});

test("the snapshot action requires an open scene and upload rights before minimizing", async () => {
    const messages = [];
    globalThis.ui = {notifications: {warn: value => messages.push(value)}};
    globalThis.game = {user: {isGM: true, can: k => k !== "FILES_UPLOAD"}, i18n: {localize: key => key}};
    const launcher = {minimize() { assert.fail("Unexpected selection"); }};
    await captureTile(launcher);
    globalThis.canvas = {ready: true, scene: {canUserModify: () => true}, level: {id: "L"}};
    await captureTile(launcher);
    assert.deepEqual(messages, ["master-module.masterMacros.snapshot.noScene", "master-module.masterMacros.snapshot.permission"]);
});

test("RU and EN snapshot actions have matching labels and substitutions", async () => {
    const read = async lang => JSON.parse(await readFile(new URL("../language/" + lang + ".json", import.meta.url),
        "utf8"))["master-module"].masterMacros.snapshot;
    const ru = await read("ru"), en = await read("en");
    assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort());
    for (const key of Object.keys(ru)) {
        assert.ok(ru[key] && en[key]);
        assert.deepEqual(ru[key].match(/\{\w+\}/g), en[key].match(/\{\w+\}/g));
    }
});
