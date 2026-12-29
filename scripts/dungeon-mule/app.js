import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {
    available, canReceiveLoot, canSplit, canSelectItem, canSelectRecipient, coinFields, coinName, coinSource, visibleInventory, format, label, MuleError, ownsInventory, report,
    resolveActor, resolveWorldDocument, selectInventoryItems
} from "./inventory.js";
import {decideRequest, decisionLedger, outcome, pendingRequests, submitRequest, withdrawRequest} from "./requests.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const title = `${C.ID}.dungeonMule.title`;
const icon = "fa-solid fa-boxes-stacked";

function controlledTokens() {
    return globalThis.canvas?.tokens?.controlled ?? [];
}

function rows(source, items) {
    return items.filter(({id}) => visibleInventory(source, id)).map(({id, quantity, container, balance}) => ({
        balance: balance && visibleInventory(source, id, game.user, true)
            ? balance.map(({key, amount}) => `${amount} ${coinName(key)}`).join(", ") : "",
        id, quantity, name: source?.items.get(id)?.name ?? label("missingItem"),
        container: container && visibleInventory(source, container) && (source?.items.get(container)?.name ?? label("missingItem")),
        position: container === null ? `item:${id}` : null
    })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

function describeRequest(user, request) {
    const source = resolveActor(request.source);
    return {
        userId: user.id, userName: user.name, requestId: request.id, source: source?.name ?? label("missingSource"),
        items: rows(source, request.items),
        coins: request.coins.filter(({key}) => {
            const bag = coinSource(key)?.bag;
            return !bag || visibleInventory(source, bag, game.user, true);
        }).map(({key, amount}) => ({name: coinName(key, source), amount, position: `coin:${key}`}))
    };
}

function actorOptions(actors, selected) {
    return [...new Map(actors.map(actor => [actor.uuid, actor])).values()]
        .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
        .map(actor => ({uuid: actor.uuid, name: actor.name, selected: actor.uuid === selected}));
}

class DungeonMuleApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #openApp;

    static DEFAULT_OPTIONS = {
        id: "master-module-dungeon-mule",
        classes: ["dungeon-mule"],
        position: {width: 580, height: "auto"},
        window: {title, icon, resizable: true},
        actions: {
            addItem: DungeonMuleApp.addItem,
            removeItem: DungeonMuleApp.removeItem,
            allCoins: DungeonMuleApp.allCoins,
            submit: DungeonMuleApp.submit,
            withdraw: DungeonMuleApp.withdraw,
            selectToken: DungeonMuleApp.selectToken,
            approve: DungeonMuleApp.approve,
            reject: DungeonMuleApp.reject
        }
    };

    static PARTS = {
        body: {template: `${ROOT}/templates/dungeon-mule.hbs`, scrollable: [".dm-content"]}
    };

    sourceUuid = "";
    destinationUuid = null;
    itemIds = new Set();
    amounts = new Map();
    coinAmounts = new Map();
    busy = false;

    async render(...args) {
        const open = DungeonMuleApp.#openApp ??= this;
        if (open === this) return super.render(...args);
        await open.render(...args);
        open.bringToFront();
        return open;
    }

    static refresh() {
        const open = this.#openApp;
        if (open?.rendered && !open.busy) open.render().catch(report);
    }

    _onClose(options) {
        if (DungeonMuleApp.#openApp === this) DungeonMuleApp.#openApp = undefined;
        super._onClose(options);
    }

    get draftCoins() {
        return [...this.coinAmounts].filter(([, amount]) => amount !== 0).map(([key, amount]) => ({key, amount}));
    }

    get hasDraft() { return this.itemIds.size > 0 || this.draftCoins.length > 0; }

    async _prepareContext() {
        if (!available()) return {unavailable: true};
        const context = {gm: game.user.isGM, busy: this.busy};
        return Object.assign(context, context.gm ? this.reviewContext() : this.playerContext());
    }

    playerContext() {
        const pending = pendingRequests(game.user);
        const last = outcome(game.user);
        const result = last?.result === "approved"
            ? format(last.partial ? "approvedPositionTo" : "approvedTo", {target: last.destination})
            : last?.result === "rejected" ? label(last.partial ? "rejectedPosition" : "rejected") : "";
        let source = resolveActor(this.sourceUuid);
        if (!this.sourceUuid && ownsInventory(game.user.character, game.user)) {
            source = game.user.character;
            this.sourceUuid = source.uuid;
        }
        const actors = [...game.actors.values(), ...controlledTokens().map(token => token.actor), source]
            .filter(actor => ownsInventory(actor, game.user));
        if (!ownsInventory(source, game.user)) source = null;
        for (const id of this.itemIds) if (!visibleInventory(source, id)) {
            this.itemIds.delete(id);
            this.amounts.delete(id);
        }
        for (const key of this.coinAmounts.keys()) {
            const bag = coinSource(key)?.bag;
            if (bag && !visibleInventory(source, bag, game.user, true)) this.coinAmounts.delete(key);
        }
        const items = [...this.itemIds].map(id => ({id, quantity: source?.items.get(id)?.system.quantity ?? 0}));
        const selected = new Set(this.itemIds);
        if (source && selected.size) {
            try { for (const {id} of selectInventoryItems(source, selected, game.user)) selected.add(id); }
            catch { /* Submission revalidates the draft and reports any remaining conflicts. */ }
        }
        const inventory = [...(source?.items.values() ?? [])].filter(item => !selected.has(item.id) && canSelectItem(item, game.user));
        return {
            result, sources: actorOptions(actors, this.sourceUuid),
            pending: pending.map(request => ({...describeRequest(game.user, request), canWithdraw: !this.busy})),
            items: rows(source, items).map(row=>({...row, split:canSplit(source?.items.get(row.id)),
                amount:this.amounts.get(row.id) ?? row.quantity})), sourceLocked: this.busy || (Boolean(source) && this.hasDraft),
            inventory: rows(source, inventory.map(item => ({id: item.id, quantity: item.system.quantity, container: item.system.container}))),
            canSubmit: !this.busy && Boolean(source) && this.hasDraft,
            coins: coinFields(source, selected).map(coin => ({...coin, selected: this.coinAmounts.get(coin.key) || ""}))
        };
    }

    reviewContext() {
        const actors = [...game.actors.values()].filter(canSelectRecipient);
        const groups = actors.filter(actor => actor.type === "group");
        this.destinationUuid ??= groups.find(actor => actor.uuid === game.actors.party?.uuid)?.uuid
            ?? (groups.length === 1 ? groups[0].uuid : "");
        let recipient = resolveActor(this.destinationUuid);
        if (!canSelectRecipient(recipient)) {
            this.destinationUuid = "";
            recipient = null;
        }
        const other = actors.filter(actor => actor.type !== "group");
        if (recipient?.isToken) other.push(recipient);
        const canDecide = game.user.isActiveGM && !this.busy;
        return {
            activeGM: game.user.isActiveGM, recipientName:recipient?.name,
            canDecide,
            groups: actorOptions(groups, this.destinationUuid),
            actors: actorOptions(other, this.destinationUuid),
            requests: [...game.users.values()].flatMap(user =>
                pendingRequests(user).map(request => ({
                    ...describeRequest(user, request),
                    canDecide,
                    canApprove: canDecide && canReceiveLoot(resolveActor(request.source), recipient)
                }))
            )
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const root = this.element;
        root.querySelector('[name="inventoryItem"]')?.addEventListener("change", event => {
            root.querySelector('[data-action="addItem"]').disabled = this.busy || !event.target.value;
        });
        root.querySelector('[name="source"]')?.addEventListener("change", event => {
            this.sourceUuid = event.target.value;
            this.itemIds.clear();
            this.amounts.clear();
            this.coinAmounts.clear();
            this.render().catch(report);
        });
        root.querySelector('[name="destination"]')?.addEventListener("change", event => {
            this.destinationUuid = event.target.value;
            this.render().catch(report);
        });
        for (const input of root.querySelectorAll("[data-stack]")) {
            input.addEventListener("input",()=>this.amounts.set(input.dataset.stack,input.valueAsNumber));
        }
        for (const input of root.querySelectorAll("[data-coin]")) {
            input.addEventListener("input", () => {
                this.coinAmounts.set(input.dataset.coin, input.valueAsNumber || 0);
                root.querySelector('[data-action="submit"]').disabled = this.busy || !this.hasDraft;
                root.querySelector('[name="source"]').disabled = this.busy || this.hasDraft;
            });
        }
        const drop = root.querySelector(".dm-drop");
        drop?.addEventListener("dragover", event => {
            if (this.busy) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            drop.classList.add("dm-drop-active");
        });
        drop?.addEventListener("dragleave", event => {
            if (!drop.contains(event.relatedTarget)) drop.classList.remove("dm-drop-active");
        });
        drop?.addEventListener("drop", event => {
            event.preventDefault();
            event.stopPropagation();
            drop.classList.remove("dm-drop-active");
            if (!this.busy) this.addDroppedItem(event).catch(report);
        });
    }

    async addDroppedItem(event) {
        const data = foundry.applications.ux.TextEditor.getDragEventData(event);
        const item = data?.type === "Item" ? resolveWorldDocument(data.uuid) : null;
        const actor = item?.documentName === "Item" && item.parent?.documentName === "Actor" ? item.parent : null;
        await this.addDraftItem(actor, item?.id);
    }

    async addDraftItem(actor, id) {
        if (!actor || !ownsInventory(actor, game.user)) throw new MuleError("noSourcePermission");
        if (this.hasDraft && this.sourceUuid !== actor.uuid) throw new MuleError("oneSource");
        const selected = new Set([...this.itemIds, id]);
        const contents = selectInventoryItems(actor, selected, game.user);
        for (const {id,container} of contents) {
            if (container) { selected.delete(id); this.amounts.delete(id); }
            for (const key of this.coinAmounts.keys()) {
                if (key.startsWith(id + ":")) this.coinAmounts.delete(key);
            }
        }
        this.sourceUuid = actor.uuid;
        this.itemIds = selected;
        await this.render();
    }

    static async addItem() {
        const id = this.element.querySelector('[name="inventoryItem"]')?.value;
        if (this.busy || !id) return;
        try {
            await this.addDraftItem(resolveActor(this.sourceUuid), id);
            (this.element.querySelector('[name="inventoryItem"]') ?? this.element.querySelector('[data-action="submit"]'))?.focus();
        } catch (error) {
            report(error);
        }
    }
    async perform(task) {
        if (this.busy) return;
        this.busy = true;
        try {
            await this.render();
            await task();
        } catch (error) {
            report(error);
        } finally {
            this.busy = false;
            if (this.rendered) this.render().catch(report);
        }
    }

    static removeItem(_event, target) {
        if (this.busy) return;
        this.itemIds.delete(target.dataset.itemId);
        this.amounts.delete(target.dataset.itemId);
        return this.render();
    }

    static allCoins() {
        if (this.busy) return;
        this.coinAmounts = new Map(this.playerContext().coins.map(coin => [coin.key, coin.amount]));
        return this.render();
    }

    static submit() {
        const invalid = [...this.element.querySelectorAll("[data-coin], [data-stack]")].find(input => !input.validity.valid);
        if (invalid) {
            invalid.reportValidity();
            return;
        }
        return this.perform(async () => {
            await submitRequest(resolveActor(this.sourceUuid), this.itemIds, this.draftCoins, this.amounts);
            this.amounts.clear();
            this.itemIds.clear();
            this.coinAmounts.clear();
        });
    }

    static withdraw(_event, target) {
        return this.perform(() => withdrawRequest(target.dataset.requestId, target.dataset.position));
    }

    static selectToken() {
        if (this.busy) return;
        const tokens = controlledTokens();
        if (tokens.length !== 1 || !canSelectRecipient(tokens[0].actor)) {
            ui.notifications.warn(label("selectExactlyOne"));
            return;
        }
        this.destinationUuid = tokens[0].actor.uuid;
        return this.render();
    }

    static approve(_event, target) {
        return this.perform(async () => {
            const destinationUuid = this.destinationUuid;
            const recipient = resolveActor(destinationUuid);
            if (!recipient) throw new MuleError("invalidDestination");
            if (!target.dataset.position && !await foundry.applications.api.DialogV2.confirm({
                window:{title:label("approve")},rejectClose:false,modal:true,
                content:"<p>"+foundry.utils.escapeHTML(format("confirmAll",{name:recipient.name}))+"</p>"
            })) return;
            await decideRequest(target.dataset.userId, target.dataset.requestId, {
                destinationUuid, key: target.dataset.position
            });
            ui.notifications.info(label("transferred"));
        });
    }

    static reject(_event, target) {
        return this.perform(() => decideRequest(target.dataset.userId, target.dataset.requestId, {
            reject: true, key: target.dataset.position
        }));
    }
}

onComponentSetup("dungeonMule", () => {
    game.settings.register(C.ID, decisionLedger, {
        scope: "world", config: false, type: Object, default: {}, onChange: () => DungeonMuleApp.refresh()
    });
    game.settings.registerMenu(C.ID, "dungeonMule", {
        name: title, label: `${C.ID}.dungeonMule.open`, hint: `${C.ID}.dungeonMule.hint`,
        icon, type: DungeonMuleApp, restricted: false
    });

    Hooks.on("getSceneControlButtons", controls => {
        if (!available()) return;
        for (const control of Object.values(controls)) {
            if (!control.tools) continue;
            control.tools["dungeon-mule"] = {
                name: "dungeon-mule", title, icon, order: 101, button: true,
                onChange: () => new DungeonMuleApp().render({force: true}).catch(report)
            };
        }
    });

    Hooks.on("updateUser", () => DungeonMuleApp.refresh());
    Hooks.on("updateActor", (_actor, changes) => {
        if (Object.hasOwn(changes, "ownership")) DungeonMuleApp.refresh();
    });
});
