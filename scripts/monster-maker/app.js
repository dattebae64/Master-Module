import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {onComponentSetup} from "../module-selector.js";
import {placeSettingsWindow} from "../window-position.js";
import {canReplace, isActor, saveMonster} from "./monster.js";

const {ApplicationV2, HandlebarsApplicationMixin, DialogV2} = foundry.applications.api;
const prefix = C.ID + ".monsterMaker";
const title = prefix + ".title";
const icon = "fa-solid fa-dragon";
const visibilityKey = "monsterMakerEveryone";
const label = key => localize("monsterMaker." + key);

function report(error) {
    console.error(C.ID + " | Monster Maker", error);
    ui.notifications.error(label("failed"));
}

class MonsterMaker extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-module-monster-maker", classes: ["master-monster-maker"],
        position: {width: 510, height: "auto"},
        window: {title, icon, resizable: true, contentClasses: ["standard-form"]},
        actions: {
            selected() {
                if (this.busy) return;
                const tokens = globalThis.canvas?.tokens?.controlled ?? [];
                this.useActor(tokens.length === 1 ? tokens[0].document.actor : null);
            },
            copy() { return this.save(false); },
            replace() { return this.save(true); }
        }
    };

    static PARTS = {body: {template: ROOT + "/templates/monster-maker.hbs"}};
    static instance;
    source;
    busy = false;

    async render(...args) {
        if (!game.user.isGM) return this;
        const app = MonsterMaker.instance;
        if (app?.rendered) {
            app.bringToFront();
            return app;
        }
        MonsterMaker.instance = this;
        return super.render(...args);
    }

    _onClose(options) {
        if (MonsterMaker.instance === this) MonsterMaker.instance = undefined;
        super._onClose(options);
    }

    async _prepareContext() {
        return {everyone: game.settings.get(C.ID, visibilityKey)};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const drop = this.element.querySelector(".maker-drop");
        drop.addEventListener("dragover", event => {
            event.preventDefault();
            if (this.busy) return;
            event.dataTransfer.dropEffect = "copy";
            drop.classList.add("dragging");
        });
        drop.addEventListener("dragleave", event => {
            if (!drop.contains(event.relatedTarget)) drop.classList.remove("dragging");
        });
        drop.addEventListener("drop", event => {
            event.preventDefault();
            event.stopPropagation();
            drop.classList.remove("dragging");
            if (this.busy || !game.user.isGM) return;
            const data = foundry.applications.ux.TextEditor.getDragEventData(event);
            if (data?.type !== "Actor" || !data.uuid) return ui.notifications.warn(label("invalid"));
            this.loadActor(data.uuid).catch(report);
        });
        for (const event of ["input", "change"]) this.element.addEventListener(event, () => this.refresh());
        this.refresh();
    }

    async loadActor(uuid) {
        this.setBusy(true);
        try {
            const actor = await foundry.utils.fromUuid(uuid);
            if (this.rendered) this.useActor(actor);
        } finally {
            this.setBusy(false);
        }
    }

    setBusy(state) {
        this.busy = state;
        if (this.rendered) this.element.querySelector(".maker-body").inert = state;
    }

    field(name) { return this.element.querySelector('[name="' + name + '"]'); }

    useActor(actor) {
        if (!isActor(actor) || !game.user.isGM) return ui.notifications.warn(label("invalid"));
        if (this.source && this.source.uuid !== actor.uuid) {
            // A fresh source must not silently inherit another actor's artwork.
            this.field("token").value = "";
            this.field("portrait").value = "";
            this.field("dynamic").checked = false;
        }
        this.source = actor;
        const name = this.field("monsterName");
        name.value = actor.name;
        this.element.querySelector(".maker-source").textContent = actor.name;
        this.element.querySelector(".maker-origin").textContent = actor.pack
            ? game.packs.get(actor.pack)?.title ?? actor.pack : label(actor.isToken ? "synthetic" : "world");
        const scale = Math.abs(actor.prototypeToken.texture.scaleX);
        this.element.querySelector('.maker-scale input[value="' + ([1, 2, 3].includes(scale) ? scale : 1) + '"]').checked = true;
        this.refresh();
        requestAnimationFrame(() => { name.focus(); name.select(); });
    }

    refresh() {
        const actor = this.source;
        const token = (this.field("token").value ?? "").trim();
        const portrait = (this.field("portrait").value ?? "").trim();
        const preview = (key, src) => {
            const img = this.element.querySelector("[data-preview=" + key + "]");
            if (src && img.getAttribute("src") !== src) img.src = src;
            img.hidden = !src;
        };
        preview("portrait", portrait || token || actor?.img);
        preview("token", token || actor?.prototypeToken.texture.src);
        this.field("dynamic").disabled = !token;
        const ready = Boolean(actor && this.field("monsterName").value.trim());
        this.element.querySelector('[data-action="copy"]').disabled = !ready || !CONFIG.Actor.documentClass.canUserCreate(game.user);
        const replace = this.element.querySelector('[data-action="replace"]');
        replace.hidden = !canReplace(actor);
        replace.disabled = !ready;
        this.element.querySelector(".maker-note").textContent = label(canReplace(actor) ? "editHint" : "copyHint");
    }

    async save(replace) {
        const actor = this.source;
        if (this.busy || !game.user.isGM || !actor || (replace && !canReplace(actor))) return;
        const draft = {
            name: this.field("monsterName").value.trim(), everyone: this.field("everyone").checked,
            token: this.field("token").value ?? "", portrait: this.field("portrait").value ?? "",
            scale: Number(this.element.querySelector(".maker-scale input:checked").value),
            dynamic: this.field("dynamic").checked
        };
        if (!draft.name) return;
        this.setBusy(true);
        try {
            if (replace && !await DialogV2.confirm({
                window: {title: label("replace")}, modal: true, rejectClose: false,
                content: "<p>" + foundry.utils.escapeHTML(game.i18n.format(prefix + ".confirm", {name: actor.name})) + "</p>"
            })) return;
            if (!this.rendered || this.source !== actor) return;
            const result = await saveMonster(actor, draft, replace);
            if (!result) throw new Error("Actor write cancelled");
            ui.notifications.info(label(replace ? "updated" : "created"));
            try {
                if (this.rendered) await this.close();
                await result.sheet?.render({force: true});
            } catch (error) {
                console.error(C.ID + " | Monster Maker | Actor saved", error);
            }
        } catch (error) {
            report(error);
        } finally {
            this.setBusy(false);
        }
    }
}

onComponentSetup("monsterMaker", () => {
    game.settings.register(C.ID, visibilityKey, {
        name: prefix + ".defaultVisibility", hint: prefix + ".defaultHint",
        type: Boolean, scope: "world", config: true, restricted: true, default: false
    });
    game.settings.registerMenu(C.ID, "monsterMaker", {
        name: title, label: C.ID + ".menus.open", hint: prefix + ".hint", icon, type: MonsterMaker, restricted: true
    });
    Hooks.on("getSceneControlButtons", controls => {
        if (!game.user.isGM || !controls.tokens?.tools) return;
        controls.tokens.tools["master-monster-maker"] = {
            name: "master-monster-maker", title, icon, order: 104, button: true,
            onChange: () => new MonsterMaker().render({force: true}).catch(report)
        };
    });
    Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
        const actor = sheet.actor ?? sheet.document;
        if (!game.user.isGM || !isActor(actor)) return;
        controls.push({
            action: "masterMonsterMaker", label: title, icon,
            onClick: async () => {
                if (!game.user.isGM) return;
                const app = await new MonsterMaker().render({force: true});
                if (!app.busy) app.useActor(actor);
            }
        });
    });
});
