import {Constants as C, ROOT, localize} from "../requests/constants.js";
import {onComponentSetup} from "../module-selector.js";
import {playerCharacters} from "../master-macros/player-characters.js";
import {proficiency, ratingName, ratings, worldEdition, maxCount, monsterXP} from "./rules.js";
import {eligible, groupHeroes, rosterEntries, Roster} from "./roster.js";
import {ratedName, scaledCopy, suggestion} from "./scaling.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const label = key => localize("encounters." + key);
const format = (key, values) => game.i18n.format(C.ID + ".encounters." + key, values);
const warn = key => ui.notifications.warn(label(key));
const allowed = () => game.user.isGM && game.system.id === "dnd5e";
const normal = value => value.normalize("NFKC").toLowerCase().replaceAll("ё", "е").trim();
const number = value => value.toLocaleString(game.i18n.lang);
const instances = new Map();

function report(error) {
    console.error(C.ID + " | Encounter tools", error);
    ui.notifications.error(label("failed"));
}

function calculatorContext(roster, rulesOpen) {
    const result = roster.result();
    const {heroes, total, adjusted, factor, counted, monsters, legacy, difficulty, perHero, margin} = result;
    return {
        ...result, maxCount, calculator: true, encounterName: roster.name, rulesOpen,
        rulesEdition: legacy ? "2014" : "2024",
        rulesHint: label(legacy ? "tip2014" : "tip2024"),
        rulesText: label(legacy ? "rules2014" : "rules2024"),
        rulesExample: label(legacy ? "example2014" : "example2024"),
        breakdown: result.breakdown.map(row => ({...row, contributions: row.contributions.map(number)})),
        editions: ["auto", "2014", "2024"].map(id => ({
            id, selected: roster.edition === id, name: id === "auto" ? label("auto") + " · " + worldEdition() : id
        })),
        party: roster.party.map(row => ({...row, name: row.actor?.name ?? label("manual"), img: row.actor?.img})),
        enemies: roster.enemies.map(row => ({
            ...row, atLimit: row.count >= maxCount, name: (row.actor.isToken && row.actor.token?.name) || row.actor.name, img: row.actor.img, cr: ratingName(row.cr), subtotal: number(row.count * row.xp)
        })),
        difficulty: label(difficulty), level: difficulty,
        tiers: result.tiers.map(tier => ({...tier, name: label(tier.id), value: number(tier.xp)})),
        total: number(total), adjusted: number(adjusted), perHero: number(perHero),
        explanation: format(legacy ? "legacyMath" : "modernMath", {
            heroes, monsters, counted, total: number(total), adjusted: number(adjusted), factor: number(factor)
        }),
        remaining: format(margin < 0 ? "excess" : "remaining", {xp: number(Math.abs(margin))}),
        outmatched: heroes && roster.enemies.some(row => row.cr > Math.max(...roster.party.map(hero => hero.level)))
    };
}

function scalingContext(actor, draft) {
    if (!actor) return {};
    const {data, changes, review} = scaledCopy(actor, {...draft, name: draft.name.trim() || actor.name});
    const {details, attributes} = actor.system;
    const pb = cr => proficiency(Math.max(cr, details.level ?? 0));
    return {
        sourceName: actor.name, img: actor.img, draft,
        sourceCR: ratingName(details.cr), sourceHP: attributes.hp.max, sourceAC: attributes.ac.value,
        ratings: ratings.map(cr => ({
            value: cr, name: ratingName(cr), selected: cr === draft.target, disabled: cr === details.cr
        })),
        stats: [
            {name: label("xp"), before: number(monsterXP(actor)), after: number(monsterXP(actor, draft.target))},
            {name: label("pb"), before: "+" + pb(details.cr), after: "+" + pb(draft.target)},
            {name: label("hitDice"), before: attributes.hp.formula || "—", after: data.system.attributes.hp.formula}
        ],
        changes: changes.map(change => ({...change, kind: label(change.kind)})),
        review: review.join(", "), fixedAC: draft.ac !== attributes.ac.value
    };
}

class ActorTool extends HandlebarsApplicationMixin(ApplicationV2) {
    static PARTS = {body: {template: ROOT + "/templates/encounter-tool.hbs", scrollable: [".et-rows"]}};
    static DEFAULT_OPTIONS = {
        classes: ["master-encounters"], position: {width: 780, height: "auto"},
        window: {resizable: true},
        actions: {
            operate(event, target) { return this.operate(target).catch(report); }
        }
    };

    busy = false;
    searchVersion = 0;
    source;
    draft;

    async render(...args) {
        if (!allowed()) return this;
        const open = instances.get(this.constructor);
        if (open && open !== this && open.rendered) {
            if (open.minimized) await open.maximize();
            open.bringToFront();
            return open;
        }
        instances.set(this.constructor, this);
        return super.render(...args);
    }

