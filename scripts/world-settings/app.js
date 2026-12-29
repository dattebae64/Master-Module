import {clearPlanarWorld, confirmComponentChange, onComponentSetup} from "../module-selector.js";
import {placeSettingsWindow} from "../window-position.js";
import {Constants as C, ROOT} from "../requests/constants.js";
import {applySettings, canonical, collectProfile, compendiumBackupProfile, downloadProfile, planImport, readProfile, stagedProfile} from "./profiles.js";
import {applyCompendiumLayout, canManageCompendiums, planCompendiumLayout} from "./compendiums.js";
import {activateProfileModules, planModuleActivation} from "./modules.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const prefix = `${C.ID}.worldSettings`;
const label = key => game.i18n.localize(`${prefix}.${key}`);
const format = (key, vars) => game.i18n.format(`${prefix}.${key}`, vars);
const displayValue = value => JSON.stringify(value, null, 2) ?? "—";
function reportSkipped(keys) {
    if (!keys.length) return;
    console.warn(C.ID + " | World Settings", keys);
    ui.notifications.warn(format("partialExport", {count: keys.length}));
}

const issues = rows => rows.map(({id, reason}) => ({id, reason: label(`reason.${reason}`)}));
const recoveryKey = () => `${C.ID}.world-settings.recovery.${game.world.id}.${game.user.id}`;
const stagedKey = () => `${recoveryKey()}.template`;
const compendiumBackupKey = () => `${recoveryKey()}.compendiums`;

function readRecovery() {
    try {
        const recovery = JSON.parse(sessionStorage.getItem(recoveryKey()));
        // World permissions may have changed since the copy was created.
        if (recovery?.backup.settings.some(entry => entry.scope === "world") && !game.user.can("SETTINGS_MODIFY")) return;
        return recovery;
    } catch {
        return undefined;
    }
}

function stageTemplate(app) {
    sessionStorage.setItem(stagedKey(), JSON.stringify({text: stagedProfile(app.profile), filename: app.filename}));
}

function readCompendiumBackup() {
    if (!canManageCompendiums()) return;
    try { return JSON.parse(sessionStorage.getItem(compendiumBackupKey())); }
    catch { return undefined; }
}

