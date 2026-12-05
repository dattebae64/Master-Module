import {Constants as C, localize} from "../requests/constants.js";

export const STAGE_TILES_FLAG = "sceneStageTiles";
export const STAGE_BACKGROUND_FLAG = "sceneStageBackground";

const label = key => localize(`masterMacros.sceneImport.${key}`);
const gap = 8;
const minimumGutter = 56;
const switching = new WeakSet();
let panel;
let signature;
let positionFrame;

function getStages(board) {
    if (!board?.ready || game.user.role !== CONST.USER_ROLES.GAMEMASTER
        || !board.scene?.canUserModify(game.user, "update")) return [];
    const ids = board.level?.getFlag(C.ID, STAGE_TILES_FLAG);
    if (!Array.isArray(ids)) return [];
    return ids.flatMap((id, index) => {
        const tile = board.scene.tiles.get(id);
        return tile?.levels.has(board.level.id) ? [{tile, number: index + 2}] : [];
    });
}

export function stageTileBounds({x, y, width, height}) {
    // Foundry v14 positions tiles by their center with the default texture anchor.
    return {x: Math.round(x + width / 2), y: Math.round(y + height / 2), width, height};
}

async function prepareStages(board, stages) {
    const {scene, level} = board;
    const bounds = stageTileBounds(board.dimensions.sceneRect);
    const updates = stages.flatMap(({tile}) => {
        const changes = {...bounds, hidden: true, alpha: 0};
        return Object.keys(changes).some(key => tile[key] !== changes[key]) ? [{_id: tile.id, ...changes}] : [];
    });

    if (level.getFlag(C.ID, STAGE_BACKGROUND_FLAG) === undefined) {
        const original = level.background.src;
        const visible = stages.filter(({tile}) => !tile.hidden);
        const selected = visible.length === 1 ? visible[0].tile.texture.src ?? original : original;
        // Save the original and the selected image before hiding the old overlays.
        await level.update({[`flags.${C.ID}.${STAGE_BACKGROUND_FLAG}`]: original, "background.src": selected});
        if (level.getFlag(C.ID, STAGE_BACKGROUND_FLAG) === undefined) {
            throw new Error("Foundry did not save the original stage background");
        }
    }

    if (updates.length) {
        await scene.updateEmbeddedDocuments("Tile", updates);
        if (updates.some(({_id}) => !scene.tiles.get(_id)?.hidden || scene.tiles.get(_id)?.alpha !== 0)) {
            throw new Error("Foundry did not hide the stage tiles");
        }
    }
}

function removePanel() {
    panel?.remove();
    panel = undefined;
    signature = undefined;
    if (positionFrame !== undefined) window.cancelAnimationFrame(positionFrame);
    positionFrame = undefined;
}

function positionPanel(board) {
    const map = board.dimensions?.sceneRect;
    if (!map || !panel) return;
    if (game.user.role !== CONST.USER_ROLES.GAMEMASTER) {
        removePanel();
        return;
    }
    const start = board.clientCoordinatesFromCanvas({x: map.x, y: map.y});
    const end = board.clientCoordinatesFromCanvas({x: map.right, y: map.bottom});
    const viewport = board.app?.view?.getBoundingClientRect();
    const sidebar = ui.sidebar?.element?.getBoundingClientRect();
    const sidebarEdge = sidebar?.width && sidebar.left > window.innerWidth / 2 ? sidebar.left : window.innerWidth;
    const left = Math.max(0, viewport?.left ?? 0) + gap;
    const top = Math.max(0, viewport?.top ?? 0) + gap;
    const right = Math.min(sidebarEdge, viewport?.right ?? window.innerWidth) - gap;
    const bottom = Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight) - gap;

    // Keep the controls outside the map, even when panning or zooming.
    const edge = [
        ["right", right - end.x],
        ["top", start.y - top],
        ["bottom", bottom - end.y],
        ["left", start.x - left]
    ].find(([, room]) => room >= minimumGutter)?.[0];
    panel.hidden = !edge || end.x <= left || start.x >= right || end.y <= top || start.y >= bottom;
    if (panel.hidden) return;

    panel.dataset.orientation = edge === "top" || edge === "bottom" ? "horizontal" : "vertical";
    panel.style.maxWidth = `${right - left}px`;
    panel.style.maxHeight = `${bottom - top}px`;
    const {offsetWidth: width, offsetHeight: height} = panel;
    const x = edge === "right" ? end.x + gap : edge === "left" ? start.x - gap - width
        : Math.min(right - width, Math.max(left, start.x));
    const y = edge === "bottom" ? end.y + gap : edge === "top" ? start.y - gap - height
        : Math.min(bottom - height, Math.max(top, start.y));
    panel.style.left = `${Math.round(x)}px`;
    panel.style.top = `${Math.round(y)}px`;
}

