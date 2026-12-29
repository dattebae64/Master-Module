import {onComponentSetup} from "../module-selector.js";
import {Constants as C, localize, ROOT} from "../requests/constants.js";
import {bindSigilFlare, registerEffects} from "./effects.js";

const directory = `${ROOT}/assets/master-dice`;

// IDs are part of saved Dice So Nice appearances. Only translate the display names.
// Background, number, outline, edge, DSN material, number ink and optional impact sounds.
const designs = {
    planescape:  ["#0b4148", "#fff1bd", "#061922", "#dba061", "pocket_galaxy", "metal", "metal"],
    aberration:  ["#411466", "#adfff7", "#170734", "#ad7fe6", "watcher", "glowing"],
    beast:       ["#af5626", "#fff3c8", "#2c0f07", "#442111", "wood", "metal", "wood"],
    celestial:   ["#cde9ef", "#142963", "#ecffff", "#e7ae4b", "stone", "starwell"],
    construct:   ["#4c3528", "#ffedb5", "#261812", "#b88445", "metal", "glowing", "metal"],
    dragon:      ["#881521", "#ffe892", "#370413", "#db8842", "portoro", "glowing", "metal"],
    elemental:   ["#324046", "#fff5cf", "#0b151a", "#b68452", "stone", "glowing"],
    fey:         ["#472060", "#fff6ce", "#300e55", "#87e8da", "opal", "holographic"],
    fiend:       ["#290b12", "#ffcb81", "#24060e", "#db3620", "druzy", "glowing"],
    giant:       ["#51687d", "#edffff", "#101f32", "#99bed5", "druzy", "metal"],
    humanoid:    ["#172d69", "#ffedbe", "#081233", "#edbe68", "velvet", "metal"],
    monstrosity: ["#63164c", "#fff0bc", "#280522", "#df84ab", "iridescent", "metal"],
    ooze:        ["#38610b", "#f3ffac", "#0c270b", "#bcf557", "resin", "glowing"],
    plant:       ["#154d35", "#fff3a7", "#06291f", "#82bf52", "wood", "glowing", "wood"],
    undead:      ["#263442", "#adffde", "#121227", "#c5ceb0", "frosted", "paint"]
};

// These share the elemental faces. Only the surface, relief, material and ink change.
const elements = {
    fire:  ["#821e07", "#fff5a6", "#2d0905", "#ff9f31", "druzy", "glowing"],
    water: ["#056b88", "#ebffff", "#022533", "#73efdf", "resin", "glowing"],
    earth: ["#6e5031", "#fff6c1", "#1a130e", "#e0ae59", "stone", "metal"],
    air:   ["#5798ac", "#092e47", "#ddffff", "#c5fcf6", "frosted", "paint"]
};

function faces(key, sides) {
    // Keep DSN's native result order. It assembles the d4 vertices itself.
    const labels = Array.from({length: sides === 100 ? 10 : sides}, (_, i) => {
        const value = (i + 1) % 10;
        if (sides === 100) return `${value}0`;
        return String(sides === 10 ? value : i + 1);
    });
    if (key === "planescape") {
        const preset = {atlas: `${directory}/sigil.json`, labels: labels.map(n => `d${sides}-${n}.webp`)};
        if (sides === 4) {
            preset.backgrounds = {labels: Array(4).fill("d4-base.webp")};
        } else {
            // The percentile die uses the d10 mesh. Picture labels need their own light maps.
            const light = sides === 100 ? "d10-light.webp" : `d${sides}-light.webp`;
            preset.emissiveMaps = labels.map(n => sides === 20 && n === "20" ? "d20-flare.webp" : light);
            preset.emissive = 0xffffff;
            preset.emissiveIntensity = 0.42;
        }
        return preset;
    }
    if (sides === 20) labels[19] = `${directory}/${key}-20.webp`;
    return {labels};
}

function report(key, error) {
    console.error(`master-module | Master Dice | ${key}`, error);
}

const packIds = new Set(Object.keys(designs).map(key => `master-dice-${key}`));
const themeIds = new Set([...packIds, ...Object.keys(elements).map(key => `master-dice-elemental-${key}`)]);
const themeDefaults = {texture: "none", material: "auto", labelInk: "auto", font: "auto"};

// A colorset on a DicePreset locks the appearance and overrides the player's colors.
// React only to explicit selections in DSN, never to rendering a saved appearance.
function choosePackTheme({target}) {
    if (!target.matches?.("select[data-system], select[data-colorset]") || target.disabled) return;
    const id = target.value;
    if (!themeIds.has(id)) return;
    const block = target.closest(".dsn-appearance");
    if (!block || block.querySelector("[data-libraryDie]")?.value) return;
    if (!packIds.has(block.querySelector("select[data-system]")?.value)) return;
    const option = (field, value) => block.querySelector(`select[data-${field}] option[value="${value}"]`);
    if (!option("colorset", id)) return;

    // Explicit overrides from a previous custom color would hide the new theme.
    // Let DSN handle its own color pickers, preview and conversion to Custom.
    const changed = [];
    const preserve = game.settings.settings?.has(C.ID+".diceKeepStyle") && game.settings.get(C.ID,"diceKeepStyle");
    for (const [field, value] of Object.entries({...(preserve ? {} : themeDefaults), colorset: id})) {
        const select = option(field, value)?.closest("select");
        if (!select || select.value === value) continue;
        select.value = value;
        changed.push(select);
    }
    for (const select of changed) select.dispatchEvent(new Event("change", {bubbles: true}));
}

