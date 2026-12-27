import {proficiency, ratingName, ratings} from "./rules.js";

// Remove only trailing CR labels, including duplicates from older copies.
function baseName(name) {
    return name.trim().replace(/(?:\s*\(\s*(?:ПО|CR)\s*\d+(?:\s*[/.,]\s*\d+)?\s*\))+$/iu, "").trim() || name.trim();
}

export function ratedName(name, target, label) {
    return baseName(name) + " (" + label + " " + ratingName(target) + ")";
}

// Suggestions, not an official CR conversion. HP anchors smooth the median HP
// of SRD 5.2 NPCs in actors24. Interpolate through sparse high-CR bands.
// Each row is [CR, hit points, AC, relative damage weight].
const anchors = [
    [0, 3, 11, 2], [1/8, 8, 12, 4], [1/4, 13, 12, 6], [1/2, 20, 13, 8],
    [1, 28, 13, 12], [2, 45, 13, 18], [3, 63, 14, 24], [5, 100, 15, 36],
    [8, 140, 16, 54], [11, 185, 17, 72], [15, 215, 18, 96], [17, 250, 19, 110],
    [20, 320, 20, 134], [24, 510, 22, 185], [30, 690, 25, 260]
];

function profile(cr) {
    const index = anchors.findIndex(([limit]) => limit >= cr);
    const upper = anchors[index], lower = anchors[index - 1];
    if (cr === upper[0]) return upper;
    const t = (cr - lower[0]) / (upper[0] - lower[0]);
    return upper.map((v, i) => lower[i] + t * (v - lower[i]));
}

export function suggestion(actor, target) {
    const {details, attributes} = actor.system;
    if (actor.type !== "npc" || !ratings.includes(details.cr) || !ratings.includes(target)) {
        throw new Error("Unsupported creature or CR");
    }
    const [, hp, ac, damage] = profile(details.cr);
    const [, nextHP, nextAC, nextDamage] = profile(target);
    // Retain the source's toughness relative to its peers. Taper extreme
    // outliers on large jumps instead of multiplying an unusually small HP pool.
    const relative = attributes.hp.max / hp;
    const weight = Math.max(0.5, Math.min(hp / nextHP, nextHP / hp));
    return {
        target,
        hp: Math.max(1, Math.round(nextHP * (1 + (relative - 1) * weight))),
        ac: Math.max(1, attributes.ac.value + Math.round(nextAC) - Math.round(ac)),
        damage: Math.max(1, Math.round(100 * nextDamage / damage))
    };
}

function withBonus(dice, bonus) {
    return dice + (bonus ? (bonus > 0 ? " + " : " - ") + Math.abs(bonus) : "");
}

function hitDice(system, hp) {
    const die = Number(system.attributes.hp.formula?.match(/\d+d(\d+)/i)?.[1])
        || ({tiny: 4, sm: 6, med: 8, lg: 10, huge: 12, grg: 20}[system.traits?.size] ?? 8);
    const con = system.abilities?.con?.mod ?? 0;
    const average = (die + 1) / 2;
    // Bound the dice spread so even a roll of all ones leaves at least 1 HP.
    // Use fixed HP when a single die is already too wide.
    const maxDice = Math.floor((hp - 1) / (average - 1));
    if (!(maxDice >= 1) || die < 2) return String(hp);
    const number = Math.min(maxDice, Math.max(1, Math.round(hp / Math.max(1, average + con))));
    return withBonus(number + "d" + die, hp - Math.floor(number * average));
}

function numeric(value) {
    return /^[+-]?\d+$/.test(String(value ?? "").trim());
}

// Only rewrite ordinary damage dice and flat numbers. Leave complex references,
// rider conditions, roll modifiers and scaling expressions to the GM.
function scaleDamage(part, ratio, mod, abilities) {
    if (!part || ratio === 1 || Array.from(part.types ?? []).some(t => ["healing", "temphp"].includes(t))) return;
    const manual = part.custom?.enabled;
    let {number, denomination: die, bonus} = part;
    if (manual) {
        const formula = (part.custom.formula ?? "").trim().replaceAll(" ", "");
        const match = formula.match(/^(\d*)d(\d+)([+-]\d+)?$/i);
        if (!match && !numeric(formula)) return false;
        number = match ? Number(match[1] || 1) : 0;
        die = Number(match?.[2] ?? 0);
        bonus = match ? match[3] : formula;
    }
    // Keep an explicit ability reference live. Never resolve an arbitrary roll formula.
    const reference = bonus?.toString().trim().match(/^@(mod|abilities\.(\w+)\.mod)(?:\s*([+-])\s*(\d+))?$/);
    if (reference) {
        if (!number || !die) return false;
        mod = reference[2] ? abilities?.[reference[2]]?.mod : mod;
        if (!Number.isFinite(mod)) return false;
        bonus = reference[3] ? Number(reference[3] + reference[4]) : 0;
        if (!Number.isSafeInteger(bonus)) return false;
    } else if (bonus && !numeric(bonus)) return false;
    bonus = Number(bonus || 0);
    if (!number || !die) {
        if (bonus <= 0) return;
        const revised = String(Math.max(1, Math.round(bonus * ratio)));
        if (manual) part.custom.formula = revised;
        else part.bonus = revised;
        return [String(bonus), revised];
    }
    mod ??= 0;
    const formula = () => withBonus(number + "d" + die + (reference ? " + @" + reference[1] : ""), bonus);
    const before = formula();
    const mean = (die + 1) / 2;
    const target = Math.max(1, Math.round((number * mean + bonus + mod) * ratio));
    number = Math.max(1, Math.round((target - mod - bonus) / mean));
    bonus = Math.max(1 - number - mod, target - Math.floor(number * mean) - mod);
    const after = formula();
    if (manual) part.custom.formula = after;
    else Object.assign(part, {number, bonus: reference ? withBonus("@" + reference[1], bonus) : bonus ? String(bonus) : ""});
    return [before, after];
}

