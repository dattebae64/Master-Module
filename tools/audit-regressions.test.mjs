import test from "node:test";
import assert from "node:assert/strict";
import {collectProfile, planImport, readProfile, stagedProfile} from "../scripts/world-settings/profiles.js";
import {currentPlanarRequest, dispelPlanarEffects, leavePlanarVisit, maintainCreatures} from "../scripts/planar-effects/outer-planes.js";
import {compactTimeHistory, wishAwayFeywildTime} from "../scripts/planar-effects/feywild.js";
import {compactDecisions} from "../scripts/dungeon-mule/requests.js";
import {confirmIdentifierUpdates} from "../scripts/troubleshooter/cat-id-fixer.js";

globalThis.Hooks = {once() {}, on() {}};
class ApplicationV2 {
    async render() {
        if (!this.capture) return;
        const context = await this._prepareContext();
        await this.capture(context);
        this.visible = context;
    }
}
globalThis.foundry = {applications: {api: {ApplicationV2, HandlebarsApplicationMixin: base => base}}};
const {WorldSettingsApp} = await import("../scripts/world-settings/app.js");
const {PlanarEffectsApp} = await import("../scripts/planar-effects/app.js");

function setup() {
    const store = new Map(), values = new Map(), registry = new Map();
    globalThis.sessionStorage = {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
        removeItem: key => store.delete(key)
    };
    globalThis.CONFIG = {};
    globalThis.ui = {notifications: {info() {}}};
    globalThis.game = {
        world: {id: "test"}, user: {id: "gm", can: () => true, isGM: true},
        system: {id: "dnd5e"}, modules: new Map(), time: {worldTime: 86400},
        scenes: new Map(), messages: new Map(), users: new Map(),
        settings: {
            settings: registry, storage: new Map([["world", {getSetting: () => null}]]),
            get: (_, key) => values.get(key),
            set: async (_, key, value) => values.set(key, value)
        },
        i18n: {localize: key => key, format: key => key}
    };
    function register(key, value, type = Number, namespace = "demo") {
        registry.set(namespace + "." + key, {namespace, key, scope: "world", type});
        values.set(key, value);
    }
    function windowFor(profile) {
        const app = new WorldSettingsApp();
        return Object.assign(app, {profile, element: {querySelector: () => ({})}});
    }
    const recovery = () => JSON.parse(store.get("master-module.world-settings.recovery.test.gm"));
    return {register, values, recovery, windowFor};
}

test("retry after a partial import preserves the full original snapshot and selection across reload", async t => {
    const {register, values, recovery, windowFor} = setup();
    register("a", 1);
    register("b", 2);
    register("c", 3);
    const profile = collectProfile().profile;
    profile.settings.forEach(row => row.value += 10);
    const write = game.settings.set;
    game.settings.set = async (...args) => {
        if (args[1] === "b") throw Error("Cancelled");
        await write(...args);
    };
    t.mock.method(console, "error", () => {});
    await windowFor(profile).applyProfile(row => row.key !== "c");
    assert.equal(recovery().pending, true);
    game.settings.set = write;
    const resumed = windowFor(readProfile(recovery().template));
    const {groups} = await resumed._prepareContext();
    assert.deepEqual(groups[0].items.map(row => [row.key, row.selected]), [["b", true], ["c", false]]);
    await resumed.applyProfile(row => row.key === "b");
    assert.equal(recovery().pending, false);
    assert.deepEqual(recovery().backup.settings.map(row => row.value), [1, 2]);
    await windowFor(recovery().backup).applyProfile(() => true);
    assert.deepEqual([...values.values()], [1, 2, 3]);
});

test("export, staged template and import exclude sensitive data and reject invalid null objects", () => {
    const {register} = setup();
    register("integration", {headers: {Authorization: "Bearer example"}}, Object);
    register("url", "https://example.invalid/hooks/example", String);
    register("options", {}, Object);
    const {profile} = collectProfile();
    assert.deepEqual(profile.settings.map(row => row.key), ["options"]);
    profile.settings[0].value = null;
    profile.settings.push({namespace: "demo", key: "integration", scope: "world", value: {oauth: "example"}});
    assert.equal(stagedProfile(profile).includes("example"), false);
    assert.deepEqual(planImport(profile).skipped.map(row => row.reason), ["invalidValue", "sensitive"]);
});

