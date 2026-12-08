import {Constants as C, ROOT} from "../requests/constants.js";
import {commitPlanarUpdates, createEffect, day, deleteEffect, effectFlag, effectState, planarEffect, updateEffect} from "./outer-effects.js";
import {flag, format, isDnd5e, label, report, rollMode, rulesChanged, sceneEffects, viewedScene, worldScope} from "./state.js";

const icon = `${ROOT}/assets/planar-portals/icons/limbo.png`;
const sizes = ["tiny", "small", "medium", "large", "huge"];
const animations = ["hexa", "energy"];
const lightFlag = "limboLightActor";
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
        && ((game.user.isGM && !worldScope()) || sceneEffects(scene).outerPlane === "limbo"));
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
    body.className = "mm-limbo-form";
    const hint = document.createElement("p");
    hint.textContent = text(`${action}Hint`);
    const field = document.createElement("label");
    const stabilize = action === "stabilize";
    const input = document.createElement(stabilize ? "input" : "select");
    input.name = "choice";
    if (stabilize) {
        input.type = "hidden";
        input.value = "10";
        const stepper = document.createElement("div");
        stepper.className = "mm-limbo-stepper";
        stepper.setAttribute("role", "group");
        stepper.setAttribute("aria-label", text("radius"));
        const radius = document.createElement("output");
        radius.dataset.limboRadius = "";
        radius.textContent = format("limbo.radiusValue", {radius: 10});
        for (const step of [-10, 10]) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.limboStep = step;
            button.textContent = step < 0 ? "−" : "+";
            button.setAttribute("aria-label", text(step < 0 ? "decreaseRadius" : "increaseRadius"));
            button.disabled = step < 0;
            stepper.append(button);
            if (step < 0) stepper.append(radius);
        }
        body.append(hint, input, stepper, ...lightFields());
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
    if (!stabilize) {
        field.append(document.createTextNode(text("size")), input);
        body.append(hint, field);
    }
    const dc = document.createElement("output");
    dc.dataset.limboDc = "";
    dc.setAttribute("aria-live", "polite");
    dc.textContent = format("limbo.dc", {dc: limboDC(action, stabilize ? 10 : "tiny")});
    body.append(dc);
    return foundry.applications.api.DialogV2.wait({
        window: {title: text(action), subtitle: actor.name},
        content: body.outerHTML,
        modal: true, rejectClose: false,
        render: (_event, dialog) => wireThoughtControls(dialog.element, action),
        buttons: [{
            action: "roll", label: text("roll"), icon: "fa-solid fa-dice-d20", default: true,
            callback: (_event, button) => {
                const form = button.form.elements;
                const choice = form.namedItem("choice").value;
                if (!stabilize) return {size: choice};
                return {radius: Number(choice), animation: {
                    type: form.namedItem("animation").value,
                    intensity: form.namedItem("intensity").valueAsNumber,
                    speed: form.namedItem("speed").valueAsNumber
                }};
            }
        }]
    });
}

function lightFields() {
    const field = document.createElement("label");
    const select = document.createElement("select");
    select.name = "animation";
    for (const type of animations) {
        const option = document.createElement("option");
        option.value = type;
        option.textContent = text(type);
        select.append(option);
    }
    field.append(text("lightAnimation"), select);
    const ranges = ["intensity", "speed"].map(name => {
        const label = document.createElement("label");
        const range = document.createElement("input");
        Object.assign(range, {type: "range", name, min: name === "speed" ? "0" : "1", max: "10", step: "1"});
        range.setAttribute("value", "5");
        const value = document.createElement("output");
        value.textContent = "5";
        label.append(text(name), range, value);
        return label;
    });
    return [field, ...ranges];
}

function wireThoughtControls(element, action) {
    const choice = element.querySelector("[name=choice]");
    const difficulty = element.querySelector("[data-limbo-dc]");
    if (action !== "stabilize") {
        choice.addEventListener("change", () => {
            difficulty.textContent = format("limbo.dc", {dc: limboDC(action, choice.value)});
        });
        return;
    }
    const radius = element.querySelector("[data-limbo-radius]");
    const decrease = element.querySelector('[data-limbo-step="-10"]');
    for (const button of element.querySelectorAll("[data-limbo-step]")) {
        button.addEventListener("click", () => {
            const next = Number(choice.value) + Number(button.dataset.limboStep);
            const dc = limboDC(action, next);
            if (dc === undefined) return;
            choice.value = String(next);
            radius.textContent = format("limbo.radiusValue", {radius: next});
            difficulty.textContent = format("limbo.dc", {dc});
            decrease.disabled = next === 10;
        });
    }
    for (const range of element.querySelectorAll('input[type="range"]')) {
        range.addEventListener("input", () => { range.nextElementSibling.textContent = range.value; });
    }
}

