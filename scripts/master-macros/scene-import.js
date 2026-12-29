import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {stageTileBounds, STAGE_TILES_FLAG} from "./scene-stages.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const prefix = `${C.ID}.masterMacros.sceneImport`;
const label = key => localize(`masterMacros.sceneImport.${key}`);
const format = (key, values) => game.i18n.format(`${prefix}.${key}`, values);

export function canCreateScene() {
    return CONFIG.Scene.documentClass.canUserCreate(game.user);
}

function reportError(error) {
    console.error(`${C.ID} | Master Macros | Scene Import`, error);
}

function pathName(path) {
    const name = path.split(/[?#]/, 1)[0].replace(/\/+$/, "").split("/").at(-1);
    try { return decodeURIComponent(name); }
    catch { return name; }
}

function folderImages(files) {
    const collator = new Intl.Collator(game.i18n.lang, {numeric: true, sensitivity: "base"});
    return [...new Set(files)].map(src => ({src, name: pathName(src)}))
        .filter(({name}) => {
            const extension = name.match(/\.([^.]+)$/)?.[1].toLowerCase();
            return extension && Object.hasOwn(CONST.IMAGE_FILE_EXTENSIONS, extension);
        })
        .sort((a, b) => collator.compare(a.name, b.name) || a.src.localeCompare(b.src));
}

async function imageDimensions(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const {naturalWidth: width, naturalHeight: height} = image;
    if (!width || !height) throw new Error("Image has no dimensions");
    return {width, height};
}

function sceneData(name, {src, width, height}, padding = 0) {
    const levelId = foundry.utils.randomID();
    return {
        name, width, height, padding, initialLevel: levelId,
        levels: [{_id: levelId, name: label("baseLevel"), background: {src}}]
    };
}

async function createSceneFromImages(name, images) {
    const Scene = CONFIG.Scene.documentClass;
    const [background, ...overlays] = images;
    const stageIds = overlays.map(() => foundry.utils.randomID());
    const data = sceneData(name, background, overlays.length ? 0.1 : 0);
    const {width, height, initialLevel: levelId} = data;
    data.levels[0].flags = {[C.ID]: {[STAGE_TILES_FLAG]: stageIds}};
    // Foundry computes the playable area's origin from the canvas and grid dimensions.
    const {sceneX, sceneY} = new Scene(structuredClone(data)).getDimensions();
    const bounds = stageTileBounds({x: sceneX, y: sceneY, width, height});
    const tiles = overlays.map(({name, src}, index) => ({
        _id: stageIds[index], name, texture: {src, fit: "fill"}, ...bounds, levels: [levelId],
        sort: (index + 1) * CONST.SORT_INTEGER_DENSITY, hidden: true, alpha: 0
    }));
    return Scene.create({...data, tiles}, {keepEmbeddedIds: true});
}

export class SceneImportApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #openApps = new Map();

    static DEFAULT_OPTIONS = {
        id: "master-module-scene-import",
        classes: ["master-macros"],
        position: {width: 540, height: "auto"},
        window: {title: `${prefix}.title`, icon: "fa-solid fa-layer-group", resizable: true},
        actions: {
            chooseFolder: SceneImportApp.chooseFolder,
            createScene: SceneImportApp.createScene
        }
    };

    static PARTS = {
        body: {template: `${ROOT}/templates/master-macros-scene-import.hbs`, scrollable: [".mm-image-list"]}
    };

    folder = null;
    images = [];
    sceneName = "";
    busy = false;
    importCancelled = false;
    status = "";
    picker = null;
    separateScenes = false;

    static async open() {
        if (!canCreateScene()) {
            ui.notifications.warn(localize("masterMacros.noScenePermission"));
            return;
        }
        const app = SceneImportApp.#openApps.get(this) ?? new this();
        SceneImportApp.#openApps.set(this, app);
        await app.render({force: true});
        app.bringToFront();
    }

    async _prepareContext() {
        const [background, ...tiles] = this.images;
        return {
            folder: this.folder && (this.folder.path || "/"),
            background, tiles, sceneName: this.sceneName, busy: this.busy, status: this.status,
            separateScenes: this.separateScenes, images: this.images.map(image=>({...image,checked:!this.excluded?.has(image.src)})),
            count:this.images.filter(image=>!this.excluded?.has(image.src)).length,
            canSubmit: !this.busy && Boolean(this.images.length && (this.separateScenes || this.sceneName.trim()))
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        for (const field of this.element.querySelectorAll("[data-image-index]")) {
            field.addEventListener("change",()=>{
                const src = this.images[Number(field.dataset.imageIndex)].src;
                if (field.checked) this.excluded.delete(src);
                else this.excluded.add(src);
                const count=this.images.filter(image=>!this.excluded.has(image.src)).length;
                this.element.querySelector("[data-batch-count]").textContent=count;
                this.element.querySelector('[data-action="createScene"]').disabled=this.busy || !count;
            });
        }
        this.element.querySelector('[name="sceneName"]')?.addEventListener("input", event => {
            this.sceneName = event.target.value;
            this.element.querySelector('[data-action="createScene"]').disabled = this.busy || !this.sceneName.trim();
        });
    }

    _onClose(options) {
        this.importCancelled = true;
        if (this.picker?.rendered) this.picker.close().catch(reportError);
        if (SceneImportApp.#openApps.get(this.constructor) === this) SceneImportApp.#openApps.delete(this.constructor);
        super._onClose(options);
    }

    static async chooseFolder() {
        if (this.busy || !canCreateScene()) return;
        if (this.picker?.rendered) return this.picker.bringToFront();
        const FilePicker = foundry.applications.apps.FilePicker.implementation;
        this.picker = new FilePicker({
            type: "folder",
            current: this.folder?.path ?? "",
            activeSource: this.folder?.source ?? "data",
            allowUpload: false,
            callback: (path, picker) => this.loadFolder(path, picker).catch(reportError)
        });
        try {
            await this.picker.render({force: true});
        } catch (error) {
            reportError(error);
            ui.notifications.error(label("browseFailed"));
        }
    }

    async loadFolder(path, picker) {
        if (!this.rendered || this.busy) return;
        const source = picker.activeSource;
        const s3 = source === "s3" ? picker.sources.s3 : undefined;
        this.folder = {path, source};
        this.images = [];
        this.busy = true;
        this.status = label("loading");
        try {
            await this.render();
            const FilePicker = foundry.applications.apps.FilePicker.implementation;
            const {files} = await FilePicker.browse(source, s3?.target ?? path, s3 ? {bucket: s3.bucket} : {});
            this.excluded?.clear();
            this.images = folderImages(files);
            this.sceneName = pathName(path).trim() || label("title");
            this.status = this.images.length ? "" : label("noImages");
        } catch (error) {
            reportError(error);
            this.status = label("browseFailed");
        } finally {
            this.busy = false;
            if (this.rendered) await this.render();
        }
    }

    static async createScene() {
        if (this.separateScenes) return this.createScenes();
        const name = this.sceneName.trim();
        if (this.busy || this.importCancelled || !this.images.length || !name || !canCreateScene()) return;
        const [background, ...overlays] = this.images;
        this.busy = true;
        this.status = label("creating");
        let scene;
        try {
            await this.render();
            const checked = [];
            for (const image of [background, ...overlays]) {
                if (this.importCancelled || !canCreateScene()) return;
                try {
                    checked.push({...image, ...await imageDimensions(image.src)});
                } catch (error) {
                    if (!this.importCancelled) {
                        reportError(error);
                        this.status = format("imageFailed", {file: image.name});
                    }
                    return;
                }
            }
            if (this.importCancelled || !canCreateScene()) return;
            scene = await createSceneFromImages(name, checked);
            if (!scene) throw new Error("Foundry did not create the scene");
        } catch (error) {
            reportError(error);
            this.status = label("createFailed");
        } finally {
            this.busy = false;
            if (!scene && this.rendered) await this.render();
        }

        if (!scene || this.importCancelled) return;
        this.images = [];
        ui.notifications.info(format("created", {count: overlays.length}));
        if (this.rendered) await this.close().catch(reportError);
        try {
            await scene.view({activeLayer: "tokens"});
        } catch (error) {
            reportError(error);
            ui.notifications.warn(label("viewFailed"));
        }
    }
}

export class BatchSceneImportApp extends SceneImportApp {
    static DEFAULT_OPTIONS = {
        ...SceneImportApp.DEFAULT_OPTIONS,
        id: "master-module-batch-scene-import",
        window: {title: `${prefix}.batchTitle`, icon: "fa-solid fa-images", resizable: true}
    };

    separateScenes = true;
    excluded = new Set();

    async createScenes() {
        if (this.busy || this.importCancelled || !this.images.some(image=>!this.excluded.has(image.src)) || !canCreateScene()) return;
        this.busy = true;
        this.status = label("batchCreating");
        const entries = [];
        let submitted = false;
        let createdIds = new Set();
        try {
            await this.render();
            for (const image of this.images) {
                if (this.excluded.has(image.src)) continue;
                if (this.importCancelled) return;
                let dimensions;
                try {
                    dimensions = await imageDimensions(image.src);
                } catch (error) {
                    reportError(error);
                    this.status = format("imageFailed", {file: image.name});
                    return;
                }
                const name = image.name.replace(/\.[^.]+$/, "").trim() || image.name;
                entries.push({image, data: {_id: foundry.utils.randomID(), ...sceneData(name, {...image, ...dimensions})}});
            }
            if (this.importCancelled) return;
            if (!canCreateScene()) {
                this.status = localize("masterMacros.noScenePermission");
                return;
            }
            submitted = true;
            const created = await CONFIG.Scene.documentClass.createDocuments(entries.map(({data}) => data), {
                keepId: true, keepEmbeddedIds: true
            });
            createdIds = new Set(created?.map(scene => scene.id));
        } catch (error) {
            reportError(error);
            this.status = label("batchFailed");
        } finally {
            this.busy = false;
            if (submitted) {
                const remaining = entries.filter(({data}) => !createdIds.has(data._id) && !game.scenes?.has(data._id));
                const count = entries.length - remaining.length;
                this.images = remaining.map(({image}) => image);
                if (count === entries.length) {
                    ui.notifications.info(format("batchCreated", {count}));
                    if (this.rendered) await this.close().catch(reportError);
                } else {
                    this.status = count ? format("batchPartial", {count, remaining: remaining.length}) : label("batchFailed");
                }
            }
            if (this.rendered) await this.render();
        }
    }
}