test("cancelling the component cleanup prompt keeps Planar Effects enabled on import", async () => {
    const {register, values, windowFor} = setup();
    register("components", {}, Object, "master-module");
    const {profile} = collectProfile();
    profile.settings[0].value = {planarEffects: false};
    foundry.applications.api.DialogV2 = {wait: async () => "cancel"};
    await windowFor(profile).applyProfile(() => true);
    assert.deepEqual(values.get("components"), {});
});

test("dispel composes both orders of Abyss and other alignments without undoing a manual edit", () => {
    for (const [first, second, current, expected] of [
        ["LG", "CE", "CE", "CN"], ["CE", "LN", "LN", "CN"], ["LG", "CE", "TN", "TN"]
    ]) {
        const abyssFirst = first === "CE";
        const abyss = {original: abyssFirst ? "CN" : first, applied: "CE"};
        const other = {kind: abyssFirst ? "mechanusOrder" : "bytopia",
            original: abyssFirst ? first : "CN", applied: abyssFirst ? second : first};
        const actor = {id: "a", system: {details: {alignment: current}},
            getFlag: (_, key) => key === "abyssAlignment" ? abyss : undefined,
            effects: [{id: "effect", getFlag: () => other}, {id: "abyss", getFlag: () => ({kind: "abyss"})}]};
        const writes = dispelPlanarEffects(actor).flatMap(op => op.updates ?? []);
        assert.equal(writes.length, 1);
        assert.equal(writes[0]["system.details.alignment"], expected);
        assert.equal(writes[0]["flags.master-module.-=abyssAlignment"], null);
    }
});

test("visit-bound saves expire on a return to the same plane but longing persists", () => {
    const {values} = setup();
    values.set("planarEffectsReset", "");
    game.scenes.set("s", {getFlag: () => ({outerPlane: "bytopia", visitId: "new"})});
    const card = {sceneId: "s", plane: "bytopia", kind: "bytopia", visitId: "old"};
    assert.equal(currentPlanarRequest(card), false);
    assert.equal(currentPlanarRequest({...card, visitId: "new"}), true);
    assert.equal(currentPlanarRequest({...card, kind: "arboreaLonging"}), true);
});

test("world departures skip absent characters even when nothing is selected", async () => {
    const {values} = setup();
    values.set("planarEffectsScope", "world");
    const scene = game.scenes.active = {id: "s", tokens: [], getFlag: () => ({})};
    game.users.set("owner", {active: true, character: {type: "character", uuid: "Actor.off",
        effects: [{getFlag: () => ({kind: "mechanusOrder", sceneId: "s"})}]}});
    foundry.documents = {modifyBatch: () => assert.fail("off-scene write")};
    await leavePlanarVisit("mechanusOrder", scene);
});

test("Wish reverses the applied time even with a newer unapplied card", async () => {
    const {values} = setup();
    values.set("feywildTime", {a: {applied: true, seconds: 86400, sequence: 1}});
    for (const id of ["a", "b"]) game.messages.set(id, {id, author: game.user, getFlag: () => ({days: 1, ratio: "day"})});
    let writes;
    foundry.documents = {modifyBatch: async operations => {
        writes = operations.map(op => JSON.parse(op.data[0].value));
        return operations.map(() => [{}]);
    }};
    await wishAwayFeywildTime([{}]);
    assert.deepEqual(writes, [0, {a: {cancelled: true}}]);
});

test("ID Fixer identifies an unwritten item in a partially returned batch", async () => {
    const rows = ["first", "second"].map(id => ({id, status: "match", proposed: "magic-missile"}));
    const actor = {items: new Map([["first", {system: {identifier: "magic-missile"}}]]),
        updateEmbeddedDocuments: async () => [{id: "first"}]};
    const result = await confirmIdentifierUpdates({preview: rows, selected: new Set(["first", "second"]),
        confirm: async () => true, canEdit: () => true, reload: async () => ({actor, rows})});
    assert.deepEqual(result, {failed: ["second"]});
});

