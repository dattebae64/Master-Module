// Per character, levels 1–20. 2014 DMG ch. 3 uses lower bounds;
// 2024 DMG ch. 4 uses budgets (upper bounds), without a monster multiplier.
const thresholds = [
    [25,50,75,100], [50,100,150,200], [75,150,225,400], [125,250,375,500],
    [250,500,750,1100], [300,600,900,1400], [350,750,1100,1700], [450,900,1400,2100],
    [550,1100,1600,2400], [600,1200,1900,2800], [800,1600,2400,3600], [1000,2000,3000,4500],
    [1100,2200,3400,5100], [1250,2500,3800,5700], [1400,2800,4300,6400], [1600,3200,4800,7200],
    [2000,3900,5900,8800], [2100,4200,6300,9500], [2400,4900,7300,10900], [2800,5700,8500,12700]
];
const budgets = [
    [50,75,100], [100,150,200], [150,225,400], [250,375,500],
    [500,750,1100], [600,1000,1400], [750,1300,1700], [1000,1700,2100],
    [1300,2000,2600], [1600,2300,3100], [1900,2900,4100], [2200,3700,4700],
    [2600,4200,5400], [2900,4900,6200], [3300,5400,7800], [3800,6100,9800],
    [4500,7200,11700], [5000,8700,14200], [5500,10700,17200], [6400,13200,22000]
];

export const ratings = [0, 1/8, 1/4, 1/2, ...Array.from({length: 30}, (_, i) => i + 1)];
const xp = [
    10, 25, 50, 100, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900,
    7200, 8400, 10000, 11500, 13000, 15000, 18000, 20000, 22000, 25000,
    33000, 41000, 50000, 62000, 75000, 90000, 105000, 120000, 135000, 155000
];
export const maxCount = 999;
export const xpFor = cr => xp[ratings.indexOf(cr)];
export function monsterXP(actor, target) {
    const {details, resources} = actor.system;
    if (target === undefined && Number.isFinite(details.xp?.value)) return details.xp.value;
    const lair = resources?.lair;
    const cr = (target ?? details.cr) + (lair?.value && lair.inside ? 1 : 0);
    return actor.getCRExp?.(cr) ?? xpFor(cr) ?? xp.at(-1);
}

export const ratingName = cr => cr > 0 && cr < 1 ? "1/" + (1 / cr) : String(cr);
export const proficiency = cr => Math.max(2, 1 + Math.ceil(cr / 4));
export const worldEdition = () => game.settings.get("dnd5e", "rulesVersion") === "legacy" ? "2014" : "2024";

function multiplier(count, heroes) {
    if (!count || !heroes) return 1;
    const index = [1, 2, 6, 10, 14, Infinity].findIndex(limit => count <= limit) + 1;
    return [0.5, 1, 1.5, 2, 2.5, 3, 4, 5][index + (heroes < 3 ? 1 : heroes > 5 ? -1 : 0)];
}

export function calculate(edition, party, enemies) {
    const legacy = edition === "2014";
    const table = legacy ? thresholds : budgets;
    const tiers = legacy ? ["easy", "medium", "hard", "deadly"] : ["low", "moderate", "high"];
    const limits = tiers.map(() => 0);
    const levels = new Map();
    let heroes = 0, monsters = 0, counted = 0, total = 0;
    for (const {level, count} of party) {
        if (!Number.isInteger(level) || !table[level - 1] || !Number.isSafeInteger(count) || count < 1 || count > maxCount) {
            throw new RangeError("Invalid party");
        }
        heroes += count;
        levels.set(level, (levels.get(level) ?? 0) + count);
    }
    const breakdown = [...levels].sort(([a], [b]) => a - b).map(([level, count]) => {
        const contributions = table[level - 1].map(value => value * count);
        contributions.forEach((value, i) => limits[i] += value);
        return {level, count, contributions};
    });
    for (const {xp, count, minor} of enemies) {
        if (!Number.isSafeInteger(count) || count < 1 || count > maxCount || !Number.isFinite(xp) || xp < 0) {
            throw new RangeError("Invalid enemy");
        }
        monsters += count;
        total += xp * count;
        if (!minor) counted += count;
    }
    const factor = legacy ? multiplier(counted, heroes) : 1;
    const adjusted = total * factor;
    let difficulty = "incomplete";
    if (heroes && monsters) {
        difficulty = legacy
            ? tiers[limits.findLastIndex(limit => adjusted >= limit)] ?? "trivial"
            : tiers[limits.findIndex(limit => adjusted <= limit)] ?? "over";
    }
    return {
        legacy, heroes, monsters, counted, total, factor, adjusted, difficulty,
        breakdown,
        // A cell fills from the previous threshold to its own. The active
        // difficulty is determined separately because 2014 uses lower bounds.
        tiers: tiers.map((id, i) => {
            const start = limits[i - 1] ?? 0;
            const span = limits[i] - start;
            const fill = span ? 100 * Math.min(1, Math.max(0, (adjusted - start) / span)) : 0;
            return {id, xp: limits[i], active: id === difficulty, fill};
        }),
        perHero: heroes ? Math.floor(total / heroes) : 0,
        margin: limits.at(-1) - adjusted
    };
}

export function encounterData(name, enemies) {
    if (!name.trim() || !enemies.length) throw new Error("Missing encounter name or enemies");
    const members = enemies.map(({actor, count}) => {
        if (actor.type !== "npc" || !actor.uuid || actor.isToken || !Number.isSafeInteger(count) || count < 1 || count > maxCount) {
            throw new Error("Invalid encounter member");
        }
        return {uuid: actor.uuid, quantity: {value: count}};
    });
    return {type: "encounter", name: name.trim(), system: {members}};
}