function makeTheme(key, name, [background, foreground, outline, edge, material, labelInk, sounds]) {
    return {key, id: `master-dice-${key}`, name: localize(name), sounds,
        palette: {background, foreground, outline, edge, material, labelInk}};
}

onComponentSetup("masterDice", () => {
    const dsn = game.modules.get("dice-so-nice");
    if (!dsn?.active || (Number.parseInt(dsn.version, 10) || 0) < 7) return;

    game.settings.register?.(C.ID, "diceKeepStyle", {
        scope:"user",config:true,type:Boolean,default:false,
        name:C.ID+".masterDice.keepStyle",hint:C.ID+".masterDice.keepHint"
    });
    const group = localize("masterDice.title");
    const packs = Object.entries(designs).map(([key, design]) =>
        makeTheme(key, key === "planescape" ? "masterDice.planescape" : `colorPresets.names.${key}`, design));
    const themes = packs.concat(Object.entries(elements).map(([element, design]) =>
        makeTheme(`elemental-${element}`, `masterDice.elements.${element}`, design)));

    // DSN 7 adds its own settings menu at init. Reuse its player-facing picker.
    const menu = game.settings.menus?.get("dice-so-nice.dice-so-nice");
    if (menu?.type && !menu.restricted) {
        game.settings.registerMenu(C.ID, "masterDice", {
            name: `${C.ID}.masterDice.title`, label: `${C.ID}.masterDice.open`, hint: `${C.ID}.masterDice.hint`,
            icon: "fa-solid fa-dice-d20", type: menu.type, restricted: false
        });
    }

    // One shared atlas for all surfaces and reliefs. Start it with DSN's own textures.
    async function loadTexture(dice3d, {key, id, name, palette}) {
        try {
            await dice3d.addTexture(id, {
                name, group, material: palette.material, composite: "hard-light",
                atlas: `${directory}/surfaces.json`, source: `${key}.webp`, bump: `${key}-bump.webp`
            });
            return id;
        } catch (error) {
            report(key, error);
            return "none";
        }
    }

    function loadTextures(dice3d) {
        for (const theme of themes) theme.loaded = loadTexture(dice3d, theme);
    }

    Hooks.once("diceSoNiceInit", loadTextures);
    Hooks.once("diceSoNiceReady", dice3d => {
        // DSN 7 exposes its public API here, so there is no hard import of an optional module.
        const DiceSystem = dice3d.exports?.DiceSystem;
        if (!DiceSystem?.prototype?.setMesh) return;
        if (!packs[0].loaded) loadTextures(dice3d);
        Hooks.on("renderDiceConfig", (app, html) => html.addEventListener("change", choosePackTheme));
        const fonts = foundry.applications.settings?.menus?.FontConfig?.getAvailableFontChoices?.();
        const font = fonts?.Signika ? "Signika" : "Arial";

        // Register every pack synchronously before DSN restores saved selections.
        for (const {key, name, id, sounds} of packs) {
            try {
                const system = new DiceSystem(id, name, "default", group);
                system.setMesh("chamfered").setPicture(`${directory}/${key}.webp`);
                if (sounds) system.setImpactSounds?.(sounds);
                if (key === "planescape") bindSigilFlare(system, DiceSystem.DICE_EVENT_TYPE);
                dice3d.addSystem(system);
                for (const sides of [2, 4, 6, 8, 10, 12, 20, 100]) {
                    dice3d.addDicePreset({system: id, type: `d${sides}`, ...faces(key, sides)});
                }
                // Keep the native coin symbols, relief and Fate order. DSN supplies their value maps.
                if (globalThis.CONFIG?.Dice?.terms?.c) dice3d.addDicePreset({
                    system: id, type: "dc", atlas: "modules/dice-so-nice/textures/standard.json",
                    labels: ["tail.webp", "heads.webp"], bumpMaps: ["tail_bump.webp", "heads_bump.webp"]
                });
                if (globalThis.CONFIG?.Dice?.terms?.f) dice3d.addDicePreset({
                    system: id, type: "df", labels: ["−", " ", "+"]
                });
            } catch (error) {
                report(key, error);
            }
        }
        for (const {key, name, id, palette, loaded} of themes) {
            loaded.then(texture => dice3d.addColorset({
                name: id, description: name, category: group, ...palette, texture, font, outlineWidth: 1.4
            })).catch(error => report(key, error));
        }
        try { registerEffects(dice3d); }
        catch (error) { report("effects", error); }
    });
});
