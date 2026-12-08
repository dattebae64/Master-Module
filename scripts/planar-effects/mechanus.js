import {Constants as C} from "../requests/constants.js";
import {label, sceneEffects, viewedScene} from "./state.js";

// Build average values from the configured formula, after the system has applied critical dice and flat bonuses.
const rollContexts = new WeakMap();
const selection = /^(k[hl]?|d[hl]?)(\d*)$/i;
const averageDie = "masterModuleAverageDie";

function sizeValue(number, formula, api) {
    if (Number.isFinite(number)) return number;
    return formula ? Math.trunc(api.Roll.fromTerms(averageTerms(formula.terms, api)).evaluateSync().total) : NaN;
}

export function averageTerms(terms, api, dice = []) {
    const {DiceTerm, FunctionTerm, NumericTerm, ParentheticalTerm, PoolTerm} = api.terms;
    const additive = terms.every(term => !term.operator || term.operator === "+" || term.operator === "-");
    let sign = 1;
    let runningMean = 0;
    return terms.map(term => {
        if (term.operator === "+" || term.operator === "-") sign = term.operator === "-" ? -1 : 1;
        if (term instanceof DiceTerm) {
            const count = sizeValue(term.number, term._number, api);
            const faces = sizeValue(term.faces, term._faces, api);
            if (!Number.isFinite(count) || !Number.isFinite(faces)) return term;
            let used = Math.abs(count);
            for (const modifier of term.modifiers) {
                const match = selection.exec(modifier);
                if (!match) continue;
                const limit = Number(match[2] || 1);
                used = match[1].toLowerCase().startsWith("k") ? Math.min(used, limit) : Math.max(0, used - limit);
            }
            const min = Number.isFinite(term.minValue) ? term.minValue : 1;
            const mean = faces > 0 ? min + (faces - 1) / 2 : 0;
            let total = Math.floor(used * mean);
            if (additive) {
                // Carry the fractional remainder between additive dice groups, ignoring flat modifiers.
                const direction = sign * Math.sign(count);
                const next = runningMean + direction * used * mean;
                total = direction * (Math.floor(next) - Math.floor(runningMean));
                runningMean = next;
            }
            if (used > 0) dice.push({count: used, faces, total});
            const options = {...term.options};
            if (count > 0 && used > 0 && used <= 999 && Number.isInteger(faces) && faces >= 2 && min === 1) {
                options[averageDie] = {count: used, faces, total};
            }
            return new NumericTerm({number: Math.sign(count) * total, options});
        }
        if (term instanceof ParentheticalTerm) {
            const roll = term.roll ?? api.Roll.create(term.term);
            return ParentheticalTerm.fromTerms(averageTerms(roll.terms, api, dice), term.options);
        }
        if (term instanceof PoolTerm || term instanceof FunctionTerm) {
            const source = term.rolls?.length ? term.rolls : term.terms.map(formula => api.Roll.create(formula));
            const rolls = source.map(roll => api.Roll.fromTerms(averageTerms(roll.terms, api, dice)));
            const data = {rolls, terms: rolls.map(roll => roll.formula), options: term.options};
            return term instanceof PoolTerm
                ? new PoolTerm({...data, modifiers: term.modifiers.filter(modifier => selection.test(modifier))})
                : new FunctionTerm({...data, fn: term.fn});
        }
        return term;
    });
}

function damageScene(config, message) {
    const id = message?.data?.speaker?.scene;
    return config.subject?.actor?.token?.parent ?? (id ? game.scenes.get(id) : undefined) ?? viewedScene();
}

export function averageDamageEnabled(scene) {
    const state = sceneEffects(scene);
    return state.mechanus ?? (state.outerPlane === "mechanus");
}

function isHealing(message, config) {
    return message?.data?.type === "healing" || message?.["data.type"] === "healing" || config.subject?.type === "heal";
}

function applyAverage(roll) {
    const context = rollContexts.get(roll);
    const scene = context?.scene ?? viewedScene();
    if (averageDamageEnabled(scene) && !context?.healing && roll.options.rollType !== "healing"
        && !Object.hasOwn(CONFIG.DND5E.healingTypes, roll.options.type)
        && !roll._evaluated && !roll.isDeterministic) {
        const dice = [];
        roll.terms = averageTerms(roll.terms, foundry.dice, dice);
        if (dice.length) roll.options.masterModuleAverageDice = dice;
        roll.resetFormula();
    }
}

