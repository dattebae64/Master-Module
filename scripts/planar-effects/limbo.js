import {Constants as C, ROOT} from "../requests/constants.js";
import {commitPlanarUpdates, createEffect, day, deleteEffect, effectFlag, effectState, planarEffect, updateEffect} from "./outer-effects.js";
import {format, isDnd5e, label, report, sceneEffects, viewedScene} from "./state.js";

const icon = `${ROOT}/assets/planar-portals/icons/limbo.png`;
const sizes = ["tiny", "small", "medium", "large", "huge"];
const actions = {
    move: {icon: "fa-arrows-up-down-left-right", bySize: [5, 10, 15, 20, 25]},
    transform: {icon: "fa-shapes", bySize: [10, 15, 20, 25, 25]},
    stabilize: {icon: "fa-shield"}
};
const text = key => label(`limbo.${key}`);
let toolbar;
let usingThought = false;

export function limboDC(action, choice) {
    if (action === "stabilize") return Number.isSafeInteger(choice) && choice >= 10 && choice % 10 === 0 ? choice / 2 : undefined;
    return actions[action]?.bySize?.[sizes.indexOf(choice)];
}

export const limboMoveDistance = (total, dc) => total < dc ? 0 : 5 + total - dc;

export function canUseLimbo(scene = viewedScene()) {
    return Boolean(scene && isDnd5e() && foundry.documents?.modifyBatch
        && (game.user.isGM || sceneEffects(scene).outerPlane === "limbo"));
}

export const limboToolbarOpen = () => Boolean(toolbar?.isConnected);

function closeToolbar() {
    toolbar?.remove();
    toolbar = undefined;
}

export function toggleLimboToolbar() {
    if (!canUseLimbo() || limboToolbarOpen()) return closeToolbar();
    toolbar = document.createElement("section");
    toolbar.id = "mm-limbo-toolbar";
    toolbar.setAttribute("role", "group");
    toolbar.setAttribute("aria-label", text("title"));
    for (const [action, config] of Object.entries(actions)) {
        const button = document.createElement("button");
        button.type = "button";
        const symbol = document.createElement("i");
        symbol.className = `fa-solid ${config.icon}`;
        symbol.setAttribute("aria-hidden", "true");
        button.append(symbol, document.createTextNode(text(action)));
        button.addEventListener("click", event => useThought(action, event).catch(report));
        toolbar.append(button);
    }
    (document.getElementById("interface") ?? document.body).append(toolbar);
}

function thoughtSource(scene) {
    const controlled = globalThis.canvas?.tokens?.controlled ?? [];
    if (controlled.length > 1) return {};
    const token = controlled[0];
    const actor = token?.actor ?? game.user.character;
    if (!actor?.canUserModify(game.user, "update") || typeof actor.rollAbilityCheck !== "function") return {};
    return {actor, token: token?.document ?? scene.tokens.find(entry => entry.actor?.uuid === actor.uuid)};
}

