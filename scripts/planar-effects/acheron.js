import {Constants as C, ROOT} from "../requests/constants.js";
import {format, isDnd5e, label} from "./state.js";

const macroFlag = "planarEffectsAcheron";
export const inspirationKey = "planarEffectsAcheronInspiration";
const macroCommand = `const effects = game.modules.get("${C.ID}")?.api?.planarEffects;
if (effects) await effects.acheron();
else ui.notifications.warn(game.i18n.localize("${C.ID}.planarEffects.disabled"));`;

export async function grantAcheron() {
    if (!isDnd5e()) return;
    const selected = globalThis.canvas?.tokens?.controlled ?? [];
    const actor = selected.length === 1 ? selected[0].document.actor : !selected.length ? game.user.character : null;
    const max = actor?.system.attributes?.hp?.max;
    if (!Number.isFinite(max) || max <= 0 || !actor.canUserModify(game.user, "update")) {
        ui.notifications.warn(label("acheronTarget"));
        return;
    }
    const amount = Math.floor(max / 2);
    const attributes = actor.system.attributes;
    const moreHP = (attributes.hp.temp ?? 0) < amount;
    const inspiration = game.settings.get(C.ID, inspirationKey) && attributes.inspiration === false;
    const changes = {};
    if (moreHP) changes["system.attributes.hp.temp"] = amount;
    if (inspiration) changes["system.attributes.inspiration"] = true;
    if (Object.keys(changes).length) await actor.update(changes);
    if (moreHP || !inspiration) {
        ui.notifications.info(format(moreHP ? "acheronGranted" : "acheronUnchanged", {actor: actor.name, amount}));
    }
    if (inspiration) ui.notifications.info(format("inspirationGranted", {actor: actor.name}));
}

export async function createAcheronMacro() {
    if (!game.user.isGM || !isDnd5e()) return;
    let macro = game.macros.find(entry => entry.getFlag(C.ID, macroFlag));
    macro ??= await CONFIG.Macro.documentClass.create({
        name: label("acheronMacro"),
        type: "script",
        command: macroCommand,
        img: `${ROOT}/assets/planar-portals/icons/acheron.png`,
        ownership: {default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER},
        flags: {[C.ID]: {[macroFlag]: true}}
    });
    if (["Ахерон · Временные ХП", "Acheron · Temporary HP"].includes(macro?.name)) {
        await macro.update({name: label("acheronMacro")});
    }
    await macro?.sheet?.render({force: true});
}
