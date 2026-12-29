import {Constants as C} from "../requests/constants.js";
import {arcadiaLightingMode, arcadiaRealClock, hasArcadiaRealClock, modernArcadiaPhase} from "./arcadia-clock.js";
import {flag, label, report, rollsKey, rulesChanged, sceneEffects, setSceneEffects, viewedScene, worldScope} from "./state.js";

const regionFlag = "arcadiaLight";
const sides = ["day", "night"];
let updates = Promise.resolve();
let realTickPending = false;
let modernScene;
let watchedScenes = new Set();

export function arcadiaShapes({x, y, width, height}, phase, wholeScene = false) {
    const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
    const polygon = points => points.length ? [{type: "polygon", points: points.flat()}] : [];
    if (wholeScene) {
        const daylight = phase >= 0.25 && phase < 0.75;
        return {day: polygon(daylight ? corners : []), night: polygon(daylight ? [] : corners)};
    }

    const angle = phase * 2 * Math.PI;
    const nx = Math.sin(angle), ny = -Math.cos(angle);
    const distances = corners.map(([px, py]) => {
        const distance = (px - x - width / 2) * nx + (py - y - height / 2) * ny;
        return Math.abs(distance) < 1e-8 ? 0 : distance;
    });
    const lit = [], dark = [];
    for (let i = 0; i < corners.length; i++) {
        const j = (i + 1) % corners.length;
        const [ax, ay] = corners[i], [bx, by] = corners[j];
        const from = distances[i], to = distances[j];
        if (from >= 0) lit.push(corners[i]);
        if (from <= 0) dark.push(corners[i]);
        if (from * to < 0) {
            const fraction = from / (from - to);
            const crossing = [ax + fraction * (bx - ax), ay + fraction * (by - ay)];
            lit.push(crossing);
            dark.push(crossing);
        }
    }
    return {day: polygon(lit), night: polygon(dark)};
}

export function modernArcadia(scene) {
    const state = sceneEffects(scene);
    return state.outerPlane === "arcadia" && arcadiaLightingMode(state) === "modern";
}

export async function clearArcadiaRegions(scenes) {
    await updates;
    for (const scene of scenes) {
        const ids = [...(scene.regions?.values() ?? [])].filter(region =>
            sides.some(side => region.getFlag(C.ID, regionFlag) === side || region.getFlag(C.ID, "arboreaLight") === side))
            .map(region => region.id);
        if (ids.length) await scene.deleteEmbeddedDocuments("Region", ids);
    }
}

async function updateRegions(scene, time) {
    if (!scene.regions) return;
    const old = [...scene.regions.values()].filter(region => sides.includes(region.getFlag(C.ID, "arboreaLight")));
    if (old.length) await scene.deleteEmbeddedDocuments("Region", old.map(region => region.id));
    const regions = [...scene.regions.values()].filter(region => sides.includes(region.getFlag(C.ID, regionFlag)));
    if (!modernArcadia(scene)) {
        if (regions.length) await scene.deleteEmbeddedDocuments("Region", regions.map(region => region.id));
        return;
    }
    const rect = scene.dimensions?.sceneRect;
    if (!rect?.width || !rect.height) return;
    let state = sceneEffects(scene);
    if (state.arcadiaLightClock !== "world" && !hasArcadiaRealClock(state)) {
        await setSceneEffects(scene, arcadiaRealClock());
        if (!modernArcadia(scene)) return;
        state = sceneEffects(scene);
    }
    const geometries = arcadiaShapes(rect, modernArcadiaPhase(state, time), (state.arcadiaLightView ?? state.arboreaLightView) === "whole");
    const writes = [], creates = [];
    for (const [darkness, side] of sides.entries()) {
        const shapes = geometries[side];
        const existing = regions.find(region => region.getFlag(C.ID, regionFlag) === side);
        if (!existing) creates.push({
            name: label(`arcadiaLight.${side}`), shapes, flags: {[C.ID]: {[regionFlag]: side}},
            behaviors: [{name: label(`arcadiaLight.${side}`), type: "adjustDarknessLevel", system: {mode: 0, modifier: darkness}}]
        });
        else {
            const previous = [...existing.shapes].map(shape => Array.from(shape.points ?? []));
            if (JSON.stringify(previous) !== JSON.stringify(shapes.map(shape => shape.points))) {
                writes.push({_id: existing.id, shapes});
            }
        }
    }
    if (creates.length) await scene.createEmbeddedDocuments("Region", creates);
    if (writes.length) await scene.updateEmbeddedDocuments("Region", writes);
}

