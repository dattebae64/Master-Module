import assert from "node:assert/strict";
import {test} from "node:test";
import {appearanceUpdate, captureAppearance, currentPresetId, presetChanges, readPresets} from "../scripts/token-flip/presets.js";

const original = {
    texture: {src: "tokens/guard.webp", scaleX: -1, scaleY: 1},
    ring: {subject: {texture: null, scale: 1.15}}
};
const alternate = {
    texture: {src: "tokens/guard-battle.webp", scaleX: -2, scaleY: 2},
    ring: {subject: {texture: "tokens/guard-ring.webp", scale: 1.75}}
};
const presets = [
    {id: "a", ...captureAppearance(original)},
    {id: "b", ...captureAppearance(alternate)}
];

test("the HUD keeps its position when the applied appearance has been normalized", () => {
    const normalized = {...original, ring: {subject: {texture: null, scale: 1.1500000000000001}}};
    assert.equal(currentPresetId(normalized, {presets, activeId: "a"}), "a");
});

test("with no saved active preset the HUD can start at the matching appearance", () => {
    assert.equal(currentPresetId(alternate, {presets, activeId: null}), "b");
    assert.equal(currentPresetId(original, {presets, activeId: "deleted"}), "a");
    const unmatched = {...original, texture: {...original.texture, src: "tokens/other.webp"}};
    assert.equal(currentPresetId(unmatched, {presets, activeId: null}), null);
});

test("reapplying an identical appearance produces no texture or ring update", () => {
    assert.deepEqual(appearanceUpdate(original, presets[0]), {});
});

test("updating the scale does not reassign the image or dynamic ring", () => {
    assert.deepEqual(appearanceUpdate(original, {...presets[0], scaleX: -2, scaleY: 2}), {
        texture: {scaleX: -2, scaleY: 2}
    });
});

test("updating ring correction preserves the ring image, which can still be cleared explicitly", () => {
    assert.deepEqual(appearanceUpdate(alternate, {...presets[1], ringScale: 2}), {
        ring: {subject: {scale: 2}}
    });
    assert.deepEqual(appearanceUpdate(alternate, {...presets[1], ringTexture: ""}), {
        ring: {subject: {texture: null}}
    });
});

test("concurrent saves to separate fields merge with legacy presets and preserve removals", () => {
    const initial = [
        {...presets[0], id: "0000000000000001", name: "Original"},
        {...presets[1], id: "0000000000000002", name: "Alternate"}
    ];
    const stored = {presets: initial, activeId: initial[0].id};
    const token = {getFlag: () => stored};
    const before = readPresets(token).presets;
    const renamed = presetChanges(before, [{...before[0], name: "New name"}, before[1]]);
    const resized = presetChanges(before, [{...before[0], ringScale: 2}, before[1]]);
    const removed = presetChanges(before, [before[0]]);
    assert.equal(Object.keys(renamed).length, 1);
    assert.equal(Object.keys(resized).length, 1);
    for (const [path, value] of Object.entries({...renamed, ...resized, ...removed})) {
        const [id, field] = path.split(".").slice(-2);
        ((stored.edits ??= {})[id] ??= {})[field] = value;
    }
    assert.deepEqual(readPresets(token), {presets: [{...initial[0], name: "New name", ringScale: 2}], activeId: initial[0].id});
    assert.equal(stored.presets.length, 2);
    assert.equal(stored.presets[0].name, "Original");
});
