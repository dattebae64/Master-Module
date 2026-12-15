import {accepts} from "./targets.js";
import {canEditScene, format, isDnd5e, label, setSceneEffect, viewedScene} from "./state.js";

const exempt = new Set(["construct", "undead"]);
const harmfulStatuses = new Set([
    "bleeding", "blinded", "bloodied", "burning", "charmed", "cursed", "dead", "deafened", "dehydration",
    "diseased", "dying", "exhaustion", "frightened", "grappled", "incapacitated", "malnutrition", "paralyzed",
    "petrified", "poisoned", "prone", "restrained", "silenced", "slowed", "stunned", "suffocation", "surprised",
    "unconscious"
]);
const otherStatuses = new Set([
    "burrowing", "concentrating", "coverHalf", "coverThreeQuarters", "coverTotal", "dodging", "ethereal",
    "flying", "hiding", "hovering", "invisible", "stable"
]);

function creatureType(actor) {
    const type = actor.system.details?.type;
    return typeof type === "string" ? type : type?.value;
}

export function ysgardCreatures(scene) {
    const creatures = new Map();
    for (const token of scene.tokens) {
        const actor = token.actor;
        const hp = actor?.system.attributes?.hp;
        if (!actor?.system.isCreature || !accepts(scene, actor) || !Number.isFinite(hp?.max) || hp.max <= 0
            || (hp.value !== 0 && !actor.statuses?.has("dead"))
            || exempt.has(creatureType(actor)) || !actor.canUserModify(game.user, "update")) continue;
        const entry = creatures.get(actor.uuid) ?? {actor, tokenIds: new Set()};
        entry.tokenIds.add(token.id);
        creatures.set(actor.uuid, entry);
    }
    return creatures;
}

function creatureEffects(actor) {
    return [...actor.allApplicableEffects()].filter(effect => effect.active
        && (effect.parent === actor || effect.parent?.parent === actor));
}

export function isHarmfulEffect(effect) {
    const type = effect.type === "condition" ? effect.system.type : null;
    return harmfulStatuses.has(type) || [...effect.statuses].some(status => harmfulStatuses.has(status));
}

function isUnclassified(effect) {
    return !isHarmfulEffect(effect) && ![...effect.statuses].some(status => otherStatuses.has(status));
}

function revivalDialog(creatures) {
    const content = document.createElement("div");
    const description = document.createElement("p");
    description.textContent = format("ysgardConfirm", {count: creatures.size});
    content.append(description);

    const unknown = document.createElement("details");
    unknown.className = "mm-planar-effect-choices";
    const summary = document.createElement("summary");
    summary.textContent = label("ysgardOtherEffects");
    unknown.append(summary);

    for (const {actor} of creatures.values()) {
        for (const effect of creatureEffects(actor).filter(isUnclassified)) {
            const field = document.createElement("label");
            const input = document.createElement("input");
            input.type = "checkbox";
            input.name = "effects";
            input.value = effect.uuid;
            field.append(input, ` ${actor.name} · ${effect.name}`);
            unknown.append(field);
        }
    }
    if (unknown.childElementCount > 1) content.append(unknown);
    return foundry.applications.api.DialogV2.confirm({
        window: {title: label("ysgardCry")},
        content: content.outerHTML,
        modal: true,
        rejectClose: false,
        yes: {
            label: label("revive"),
            callback: (_event, button) => new Set(new FormData(button.form).getAll("effects"))
        }
    });
}

async function reviveCreature(actor, customEffects) {
    const effects = creatureEffects(actor).filter(effect => isHarmfulEffect(effect) || customEffects.has(effect.uuid));
    const own = effects.filter(effect => effect.parent === actor).map(effect => effect.id);
    if (own.length) await actor.deleteEmbeddedDocuments("ActiveEffect", own);
    for (const effect of effects) {
        if (effect.parent !== actor) await effect.update({disabled: true});
    }

    const hp = actor.system.attributes.hp;
    const update = {};
    const sourceMaxAdjustment = actor.toObject().system.attributes.hp.tempmax ?? 0;
    if (sourceMaxAdjustment < 0) update["system.attributes.hp.tempmax"] = 0;
    const full = Math.max(0, hp.max + (hp.tempmax ?? 0) - Math.min(0, sourceMaxAdjustment));
    if (hp.value !== full) update["system.attributes.hp.value"] = full;
    const death = actor.system.attributes.death;
    if (death?.failure) update["system.attributes.death.failure"] = 0;
    if (death?.success) update["system.attributes.death.success"] = 0;
    if (Object.keys(update).length) await actor.update(update);
}

async function clearDefeated(scene, tokenIds) {
    for (const combat of game.combats ?? []) {
        const updates = combat.combatants.filter(entry => entry.defeated && entry.token?.parent?.id === scene.id
            && tokenIds.has(entry.token.id))
            .map(entry => ({_id: entry.id, defeated: false}));
        if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);
    }
}

export async function reviveYsgard(scene) {
    if (!isDnd5e() || !canEditScene(scene) || viewedScene()?.id !== scene.id) return;
    const creatures = ysgardCreatures(scene);
    if (!creatures.size) {
        ui.notifications.info(label("ysgardNoCreatures"));
        return;
    }
    const customEffects = await revivalDialog(creatures);
    if (!customEffects || !canEditScene(scene) || viewedScene()?.id !== scene.id) return;

    await setSceneEffect(scene, "ysgardBanner", {at: Date.now(), id: foundry.utils.randomID()});
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (!canEditScene(scene)) return;

    const entries = [...ysgardCreatures(scene).entries()].filter(([uuid]) => creatures.has(uuid)).map(([, entry]) => entry);
    const outcomes = await Promise.allSettled(entries.map(({actor}) => reviveCreature(actor, customEffects)));
    const tokenIds = new Set();
    let count = 0;
    for (const [index, result] of outcomes.entries()) {
        if (result.status === "fulfilled") {
            count++;
            if (entries[index].actor.system.attributes.hp.value > 0) {
                for (const id of entries[index].tokenIds) tokenIds.add(id);
            }
        } else {
            console.error("Master Module | Ysgard", entries[index].actor.uuid, result.reason);
        }
    }
    if (outcomes.length > count) ui.notifications.warn(format("ysgardPartial", {count, failed: outcomes.length - count}));
    else ui.notifications.info(format("ysgardDone", {count}));
    await clearDefeated(scene, tokenIds);
}