export class WorldSettingsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "master-module-world-settings",
        classes: ["world-settings"],
        position: {width: 720, height: "auto"},
        window: {title: `${prefix}.title`, resizable: true, contentClasses: ["standard-form"]},
        actions: {
            reviewExport: WorldSettingsApp.reviewExport,
            exportTemplate() { this.exportProfile("template"); },
            exportModules() { this.exportProfile("modules"); },
            exportWorldSettings() { this.exportProfile("settings"); },
            exportSettings: WorldSettingsApp.exportSettings,
            applySettings: WorldSettingsApp.applySelected,
            applyTemplate() { return this.applyProfile(() => true, true); },
            activateModules: WorldSettingsApp.activateModules,
            downloadBackup: WorldSettingsApp.backup,
            downloadCompendiumBackup: WorldSettingsApp.compendiumBackup,
            applyCompendiums: WorldSettingsApp.applyCompendiums,
            manageModules: WorldSettingsApp.manageModules,
            reload: WorldSettingsApp.reload
        }
    };

    static PARTS = {body: {template: `${ROOT}/templates/world-settings.hbs`}};

    profile = null;
    profileText = "";
    exportDraft = null;
    result = null;
    compendiumResult = "";
    busy = false;
    filename = "";
    error = "";

    async _prepareContext() {
        const recovery = readRecovery();
        const hasBackup = Boolean(recovery?.backup.settings.length);
        const hasCompendiumBackup = Boolean(readCompendiumBackup());
        const context = {
            busy: this.busy, error: this.error, filename: this.filename, imported: Boolean(this.profile),
            result: this.result, hasBackup, hasCompendiumBackup, hasBackups: hasBackup || hasCompendiumBackup,
            compendiumResult: this.compendiumResult,
            interrupted: recovery?.pending && !this.busy,
            canManageModules: game.user.can("SETTINGS_MODIFY"),
            exportItems: this.exportDraft?.profile.settings.map(({namespace, key, scope}) => ({
                id: `${namespace}.${key}`, scope: label(`scope.${scope}`)
            }))
        };
        if (!this.profile) return context;

        const plan = planImport(this.profile);
        this.preview = canonical(plan.changes);
        const retry = recovery?.pending && recovery.template === stagedProfile(this.profile);
        const selected = new Set(retry ? recovery.selected : []);
        const groups = new Map();
        for (const item of plan.changes) {
            const {namespace, key, scope, id, current, incoming} = item;
            const group = groups.get(namespace) ?? {id: namespace, items: []};
            group.items.push({
                id, key, title:game.i18n.localize(game.settings.settings.get(id)?.name || key), selected: selected.has(id), scope: label(`scope.${scope}`),
                current: displayValue(current), incoming: displayValue(incoming)
            });
            groups.set(namespace, group);
        }
        context.groups = [...groups.values()].sort((a, b) => a.id.localeCompare(b.id));
        context.summary = format("preview", {
            changes: plan.changes.length, unchanged: plan.unchanged, skipped: plan.skipped.length
        });
        context.hasChanges = Boolean(plan.changes.length);
        context.hasSettings = Boolean(this.profile.settings.length);
        context.modulesReady = Boolean(this.profile.modules.length && !plan.missing.length && !plan.inactive.length);
        context.skipped = issues(plan.skipped);
        context.missing = plan.missing;
        context.inactive = plan.inactive;
        if (game.user.isGM && context.canManageModules && plan.inactive.length) {
            const modules = planModuleActivation(this.profile);
            context.enableModules = modules.enable;
            context.blockedModules = modules.blocked;
        }
        const layout = planCompendiumLayout(this.profile);
        if (layout) context.compendiumLayout = {
            summary: format("compendiumPreview", {folders: layout.creates.length, packs: layout.placements.length}),
            placements: layout.placements.map(({id, path}) => ({id, path: path.join(" / ") || label("compendiumRoot")})),
            skipped: issues(layout.skipped),
            canApply: Boolean(layout.placements.length && !context.enableModules?.length)
        };
        context.sourceWorld = typeof this.profile.source.world === "string" ? this.profile.source.world : "";
        const sourceSystem = this.profile.source.system;
        if (typeof sourceSystem === "string" && sourceSystem !== game.system.id) {
            context.otherSystem = format("otherSystem", {source: sourceSystem, target: game.system.id});
        }
        return context;
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const part = this.element.querySelector(".mw-content");
        for (const group of part.querySelectorAll(".mw-group")) {
            const count = group.querySelectorAll("[data-setting]:checked").length;
            const toggle = group.querySelector("[data-group]");
            toggle.checked = count > 0 && count === group.querySelectorAll("[data-setting]").length;
            toggle.indeterminate = count > 0 && !toggle.checked;
        }
        const apply = part.querySelector('[data-action="applySettings"]');
        part.querySelector(".mw-search")?.addEventListener("input",event=>{
            const query = event.target.value.trim().toLowerCase();
            for (const group of part.querySelectorAll(".mw-group")) {
                let found = false;
                for (const row of group.querySelectorAll(".mw-item")) {
                    const match = row.textContent.toLowerCase().includes(query)
                        || row.querySelector("input").value.toLowerCase().includes(query);
                    row.hidden = !match;
                    row.nextElementSibling.hidden = !match;
                    found ||= match;
                }
                group.hidden = !found;
                group.querySelector("details").open = Boolean(query && found);
                group.querySelector("[data-group]").disabled = Boolean(query);
            }
        });
        const updateApply = () => {
            if (!apply) return;
            const count = part.querySelectorAll("[data-setting]:checked").length;
            apply.disabled = this.busy || !count;
            apply.textContent = label("apply")+" ("+count+")";
        };
        updateApply();
        part.addEventListener("toggle", () => placeSettingsWindow(this), {capture: true});
        part.addEventListener("change", event => {
            const input = event.target;
            if (input.matches("[data-profile-file]")) {
                if (input.files[0]) this.loadFile(input.files[0]).catch(console.error);
            } else if (input.matches("[data-group]")) {
                for (const item of input.closest(".mw-group").querySelectorAll("[data-setting]")) item.checked = input.checked;
            } else if (input.matches("[data-setting]")) {
                const group = input.closest(".mw-group");
                const items = [...group.querySelectorAll("[data-setting]")];
                const checked = items.filter(item => item.checked).length;
                const toggle = group.querySelector("[data-group]");
                toggle.checked = checked === items.length;
                toggle.indeterminate = checked > 0 && checked < items.length;
            }
            const download = part.querySelector('[data-action="exportSettings"]');
            if (download) download.disabled = this.busy || !part.querySelector("[data-export-setting]:checked");
            updateApply();
        });
    }

    async loadFile(file) {
        if (this.busy) return;
        this.busy = true;
        this.error = "";
        this.profile = null;
        this.profileText = "";
        this.result = null;
        this.compendiumResult = "";
        this.filename = file.name;
        try {
            const text = await file.text();
            this.profile = readProfile(text);
            this.profileText = text;
        } catch (error) {
            this.error = label(`error.${["unsupportedVersion", "duplicateSettings"].includes(error.message) ? error.message : "invalidFile"}`);
        } finally {
            this.busy = false;
        }
        await this.render();
    }

    static async reviewExport() {
        if (this.busy) return;
        try {
            this.exportDraft = this.exportDraft ? null : collectProfile("selection");
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
            ui.notifications.error(label("error.exportFailed"));
        }
        await this.render();
    }

    exportProfile(kind) {
        if (this.busy) return;
        try {
            const {profile, unreadable} = collectProfile(kind);
            downloadProfile(profile, kind);
            reportSkipped(unreadable);
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
            ui.notifications.error(label("error.exportFailed"));
        }
    }

    static async activateModules() {
        if (this.busy || !this.profileText) return;
        this.busy = true;
        this.error = "";
        let staged = false;
        try {
            const enabled = await activateProfileModules(this.profile, () => {
                stageTemplate(this);
                staged = true;
            });
            if (!enabled) return;
        } catch (error) {
            if (staged) sessionStorage.removeItem(stagedKey());
            console.error(`${C.ID} | World Settings`, error);
            this.error = label("error.activationFailed");
            return;
        } finally {
            this.busy = false;
            await this.render();
        }
        await foundry.applications.settings.SettingsConfig.reloadConfirm({world: true});
    }

    static exportSettings() {
        if (this.busy || !this.exportDraft) return;
        try {
            const selected = new Set([...this.element.querySelectorAll("[data-export-setting]:checked")].map(input => input.value));
            if (!selected.size) return;
            const {profile, unreadable} = collectProfile("selection");
            const settings = profile.settings.filter(({namespace, key}) => selected.has(`${namespace}.${key}`));
            if (settings.length) downloadProfile({...profile, settings});
            else ui.notifications.warn(label("error.exportFailed"));
            reportSkipped(unreadable);
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
            ui.notifications.error(label("error.exportFailed"));
        }
    }

    static async applySelected() {
        if (this.busy || !this.profile) return;
        const selected = new Set([...this.element.querySelectorAll("[data-setting]:checked")].map(input => input.value));
        return this.applyProfile(item => selected.has(item.id));
    }

    async applyProfile(include, full = false) {
        if (this.busy || !this.profile) return;
        const currentPlan = () => planImport(this.profile).changes;
        const plan = currentPlan();
        const preview = this.preview ?? canonical(plan);
        const changes = plan.filter(include);
        if (preview !== canonical(plan)) {
            this.error = label("error.stalePreview");
            return this.render();
        }
        if (!changes.length) return;
        this.busy = true;
        this.element.querySelector("[data-profile-file]").disabled = true;
        this.element.querySelector('[data-action="applySettings"]').disabled = true;
        this.error = "";
        this.result = null;
        try {
            if (full) {
                const selected = new Set([...this.element.querySelectorAll("[data-setting]:checked")].map(el=>el.value));
                const extra = changes.filter(item=>!selected.has(item.id)).length;
                if (!await foundry.applications.api.DialogV2.confirm({
                    window:{title:label("applyTemplate")}, modal:true, rejectClose:false,
                    content:"<p>"+game.i18n.format(prefix+".allWarning",{count:changes.length,extra})+"</p>"
                })) return;
            }
            const template = stagedProfile(this.profile);
            const prior = readRecovery();
            const retry = prior?.pending && prior.template === template;
            const components = changes.find(row => row.id === C.ID + ".components");
            const decision = components ? await confirmComponentChange(components.current, components.incoming) : "keep";
            if (!decision) return;
            if (preview !== canonical(currentPlan())) {
                this.error = label("error.stalePreview");
                return;
            }
            let recovery;
            const {applied, failed} = await applySettings(changes, backup => {
                const selected = new Set(changes.map(row => row.id));
                if (retry) {
                    const originals = new Map(prior.backup.settings.map(row => [row.namespace + "." + row.key, row]));
                    for (const id of prior.selected) selected.add(id);
                    backup.settings = [...originals.values(), ...backup.settings.filter(row => !originals.has(row.namespace + "." + row.key))];
                }
                recovery = {backup, pending: true, resume: true, template, filename: this.filename, selected: [...selected]};
                try {
                    sessionStorage.setItem(recoveryKey(), JSON.stringify(recovery));
                    sessionStorage.removeItem(stagedKey());
                } catch (error) {
                    this.error = label("error.backupFailed");
                    throw error;
                }
            }, async (id, failed) => {
                if (decision !== "reset" || id !== components.id) return true;
                if (failed.length) return false;
                this.error = label("error.cleanupPartial");
                return Boolean(await clearPlanarWorld());
            });
            if (decision === "reset" && !failed.some(row => row.id === components.id)) this.error = "";
            if (recovery) {
                const pending = failed.length > 0 || planImport(this.profile).changes.some(row => recovery.selected.includes(row.id));
                sessionStorage.setItem(recoveryKey(), JSON.stringify(pending ? {...recovery, resume: false} : {backup: recovery.backup, pending}));
                sessionStorage.removeItem(stagedKey());
            }
            this.result = {summary: format("applied", {applied, failed: failed.length}), failed: issues(failed)};
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
            this.error ||= label("error.applyFailed");
        } finally {
            this.busy = false;
            await this.render();
        }
    }

    static backup() {
        const backup = readRecovery()?.backup;
        if (backup?.settings.length) downloadProfile(backup, "before-import");
    }

    static compendiumBackup() {
        const backup = readCompendiumBackup();
        if (backup) downloadProfile(backup, "compendiums-before-import");
    }

    static async applyCompendiums() {
        if (this.busy || !this.profile || !canManageCompendiums()) return;
        this.busy = true;
        this.error = "";
        this.compendiumResult = "";
        try {
            const {folders, packs} = await applyCompendiumLayout(this.profile, prior => {
                try {
                    sessionStorage.setItem(compendiumBackupKey(), JSON.stringify(compendiumBackupProfile(prior)));
                } catch (error) {
                    this.error = label("error.backupFailed");
                    throw error;
                }
            });
            this.compendiumResult = format("compendiumApplied", {folders, packs});
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
            this.error ||= label("error.compendiumsFailed");
        } finally {
            this.busy = false;
            await this.render();
        }
    }

    static manageModules() {
        if (game.user.can("SETTINGS_MODIFY")) new foundry.applications.sidebar.apps.ModuleManagement().render({force: true});
    }

    static reload() {
        if (!this.busy) window.location.reload();
    }
}

