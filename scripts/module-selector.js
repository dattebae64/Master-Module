import {Constants as C, ROOT, localize} from "./requests/constants.js";
import {placeSettingsWindow} from "./window-position.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const setting = "components";
const title = `${C.ID}.moduleSelector.title`;
const icon = "fa-solid fa-sliders";
const components = {
    requests: "menus.requests",
    colors: "menus.colors",
    worldSettings: "worldSettings.title",
    masterMacros: "masterMacros.title",
    weatherReport: "weatherReport.title",
    calendariaHelper: "calendariaHelper.title",
    dungeonMule: "dungeonMule.title",
    planarPortals: "planarPortals.title",
    planarEffects: "planarEffects.title",
    tokenFlip: "tokenFlip.title",
    monsterMaker: "monsterMaker.title",
    monsterUp: "encounters.up",
    masterCalculator: "encounters.calculator",
    masterDice: "masterDice.title",
    whyNotWorking: "troubleshooter.title"
};

function preferences() {
    // Preserve the disabled weather component from v2.6 worlds and imported settings.
    const {masterWeather, ...saved} = game.settings.get(C.ID, setting) ?? {};
    if (masterWeather === false) saved.weatherReport ??= false;
    return saved;
}

export function onComponentSetup(component, initialize) {
    // Foundry has loaded the world's saved settings by the setup hook.
    Hooks.once("setup", () => {
        if (preferences()[component] !== false) initialize();
    });
}

export async function confirmComponentChange(saved, next) {
    if (saved.planarEffects !== false && next.planarEffects === false) {
        const text = key => localize(`moduleSelector.${key}`);
        const action = await foundry.applications.api.DialogV2.wait({
            window: {title: text("disablePlanarEffects")}, modal: true, rejectClose: false,
            content: `<p>${text("planarEffectsCleanup")}</p>`,
            buttons: [
                ...(game.user.isGM && foundry.documents?.modifyBatch
                    ? [{action: "reset", label: text("resetAndDisable")}] : []),
                {action: "keep", label: text("keepAndDisable")},
                {action: "cancel", label: text("cancel"), default: true}
            ]
        });
        return ["keep", "reset"].includes(action) ? action : null;
    }
    return "keep";
}

// Confirmation must be side-effect free until the importer has saved recovery data.
export async function clearPlanarWorld() {
    const {resetPlanarInfluences} = await import("./planar-effects/outer-planes.js");
    return resetPlanarInfluences(undefined, "world");
}

class ModuleSelector extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-module-selector",
        tag: "form",
        classes: ["master-settings-menu"],
        position: {width: 450, height: "auto"},
        window: {title, icon},
        form: {handler: ModuleSelector.save, closeOnSubmit: true}
    };

    static PARTS = {body: {template: `${ROOT}/templates/module-selector.hbs`}};

    async _prepareContext() {
        const saved = preferences();
        return {components: Object.entries(components).map(([key, name]) => ({
            key, label: localize(name), enabled: saved[key] !== false
        }))};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
    }

    static async save(_event, form) {
        if (!game.user.can("SETTINGS_MODIFY")) return;
        const saved = preferences();
        const changed = Object.keys(components).flatMap(key => {
            const {checked, defaultChecked} = form.elements.namedItem(key);
            return checked !== defaultChecked && checked !== (saved[key] !== false) ? [[key, checked]] : [];
        });
        if (!changed.length) return;
        const merge = current => {
            const next = {...current};
            for (const [key, checked] of changed) {
                if (checked) delete next[key];
                else next[key] = false;
            }
            return next;
        };
        const choice = await confirmComponentChange(saved, merge(saved));
        if (!choice || !game.user.can("SETTINGS_MODIFY")) return;
        if (choice === "reset" && preferences().planarEffects !== false && !await clearPlanarWorld()) return;
        const current = preferences();
        const next = merge(current);
        if (JSON.stringify(next) === JSON.stringify(current)) return;
        await game.settings.set(C.ID, setting, next);
        await foundry.applications.settings.SettingsConfig.reloadConfirm({world: true});
    }
}

Hooks.once("init", () => {
    game.settings.register(C.ID, setting, {
        name: title, scope: "world", config: false, type: Object, default: {}, requiresReload: true
    });
    game.settings.registerMenu(C.ID, "moduleSelector", {
        name: title, label: `${C.ID}.menus.open`, icon, type: ModuleSelector, restricted: true
    });
});
