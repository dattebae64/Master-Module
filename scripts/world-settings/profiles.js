import {Constants as C} from "../requests/constants.js";
import {canManageCompendiums, collectCompendiumLayout, compendiumSetting, readCompendiumLayout} from "./compendiums.js";

// Keep the original format identifier so existing profile files still work.
const PROFILE_FORMAT = "master-world";
export const SCOPES = ["world", "user", "client"];

const excluded = new Set([
    "core.moduleConfiguration", `core.${compendiumSetting}`, "core.time", "core.worldTime",
    "master-module.queue", "master-module.requestMigrationworld", "master-module.requestMigrationclient",
    // These are live state and recovery data. Scope and roll-mode preferences are portable.
    "master-module.effectsHistory", "master-module.feywildTime", "master-module.planarEffectsWorldRules",
    "master-module.planarEffectsRestBefore", "master-module.planarEffectsReset", "master-module.dungeonMuleDecisions",
    "master-module.masterCalendarData", "master-module.calendariaHelperProgress",
    "advanced-requests.queue"
]);

const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const moduleID = /^[a-z0-9][a-z0-9_-]*$/i;
const prohibited = new Set(["__proto__", "prototype", "constructor"]);
const validID = id => typeof id === "string" && moduleID.test(id) && !prohibited.has(id);
const copy = value => JSON.parse(JSON.stringify(value));
const copyDefined = value => value === undefined ? undefined : copy(value);
const sensitiveName = /authorization|cookie|webhook|oauth|session[-_. ]?(?:key|id|token)|password|passwd|passphrase|credential|secret|api[-_. ]?key|(?:access|refresh|auth|bearer)[-_. ]?token|private[-_. ]?key|(?:^|[_.-])token$/i;

