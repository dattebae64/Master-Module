import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {confirmIdentifierUpdates, readLegacyCatalog, scanActor, supportsCpr} from "./cat-id-fixer.js";

const {ApplicationV2, HandlebarsApplicationMixin, DialogV2} = foundry.applications.api;
const title = `${C.ID}.troubleshooter.title`;
const icon = "fa-solid fa-stethoscope";
const label = key => localize(`troubleshooter.${key}`);
const format = (key, data) => game.i18n.format(`${C.ID}.troubleshooter.${key}`, data);
const isLegacy = () => game.system.id === "dnd5e" && game.settings.get("dnd5e", "rulesVersion") === "legacy";
const canEdit = actor => game.user.isGM && isLegacy() && (!actor || actor.canUserModify(game.user, "update"));
const cprVersion = () => game.modules.get("chris-premades")?.version;
const isCharacter = actor => ["character", "npc"].includes(actor?.type);

function actorChoices(sheetActor) {
    const world = [...game.actors.values()].filter(isCharacter).map(actor => ({uuid: actor.uuid, name: actor.name}));
    world.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    const tokens = (globalThis.canvas?.tokens?.controlled ?? []).filter(token => isCharacter(token.actor))
        .map(token => ({uuid: token.actor.uuid, name: token.name, preferred: true}));
    return [...new Map([...world, ...tokens, ...(sheetActor ? [{uuid: sheetActor.uuid, name: sheetActor.name}] : [])].map(choice => [choice.uuid, choice])).values()];
}

function catLookup() {
    if (!game.modules.get("cat")?.active) return undefined;
    const automation = globalThis.cat?.utils?.automationUtils;
    if (typeof automation?.getAvailableAutomations !== "function") return undefined;
    return item => automation.getAvailableAutomations(item);
}

async function loadCprTranslation(collection) {
    try {
        const path = `modules/ru-ru/compendium/dnd5e/chris/${collection}.json`;
        return await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(path));
    } catch {
        // The translation is optional, and older ru-ru builds may lack individual packs.
        return undefined;
    }
}

