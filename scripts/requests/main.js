import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT, LEVELS, localize, report} from "./constants.js";
import {ImageHelper} from "./imageHelper.js";
import {registerDiceWindow, unregisterDiceWindow} from "./dice-so-nice.js";
import {addRequest, deleteRequest, getQueue, isAllowedRequestImage, isAuthority, playQueueSound} from "./queue.js";
import {migrateRequestSettings, registerRequestSettings} from "./settings.js";
export {getRequestData, addRequest, deleteRequest} from "./queue.js";
const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const panels = new Set();
const defaultPosition = {_anchor: "left", _x: 3, _y: 10};
const openImageHelper = () => ImageHelper.open().catch(report);
Hooks.once("init", () => registerRequestSettings(refreshUI));

function iconButton(className, icon, label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `ar-icon-button ${className}`;
    button.setAttribute("aria-label", label);
    button.title = label;
    const glyph = document.createElement("i");
    glyph.className = icon;
    glyph.setAttribute("aria-hidden", "true");
    button.append(glyph);
    if (action) button.addEventListener("click", action);
    return button;
}

function requestElement(item, mode) {
    const editable = game.user.isGM || item.id === game.user.id;
    const element = document.createElement(editable ? "button" : "div");
    element.className = `ar-request ar-request-container-${mode} ar-level-${item.level}`;
    const priority = localize(`buttons.${LEVELS[item.level]}RequestTooltip`);
    const action = localize(game.user.isGM ? "buttons.accept" : "buttons.withdraw");
    const label = [item.name, priority, editable && action].filter(Boolean).join(" · ");
    element.title = label;
    element.dataset.requestId = item.id;
    if (editable) {
        element.type = "button";
        element.setAttribute("aria-label", label);
        element.addEventListener("click", () => deleteRequest(item.id, game.user.isGM).catch(report));
        element.addEventListener("contextmenu", event => {
            event.preventDefault();
            deleteRequest(item.id).catch(report);
        });
        if (game.user.isGM) element.addEventListener("keydown", event => {
            if (event.key !== "Delete") return;
            event.preventDefault();
            deleteRequest(item.id).catch(report);
        });
    }
    const image = document.createElement("img");
    image.src = isAllowedRequestImage(item.img) ? item.img : "icons/svg/mystery-man.svg";
    image.alt = editable ? "" : label;
    const icon = document.createElement("img");
    icon.className = "ar-queue-warning";
    icon.src = `${ROOT}/assets/request${item.level}.webp`;
    icon.alt = "";
    element.append(image, icon);
    if (game.user.isGM) {
        const container = document.createElement("div");
        container.className = "ar-entry";
        const dismiss = iconButton("ar-dismiss", "fa-solid fa-xmark",
            localize("buttons.dismiss")+" · "+item.name, ()=>deleteRequest(item.id).catch(report));
        container.append(element,dismiss);
        return container;
    }
    return element;
}

function requestButtons(container, className) {
    const icons = ["fa-regular fa-hand", "fa-solid fa-hand", "fa-solid fa-hand-sparkles"];
    container.replaceChildren();
    LEVELS.forEach((level, index) => {
        if (!game.settings.get(C.ID, `${level}Request`)) return;
        container.append(iconButton(`${className} ar-level-${index}`, icons[index],
            localize(`buttons.${level}RequestTooltip`), () => addRequest(index).catch(report)));
    });
}

function setPosition(position) {
    return game.settings.set(C.ID, "requestsPosition", position).catch(report);
}

export function mountChatPanel(app, element) {
    const root = element ?? app.element;
    if (!root?.querySelector) return;
    const input = root.querySelector('[data-application-part="input"]')
        ?? root.querySelector("#chat-controls, .chat-controls, #chat-form, .chat-form");
    if (!input) return;
    const existing = input.querySelector(".advanced-requests-chat-body");
    if (existing) return refreshChatPanel(existing);
    const panel = document.createElement("div");
    panel.className = "advanced-requests-chat-body";
    const queue = document.createElement("div");
    queue.className = "ar-chat-queue";
    const controls = document.createElement("div");
    controls.className = "ar-controls";
    controls.append(
        iconButton("ar-chat-requests-menu", "fa-solid fa-gear", localize("buttons.requestsMenuTooltip"), openImageHelper),
        iconButton("ar-chat-queue-transfer", "fa-solid fa-up-right-from-square", localize("buttons.queueTransferTooltip"),
            () => setPosition("freeScreen"))
    );
    const buttons = document.createElement("div");
    buttons.className = "ar-chat-buttons";
    panel.append(queue, buttons, controls);
    input.prepend(panel);
    panels.add(panel);
    refreshChatPanel(panel);
}