test("compaction retains active receipts and undos even after thousands of operations", () => {
    const records = Object.fromEntries(Array.from({length: 5000}, (_, i) => ["id" + i, {revision: 2, keys: ["coin:gp"]}]));
    const users = new Map([["player", {getFlag: () => [{id: "id0"}]}]]);
    const {player} = compactDecisions({player: records}, users);
    assert.equal(Object.keys(player).length, 65);
    assert.deepEqual(player.id0, records.id0);
    const active = {applied: true, seconds: 67, sequence: 45};
    assert.deepEqual(compactTimeHistory({...records, active}), {active});
});

test("a failed actor does not stop the next actor's timer", async () => {
    const visited = [];
    await assert.rejects(maintainCreatures([{uuid: "bad"}, {uuid: "next"}], async actor => {
        visited.push(actor.uuid);
        if (actor.uuid === "bad") throw Error("write failed");
    }), AggregateError);
    assert.deepEqual(visited, ["bad", "next"]);
});

test("a delayed old scene render cannot replace the Modern Arcadia clock after canvasReady", async () => {
    const {values} = setup();
    values.set("planarEffectsScope", "world");
    values.set("planarEffectsWorldRules", {outerPlane: "arcadia", arcadiaLightClock: "world"});
    game.time.worldTime = 18 * 3600 + 42 * 60;
    const scene = {id: "new", name: "new", getFlag: () => ({}), canUserModify: () => true};
    game.scenes.active = scene;
    game.scenes.viewed = {...scene, id: "old", name: "old"};
    const app = new PlanarEffectsApp();
    app.section = "planes";
    const started = Promise.withResolvers();
    const wait = Promise.withResolvers();
    app.capture = async ctx => {
        if (ctx.sceneName === "old") {
            started.resolve();
            await wait.promise;
        }
    };
    const first = app.render();
    await Promise.race([started.promise, first]);
    game.scenes.viewed = scene;
    const second = app.render();
    await new Promise(resolve => setImmediate(resolve));
    wait.resolve();
    await Promise.all([first, second]);
    assert.equal(app.visible.pane.arcadiaModern, true);
    assert.equal(app.visible.pane.onScene, true);
    assert.equal(app.visible.pane.arcadiaClock, "18:42");
});

test("failed backup suppresses all planar writes and stale settings require a fresh preview", async t => {
    const {register, values, windowFor} = setup();
    register("components", {}, Object, "master-module");
    register("other", 2);
    register("textOptions", JSON.stringify({nested: {apiKey: "test-only"}}), String);
    const {profile} = collectProfile();
    assert.equal(stagedProfile(profile).includes("test-only"), false);
    profile.settings.find(row => row.key === "components").value = {planarEffects: false};
    const app = windowFor(profile);
    foundry.applications.api.DialogV2 = {wait: async () => "reset"};
    const changes = [];
    game.settings.set = async (_, key) => changes.push(key);
    foundry.documents = {modifyBatch: async () => changes.push("batch")};
    foundry.utils = {randomID: () => "new"};
    sessionStorage.setItem = () => { throw Error("No quota"); };
    t.mock.method(console, "error", () => {});
    await app._prepareContext();
    await app.applyProfile(() => true);
    assert.match(app.error, /backupFailed/);
    assert.deepEqual(changes, []);
    values.set("other", 21);
    await app.applyProfile(() => true);
    assert.match(app.error, /stalePreview/);
    assert.deepEqual(changes, []);
    await app._prepareContext();
    foundry.applications.api.DialogV2.wait = async () => { values.set("other", 22); return "reset"; };
    await app.applyProfile(() => true);
    assert.match(app.error, /stalePreview/);
    assert.deepEqual(changes, []);
});

