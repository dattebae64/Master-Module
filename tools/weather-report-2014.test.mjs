import test from "node:test";
import assert from "node:assert/strict";
import {bindRuleSearch, legacyAdvisories, legacyGuide} from "../scripts/weather-report/rules-2014.js";

test("The 2014 guide is isolated from other pages and editions, and has localized sources", () => {
    assert.equal(legacyGuide("2024", "help", "ru"), null);
    assert.equal(legacyGuide("2014", "forecast", "ru"), null);
    const ru = legacyGuide("2014", "help", "ru-RU").flatMap(g => g.cards);
    const en = legacyGuide("2014", "help", "en").flatMap(g => g.cards);
    assert.equal(new Set(ru.map(c => c.id)).size, ru.length);
    assert.deepEqual(ru.map(c => c.id), en.map(c => c.id));
    assert.deepEqual(en, legacyGuide("2014", "help", "fr").flatMap(g => g.cards));
    assert.ok(ru.every(c => c.title && c.text.length && c.sources.length));
    assert.ok(en.every(c => c.title && c.text.length && c.sources.length));
    const find = id => ru.find(c => c.id === id);
    assert.equal(find("sigil_fog").original, "Sigil Fog and Smog");
    assert.match(find("ether_cyclone").text.join(" "), /спасбросок Харизмы/);
    assert.match(find("psychic_wind").text.join(" "), /4d10/);
});

test("Regional forecast notes only appear for matching 2014 conditions", () => {
    const chult = {edition: "2014", region: "chult"};
    const rime = {edition: "2014", region: "icewindDale"};
    const rain = {form: "rain", precipitation: "strong", wind: "strong"};
    const snow = {...rain, form: "snow"};
    assert.deepEqual(legacyAdvisories(chult, rain), ["chultRain", "chultStorm"]);
    assert.deepEqual(legacyAdvisories(chult, {...rain, precipitation: "light"}), ["chultRain"]);
    assert.deepEqual(legacyAdvisories(chult, snow), []);
    assert.deepEqual(legacyAdvisories(chult, rain, {mode: "chaos"}), []);
    assert.deepEqual(legacyAdvisories({...chult, edition: "2024"}, rain), []);
    assert.deepEqual(legacyAdvisories(rime, snow), ["icewindBlizzard"]);
    assert.deepEqual(legacyAdvisories(rime, {...snow, wind: "light"}), []);
});

test("Guide search filters cards, opens matches and restores group state when cleared", () => {
    const a = {textContent: "Лёгкий туман • Light fog", hidden: false};
    const b = {textContent: "Лёгкий ветер • Light wind", hidden: false};
    const groups = [{open: false, querySelectorAll: () => [a]}, {open: true, querySelectorAll: () => [b]}];
    const empty = {hidden: true};
    let onInput;
    const search = {value: "", addEventListener(event, callback) {
        assert.equal(event, "input");
        onInput = callback;
    }};
    bindRuleSearch({
        querySelector: key => key === "[data-wr-rules-search]" ? search : empty,
        querySelectorAll: () => groups
    });
    function filter(value) { search.value = value; onInput(); }
    filter("легкий fog");
    assert.equal(groups[0].open, true);
    assert.equal(groups[1].hidden, true);
    assert.equal(b.hidden, true);
    assert.equal(empty.hidden, true);
    filter("astral wind");
    assert.equal(empty.hidden, false);
    filter("");
    assert.deepEqual(groups.map(g => [g.open, g.hidden]), [[false, false], [true, false]]);
    assert.equal(empty.hidden, true);
    assert.ok(!a.hidden && !b.hidden);
});