function focusedRequest(panel) {
    const focused = panel?.ownerDocument.activeElement;
    return focused && panel.contains(focused) ? focused.dataset.requestId : undefined;
}

function restoreRequestFocus(queue, id) {
    if (id === undefined) return;
    const doc = queue.ownerDocument;
    if (doc.activeElement && doc.activeElement !== doc.body) return;
    [...queue.querySelectorAll("button[data-request-id]")]
        .find(button => button.dataset.requestId === id)?.focus({preventScroll: true});
}

function refreshChatPanel(panel) {
    panel.style.display = game.settings.get(C.ID, "requestsPosition") === "chat" ? "" : "none";
    const height = Math.max(48, Number(game.settings.get(C.ID, "chatQueueHeight")) || 60);
    panel.style.height = `${height}px`;
    const queue = panel.querySelector(".ar-chat-queue");
    const id = focusedRequest(queue);
    queue.replaceChildren(...getQueue().map(item => requestElement(item, "chat")));
    restoreRequestFocus(queue, id);
    requestButtons(panel.querySelector(".ar-chat-buttons"), "ar-chat-button");
}

export function refreshUI() {
    for (const panel of panels) {
        if (panel.isConnected) refreshChatPanel(panel);
        else panels.delete(panel);
    }
    AdvancedRequestsApp.refresh();
}

