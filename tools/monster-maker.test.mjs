import test from "node:test";
import assert from "node:assert/strict";
import {exportScale, marginScale, canReplace, monsterChanges, saveMonster} from "../scripts/monster-maker/monster.js";

const modes = {OWNER_HOVER: 20, HOVER: 30};
const draft = {name: "  Воин  ", scale: 2, token: "guard.webp"};

test("Monster Maker applies both Tokenatra scales, exact names and a portrait fallback", () => {
    for (const scale of [1, 2, 3]) {
        const {prototypeToken: token, name, img} = monsterChanges({...draft, scale}, modes);
        assert.equal(name, "Воин");
        assert.equal(token.name, name);
        assert.equal(token.displayName, modes.OWNER_HOVER);
        assert.equal(img, draft.token);
        assert.deepEqual(token.texture, {src: draft.token, scaleX: scale, scaleY: scale});
        assert.deepEqual(token.ring, {enabled: true, subject: {scale, texture: draft.token}});
        assert.equal(token.randomImg, false);
        assert.equal(token.appendNumber, false);
        assert.equal(token.prependAdjective, false);
    }
    assert.throws(() => monsterChanges({...draft, scale: 4}, modes));
    assert.throws(() => monsterChanges({...draft, name: " "}, modes));
});

test("separate portrait, dynamic subject and public name are independent options", () => {
    const data = monsterChanges({...draft, portrait: "face.webp", everyone: true, dynamic: true}, modes);
    assert.equal(data.img, "face.webp");
    assert.equal(data.prototypeToken.displayName, modes.HOVER);
    assert.deepEqual(data.prototypeToken.ring, {enabled: true, subject: {scale: 2, texture: draft.token}});
    const original = monsterChanges({...draft, token: ""}, modes);
    assert.equal("img" in original, false);
    assert.equal("src" in original.prototypeToken.texture, false);
    assert.deepEqual(original.prototypeToken.ring, {subject: {scale: 2}});
});

function setup() {
    const source = {
        _id: "base", name: "Guard", type: "npc", folder: "old", ownership: {player: 3},
        system: {attributes: {hp: {value: 32}}}, items: [{_id: "sword"}], effects: [{origin: "sword"}],
        prototypeToken: {width: 2, height: 2, texture: {src: "old.webp"}, ring: {enabled: true}}
    };
    const actor = {
        id: "base", documentName: "Actor", prototypeToken: source.prototypeToken, canUserModify: () => true,
        toObject: () => structuredClone(source), update: async changes => changes
    };
    const actors = new Map([[actor.id, actor]]);
    actors.fromCompendium = doc => doc.toObject();
    globalThis.game = {user: {isGM: true}, actors};
    globalThis.CONST = {TOKEN_DISPLAY_MODES: modes};
    globalThis.CONFIG = {Actor: {documentClass: {
        canUserCreate: () => true, create: async (data, options) => ({data, options})
    }}};
    globalThis.foundry = {utils: {mergeObject: (data, changes) => ({
        ...data, ...changes, prototypeToken: {...data.prototypeToken, ...changes.prototypeToken}
    })}};
    return {actor, source};
}

test("compendium copy keeps stats, embedded IDs and footprint without modifying or sharing the original", async () => {
    const {actor, source} = setup();
    actor.pack = "monsters.guard";
    const {data, options} = await saveMonster(actor, draft);
    assert.equal(options.keepEmbeddedIds, true);
    for (const key of ["items", "effects", "system"]) assert.deepEqual(data[key], source[key]);
    for (const key of ["_id", "ownership", "folder"]) assert.equal(key in data, false);
    assert.equal(data.prototypeToken.width, 2);
    assert.equal(source.prototypeToken.texture.src, "old.webp");
    assert.equal(source.name, "Guard");
    await assert.rejects(saveMonster(actor, draft, true));
});

test("world edits require the same live editable actor and never touch other fields", async () => {
    const {actor} = setup();
    assert.equal(canReplace(actor), true);
    const changes = await saveMonster(actor, draft, true);
    assert.deepEqual(Object.keys(changes.prototypeToken).sort(), ["randomImg", "ring", "texture"]);
    assert.equal(changes.img, undefined);
    assert.deepEqual(await saveMonster(actor, {name:"Alias",scale:null}, true), {name:"Alias"});
    assert.equal((await saveMonster(actor, draft)).data.folder, "old");
    actor.isToken = true;
    await assert.rejects(saveMonster(actor, draft, true));
    actor.isToken = false;
    game.actors.clear();
    await assert.rejects(saveMonster(actor, draft, true));
    game.user.isGM = false;
    await assert.rejects(saveMonster(actor, draft));
});

test("Auto prefers explicit markers and distinguishes ambiguous Tokenatra dimensions", () => {
    assert.equal(exportScale("tokens/guard-x2.webp?v=1", 1536, 1536), 2);
    assert.equal(exportScale("guard_3x.png"), 3);
    assert.equal(exportScale("fox2.webp", 1024, 1024), null);
    assert.equal(exportScale("a.webp", 1536, 1536), 3);
    assert.equal(exportScale("a.webp", 4096, 4096), 2);
    assert.equal(exportScale("a.webp", 1536, 900), null);
});

test("Auto estimates scale from alpha bounds and ignores faint stray pixels", () => {
    const data = new Uint8ClampedArray(120 * 120 * 4);
    data[3] = 15;
    for (const [size, scale] of [[0, null], [40, 3], [60, 2], [120, 1]]) {
        for (let x = 60 - size / 2; x < 60 + size / 2; x++) data[(60 * 120 + x) * 4 + 3] = 255;
        assert.equal(marginScale({width: 120, height: 120, data}), scale);
    }
});

test("Actor linking is independent of artwork and the default ring can be disabled", () => {
    for (const actorLink of [true, false]) {
        const {prototypeToken} = monsterChanges({...draft, actorLink, dynamic: false}, modes);
        assert.equal(prototypeToken.actorLink, actorLink);
        assert.equal(prototypeToken.ring.enabled, false);
        assert.equal(prototypeToken.ring.subject.texture, null);
        const unchanged = monsterChanges({...draft, actorLink, token: ""}, modes).prototypeToken;
        assert.equal(unchanged.actorLink, actorLink);
        assert.equal(unchanged.ring.enabled, undefined);
    }
});

test("automatic scale without a new token leaves the prototype's axes and ring untouched", () => {
    const data = monsterChanges({name: "Renamed", token: "", scale: null}, modes);
    assert.equal("texture" in data.prototypeToken, false);
    assert.equal("ring" in data.prototypeToken, false);
    const manual = monsterChanges({name: "Renamed", token: "", scale: 2}, modes);
    assert.equal(manual.prototypeToken.ring.subject.scale, 2);
});
