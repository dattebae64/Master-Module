import {Constants as C, localize} from "../requests/constants.js";
import {jsonArchive} from "./json-archive.js";

const label = key => localize(`masterMacros.characters.${key}`);

// A player's assigned character is independent of their connection and scene.
export function playerCharacters() {
    const characters = new Map();
    for (const user of game.users.values()) {
        if (user.isGM) continue;
        const actor = user.character;
        if (actor && game.actors.get(actor.id) === actor) characters.set(actor.id, actor);
    }
    return characters;
}

function partyName(characters) {
    if (!characters.size) return "";
    const groups = [...game.actors.values()].filter(actor => {
        if (actor.type !== "group") return false;
        const members = new Set((actor.system?.members ?? []).map(m=>m.actor?.id ?? m.actor));
        return [...characters.keys()].every(id=>members.has(id));
    });
    return groups.length === 1 ? groups[0].name : "";
}

function filenamePart(value) {
    // Limit UTF-8 bytes as well as characters for Cyrillic and other non-ASCII names.
    const clean = (value ?? "").replace(/[<>:"/\\|?*\p{Cc}]/gu, "-").trim();
    const bytes = new Uint8Array(70);
    const {read} = new TextEncoder().encodeInto(clean, bytes);
    return clean.slice(0, read).replace(/[. ]+$/, "");
}

export function characterExport(characters, now = new Date()) {
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    const world = filenamePart(game.world.title) || filenamePart(game.world.id);
    const suffix = [date, world, filenamePart(partyName(characters))].filter(Boolean).join(" - ");
    const files = [];
    let failed = 0;
    for (const actor of characters.values()) {
        try {
            // Use the same portable document conversion as Foundry's Export Data.
            const data = actor.toCompendium(null, {clearOwnership: true, clearFolder: true, clearState: false, clearFlags: false});
            // Foundry v14 exposes flags.exportSource only as a read-only compatibility getter.
            data._stats = {...data._stats, exportSource: {
                world: game.world.id, uuid: actor.uuid, coreVersion: game.version,
                systemId: game.system.id, systemVersion: game.system.version
            }};
            const name = filenamePart(actor.name) || "Actor";
            const number = String(files.length + 1).padStart(2, "0");
            files.push({name: `${number} - ${name} - ${suffix}.json`, json: JSON.stringify(data, null, 2)});
        } catch (error) {
            failed++;
            console.error(`${C.ID} | Master Macros | ${actor.uuid}`, error);
        }
    }
    return {name: `${suffix}.zip`, files, failed};
}

export function exportPlayerCharacters() {
    if (!game.user.isGM) return;
    try {
        const characters = playerCharacters();
        if (!characters.size) return ui.notifications.warn(label("empty"));
        const {name, files, failed} = characterExport(characters);
        if (!files.length) return ui.notifications.error(label("failed"));
        const link = document.createElement("a");
        link.download = name;
        link.href = URL.createObjectURL(jsonArchive(files));
        try {
            link.click();
        } finally {
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        }
        const message = game.i18n.format(`${C.ID}.masterMacros.characters.${failed ? "partial" : "ready"}`, {
            count: files.length, failed
        });
        if (failed) ui.notifications.warn(message);
        else ui.notifications.info(message);
    } catch (error) {
        console.error(`${C.ID} | Master Macros | Character export`, error);
        ui.notifications.error(label("failed"));
    }
}
