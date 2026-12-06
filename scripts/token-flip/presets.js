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

export function currentPresetId(token, {presets, activeId}) {
    // Foundry or another module may normalize fields after a preset has been applied.
    if (presets.some(preset => preset.id === activeId)) return activeId;
    const appearance = Object.entries(captureAppearance(token));
    return presets.find(preset => appearance.every(([key, value]) => preset[key] === value))?.id ?? null;
}

export function resizeAppearance(preset, scale) {
    const x = Math.abs(preset.scaleX);
    return {
        scaleX: preset.scaleX < 0 ? -scale : scale,
        scaleY: x && scale === x ? preset.scaleY : (x ? (preset.scaleY / x) * scale : scale)
    };
}

export function appearanceUpdate(token, preset) {
    const current = captureAppearance(token);
    const texture = {};
    for (const key of ["src", "scaleX", "scaleY"]) {
        if (current[key] !== preset[key]) texture[key] = preset[key];
    }

    const subject = {};
    if (current.ringTexture !== preset.ringTexture) subject.texture = preset.ringTexture || null;
    if (current.ringScale !== preset.ringScale) subject.scale = preset.ringScale;
    return {
        ...(Object.keys(texture).length && {texture}),
        ...(Object.keys(subject).length && {ring: {subject}})
    };
}
