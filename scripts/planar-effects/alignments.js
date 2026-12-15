const alignments = {
    lg: ["ЗД", "Законно-Добрый", "Lawful Good"],
    ng: ["НД", "Нейтрально-Добрый", "Neutral Good"],
    cg: ["ХД", "Хаотично-Добрый", "Chaotic Good"],
    ln: ["ЗН", "Законно-Нейтральный", "Lawful Neutral"],
    tn: ["ИН", "Истинно-Нейтральный", "True Neutral", "Neutral", "Нейтральный", "n"],
    cn: ["ХН", "Хаотично-Нейтральный", "Chaotic Neutral"],
    le: ["ЗЗ", "Законно-Злой", "Lawful Evil"],
    ne: ["НЗ", "Нейтрально-Злой", "Neutral Evil"],
    ce: ["ХЗ", "Хаотично-Злой", "Chaotic Evil"]
};

const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{Dash_Punctuation}]/gu, "");
const alignmentKeys = new Map(Object.entries(alignments).flatMap(([key, names]) =>
    [key, ...names].map(name => [normalize(name), key])));

export const characterAlignment = actor => actor.system.details?.alignment;
export const parseAlignment = value => alignmentKeys.get(normalize(value));

export function writeAlignment(value, key) {
    const [abbreviation, russian, english] = alignments[key];
    if (/\p{Script=Cyrillic}/u.test(value)) return normalize(value).length === 2 ? abbreviation : russian;
    if (/^[a-z]{1,2}$/i.test(value.trim())) return key.toUpperCase();
    return english;
}

const upper = ["arcadia", "mount-celestia", "bytopia", "elysium", "beastlands", "arborea", "ysgard"];
const lower = ["acheron", "nine-hells", "gehenna", "hades", "carceri", "abyss", "pandemonium"];
export const planeGroups = {upper, lower, other: ["mechanus", "limbo", "outlands"], echoes: ["feywild", "shadowfell"],
    special: ["chaos", "sigil", "far", "demiplanes"], core: ["material", "astral", "ethereal"], inner: ["air", "earth", "fire", "water"],
    energy: ["positive", "negative"], borders: ["ash-smoke", "ice", "magma", "ooze", "lightning", "radiance",
        "minerals", "steam", "dust", "vacuum", "quasi-ash", "salt"]};
export const isGood = alignment => alignment?.endsWith("g") ?? false;
export const bytopiaEligible = alignment => Boolean(alignment && alignment !== "lg" && alignment !== "ng");

export function hasDissonance(alignment, plane) {
    if (upper.includes(plane)) return alignment?.endsWith("e") ?? false;
    return lower.includes(plane) && isGood(alignment);
}
