import {onComponentSetup} from "./module-selector.js";
import {Constants as C, localize} from "./requests/constants.js";

const PALETTES = {
    types: {
        aberration: "#6B2D5B",
        beast: "#8B4513",
        celestial: "#FFD700",
        construct: "#A0A0A0",
        dragon: "#B22222",
        elemental: "#FF4500",
        fey: "#32CD32",
        fiend: "#8B0000",
        giant: "#696969",
        humanoid: "#4682B4",
        monstrosity: "#556B2F",
        ooze: "#9ACD32",
        plant: "#228B22",
        undead: "#2F4F4F",
    },
    planes: {
        water: "#1A8A9A",
        air: "#6EC6FF",
        fire: "#FF4D00",
        earth: "#8B5A2B",
        ice: "#A8D8EA",
        sludge: "#6B4F3A",
        ash: "#A0A0A0",
        magma: "#E85D04",
        ethereal: "#D8D0F0",
        astral: "#C8C8D8",
        feywild: "#7CFF6B",
        shadowfell: "#1E1E2A",
        celestia: "#F5E6A8",
        bytopia: "#A8E6CF",
        elysium: "#7EC8E3",
        beastlands: "#3D8B40",
        arborea: "#C77DFF",
        ysgard: "#E74C3C",
        limbo: "#9B59B6",
        pandemonium: "#5D3A9B",
        abyss: "#6B0F1A",
        gehenna: "#A93226",
        hades: "#7F8C8D",
        nineHells: "#7B1E1E",
        acheron: "#5D6D7E",
        mechanus: "#BDC3C7",
        arcadia: "#82E0AA",
        material: "#8FBA76",
        elementalChaos: "#D8894A",
        carceri: "#983345",
        outlands: "#C6A974",
    },
};

const paletteKeys = {types: "showCreatureTypes", planes: "showPlanes"};
export const colorMenuKeys = Object.values(paletteKeys);
const colorSelectors = "color-picker, input[type=color], input:not([type]), input[type=text]";
const colorName = /(?:colou?r|tint|hex)$/i;
const hexValue = /^#?(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const hexExample = /^#?(?:RRGGBB(?:AA)?|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const mounted = new WeakMap();
const mountedPalettes = new Set();

function activePalettes() {
    return Object.entries(PALETTES).filter(([key]) => game.settings.get(C.ID, paletteKeys[key]));
}

function refreshPalettes() {
    const palettes = activePalettes();
    for (const wrapper of mountedPalettes) {
        if (wrapper.isConnected) wrapper.updatePalettes(palettes);
        else wrapper.dispose();
    }
}

Hooks.once("init", () => {
    for (const key of colorMenuKeys) {
        game.settings.register(C.ID, key, {
            name: `${C.ID}.colorPresets.${key}`,
            hint: `${C.ID}.colorPresets.${key}Hint`,
            scope: "world", config: false, type: Boolean, default: true, onChange: refreshPalettes
        });
    }
});

