import {Constants as C} from "../requests/constants.js";

export const presetFlag = "tokenFlip";

export function captureAppearance(token) {
    return {
        src: token.texture.src,
        scaleX: token.texture.scaleX,
        scaleY: token.texture.scaleY,
        ringTexture: token.ring.subject.texture ?? "",
        ringScale: token.ring.subject.scale
    };
}

export function readPresets(token) {
    const data = token.getFlag(C.ID, presetFlag);
    const presets = Array.isArray(data?.presets) ? data.presets.filter(isPreset) : [];
    return {presets, activeId: data?.activeId ?? null};
}

function isPreset(preset) {
    return typeof preset?.id === "string" && /^[a-z0-9]{16}$/i.test(preset.id) && typeof preset.name === "string"
        && typeof preset.src === "string" && Boolean(preset.src.trim())
        && typeof preset.ringTexture === "string" && Number.isFinite(preset.ringScale) && preset.ringScale >= 0.5
        && Number.isFinite(preset.scaleX) && Number.isFinite(preset.scaleY);
}

export function matchingPreset(token, {presets, activeId}) {
    const appearance = captureAppearance(token);
    const matches = preset => preset && Object.entries(appearance).every(([key, value]) => preset[key] === value);
    const active = presets.find(preset => preset.id === activeId);
    return matches(active) ? active.id : presets.find(matches)?.id ?? null;
}

export function resizeAppearance(preset, scale) {
    const x = Math.abs(preset.scaleX);
    return {
        scaleX: preset.scaleX < 0 ? -scale : scale,
        scaleY: x && scale === x ? preset.scaleY : (x ? (preset.scaleY / x) * scale : scale)
    };
}

export function appearanceUpdate({src, scaleX, scaleY, ringTexture, ringScale}) {
    return {texture: {src, scaleX, scaleY}, ring: {subject: {texture: ringTexture || null, scale: ringScale}}};
}
