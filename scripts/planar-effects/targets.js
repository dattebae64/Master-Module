import {canEditScene, label, planarSettings, setSceneEffects, viewedScene} from "./state.js";

// A linked sheet is one creature, while each synthetic actor has a distinct token UUID.
export function affected(state, actor) {
    if (!["only", "except"].includes(state?.targetMode)) return true;
    if (!actor?.uuid) return false;
    const listed = state.targetIds?.includes(actor.uuid) ?? false;
    return state.targetMode === "only" ? listed : !listed;
}

export function accepts(scene, actor) {
    return !scene?.getFlag || affected(planarSettings(scene), actor);
}

function creatures(scene) {
    const rows = new Map();
    for (const token of scene?.tokens ?? []) {
        const actor = token.actor;
        if (!actor?.uuid || !["character", "npc"].includes(actor.type) || rows.has(actor.uuid)) continue;
        rows.set(actor.uuid, {uuid: actor.uuid, name: token.name || actor.name, image: actor.img});
    }
    return rows;
}

function selection(rows) {
    const controlled = globalThis.canvas?.tokens?.controlled ?? [];
    return [...new Set(controlled.map(t => t.actor?.uuid).filter(uuid => rows.has(uuid)))];
}

export function targetContext(scene, state) {
    const rows = creatures(scene);
    const mode = state.targetMode ?? (state.outerPlane ? "all" : "only");
    const ids = state.targetMode ? state.targetIds : selection(rows);
    const list = [...rows.values()].map(row => ({
        ...row, included: affected({targetMode: mode, targetIds: ids}, row)
    }));
    return {mode: label("targets." + mode), list, count: list.filter(row => row.included).length};
}

export function initialTargets(scene, state) {
    if (state.targetMode || state.outerPlane) return {};
    return {targetMode: "only", targetIds: selection(creatures(scene))};
}

export async function changeTargets(action, uuid) {
    const scene = viewedScene();
    if (!canEditScene(scene)) return;
    const rows = creatures(scene);
    const state = planarSettings(scene);
    let {targetMode, targetIds} = {...initialTargets(scene, state), ...state};
    const ids = new Set(targetIds);
    if (action === "toggle") {
        if (!rows.has(uuid)) return;
        if (targetMode !== "only") targetMode = "except";
        if (ids.has(uuid)) ids.delete(uuid);
        else ids.add(uuid);
    } else if (action === "all" || action === "none") {
        targetMode = action === "all" ? "all" : "only";
        ids.clear();
    } else if (action === "only" || action === "except") {
        const selected = selection(rows);
        if (!selected.length) return ui.notifications.warn(label("atlas.select"));
        if (action === "only" || targetMode !== "except") ids.clear();
        targetMode = action;
        for (const id of selected) ids.add(id);
    } else return;
    if (targetMode === "except" && !ids.size) targetMode = "all";
    await setSceneEffects(scene, {targetMode, targetIds: [...ids]});
}
