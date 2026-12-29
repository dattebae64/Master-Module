import {label, activeSettings, rulesChanged} from "./state.js";
import {atlasContext} from "./atlas.js";
import {layerContext} from "./layers.js";

export function registerPlayerLaws() {
    if (game.user.isGM) return;
    const refresh = () => {
        const previous = document.getElementById("master-planar-laws");
        const list = document.getElementById("players") ?? document.querySelector("#players-active, #players-inactive");
        const state = activeSettings();
        const atlas = state.showLaws && atlasContext(state.outerPlane,state);
        if (!list || !atlas) {
            previous?.remove();
            return;
        }
        const panel = previous ?? document.createElement("details");
        panel.id = "master-planar-laws";
        panel.className = "ui-control";
        const summary = document.createElement("summary");
        summary.textContent = label("atlas.laws");
        panel.replaceChildren(summary);
        const layer = layerContext(state.outerPlane,state);
        const lines = [label("atlas.names."+state.outerPlane), layer.current?.title,
            ...atlas.traits.map(t => [t.name,t.icon==="arrow-down-long" ? atlas.applied : t.value].join(" · ")),
            ...layer.rules.filter(r=>r.enabled).map(r=>r.title)];
        for (const line of lines.filter(Boolean)) {
            const row = document.createElement("div");
            row.textContent = line;
            panel.append(row);
        }
        if (panel.nextElementSibling!==list) list.before(panel);
    };
    for (const hook of ["ready", "canvasReady", "renderPlayers", "renderPlayerList", rulesChanged]) Hooks.on(hook,refresh);
    Hooks.on("updateScene",(_scene,changes)=>{
        if ("active" in changes || changes.flags?.["master-module"]?.planarEffects) refresh();
    });
    Hooks.on("canvasTearDown", () => document.getElementById("master-planar-laws")?.remove());
}
