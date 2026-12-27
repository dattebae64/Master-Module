import {Constants as C, localize} from "../requests/constants.js";

const label = key => localize("masterMacros.snapshot." + key);
const format = (key, values) => game.i18n.format(C.ID + ".masterMacros.snapshot." + key, values);
let capturing = false;

// Work in scene coordinates, including padding. For a drag ending exactly on
// a grid line, take the cell on the inside of that edge in either direction.
export function snapshotBounds(grid, sceneRect, start, end) {
    const {x, y, width, height} = sceneRect;
    const clampX = v => Math.min(x + width, Math.max(x, v));
    const clampY = v => Math.min(y + height, Math.max(y, v));
    let left = clampX(Math.min(start.x, end.x)), right = clampX(Math.max(start.x, end.x));
    let top = clampY(Math.min(start.y, end.y)), bottom = clampY(Math.max(start.y, end.y));
    if (!grid.isGridless) {
        const dx = Math.min(0.01, (right - left) / 2), dy = Math.min(0.01, (bottom - top) / 2);
        const vertices = [
            ...grid.getVertices({x: left + dx, y: top + dy}),
            ...grid.getVertices({x: right - dx, y: bottom - dy})
        ];
        left = clampX(Math.min(...vertices.map(p => p.x)));
        right = clampX(Math.max(...vertices.map(p => p.x)));
        top = clampY(Math.min(...vertices.map(p => p.y)));
        bottom = clampY(Math.max(...vertices.map(p => p.y)));
    }
    const bounds = {x: Math.round(left), y: Math.round(top),
        width: Math.round(right) - Math.round(left), height: Math.round(bottom) - Math.round(top)};
    return bounds.width > 0 && bounds.height > 0 ? bounds : null;
}

function selectArea(board, signal) {
    const overlay = document.createElement("div");
    overlay.className = "mm-snapshot";
    const frame = document.createElement("div");
    frame.hidden = true;
    const hint = document.createElement("div");
    hint.setAttribute("role", "status");
    hint.textContent = label("instructions");
    overlay.append(frame, hint);
    document.body.append(overlay);
    const events = new AbortController();
    const options = {signal: events.signal};
    return new Promise((resolve, reject) => {
        let start, pointer;
        const cancel = () => resolve(null);
        const point = event => board.canvasCoordinatesFromClient({x: event.clientX, y: event.clientY});
        const draw = event => {
            const end = point(event);
            const rect = board.dimensions.sceneRect;
            if (!start && !rect.contains(end.x, end.y)) {
                frame.hidden = true;
                hint.textContent = label("instructions");
                return null;
            }
            const bounds = snapshotBounds(board.grid, rect, start ?? end, end);
            frame.hidden = !bounds;
            if (!bounds) return null;
            const {x, y, width, height} = bounds;
            const a = board.clientCoordinatesFromCanvas({x, y});
            const b = board.clientCoordinatesFromCanvas({x: x + width, y: y + height});
            Object.assign(frame.style, {left: a.x + "px", top: a.y + "px",
                width: b.x - a.x + "px", height: b.y - a.y + "px"});
            const grid = board.grid;
            const size = grid.isSquare && !(width % grid.sizeX || height % grid.sizeY)
                ? format("cells", {width: width / grid.sizeX, height: height / grid.sizeY})
                : width + " × " + height + " px";
            hint.textContent = size + " · " + label("instructions");
            return bounds;
        };
        const handle = event => {
            if (pointer !== undefined && event.pointerId !== pointer) return;
            try {
                if (event.type === "pointerdown") {
                    if (event.button !== 0) return;
                    const p = point(event);
                    if (!board.dimensions.sceneRect.contains(p.x, p.y)) return;
                    start = p;
                    pointer = event.pointerId;
                    overlay.setPointerCapture(pointer);
                }
                const bounds = draw(event);
                if (event.type === "pointerup" && start && event.button === 0) resolve(bounds);
            } catch (error) { reject(error); }
        };
        for (const type of ["pointerdown", "pointermove", "pointerup"]) overlay.addEventListener(type, handle, options);
        overlay.addEventListener("pointercancel", cancel, options);
        overlay.addEventListener("contextmenu", event => { event.preventDefault(); cancel(); }, options);
        window.addEventListener("blur", cancel, options);
        window.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopImmediatePropagation();
            cancel();
        }, {...options, capture: true});
        signal.addEventListener("abort", cancel, options);
    }).finally(() => {
        events.abort();
        overlay.remove();
    });
}

