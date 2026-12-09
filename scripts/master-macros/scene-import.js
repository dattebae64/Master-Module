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

async function createSceneFromImages(name, images) {
    const Scene = CONFIG.Scene.documentClass;
    const [background, ...overlays] = images;
    const levelId = foundry.utils.randomID();
    const stageIds = overlays.map(() => foundry.utils.randomID());
    const {width, height} = background;
    const data = {
        name, width, height, padding: overlays.length ? 0.1 : 0,
        initialLevel: levelId,
        levels: [{
            _id: levelId, name: label("baseLevel"), background: {src: background.src},
            flags: {[C.ID]: {[STAGE_TILES_FLAG]: stageIds}}
        }]
    };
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
    static #openApp;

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

    static async open() {
        if (!canCreateScene()) {
            ui.notifications.warn(localize("masterMacros.noScenePermission"));
            return;
        }
        const app = this.#openApp ??= new this();
        await app.render({force: true});
        app.bringToFront();
    }

    async _prepareContext() {
        const [background, ...tiles] = this.images;
        return {
            folder: this.folder && (this.folder.path || "/"),
            background, tiles, sceneName: this.sceneName, busy: this.busy, status: this.status,
            canSubmit: !this.busy && Boolean(this.sceneName.trim())
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        this.element.querySelector('[name="sceneName"]')?.addEventListener("input", event => {
            this.sceneName = event.target.value;
            this.element.querySelector('[data-action="createScene"]').disabled = this.busy || !this.sceneName.trim();
        });
    }

    _onClose(options) {
        this.importCancelled = true;
        if (this.picker?.rendered) this.picker.close().catch(reportError);
        if (SceneImportApp.#openApp === this) SceneImportApp.#openApp = undefined;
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
        const name = this.sceneName.trim();
        if (this.busy || this.importCancelled || !this.images.length || !name || !canCreateScene()) return;
        const [background, ...overlays] = this.images;
        this.busy = true;
        this.status = label("creating");
        let scene;
        try {
            await this.render();
            let dimensions;
            try {
                dimensions = await imageDimensions(background.src);
            } catch (error) {
                if (!this.importCancelled) {
                    reportError(error);
                    this.status = format("imageFailed", {file: background.name});
                }
                return;
            }
            if (this.importCancelled || !canCreateScene()) return;
            scene = await createSceneFromImages(name, [{...background, ...dimensions}, ...overlays]);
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
