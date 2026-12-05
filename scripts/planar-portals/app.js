import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {onComponentSetup} from "../module-selector.js";
import {negativeQuasiplanes, positiveQuasiplanes, wheelPositions} from "./wheel.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const prefix = `${C.ID}.planarPortals`;
const label = key => localize(`planarPortals.${key}`);
const icon = "fa-solid fa-door-open";
const volumeKey = "planarPortalsVolume";
const normalize = text => text.normalize("NFKC").toLowerCase().replaceAll("ё", "е");

let catalogue;
let audience = false;
let sharedBusy = false;
let current;
let generation = 0;
let starts = Promise.resolve();
let endTimer;

async function loadCatalogue() {
    catalogue ??= (async () => {
        const response = await fetch(`${ROOT}/assets/planar-portals/planes.json`);
        if (!response.ok) throw new Error(`Catalogue HTTP ${response.status}`);
        const {planes} = await response.json();
        return new Map(planes.map(plane => [plane.id, plane]));
    })().catch(error => {
        catalogue = undefined;
        throw error;
    });
    return catalogue;
}

function report(error) {
    console.error(`${C.ID} | Planar Portals`, error);
    ui.notifications.warn(label("playbackError"));
}

function planeRow(plane) {
    const russian = game.i18n.lang === "ru";
    const name = russian ? plane.nameRu : plane.nameEn;
    const nameKey = `nodeNames.${plane.id}`;
    return {
        ...plane, name, shortName: game.i18n.has(`${prefix}.${nameKey}`) ? label(nameKey) : name,
        legacy: plane.group === "legacy", groupLabel: label(`groups.${plane.group}`),
        iconUrl: /^[a-z0-9-]+$/.test(plane.id) && plane.icon === `assets/planar-portals/icons/${plane.id}.png`
            ? `${ROOT}/${plane.icon}` : "",
        localNote: russian ? plane.noteRu : plane.note,
        search: normalize([plane.nameRu, plane.nameEn, ...plane.aliases].join(" ")),
        source: label(`noteSources.${plane.noteSource}`),
        material: plane.materialRu ? label(`materials.${plane.materialRu}`) : "",
        colors: [["astral", plane.astralPool], ["ethereal", plane.etherealCurtain]].flatMap(([key, color]) =>
            color ? [{label: label(key), name: label(`colors.${color.nameRu}`),
                hex: /^#[0-9a-f]{6}$/i.test(color.hex) ? color.hex : undefined}] : []
        )
    };
}

function sceneRecipients(sceneId) {
    if (!sceneId || globalThis.canvas?.scene?.id !== sceneId) return [];
    return [...game.users.values()].filter(user => user.active && !user.isGM && user.viewedScene === sceneId)
        .map(user => user.id);
}

async function playPlane(plane, volume) {
    if (!game.user.isGM || sharedBusy || !plane || !/^[a-z0-9-]+$/.test(plane.id)
        || !/^assets\/planar-portals\/[a-z0-9-]+--[a-z0-9]+\.ogg$/.test(plane.sound)
        || !plane.sound.startsWith(`assets/planar-portals/${plane.id}--`)) return;

    const sceneId = globalThis.canvas?.scene?.id;
    const shared = audience && sceneRecipients(sceneId).length > 0;
    if (audience && !shared) ui.notifications.info(label("localFallback"));
    sharedBusy = shared;
    const request = ++generation;
    const finish = () => {
        if (request !== generation) return;
        current = undefined;
        sharedBusy = false;
        PlanarPortalsApp.refreshPlayback();
    };
    clearTimeout(endTimer);
    PlanarPortalsApp.refreshPlayback();

    const src = `${ROOT}/${plane.sound}`;
    const helper = foundry.audio.AudioHelper;
    try {
        const previous = current?.sound;
        if (previous?.playing) await previous.stop();
        if (request !== generation) return;
        current = undefined;
        PlanarPortalsApp.refreshPlayback();
        await helper.preloadSound(src);
        const start = starts.then(async () => {
            if (request !== generation || !game.user.isGM) {
                finish();
                return;
            }
            if (current?.sound?.playing) await current.sound.stop();
            if (request !== generation) return;
            const recipients = shared ? sceneRecipients(sceneId) : [];
            if (shared && !recipients.length) {
                sharedBusy = false;
                ui.notifications.info(label("localFallback"));
            }
            const sound = await helper.play({
                src, autoplay: true, loop: false, channel: "interface", volume
            }, recipients.length ? {recipients} : false);
            if (!sound) throw new Error("Foundry did not return a playing sound");
            current = {id: plane.id, sound};
            if (request !== generation) {
                if (sound.playing) await sound.stop();
                return;
            }
            PlanarPortalsApp.refreshPlayback();
            endTimer = setTimeout(finish, Math.ceil(plane.durationSeconds * 1000));
        });
        starts = start.catch(() => {});
        await start;
    } catch (error) {
        if (request !== generation) return;
        finish();
        report(error);
    }
}

class PlanarPortalsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #app;
    static DEFAULT_OPTIONS = {
        id: "master-module-planar-portals", classes: ["planar-portals"], position: {width: 1020, height: "auto"},
        window: {title: `${prefix}.title`, icon, resizable: true},
        actions: {play: PlanarPortalsApp.play, replay: PlanarPortalsApp.replay}
    };
    static PARTS = {
        body: {template: `${ROOT}/templates/planar-portals.hbs`, scrollable: [".pp-content"]}
    };

    selectedId = "material";
    query = "";
    showLegacy = false;

    static refreshPlayback() {
        const root = this.#app?.element;
        if (!root?.isConnected) return;
        const buttons = [...root.querySelectorAll("[data-plane]")];
        for (const button of [...buttons, root.querySelector('[data-action="replay"]')].filter(Boolean)) {
            button.setAttribute("aria-disabled", String(sharedBusy));
        }
        for (const button of buttons) button.classList.toggle("pp-playing", current?.id === button.dataset.plane);
        const status = root.querySelector(".pp-status");
        const active = buttons.find(button => button.dataset.plane === current?.id);
        if (status) status.textContent = active
            ? game.i18n.format(`${prefix}.playing`, {name: active.dataset.name})
            : sharedBusy ? label("preparing") : "";
    }

    async render(...args) {
        if (!game.user.isGM) return this;
        const app = PlanarPortalsApp.#app ??= this;
        if (app === this) return super.render(...args);
        await app.render(...args);
        app.bringToFront();
        return app;
    }

    _onClose(options) {
        if (PlanarPortalsApp.#app === this) PlanarPortalsApp.#app = undefined;
        super._onClose(options);
    }

    async _prepareContext() {
        try {
            const planes = this.planes = await loadCatalogue();
            const rows = new Map([...planes.values()].map(plane => [plane.id, planeRow(plane)]));
            const at = id => rows.get(id);
            return {
                audience, volume: game.settings.get(C.ID, volumeKey),
                query: this.query, showLegacy: this.showLegacy,
                wheel: wheelPositions.map(({id, x, y}) => ({...at(id), x, y})),
                positive: [at("positive"), ...positiveQuasiplanes.map(at)],
                negative: [at("negative"), ...negativeQuasiplanes.map(at)],
                planes: [...rows.values()]
            };
        } catch (error) {
            console.error(`${C.ID} | Planar Portals`, error);
            return {failed: true};
        }
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        if (context.failed) return;
        const root = this.element;
        const search = root.querySelector('[name="search"]');
        const legacy = root.querySelector('[name="legacy"]');
        const volume = root.querySelector('[name="volume"]');
        root.querySelector('[name="audience"]').addEventListener("change", event => {
            audience = event.target.value === "scene";
        });
        volume.addEventListener("input", () => {root.querySelector("output").value = `${volume.value}%`;});
        volume.addEventListener("change", () => game.settings.set(C.ID, volumeKey, volume.valueAsNumber).catch(report));
        const filter = () => {
            this.query = search.value;
            this.showLegacy = legacy.checked;
            const query = normalize(this.query.trim());
            let hasMatches = false;
            for (const node of root.querySelectorAll("[data-plane]")) {
                node.hidden = !node.dataset.search.includes(query) || (node.dataset.legacy === "true" && !this.showLegacy);
                hasMatches ||= !node.hidden;
            }
            root.querySelector(".pp-no-results").hidden = hasMatches;
            if (!this.showLegacy && this.planes.get(this.selectedId)?.hiddenByDefault) this.selectedId = "material";
            this.refreshSelection();
        };
        search.addEventListener("input", filter);
        legacy.addEventListener("change", filter);
        filter();
        PlanarPortalsApp.refreshPlayback();
    }

    refreshSelection() {
        for (const node of this.element.querySelectorAll("[data-plane]")) {
            if (node.dataset.plane === this.selectedId) node.setAttribute("aria-current", "true");
            else node.removeAttribute("aria-current");
        }
        for (const detail of this.element.querySelectorAll("[data-details]")) {
            detail.hidden = detail.dataset.details !== this.selectedId;
        }
    }

    static play(_event, target) {
        this.selectedId = target.dataset.plane;
        this.refreshSelection();
        return PlanarPortalsApp.replay.call(this);
    }

    static replay() {
        const volume = this.element.querySelector('[name="volume"]').valueAsNumber / 100;
        return playPlane(this.planes.get(this.selectedId), volume);
    }
}

Hooks.once("init", () => {
    game.settings.register(C.ID, volumeKey, {scope: "client", config: false, type: Number, default: 35});
});

onComponentSetup("planarPortals", () => {
    game.settings.registerMenu(C.ID, "planarPortals", {
        name: `${prefix}.title`, label: `${prefix}.open`, icon, type: PlanarPortalsApp, restricted: true
    });
    Hooks.on("getSceneControlButtons", controls => {
        if (!game.user.isGM || !controls.tokens?.tools) return;
        controls.tokens.tools["master-module-planar-portals"] = {
            name: "master-module-planar-portals", title: `${prefix}.title`, icon, order: 102, button: true,
            onChange: () => new PlanarPortalsApp().render({force: true}).catch(report)
        };
    });
});
