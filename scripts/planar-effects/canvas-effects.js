import {layerDarkness} from "./layers.js";
import {modernArcadia} from "./arcadia-lighting.js";
import {planarSettings, sceneEffects, label, rulesChanged, viewedScene, worldScope} from "./state.js";

const cycleMinutes = 24;
const interval = 3_000;
const filtered = new Set();
const canvasClass = "mm-planar-hades-scene";
const interfaceClass = "mm-planar-hades-interface";

let greyscale;
let greyscaleCanvas;
let frame;
let cycleTimer;
let cycleSceneId;
let banner;
let bannerTimer;
let bannerId;

export function arcadiaTime(started, now = Date.now(), offset = 360) {
    const elapsed = started == null ? 0 : Math.max(0, now - started);
    const minuteOfDay = (offset + elapsed / 1000) % (cycleMinutes * 60);
    const hour = minuteOfDay / 60;
    return {
        hours: Math.floor(hour),
        minutes: Math.floor(minuteOfDay % 60),
        minuteOfDay: Math.floor(minuteOfDay),
        darkness: Math.round((0.5 + 0.5 * Math.cos(hour * 2 * Math.PI / cycleMinutes)) * 1000) / 1000
    };
}

export function arcadiaClock(minuteOfDay) {
    return [Math.floor(minuteOfDay / 60), minuteOfDay % 60]
        .map(value => String(value).padStart(2, "0")).join(":");
}

function setGreyscale(meshes) {
    for (const object of filtered) {
        if (meshes.has(object)) continue;
        if (!object.destroyed) object.filters = object.filters?.filter(filter => filter !== greyscale) ?? null;
        filtered.delete(object);
    }
    if (!meshes.size) return;
    if (!greyscale) {
        greyscale = new PIXI.filters.ColorMatrixFilter();
        greyscale.desaturate();
    }
    for (const object of meshes) {
        if (!object.filters?.includes(greyscale)) object.filters = [...(object.filters ?? []), greyscale];
        filtered.add(object);
    }
}

function refreshHades(board, mode) {
    const view = mode === "scene" && (board?.app?.view ?? document.getElementById("board"));
    if (greyscaleCanvas && greyscaleCanvas !== view) greyscaleCanvas.classList.remove(canvasClass);
    greyscaleCanvas = view || null;
    greyscaleCanvas?.classList.add(canvasClass);
    document.documentElement.classList.toggle(interfaceClass, mode === "interface");

    const objects = new Set();
    if (mode === "landscape" && board?.ready) {
        const {background, foreground, levelTextures, tiles, drawings} = board.primary;
        // These meshes exclude creature sprites, which also live in the primary canvas group.
        for (const object of [background, foreground, ...levelTextures, ...tiles.values(), ...drawings.values(),
            board.interface?.drawings]) {
            if (object && !object.destroyed) objects.add(object);
        }
    }
    setGreyscale(objects);
}

function setDarkness(board, darknessLevel) {
    if (board.darknessLevel === darknessLevel) return;
    board.environment.initialize({environment: {darknessLevel}});
    board.perception.update({refreshLighting: true, refreshVision: true});
}

function tickArcadia() {
    const board = globalThis.canvas;
    if (!board?.ready || board.scene?.id !== cycleSceneId) return;
    const {arcadiaStarted, arcadiaOffset} = sceneEffects(board.scene);
    if (arcadiaStarted) setDarkness(board, arcadiaTime(arcadiaStarted, Date.now(), arcadiaOffset).darkness);
}

function refreshArcadia(board, started) {
    if (!board?.ready) return;
    if (started) {
        cycleSceneId = board.scene.id;
        cycleTimer ??= setInterval(tickArcadia, interval);
        tickArcadia();
    } else if (cycleSceneId === board.scene.id) {
        clearInterval(cycleTimer);
        cycleTimer = undefined;
        cycleSceneId = undefined;
        // Restore the saved environment settings when the cycle stops.
        setDarkness(board, board.scene.environment.darknessLevel);
    }
}

let layerScene;
function refreshCanvasEffects() {
    const board = globalThis.canvas;
    const state = sceneEffects();
    refreshHades(board, state.hades);
    if (board?.ready && board.scene) {
        const darkness = layerDarkness(planarSettings(board.scene));
        if (darkness !== undefined) setDarkness(board, darkness);
        else if (layerScene === board.scene.id) setDarkness(board, board.scene.environment.darknessLevel);
        layerScene = darkness === undefined ? undefined : board.scene.id;
    }
    const modern = modernArcadia(board?.scene);
    refreshArcadia(board, !modern && state.arcadiaStarted);
    if (worldScope() && board?.ready && !modern && state.outerPlane === "arcadia"
        && !state.arcadiaStarted && Number.isInteger(state.arcadiaPausedMinute)) {
        cycleSceneId = board.scene.id;
        setDarkness(board, arcadiaTime(null, Date.now(), state.arcadiaPausedMinute).darkness);
    }
}

function refreshLandscape() {
    if (sceneEffects().hades !== "landscape" || frame) return;
    frame = requestAnimationFrame(() => {
        frame = undefined;
        refreshHades(globalThis.canvas, sceneEffects().hades);
    });
}

function removeBanner() {
    clearTimeout(bannerTimer);
    banner?.remove();
    banner = undefined;
}

function announceYsgard(event) {
    if (!event?.id || event.id === bannerId || Date.now() - event.at > 10_000) return;
    bannerId = event.id;
    removeBanner();
    banner = document.createElement("div");
    banner.className = "mm-planar-ysgard-banner";
    banner.setAttribute("role", "status");
    document.body.append(banner);
    banner.textContent = label("ysgardCry");
    bannerTimer = setTimeout(removeBanner, 3_600);
}

export function registerCanvasEffects(flagPath) {
    Hooks.on("configureCanvasEnvironment", config => {
        const darkness = layerDarkness(planarSettings());
        if (darkness !== undefined) config.environment = {...config.environment, darknessLevel: darkness};
        const {arcadiaStarted, arcadiaOffset} = sceneEffects();
        if (!arcadiaStarted || modernArcadia(viewedScene())) return;
        config.environment = {...config.environment, darknessLevel: arcadiaTime(arcadiaStarted, Date.now(), arcadiaOffset).darkness};
    });
    Hooks.on("canvasReady", refreshCanvasEffects);
    Hooks.on("canvasTearDown", () => {
        clearInterval(cycleTimer);
        cycleTimer = undefined;
        cycleSceneId = undefined;
        if (frame) cancelAnimationFrame(frame);
        frame = undefined;
        refreshHades(null, "off");
        removeBanner();
    });
    for (const hook of ["drawTile", "drawDrawing", "deleteTile", "deleteDrawing", "updateLevel"]) {
        Hooks.on(hook, refreshLandscape);
    }
    Hooks.on(rulesChanged, () => {
        refreshCanvasEffects();
        if (worldScope()) announceYsgard(sceneEffects().ysgardBanner);
    });
    Hooks.on("updateScene", (scene, changes) => {
        if (worldScope() && "active" in changes) refreshCanvasEffects();
        if (scene.id !== viewedScene()?.id) return;
        const delta = foundry.utils.getProperty(changes, flagPath);
        if (!delta) return;
        refreshCanvasEffects();
        if (delta.resetId) removeBanner();
        else if (delta.ysgardBanner) announceYsgard(delta.ysgardBanner);
    });
}
