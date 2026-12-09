import test from "node:test";
import assert from "node:assert/strict";
import {applySettings, collectProfile, planImport, readProfile} from "../scripts/world-settings/profiles.js";

function setup() {
    const settings = new Map();
    const values = new Map();
    const writes = [];
    globalThis.game = {
        world: {id: "audit", title: "Test"}, system: {id: "dnd5e"}, version: "14", modules: new Map(),
        user: {id: "gm", can: () => true},
        settings: {
            settings,
            get: (namespace, key) => values.get(`${namespace}.${key}`),
            async set(namespace, key, value) {
                const id = `${namespace}.${key}`;
                writes.push(id);
                values.set(id, value);
            }
        }
    };
    return {
        values, writes,
        register(id, value, type) {
            const [namespace, key] = id.split(".");
            settings.set(id, {namespace, key, type, scope: "world"});
            values.set(id, value);
        }
    };
}

test("runtime state stays out of exports and imports of older profiles", async () => {
    const {register, writes} = setup();
    register("core.time", 100, Number);
    register("core.worldTime", 100, Number);
    register("master-module.feywildTime", {}, Object);
    register("master-module.planarEffectsWorldRules", {arcadiaStarted: 10}, Object);
    register("master-module.planarEffectsRestBefore", "normal", String);
    register("master-module.planarEffectsReset", "current", String);
    register("master-module.planarEffectsRollModes", {}, Object);
    register("master-module.planarEffectsScope", "scene", String);
    const exported = collectProfile().profile;
    assert.deepEqual(exported.settings.map(({key}) => key), ["planarEffectsRollModes", "planarEffectsScope"]);
    const settings = [...game.settings.settings.values()].slice(0, 6).map(({namespace, key, scope}) =>
        ({namespace, key, scope, value: null}));
    const old = readProfile(JSON.stringify({...exported, settings}));
    const plan = planImport(old);
    assert.deepEqual(plan.changes, []);
    assert.deepEqual(plan.skipped.map(({reason}) => reason), Array(6).fill("excluded"));
    await applySettings(old.settings, () => assert.fail("A backup should not exist for a skipped import"));
    assert.deepEqual(writes, []);
});

test("World Settings stages a complete rollback copy and defers the CPR reload", async () => {
    const {register, writes} = setup();
    register("ru-ru.translateCPR", true, Boolean);
    register("master-module.showPlanes", true, Boolean);
    const selected = collectProfile().profile.settings.map(entry => ({...entry, value: false}));
    await assert.rejects(applySettings(selected, () => { throw new Error("storage full"); }), /storage full/);
    assert.deepEqual(writes, []);
    let copy;
    const result = await applySettings(selected, backup => {
        assert.deepEqual(writes, []);
        copy = readProfile(JSON.stringify(backup));
    });
    assert.equal(result.applied, 2);
    assert.deepEqual(writes, ["master-module.showPlanes", "ru-ru.translateCPR"]);
    assert.deepEqual(planImport(copy).changes.map(({incoming}) => incoming), [true, true]);
});