onComponentSetup("worldSettings", () => {
    game.settings.registerMenu(C.ID, "worldSettings", {
        name: `${prefix}.title`, label: `${prefix}.open`,
        hint: `${prefix}.hint`, icon: "fa-solid fa-right-left", type: WorldSettingsApp, restricted: false
    });
    Hooks.once("ready", async () => {
        if (!game.user.isGM || !game.user.can("SETTINGS_MODIFY")) return;
        try {
            const recovery = readRecovery();
            const activation = JSON.parse(sessionStorage.getItem(stagedKey()));
            const staged = activation ?? (recovery?.resume ? {text: recovery.template, filename: recovery.filename} : undefined);
            if (!staged) return;
            const app = new WorldSettingsApp();
            app.profile = readProfile(staged.text);
            app.profileText = staged.text;
            app.filename = staged.filename;
            if (!activation) {
                const remaining = planImport(app.profile).changes.some(row => recovery.selected.includes(row.id));
                const snapshot = remaining ? {...recovery, resume: false} : {backup: recovery.backup, pending: false};
                sessionStorage.setItem(recoveryKey(), JSON.stringify(snapshot));
            }
            await app.render({force: true});
            sessionStorage.removeItem(stagedKey());
        } catch (error) {
            console.error(`${C.ID} | World Settings`, error);
        }
    });
});