function isSensitive(key, value) {
    if (sensitiveName.test(key)) return true;
    const pending = [value];
    let budget = 1_048_576;
    while (pending.length) {
        const item = pending.pop();
        if (typeof item === "string" && /^\s*[\[{]/.test(item)) {
            budget -= item.length;
            if (budget < 0) return true;
            try { pending.push(JSON.parse(item)); }
            catch { /* Ordinary text and formulas may also start with brackets. */ }
        }
        if (typeof item === "string" && (/(?:^|\s)(?:bearer|basic)\s+\S+|https?:\/\/[^\s]+\/(?:hooks?|webhooks?)\/|[?&](?:access_token|token|key|api_key|signature|sig|x-amz-signature)=/i.test(item)
            || /^(?:[a-z][a-z0-9+.-]*:\/\/[^/\s]+@|-----BEGIN .*PRIVATE KEY-----)/i.test(item))) return true;
        if (!item || typeof item !== "object") continue;
        for (const [nestedKey, nestedValue] of Object.entries(item)) {
            if (sensitiveName.test(nestedKey)) return true;
            pending.push(nestedValue);
        }
    }
    return false;
}

function isPortable(namespace, key) {
    return namespace !== PROFILE_FORMAT && !excluded.has(`${namespace}.${key}`);
}

function supportedScope(scope) {
    return SCOPES.includes(scope);
}

function writable(scope) {
    return scope !== "world" || game.user.can("SETTINGS_MODIFY");
}

function registry() {
    return game.settings.settings;
}

function profileHeader() {
    return {
        format: PROFILE_FORMAT, version: 1, exportedAt: new Date().toISOString(),
        source: {world: game.world.title, system: game.system.id, core: game.version},
        modules: [], settings: []
    };
}

export function collectProfile(kind = "template") {
    const profile = profileHeader();
    const unreadable = [];
    if (kind === "template" || kind === "modules") {
        profile.modules = Array.from(game.modules.values()).filter(module => module.active && module.id !== PROFILE_FORMAT)
            .map(module => module.id);
    }
    if (kind === "modules") return {profile, unreadable};

    for (const config of registry().values()) {
        const {namespace, key, scope} = config;
        if (!isPortable(namespace, key) || !supportedScope(scope) || !writable(scope)) continue;
        try {
            const value = game.settings.get(namespace, key);
            if (value === undefined) unreadable.push(`${namespace}.${key}`);
            else {
                const serialized = copy(value);
                if (isSensitive(key, serialized)) unreadable.push(`${namespace}.${key}`);
                else profile.settings.push({namespace, key, scope, value: serialized});
            }
        } catch {
            unreadable.push(`${namespace}.${key}`);
        }
    }
    if (kind !== "selection" && canManageCompendiums()) {
        try {
            const layout = collectCompendiumLayout();
            if (layout.packs.length) profile.compendiumLayout = layout;
        } catch {
            unreadable.push(`core.${compendiumSetting}`);
        }
    }
    return {profile, unreadable};
}

export function compendiumBackupProfile(compendiumLayout) {
    return {...profileHeader(), compendiumLayout};
}

function legacyEntries(groups, scope) {
    const entries = [];
    for (const [namespace, settings] of Object.entries(groups)) {
        if (!isRecord(settings)) throw new Error("invalidFile");
        for (const [key, value] of Object.entries(settings)) entries.push({namespace, key, value, scope});
    }
    return entries;
}

function parseInput(data) {
    if (Array.isArray(data)) {
        // Forien settings exports also contain account data and compendium folder documents.
        const settings = [];
        let modules = [];
        for (const entry of data) {
            if (typeof entry?.key !== "string" || typeof entry.value !== "string") continue;
            const dot = entry.key.indexOf(".");
            if (dot < 1) throw new Error("invalidFile");
            let value;
            try { value = JSON.parse(entry.value); }
            catch { throw new Error("invalidFile"); }
            if (entry.key === "core.moduleConfiguration" && isRecord(value)) {
                modules = Object.keys(value).filter(id => value[id] === true);
            }
            settings.push({
                namespace: entry.key.slice(0, dot), key: entry.key.slice(dot + 1),
                scope: registry().get(entry.key)?.scope ?? null, value
            });
        }
        if (!settings.length) throw new Error("invalidFile");
        return {settings, modules, forien: true};
    }
    if (!isRecord(data)) throw new Error("invalidFile");
    if (data.format === PROFILE_FORMAT) {
        if (data.version !== 1) throw new Error("unsupportedVersion");
        if (!Array.isArray(data.settings)) throw new Error("invalidFile");
        return data;
    }
    if (Array.isArray(data.modules) && isRecord(data.settings)) {
        // World Setting Sync stores one dictionary per namespace and only world settings.
        return {modules: data.modules, settings: legacyEntries(data.settings, "world")};
    }
    throw new Error("invalidFile");
}

export function readProfile(text) {
    let data;
    try {
        data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
        throw new Error("invalidFile");
    }
    const profile = parseInput(data);
    const identities = new Set();
    for (const entry of profile.settings) {
        if (!isRecord(entry) || !validID(entry.namespace) || typeof entry.key !== "string" || !entry.key
            || entry.key.split(".").some(part => prohibited.has(part) || !part)
            || (!supportedScope(entry.scope) && !(profile.forien === true && Array.isArray(data) && entry.scope === null))
            || !Object.hasOwn(entry, "value")) throw new Error("invalidFile");
        const id = `${entry.namespace}.${entry.key}`;
        if (identities.has(id)) throw new Error("duplicateSettings");
        identities.add(id);
    }
    return {
        settings: profile.settings,
        modules: Array.isArray(profile.modules) ? [...new Set(profile.modules.filter(validID))] : [],
        source: isRecord(profile.source) ? profile.source : {},
        compendiumLayout: profile.compendiumLayout === undefined ? undefined : readCompendiumLayout(profile.compendiumLayout)
    };
}

// Persist only portable settings. Legacy Forien rows may acquire their scope after module activation.
export function stagedProfile(profile) {
    const settings = profile.settings.filter(({namespace, key, value}) =>
        isPortable(namespace, key) && !isSensitive(key, value))
        .map(({namespace, key, scope, value}) => ({namespace, key, scope, value}));
    const legacy = profile.settings.find(row => row.namespace === "core" && row.key === compendiumSetting);
    if (!profile.compendiumLayout && legacy && isRecord(legacy.value)) {
        const value = Object.fromEntries(Object.entries(legacy.value).flatMap(([id, entry]) =>
            /^[a-z0-9_.-]+$/i.test(id) && typeof entry?.folder === "string" && /^[a-z0-9]{16}$/i.test(entry.folder)
                ? [[id, {folder: entry.folder, ...(Number.isSafeInteger(entry.sort) ? {sort: entry.sort} : {})}]] : []));
        settings.push({namespace: "core", key: compendiumSetting, scope: "world", value});
    }
    if (settings.some(row => row.scope === null)) {
        return JSON.stringify([
            {key: "core.moduleConfiguration", value: JSON.stringify(Object.fromEntries(profile.modules.map(id => [id, true])))},
            ...settings.map(row => ({key: row.namespace + "." + row.key, value: JSON.stringify(row.value)}))
        ]);
    }
    const {world, system, core} = profile.source ?? {};
    return JSON.stringify({format: PROFILE_FORMAT, version: 1, source: Object.fromEntries(Object.entries({world, system, core}).filter(([, value]) => typeof value === "string")),
        settings, modules: profile.modules, compendiumLayout: profile.compendiumLayout});
}

export function canonical(value) {
    return JSON.stringify(value, (_, item) => isRecord(item)
        ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}

function validValue(config, value) {
    const pending = [value];
    while (pending.length) {
        const item = pending.pop();
        if (!item || typeof item !== "object") continue;
        for (const [key, nested] of Object.entries(item)) {
            if (prohibited.has(key)) return false;
            pending.push(nested);
        }
    }

    const type = config.type;
    if (value === null) return config.default === null || type?.nullable === true || type?.options?.nullable === true;
    if (type === Boolean) return typeof value === "boolean";
    if (type === Number) {
        const {min = -Infinity, max = Infinity, step} = config.range ?? {};
        if (!Number.isFinite(value) || value < min || value > max) return false;
        if (!Number.isFinite(step) || step <= 0) return true;
        const steps = (value - (Number.isFinite(min) ? min : 0)) / step;
        return Math.abs(steps - Math.round(steps)) <= 1e-8;
    }
    if (type === String) return typeof value === "string" && (!isRecord(config.choices) || Object.hasOwn(config.choices, value));
    if (type === Array) return Array.isArray(value);
    if (type === Object) return isRecord(value);
    return true;
}

function inspectSetting(entry) {
    const {namespace, key, scope, value} = entry;
    const id = `${namespace}.${key}`;
    const config = registry().get(id);
    if (namespace === "core" && key === compendiumSetting) return {id, reason: "compendiumDirectory"};
    if (!isPortable(namespace, key)) return {id, reason: "excluded"};
    if (!config) return {id, reason: "unregistered"};
    if (config.scope !== scope) return {id, reason: "scopeChanged"};
    if (!writable(scope)) return {id, reason: "noPermission"};
    if (!validValue(config, value)) return {id, reason: "invalidValue"};
    try {
        const current = game.settings.get(namespace, key);
        if (isSensitive(key, value) || isSensitive(key, copyDefined(current))) return {id, reason: "sensitive"};
        return {id, current, incoming: value, same: canonical(current) === canonical(value)};
    } catch {
        return {id, reason: "readFailed"};
    }
}

export function planImport(profile) {
    const changes = [];
    const skipped = [];
    let unchanged = 0;
    for (const entry of profile.settings) {
        const {id, reason, same, current, incoming} = inspectSetting(entry);
        if (reason) skipped.push({id, reason});
        else if (same) unchanged++;
        else changes.push({...entry, id, current, incoming});
    }
    const inactive = [];
    const missing = [];
    for (const id of profile.modules) {
        if (id === PROFILE_FORMAT) continue;
        const module = game.modules.get(id);
        if (!module) missing.push(id);
        else if (!module.active) inactive.push(module.title ?? id);
    }
    return {changes, skipped, unchanged, inactive, missing};
}

export async function applySettings(entries, saveBackup, beforeWrite) {
    const backup = profileHeader();
    const failed = [];
    const writes = [];
    for (const entry of entries) {
        const {namespace, key, scope} = entry;
        const {id, reason, current, incoming, same} = inspectSetting(entry);
        if (reason) {
            failed.push({id, reason});
            continue;
        }
        if (same) continue;
        if (current === undefined) {
            failed.push({id, reason: "readFailed"});
            continue;
        }
        backup.settings.push({namespace, key, scope, value: copy(current)});
        writes.push({id, namespace, key, value: copy(incoming), expected: canonical(current)});
    }

    if (writes.length) saveBackup(backup);
    // Declared reload settings and the v14 CPR translation trigger a refresh.
    const reloads = id => id === "ru-ru.translateCPR" || registry().get(id)?.requiresReload;
    writes.sort((a, b) => Number(Boolean(reloads(a.id))) - Number(Boolean(reloads(b.id))));
    let applied = 0;
    for (const {id, namespace, key, value, expected} of writes) {
        try {
            const matches = () => canonical(game.settings.get(namespace, key)) === expected;
            if (!matches() || (beforeWrite && (!await beforeWrite(id, failed) || !matches()))) {
                failed.push({id, reason: "changedDuringImport"});
                continue;
            }
            await game.settings.set(namespace, key, value);
            if (id === "master-module.components" && canonical(game.settings.get(namespace, key)) !== canonical(value)) {
                failed.push({id, reason: "writeFailed"});
                continue;
            }
            applied++;
        } catch (error) {
            console.error(`${C.ID} | World Settings | ${id}`, error);
            failed.push({id, reason: "writeFailed"});
        }
    }
    return {applied, failed};
}

export function downloadProfile(profile, kind = "settings") {
    const world = String(game.world.id).replace(/[^a-z0-9_-]/gi, "-");
    const date = new Date().toISOString().replace(/[:.]/g, "-");
    foundry.utils.saveDataToFile(JSON.stringify({...profile, settings: profile.settings.filter(row => !isSensitive(row.key, row.value))}, null, 2), "application/json", `world-settings-${world}-${kind}-${date}.json`);
}
