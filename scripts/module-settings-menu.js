import {Constants as C, ROOT, visualNovelIsActive} from "./requests/constants.js";
import {placeSettingsWindow} from "./window-position.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;

function visibleSettings(keys) {
    const canModifyWorld = game.user.can("SETTINGS_MODIFY");
    return keys
        .filter(key => key !== "visualNovelSync" || visualNovelIsActive())
        .map(key => [key, game.settings.settings.get(`${C.ID}.${key}`)])
        .filter(([, setting]) => setting && (setting.scope !== "world" || canModifyWorld));
}

function settingFormGroup(id, key, setting) {
    const {BooleanField, NumberField, StringField} = foundry.data.fields;
    const {type, range, choices} = setting;
    const value = game.settings.get(C.ID, key);
    const group = {label: game.i18n.localize(setting.name), hint: setting.hint ? game.i18n.localize(setting.hint) : undefined};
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

export class ModuleSettingsMenu extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        tag: "form",
        classes: ["master-settings-menu"],
        position: {width: 580, height: "auto"},
        window: {resizable: true},
        form: {handler: ModuleSettingsMenu.save, closeOnSubmit: true}
    };

    static PARTS = {body: {template: `${ROOT}/templates/settings-menu.hbs`}};

    async _prepareContext() {
        return {};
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
