import {legacyRuleGroups} from "./rules-2014-data.js";

const normalize = value => String(value ?? "").toLowerCase().replaceAll("ё", "е");

export function legacyGuide(edition, page, locale) {
    if (edition !== "2014" || page !== "help") return null;
    const lang = /^ru(?:-|$)/i.test(locale) ? "ru" : "en";
    return legacyRuleGroups.map(group => ({
        id: group.id,
        name: group.name[lang],
        cards: group.cards.map(card => ({
            id: card.id,
            title: card.title[lang],
            original: lang === "ru" && card.title.ru !== card.title.en ? card.title.en : null,
            text: card.text[lang],
            sources: card.sources.map(({book, locator}) => book + " · " + locator[lang])
        }))
    }));
}

export function legacyAdvisories(config, result, conditions) {
    const {edition, region} = config;
    const {form, precipitation, wind} = result;
    if (edition !== "2014" || conditions?.mode === "chaos" || !precipitation || precipitation === "none") return [];
    if (region === "chult" && form === "rain") return precipitation === "strong" ? ["chultRain", "chultStorm"] : ["chultRain"];
    if (region === "icewindDale" && form === "snow" && precipitation === "strong" && wind === "strong") return ["icewindBlizzard"];
    return [];
}

export function matchRule(text, query) {
    const haystack = normalize(text);
    return normalize(query).trim().split(/\s+/).every(word => haystack.includes(word));
}

export function bindRuleSearch(root) {
    const search = root.querySelector("[data-wr-rules-search]");
    if (!search) return;
    const groups = Array.from(root.querySelectorAll("[data-wr-rule-group]"), node => ({
        node, cards: Array.from(node.querySelectorAll("[data-wr-rule-card]"), card => ({
            node: card, text: [node.dataset?.wrRuleGroup, card.textContent].join(" ")
        }))
    }));
    const empty = root.querySelector("[data-wr-rules-empty]");
    let openBeforeSearch;
    search.addEventListener("input", () => {
        const query = search.value.trim();
        if (query && !openBeforeSearch) openBeforeSearch = groups.map(({node}) => node.open);
        let count = 0;
        for (const [index, {node, cards}] of groups.entries()) {
            let groupCount = 0;
            for (const card of cards) {
                const visible = matchRule(card.text, query);
                card.node.hidden = !visible;
                if (visible) groupCount++;
            }
            node.hidden = !groupCount;
            if (query) node.open = groupCount > 0;
            else if (openBeforeSearch) node.open = openBeforeSearch[index];
            count += groupCount;
        }
        if (!query) openBeforeSearch = undefined;
        empty.hidden = count > 0;
    });
}
