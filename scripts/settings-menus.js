import {Constants as C, ROOT, localize, report, visualNovelIsActive} from "./requests/constants.js";
import {AdvancedRequestsApp} from "./requests/main.js";
import {requestMenuKeys} from "./requests/settings.js";
import {colorMenuKeys} from "./color-presets.js";
import {placeSettingsWindow} from "./window-position.js";
import {onComponentSetup} from "./module-selector.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;

function visibleSettings(keys) {
    const canModifyWorld = game.user.can("SETTINGS_MODIFY");
    return keys
        .filter(key => key !== "visualNovelSync" || visualNovelIsActive())
        .map(key => [key, game.settings.settings.get(`${C.ID}.${key}`)])
        .filter(([, setting]) => setting.scope !== "world" || canModifyWorld);
}

function settingFormGroup(id, key, setting) {
    const {BooleanField, NumberField, StringField} = foundry.data.fields;
    const {type, range, choices} = setting;
    const value = game.settings.get(C.ID, key);
    const group = {label: game.i18n.localize(setting.name), hint: game.i18n.localize(setting.hint)};
    const input = {name: key, id: `${id}-${key}`, value};
    if (range) {
        const {elements, fields} = foundry.applications;
        return fields.createFormGroup({
            ...group, input: elements.HTMLRangePickerElement.create({...input, ...range})
        });
    }

    let field = type;
    if (type === Boolean) field = new BooleanField();
    if (type === Number) field = new NumberField();
    if (type === String) field = new StringField({choices, blank: !choices});
    return field.toFormGroup(group, input);
}

class ModuleSettingsMenu extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        tag: "form",
        classes: ["master-settings-menu"],
        position: {width: 580, height: "auto"},
        window: {resizable: true},
        form: {handler: ModuleSettingsMenu.save, closeOnSubmit: true}
    };

    static PARTS = {body: {template: `${ROOT}/templates/settings-menu.hbs`}};

    async _prepareContext() {
        return {resetPosition: this.constructor === RequestSettingsMenu};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const fields = this.element.querySelector(".master-settings-fields");
        fields.replaceChildren(...visibleSettings(this.constructor.settingKeys)
            .map(([key, setting]) => settingFormGroup(this.id, key, setting)));
        placeSettingsWindow(this);
    }

    static async save(event, form, formData) {
        for (const [key] of visibleSettings(this.constructor.settingKeys)) {
            if (!Object.hasOwn(formData.object, key)) continue;
            const value = formData.object[key];
            if (value !== game.settings.get(C.ID, key)) await game.settings.set(C.ID, key, value);
        }
    }
}

class RequestSettingsMenu extends ModuleSettingsMenu {
    static settingKeys = requestMenuKeys;
    static DEFAULT_OPTIONS = {
        id: "master-module-request-settings",
        window: {title: "master-module.menus.requests"},
        actions: {resetRequestPosition: RequestSettingsMenu.resetPosition}
    };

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