function schedulePosition(board = globalThis.canvas) {
    if (!panel || !board?.ready || positionFrame !== undefined) return;
    positionFrame = window.requestAnimationFrame(() => {
        positionFrame = undefined;
        if (board === globalThis.canvas && board.ready) positionPanel(board);
    });
}

async function updateStages(number) {
    const board = globalThis.canvas;
    const stages = getStages(board);
    if (!stages.length) return;
    const {scene, level} = board;
    const stage = stages.find(entry => entry.number === number);
    if (number !== undefined && number !== 1 && !stage) return;
    if (switching.has(scene)) return;

    switching.add(scene);
    panel?.setAttribute("aria-busy", "true");
    try {
        await prepareStages(board, stages);
        if (number === undefined || board.scene !== scene || board.level !== level) return;
        const src = stage ? stage.tile.texture.src : level.getFlag(C.ID, STAGE_BACKGROUND_FLAG);
        if (src !== undefined && src !== level.background.src) {
            await level.update({"background.src": src});
            if (level.background.src !== src) throw new Error("Foundry did not apply the requested background");
        }
    } catch (error) {
        console.error(`${C.ID} | Master Macros | Scene Stages`, error);
        ui.notifications.warn(label("switchFailed"));
    } finally {
        switching.delete(scene);
        if (board.scene === scene && board.ready) refreshPanel(board);
    }
}

function refreshPanel(board = globalThis.canvas) {
    const stages = getStages(board);
    if (!stages.length) {
        removePanel();
        return;
    }
    if (!panel?.isConnected) {
        panel = document.createElement("div");
        panel.className = "mm-stage-switcher";
        panel.setAttribute("role", "group");
        panel.setAttribute("aria-label", label("stageButtons"));
        panel.hidden = true;
        panel.addEventListener("click", event => {
            const button = event.target.closest("button[data-stage]");
            if (button) void updateStages(Number(button.dataset.stage));
        });
        (document.getElementById("interface") ?? document.body).append(panel);
        signature = undefined;
    }

    const entries = [{number: 1, name: label("background")}, ...stages.map(({tile, number}) => ({number, name: tile.name}))];
    const nextSignature = JSON.stringify(entries);
    if (signature !== nextSignature) {
        signature = nextSignature;
        panel.replaceChildren(...entries.map(({number, name}) => {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.stage = String(number);
            button.textContent = String(number);
            button.title = game.i18n.format(`${C.ID}.masterMacros.sceneImport.stageButton`, {number, name});
            button.setAttribute("aria-label", button.title);
            return button;
        }));
    }
    const original = board.level.getFlag(C.ID, STAGE_BACKGROUND_FLAG);
    const background = board.level.background.src;
    const selected = original === background ? 1
        : stages.find(({tile}) => tile.texture.src === background)?.number;
    for (const button of panel.children) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.stage) === selected));
    }
    panel.setAttribute("aria-busy", String(switching.has(board.scene)));
    schedulePosition(board);
}

Hooks.on("canvasReady", () => {
    refreshPanel();
    void updateStages();
});
Hooks.on("canvasTearDown", removePanel);
Hooks.on("canvasPan", schedulePosition);
Hooks.on("collapseSidebar", () => schedulePosition());
Hooks.on("updateUser", user => {
    if (user.id === game.user.id) refreshPanel();
});
Hooks.once("ready", () => window.addEventListener("resize", () => schedulePosition()));

for (const hook of ["createTile", "updateTile", "deleteTile", "updateLevel"]) {
    Hooks.on(hook, document => {
        if (document.parent === globalThis.canvas?.scene) refreshPanel();
    });
}
