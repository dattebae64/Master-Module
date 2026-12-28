import {Constants as C, localize, report} from "./requests/constants.js";
import {AdvancedRequestsApp} from "./requests/main.js";
import {requestMenuKeys} from "./requests/settings.js";
import {colorMenuKeys} from "./color-presets.js";
import {ModuleSettingsMenu} from "./module-settings-menu.js";
import {onComponentSetup} from "./module-selector.js";

class RequestSettingsMenu extends ModuleSettingsMenu {
    static settingKeys = requestMenuKeys;
    static DEFAULT_OPTIONS = {
        id: "master-module-request-settings",
        window: {title: "master-module.menus.requests"},
        actions: {resetRequestPosition: RequestSettingsMenu.resetPosition}
    };

    async _prepareContext() {
        return {resetPosition: true};
    }

    static async resetPosition() {
        try {
            await AdvancedRequestsApp.resetPosition();
            const position = this.element.querySelector('[name="requestsPosition"]');
            if (position) position.value = "freeScreen";
            ui.notifications.info(localize("menus.positionReset"));
        } catch (error) {
            report(error);
            ui.notifications.error(localize("menus.positionResetFailed"));
        }
    }
}

class ColorSettingsMenu extends ModuleSettingsMenu {
    static settingKeys = colorMenuKeys;
    static DEFAULT_OPTIONS = {
        id: "master-module-color-settings",
        window: {title: "master-module.menus.colors"}
    };
}

onComponentSetup("requests", () => {
    game.settings.registerMenu(C.ID, "requests", {
        name: "master-module.menus.requests",
        label: "master-module.menus.open",
        icon: "fa-solid fa-hand",
        type: RequestSettingsMenu,
        restricted: false
    });
});

onComponentSetup("colors", () => {
    game.settings.registerMenu(C.ID, "colors", {
        name: "master-module.menus.colors",
        label: "master-module.menus.open",
        icon: "fa-solid fa-palette",
        type: ColorSettingsMenu,
        restricted: true
    });
});
