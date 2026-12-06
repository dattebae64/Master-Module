import {Constants as C} from "../requests/constants.js";
import {sceneEffects, viewedScene} from "./state.js";

// Build average values from the configured formula, after the system has applied critical dice and flat bonuses.
const rollContexts = new WeakMap();
const selection = /^(k[hl]?|d[hl]?)(\d*)$/i;

function sizeValue(number, formula, api) {
    if (Number.isFinite(number)) return number;
    return formula ? Math.trunc(api.Roll.fromTerms(averageTerms(formula.terms, api)).evaluateSync().total) : NaN;
}

export function averageTerms(terms, api) {
    const {DiceTerm, FunctionTerm, NumericTerm, ParentheticalTerm, PoolTerm} = api.terms;
    return terms.map(term => {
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
            return new NumericTerm({number: Math.sign(count) * used * mean, options: term.options});
        }
        if (term instanceof ParentheticalTerm) {
            const roll = term.roll ?? api.Roll.create(term.term);
            return ParentheticalTerm.fromTerms(averageTerms(roll.terms, api), term.options);
        }
        if (term instanceof PoolTerm || term instanceof FunctionTerm) {
            const source = term.rolls?.length ? term.rolls : term.terms.map(formula => api.Roll.create(formula));
            const rolls = source.map(roll => api.Roll.fromTerms(averageTerms(roll.terms, api)));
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

function isHealing(message, config) {
    return message?.data?.type === "healing" || message?.["data.type"] === "healing" || config.subject?.type === "heal";
}

function applyAverage(roll) {
    const context = rollContexts.get(roll);
    const scene = context?.scene ?? viewedScene();
    if (sceneEffects(scene).mechanus && !context?.healing && roll.options.rollType !== "healing"
        && !Object.hasOwn(CONFIG.DND5E.healingTypes, roll.options.type)
        && !roll._evaluated && !roll.isDeterministic) {
        roll.terms = averageTerms(roll.terms, foundry.dice);
        roll.resetFormula();
    }
}

function averageDamage(wrapped, ...args) {
    applyAverage(this);
    return wrapped(...args);
}

export function registerMechanus() {
    Hooks.on("dnd5e.preRollDamageV2", (config, _dialog, message) => {
        if (!sceneEffects(damageScene(config, message)).mechanus || isHealing(message, config)) return;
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
