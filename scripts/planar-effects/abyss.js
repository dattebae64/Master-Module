import {Constants as C, ROOT} from "../requests/constants.js";
import {characterAlignment, parseAlignment, writeAlignment} from "./alignments.js";
import {alignmentUpdate, createEffect, day, deleteEffect, effectFlag, effectPath, effectState, planarEffect, rollStayDuration, updateEffect} from "./outer-effects.js";
import {format, label, report, sceneEffects} from "./state.js";

const alignmentFlag = "abyssAlignment";
const text = key => label(`outer.${key}`);
const icon = `${ROOT}/assets/planar-portals/icons/abyss.png`;
const rollTypes = new Set(["attack", "check", "save", "initiative"]);

export function corruptionVariant(total) {
    if (total <= 4) return "betrayal";
    if (total <= 7) return "bloodlust";
    return total <= 9 ? "ambition" : "demon";
}

function description(variant, possessed) {
    const extra = possessed ? `<p>${text("abyssPossessed")}</p>` : "";
    return `<p>${text(`abyssVariants.${variant}.description`)}</p>${extra}<p>${text("abyssRecoveryDescription")}</p>`;
}

export function abyssLocation(scene) {
    if (!scene) return false;
    const {outerPlane, abyssCorruption} = sceneEffects(scene);
    return outerPlane === "abyss" || Boolean(abyssCorruption);
}

export function canBeCorrupted(alignment) {
    return Boolean(alignment && !alignment.endsWith("e"));
}

export async function abyssOutcome(actor, failed, {kind, effectId, sceneId, possessionId}, result) {
    const effect = planarEffect(actor, "abyss");
    const state = effectState(effect);
    if (kind === "abyssRecovery") return !failed && effect && effect.id === effectId ? [deleteEffect(effect)] : [];
    if (kind === "abyssControl") {
        return !failed && possessionId && effect?.id === effectId && state?.possessionId === possessionId ? [updateEffect(effect, {
            [`${effectPath}.possessionId`]: null, description: description(state.variant, false)
        })] : [];
    }
    if (!failed || effect || !canBeCorrupted(parseAlignment(characterAlignment(actor)))) return [];

    const roll = await new foundry.dice.Roll("1d10").evaluate({allowInteractive: false});
    const variant = corruptionVariant(roll.total);
    const name = text(`abyssVariants.${variant}.name`);
    const message = await roll.toMessage({
        speaker: result.speaker, whisper: result.whisper, flavor: format("outer.abyssTableResult", {name})
    }, {create: false});
    const {days, operation} = await rollStayDuration(actor, "1d4 + 2", "outer.abyssCorruption");
    const active = game.scenes.active?.id ?? null;
    return [
        createEffect(actor, {
            name, img: icon, description: description(variant, false),
            flags: {[C.ID]: {[effectFlag]: {kind: "abyss", variant, sceneId, days,
                originActive: sceneId === active ? null : active, deadline: game.time.worldTime + days * day}}}
        }),
        {action: "create", documentName: "ChatMessage", data: [message]}, operation
    ];
}

export function trackAbyss(actor, effect, inside, now, {departedFrom, sceneId} = {}) {
    const state = effectState(effect);
    const {deadline} = state;
    if (state.alignmentLocked) return [];
    const returned = inside && !departedFrom && (!state.departedFrom || (sceneId && state.departedFrom !== sceneId));
    if (deadline == null && state.interrupted && returned && state.days) {
        return [updateEffect(effect, {[effectPath]: {...state, deadline: now + state.days * day,
            departedFrom: null, interrupted: false}})];
    }
    if (deadline == null || (returned && now < deadline)) return [];
    if (!returned && !(departedFrom && inside && now >= deadline)) return [updateEffect(effect, {
        [`${effectPath}.deadline`]: null, [`${effectPath}.originActive`]: null,
        [`${effectPath}.interrupted`]: true, [`${effectPath}.departedFrom`]: departedFrom ?? null
    })];
    const operations = [updateEffect(effect, {[`${effectPath}.deadline`]: null, [`${effectPath}.alignmentLocked`]: true})];
    const original = characterAlignment(actor) ?? "";
    if (parseAlignment(original) !== "ce") {
        const applied = writeAlignment(original, "ce");
        operations.unshift(alignmentUpdate(actor, applied, {
            [`flags.${C.ID}.${alignmentFlag}`]: {original, applied, ...(state.sceneId && {sceneId: state.sceneId})}
        }));
    }
    return operations;
}

export function clearAbyss(actor, {restoreAlignment = false} = {}) {
    const effect = planarEffect(actor, "abyss");
    const operations = effect ? [deleteEffect(effect)] : [];
    const changed = restoreAlignment && actor.getFlag?.(C.ID, alignmentFlag);
    if (changed) {
        const clear = {[`flags.${C.ID}.-=${alignmentFlag}`]: null};
        const original = parseAlignment(characterAlignment(actor)) === parseAlignment(changed.applied)
            ? changed.original : characterAlignment(actor);
        operations.unshift(alignmentUpdate(actor, original, clear));
    }
    return operations;
}

export function hasNaturalOne(rolls) {
    return rolls.some(roll => roll.d20?.results.some(result => result.active && result.result === 1));
}

export function registerAbyss(onTurnEnd) {
    const pending = new Set();
    const processed = new WeakSet();
    const onRoll = message => {
        if (sceneEffects(game.scenes.get(message.speaker?.scene) ?? game.scenes.active).modernRules === false) return;
        if ((game.users.activeGM ?? message.author) !== game.user || processed.has(message)) return;
        const rolls = (message.rolls ?? []).filter(roll =>
            rollTypes.has(message.type) || rollTypes.has(roll.options?.["midi-qol"]?.rollType));
        if (!hasNaturalOne(rolls)) return;
        const actor = message.getAssociatedActor?.();
        if (!actor?.canUserModify(game.user, "update") || !message.author || !actor.testUserPermission(message.author, "OWNER")
            || pending.has(actor.uuid)) return;
        const effect = planarEffect(actor, "abyss");
        const state = effectState(effect);
        processed.add(message);
        if (effect?.disabled || state?.variant !== "demon" || state.possessionId) return;
        pending.add(actor.uuid);
        effect.update({[`${effectPath}.possessionId`]: message.id, description: description(state.variant, true)})
            .then(() => ui.notifications.info(format("outer.abyssPossessionNotice", {actor: actor.name})))
            .catch(error => {
                processed.delete(message);
                report(error);
            }).finally(() => pending.delete(actor.uuid));
    };
    Hooks.on("createChatMessage", onRoll);
    Hooks.on("updateChatMessage", (message, changes) => {
        if ("rolls" in changes) onRoll(message);
    });

    Hooks.on("combatTurnChange", (combat, prior, current) => {
        if (game.users.activeGM !== game.user || !prior?.combatantId || !current
            || prior.round < 1 || prior.turn == null || current.turn == null
            || current.round < prior.round || (current.round === prior.round && current.turn <= prior.turn)) return;
        if (sceneEffects(combat.scene).modernRules === false) return;
        const actor = combat.combatants.get(prior.combatantId)?.actor;
        const effect = actor && planarEffect(actor, "abyss");
        const state = effectState(effect);
        if (!effect?.disabled && state?.possessionId) onTurnEnd(actor, combat.scene, effect, state.possessionId).catch(report);
    });
}
