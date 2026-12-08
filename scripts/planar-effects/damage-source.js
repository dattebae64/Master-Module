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

export function damageSource(target, {midi, originatingMessage, origin, dnd5e} = {}) {
    midi ??= dnd5e?.midi;
    const rawMessage = originatingMessage ?? origin ?? midi?.itemCardUuid ?? midi?.itemCardId ?? dnd5e?.messageId;
    const message = typeof rawMessage === "string" ? game.messages?.get(rawMessage) ?? resolve(rawMessage) : rawMessage;
    const speaker = message?.speaker;
    const midiFlag = message?.flags?.["midi-qol"];
    const reference = midi?.targetUuid ?? message?.system?.targets?.find(entry =>
        (entry.actor?.uuid ?? entry.actor) === target.uuid)?.token;
    const targetToken = tokenOf(reference) ?? target.token;
    const referenceSource = resolve(midi?.sourceActorUuid ?? midiFlag?.actorUuid);
    const explicitSourceToken = tokenOf(midi?.sourceTokenUuid ?? midi?.tokenUuid ?? midiFlag?.tokenUuid)
        ?? tokenOf(referenceSource);
    const scene = targetToken?.parent ?? explicitSourceToken?.parent
        ?? (speaker?.scene ? game.scenes.get(speaker.scene) : undefined) ?? viewedScene();
    if (!scene) return {};

    const sourceActor = explicitSourceToken?.actor ?? referenceSource
        ?? (speaker && CONFIG.ChatMessage.documentClass.getSpeakerActor(speaker));
    const citedToken = explicitSourceToken ?? (speaker?.token && scene.tokens.get(speaker.token));
    const sourceToken = citedToken?.parent?.id === scene.id && (!sourceActor || citedToken.actor?.uuid === sourceActor.uuid)
        ? citedToken : scene.tokens.find(token => token.actor?.uuid === sourceActor?.uuid && token.actor);
    return {
        scene, message, sourceToken, source: sourceToken?.actor ?? sourceActor,
        targetToken: targetToken ?? scene.tokens.find(token => token.actor?.uuid === target.uuid)
    };
}
