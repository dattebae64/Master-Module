import {viewedScene} from "./state.js";

const resolve = value => typeof value === "string" ? foundry.utils.fromUuidSync(value, {strict: false}) : value;
const tokenOf = reference => {
    const document = resolve(reference);
    if (document?.document?.actor) return document.document;
    if (document?.actor && document.parent?.tokens) return document;
    return document?.token;
};

export const changedHP = changes => changes?.["system.attributes.hp.value"] ?? changes?.system?.attributes?.hp?.value
    ?? changes?.["delta.system.attributes.hp.value"] ?? changes?.delta?.["system.attributes.hp.value"]
    ?? changes?.delta?.system?.attributes?.hp?.value;

function matchesActor(token, actor) {
    return token?.actor && (!actor || token.actor.uuid === actor.uuid
        || (!actor.isToken && actor.id && token.actorId === actor.id));
}

function matchingToken(scene, actor) {
    if (!actor) return;
    const tokens = scene.tokens.filter(token => token.actor?.uuid === actor.uuid);
    if (tokens.length === 1) return tokens[0];
    if (tokens.length || actor.isToken || !actor.id) return;
    const copies = scene.tokens.filter(token => token.actorId === actor.id);
    if (copies.length === 1) return copies[0];
}

export function damageSource(target, {midi, originatingMessage, origin, dnd5e} = {}) {
    midi ??= dnd5e?.midi;
    const rawMessage = originatingMessage ?? origin ?? midi?.itemCardUuid ?? midi?.itemCardId ?? dnd5e?.messageId;
    const card = typeof rawMessage === "string" ? game.messages?.get(rawMessage) ?? resolve(rawMessage) : rawMessage;
    const message = card?.getOriginatingMessage?.() ?? card;
    const speaker = message?.speaker;
    const midiFlag = message?.flags?.["midi-qol"];
    const reference = midi?.targetUuid ?? card?.system?.targets?.find(entry =>
        (entry.actor?.uuid ?? entry.actor) === target.uuid)?.token;
    const referencedTarget = tokenOf(reference);
    const targetToken = matchesActor(referencedTarget, target) ? referencedTarget : target.token;
    const referenceSource = resolve(midi?.sourceActorUuid ?? midiFlag?.actorUuid);
    const explicitSourceToken = tokenOf(midi?.sourceTokenUuid ?? midi?.tokenUuid ?? midiFlag?.tokenUuid)
        ?? tokenOf(referenceSource) ?? message?.getAssociatedToken?.();
    const scene = targetToken?.parent ?? explicitSourceToken?.parent
        ?? (speaker?.scene ? game.scenes.get(speaker.scene) : undefined) ?? viewedScene();
    if (!scene) return {};

    const sourceActor = tokenOf(referenceSource)?.actor ?? referenceSource
        ?? (speaker && CONFIG.ChatMessage.documentClass.getSpeakerActor(speaker));
    const citedToken = explicitSourceToken ?? (speaker?.token && scene.tokens.get(speaker.token));
    const sourceToken = citedToken?.parent?.id === scene.id && matchesActor(citedToken, sourceActor)
        ? citedToken : matchingToken(scene, sourceActor);
    return {
        scene, message, sourceToken, source: sourceToken?.actor ?? sourceActor,
        targetToken: targetToken ?? matchingToken(scene, target)
    };
}
