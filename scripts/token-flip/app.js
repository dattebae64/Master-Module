import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {onComponentSetup} from "../module-selector.js";
import {placeSettingsWindow} from "../window-position.js";
import {appearanceUpdate, captureAppearance, currentPresetId, presetChanges, presetFlag, readPresets, resizeAppearance} from "./presets.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const label = key => localize(`tokenFlip.${key}`);
const windows = new Map();
const updating = new Set();
const icon = "fa-solid fa-images";
const canEdit = target => target?.canUserModify(game.user, "update");

function report(error) {
    console.error(`${C.ID} | Token Flip`, error);
    ui.notifications.error(label("failed"));
}

async function persistPresets(token, changes, presets, activeId, chosen) {
    const updated = await token.update(changes);
    const saved = readPresets(token);
    const matches = updated && saved.activeId === activeId && saved.presets.length === presets.length
        && !Object.keys(presetChanges(saved.presets, presets)).length
        && (!chosen || !Object.keys(appearanceUpdate(token, chosen)).length);
    if (!matches) ui.notifications.warn(label("writeCancelled"));
    return matches;
}

async function flipNext(token) {
    if (!canEdit(token) || updating.has(token.uuid)) return;
    const book = readPresets(token);
    if (book.presets.length < 2) return;
    const activeId = currentPresetId(token, book);
    const active = book.presets.findIndex(preset => preset.id === activeId);
    const preset = book.presets[(active + 1) % book.presets.length];
    updating.add(token.uuid);
    try {
        const changes = {...appearanceUpdate(token, preset), [`flags.${C.ID}.${presetFlag}.activeId`]: preset.id};
        if (!await persistPresets(token, changes, book.presets, preset.id, preset)) return;
        windows.get(token.uuid)?.refreshActive();
    } finally {
        updating.delete(token.uuid);
    }
}

class TokenFlipApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        tag: "form", classes: ["master-token-flip"], position: {width: 590, height: "auto"},
        window: {title: `${C.ID}.tokenFlip.title`, icon, resizable: true, contentClasses: ["standard-form"]},
        form: {handler: TokenFlipApp.save},
        actions: {addPreset: TokenFlipApp.addPreset, removePreset: TokenFlipApp.removePreset, applyPreset: TokenFlipApp.applyPreset}
    };

    static PARTS = {body: {template: `${ROOT}/templates/token-flip.hbs`, scrollable: [".tf-presets"]}};

    constructor(target, prototype) {
        const key = `${target.uuid}${prototype ? ".PrototypeToken" : ""}`;
        super({id: `master-module-token-flip-${key.replaceAll(".", "-")}`});
        this.target = target;
        this.prototype = prototype;
        this.key = key;
        this.load();
    }

    get token() { return this.prototype ? this.target.prototypeToken : this.target; }

    static async open(target, prototype = false) {
        if (!canEdit(target)) return;
        const key = `${target.uuid}${prototype ? ".PrototypeToken" : ""}`;
        let app = windows.get(key);
        if (app) {
            app.bringToFront();
            return;
        }
        app = new this(target, prototype);
        windows.set(key, app);
        try {
            await app.render({force: true});
        } catch (error) {
            windows.delete(key);
            throw error;
        }
    }

    makePreset() {
        const appearance = captureAppearance(this.token);
        return {
            ...appearance, id: foundry.utils.randomID(), name: "",
            scale: Math.abs(appearance.scaleX) || 1
        };
    }

    load() {
        const book = readPresets(this.token);
        this.snapshot = JSON.stringify(book.presets);
        this.drafts = book.presets.map(preset => ({...preset, scale: Math.abs(preset.scaleX)}));
    }

    async _prepareContext() {
        const activeId = currentPresetId(this.token, readPresets(this.token));
        return {
            name: this.target.name,
            presets: this.drafts.map((preset, index) => ({...preset, number: index + 1, active: preset.id === activeId}))
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const editor = this.element.querySelector(".tf-editor");
        const saved = new Map(JSON.parse(this.snapshot).map(p=>[p.id,p]));
        const update = () => {
            const removed = new Set(saved.keys());
            let changed = 0;
            for (const row of editor.querySelectorAll("[data-preset]")) {
                const id = row.dataset.preset;
                removed.delete(id);
                const preset = saved.get(id);
                if (!preset || [...row.querySelectorAll("[data-field]")].some(input=>{
                    const key = input.dataset.field;
                    const old = key==="scale" ? Math.abs(preset.scaleX) : preset[key];
                    return String(old ?? "") !== String(input.value ?? "");
                })) changed++;
            }
            const status = editor.querySelector(".tf-pending");
            status.hidden = !changed && !removed.size;
            status.textContent = label("pending")+" "+changed+" · "+label("removed")+" "+removed.size;
        };
        for (const row of editor.querySelectorAll("[data-preset]")) {
            const field = row.querySelector('[data-field="src"]');
            const preview = row.querySelector(".tf-preview");
            const draw = () => {
                const src = field.value?.trim();
                preview.replaceChildren();
                if (!src || /^(javascript|data|file):/i.test(src)) return;
                const video = /\.(webm|mp4|m4v|ogg)(?:$|[?#])/i.test(src);
                const media = document.createElement(video ? "video" : "img");
                if (video) { media.muted = true; media.controls = true; media.preload = "metadata"; }
                else media.alt = row.querySelector('[data-field="name"]').value;
                media.src = src;
                preview.append(media);
            };
            draw();
            field.addEventListener("change",draw);
        }
        update();
        editor.addEventListener("input", update);
        editor.addEventListener("change", update);
    }

    _onClose(options) {
        windows.delete(this.key);
        super._onClose(options);
    }

    refreshActive() {
        if (!this.rendered) return;
        const activeId = currentPresetId(this.token, readPresets(this.token));
        for (const row of this.element.querySelectorAll("[data-preset]")) {
            row.querySelector(".tf-current").hidden = row.dataset.preset !== activeId;
        }
    }

    collectDrafts() {
        const rows = new Map([...this.element.querySelectorAll("[data-preset]")].map(row => [row.dataset.preset, row]));
        this.drafts = this.drafts.map(preset => {
            const row = rows.get(preset.id);
            const value = key => row.querySelector(`[data-field="${key}"]`).value;
            return {...preset, name: value("name"), src: value("src"), scale: value("scale"),
                ringTexture: value("ringTexture"), ringScale: value("ringScale")};
        });
    }

    static async addPreset() {
        if (this.busy) return;
        this.collectDrafts();
        const preset = this.makePreset();
        this.drafts.push(preset);
        await this.render();
        this.element.querySelector(`[data-preset="${preset.id}"] [data-field="name"]`).focus();
    }

    static async removePreset(_event, button) {
        if (this.busy) return;
        this.collectDrafts();
        this.drafts = this.drafts.filter(preset => preset.id !== button.closest("[data-preset]").dataset.preset);
        await this.render();
        this.element.querySelector('[data-action="addPreset"]').focus();
    }

    static save(_event, form) {
        return this.saveForm(form);
    }

    static applyPreset(_event, button) {
        const form = this.element;
        if (form.reportValidity()) return this.saveForm(form, button.dataset.apply);
    }

    async saveForm(form, chosenId) {
        if (updating.has(this.key) || !canEdit(this.target)) return;
        this.collectDrafts();
        const presets = this.drafts.map(draft => ({
            id: draft.id, name: draft.name.trim(), src: draft.src.trim(),
            ...resizeAppearance(draft, Number(draft.scale)),
            ringTexture: draft.ringTexture.trim(), ringScale: Number(draft.ringScale)
        }));
        if (presets.some(preset => !preset.name || !preset.src || !Number.isFinite(preset.scaleX) || preset.scaleX === 0
            || !Number.isFinite(preset.scaleY) || !Number.isFinite(preset.ringScale) || preset.ringScale < 0.5)
            || this.drafts.some(draft => Number(draft.scale) <= 0)) {
            const invalid = [...form.querySelectorAll("[data-field]")].find(input=>
                ["name","src"].includes(input.dataset.field) ? !input.value?.trim()
                    : ["scale","ringScale"].includes(input.dataset.field) && !(Number(input.value)>0));
            invalid?.focus();
            ui.notifications.warn(label("invalid"));
            return;
        }
        const token = this.token;
        const saved = readPresets(token);
        if (JSON.stringify(saved.presets) !== this.snapshot) {
            ui.notifications.warn(label("conflict"));
            return;
        }
        const chosen = presets.find(preset => preset.id === chosenId);
        const activeId = chosen?.id ?? (presets.some(preset => preset.id === saved.activeId) ? saved.activeId : null);
        const changes = {...(chosen && appearanceUpdate(token, chosen)), ...presetChanges(saved.presets, presets)};
        if (activeId !== saved.activeId) changes[`flags.${C.ID}.${presetFlag}.activeId`] = activeId;
        if (!Object.keys(changes).length) return;
        this.busy = true;
        updating.add(this.key);
        const editor = form.querySelector(".tf-editor");
        editor.inert = true;
        form.setAttribute("aria-busy", "true");
        try {
            if (!await persistPresets(token, changes, presets, activeId, chosen)) return;
            const hud = globalThis.canvas?.hud?.token;
            if (hud?.rendered && hud.object?.document === this.token && (saved.presets.length >= 2) !== (presets.length >= 2)) {
                hud.render().catch(report);
            }
            this.load();
            if (this.rendered) await this.render();
            ui.notifications.info(label(chosen ? "applied" : "saved"));
        } catch (error) {
            report(error);
        } finally {
            this.busy = false;
            updating.delete(this.key);
            editor.inert = false;
            form.removeAttribute("aria-busy");
        }
    }
}

function createButton(root, {name, glyph, hint, hud = false, callback}) {
    const button = root.ownerDocument.createElement("button");
    button.type = "button";
    button.dataset.masterTokenFlip = name;
    button.dataset.tooltip = hint;
    button.setAttribute("aria-label", hint);
    if (hud) button.classList.add("control-icon");
    const symbol = root.ownerDocument.createElement("i");
    symbol.className = glyph;
    symbol.setAttribute("aria-hidden", "true");
    button.append(symbol);
    if (!hud) button.append(` ${hint}`);
    button.addEventListener("click", event => {
        event.stopPropagation();
        callback().catch(report);
    });
    return button;
}

function addSheetButton(app, html) {
    const target = app.isPrototype ? app.actor : app.token;
    if (!canEdit(target) || html.querySelector('[data-master-token-flip="presets"]')) return;
    const field = html.querySelector('[name="texture.src"]')?.closest(".form-group");
    if (!field) return;
    field.after(createButton(html, {name: "presets", glyph: icon, hint: label("title"),
        callback: () => TokenFlipApp.open(target, app.isPrototype)}));
}

onComponentSetup("tokenFlip", () => {
    Hooks.on("renderTokenConfig", addSheetButton);
    Hooks.on("renderPrototypeTokenConfig", addSheetButton);
    Hooks.on("renderTokenHUD", (app, html) => {
        const token = app.object?.document;
        const column = html.querySelector(".col.right");
        if (!column || !canEdit(token) || column.querySelector('[data-master-token-flip="presets"]')) return;
        column.append(createButton(html, {name: "presets", glyph: icon, hint: label("title"), hud: true,
            callback: () => TokenFlipApp.open(token)}));
        if (readPresets(token).presets.length < 2) return;
        column.append(createButton(html, {name: "next", glyph: "fa-solid fa-rotate", hint: label("next"), hud: true,
            callback: () => flipNext(token)}));
    });
});
