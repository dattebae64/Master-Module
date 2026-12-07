import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {createAcheronMacro, grantAcheron, inspirationKey, registerBloodlust} from "./acheron.js";
import {arcadiaClock, arcadiaTime, registerCanvasEffects} from "./canvas-effects.js";
import {registerMechanus} from "./mechanus.js";
import {
    applyCelestia, applyHunter, checkDissonance, removeCelestia, dispelSelected, isOuterPlane, outerPlaneOptions,
    leaveArborea, markArborea, outerPlanesAvailable, registerOuterPlanes, removeSelectedBeastCurses, requestPlayerSaves
} from "./outer-planes.js";
import {
    canEditScene, flag, hadesModes, hasRestVariants, heroicRest, isDnd5e, label, report,
    restBeforeKey, sceneEffects, setSceneEffect, toggleHeroicRest, viewedScene
} from "./state.js";
import {reviveYsgard} from "./ysgard.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const title = `${C.ID}.planarEffects.title`;
const icon = "fa-solid fa-wand-sparkles";
const flagPath = `flags.${C.ID}.${flag}`;
const outerCards = [
    {key: "dissonance", icon: "fa-solid fa-brain", actions: [["dissonance", "checkDissonance"]]},
    {key: "celestia", plane: "mount-celestia", actions: [["celestia", "applyBless"], ["removeCelestia", "removeBless"]]},
    {key: "bytopia", plane: "bytopia", actions: [["bytopia", "pervasiveGood"]]},
    {key: "elysium", plane: "elysium", actions: [["elysium", "overwhelmingJoy"]]},
    {key: "arborea", plane: "arborea", actions: [["markArborea", "arboreaLonging"], ["leaveArborea", "arboreaLeave"]]},
    {key: "beastlands", plane: "beastlands", actions: [
        ["hunter", "hunter"], ["beastTransform", "beastTransform", "beastTransform"], ["beastCure", "beastCure"]
    ]}
];

class PlanarEffectsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #openApp;

    static DEFAULT_OPTIONS = {
        id: "master-module-planar-effects",
        classes: ["master-planar-effects"],
        position: {width: 620, height: "auto"},
        window: {title, icon, resizable: true},
        actions: {
            heroicRest() { return this.perform(toggleHeroicRest); },
            ysgard() { return this.perform(() => reviveYsgard(viewedScene())); },
            mechanus() { return this.performSceneEffect("mechanus", !sceneEffects().mechanus); },
            acheron() { return this.perform(grantAcheron); },
            bloodlust() { return this.performSceneEffect("bloodlust", !sceneEffects().bloodlust); },
            saveAcheron() { return this.perform(createAcheronMacro); },
            arcadia() { return this.toggleArcadia(); },
            dissonance() { return this.perform(checkDissonance); },
            celestia() { return this.perform(applyCelestia); },
            bytopia() { return this.perform(() => requestPlayerSaves("bytopia")); },
            elysium() { return this.perform(() => requestPlayerSaves("elysium")); },
            removeCelestia() { return this.perform(removeCelestia); },
            dispelOuter() { return this.perform(dispelSelected); },
            hunter() { return this.perform(applyHunter); },
            beastTransform() { return this.performSceneEffect("beastTransform", !sceneEffects().beastTransform); },
            markArborea() { return this.perform(markArborea); },
            leaveArborea() { return this.perform(leaveArborea); },
            beastCure() { return this.perform(removeSelectedBeastCurses); }
        }
    };

    static PARTS = {body: {template: `${ROOT}/templates/planar-effects.hbs`, scrollable: [".pe-content"]}};

    busy = false;
    timer;
    pausedSeek = Promise.resolve();
    arcadiaDraft;
    outerOpen = true;

    async render(...args) {
        if (!game.user.isGM && !isDnd5e()) return this;
        const app = PlanarEffectsApp.#openApp ??= this;
        if (app === this) return super.render(...args);
        await app.render(...args);
        app.bringToFront();
        return app;
    }

    static refresh() {
        const app = this.#openApp;
        if (app?.rendered && !app.busy) app.render().catch(report);
    }

    async _prepareContext() {
        const scene = viewedScene();
        const state = sceneEffects(scene);
        const outerPlanes = isDnd5e() && game.user.isGM && outerPlanesAvailable();
        const minute = (this.arcadiaDraft?.sceneId === scene?.id ? this.arcadiaDraft?.minute : undefined) ?? (state.arcadiaStarted
            ? arcadiaTime(state.arcadiaStarted, Date.now(), state.arcadiaOffset).minuteOfDay
            : state.arcadiaPausedMinute ?? 360);
        return {
            isGM: game.user.isGM, dnd5e: isDnd5e(), sceneName: scene?.name, canEditScene: canEditScene(scene),
            heroicRest: heroicRest(), hasRestVariants: hasRestVariants(), mechanus: Boolean(state.mechanus),
            hades: hadesModes.map(value => ({value, label: label(`hadesModes.${value}`), selected: (state.hades ?? "off") === value})),
            arcadia: Boolean(state.arcadiaStarted), minute, clock: arcadiaClock(minute),
            inspiration: game.settings.get(C.ID, inspirationKey),
            bloodlust: Boolean(state.bloodlust),
            outerPlanes,
            outerOpen: this.outerOpen,
            outerPlaneOptions: outerPlanes && outerPlaneOptions(scene),
            outerCards: outerPlanes && outerCards.map(({key, icon, plane, actions}) => ({
                title: label(`outer.${key}`), hint: label(`outer.${key}Hint`), icon,
                image: plane && `${ROOT}/assets/planar-portals/icons/${plane}.png`,
                actions: actions.map(([id, name, toggle]) => ({
                    id, label: label(`outer.${name}`), toggle, pressed: Boolean(state[toggle])
                }))
            })),
            icons: Object.fromEntries(["ysgard", "mechanus", "acheron", "hades", "arcadia"]
                .map(id => [id, `${ROOT}/assets/planar-portals/icons/${id}.png`]))
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        this.element.querySelector("select[name='hades']")?.addEventListener("change", event => {
            const mode = event.target.value;
            if (hadesModes.includes(mode)) this.performSceneEffect("hades", mode).catch(report);
        });
        this.element.querySelector("select[name='outerPlane']")?.addEventListener("change", event => {
            const plane = event.target.value;
            if (isOuterPlane(plane)) this.performSceneEffect("outerPlane", plane).catch(report);
        });
        this.element.querySelector(".pe-outer")?.addEventListener("toggle", event => {
            this.outerOpen = event.currentTarget.open;
        });
        this.element.querySelector('[name="acheronInspiration"]')?.addEventListener("change", event => {
            if (!game.user.isGM) return;
            const checked = event.target.checked;
            this.perform(() => game.settings.set(C.ID, inspirationKey, checked)).catch(report);
        });
        const slider = this.element.querySelector('[name="arcadiaTime"]');
        const output = this.element.querySelector(".pe-clock");
        slider?.addEventListener("input", () => {
            this.arcadiaDraft = {sceneId: viewedScene()?.id, minute: slider.valueAsNumber};
            output.value = arcadiaClock(slider.valueAsNumber);
        });
        slider?.addEventListener("change", () => this.seekArcadia(slider.valueAsNumber).catch(report));
        clearInterval(this.timer);
        if (context.arcadia && slider) {
            this.timer = setInterval(() => {
                if (this.busy || slider.matches(":active, :focus")) return;
                const state = sceneEffects();
                const minute = arcadiaTime(state.arcadiaStarted, Date.now(), state.arcadiaOffset).minuteOfDay;
                slider.value = minute;
                output.value = arcadiaClock(minute);
            }, 1000);
        }
    }

    _onClose(options) {
        clearInterval(this.timer);
        if (PlanarEffectsApp.#openApp === this) PlanarEffectsApp.#openApp = undefined;
        super._onClose(options);
    }

    async performSceneEffect(key, value) {
        const scene = viewedScene();
        if (!canEditScene(scene) || (["mechanus", "outerPlane", "beastTransform"].includes(key) && !isDnd5e())) return;
        return this.perform(() => setSceneEffect(scene, key, value));
    }

    async seekArcadia(minute) {
        const scene = viewedScene();
        if (!canEditScene(scene) || !Number.isInteger(minute) || minute < 0 || minute >= 1440) return;
        if (sceneEffects(scene).arcadiaStarted) {
            this.arcadiaDraft = undefined;
            return this.perform(() => scene.update({
                [`${flagPath}.arcadiaOffset`]: minute, [`${flagPath}.arcadiaStarted`]: Date.now()
            }));
        }
        const draft = this.arcadiaDraft;
        this.pausedSeek = this.pausedSeek.then(() => scene.update({
            [`${flagPath}.arcadiaPausedMinute`]: minute,
            "environment.darknessLevel": arcadiaTime(null, Date.now(), minute).darkness
        })).catch(report).finally(() => {
            if (this.arcadiaDraft === draft) this.arcadiaDraft = undefined;
        });
        return this.pausedSeek;
    }

    async toggleArcadia() {
        const scene = viewedScene();
        if (!canEditScene(scene)) return;
        const state = sceneEffects(scene);
        if (state.arcadiaStarted) return this.perform(() => setSceneEffect(scene, "arcadiaStarted", null));
        const draft = this.arcadiaDraft;
        const minute = draft?.sceneId === scene.id ? draft.minute
            : this.element.querySelector('[name="arcadiaTime"]')?.valueAsNumber;
        this.arcadiaDraft = undefined;
        return this.perform(async () => {
            await this.pausedSeek;
            await scene.update({
                [`${flagPath}.arcadiaStarted`]: Date.now(),
                [`${flagPath}.arcadiaOffset`]: Number.isInteger(minute) ? minute : state.arcadiaPausedMinute ?? 360
            });
        });
    }

    async perform(action) {
        if (this.busy) return;
        this.busy = true;
        const root = this.element;
        const focus = root.ownerDocument.activeElement;
        const control = focus?.dataset.action ?? focus?.name;
        const elements = [...root.querySelectorAll(".pe-content :is(button, select, input):not(:disabled)")];
        for (const element of elements) element.disabled = true;
        try {
            await action();
        } catch (error) {
            report(error);
        } finally {
            this.busy = false;
            for (const element of elements) element.disabled = false;
            if (this.rendered) {
                await this.render();
                if (control && !focus.isConnected && root.ownerDocument.activeElement === root.ownerDocument.body) {
                    [...this.element.querySelectorAll(".pe-content :is(button[data-action], select[name], input[name])")]
                        .find(element => (element.dataset.action ?? element.name) === control)?.focus();
                }
            }
        }
    }
}

Hooks.once("init", () => {
    game.settings.register(C.ID, restBeforeKey, {scope: "world", config: false, type: String, default: ""});
    game.settings.register(C.ID, inspirationKey, {scope: "world", config: false, type: Boolean, default: false});
});

onComponentSetup("planarEffects", () => {
    game.settings.registerMenu(C.ID, "planarEffects", {
        name: title, label: `${C.ID}.menus.open`, icon, type: PlanarEffectsApp, restricted: !isDnd5e()
    });

    registerCanvasEffects(flagPath);
    Hooks.on("canvasReady", () => PlanarEffectsApp.refresh());
    Hooks.on("updateScene", scene => {
        if (scene.id === viewedScene()?.id) PlanarEffectsApp.refresh();
    });
    for (const hook of ["createSetting", "updateSetting"]) {
        Hooks.on(hook, setting => {
            if (setting.key === "dnd5e.restVariant" || setting.key === `${C.ID}.${inspirationKey}`) PlanarEffectsApp.refresh();
        });
    }

    if (isDnd5e()) {
        registerMechanus();
        registerBloodlust();
        registerOuterPlanes();
        const module = game.modules.get(C.ID);
        module.api ??= {};
        module.api.planarEffects = {acheron: grantAcheron};
    }

    Hooks.on("getSceneControlButtons", controls => {
        if ((!game.user.isGM && !isDnd5e()) || !controls.tokens?.tools) return;
        controls.tokens.tools["master-module-planar-effects"] = {
            name: "master-module-planar-effects", title, icon, order: 103, button: true,
            onChange: () => new PlanarEffectsApp().render({force: true}).catch(report)
        };
    });
});
