import {onComponentSetup} from "../module-selector.js";
/** UI-only compatibility with Dice So Nice 6 and 7.
 * DSN changes #dice-box-canvas's z-index in Auto mode and uses hit testing
 * before handling pointerdown. Keep only our compact windows above that layer.
 * Never modify its canvas, roll pipeline, settings or pointer listeners.
 */
const windows = new Map();
let bodyObserver;
let canvasObserver;
let observedCanvas;

export function refreshDiceLayers() {
    const enabled = game.modules.get("dice-so-nice")?.active;
    const canvas = enabled ? document.getElementById("dice-box-canvas") : null;
    const diceZ = canvas ? Number.parseInt(canvas.style.zIndex || window.getComputedStyle?.(canvas)?.zIndex, 10) : NaN;
    for (const [element, state] of windows) {
        if (!element.isConnected) {
            state.observer?.disconnect();
            windows.delete(element);
            continue;
        }
        const currentZ = Number.parseInt(element.style.zIndex, 10);
        // Preserve native Foundry focus changes, rather than raising its global _maxZ.
        if (Number.isFinite(currentZ) && currentZ !== state.appliedZ) state.baseZ = currentZ;
        const z = Number.isFinite(diceZ) ? Math.max(state.baseZ, diceZ + 1) : state.baseZ;
        state.appliedZ = z;
        if (element.style.zIndex !== String(z)) element.style.zIndex = String(z);
    }
    if (observedCanvas !== canvas) {
        canvasObserver?.disconnect();
        observedCanvas = canvas;
        if (canvas && typeof MutationObserver !== "undefined") {
            canvasObserver = new MutationObserver(refreshDiceLayers);
            canvasObserver.observe(canvas, {attributes: true, attributeFilter: ["style"]});
        }
    }
}

export function registerDiceWindow(element, baseZ) {
    if (!game.modules.get("dice-so-nice")?.active) return;
    const previous = windows.get(element);
    previous?.observer?.disconnect();
    const state = {baseZ: Number(baseZ) || 0, appliedZ: Number.parseInt(element.style.zIndex, 10)};
    // Frame clicks may change our own z-index while the dice remain stationary.
    if (typeof MutationObserver !== "undefined") {
        state.observer = new MutationObserver(refreshDiceLayers);
        state.observer.observe(element, {attributes: true, attributeFilter: ["style"]});
    }
    windows.set(element, state);
    if (!bodyObserver && typeof MutationObserver !== "undefined") {
        bodyObserver = new MutationObserver(refreshDiceLayers);
        bodyObserver.observe(document.body, {childList: true});
    }
    refreshDiceLayers();
}

export function unregisterDiceWindow(element) {
    windows.get(element)?.observer?.disconnect();
    windows.delete(element);
    if (!windows.size) {
        bodyObserver?.disconnect();
        canvasObserver?.disconnect();
        bodyObserver = canvasObserver = observedCanvas = null;
    }
}
onComponentSetup("requests", () => {
    Hooks.on("diceSoNiceReady", refreshDiceLayers);
});
