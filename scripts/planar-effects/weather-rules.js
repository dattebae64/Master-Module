export const hazards = ["wind", "precipitation", "cold", "heat"];

export function risks(weather) {
    const ids = [];
    if (weather?.wind?.speed >= 3) ids.push("wind");
    if (weather?.precipitation?.intensity >= 0.75) ids.push("precipitation");
    if (Number.isFinite(weather?.temperature)) {
        const f = weather.temperature * 1.8 + 32;
        if (f <= 0) ids.push("cold");
        if (f >= 100) ids.push("heat");
    }
    return ids;
}

export function hazardForRoll(config, attack) {
    if (!attack) return config.skill === "prc" ? "precipitation" : null;
    const activity = config.subject;
    const type = activity?.getActionType?.(config.attackMode) ?? activity?.actionType;
    return activity?.item?.type === "weapon" && (type === "rwak" ||
        (!type && activity.attack?.type?.value === "ranged")) ? "wind" : null;
}

export function applies(mode, approved, exposed) {
    return Boolean(exposed && (mode === "auto" || (mode === "confirm" && approved)));
}

export function exposureSave(actor, options, hazard, hours, edition) {
    const heat = hazard === "heat";
    const damage = heat ? "fire" : "cold";
    if (!options?.exposed || (heat ? options.water : options.warm)) return;
    if (["dr","di"].some(k => actor.system.traits?.[k]?.value?.has(damage))) return;
    const armor = actor.items?.some(item => item.system?.equipped &&
        ["medium","heavy"].includes(item.system.type?.value));
    return {ability:"con", target:heat ? 5 + hours : 10,
        disadvantage:Boolean(heat && armor), advantage:Boolean(!heat && edition === "2024" && options.blanket)};
}