export class TroubleshooterApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-module-troubleshooter",
        classes: ["master-settings-menu", "master-troubleshooter"],
        position: {width: 750, height: "auto"},
        window: {title, icon, resizable: true},
        actions: {
            scan() { return this.scan(); },
            apply() { return this.apply(); }
        }
    };

    static PARTS = {body: {template: `${ROOT}/templates/troubleshooter.hbs`, scrollable: [".cat-id-results"]}};

    actorUuid;
    sheetActor;
    preview;
    busy = false;

    async render(...args) {
        if (!game.user.isGM) return this;
        return super.render(...args);
    }

    async _prepareContext() {
        const legacy = isLegacy();
        const actors = legacy ? actorChoices(this.sheetActor) : [];
        this.actorUuid ??= actors.find(choice => choice.preferred)?.uuid ?? "";
        const preview = this.preview?.actorUuid === this.actorUuid ? this.preview : undefined;
        return {
            legacy, cprOutdated: Boolean(cprVersion()) && !supportsCpr(cprVersion()), catActive: game.modules.get("cat")?.active, canLookup: Boolean(catLookup()),
            actors: actors.map(actor => ({...actor, selected: this.actorUuid === actor.uuid})),
            canScan: legacy && actors.some(actor => actor.uuid === this.actorUuid),
            scanned: Boolean(preview), incomplete: preview?.incomplete,
            missingTranslations: preview?.missingTranslations,
            hasMatches: preview?.rows.some(row => row.status === "match"),
            rows: preview?.rows.map(row => ({
                ...row, selectable: row.status === "match", statusText: label(`statuses.${row.status}`),
                showCount: row.automations !== null
            }))
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const root = this.element;
        root.querySelector('[name="actor"]')?.addEventListener("change", event => {
            if (this.busy) return;
            this.actorUuid = event.target.value;
            this.preview = undefined;
            this.render().catch(error => this.report(error));
        });
        const selectAll = root.querySelector('[name="selectAll"]');
        if (!selectAll) return;
        const apply = root.querySelector('[data-action="apply"]');
        const items = [...root.querySelectorAll('[name="item"]')];
        const countLabel = root.querySelector(".cat-id-selected");
        const refreshSelection = () => {
            const count = items.filter(item => item.checked).length;
            selectAll.checked = count === items.length;
            selectAll.indeterminate = count > 0 && count < items.length;
            apply.disabled = count === 0;
            countLabel.value = format("selectedCount", {count, total: items.length});
        };
        selectAll.addEventListener("change", () => {
            for (const item of items) item.checked = selectAll.checked;
            refreshSelection();
        });
        for (const item of items) item.addEventListener("change", refreshSelection);
        refreshSelection();
    }

    async load(actorUuid) {
        const actor = await foundry.utils.fromUuid(actorUuid);
        if (!isCharacter(actor) || !canEdit(actor)) return {};
        const translation = game.modules.get("ru-ru") ? loadCprTranslation : undefined;
        const catalog = await readLegacyCatalog(game.packs.values(), actor, cprVersion(), translation);
        return {actor, actorUuid, incomplete: catalog.incomplete,
            missingTranslations: catalog.missingTranslations, rows: scanActor(actor, catalog, catLookup())};
    }

    async scan() {
        if (this.busy || !canEdit() || !this.actorUuid) return;
        const actorUuid = this.actorUuid;
        return this.run(async () => {
            this.preview = undefined;
            const preview = await this.load(actorUuid);
            if (!preview.actor) ui.notifications.warn(label("stale"));
            else this.preview = preview;
        });
    }

    async apply() {
        if (this.busy || !canEdit() || !this.preview || this.preview.actorUuid !== this.actorUuid) return;
        const {actorUuid, rows} = this.preview;
        const selected = new Set([...this.element.querySelectorAll('[name="item"]:checked')].map(input => input.value));
        return this.run(async () => {
            const result = await confirmIdentifierUpdates({
                preview: rows, selected, reload: () => this.load(actorUuid), canEdit,
                confirm: count => DialogV2.confirm({
                    window: {title: label("confirmTitle")},
                    content: format("confirmBody", {count}),
                    modal: true,
                    rejectClose: false
                })
            });
            if (result === "cancelled") return false;
            if (result === "updated") ui.notifications.info(label("updated"));
            else if (result.failed) ui.notifications.warn(format("partialUpdate", {
                names: foundry.utils.escapeHTML(result.failed.join(", "))
            }));
            else ui.notifications.warn(label("stale"));
            this.preview = undefined;
            const preview = await this.load(actorUuid);
            if (preview.actor) this.preview = preview;
        });
    }

    async run(action) {
        this.busy = true;
        const controls = [...this.element.querySelectorAll(".cat-id-fixer :is(select, button, input):enabled")];
        for (const control of controls) control.disabled = true;
        let refresh = true;
        try {
            refresh = await action() !== false;
        } catch (error) {
            this.report(error);
            this.preview = undefined;
        } finally {
            this.busy = false;
            for (const control of controls) control.disabled = false;
            if (refresh && this.rendered) await this.render();
        }
    }

    report(error) {
        console.error(`${C.ID} | Troubleshooter`, error);
        ui.notifications.error(label("failed"));
    }
}

const sheetApps = new WeakMap();

function addActorSheetControl(sheet, controls) {
    const actor = sheet.actor ?? sheet.document;
    if (!isCharacter(actor) || !canEdit(actor) || actor.pack) return;
    controls.push({
        action: "masterModuleCatIdFixer",
        icon: "fa-solid fa-magnifying-glass",
        label: "CAT ID Fixer",
        onClick: async () => {
            if (!canEdit(actor)) return;
            let app = sheetApps.get(actor);
            if (!app) {
                app = new TroubleshooterApp({id: `master-module-id-fixer-${actor.uuid.replaceAll(".", "-")}`});
                app.sheetActor = actor;
                sheetApps.set(actor, app);
            }
            if (app.busy) return;
            app.actorUuid = actor.uuid;
            app.preview = undefined;
            await app.render({force: true});
            app.bringToFront();
            await app.scan();
        }
    });
}

onComponentSetup("whyNotWorking", () => {
    Hooks.on("getHeaderControlsActorSheetV2", addActorSheetControl);
    game.settings.registerMenu(C.ID, "troubleshooter", {
        name: title, label: `${C.ID}.menus.open`, icon, type: TroubleshooterApp, restricted: true
    });
});