export class AdvancedRequestsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static instance = null;
    static DEFAULT_OPTIONS = {
        id: "AdvancedRequestsApp",
        classes: ["advanced-requests-app"],
        window: {frame: false, positioned: false},
        tag: "div"
    };
    static PARTS = {body: {template: `${ROOT}/templates/advanced-requests.hbs`}};

    static activate() {
        this.instance ??= new this();
        return this.refresh();
    }
    static async resetPosition() {
        const app = this.instance;
        app?._interaction?.abort();
        if (app) app._interaction = null;
        const data = game.settings.get(C.ID, "freeScreenData");
        await game.settings.set(C.ID, "freeScreenData", {...data, ...defaultPosition});
        if (game.settings.get(C.ID, "requestsPosition") !== "freeScreen") {
            await game.settings.set(C.ID, "requestsPosition", "freeScreen");
        }
        await this.activate();
    }

    static refresh() {
        if (!this.instance || this.instance._interaction) return;
        this.instance._focusedRequest = focusedRequest(this.instance.element);
        const element = this.instance.element;
        const focused = element?.ownerDocument.activeElement;
        this.instance._focusedHandle = focused && element.contains(focused) ? focused.dataset.queueHandle : undefined;
        return this.instance.render({force: true}).catch(report);
    }
    // Preserve the original module's public class helper for integrations.
    static _render() { return this.refresh(); }

    async _prepareContext() {
        const data = game.settings.get(C.ID, "freeScreenData") ?? {};
        return {
            show: game.settings.get(C.ID, "requestsPosition") === "freeScreen",
            // Old saved _x values measured from the right. Preserve them;
            // new layouts and all newly dragged layouts use a left anchor.
            _anchor: data._anchor === "left" || !Number.isFinite(data._x) ? "left" : "right",
            _x: Math.min(95, Math.max(0, Number.isFinite(data._x) ? data._x : defaultPosition._x)),
            _y: Math.min(95, Math.max(0, Number.isFinite(data._y) ? data._y : defaultPosition._y)),
            _w: game.settings.get(C.ID, "widthDependOnQueue") ? "fit-content" : `${Math.max(55, Number(data._w) || 250)}px`,
            _h: Math.max(55, Number(data._h) || game.settings.get(C.ID, "chatQueueHeight") || 60),
            _z: game.settings.get(C.ID, "freeScreenZIndex")
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const root = this.element;
        this._viewportListeners?.abort();
        this._viewportListeners = new AbortController();
        root.ownerDocument.defaultView.addEventListener("resize", () => this._fitViewport(), {
            signal: this._viewportListeners.signal
        });
        root.style.zIndex = String(context._z);
        root.style.display = context.show ? "flex" : "none";
        root.style.left = context._anchor === "left" ? `${context._x}%` : "auto";
        root.style.right = context._anchor === "right" ? `${context._x}%` : "auto";
        root.style.top = `${context._y}%`;
        root.style.height = `${context._h}px`;
        registerDiceWindow(root, context._z);
        const panel = root.querySelector(".advanced-requests-freeScreen-body");
        const queue = panel.querySelector(".ar-freeScreen-queue");
        queue.replaceChildren(...getQueue().map(item => requestElement(item, "freeScreen")));
        if (context.show) {
            restoreRequestFocus(queue, this._focusedRequest);
            if (this._focusedHandle && root.ownerDocument.activeElement === root.ownerDocument.body) {
                [...root.querySelectorAll("[data-queue-handle]")]
                    .find(handle => handle.dataset.queueHandle === this._focusedHandle)?.focus({preventScroll: true});
            }
        }
        this._focusedRequest = this._focusedHandle = undefined;
        requestButtons(panel.querySelector(".ar-freeScreen-buttons"), "ar-freeScreen-button");
        panel.querySelector(".ar-freeScreen-addButtons").prepend(
            iconButton("ar-window-settings", "fa-solid fa-gear", localize("buttons.requestsMenuTooltip"), openImageHelper),
            iconButton("ar-window-to-chat", "fa-solid fa-message", localize("buttons.backToChat"), () => setPosition("chat"))
        );
        this._bindDrag(root, panel, panel.querySelector(".ar-freeScreen-mover"), false);
        this._bindDrag(root, panel, panel.querySelector(".ar-resizable-handle"), true);
        this._fitViewport();
    }

    _fitViewport() {
        const root = this.element;
        if (!root?.isConnected || root.style.display === "none") return;
        const doc = root.ownerDocument;
        const {innerWidth: width, innerHeight: height} = doc.defaultView;
        if (!width || !height) return;

        const margin = 8;
        const hotbar = (ui.hotbar?.element ?? doc.getElementById("hotbar"))?.getBoundingClientRect();
        // Leave room above the hotbar even when an old position was saved behind it.
        const bottom = hotbar?.height && hotbar.top > margin
            ? Math.min(height, hotbar.top) - margin : height - margin;
        root.style.maxHeight = `${Math.max(0, bottom - margin)}px`;
        const bounds = root.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const left = Math.min(Math.max(margin, width - bounds.width - margin), Math.max(margin, bounds.left));
        const top = Math.min(Math.max(margin, bottom - bounds.height), Math.max(margin, bounds.top));
        if (Math.abs(left - bounds.left) > 0.5) {
            root.style.right = "auto";
            root.style.left = `${left / width * 100}%`;
        }
        if (Math.abs(top - bounds.top) > 0.5) root.style.top = `${top / height * 100}%`;
    }

    _bindDrag(root, panel, handle, resize) {
        const save = () => {
            const data = {...game.settings.get(C.ID, "freeScreenData")};
            data._anchor = "left";
            data._x = parseFloat(root.style.left);
            data._y = parseFloat(root.style.top);
            if (resize) {
                if (!game.settings.get(C.ID, "widthDependOnQueue")) {
                    data._w = parseFloat(panel.querySelector(".ar-freeScreen-queue").style.width);
                }
                data._h = parseFloat(root.style.height);
            }
            game.settings.set(C.ID, "freeScreenData", data).catch(error => {
                report(error);
                this.constructor.refresh();
            });
        };
        handle.addEventListener("keydown", event => {
            const direction = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
            if (!Array.isArray(direction) || this._interaction) return;
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 30 : 10;
            const [dx, dy] = direction.map(axis => axis * step);
            const view = root.ownerDocument.defaultView;
            const bounds = root.getBoundingClientRect();
            const queue = panel.querySelector(".ar-freeScreen-queue");
            root.style.right = "auto";
            root.style.left = `${(bounds.left + (resize ? 0 : dx)) / view.innerWidth * 100}%`;
            if (resize) {
                root.style.height = `${Math.max(55, bounds.height + dy)}px`;
                if (!game.settings.get(C.ID, "widthDependOnQueue")) {
                    queue.style.width = `${Math.max(55, queue.getBoundingClientRect().width + dx)}px`;
                }
            } else {
                root.style.top = `${(bounds.top + dy) / view.innerHeight * 100}%`;
            }
            this._fitViewport();
            save();
        });
        handle.addEventListener("pointerdown", event => {
            if (event.button !== 0 || this._interaction) return;
            event.preventDefault();
            const controller = this._interaction = new AbortController();
            const {signal} = controller;
            const view = panel.ownerDocument.defaultView;
            const queue = panel.querySelector(".ar-freeScreen-queue");
            const bounds = root.getBoundingClientRect();
            const start = {x: event.clientX, y: event.clientY,
                left: root.style.left === "auto"
                    ? view.innerWidth * (1 - parseFloat(root.style.right) / 100) - bounds.width
                    : view.innerWidth * parseFloat(root.style.left) / 100,
                top: parseFloat(root.style.top),
                width: queue.getBoundingClientRect().width, height: panel.getBoundingClientRect().height};
            // Dragging an old right-anchored layout upgrades just this client's position.
            root.style.right = "auto";
            root.style.left = `${start.left / view.innerWidth * 100}%`;
            const move = e => {
                if (e.pointerId !== event.pointerId) return;
                let dx = e.clientX - start.x, dy = e.clientY - start.y;
                if (e.shiftKey) {
                    if (Math.abs(dx) > Math.abs(dy)) dy = 0;
                    else dx = 0;
                }
                if (resize) {
                    root.style.height = `${Math.max(55, start.height + dy)}px`;
                    queue.style.width = game.settings.get(C.ID, "widthDependOnQueue") ? "fit-content"
                        : `${Math.max(55, start.width + dx)}px`;
                } else {
                    const maxLeft = Math.max(0, view.innerWidth - bounds.width);
                    const maxTop = Math.max(0, view.innerHeight - bounds.height);
                    root.style.left = `${Math.min(maxLeft, Math.max(0, start.left + dx)) / view.innerWidth * 100}%`;
                    root.style.top = `${Math.min(maxTop, Math.max(0, start.top / 100 * view.innerHeight + dy)) / view.innerHeight * 100}%`;
                }
                this._fitViewport();
            };
            const stop = e => {
                if (e.type.startsWith("pointer") && e.pointerId !== event.pointerId) return;
                controller.abort();
                this._interaction = null;
                save();
            };
            panel.ownerDocument.addEventListener("pointermove", move, {signal});
            panel.ownerDocument.addEventListener("pointerup", stop, {signal});
            panel.ownerDocument.addEventListener("pointercancel", stop, {signal});
            view.addEventListener("blur", stop, {signal});
        });
    }
    _onClose(options) {
        unregisterDiceWindow(this.element);
        this._viewportListeners?.abort();
        this._interaction?.abort();
        this._interaction = null;
        if (this.constructor.instance === this) this.constructor.instance = null;
        super._onClose(options);
    }
}