function adjustItem(item, actor, ratio, delta, changes, review) {
    const system = item.system;
    if (!system) return;
    const activities = Object.values(system.activities ?? {});
    if (item.type === "spell") {
        if (activities.some(a => a.damage?.parts?.length)) review.add(item.name);
        return;
    }
    const note = (kind, before, after) => {
        if (before !== after) changes.push({name: item.name, kind, before, after});
    };
    const abilityMod = activity => {
        const prepared = actor.items?.get?.(item._id)?.system.activities?.get?.(activity?._id);
        return actor.system.abilities?.[prepared?.ability ?? activity?.attack?.ability]?.mod;
    };
    const damage = (part, activity, base = false) => {
        const implicit = base && !(activity?.attack?.type?.classification === "spell" && system.type?.value === "natural");
        const mod = implicit || /^\s*@mod\b/.test(part?.bonus) ? abilityMod(activity) : 0;
        const result = scaleDamage(part, ratio, mod, actor.system.abilities);
        if (result === false) review.add(item.name);
        else if (result) note("damage", ...result);
    };
    const offset = (object, key, kind) => {
        if (!delta) return;
        if (!numeric(object[key])) return review.add(item.name);
        const old = Number(object[key]);
        object[key] = String(old + delta);
        note(kind, old, old + delta);
    };
    if (item.type === "weapon") {
        const attack = activities.find(a => a.attack && a.damage?.includeBase !== false);
        damage(system.damage?.base, attack, true);
        if (system.damage?.versatile?.number || system.damage?.versatile?.custom?.enabled) {
            damage(system.damage.versatile, attack, true);
        }
    }
    for (const activity of activities) {
        // dnd5e already applies the new proficiency to calculated attacks and saves.
        if (activity.attack?.flat) offset(activity.attack, "bonus", "attack");
        const dc = activity.save?.dc;
        if (dc && (!dc.calculation || ["flat", "initial"].includes(dc.calculation))) offset(dc, "formula", "dc");
        if (["attack", "save", "damage"].includes(activity.type)) {
            for (const part of activity.damage?.parts ?? []) damage(part, activity);
        }
    }
}

export function scaledCopy(actor, draft) {
    const {name, target, hp, ac, damage} = draft;
    const from = actor.system.details.cr;
    if (actor.type !== "npc" || !ratings.includes(from) || !ratings.includes(target) || from === target
        || !name.trim() || ![hp, ac, damage].every(v => Number.isSafeInteger(v) && v > 0)
        || hp > 99999 || ac > 99 || damage > 20000) throw new Error("Invalid scaling parameters");
    const data = actor.pack ? game.actors.fromCompendium(actor) : actor.toObject();
    delete data._id;
    delete data.ownership;
    delete data.sort;
    if (actor.pack || actor.isToken) delete data.folder;
    data.name = name.trim();
    // A named prototype may deliberately conceal the identity of the NPC.
    // Materialize the source name if the token inherited it from the sheet.
    const tokenName = actor.token?.name || actor.prototypeToken?.name || data.prototypeToken.name;
    data.prototypeToken.name = tokenName?.trim() ? tokenName : baseName(actor.name);
    data.prototypeToken.actorLink = false;
    data.system.details.cr = target;
    const attributes = data.system.attributes;
    Object.assign(attributes.hp, {value: hp, max: hp, formula: hitDice(actor.system, hp), temp: 0, tempmax: 0});
    if (attributes.hd) attributes.hd.spent = 0;
    if (ac !== actor.system.attributes.ac.value) {
        // Newer dnd5e stores the override explicitly. Older versions use calc + flat.
        if ("override" in actor.system.attributes.ac) attributes.ac.override = ac;
        else Object.assign(attributes.ac, {calc: "flat", flat: ac});
    }
    const changes = [], review = new Set();
    const level = actor.system.details.level ?? 0;
    const delta = proficiency(Math.max(level, target)) - proficiency(Math.max(level, from));
    for (const item of data.items ?? []) adjustItem(item, actor, damage / 100, delta, changes, review);
    return {data, changes, review: [...review]};
}