function validAnimation({type, speed, intensity} = {}) {
    return animations.includes(type) && Number.isInteger(speed) && speed >= 0 && speed <= 10
        && Number.isInteger(intensity) && intensity >= 1 && intensity <= 10;
}

function stabilizeArea(actor, scene, token, choice, success, messageId) {
    const previous = planarEffect(actor, "limboStability");
    if (!success) return previous ? [deleteEffect(previous)] : [];
    const {x, y} = token.object.center;
    const {radius, animation} = choice;
    const state = {kind: "limboStability", sceneId: scene.id, tokenId: token.id, messageId, radius, animation,
        endsAt: game.time.worldTime + day, center: {x: Math.round(x), y: Math.round(y)},
        elevation: token.elevation ?? 0, levelId: globalThis.canvas?.level?.id ?? null};
    const data = {
        name: text("stabilized"), img: icon, disabled: false,
        description: `<p>${format("limbo.stabilizeResult", {radius})}</p>`
    };
    return [previous ? updateEffect(previous, {...data, [`flags.${C.ID}.${effectFlag}`]: state})
        : createEffect(actor, {...data, flags: {[C.ID]: {[effectFlag]: state}}})];
}

export function limboLightRemovals(scenes, actorUuid, retainedId) {
    return scenes.flatMap(scene => {
        const ids = [...(scene.lights?.values() ?? [])].filter(light => light.id !== retainedId
            && (actorUuid ? light.getFlag(C.ID, lightFlag) === actorUuid : light.getFlag(C.ID, lightFlag))).map(light => light.id);
        return ids.length ? [{action: "delete", documentName: "AmbientLight", parent: scene, ids}] : [];
    });
}

export function removeOrphanedLimboLights() {
    const operations = [...game.scenes.values()].flatMap(scene => {
        const ids = [...(scene.lights?.values() ?? [])].filter(light => {
            const uuid = light.getFlag(C.ID, lightFlag);
            const actor = uuid && foundry.utils.fromUuidSync(uuid, {strict: false});
            return uuid && (!actor || effectState(planarEffect(actor, "limboStability"))?.messageId !== light.id);
        }).map(light => light.id);
        return ids.length ? [{action: "delete", documentName: "AmbientLight", parent: scene, ids}] : [];
    });
    return commitPlanarUpdates(operations);
}

export function expireStabilizedArea(actor, now) {
    const effect = planarEffect(actor, "limboStability");
    return effect && effectState(effect).endsAt <= now
        ? [deleteEffect(effect), ...limboLightRemovals([...(game.scenes?.values() ?? [])], actor.uuid)] : [];
}

export function limboLightData(state, actor, scene) {
    const {x, y} = state.center;
    const radius = ["m", "meter", "meters", "м"].includes(scene.grid?.units?.trim().toLowerCase())
        ? Math.round(state.radius * 30.48) / 100 : state.radius;
    return {
        _id: state.messageId, name: format("limbo.lightName", {actor: actor.name}), x, y, elevation: state.elevation,
        levels: state.levelId && scene.levels?.has(state.levelId) ? [state.levelId] : [], walls: false,
        config: {dim: radius, bright: 0, color: "#739cff", alpha: 0.35, animation: state.animation},
        flags: {[C.ID]: {[lightFlag]: actor.uuid}}
    };
}