async function chooseThought(action, actor) {
    const body = document.createElement("div");
    const hint = document.createElement("p");
    hint.textContent = text(`${action}Hint`);
    const field = document.createElement("label");
    const stabilize = action === "stabilize";
    const input = document.createElement(stabilize ? "input" : "select");
    input.name = "choice";
    if (stabilize) {
        Object.assign(input, {type: "number", min: "10", step: "10", required: true});
        input.setAttribute("value", "10");
    } else {
        const choices = action === "transform" ? sizes.slice(0, -1) : sizes;
        for (const size of choices) {
            const option = document.createElement("option");
            option.value = size;
            const name = action === "transform" && size === "large" ? "largeOrMore" : size;
            option.textContent = format("limbo.sizeDC", {size: text(`sizes.${name}`), dc: limboDC(action, size)});
            input.append(option);
        }
    }
    field.append(document.createTextNode(text(stabilize ? "radius" : "size")), input);
    const dc = document.createElement("output");
    dc.dataset.limboDc = "";
    dc.setAttribute("aria-live", "polite");
    dc.textContent = format("limbo.dc", {dc: limboDC(action, stabilize ? 10 : "tiny")});
    body.append(hint, field, dc);
    return foundry.applications.api.DialogV2.wait({
        window: {title: text(action), subtitle: actor.name},
        content: body.outerHTML,
        modal: true, rejectClose: false,
        render: (_event, dialog) => {
            const choice = dialog.element.querySelector("[name=choice]");
            const difficulty = dialog.element.querySelector("[data-limbo-dc]");
            choice?.addEventListener("input", () => {
                const value = limboDC(action, stabilize ? choice.valueAsNumber : choice.value);
                difficulty.textContent = value === undefined ? text("radiusInvalid") : format("limbo.dc", {dc: value});
            });
        },
        buttons: [{
            action: "roll", label: text("roll"), icon: "fa-solid fa-dice-d20", default: true,
            callback: (_event, button) => {
                const field = button.form.elements.namedItem("choice");
                return stabilize ? field.valueAsNumber : field.value;
            }
        }]
    });
}

function stabilizeArea(actor, sceneId, token, radius, success) {
    const previous = planarEffect(actor, "limboStability");
    if (!success) return previous ? [deleteEffect(previous)] : [];
    const center = token?.object?.center;
    const state = {kind: "limboStability", sceneId, radius, endsAt: game.time.worldTime + day};
    if (center) state.center = {x: center.x, y: center.y};
    const data = {
        name: text("stabilized"), img: icon, disabled: false,
        description: `<p>${format("limbo.stabilizeResult", {radius})}</p>`
    };
    return [previous ? updateEffect(previous, {...data, [`flags.${C.ID}.${effectFlag}`]: state})
        : createEffect(actor, {...data, flags: {[C.ID]: {[effectFlag]: state}}})];
}

export function expireStabilizedArea(actor, now) {
    const effect = planarEffect(actor, "limboStability");
    return effect && effectState(effect).endsAt <= now ? [deleteEffect(effect)] : [];
}

async function useThought(action, event) {
    const scene = viewedScene();
    if (usingThought || !canUseLimbo(scene)) return;
    const {actor, token} = thoughtSource(scene);
    if (!actor) return ui.notifications.warn(text("selectActor"));

    usingThought = true;
    try {
        const choice = await chooseThought(action, actor);
        if (choice == null || !canUseLimbo() || viewedScene()?.id !== scene.id || !actor.canUserModify(game.user, "update")) return;
        const dc = limboDC(action, choice);
        if (dc === undefined) return ui.notifications.warn(text("radiusInvalid"));
        const ability = "int";
        const [roll] = await actor.rollAbilityCheck({ability, target: dc, event}, {configure: false}, {create: false}) ?? [];
        if (!Number.isFinite(roll?.total)) return;
        const success = roll.total >= dc;
        const summary = !success ? text("failed") : format(`limbo.${action}Result`, {
            distance: limboMoveDistance(roll.total, dc), radius: choice
        });
        const headline = format("limbo.chatCheck", {action: text(action), dc});
        const message = await CONFIG.Dice.D20Roll.toMessage([roll], {
            type: "check", system: {ability}, speaker: CONFIG.ChatMessage.documentClass.getSpeaker({actor, token}),
            flavor: `<p>${headline}</p><p>${summary}</p>`
        }, {create: false});
        const operations = action === "stabilize" ? stabilizeArea(actor, scene.id, token, choice, success) : [];
        await commitPlanarUpdates([...operations, {action: "create", documentName: "ChatMessage", data: [message]}]);
    } finally {
        usingThought = false;
    }
}

export function registerLimbo(refresh) {
    Hooks.on("canvasTearDown", closeToolbar);
    Hooks.on("updateScene", scene => {
        if (scene.id === viewedScene()?.id && !canUseLimbo(scene)) closeToolbar();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && toolbar?.contains(document.activeElement)) {
            closeToolbar();
            refresh();
        }
    });
}
