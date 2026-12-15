import {label, planarSettings, rulesChanged} from "./state.js";

export function registerPlayerLaws() {
    const refresh = () => {
        const previous = document.getElementById("master-planar-laws");
        const list = document.getElementById("players") ?? document.querySelector("#players-active, #players-inactive");
        if (!list || game.user.isGM || !planarSettings().showLaws) {
            previous?.remove();
            return;
        }
        if (previous?.nextElementSibling === list) return;
        const panel = previous ?? document.createElement("details");
        if (!previous) {
            panel.id = "master-planar-laws";
            panel.className = "ui-control";
            const summary = document.createElement("summary");
            summary.textContent = label("atlas.laws");
            const status = document.createElement("div");
            status.textContent = label("atlas.soon");
            panel.append(summary, status);
        }
        list.before(panel);
    };
    for (const hook of ["ready", "canvasReady", "renderPlayers", "renderPlayerList", "updateScene", rulesChanged]) {
        Hooks.on(hook, refresh);
    }
    Hooks.on("canvasTearDown", () => document.getElementById("master-planar-laws")?.remove());
}
