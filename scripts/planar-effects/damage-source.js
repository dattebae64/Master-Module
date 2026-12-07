import {viewedScene} from "./state.js";

const resolve = uuid => uuid && foundry.utils.fromUuidSync(uuid, {strict: false});

export const changedHP = changes => changes?.["system.attributes.hp.value"] ?? changes?.system?.attributes?.hp?.value;

export function damageSource(target, {midi, originatingMessage, origin} = {}) {
    const message = originatingMessage ?? origin;
    const speaker = message?.speaker;
    const reference = midi?.targetUuid ?? message?.system?.targets?.find(entry =>
        (entry.actor?.uuid ?? entry.actor) === target.uuid)?.token;
    const targetToken = (typeof reference === "object" ? reference : resolve(reference)) || target.token;
    const scene = targetToken?.parent ?? (speaker?.scene ? game.scenes.get(speaker.scene) : undefined) ?? viewedScene();
    if (!scene) return {};

    const sourceActor = resolve(midi?.sourceActorUuid) || (speaker && CONFIG.ChatMessage.documentClass.getSpeakerActor(speaker));
    const citedToken = resolve(midi?.sourceTokenUuid) || (speaker?.token && scene.tokens.get(speaker.token));
    const sourceToken = citedToken?.parent?.id === scene.id && (!sourceActor || citedToken.actor?.uuid === sourceActor.uuid)
        ? citedToken : sourceActor?.token ?? scene.tokens.find(token => token.actor?.uuid === sourceActor?.uuid && token.actor);
    return {
        scene, message, sourceToken, source: sourceToken?.actor ?? sourceActor,
        targetToken: targetToken ?? scene.tokens.find(token => token.actor?.uuid === target.uuid)
    };
}
