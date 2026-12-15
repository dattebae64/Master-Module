import {affected} from "./targets.js";
import {format, label, sceneEffects, viewedScene, worldScope} from "./state.js";

const rings = [...Array.from({length: 10}, (_, index) => String(10 - index)), "spire"];

export const isOutlandsRing = ring => rings.includes(ring);
const selectedRing = state => isOutlandsRing(state.outlandsRing) ? state.outlandsRing : "10";
const minimumSuppressed = ring => ring === "spire" ? 0 : Number(ring);
const ringName = ring => ring === "spire" ? label("outlands.spire")
    : format(ring === "10" ? "outlands.outermost" : "outlands.numberedRing", {ring});

export function outlandsContext(scene) {
    const state = sceneEffects(scene);
    const ring = selectedRing(state);
    const threshold = minimumSuppressed(ring);
    return {
        active: state.outerPlane === "outlands",
        name: ringName(ring),
        options: rings.map(value => ({value, label: ringName(value), selected: value === ring})),
        circles: Array.from({length: 10}, (_, level) => ({
            level, blocked: level >= threshold,
            summary: format(level >= threshold ? "outlands.blocked" : "outlands.available", {
                circle: level === 0 ? label("outlands.cantrips") : format("outlands.circle", {level})
            })
        })),
        summary: threshold === 0 ? label("outlands.allBlocked")
            : threshold === 10 ? label("outlands.noLimits")
            : format(threshold === 9 ? "outlands.singleCircle" : "outlands.blockedCircles", {level: threshold})
    };
}

export function outlandsSuppression(activity, usage) {
    const item = activity.item;
    if (item?.type !== "spell") return;
    const tokenScene = activity.actor?.token?.parent ?? activity.getUsageToken?.()?.parent;
    const scene = tokenScene ?? viewedScene();
    if (worldScope() && !tokenScene && !scene?.tokens.some(token => token.actor?.uuid === activity.actor?.uuid)) return;
    const state = sceneEffects(scene);
    if (state.outerPlane !== "outlands" || !affected(state, activity.actor)) return;
    const threshold = minimumSuppressed(selectedRing(state));
    if (threshold === 10) return;

    const base = item.system.level;
    if (!Number.isInteger(base) || base < 0 || base > 9) return;
    const fixed = item.getFlag?.("dnd5e", "spellLevel")?.value;
    const slot = activity.actor?.system?.spells?.[usage?.spell?.slot]?.level;
    const linked = activity.getLinkedActivity?.(usage?.cause?.activity)?.spell?.level;
    const scaling = base > 0 && Number.isFinite(usage?.scaling) ? usage.scaling : 0;
    const level = Math.max(base + scaling, base, fixed ?? 0, slot ?? 0, linked ?? 0);
    if (Number.isInteger(level) && level <= 9 && level >= threshold) return level;
}
