import {Constants as C} from "../requests/constants.js";
import {layerEnabled} from "./layers.js";
import {planarSettings, rulesChanged, viewedScene} from "./state.js";
import {effectState, planarEffect} from "./outer-effects.js";

// Work on prepared values only. Keep other modules' adjustments and never write item sources.
const adjusted = new WeakMap();
export function prepareRange(item) {
    const range = item.system?.range;
    if (item.type !== "weapon" || !item.actor?.effects || !range || range === item._source?.system?.range) return;
    const effect = planarEffect(item.actor, "gravity");
    const factor = !effect?.disabled && {heavy: 0.5, light: 2}[effectState(effect)?.gravity];
    const previous = adjusted.get(range);
    const next = {};
    for (const key of ["value", "long"]) {
        if (!Number.isFinite(range[key])) continue;
        const prior = previous?.[key];
        const base = prior?.result === range[key] ? prior.base : range[key];
        range[key] = base * (factor || 1);
        next[key] = {base, result: range[key]};
    }
    adjusted.set(range, next);
}

export function lightData(data, settings) {
    if (!layerEnabled(settings, "dim") || data.negative) return data;
    const result = {...data};
    for (const key of ["bright", "dim"]) {
        if (Number.isFinite(data[key])) result[key] = data[key] / 2;
    }
    return result;
}

function wrap(kind, field, method, handler) {
    const prototype = CONFIG[kind]?.[field]?.prototype;
    const original = prototype?.[method];
    if (typeof original !== "function") return;
    if (game.modules.get("lib-wrapper")?.active && globalThis.libWrapper) {
        libWrapper.register(C.ID, 'CONFIG.' + kind + '.' + field + '.prototype.' + method, handler, "WRAPPER");
    } else {
        prototype[method] = function(...args) {
            return handler.call(this, original.bind(this), ...args);
        };
    }
}

export function registerPhysics() {
    wrap("Item", "documentClass", "prepareFinalAttributes", function(wrapped, ...args) {
        prepareRange(this);
        return wrapped(...args);
    });
    for (const kind of ["Token", "AmbientLight"]) {
        wrap(kind, "objectClass", "_getLightSourceData", function(wrapped, ...args) {
            return lightData(wrapped(...args), planarSettings(this.document.parent));
        });
    }
    const refresh = () => {
        if (globalThis.canvas?.ready) canvas.perception?.update({initializeLightSources: true});
    };
    Hooks.on(rulesChanged, refresh);
    Hooks.on("updateScene", (scene, changes) => {
        if (scene.id === viewedScene()?.id && (changes.flags?.[C.ID]?.planarEffects || "active" in changes)) refresh();
    });
}
