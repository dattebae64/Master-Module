import {onComponentSetup} from "../module-selector.js";
import {Constants as C, localize, ROOT} from "../requests/constants.js";

const directory = `${ROOT}/assets/master-dice`;

// IDs are part of saved Dice So Nice appearances. Only translate the display names.
const designs = {
    planescape:  ["#0b4148", "#fff1bd", "#061922", "#dba061", "metal"],
    aberration:  ["#411466", "#adfff7", "#170734", "#ad7fe6", "iridescent"],
    beast:       ["#af5626", "#fff3c8", "#2c0f07", "#442111", "wood"],
    celestial:   ["#cde9ef", "#142963", "#ecffff", "#e7ae4b", "pristine"],
    construct:   ["#4c3528", "#ffedb5", "#261812", "#b88445", "metal"],
    dragon:      ["#881521", "#ffe892", "#370413", "#db8842", "resin"],
    elemental:   ["#0d4c77", "#f0ffff", "#04172e", "#6cd9ff", "frosted"],
    fey:         ["#472060", "#fff6ce", "#300e55", "#87e8da", "iridescent"],
    fiend:       ["#290b12", "#ffcb81", "#24060e", "#db3620", "stone"],
    giant:       ["#51687d", "#edffff", "#101f32", "#99bed5", "stone"],
    humanoid:    ["#172d69", "#ffedbe", "#081233", "#edbe68", "velvet"],
    monstrosity: ["#63164c", "#fff0bc", "#280522", "#df84ab", "resin"],
    ooze:        ["#38610b", "#f3ffac", "#0c270b", "#bcf557", "resin"],
    plant:       ["#154d35", "#fff3a7", "#06291f", "#82bf52", "wood"],
    undead:      ["#263442", "#adffde", "#121227", "#c5ceb0", "stone"]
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
        if (sides === 4) preset.backgrounds = {labels: Array(4).fill("d4-base.webp")};
        return preset;
    }
    if (sides === 20) labels[19] = `${directory}/${key}-20.webp`;
    return {labels};
}

function report(key, error) {
    console.error(`master-module | Master Dice | ${key}`, error);
}

onComponentSetup("masterDice", () => {
    const dsn = game.modules.get("dice-so-nice");
    if (!dsn?.active || (Number.parseInt(dsn.version, 10) || 0) < 7) return;

    const group = localize("masterDice.title");
    const packs = Object.entries(designs).map(([key, [background, foreground, outline, edge, material]]) => ({
        key, id: `master-dice-${key}`,
        name: localize(key === "planescape" ? "masterDice.planescape" : `colorPresets.names.${key}`),
        palette: {background, foreground, outline, edge, material}
    }));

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
                name, group, material: palette.material, composite: "source-over",
                atlas: `${directory}/surfaces.json`, source: `${key}.webp`, bump: `${key}-bump.webp`
            });
            return id;
        } catch (error) {
            report(key, error);
            return "none";
        }
    }

    function loadTextures(dice3d) {
        for (const pack of packs) pack.loaded = loadTexture(dice3d, pack);
    }

    Hooks.once("diceSoNiceInit", loadTextures);
    Hooks.once("diceSoNiceReady", dice3d => {
        // DSN 7 exposes its public API here, so there is no hard import of an optional module.
        const DiceSystem = dice3d.exports?.DiceSystem;
        if (!DiceSystem?.prototype?.setMesh) return;
        if (!packs[0].loaded) loadTextures(dice3d);

        // Register every pack synchronously before DSN restores saved selections.
        for (const {key, name, id, palette, loaded} of packs) {
            try {
                const system = new DiceSystem(id, name, "default", group);
                system.setMesh("chamfered").setPicture(`${directory}/${key}.webp`);
                dice3d.addSystem(system);
                for (const sides of [2, 4, 6, 8, 10, 12, 20, 100]) {
                    dice3d.addDicePreset({system: id, type: `d${sides}`, colorset: id, ...faces(key, sides)});
                }
                loaded.then(texture => dice3d.addColorset({
                    name: id, description: name, category: group, ...palette, texture, font: "Signika", outlineWidth: 1.4
                })).catch(error => report(key, error));
            } catch (error) {
                report(key, error);
            }
        }
    });
});
