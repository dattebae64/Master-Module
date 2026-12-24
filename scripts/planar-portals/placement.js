import {Constants as C, ROOT, localize} from "../requests/constants.js";

const origin = C.ID + "-planar-portal";
const label = key => localize(`planarPortals.${key}`);
export const animations = ["vortex", "sigil", "rift"];
export const sizes = {tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4};
export const swatches = ["#fc425c", "#ff8e32", "#ffcf57", "#36e597", "#34dfef", "#4589ff", "#ad67ff", "#ff78c4"];
const energyColors = {
    astral: "#a780fb", positive: "#fff1bd", negative: "#8d62c9", lightning: "#568aff",
    radiance: "#ffea7e", minerals: "#83edbc", steam: "#a2e3fd", vacuum: "#54449b",
    "quasi-ash": "#9f938f", dust: "#d8aa6d", salt: "#ffe6cb"
};

export function planeColor(plane) {
    return plane.astralPool?.hex ?? plane.etherealCurtain?.hex ?? energyColors[plane.id] ?? "#428dff";
}

// Rotate the blue light of the source animations while preserving the bright core.
export function colorMatrix(color) {
    const [r, g, b] = color.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
    const max = Math.max(r, g, b);
    const delta = max - Math.min(r, g, b);
    const sector = !delta ? 0 : max === r ? (g - b) / delta
        : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    return {
        hue: (60 * sector + 360 - 215) % 360,
        saturate: max ? delta / max - 0.85 : -1,
        brightness: 0.55 + 0.55 * max
    };
}

export function sequencerAvailable() {
    return Boolean(game.modules.get("sequencer")?.active && typeof globalThis.Sequence === "function"
        && globalThis.Sequencer?.Crosshair?.show && globalThis.Sequencer?.EffectManager?.endEffects);
}

export function animationPath(style) {
    if (!animations.includes(style)) throw new Error("Invalid portal animation");
    return `${ROOT}/assets/planar-portals/${style}.webm`;
}

function report(error) {
    console.error(C.ID + " | Planar Portals", error);
    ui.notifications.error(label("portalError"));
}

let placement;

export function cancelPlacement() {
    if (!placement) return;
    placement.cancelled = true;
    placement.target?.cancel?.();
}

export async function placePortal(app, {plane, size, style, color, play}) {
    if (!game.user.isGM || placement || !plane || !Object.hasOwn(sizes, size)) return;
    if (!sequencerAvailable()) return ui.notifications.warn(label("needsSequencer"));
    const scene = globalThis.canvas?.scene;
    if (!scene || !canvas.ready) return ui.notifications.warn(label("noScene"));
    const levelId = canvas.level?.id;
    const session = placement = {cancelled: false};
    const valid = () => !session.cancelled && game.user.isGM && sequencerAvailable() && canvas.ready
        && canvas.scene === scene && canvas.level?.id === levelId;
    const hook = Hooks.once("canvasTearDown", cancelPlacement);
    try {
        const file = animationPath(style);
        const width = sizes[size];
        const radius = width * canvas.grid.distance / 2;
        await play();
        if (!valid()) return;
        await app.minimize();
        if (!valid()) return;
        session.target = Sequencer.Crosshair.show({
            distance: radius, distanceMin: radius, distanceMax: radius, lockDrag: true,
            borderColor: color, fillColor: color, fillAlpha: 0.18,
            icon: {texture: `${ROOT}/${plane.icon}`, borderVisible: false},
            label: {text: label("placeHint")},
            snap: {position: width % 2 === 0 ? CONST.GRID_SNAPPING_MODES.VERTEX : CONST.GRID_SNAPPING_MODES.CENTER}
        });
        const point = await session.target;
        if (!valid() || !point || point.cancelled || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
        const effect = new Sequence().effect().file(file).atLocation({x: point.x, y: point.y})
            .size(width, {gridUnits: true}).filter("ColorMatrix", colorMatrix(color))
            .origin(origin).name(`${origin}-${plane.id}-${foundry.utils.randomID()}`)
            .persist().fadeIn(350).fadeOut(400);
        if (levelId && typeof effect.onLevels === "function") effect.onLevels(levelId);
        // A persistent sequence may only resolve when the effect is removed.
        void effect.play().catch(report);
    } catch (error) {
        if (!session.cancelled) report(error);
    } finally {
        Hooks.off("canvasTearDown", hook);
        placement = undefined;
        if (app.rendered && app.minimized) await app.maximize();
    }
}

export async function removeLastPortal() {
    if (!game.user.isGM || !sequencerAvailable() || !globalThis.canvas?.ready) return;
    try {
        const sceneId = canvas.scene.id;
        const levelId = canvas.level?.id;
        const manager = Sequencer.EffectManager;
        const last = manager.getEffects({origin, sceneId})
            .filter(({data}) => data.origin === origin && data.sceneId === sceneId &&
                (!data.levels?.length || data.levels.includes(levelId)))
            .sort((a, b) => b.data.creationTimestamp - a.data.creationTimestamp)[0];
        if (!last?.id) return ui.notifications.info(label("noPortals"));
        await manager.endEffects({origin, sceneId, effects: [last.id]});
    } catch (error) {
        report(error);
    }
}
