import {Constants as C, ROOT} from "../requests/constants.js";
import {intensity} from "./weather.js";

// Use the applied result, not today's season or a GM's unconfirmed preview.
export function weatherTracks(state, weather) {
    if (!state?.config?.audio || (!state.dice && !state.conditions) || state.effect !== weather) return [];
    const {dice, conditions} = state;
    const tracks = [];
    const oldCalm = !conditions && !state.weatherTable && state.config.edition === "2024" && dice.wind <= 14;
    const wind = conditions ? conditions.wind : oldCalm ? "none" : intensity(dice.wind);
    if (wind === "light") tracks.push("breeze");
    if (wind === "strong") tracks.push("wind");
    const heavy = (conditions ? conditions.precipitation : intensity(dice.precipitation)) === "strong";
    if (weather === "rain" || weather === "rainStorm") tracks.push(heavy ? "downpour" : "rain");
    if (weather === "snow" || weather === "blizzard") tracks.push(heavy ? "blizzard" : "snow");
    return tracks;
}

const warn = reason => console.warn(C.ID + " | Weather Report audio", reason);

// Each client follows its own canvas. No broadcast, playlist or ambient sound documents.
export function registerAmbience(enabled = true) {
    const active = new Map();
    let scene;
    game.settings.register(C.ID, "weatherWindTrack", {
        scope: "world", config: false, restricted: true, type: String, default: "wind",
        name: C.ID + ".weatherReport.windTrack",
        choices: {wind: C.ID + ".weatherReport.rocks", "wind-atacama": C.ID + ".weatherReport.atacama"},
        onChange: () => enabled && sync()
    });
    game.settings.register(C.ID, "weatherVolume", {
        scope: "world", config: false, restricted: true, type: Number, default: 65,
        name: C.ID + ".weatherReport.volume", hint: C.ID + ".weatherReport.volumeHint",
        range: {min: 0, max: 100, step: 1},
        onChange(value) {
            for (const {sound} of active.values()) {
                if (sound) sound.volume = value / 100;
            }
        }
    });
    if (!enabled) return;
    const volume = () => game.settings.get(C.ID, "weatherVolume") / 100;

    async function start(track, entry) {
        const current = () => active.get(track) === entry;
        try {
            const audio = game.audio;
            await audio.unlock;
            if (!current()) return;
            if (!audio.environment) throw new Error("Environment audio channel unavailable");
            const sound = audio.create({
                src: ROOT + "/assets/weather-report/" + track + ".mp3",
                context: audio.environment, singleton: false
            });
            await sound.load();
            if (!current()) return;
            const initial = volume();
            await sound.play({loop: true, fade: 1200, volume: initial});
            if (current() && volume() !== initial) sound.volume = volume();
            // A scene change may also happen while playback is starting.
            if (current()) entry.sound = sound;
            else await sound.stop();
        } catch (reason) {
            if (current()) active.delete(track);
            warn(reason);
        }
    }

    function sync() {
        const state = scene?.getFlag(C.ID, "weatherReport");
        const wanted = weatherTracks(state, scene?.weather).map(track =>
            track === "wind" && game.settings.get(C.ID, "weatherWindTrack") === "wind-atacama" ? "wind-atacama" : track);
        for (const [track, entry] of active) {
            if (wanted.includes(track)) continue;
            active.delete(track);
            entry.sound?.stop({fade: 450}).catch(warn);
        }
        for (const track of wanted) {
            if (active.has(track)) continue;
            const entry = {};
            active.set(track, entry);
            void start(track, entry);
        }
    }

    Hooks.on("canvasReady", canvas => {
        scene = canvas.scene;
        sync();
    });
    Hooks.on("updateScene", updated => {
        if (scene === updated) sync();
    });
    Hooks.on("canvasTearDown", () => {
        scene = undefined;
        sync();
    });
}
