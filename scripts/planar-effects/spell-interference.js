import {accepts} from "./targets.js";
import {outlandsSuppression} from "./outlands.js";
import {format, label, report, rollMode, sceneEffects} from "./state.js";

const supportiveSpells = new Set([
    "aid", "bless", "calm-emotions", "death-ward", "freedom-of-movement",
    "greater-restoration", "heroism", "heroes-feast", "lesser-restoration", "protection-from-poison",
    "raise-dead", "reincarnate", "remove-curse", "resurrection", "revivify", "true-resurrection"
]);

export function isBeneficialSpell(activity) {
    if (activity.item?.type !== "spell") return false;
    if (activity.type === "heal" || supportiveSpells.has(activity.item.system.identifier)) return true;
    if (activity.item.system.identifier === "dispel-evil-and-good") {
        return ["eBbyE0du7mEJWDbZ", "5nYzFGATnggEH6oq"].includes(activity.id);
    }
    return activity.damage?.parts?.some(part =>
        [...(part.types ?? [])].some(type => Object.hasOwn(CONFIG.DND5E.healingTypes ?? {}, type))) ?? false;
}

async function spendFailedAction(actor, activity) {
    if (!game.modules.get("midi-qol")?.active) return;
    const type = activity.activation?.type;
    if (type === "bonus") await globalThis.MidiQOL?.setBonusActionUsed?.(actor);
    if (type === "reaction") await globalThis.MidiQOL?.setReactionUsed?.(actor);
    if (type === "action" && game.combats?.some(combat => combat.started && combat.combatant?.actor?.uuid === actor.uuid)) {
        await actor.setFlag("midi-qol", "actions", {action: true});
    }
}

async function reportOutlandsFailure(activity, level, message) {
    await spendFailedAction(activity.actor, activity).catch(report);
    const ChatMessage = CONFIG.ChatMessage.documentClass;
    const circle = level === 0 ? label("outlands.cantrip") : format("outlands.circle", {level});
    const content = format("outlands.failure", {spell: activity.item.name, circle});
    const data = {
        flavor: label("outlands.title"),
        speaker: ChatMessage.getSpeaker({actor: activity.actor}),
        content: `<p>${foundry.utils.escapeHTML(content)}</p>`
    };
    const mode = message?.rollMode ?? CONFIG.Dice.BasicRoll?.getMessageMode();
    ChatMessage.applyMode(data, mode);
    await ChatMessage.create(data);
}

export function registerSpellInterference(location) {
    // The D&D 5e hook runs after resource consumption and before concentration, templates or rolls.
    Hooks.on("dnd5e.postActivityConsumption", (activity, usage, message) => {
        const level = outlandsSuppression(activity, usage);
        if (level === undefined) return;
        reportOutlandsFailure(activity, level, message).catch(report);
        return false;
    });

    const consuming = new WeakSet();
    const classes = new Set(Object.values(CONFIG.DND5E.activityTypes ?? {}).map(({documentClass}) => documentClass?.prototype));
    const methods = [...classes].filter(prototype => typeof prototype?.consume === "function")
        .map(prototype => [prototype, prototype.consume]);
    for (const [prototype, consume] of methods) {
        prototype.consume = async function (usage, message, ...args) {
            const actor = this.actor;
            const scene = actor && location(actor);
            if (!scene || !accepts(scene, actor) || !usage || !sceneEffects(scene).gehennaInterference
                || !actor.canUserModify(game.user, "update") || !isBeneficialSpell(this) || consuming.has(usage)
                || outlandsSuppression(this, usage) !== undefined) {
                return consume.call(this, usage, message, ...args);
            }
            consuming.add(usage);
            try {
                const ability = "cha";
                const target = 10;
                const chat = {create: false, rollMode: message?.rollMode};
                const automatic = rollMode("gehenna") === "automatic";
                const dialog = automatic ? {configure: false} : {
                    configure: true,
                    options: {window: {title: label("outer.gehennaInterference"),
                        subtitle: format("outer.gehennaPrompt", {actor: actor.name, spell: this.item.name, target})}}
                };
                const [roll] = await actor.rollSavingThrow({ability, target}, dialog, chat) ?? [];
                if (!Number.isFinite(roll?.total)) return false;
                const spent = await consume.call(this, usage, message, ...args);
                if (spent === false) return false;
                const failed = roll.total < target;
                if (failed) await spendFailedAction(actor, this).catch(report);
                const outcome = label(failed ? "outer.gehennaFailed" : "outer.gehennaPassed");
                const flavor = format("outer.gehennaCast", {outcome});
                await CONFIG.Dice.D20Roll.toMessage([roll], {
                    type: "save", system: {ability},
                    speaker: CONFIG.ChatMessage.documentClass.getSpeaker({actor}), flavor
                }, {rollMode: chat.rollMode}).catch(report);
                return failed ? false : spent;
            } finally {
                consuming.delete(usage);
            }
        };
    }
}