function schedule(scenes, time = game.time?.worldTime ?? 0) {
    if (!game.user.isGM || (game.users.activeGM && game.users.activeGM !== game.user)) return;
    updates = updates.then(async () => {
        if (game.users.activeGM && game.users.activeGM !== game.user) return;
        for (const scene of scenes) {
            if (game.scenes.has(scene.id)) await updateRegions(scene, time);
        }
    }).catch(report);
    return updates;
}

function watchedArcadiaScenes() {
    const ids = new Set([viewedScene()?.id]);
    for (const user of game.users.values()) if (user.active && user.viewedScene) ids.add(user.viewedScene);
    return [...ids].map(id => game.scenes.get(id)).filter(scene => scene && modernArcadia(scene));
}

function tickRealClock() {
    if (realTickPending || !game.user.isGM || (game.users.activeGM && game.users.activeGM !== game.user)) return;
    const watched = watchedArcadiaScenes();
    const scenes = watched.filter(scene => sceneEffects(scene).arcadiaLightClock === "real" || !watchedScenes.has(scene.id));
    watchedScenes = new Set(watched.map(scene => scene.id));
    if (!scenes.length) return;
    realTickPending = true;
    schedule(scenes).finally(() => { realTickPending = false; });
}

function refreshLight() {
    const board = globalThis.canvas;
    if (!board?.ready) return;
    const next = modernArcadia(board.scene) ? board.scene.id : undefined;
    if (modernScene === next) return;
    modernScene = next;
    board.environment.initialize();
    board.perception.update({refreshLighting: true, refreshVision: true});
}

export function registerArcadiaLighting() {
    Hooks.on("configureCanvasEnvironment", config => {
        if (!modernArcadia(viewedScene())) return;
        const environment = config.environment ?? {};
        config.environment = {...environment, cycle: true, globalLight: {
            ...environment.globalLight, enabled: true, bright: true, darkness: {min: 0, max: 0.5}
        }};
    });
    Hooks.on("canvasReady", refreshLight);
    Hooks.on("canvasTearDown", () => { modernScene = undefined; });
    const refreshWorld = () => {
        schedule([...game.scenes.values()]);
        refreshLight();
    };
    Hooks.on(rulesChanged, key => { if (key !== rollsKey) refreshWorld(); });
    Hooks.on("updateScene", (scene, changes) => {
        if (worldScope() && "active" in changes) refreshWorld();
        const delta = changes?.flags?.[C.ID]?.[flag];
        if (!delta && !["width", "height", "padding"].some(key => key in changes)) return;
        if (!delta || ["approval", "modernRules", "outerPlane", "arcadiaLighting", "arcadiaLightView", "arcadiaLightClock", "arcadiaLightAnchor",
            "arcadiaLightMinute", "resetId"].some(key => key in delta)) {
            schedule([scene]);
            if (viewedScene()?.id === scene.id) refreshLight();
        }
    });
    Hooks.on("updateWorldTime", time => {
        if (!game.user.isGM || (game.users.activeGM && game.users.activeGM !== game.user)) return;
        schedule(watchedArcadiaScenes().filter(scene => sceneEffects(scene).arcadiaLightClock !== "real"), time);
    });
    const sync = () => schedule([...game.scenes.values()]);
    Hooks.once("ready", () => {
        sync();
        if (game.user.isGM) setInterval(tickRealClock, 1000);
    });
    Hooks.on("userConnected", sync);
}