function queueChanged(setting, options) {
    if (setting.key !== `${C.ID}.queue`) return;
    refreshUI();
    return playQueueSound(getQueue(), options).catch(report);
}

onComponentSetup("requests", () => {
    Hooks.on("renderHotbar", () => {
        const app = AdvancedRequestsApp.instance;
        if (app?.element) app.element.ownerDocument.defaultView.requestAnimationFrame(() => app._fitViewport());
    });
    Hooks.on("advancedRequestsImageRequired", openImageHelper);
    Hooks.on("renderChatLog", mountChatPanel);
    Hooks.on("closeChatLog", app => {
        for (const panel of panels) {
            if (app.element?.contains(panel) || !panel.isConnected) panels.delete(panel);
        }
    });

    Hooks.on("createSetting", queueChanged);
    Hooks.on("updateSetting", (setting, changes, options) => queueChanged(setting, options));
    Hooks.once("ready", async () => {
        try {
            await migrateRequestSettings("client");
            if (isAuthority()) await migrateRequestSettings("world");
        } catch (error) {
            report(error);
        }
        const api = {addRequest, deleteRequest, getQueue, ImageHelper, AdvancedRequestsApp};
        const module = game.modules.get(C.ID);
        module.api = {...module.api, ...api, requests: api};
        await AdvancedRequestsApp.activate();
        if (ui.chat?.element) mountChatPanel(ui.chat, ui.chat.element);
    });
});