function isHexInput(field) {
    if (/^color$/i.test(field.dataset.dtype ?? field.dataset.type ?? "")) return true;
    if (hexExample.test(field.placeholder) && /^(?:#|RRGGBB)/i.test(field.placeholder)) return true;
    if (![field.name, field.id].some(name => colorName.test(name))) return false;
    return !field.value || [field.value, field.placeholder].some(value => hexValue.test(value))
        || /#|a-f/i.test(field.pattern);
}

function collectFields(root) {
    // DSN also renders its fixed-column appearance grid as a separate partial.
    // Exclude both halves of a linked colour control before matching data-edit.
    const candidates = [...root.querySelectorAll(colorSelectors)]
        .filter(field => !field.closest(".dice-so-nice, .dsn-appearance"));
    const linked = new Map();
    for (const field of candidates) {
        if (field.type !== "color" || !field.dataset.edit || field.closest("color-picker")) continue;
        const container = field.form ?? field.closest("form") ?? root;
        const text = [...container.querySelectorAll('input:not([type]), input[type="text"]')]
            .find(input => input.name === field.dataset.edit);
        if (text) linked.set(text, field);
    }
    const nativeCompanions = new Set(linked.values());
    const groups = new Map();
    for (const field of candidates) {
        if (field.matches(":disabled, [disabled], [readonly]")) continue;
        const picker = field.localName === "color-picker";
        if (!picker && field.closest("color-picker")) continue;
        if (!picker && field.type !== "color" && !linked.has(field) && !isHexInput(field)) continue;
        if (nativeCompanions.has(field)) continue;
        const anchor = field.closest("[data-preset-anchor]") ?? field.closest(".form-group") ?? field.closest("label") ?? field;
        if (anchor === root || !anchor.parentNode) continue;
        const group = groups.get(anchor) ?? [];
        group.push({field, companion: linked.get(field)});
        groups.set(anchor, group);
    }
    return groups;
}

function button(doc, name, className) {
    const control = doc.createElement("button");
    control.type = "button";
    control.className = className;
    control.textContent = name;
    return control;
}

function textColor(field, hex) {
    const current = String(field.value ?? "").trim();
    const example = hexValue.test(current) ? current : field.placeholder.trim();
    const digits = example.replace(/^#/, "");
    const keepAlpha = hexValue.test(current) && [4, 8].includes(digits.length);
    const preferAlpha = keepAlpha || (hexExample.test(example) && digits.length === 8);
    const plain = field.maxLength === 6 || (hexValue.test(example) || hexExample.test(example)) && !example.startsWith("#");
    const alpha = keepAlpha ? (digits.length === 4 ? digits.at(-1).repeat(2) : digits.slice(-2)) : "FF";
    const variants = preferAlpha ? [hex + alpha] : [hex, hex + alpha];
    const candidates = [];
    for (const value of variants) {
        const pairs = value.slice(1).match(/../g);
        const sizes = [value];
        if (pairs.every(pair => pair[0] === pair[1])) {
            sizes.push("#" + pairs.map(pair => pair[0]).join(""));
            if (digits.length <= 4) sizes.reverse();
        }
        for (const size of sizes) {
            for (const form of plain ? [size.slice(1), size] : [size, size.slice(1)]) {
                candidates.push(form, form.toLowerCase(), form.toUpperCase());
            }
        }
    }
    let pattern;
    try { if (field.pattern) pattern = new RegExp(`^(?:${field.pattern})$`, "v"); }
    catch { /* The browser also ignores invalid patterns. */ }
    return candidates.find(value => (field.maxLength < 0 || value.length <= field.maxLength)
        && (field.minLength < 0 || value.length >= field.minLength) && (!pattern || pattern.test(value)));
}

function applyColor(field, companion, hex) {
    const value = field.matches("input:not([type]), input[type=text]") ? textColor(field, hex) : hex;
    if (value === undefined) {
        ui.notifications.warn(localize("colorPresets.invalid"));
        return;
    }
    if (field.matches(":disabled, [readonly]")) return;
    field.value = value;
    const targets = [field];
    if (companion && !companion.matches(":disabled, [disabled], [readonly]")) {
        companion.value = hex;
        targets.push(companion);
    }
    const EventType = field.ownerDocument.defaultView.Event;
    for (const target of targets) {
        target.dispatchEvent(new EventType("input", {bubbles: true, composed: true}));
        target.dispatchEvent(new EventType("change", {bubbles: true}));
    }
}

function createPalette(field, companion, palettes, fieldLabel = "") {
    const doc = field.ownerDocument;
    const wrapper = doc.createElement("div");
    wrapper.className = "master-color-presets";
    const title = localize("colorPresets.title");
    const toggle = button(doc, fieldLabel ? `${title} · ${fieldLabel}` : title, "master-color-toggle");
    toggle.title = toggle.textContent;
    toggle.setAttribute("aria-label",toggle.title);
    const icon = doc.createElement("i");
    icon.className = "fa-solid fa-palette";
    toggle.replaceChildren(icon);
    if (fieldLabel) toggle.append(fieldLabel);
    toggle.setAttribute("aria-expanded", "false");
    const panel = doc.createElement("div");
    panel.className = "master-color-panel";
    panel.hidden = true;
    wrapper.append(toggle, panel);
    wrapper.updatePalettes = next => {
        palettes = next;
        wrapper.hidden = !palettes.length;
        panel.replaceChildren();
        if (wrapper.hidden) {
            panel.hidden = true;
            toggle.setAttribute("aria-expanded", "false");
        } else if (!panel.hidden) {
            buildPalette(panel, field, companion, palettes);
        }
    };
    wrapper.updatePalettes(palettes);
    const sync = () => {
        if (!panel.hidden) markSelected(panel, field);
    };
    wrapper.field = field;
    wrapper.companion = companion;
    wrapper.dispose = () => {
        field.removeEventListener("input", sync);
        field.removeEventListener("change", sync);
        mounted.delete(field);
        mountedPalettes.delete(wrapper);
        wrapper.remove();
    };
    field.addEventListener("input", sync);
    field.addEventListener("change", sync);

    toggle.addEventListener("click", () => {
        for (const other of mountedPalettes) {
            if (other===wrapper || other.ownerDocument!==doc) continue;
            other.querySelector(".master-color-panel").hidden = true;
            other.querySelector(".master-color-toggle").setAttribute("aria-expanded","false");
        }
        panel.hidden = !panel.hidden;
        toggle.setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden && !panel.firstChild) buildPalette(panel, field, companion, palettes);
        if (!panel.hidden) markSelected(panel, field);
    });
    return wrapper;
}

function markSelected(panel, field) {
    let color = String(field.value ?? "").replace(/^#/, "").toUpperCase();
    if (color.length === 3 || color.length === 4) color = color.replace(/./g, "$&$&");
    for (const item of panel.querySelectorAll("[data-hex]")) {
        item.setAttribute("aria-pressed", String(item.dataset.hex.slice(1) === color.slice(0, 6)));
    }
}

function buildPalette(panel, field, companion, palettes) {
    const doc = panel.ownerDocument;
    const navigation = doc.createElement("div");
    navigation.className = "master-color-tabs";
    const grid = doc.createElement("div");
    grid.className = "master-color-grid";
    panel.append(navigation, grid);

    const tabs = palettes.map(([key, colors]) => {
        const selector = button(doc, localize(`colorPresets.${key}`), "master-color-category");
        selector.addEventListener("click", () => selectCategory(selector, colors));
        navigation.append(selector);
        return {selector, colors};
    });

    function selectCategory(selector, colors) {
        for (const tab of tabs) tab.selector.setAttribute("aria-pressed", String(tab.selector === selector));
        grid.replaceChildren(...Object.entries(colors).map(([id, hex]) => {
            const name = localize(`colorPresets.names.${id}`);
            const item = button(doc, name, "master-color-preset");
            item.title = `${name} · ${hex}`;
            item.dataset.hex = hex;
            const swatch = doc.createElement("span");
            swatch.className = "master-color-swatch";
            swatch.style.backgroundColor = hex;
            swatch.setAttribute("aria-hidden", "true");
            item.prepend(swatch);
            item.addEventListener("click", () => {
                applyColor(field, companion, hex);
                markSelected(panel, field);
            });
            return item;
        }));
        markSelected(panel, field);
    }

    selectCategory(tabs[0].selector, tabs[0].colors);
}

function injectPresets(app, html) {
    if (app?.options?.classes?.includes?.("dice-so-nice")) return;
    const roots = html?.querySelectorAll ? [html] : Array.from(html ?? []);
    const palettes = activePalettes();
    for (const wrapper of mountedPalettes) {
        if (!wrapper.isConnected || !wrapper.field.isConnected) wrapper.dispose();
    }
    for (const root of roots) {
        if (!root?.querySelectorAll) continue;
        for (const [anchor, entries] of collectFields(root)) {
            let insertionPoint = anchor;
            for (const {field, companion} of entries) {
                const existing = mounted.get(field);
                if (existing?.parentNode === anchor.parentNode && existing.companion === companion) {
                    mountedPalettes.add(existing);
                    insertionPoint = existing;
                    continue;
                }
                existing?.dispose();
                const name = field.getAttribute("aria-label") || field.labels?.[0]?.textContent.trim()
                    || field.getAttribute("name");
                const palette = createPalette(field, companion, palettes, entries.length > 1 ? name : "");
                insertionPoint.after(palette);
                insertionPoint = palette;
                mounted.set(field, palette);
                mountedPalettes.add(palette);
            }
        }
    }
}

onComponentSetup("colors", () => {
    Hooks.on("renderApplicationV2", injectPresets);
    Hooks.on("renderApplicationV1", injectPresets);
    Hooks.on("renderApplication", injectPresets);
});
