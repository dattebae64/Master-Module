import {Constants as C, ROOT} from "../requests/constants.js";

// DSN owns rendering and disposal. Listen for frames only while a visible Sigil d20 is glowing.
export function bindSigilFlare(system, events) {
    if (!events || !system.on || !system.off) return;
    const active = new Map();

    function finish(dice) {
        const flare = active.get(dice);
        if (!flare) return;
        flare.material.emissiveIntensity = flare.base;
        active.delete(dice);
        if (!active.size) system.off(events.FRAME, frame);
    }

    function frame({dice, delta}) {
        const flare = active.get(dice);
        if (!flare) return;
        flare.seconds += delta;
        if (flare.seconds >= 1.4 || dice.die.rolling) return finish(dice);
        // A short rise, then a soft fade back to the engraved rings' normal light.
        const t = flare.seconds / 1.4;
        flare.material.emissiveIntensity = flare.base + 2.4 * (1 - Math.exp(-22 * t)) * (1 - t) ** 2;
    }

    system.on(events.RESULT, ({dice, type, result}) => {
        if (type !== "d20" || result !== 20 || !dice.material?.emissiveMap) return;
        if (game.settings.get("core", "photosensitiveMode")
            || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        if (active.has(dice)) return;
        const material = dice.die?.isolateMaterial?.();
        if (!material?.emissiveMap) return;
        if (!active.size) system.on(events.FRAME, frame);
        active.set(dice, {material, seconds: 0, base: material.emissiveIntensity});
    });
    system.on(events.DESPAWN, ({dice}) => finish(dice));
}

// Effect packs are player choices, independent of the selected dice or role.
// Keep pack and line IDs stable so DSN remembers individual disabled lines.
const effects = {
    planescape: [
        ["gate", "20", "PlayAnimationSummoningCircle"],
        ["void", "1", "PlayAnimationAbyss"],
        ["rift", "20", "PlayAnimationArcaneRift"]
    ],
    dragon: [
        ["embers", "*", "PlayAnimationParticleCinderDraft"],
        ["brand", "20", "PlayAnimationParticleBurningSigil"],
        ["ashes", "1", "PlayAnimationParticleLastCinder"]
    ],
    fey: [
        ["breeze", "*", "PlayAnimationParticleZephyr"],
        ["bloom", "20", "PlayAnimationParticleBrambleBloom"],
        ["crows", "1", "PlayAnimationParticleScatteredCrows"]
    ],
    elemental: [
        ["frost", "*", "PlayAnimationRimeTrail"],
        ["storm", "20", "PlayAnimationTeslaCage"],
        ["ice", "1", "PlayAnimationFrostBloom"]
    ]
};

export function registerEffects(dice3d) {
    if (!dice3d.addSFXPack) return;
    const modes = dice3d.getSFXModes?.();
    for (const [key, entries] of Object.entries(effects)) {
        const lines = entries.filter(([, , effect]) => !modes || Object.hasOwn(modes, effect))
            .map(([id, result, specialEffect]) => ({id, diceType: "d20", onResult: [result], specialEffect}));
        if (!lines.length) continue;
        dice3d.addSFXPack({
            id: `${C.ID}.master-dice-${key}`, package: C.ID, name: `${C.ID}.masterDice.effects.${key}`,
            picture: `${ROOT}/assets/master-dice/${key}.webp`, enabledByDefault: false, lines
        });
    }
}