// A saved tile must fit in a single texture when Foundry loads it back.
// Limit temporary GPU/readback buffers, not the resolution of the artwork.
export function snapshotSize({width, height}, textureLimit = Infinity) {
    if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= textureLimit)) return null;
    return {width, height};
}

function mapBackground(board) {
    // Compositing a partially transparent snapshot over its original a second
    // time changes its brightness. Use the same base as the primary map pass.
    const clear = board.primary.clearColor;
    if (clear?.[3] === 1) return Array.from(clear);
    const color = board.level.backgroundColor ?? board.scene.backgroundColor;
    if (color != null) return typeof color === "string" ? color : Number(color);
    return 0x000000;
}

function renderPixels(renderer, map, bounds, background) {
    const {x, y, width, height} = bounds;
    const image = document.createElement("canvas");
    image.width = width;
    image.height = height;
    const context = image.getContext("2d", {alpha: false, colorSpace: "srgb"});
    if (!context) throw new Error("Cannot allocate the full-size snapshot");
    // All blocks share one 1:1 scene-to-image transform, regardless of camera zoom or DPR.
    const block = 2048;
    const target = PIXI.RenderTexture.create({
        width: Math.min(block, width), height: Math.min(block, height), resolution: 1
    });
    try {
        target.baseTexture.clearColor = background;
        for (let dy = 0; dy < height; dy += block) {
            for (let dx = 0; dx < width; dx += block) {
                map.position.set(-x - dx, -y - dy);
                renderer.render(map, {renderTexture: target, clear: true});
                const frame = new PIXI.Rectangle(0, 0, Math.min(block, width - dx), Math.min(block, height - dy));
                const pixels = renderer.extract.pixels(target, frame);
                const rgba = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
                context.putImageData(new ImageData(rgba, frame.width, frame.height), dx, dy);
            }
        }
        return image;
    } finally {
        target.destroy(true);
    }
}

function visibleTile(doc, level) {
    return !doc.hidden && (!doc.levels.size || doc.levels.has(level.id));
}

// Only copy map artwork. Rendering the entire GM stage can expose hidden
// creatures, selection outlines and UI, and would bake the grid into the tile.
export function renderMap(board, bounds) {
    const {primary, app: {renderer}} = board;
    const artwork = new Set([primary.background, primary.foreground, ...primary.levelTextures]);
    for (const tile of board.tiles.placeables) {
        if (visibleTile(tile.document, board.level)) artwork.add(tile.mesh);
    }
    const map = new PIXI.Container();
    try {
        // Preserve the canvas draw order, anchors, crop, mirror and rotation.
        // The primary group's children use scene coordinates, before pan/zoom.
        for (const mesh of primary.children) {
            if (!artwork.has(mesh) || !mesh.visible || !mesh.renderable || !mesh.texture?.valid || !mesh.alpha) continue;
            const sprite = new PIXI.Sprite(mesh.texture);
            sprite.anchor.copyFrom(mesh.anchor);
            sprite.transform.setFromMatrix(mesh.localTransform);
            sprite.alpha = mesh.alpha;
            sprite.tint = mesh.tint;
            sprite.blendMode = mesh.blendMode ?? mesh.state?.blendMode ?? PIXI.BLEND_MODES.NORMAL;
            map.addChild(sprite);
        }
        if (!map.children.length) throw new Error("No visible map textures");
        return renderPixels(renderer, map, bounds, mapBackground(board));
    } finally {
        map.destroy({children: true, texture: false, baseTexture: false});
    }
}