    _onClose(options) {
        this.searchVersion++;
        if (instances.get(this.constructor) === this) instances.delete(this.constructor);
        super._onClose(options);
    }

    async _prepareContext() {
        return this.roster ? calculatorContext(this.roster, this.rulesOpen) : {...scalingContext(this.source, this.draft), edited:this.edited};
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const body = this.element.querySelector(".et-body");
        const search = body.querySelector('[name="lookup"]');
        const results = body.querySelector(".et-results");
        this.searchVersion++;
        this.rating = this.origin = "";
        search.addEventListener("input", () => this.search(search.value, results).catch(report));
        search.addEventListener("focus", () => this.search(search.value, results).catch(report));
        body.addEventListener("focusout", event => {
            if (!this.redrawingResults && event.target.closest(".et-picker") && !event.relatedTarget?.closest(".et-picker")) {
                this.searchVersion++;
                results.hidden = true;
            }
        });
        body.addEventListener("dragover", event => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            body.classList.add("et-over");
        });
        body.addEventListener("dragleave", event => {
            if (!body.contains(event.relatedTarget)) body.classList.remove("et-over");
        });
        body.addEventListener("drop", event => {
            event.preventDefault();
            event.stopPropagation();
            body.classList.remove("et-over");
            const {TextEditor} = foundry.applications.ux;
            const data = (TextEditor.implementation ?? TextEditor).getDragEventData(event);
            if (!["Actor", "Token"].includes(data?.type) || !data.uuid) return warn("invalid");
            this.load(data.uuid).catch(report);
        });
        body.addEventListener("input", event => {
            if (event.target.name === "newName") {
                if (this.roster) this.roster.name = event.target.value;
                else {
                    this.draft.name = event.target.value;
                    this.edited.name = true;
                    body.querySelector('[data-field="name"]').hidden = false;
                }
            }
        });
        // A numeric field commits on blur, before the button receives its click.
        // Keep the button in the DOM until the action has consumed the new value.
        let clicking = false;
        body.addEventListener("pointerdown", event => {
            clicking = Boolean(event.target.closest("[data-action]"));
        }, true);
        body.addEventListener("pointerup", () => { clicking = false; }, true);
        body.addEventListener("pointercancel", () => { clicking = false; }, true);
        body.addEventListener("change", event => {
            const defer = clicking && event.target.type === "number" && event.target.checkValidity();
            this.change(event.target, !defer).catch(report);
        });
    }

    async search(value, results) {
        const query = normal(value);
        const version = ++this.searchVersion;
        if (!query) this.rating = this.origin = "";
        results.hidden = !query;
        if (!query) return;
        const types = this.roster ? ["character", "npc", "group", "encounter"] : ["npc"];
        const matches = [];
        const collect = (entries, pack) => {
            for (const entry of entries) {
                if (!types.includes(entry.type) || entry.visible === false || !normal(entry.name).includes(query)) continue;
                const cr = entry.type === "npc" ? entry.system?.details?.cr : undefined;
                matches.push({
                    name: entry.name, origin: pack?.title ?? label("world"),
                    rating: entry.type === "encounter" ? label("encounter") : ratings.includes(cr) ? label("cr") + " " + ratingName(cr) : null,
                    uuid: pack ? pack.getUuid?.(entry._id) ?? "Compendium." + pack.collection + ".Actor." + entry._id : entry.uuid
                });
            }
        };
        let limit = 50;
        const draw = (pending, failed = []) => {
            const doc = results.ownerDocument;
            // Replacing a focused filter or "Show more" button fires focusout synchronously.
            this.redrawingResults = true;
            try { results.replaceChildren(); }
            finally { this.redrawingResults = false; }
            matches.sort((a, b) => Number(normal(b.name) === query) - Number(normal(a.name) === query)
                || a.name.localeCompare(b.name, game.i18n.lang));
            const filtered = matches.filter(m => (!this.origin || this.origin===m.origin) && (!this.rating || this.rating===m.rating));
            if (!pending && (matches.length > 10 || this.origin || this.rating || failed.length)) {
                const controls = doc.createElement("div");
                controls.className = "et-filter";
                for (const key of ["origin","rating"]) {
                    const select = doc.createElement("select");
                    select.setAttribute("aria-label", label(key+"Filter"));
                    select.add(new Option(label(key+"Filter"),""));
                    for (const item of new Set([this[key], ...matches.map(m=>m[key])].filter(Boolean))) select.add(new Option(item,item));
                    select.value=this[key] || "";
                    select.onchange=()=>{
                        this[key]=select.value;
                        limit=50;
                        draw(false,failed);
                        results.querySelectorAll("select")[key==="origin"?0:1].focus();
                    };
                    controls.append(select);
                }
                controls.append(Math.min(limit,filtered.length)+" / "+filtered.length);
                results.append(controls);
                if (failed.length) {
                    const retry = doc.createElement("button");
                    retry.type="button";
                    retry.textContent=label("retry")+" · "+failed.join(", ");
                    retry.onclick=()=>this.element.querySelector('[name="lookup"]').focus();
                    results.append(retry);
                }
            }
            for (const {name, origin, uuid, rating} of filtered.slice(0, limit)) {
                const button = doc.createElement("button");
                button.type = "button";
                button.dataset.action = "operate";
                button.dataset.op = "lookup";
                button.dataset.uuid = uuid;
                const text = doc.createElement("span");
                text.textContent = name + " · " + origin;
                button.title = text.textContent;
                button.append(text);
                if (rating) {
                    const badge = doc.createElement("strong");
                    badge.textContent = rating;
                    button.append(badge);
                }
                results.append(button);
            }
            if (!pending && filtered.length>limit) {
                const more=doc.createElement("button");
                more.type="button";
                more.textContent=label("more");
                more.onclick=()=>{
                    const index=limit;
                    limit+=50;
                    draw(false,failed);
                    results.querySelectorAll("[data-uuid]")[index]?.focus();
                };
                results.append(more);
            }
            if (!filtered.length || pending) results.append(label(pending ? "searching" : "noResults"));
        };
        collect(game.actors.values());
        draw(true);
        await new Promise(resolve => setTimeout(resolve, 200));
        if (this.searchVersion !== version) return;
        const packs = [...game.packs.values()].filter(pack => pack.visible && pack.documentName === "Actor");
        const loaded = await Promise.allSettled(packs.map(async pack => {
            const index = await pack.getIndex({fields: ["system.details.cr"]});
            if (this.searchVersion === version) collect(index.values(), pack);
        }));
        if (this.searchVersion === version) draw(false, packs.filter((_,i)=>loaded[i].status==="rejected").map(p=>p.title));
    }

    async load(uuid) {
        if (this.busy || !allowed()) return;
        const doc = await foundry.utils.fromUuid(uuid);
        if (!this.rendered || this.busy || !allowed()) return;
        const actor = doc?.documentName === "Token" ? doc.actor : doc;
        if (actor?.documentName !== "Actor") return warn("invalid");
        return this.add([actor]);
    }

    async add(actors) {
        if (!allowed() || this.busy) return;
        if (this.roster) {
            this.busy = true;
            const body = this.element?.querySelector(".et-body");
            if (body) body.inert = true;
            try {
                const {entries, skipped} = await rosterEntries(actors);
                if (!allowed() || this.rendered === false) return;
                if (skipped) ui.notifications.warn(format("skippedMembers", {count: skipped}));
                if (!entries.length) {
                    if (!skipped) warn("invalid");
                    return;
                }
                const first = actors.length === 1 && actors[0]?.type === "encounter" && !this.roster.enemies.length;
                if (first && actors[0].name && this.roster.name === label("encounter")) this.roster.name = actors[0].name;
                let capped = false;
                for (const {actor, count} of entries) {
                    const row = this.roster.enemies.find(enemy => enemy.actor.uuid === actor.uuid);
                    if ((row?.count ?? 0) + count > maxCount) capped = true;
                    this.roster.add(actor, count);
                }
                if (capped) ui.notifications.warn(format("countLimit", {max: maxCount}));
            } finally {
                this.busy = false;
                if (body) body.inert = false;
            }
        } else {
            if (actors.length !== 1 || !eligible(actors[0], false)) return warn("needNPC");
            this.source = actors[0];
            this.edited = {};
            const index = ratings.indexOf(this.source.system.details.cr);
            this.suggest(ratings[index + 1] ?? ratings[index - 1]);
        }
        await this.render();
    }

    suggest(target) {
        const next = {...suggestion(this.source, target), name:ratedName(this.source.name, target, label("cr"))};
        for (const key of Object.keys(this.edited)) {
            const value = this.draft[key];
            next[key] = key==="name" && /\((?:ПО|CR)\s*[\d/.,]+\)\s*$/iu.test(value)
                ? ratedName(value,target,label("cr")) : value;
        }
        this.draft = next;
    }

    async change(input, render = true) {
        if (!allowed() || this.busy) return;
        const {name, value, valueAsNumber} = input;
        if (name === "edition") this.roster.edition = value;
        else if (name === "target") this.suggest(Number(value));
        else if (["hp", "ac", "damage"].includes(name)) {
            if (input.checkValidity()) { this.draft[name] = valueAsNumber; this.edited[name] = true; }
        } else if (["level", "count", "minor"].includes(name)) {
            const {side, index} = input.closest("[data-side]").dataset;
            const row = this.roster[side][index];
            if (name === "minor") row.minor = input.checked;
            else if (input.checkValidity()) row[name] = valueAsNumber;
        } else return;
        if (render) await this.render();
    }

    async operate(target) {
        if (this.busy || !allowed()) return;
        const {op, uuid} = target.dataset;
        if (op === "rules" && this.roster) {
            this.rulesOpen = !this.rulesOpen;
            await this.render();
            this.element.querySelector('[data-op="rules"]')?.focus({preventScroll: true});
            return;
        }
        if (op === "lookup") return this.load(uuid);
        if (op === "selected") return this.add((globalThis.canvas?.tokens?.controlled ?? []).map(t => t.document.actor));
        if (op === "party") {
            const members = groupHeroes(game.actors.party);
            return this.add(members?.length ? members : [...playerCharacters().values()].filter(a => a.type === "character"));
        }
        if (op === "create") return this.create();
        if (op === "manual") this.roster.party.push({level: 1, count: 1});
        else if (op === "reset") {
            if (target.dataset.field) delete this.edited[target.dataset.field];
            else this.edited = {};
            this.suggest(this.draft.target);
        }
        else if (op === "clear") this.roster.enemies = [];
        else {
            const {side, index} = target.closest("[data-side]").dataset;
            const rows = this.roster[side];
            if (op === "remove") rows.splice(index, 1);
            else if (op === "plus") rows[index].count = Math.min(maxCount, rows[index].count + 1);
            else if (op === "minus") rows[index].count = Math.max(1, rows[index].count - 1);
        }
        await this.render();
    }

    async create() {
        const Actor = CONFIG.Actor.documentClass;
        if (!allowed() || this.busy || !Actor.canUserCreate(game.user)) return;
        if (!(this.roster?.name ?? this.draft?.name)?.trim()) return warn("needName");
        this.busy = true;
        const body = this.element.querySelector(".et-body");
        body.inert = true;
        try {
            let created;
            if (this.roster) {
                if (!this.roster.enemies.length) return warn("invalid");
                const count = this.roster.enemies.filter(row=>row.actor.isToken).length;
                if (count && !await foundry.applications.api.DialogV2.confirm({
                    window:{title:label("createEncounter")},content:"<p>"+format("copyTokens",{count})+"</p>",
                    modal:true,rejectClose:false
                })) return;
                created = await this.roster.create({copyTokens: Boolean(count)});
                if (!created) return warn("stale");
            } else {
                const {data} = scaledCopy(this.source, this.draft);
                created = await Actor.create(data, {keepEmbeddedIds: true, renderSheet: false});
                if (!created) throw new Error("Actor creation cancelled");
            }
            ui.notifications.info(label("created"));
            await created.sheet?.render({force: true});
        } finally {
            body.inert = false;
            this.busy = false;
            if (this.rendered) await this.render();
        }
    }
}

