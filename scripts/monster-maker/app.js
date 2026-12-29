import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {onComponentSetup} from "../module-selector.js";
import {placeSettingsWindow} from "../window-position.js";
import {exportScale, marginScale, canReplace, isActor, replacementChanges, saveMonster} from "./monster.js";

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
        this.scaleRequest = null;
        const manual = event => {
            if (event.target.name !== "scale") return;
            this.field("autoScale").checked = false;
            this.refresh();
        };
        this.element.addEventListener("click", manual);
        this.element.addEventListener("input", manual);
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
            this.field("dynamic").checked = true;
        }
        this.field("actorLink").checked = Boolean(actor.prototypeToken.actorLink);
        this.changeVisibility = false;
        this.field("everyone").checked = game.settings.get(C.ID, visibilityKey);
        this.field("everyone").onchange = () => { this.changeVisibility = true; };
        this.source = actor;
        const name = this.field("monsterName");
        name.value = actor.name;
        this.element.querySelector(".maker-source").textContent = actor.name;
        this.element.querySelector(".maker-origin").textContent = actor.pack
            ? game.packs.get(actor.pack)?.title ?? actor.pack : label(actor.isToken ? "synthetic" : "world");
        this.scaleRequest = null;
        this.refresh();
        requestAnimationFrame(() => { name.focus(); name.select(); });
    }

    selectScale(value) {
        const scale = [1, 2, 3].includes(value) ? value : 1;
        this.element.querySelector('.maker-scale input[value="' + scale + '"]').checked = true;
    }

    async detectScale(request) {
        const img = this.element.querySelector("[data-preview=token]");
        let scale = exportScale(request.path);
        let hint = "";
        try {
            if (!scale) {
                await img.decode();
                if (this.scaleRequest !== request) return;
                scale = exportScale(request.path, img.naturalWidth, img.naturalHeight);
                if (!scale) {
                    const canvas = document.createElement("canvas");
                    canvas.width = canvas.height = 128;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, 128, 128);
                    scale = marginScale(ctx.getImageData(0, 0, 128, 128));
                }
                hint = label("estimate");
            }
        } catch {
            // Missing previews and cross-origin images may prevent pixel access.
            scale = null;
        }
        if (!this.rendered || this.scaleRequest !== request) return;
        this.selectScale(scale);
        this.element.querySelector(".maker-estimate").textContent = scale ? hint : label("scaleFallback");
        request.pending = false;
        this.refresh();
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
        if (!this.field("autoScale").checked) {
            this.scaleRequest = null;
            this.element.querySelector(".maker-estimate").textContent = "";
        } else if (this.scaleRequest?.path !== token) {
            this.element.querySelector(".maker-estimate").textContent = "";
            this.scaleRequest = {path: token, pending: Boolean(token)};
            if (token) void this.detectScale(this.scaleRequest);
            else this.selectScale(Math.abs(actor?.prototypeToken.texture.scaleX));
        }
        const ready = !this.scaleRequest?.pending && Boolean(actor && this.field("monsterName").value.trim());
        this.element.querySelector('[data-action="copy"]').disabled = !ready || !CONFIG.Actor.documentClass.canUserCreate(game.user);
        const replace = this.element.querySelector('[data-action="replace"]');
        replace.hidden = !canReplace(actor);
        replace.disabled = !ready;
        this.element.querySelector(".maker-note").textContent = label(canReplace(actor) ? "editHint" : "copyHint");
    }

    async save(replace) {
        const actor = this.source;
        if (this.busy || this.scaleRequest?.pending || !game.user.isGM || !actor || (replace && !canReplace(actor))) return;
        const draft = {
            changeVisibility: this.changeVisibility, name: this.field("monsterName").value.trim(), everyone: this.field("everyone").checked,
            token: this.field("token").value ?? "", portrait: this.field("portrait").value ?? "",
            scale: this.field("autoScale").checked && !this.field("token").value?.trim()
                ? null : Number(this.element.querySelector(".maker-scale input[name=scale]:checked").value),
            actorLink: this.field("actorLink").checked,
            dynamic: this.field("dynamic").checked
        };
        if (!draft.name) return;
        this.setBusy(true);
        try {
            const fields = replace ? foundry.utils.flattenObject(replacementChanges(actor, draft, CONST.TOKEN_DISPLAY_MODES)) : {};
            const list = document.createElement("ul");
            list.style.overflowWrap = "anywhere";
            const names = {name:"name", img:"portrait", "prototypeToken.texture.src":"token",
                    "prototypeToken.actorLink":"actorLink", "prototypeToken.displayName":"visibility",
                    "prototypeToken.texture.scaleX":"scaleX", "prototypeToken.texture.scaleY":"scaleY",
                    "prototypeToken.ring.subject.scale":"ringScale","prototypeToken.ring.subject.texture":"ringImage",
                    "prototypeToken.ring.enabled":"dynamic","prototypeToken.randomImg":"random"};
            for (const [path, value] of Object.entries(fields)) {
                const old = foundry.utils.getProperty(actor, path);
                if (old === value) continue;
                const row = document.createElement("li");
                const display = v => {
                    if (typeof v==="boolean") return v ? "✓" : "—";
                    if (path==="prototypeToken.displayName") {
                        const mode = Object.entries(CONST.TOKEN_DISPLAY_MODES).find(([,id])=>id===v)?.[0];
                        return mode ? label("show"+mode) : v;
                    }
                    return v ?? "—";
                };
                row.textContent = (names[path] ? label(names[path]) : path) + " · " + display(old) + " → " + display(value);
                list.append(row);
            }
            if (replace && !list.childElementCount) return ui.notifications.info(label("same"));
            if (replace && !await DialogV2.confirm({
                window: {title: label("replace")}, modal: true, rejectClose: false,
                content: (actor.type==="character" ? "<strong>"+label("pc")+"</strong>" : "")
                    + "<p>" + foundry.utils.escapeHTML(game.i18n.format(prefix + ".confirm", {name: actor.name})) + "</p>" + list.outerHTML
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
    Hooks.on("renderSettingsConfig", (_app, root) => {
        const menu = root.querySelector(`[data-menu="${C.ID}.monsterMaker"], [data-key="${C.ID}.monsterMaker"]`);
        const field = root.querySelector(`[name="${C.ID}.${visibilityKey}"]`)?.closest(".form-group");
        const row = menu?.closest(".form-group");
        if (row && field && row.nextElementSibling !== field) row.after(field);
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