export function syncStabilizationLight(actor, now, changed) {
    const expired = expireStabilizedArea(actor, now);
    if (expired.length) return expired;
    const state = effectState(planarEffect(actor, "limboStability"));
    if (!state && !changed) return [];
    const scenes = [...game.scenes.values()];
    if (!state) return limboLightRemovals(scenes, actor.uuid);
    if (!/^[a-z\d]{16}$/i.test(state.messageId)) return [];
    const scene = game.scenes.get(state.sceneId);
    if (!scene?.lights || scene.lights.has(state.messageId)) return [];

    const token = scene.tokens.get(state.tokenId);
    const message = game.messages.get(state.messageId);
    const {x, y} = state.center ?? {};
    const dc = limboDC("stabilize", state.radius);
    if (!token?.actor || token.actor.uuid !== actor.uuid || !message?.author || message.type !== "check"
        || message.system?.ability !== "int" || message.speaker?.token !== token.id || dc === undefined
        || ![x, y, state.elevation, state.endsAt].every(Number.isFinite) || !(message.rolls[0]?.total >= dc)
        || !validAnimation(state.animation) || !CONFIG.Canvas?.lightAnimations?.[state.animation.type]) return [];
    if (!message.author.isGM && (sceneEffects(scene).outerPlane !== "limbo" || !actor.testUserPermission(message.author, "OWNER"))) return [];
    return [...limboLightRemovals(scenes, actor.uuid, state.messageId), {
        action: "create", documentName: "AmbientLight", parent: scene, keepId: true, data: [limboLightData(state, actor, scene)]
    }];
}

async function useThought(action, event) {
    const scene = viewedScene();
    if (usingThought || !canUseLimbo(scene)) return;
    const {actor, token} = thoughtSource(scene);
    if (!actor) return ui.notifications.warn(text("selectActor"));
    const stabilize = action === "stabilize";
    if (stabilize && !token?.object?.center) return ui.notifications.warn(text("selectToken"));
    const resetId = sceneEffects(scene).resetId;

    usingThought = true;
    try {
        const choice = await chooseThought(action, actor);
        if (choice == null || !canUseLimbo() || viewedScene()?.id !== scene.id || !actor.canUserModify(game.user, "update")) return;
        const dc = limboDC(action, choice.radius ?? choice.size);
        if (dc === undefined || (stabilize && !validAnimation(choice.animation))) return ui.notifications.warn(text("radiusInvalid"));
        const ability = "int";
        const [roll] = await actor.rollAbilityCheck({ability, target: dc, event}, {configure: rollMode("limbo") !== "automatic"}, {create: false}) ?? [];
        if (!Number.isFinite(roll?.total) || resetId !== sceneEffects(scene).resetId || viewedScene()?.id !== scene.id
            || (stabilize && !token.object?.center)) return;
        const success = roll.total >= dc;
        const summary = !success ? text("failed") : format(`limbo.${action}Result`, {
            distance: limboMoveDistance(roll.total, dc), radius: choice.radius
        });
        const headline = format("limbo.chatCheck", {action: text(action), dc});
        const message = await CONFIG.Dice.D20Roll.toMessage([roll], {
            type: "check", system: {ability}, speaker: CONFIG.ChatMessage.documentClass.getSpeaker({actor, token}),
            flavor: `<p>${headline}</p><p>${summary}</p>`
        }, {create: false});
        const messageId = foundry.utils.randomID();
        const operations = stabilize ? stabilizeArea(actor, scene, token, choice, success, messageId) : [];
        await commitPlanarUpdates([{action: "create", documentName: "ChatMessage", data: [{...message, _id: messageId}], keepId: true}, ...operations]);
        if (stabilize && success && !game.users.activeGM) ui.notifications.info(text("lightWaitingForGM"));
    } finally {
        usingThought = false;
    }
}

export function registerLimbo(refresh) {
    Hooks.on("canvasTearDown", closeToolbar);
    Hooks.on(rulesChanged, () => {
        if (limboToolbarOpen() && sceneEffects().outerPlane !== "limbo") closeToolbar();
        refresh();
    });
    Hooks.on("updateScene", (scene, changes) => {
        const {resetId, outerPlane} = changes?.flags?.[C.ID]?.[flag] ?? {};
        if (scene.id === viewedScene()?.id && limboToolbarOpen()
            && (resetId || (outerPlane !== undefined && outerPlane !== "limbo") || !canUseLimbo(scene))) {
            closeToolbar();
            refresh();
        }
    });
    Hooks.on("updateScene", (_scene, changes) => {
        if (worldScope() && "active" in changes && limboToolbarOpen() && !canUseLimbo()) {
            closeToolbar();
            refresh();
        }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && toolbar?.contains(document.activeElement)) {
            closeToolbar();
            refresh();
        }
    });
}