class MasterCalculator extends ActorTool {
    static DEFAULT_OPTIONS = {
        id: "master-module-calculator",
        window: {title: C.ID + ".encounters.calculator", icon: "fa-solid fa-calculator"}
    };
    roster = new Roster();
    rulesOpen = false;
    constructor(...args) {
        super(...args);
        this.roster.name = label("encounter");
    }
}

class MonsterUp extends ActorTool {
    static DEFAULT_OPTIONS = {
        id: "master-module-monster-up",
        window: {title: C.ID + ".encounters.up", icon: "fa-solid fa-arrow-up-right-dots"}
    };
}

for (const [component, key, App, order] of [
    ["masterCalculator", "calculator", MasterCalculator, 106], ["monsterUp", "up", MonsterUp, 107]
]) {
    onComponentSetup(component, () => {
        if (game.system.id !== "dnd5e") return;
        const {title, icon} = App.DEFAULT_OPTIONS.window;
        game.settings.registerMenu(C.ID, component, {
            name: title, label: C.ID + ".menus.open", hint: C.ID + ".encounters." + key + "Hint",
            icon, type: App, restricted: true
        });
        Hooks.on("getSceneControlButtons", controls => {
            if (!allowed() || !controls.tokens?.tools) return;
            controls.tokens.tools[component] = {
                name: component, title, icon, order, button: true,
                onChange: () => new App().render({force: true}).catch(report)
            };
        });
        Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
            const actor = sheet.actor ?? sheet.document;
            const collection = App === MasterCalculator && ["group", "encounter"].includes(actor?.type)
                && !actor.invalid && actor.visible !== false;
            if (!allowed() || (!collection && !eligible(actor, App === MasterCalculator))) return;
            controls.push({action: component, label: title, icon, onClick: async () => {
                if (!allowed()) return;
                const app = await new App().render({force: true});
                await app.add([actor]);
            }});
        });
    });
}
