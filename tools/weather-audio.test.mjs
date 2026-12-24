import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {setImmediate as tick} from "node:timers/promises";
import {registerAmbience, weatherTracks} from "../scripts/weather-report/ambience.js";

const state = (effect, wind, precipitation, edition = "2014") => ({
    effect, config: {edition, audio: true}, dice: {wind, precipitation}
});

test("Weather audio follows applied dice, both editions and precipitation fallback presets", () => {
    const tracks = (...args) => weatherTracks(state(...args), args[0]);
    assert.deepEqual(tracks("", 1, 1), []);
    assert.deepEqual(tracks("", 14, 1), ["breeze"]);
    assert.deepEqual(tracks("", 12, 1, "2024"), []);
    for (const wind of [13, 14]) {
        const old = state("", wind, 1, "2024");
        assert.deepEqual(weatherTracks(old, ""), []);
        assert.deepEqual(weatherTracks({...old, weatherTable: 2}, ""), ["breeze"]);
    }
    assert.deepEqual(tracks("", 15, 1, "2024"), ["breeze"]);
    assert.deepEqual(tracks("rain", 18, 15), ["wind", "rain"]);
    assert.deepEqual(tracks("rainStorm", 1, 20), ["downpour"]);
    assert.deepEqual(tracks("snow", 1, 16), ["snow"]);
    assert.deepEqual(tracks("blizzard", 15, 20), ["breeze", "blizzard"]);
    assert.deepEqual(tracks("snow", 1, 20), ["blizzard"]);
    assert.deepEqual(tracks("rain", 1, 20), ["downpour"]);
    assert.deepEqual(weatherTracks(undefined, "rain"), []);
    assert.deepEqual(weatherTracks(state("rain", 19, 16), "fog"), []);
    assert.deepEqual(weatherTracks({...state("rain", 19, 16), dice: null}, "rain"), []);
    for (const id of ["wind", "breeze", "rain", "downpour", "snow", "blizzard", "wind-atacama"]) {
        const bytes = readFileSync(new URL("../assets/weather-report/" + id + ".mp3", import.meta.url));
        assert.ok(bytes.subarray(0, 3).toString() === "ID3" || (bytes.readUInt16BE() & 0xffe0) === 0xffe0);
    }
});

test("Manual and chaotic weather play the chosen conditions without any DMG dice", () => {
    const saved = {config: {audio:true}, dice:null, effect:"rain"};
    for (const mode of ["chaos", "manual"]) {
        saved.conditions = {mode, precipitation:"strong", wind:"light"};
        assert.deepEqual(weatherTracks(saved, "rain"), ["breeze", "downpour"]);
        assert.deepEqual(weatherTracks(saved, "snow"), []);
        assert.deepEqual(weatherTracks({...saved,config:{audio:false}}, "rain"), []);
    }
});

function client({unlock, load, start} = {}) {
    const hooks = {}, playing = new Set(), starts = [];
    globalThis.Hooks = {on: (name, fn) => hooks[name] = fn};
    const environment = {};
    const levels = [];
    globalThis.game = {user: {isGM:false}, settings: {
        register(_id, key, config) { this[key] = config; },
        get(_id, key) { return this[key].value ?? this[key].default; }
    }, audio: {
        unlock, environment,
        create(options) {
            assert.equal(options.context, environment);
            assert.equal(options.singleton, false);
            const id = options.src.split("/").pop();
            return {
                set volume(value) { levels.push(value); },
                async load() { await load; },
                async play({loop, volume, fade}) {
                    assert.ok(loop && volume === 0.65 && fade > 0);
                    starts.push(id);
                    await start;
                    playing.add(id);
                },
                async stop() { playing.delete(id); }
            };
        }
    }};
    registerAmbience();
    const scene = {weather: "rain", state: state("rain", 17, 15), getFlag() {return this.state;}};
    hooks.canvasReady({scene});
    return {scene, hooks, playing, starts, levels};
}

test("A player hears only their viewed scene, with no duplicate loops or unwanted changes to other sounds", async () => {
    const {scene, hooks, playing, starts, levels} = client();
    await tick();
    assert.deepEqual([...playing], ["breeze.mp3", "rain.mp3"]);
    game.settings.weatherVolume.onChange(17);
    assert.deepEqual(levels, [0.17, 0.17]);
    hooks.updateScene({...scene, weather: "fog"});
    hooks.updateScene(scene);
    hooks.canvasReady({scene});
    await tick();
    assert.equal(starts.length, 2);
    scene.state.dice.wind = 19;
    hooks.updateScene(scene);
    await tick();
    assert.deepEqual([...playing], ["rain.mp3", "wind.mp3"]);
    assert.equal(starts.length, 3);
    game.settings.weatherWindTrack.value = "wind-atacama";
    game.settings.weatherWindTrack.onChange();
    await tick();
    assert.deepEqual([...playing], ["rain.mp3", "wind-atacama.mp3"]);
    assert.equal(starts.filter(id => id === "rain.mp3").length, 1);
    scene.state.config.audio = false;
    hooks.updateScene(scene);
    assert.equal(playing.size, 0);
    scene.state.config.audio = true;
    hooks.updateScene(scene);
    await tick();
    assert.equal(playing.size, 2);
    scene.weather = "fog";
    hooks.updateScene(scene);
    assert.equal(playing.size, 0);
});

test("Changing scenes cancels stale audio during browser unlock, loading or playback startup", async () => {
    for (const step of ["unlock", "load", "start"]) {
        let resume;
        const {hooks, playing, starts} = client({[step]:new Promise(resolve => { resume = resolve; })});
        await tick();
        hooks.canvasTearDown();
        hooks.canvasReady({scene: {weather:"snow", getFlag: () => state("snow", 1, 16)}});
        resume();
        await tick();
        assert.deepEqual([...playing], ["snow.mp3"]);
        if (step !== "start") assert.deepEqual(starts, ["snow.mp3"]);
        hooks.canvasTearDown();
        assert.equal(playing.size, 0);
    }
});
