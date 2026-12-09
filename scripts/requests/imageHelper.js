import {placeSettingsWindow} from "../window-position.js";
import {Constants as C, ROOT, localize, report} from "./constants.js";
import {getRequestData, hasRequestImage, isAllowedRequestImage} from "./queue.js";
import {registerDiceWindow, unregisterDiceWindow} from "./dice-so-nice.js";
const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;

export class ImageHelper extends HandlebarsApplicationMixin(ApplicationV2) {
    static instance;

    static async open() {
        this.instance ??= new this();
        return this.instance.render({force: true});
    }

    static DEFAULT_OPTIONS = {
        id: "ImageHelper",
        classes: ["advanced-requests-image-helper"],
        position: {width: 560, height: "auto"},
        window: {title: "master-module.imageHelper.windowTitle", resizable: true}
    };
    static PARTS = {body: {template: `${ROOT}/templates/image-helper.hbs`}};

    async _prepareContext() {
        const source = game.settings.get(C.ID, "useForRequests");
        const data = getRequestData(null, source);
        const exists = await hasRequestImage(data);
        const useActor = ["playerActor", "playerToken", "actor", "token"].includes(source);
        const usePlayer = ["playerActor", "playerToken"].includes(source);
        const hasActor = usePlayer ? !!game.user.character : !!game.actors.get(game.settings.get(C.ID, "selectedActorId"));
        const isCustom = source === "custom";
        const choices = game.settings.settings.get(`${C.ID}.useForRequests`).choices;
        return {
            imagePath: data.img, showImage: isAllowedRequestImage(data.img), name: data.name,
            useActor, hasActor, usePlayer, isCustom,
            options: Object.entries(choices).map(([key, name]) => ({key, name, selected: key === source})),
            missingImage: !exists,
            actorLabel: localize(`imageHelper.${source.startsWith("player") ? "userChar" : "choosenActor"}`)
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const root = this.element;
        registerDiceWindow(root, Number.parseInt(root.style.zIndex, 10) || 100);
        const listen = (selector, type, handler) => root.querySelector(selector).addEventListener(type, event => {
            Promise.resolve().then(() => handler(event)).catch(report);
        });
        listen(".ih-select", "change", async event => {
            await game.settings.set(C.ID, "useForRequests", event.target.value);
            await this.render({force: true});
        });
        listen(".ih-actor-box", "dragover", event => event.preventDefault());
        listen(".ih-actor-box", "drop", event => this._onDrop(event));
        listen(".ih-actor-box", "contextmenu", async event => {
            event.preventDefault();
            const source = game.settings.get(C.ID, "useForRequests");
            if (["playerToken", "playerActor"].includes(source)) return;
            await game.settings.set(C.ID, "selectedActorId", "");
            await this.render({force: true});
        });
        listen(".ih-image-path", "change", async event => {
            if (game.settings.get(C.ID, "useForRequests") !== "custom") return;
            // Save invalid/empty paths too: validation must never silently reuse
            // an old valid image when the user has just replaced it.
            await game.settings.set(C.ID, "customImage", event.target.value.trim());
            await this._updateImageStatus();
        });
        listen(".ih-name", "change", async event => {
            if (game.settings.get(C.ID, "useForRequests") !== "custom") return;
            await game.settings.set(C.ID, "customName", event.target.value);
        });
        listen(".ih-filepicker", "click", () => {
            if (game.settings.get(C.ID, "useForRequests") !== "custom") return;
            return new foundry.applications.apps.FilePicker.implementation({
                current: game.settings.get(C.ID, "customImage"), type: "image", displayMode: "thumbs",
                callback: image => this._pickImage(image).catch(report)
            }).render({force: true});
        });
    }

    async _pickImage(image) {
        await game.settings.set(C.ID, "customImage", image || "");
        if (!this.element?.isConnected) return;
        const input = this.element.querySelector(".ih-image-path");
        if (game.settings.get(C.ID, "useForRequests") !== "custom") return;
        input.value = image || "";
        await this._updateImageStatus();
    }

    async _updateImageStatus() {
        const status = this.element.querySelector(".ih-status");
        const path = game.settings.get(C.ID, "customImage");
        const exists = await hasRequestImage({img: path});
        if (path === game.settings.get(C.ID, "customImage")) status.hidden = exists;
    }

    _onClose(options) {
        unregisterDiceWindow(this.element);
        if (this.constructor.instance === this) this.constructor.instance = null;
        super._onClose(options);
    }

    async _onDrop(event) {
        event.preventDefault();
        let data;
        try { data = JSON.parse(event.dataTransfer.getData("text/plain")); }
        catch { return; }
        if (data?.type !== "Actor" || !data.uuid) return;
        const actor = await foundry.utils.fromUuid(data.uuid);
        // These settings refer to world Actors, not compendium or token Actors.
        if (actor?.documentName !== "Actor" || actor.pack || actor.isToken
            || !game.actors.has(actor.id) || !actor.testUserPermission(game.user, "OBSERVER")) {
            ui.notifications.warn(game.i18n.localize(`${C.ID}.errors.actorNotFound`));
            return;
        }
        const source = game.settings.get(C.ID, "useForRequests");
        await game.settings.set(C.ID, "selectedActorId", actor.id);
        if (source === "playerToken") await game.settings.set(C.ID, "useForRequests", "token");
        if (source === "playerActor") await game.settings.set(C.ID, "useForRequests", "actor");
        await this.render({force: true});
    }
}
