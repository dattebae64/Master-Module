// Elysium is at the top, Limbo on the right, Hades below and Mechanus on the left.
const outer = [
    "elysium", "beastlands", "arborea", "ysgard", "limbo", "pandemonium", "abyss", "carceri",
    "hades", "gehenna", "nine-hells", "acheron", "mechanus", "arcadia", "mount-celestia", "bytopia"
];
const inner = ["air", "ice", "water", "ooze", "earth", "magma", "fire", "ash-smoke"];

function ring(ids, radius) {
    return ids.map((id, index) => {
        const angle = 2 * Math.PI * index / ids.length;
        const x = 50 + radius * Math.sin(angle);
        const y = 50 - radius * Math.cos(angle);
        return {id, x: x.toFixed(2), y: y.toFixed(2)};
    });
}

export const wheelPositions = [
    ...ring(outer, 43),
    {id: "outlands", x: 50, y: 16.5},
    {id: "astral", x: 32, y: 23},
    ...ring(inner, 22.5),
    {id: "ethereal", x: 50, y: 61},
    {id: "feywild", x: 39, y: 50},
    {id: "material", x: 50, y: 50},
    {id: "shadowfell", x: 61, y: 50}
];

export const positiveQuasiplanes = ["lightning", "radiance", "minerals", "steam"];
export const negativeQuasiplanes = ["vacuum", "quasi-ash", "dust", "salt"];