export function snapshotDirectory(world) {
    const clean = value => Array.from((value ?? "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, "_")
        .replace(/\s+/gu, " ")).slice(0, 60).join("").replace(/^[. ]+|[. ]+$/g, "");
    let folder = clean(world.title) || clean(world.id) || "world";
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(folder)) folder = "_" + folder;
    return "assets/" + C.ID + "/" + folder;
}

async function ensureDirectory(picker, directory) {
    let path = "";
    for (const part of directory.split("/")) {
        path = path ? path + "/" + part : part;
        try {
            await picker.browse("data", path);
        } catch {
            try { await picker.createDirectory("data", path); }
            catch (error) {
                // A second GM may have created the same directory in the meantime.
                try { await picker.browse("data", path); }
                catch { throw error; }
            }
        }
    }
}

function allowed(scene) {
    return game.user.isGM && scene.canUserModify(game.user, "update")
        && game.user.can("FILES_UPLOAD") && game.user.can("FILES_BROWSE");
}

export async function captureTile(launcher) {
    if (capturing || !game.user.isGM) return;
    const board = globalThis.canvas;
    if (!board?.ready || !board.scene || !board.level) return ui.notifications.warn(label("noScene"));
    const {scene, level} = board;
    if (!allowed(scene)) return ui.notifications.warn(label("permission"));
    const controller = new AbortController();
    const valid = () => !controller.signal.aborted && board.ready && board.scene === scene
        && board.level?.id === level.id && allowed(scene);
    const hook = Hooks.once("canvasTearDown", () => controller.abort());
    capturing = true;
    let path, created;
    try {
        await launcher.minimize();
        if (!valid()) return;
        const bounds = await selectArea(board, controller.signal);
        if (!bounds || !valid()) return;
        const gl = board.app.renderer.gl;
        const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (!snapshotSize(bounds, limit)) return ui.notifications.warn(format("tooLarge", {limit}));
        const image = renderMap(board, bounds);
        const blob = await new Promise(resolve => image.toBlob(resolve, "image/png"));
        image.width = image.height = 0;
        if (blob?.type !== "image/png" || !blob.size) throw new Error("PNG encoding failed");
        if (!valid()) return;
        const picker = foundry.applications.apps.FilePicker.implementation;
        const directory = snapshotDirectory(game.world);
        await ensureDirectory(picker, directory);
        if (!valid()) return;
        const name = "tile-" + foundry.utils.randomID() + ".png";
        const file = new File([blob], name, {type: blob.type});
        const upload = await picker.upload("data", directory, file, {}, {notify: false});
        if (!upload?.path || upload.error) throw new Error(upload?.error || "No upload path");
        path = upload.path;
        if (!valid()) return;
        const bottom = level.elevation?.bottom;
        const elevation = Number.isFinite(bottom) ? bottom : 0;
        // Don't draw a translucent floor tile twice over its own snapshot.
        let sort = 0;
        for (const {document: doc} of board.tiles.placeables) {
            if (doc.elevation === elevation && visibleTile(doc, level)) sort = Math.max(sort, (doc.sort ?? 0) + 1);
        }
        [created] = await scene.createEmbeddedDocuments("Tile", [{
            ...bounds, alpha: 1, texture: {src: path, anchorX: 0, anchorY: 0, fit: "fill", tint: "#ffffff"},
            levels: [level.id], elevation, sort,
            hidden: false, locked: false
        }]);
        if (created) {
            ui.notifications.info(label("created"));
            if (valid()) {
                board.tiles.activate();
                created.object?.control({releaseOthers: true});
            }
        }
    } catch (error) {
        console.error(C.ID + " | Master Macros | Tile snapshot", error);
        if (!path) ui.notifications.error(label("failed"));
    } finally {
        capturing = false;
        Hooks.off("canvasTearDown", hook);
        if (path && !created) ui.notifications.warn(format("savedOnly", {path}));
        if (!created && launcher.rendered && launcher.minimized) await launcher.maximize();
    }
}
