import {Constants as C, LEGACY_ID, LEVELS, ROOT, localize} from "./constants.js";

const SOURCES = {
    playerToken: "ufrPlayerToken", playerActor: "ufrPlayerActor", token: "ufrToken",
    actor: "ufrActor", user: "ufrUser", controlled: "ufrControlled", custom: "ufrCustom"
};
const activationSound = `${ROOT}/assets/samples/fingerSnapping.wav`;
const migrationKeys = {client: [], world: []};
const migrations = new Map();
export const requestMenuKeys = [];

export function migrateRequestSettings(scope) {
    if (!migrations.has(scope)) {
        const result = copyLegacySettings(scope).catch(error => {
            migrations.delete(scope);
            throw error;
        });
        migrations.set(scope, result);
    }
    return migrations.get(scope);
}

async function copyLegacySettings(scope) {
    const storage = game.settings.storage.get(scope);
    if (game.settings.get(C.ID, "requestMigration" + scope)) return;
    for (const key of migrationKeys[scope]) {
        if (storage.getItem(`${C.ID}.${key}`) != null) continue;
        const stored = storage.getItem(`${LEGACY_ID}.${key}`);
        if (stored == null) continue;
        let value;
        try {
            value = JSON.parse(stored);
        } catch (error) {
            console.warn(`${C.ID} | Invalid legacy setting ${key}`, error);
            continue;
        }
        if (key === "reqClickSound" || key === "customImage") value = migrateAssetPath(value);
        if (key === "queue" && Array.isArray(value)) {
            value = value.map(item => item && {...item, img: migrateAssetPath(item.img)});
        }
        await game.settings.set(C.ID, key, value);
    }
    await game.settings.set(C.ID, "requestMigration" + scope, true);
}

function migrateAssetPath(path) {
    return typeof path === "string"
        ? path.replace(/^modules\/advanced-requests\/assets\//, `${ROOT}/assets/`)
        : path;
}

export function registerRequestSettings(refreshUI) {
    function register(key, scope, type, defaultValue, options = {}) {
        migrationKeys[scope].push(key);
        if (key !== "queue" && key !== "freeScreenData") requestMenuKeys.push(key);
        game.settings.register(C.ID, key, {
            name: `master-module.settings.${key}`,
            hint: `master-module.settings.${key}Hint`,
            scope, config: false, type, default: defaultValue, ...options
        });
    }

    const volume = {range: {min: 0, max: 100, step: 1}};
    const redraw = {onChange: refreshUI};
    const {FilePathField} = foundry.data.fields;
    register("visualNovelSync", "world", Boolean, true);
    register("soundCreate", "client", Boolean, true);
    register("soundCreateVolume", "client", Number, 50, volume);
    register("soundActivate", "client", Boolean, true);
    register("soundActivateVolume", "client", Number, 50, volume);
    register("messageActivate", "client", Boolean, true);
    register("widthDependOnQueue", "client", Boolean, false, redraw);
    register("reqClickSound", "client", new FilePathField({categories: ["AUDIO"]}), activationSound);
    register("useForRequests", "client", String, "playerToken", {
        choices: Object.fromEntries(Object.entries(SOURCES).map(([key, value]) => [key, localize(`settings.${value}`)]))
    });
    register("selectedActorId", "client", String, "");
    register("customImage", "client", new FilePathField({categories: ["IMAGE"], blank: true}), "");
    register("customName", "client", String, "");
    register("chatQueueHeight", "client", Number, 60, redraw);
    register("requestsPosition", "client", String, "chat", {
        ...redraw, choices: {chat: localize("settings.qpChat"), freeScreen: localize("settings.qpFreeScreen")}
    });
    register("freeScreenZIndex", "client", Number, 10, redraw);
    for (const level of LEVELS) register(`${level}Request`, "world", Boolean, true, redraw);
    register("queue", "world", Array, []);
    register("freeScreenData", "client", Object, {}, redraw);
    for (const scope of ["world", "client"]) {
        game.settings.register(C.ID, "requestMigration" + scope, {scope, config: false, type: Boolean, default: false});
    }
}
