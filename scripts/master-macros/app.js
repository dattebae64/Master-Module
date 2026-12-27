import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {exportPlayerCharacters} from "./player-characters.js";
import {captureTile} from "./tile-snapshot.js";
import {openOutlandsRoulette} from "./outlands-roulette.js";
import {BatchSceneImportApp, canCreateScene, SceneImportApp} from "./scene-import.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const sourceId = "worldbuilding-macroses";
const currentPackId = `${sourceId}.actual-macroses`;
const archivePackId = `${sourceId}.archive-macroses`;
const icon = "fa-solid fa-terminal";
const title = `${C.ID}.masterMacros.title`;
const label = key => localize(`masterMacros.${key}`);
const normalize = text => text.normalize("NFKC").toLowerCase().replaceAll("ё", "е");

function getOwnMacros() {
    const cards = [];
    if (canCreateScene()) {
        cards.push({
            action: "importScene", icon: "fa-layer-group",
            title: label("sceneImport.title"), description: label("sceneImport.description")
        }, {
            action: "importScenes", icon: "fa-images",
            title: label("sceneImport.batchTitle"), description: label("sceneImport.batchDescription")
        });
    }
    if (game.user.isGM) {
        cards.push({
            action: "outlandsRoulette", icon: "fa-compass",
            title: label("roulette.title"), description: label("roulette.description")
        }, {
            action: "exportPlayerCharacters", icon: "fa-file-zipper",
            title: label("characters.title"), description: label("characters.description")
        }, {
            action: "captureTile", icon: "fa-crop-simple",
            title: label("snapshot.title"), description: label("snapshot.description")
        });
    }
    return cards;
}

function isSourcePack(pack) {
    return pack?.metadata.packageName === sourceId && pack.documentName === "Macro" && pack.visible;
}

function getSourcePacks() {
    if (!game.modules.get(sourceId)?.active) return [];
    return Array.from(game.packs.values()).filter(isSourcePack);
}

function packLabel(pack) {
    if (pack.collection === currentPackId) return label("current");
    if (pack.collection === archivePackId) return label("archive");
    return game.i18n.localize(pack.metadata.label);
}

function reportError(error) {
    console.error(`${C.ID} | Master Macros`, error);
}

class MasterMacrosApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #openApp;

    static DEFAULT_OPTIONS = {
        id: "master-module-macros",
        classes: ["master-macros", "master-macros-launcher"],
        position: {width: 560, height: "auto"},
        window: {title, icon, resizable: true},
        actions: {
            runMacro: MasterMacrosApp.runMacro,
            exportPlayerCharacters,
            captureTile() { return captureTile(this).catch(reportError); },
            outlandsRoulette: openOutlandsRoulette,
            importScene: () => SceneImportApp.open().catch(reportError),
            importScenes: () => BatchSceneImportApp.open().catch(reportError)
        }
    };

    static TABS = {
        macros: {
            initial: "laziriti",
            labelPrefix: `${C.ID}.masterMacros`,
            tabs: [
                {id: "own", icon: "fa-solid fa-toolbox"},
                {id: "laziriti", icon: "fa-solid fa-book-open"}
            ]
        }
    };

    static PARTS = {
        tabs: {template: "templates/generic/tab-navigation.hbs"},
        body: {template: `${ROOT}/templates/master-macros.hbs`, scrollable: [".mm-list"]}
    };

    packId = "";
    query = "";
    running = new Set();

    async render(...args) {
        const open = MasterMacrosApp.#openApp ??= this;
        if (open === this) return super.render(...args);
        if (open.minimized) await open.maximize();
        await open.render(...args);
        open.bringToFront();
        open.element?.querySelector('.tab.active [name="query"]')?.focus();
        return open;
    }

    _onClose(options) {
        if (MasterMacrosApp.#openApp === this) MasterMacrosApp.#openApp = undefined;
        super._onClose(options);
    }

    async _prepareContext(options) {
        const packs = getSourcePacks();
        const ownMacros = getOwnMacros();
        if (options.isFirstRender && ownMacros.length && !packs.length) this.tabGroups.macros = "own";
        const tabs = this._prepareTabs("macros");
        return {tabs, ownMacros, ...await this.prepareLaziriti(packs)};
    }

    async prepareLaziriti(packs) {
        const source = game.modules.get(sourceId);
        if (!source?.active) return {status: label(source ? "disabled" : "missing"), showReleases: !source};

        const pack = packs.find(pack => pack.collection === this.packId)
            ?? packs.find(pack => pack.collection === currentPackId) ?? packs[0];
        if (!pack) return {status: label("noPacks")};

        this.packId = pack.collection;
        const context = {
            packId: this.packId,
            packs: packs.map(candidate => ({
                id: candidate.collection, name: packLabel(candidate), selected: candidate === pack
            }))
        };
        try {
            const index = await pack.getIndex();
            const collator = new Intl.Collator(game.i18n.lang, {numeric: true});
            context.macros = [...index.values()].map(({_id, name, img, folder}) => {
                const directory = pack.folders.get(folder);
                const path = directory ? [directory, ...directory.ancestors].reverse().map(item => item.name).join(" / ") : "";
                return {id: _id, name, img, path, search: normalize(`${name} ${path}`)};
            }).sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.path, b.path));
            if (!context.macros.length) context.status = label("emptyPack");
        } catch (error) {
            reportError(error);
            context.status = label("loadFailed");
        }
        return {...context, query: this.query};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const root = this.element;
        root.querySelector('[name="pack"]')?.addEventListener("change", event => {
            this.packId = event.target.value;
            const list = root.querySelector(".mm-list");
            if (list) list.scrollTop = 0;
            this.render().then(() => {
                const active = root.ownerDocument.activeElement;
                if (active === root.ownerDocument.body) this.element?.querySelector('[name="pack"]')?.focus();
            }).catch(reportError);
        });

        const search = root.querySelector('[name="query"]');
        if (!search) return;
        const rows = [...root.querySelectorAll("[data-macro-search]")];
        const empty = root.querySelector(".mm-no-matches");
        const filter = () => {
            this.query = search.value;
            const words = normalize(this.query).trim().split(/\s+/);
            for (const row of rows) row.hidden = !words.every(word => row.dataset.macroSearch.includes(word));
            empty.hidden = rows.some(row => !row.hidden);
        };
        search.addEventListener("input", filter);
        filter();
        if (options.isFirstRender && context.tabs.laziriti.active) search.focus();
    }

    static async runMacro(event, target) {
        const {packId, macroId} = target.dataset;
        const pack = getSourcePacks().find(pack => pack.collection === packId);
        if (!pack) {
            ui.notifications.warn(label("unavailable"));
            return;
        }
        const key = `${packId}.${macroId}`;
        if (this.running.has(key)) return;
        this.running.add(key);
        target.setAttribute("aria-disabled", "true");
        try {
            const macro = await pack.getDocument(macroId);
            if (!macro || !pack.visible || !game.modules.get(sourceId)?.active) {
                ui.notifications.warn(label("unavailable"));
                return;
            }
            // Use Foundry's permissions, approval prompt and macro execution context.
            await macro.execute({event}, {promptApproval: true});
        } catch (error) {
            reportError(error);
            ui.notifications.error(label("runFailed"));
        } finally {
            this.running.delete(key);
            target.removeAttribute("aria-disabled");
        }
    }
}

onComponentSetup("masterMacros", () => {
    game.settings.registerMenu(C.ID, "masterMacros", {
        name: title,
        label: `${C.ID}.masterMacros.open`,
        hint: `${C.ID}.masterMacros.hint`,
        icon,
        type: MasterMacrosApp,
        restricted: false
    });

    Hooks.on("getSceneControlButtons", controls => {
        if (!game.user.isGM && !canCreateScene() && !getSourcePacks().length) return;
        for (const control of Object.values(controls)) {
            if (!control.tools) continue;
            control.tools["master-macros"] = {
                name: "master-macros", title, icon, order: 100, button: true,
                onChange: () => new MasterMacrosApp().render({force: true}).catch(reportError)
            };
        }
    });
});