const averageResult = (total, count, index) =>
    Math.floor((index + 1) * total / count) - Math.floor(index * total / count);

export function restoreAverageDice(roll, {Die, NumericTerm}) {
    let restored = false;
    roll.terms = roll.terms.map(term => {
        if (!(term instanceof NumericTerm) || !term.options?.[averageDie]) return term;
        const {[averageDie]: {count, faces, total}, ...options} = term.options;
        // Serialize an evaluated core Die so D&D and Midi's damage breakdown see real dice.
        const die = Die.fromData({
            class: "Die", evaluated: true, number: count, faces, options,
            results: Array.from({length: count}, (_, i) => ({result: averageResult(total, count, i), active: true}))
        });
        if (die.total !== term.total) return term;
        restored = true;
        return die;
    });
    if (restored) {
        delete roll.options.masterModuleAverageDice;
        roll.resetFormula();
    }
    return roll;
}

function averageDamage(wrapped, ...args) {
    applyAverage(this);
    const showDice = Boolean(this.options.masterModuleAverageDice?.length);
    const result = wrapped(...args);
    if (!showDice) return result;
    const finish = roll => finalizeAverageDamage(roll, foundry.dice.terms);
    return result instanceof Promise ? result.then(finish) : finish(result);
}

export function finalizeAverageDamage(roll, terms) {
    const total = roll.total;
    restoreAverageDice(roll, terms);
    if (!Number.isFinite(total)) return roll;
    const rounded = Math.floor(total);
    roll._total = rounded;
    return roll;
}

function renderAverageDice(message, html) {
    if (!message.isContentVisible || html.querySelector(".mm-mechanus-dice")) return;
    const dice = (message.rolls ?? []).flatMap(roll => roll.options?.masterModuleAverageDice ?? []);
    if (!dice.length) return;
    const content = html.querySelector(".message-content");
    if (!content) return;
    const create = tag => html.ownerDocument.createElement(tag);
    const details = create("details");
    details.className = "mm-mechanus-dice";
    const heading = create("summary");
    heading.textContent = label("mechanusDice");
    details.append(heading);
    for (const {count, faces, total, mean} of dice) {
        const value = total ?? Math.floor(count * mean);
        if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(faces) || !Number.isFinite(value)) continue;
        const group = create("div");
        group.append(`${count}d${faces}`);
        const results = create("ol");
        results.className = "dice-rolls";
        for (let i = 0; i < Math.min(count, 24); i++) {
            const die = create("li");
            die.className = "roll";
            die.textContent = averageResult(value, count, i).toLocaleString(game.i18n.lang);
            results.append(die);
        }
        if (count > 24) {
            const more = create("li");
            more.textContent = `× ${count}`;
            results.replaceChildren(results.firstElementChild, more);
        }
        group.append(results);
        details.append(group);
    }
    content.append(details);
}

export function registerMechanus() {
    Hooks.on("renderChatMessageHTML", renderAverageDice);
    Hooks.on("dnd5e.preRollDamageV2", (config, _dialog, message) => {
        if (!averageDamageEnabled(damageScene(config, message)) || isHealing(message, config)) return;
        if (config.critical) config.critical.powerfulCritical = false;
        for (const roll of config.rolls ?? []) {
            if (roll.options?.critical) roll.options.critical.powerfulCritical = false;
        }
    });
    Hooks.on("dnd5e.postRollConfiguration", (rolls, config, _dialog, message) => {
        for (const roll of rolls) {
            if (roll instanceof CONFIG.Dice.DamageRoll) {
                rollContexts.set(roll, {scene: damageScene(config, message), healing: isHealing(message, config)});
                // Replace the dice in the configured damage roll even if a module handles its evaluation.
                applyAverage(roll);
            }
        }
    });
    Hooks.once("ready", () => {
        const prototype = CONFIG.Dice.DamageRoll?.prototype;
        if (!prototype) return;
        for (const method of ["evaluate", "evaluateSync"]) {
            if (game.modules.get("lib-wrapper")?.active && globalThis.libWrapper?.register) {
                libWrapper.register(C.ID, `CONFIG.Dice.DamageRoll.prototype.${method}`, averageDamage, "WRAPPER");
            } else {
                const original = prototype[method];
                prototype[method] = function (...args) {
                    return averageDamage.call(this, original.bind(this), ...args);
                };
            }
        }
    });
}