test("scene reset only removes effects originating on that scene, even for shared offline heroes", async () => {
    const {resetPlanarInfluences} = await import("../scripts/planar-effects/outer-planes.js");
    const {values} = setup();
    values.set("planarEffectsScope", "scene");
    const actor = {id: "hero", uuid: "Actor.hero", type: "character", system: {details: {alignment: "NG"}}};
    actor.effects = ["A", "B", null].map(sceneId => ({
        id: "gravity-" + sceneId, parent: actor, statuses: new Set(),
        getFlag: (_, key) => key === "outerPlanarEffect" ? {kind: "gravity", sceneId} : null
    }));
    actor.effects.get = () => null;
    const a = {id: "A", tokens: [], canUserModify: () => true, getFlag: () => ({})};
    const b = {...a, id: "B", tokens: [{actorLink: true, actor}]};
    game.actors = new Map([[actor.id, actor]]);
    game.scenes = Object.assign(new Map([["A", a], ["B", b]]), {active: a});
    game.users = [{active: false, character: actor}];
    CONFIG.ActiveEffect = {documentClass: {ID: {EXHAUSTION: "ex"}}};
    const removed = [];
    foundry.utils = {randomID: () => "new"};
    foundry.documents = {modifyBatch: async operations => operations.map(op => {
        if (op.ids) removed.push(...op.ids);
        return op.ids ?? op.updates;
    })};
    assert.ok(await resetPlanarInfluences(a, "scene"));
    assert.deepEqual(removed, []);
    a.tokens.push({actorLink: true, actor});
    assert.ok(await resetPlanarInfluences(a, "scene"));
    assert.deepEqual(removed, ["gravity-A"]);
    removed.length = 0;
    assert.ok(await resetPlanarInfluences(a, "world"));
    assert.deepEqual(removed.sort(), ["gravity-A", "gravity-B", "gravity-null"]);
});

test("empty profiles do not block other saves and Hades cards expire on rule disable", async () => {
    const {requestPlayerSaves} = await import("../scripts/planar-effects/outer-planes.js");
    const {values} = setup();
    const hero = id => ({uuid: "Actor." + id, type: "character", system: {details: {alignment: "NG"}}, testUserPermission: () => true});
    const a = hero("a"), b = hero("b");
    const state = {outerPlane: "hades", hadesTransformation: true, visitId: "visit"};
    const scene = {id: "s", tokens: [{actor: a}, {actor: b}], getFlag: () => ({})};
    game.scenes.active = scene;
    game.scenes.set(scene.id, scene);
    game.users = [a, null, b].map((character, i) => ({id: String(i), active: true, isGM: false, character}));
    values.set("planarEffectsScope", "world");
    values.set("planarEffectsWorldRules", state);
    values.set("planarEffectsReset", "");
    foundry.utils = {randomID: () => "random"};
    const targets = [];
    CONFIG.DND5E = {abilities: {wis: {label: "wis"}}};
    CONFIG.ChatMessage = {documentClass: {createDocuments: async docs => {
        targets.push(...docs.map(doc => doc.system.targets[0].actor));
        return docs;
    }}};
    assert.equal(await requestPlayerSaves("elysium", scene), 2);
    assert.deepEqual(targets, ["Actor.a", "Actor.b"]);
    const card = {sceneId: "s", kind: "hadesTransformation", plane: "hades", visitId: "visit"};
    assert.ok(currentPlanarRequest(card, a));
    state.hadesTransformation = false;
    assert.equal(currentPlanarRequest(card, a), false);
    state.hadesTransformation = true;
    scene.tokens = [];
    assert.equal(currentPlanarRequest(card, a), false);
    assert.equal(await requestPlayerSaves("elysium", scene), 0);
});

test("a corrupt overlay stops scene creation with the draft and offending filename intact", async t => {
    setup();
    const {SceneImportApp} = await import("../scripts/master-macros/scene-import.js");
    let creates = 0;
    CONFIG.Scene = {documentClass: {canUserCreate: () => true, create: () => creates++}};
    game.i18n.format = (_, values) => values.file;
    const decoded = [];
    globalThis.Image = class {
        naturalWidth = 100;
        naturalHeight = 100;
        async decode() {
            decoded.push(this.src);
            if (this.src === "bad.webp") throw Error("corrupt");
        }
    };
    t.mock.method(console, "error", () => {});
    const app = new SceneImportApp();
    app.sceneName = "Stages";
    app.images = ["background.webp", "ok.webp", "bad.webp"].map(src => ({src, name: src}));
    await SceneImportApp.createScene.call(app);
    assert.deepEqual(decoded, app.images.map(image => image.src));
    assert.equal(app.status, "bad.webp");
    assert.equal(creates, 0);
    assert.equal(app.busy, false);
});
