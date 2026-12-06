import assert from "node:assert/strict";
import {test} from "node:test";
import {appearanceUpdate, captureAppearance, currentPresetId} from "../scripts/token-flip/presets.js";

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
