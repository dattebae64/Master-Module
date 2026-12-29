import {dashboard} from "./dashboard.js";
import {Preferences,registerPreferences} from "./preferences.js";
import {registerHistory,undoWeather} from "./history.js";
import {policy,planeControl,ruleRevision} from "./policy.js";
import {registerWeather,saveExposure} from "./weather.js";
import {changeTargets, initialTargets} from "./targets.js";
import {registerPhysics} from "./physics.js";
import {layerContext, layerOptions, selectGravity, toggleLayer, rollLayer} from "./layers.js";
import {onComponentSetup} from "../module-selector.js";
import {Constants as C, ROOT} from "../requests/constants.js";
import {placeSettingsWindow} from "../window-position.js";
import {bloodlustEnabled, createAcheronMacro, grantAcheron, inspirationKey, registerBloodlust} from "./acheron.js";
import {arcadiaLightingMode, arcadiaMinute, arcadiaRealClock, modernArcadiaPhase} from "./arcadia-clock.js";
import {modernArcadia, registerArcadiaLighting} from "./arcadia-lighting.js";
import {hunterEnabled} from "./beastlands.js";
import {arcadiaClock, arcadiaTime, registerCanvasEffects} from "./canvas-effects.js";
import {registerFeywildSettings, registerFeywildTime, rollFeywildTime, undoFeywildTime} from "./feywild.js";
import {limboToolbarOpen, registerLimbo, toggleLimboToolbar} from "./limbo.js";
import {averageDamageEnabled, registerMechanus} from "./mechanus.js";
import {isOutlandsRing, outlandsContext} from "./outlands.js";
import {effectState} from "./outer-effects.js";
import {
    applyCelestia, checkDissonance, removeCelestia, dispelSelected, isOuterPlane, outerPlaneOptions,
    leaveArborea, leavePlanarVisit, markArborea, markPrisonPlane, outerPlanesAvailable, planarVisitTimers, registerOuterPlanes, removeSelectedAbyssCorruption,
    removeSelectedBeastCurses, requestFeyMemory, requestGehennaSave, requestMadWind, requestPlayerSaves, resetPlanarInfluences, resetWorldKey,
    selectedDespair, wishForSelected
} from "./outer-planes.js";
import {
    activatePlane, canEditScene, flag, hadesModes, hasRestVariants, isDnd5e, label, report,
    registerPlanarSettings, restBeforeKey, restoreLegacyHeroicRest, rulesChanged,
    planarSettings, sceneEffects, scopeKey, setSceneEffect, setSceneEffects, viewedScene, worldScope
} from "./state.js";
import {registerPlayerLaws} from "./player-laws.js";
import {planeGroups} from "./alignments.js";
import {atlasContext, applyTraits, gravities, rollTrait} from "./atlas.js";
import {reviveYsgard} from "./ysgard.js";

const {ApplicationV2, HandlebarsApplicationMixin} = foundry.applications.api;
const title = `${C.ID}.planarEffects.masterTitle`;
const icon = "fa-solid fa-wand-sparkles";
const flagPath = `flags.${C.ID}.${flag}`;
const planeImage = plane => `${ROOT}/assets/planar-portals/icons/${plane}.png`;
const visualPlanes = new Set(["hades", "arcadia"]);
const dndPlanes = new Set([...visualPlanes, "ysgard", "mechanus", "acheron", "outlands"]);
const focusKey = element => element?.dataset.uuid ?? element?.dataset.choice ?? (element?.dataset.plane ? `plane:${element.dataset.plane}` : element?.dataset.action ?? element?.name);
const outerCards = [
    {key: "celestia", plane: "mount-celestia", actions: [["celestia", "applyBless"], ["removeCelestia", "removeBless"]]},
    {key: "bytopia", plane: "bytopia", actions: [["bytopia", "pervasiveGood"], ["leaveBytopia", "leaveBytopia"]]},
    {key: "elysium", plane: "elysium", actions: [["elysium", "overwhelmingJoy"]]},
    {key: "arborea", plane: "arborea", actions: [["markArborea", "arboreaLonging"], ["leaveArborea", "arboreaLeave"]]},
    {key: "beastlands", plane: "beastlands", actions: [
        ["hunter", "hunter", "hunter"], ["beastTransform", "beastTransform", "beastTransform"], ["beastCure", "beastCure"]
    ]},
    {key: "limbo", plane: "limbo", actions: [["limboToolbar", "limboThought", "limboToolbar"]]},
    {key: "pandemonium", plane: "pandemonium", actions: [
        ["madWind", "madWind"], ["windShelter", "windShelter", "pandemoniumSheltered"]
    ]},
    {key: "abyss", plane: "abyss", actions: [
        ["abyssCorruption", "abyssCorruption", "abyssCorruption"], ["leaveAbyss", "leaveAbyss"], ["abyssCure", "abyssCure"]
    ]},
    {key: "carceri", plane: "carceri", actions: [["prisonPlane", "prisonPlane"]]},
    {key: "hadesRules", plane: "hades", actions: [
        ["hadesTransformation", "hadesTransformation", "hadesTransformation"], ["hadesDespair", "hadesDespair"]
    ]},
    {key: "gehenna", plane: "gehenna", actions: [
        ["gehennaInterference", "gehennaInterference", "gehennaInterference"], ["gehennaSave", "gehennaSave"]
    ]},
    {key: "nineHellsPlan", plane: "nine-hells", actions: [["nineHells", "nineHells"], ["leaveNineHells", "leaveNineHells"]]},
    {key: "mechanusRules", plane: "mechanus", actions: [["mechanusOrder", "mechanusOrder"], ["leaveMechanus", "leaveMechanus"]]},
    {key: "arcadiaRules", plane: "arcadia", actions: [["arcadiaVitality", "arcadiaVitality", "arcadiaVitality"]]},
    {key: "feywild", plane: "feywild", actions: [
        ["feywildTime", "feywildTime"], ["feywildUndo", "feywildUndo"], ["feywildWish", "feywildWish"], ["feyMemory", "feyMemory"]
    ]},
    {key: "shadowfell", plane: "shadowfell", actions: [
        ["shadowDespair", "shadowDespair"], ["despairApathy", "despairVariants.apathy.name"],
        ["despairDread", "despairVariants.dread.name"], ["despairMadness", "despairVariants.madness.name"], ["despairCure", "despairCure"]
    ]}
];

export class PlanarEffectsApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static #openApp;

    static DEFAULT_OPTIONS = {
        id: "master-module-planar-effects",
        classes: ["master-planar-effects"],
        position: {width: 930, height: "auto"},
        window: {title, icon, resizable: true},
        actions: {
            page(_event,button) {
                this.section = button.dataset.page;
                this.rulePlane = this.section==="catalog" ? planarSettings().outerPlane || "material" : undefined;
                return this.render();
            },
            preferences() { return new Preferences().render({force:true}); },
            approvePlane() {
                const state = planarSettings();
                if (state.outerPlane && planeControl(state)==="confirm") {
                    const revision = ruleRevision("planes", state.outerPlane);
                    return this.performSceneEffect("approval",state.approval===revision ? "" : revision);
                }
            },
            undoWeather(_event,button) { return this.perform(()=>undoWeather(viewedScene(),button.dataset.id)); },
            exposure(_event,button) { return this.perform(()=>saveExposure(this.element,button.dataset.op)); },
            recipients(_event, button) { return this.perform(() => changeTargets(button.dataset.choice, button.dataset.uuid)); },
            browsePlane(_event, button) { return this.browse(button.dataset.plane); },
            layerRoll(_event, button) { return this.perform(() => rollLayer(button.dataset.key)); },
            rollTrait(_event, button) {
                for (const input of this.element.querySelectorAll(".pe-atlas input[type=number]")) {
                    if (!input.reportValidity()) return;
                }
                return this.perform(() => rollTrait(this.element, button));
            },
            chooseCurrent(_event, button) { return this.choosePlane(button.dataset.plane); },
            heroicRest() { return this.performSceneEffect("heroicRest", !sceneEffects().heroicRest); },
            ysgard() { return this.perform(() => reviveYsgard(viewedScene())); },
            mechanus() { return this.performSceneEffect("mechanus", !averageDamageEnabled(viewedScene())); },
            acheron() { return this.perform(grantAcheron); },
            bloodlust() { return this.performSceneEffect("bloodlust", !bloodlustEnabled(viewedScene())); },
            saveAcheron() { return this.perform(createAcheronMacro); },
            arcadia() { return this.toggleArcadia(); },
            dissonance() { return this.perform(checkDissonance); },
            celestia() { return this.perform(applyCelestia); },
            bytopia() { return this.perform(() => requestPlayerSaves("bytopia")); },
            leaveBytopia() { return this.perform(() => leavePlanarVisit("bytopia")); },
            elysium() { return this.perform(() => requestPlayerSaves("elysium")); },
            removeCelestia() { return this.perform(removeCelestia); },
            dispelOuter() { return this.perform(dispelSelected); },
            resetPlanar() { return this.perform(async () => { await this.pausedSeek; await resetPlanarInfluences(); }); },
            hunter() { return this.performSceneEffect("hunter", !hunterEnabled(viewedScene())); },
            beastTransform() { return this.performSceneEffect("beastTransform", !sceneEffects().beastTransform); },
            markArborea() { return this.perform(markArborea); },
            leaveArborea() { return this.perform(leaveArborea); },
            arcadiaLegacy() { return this.setArcadiaLighting("legacy"); },
            arcadiaModern() { return this.setArcadiaLighting("modern"); },
            beastCure() { return this.perform(removeSelectedBeastCurses); },
            limboToolbar() { return this.perform(toggleLimboToolbar); },
            madWind() { return this.perform(requestMadWind); },
            windShelter() { return this.performSceneEffect("pandemoniumSheltered", !sceneEffects().pandemoniumSheltered); },
            abyssCorruption() { return this.performSceneEffect("abyssCorruption", !sceneEffects().abyssCorruption); },
            leaveAbyss() { return this.perform(() => leavePlanarVisit("abyss")); },
            abyssCure() { return this.perform(removeSelectedAbyssCorruption); },
            prisonPlane() { return this.perform(markPrisonPlane); },
            hadesTransformation() { return this.performSceneEffect("hadesTransformation", !sceneEffects().hadesTransformation); },
            hadesDespair() { return this.perform(() => requestPlayerSaves("hadesDespair")); },
            gehennaInterference() { return this.performSceneEffect("gehennaInterference", !sceneEffects().gehennaInterference); },
            gehennaSave() { return this.perform(requestGehennaSave); },
            nineHells() { return this.perform(() => requestPlayerSaves("nineHells")); },
            leaveNineHells() { return this.perform(() => leavePlanarVisit("nineHells")); },
            mechanusOrder() { return this.perform(() => requestPlayerSaves("mechanusOrder")); },
            leaveMechanus() { return this.perform(() => leavePlanarVisit("mechanusOrder")); },
            arcadiaVitality() { return this.performSceneEffect("arcadiaVitality", !sceneEffects().arcadiaVitality); },
            feywildTime() { return this.perform(rollFeywildTime); },
            feywildUndo() { return this.perform(undoFeywildTime); },
            feywildWish() { return this.perform(wishForSelected); },
            feyMemory() { return this.perform(requestFeyMemory); },
            shadowDespair() { return this.perform(() => requestPlayerSaves("shadowDespair")); },
            despairApathy() { return this.perform(() => selectedDespair("apathy")); },
            despairDread() { return this.perform(() => selectedDespair("dread")); },
            despairMadness() { return this.perform(() => selectedDespair("madness")); },
            despairCure() { return this.perform(selectedDespair); }
        }
    };

    static PARTS = {body: {
        template: `${ROOT}/templates/planar-effects.hbs`,
        scrollable: [".pe-workspace", ".pe-navigation", ".me-page", ".pe-pane", ".pe-sidebar"]
    }};

    busy = false;
    timer;
    pausedSeek = Promise.resolve();
    arcadiaDraft;
    rulePlane;
    expandedDetails = new Set();
    section = "overview";
    renderQueue = Promise.resolve();

    async render(...args) {
        if (!game.user.isGM) return this;
        const app = PlanarEffectsApp.#openApp ??= this;
        if (app === this) {
            // updateScene and canvasReady can overlap. An old template must never win the race.
            const next = this.renderQueue.then(() => {
                if (PlanarEffectsApp.#openApp === this) return super.render(...args);
            });
            this.renderQueue = next.catch(() => {});
            return next;
        }
        await app.render(...args);
        app.bringToFront();
        return app;
    }

    static refresh({timersOnly = false} = {}) {
        const app = this.#openApp;
        if (!app?.rendered || app.busy || (timersOnly && !app.element.querySelector(".pe-timers"))) return;
        if (app.refreshScheduled) return;
        app.refreshScheduled = true;
        requestAnimationFrame(()=>{
            app.refreshScheduled = false;
            if (app.rendered && !app.busy && this.#openApp===app) app.render().catch(report);
        });
    }

    async _prepareContext() {
        const scene = viewedScene();
        const state = sceneEffects(scene);
        const dnd5e = isDnd5e();
        const isGM = game.user.isGM;
        const outerPlanes = dnd5e && isGM && outerPlanesAvailable();
        const settings = planarSettings(scene);
        const main = dnd5e ? dashboard(scene,settings,this.section) : {planePage:true};
        if (!main.planePage) return {...main,outerPlanes};
        const modern = settings.modernRules !== false;
        const sceneOptions = isGM && outerPlaneOptions(scene);
        const outlands = dnd5e && outlandsContext(scene);
        const directory = isGM && [
            ...sceneOptions.map(group => ({...group, planes: group.planes.filter(({id}) =>
                outerPlanes || (dnd5e ? dndPlanes : visualPlanes).has(id))})).filter(group => group.planes.length)
        ];
        const entries = directory ? directory.flatMap(group => group.planes) : [];
        const current = entries.find(entry => entry.selected);
        const plane = entries.find(entry => entry.id === this.rulePlane) ?? current ?? (this.rulePlane || !dnd5e ? entries[0] : undefined);
        if (plane) plane.open = true;
        const card = outerPlanes && plane && outerCards.find(entry => entry.plane === plane.id);
        const actions = (card?.actions ?? []).map(([id, name, toggle]) => ({
            id, label: label(`outer.${name}`), toggle,
            disabled: id === "hunter" && state.outerPlane !== "beastlands",
            pressed: toggle === "limboToolbar" ? limboToolbarOpen() : toggle === "hunter" ? hunterEnabled(scene) : Boolean(state[toggle])
        }));
        const minute = (this.arcadiaDraft?.sceneId === scene?.id ? this.arcadiaDraft?.minute : undefined) ?? (state.arcadiaStarted
            ? arcadiaTime(state.arcadiaStarted, Date.now(), state.arcadiaOffset).minuteOfDay
            : state.arcadiaPausedMinute ?? 360);
        const phase = modernArcadiaPhase(state);
        return {
            ...main, operating: !dnd5e || (!this.rulePlane && main.running),
            physical: settings.physicalRules !== false, showLaws: Boolean(settings.showLaws),
            classic: settings.classicRules === true, modern,
            model: settings.gravityOverride,
            disControl: policy().dissonance !== "reference", dissonanceEnabled: settings.dissonanceRules !== false,
            dissonancePlane: plane && [...planeGroups.upper, ...planeGroups.lower].includes(plane.id),
            layer: plane && layerContext(plane.id, settings),
            home: dnd5e && !this.rulePlane, atlas: dnd5e && atlasContext(plane?.id, settings),
            isGM, dnd5e, sceneName: scene?.name, canEditScene: canEditScene(scene),
            worldScope: worldScope(), heroicRest: Boolean(state.heroicRest),
            hasRestVariants: hasRestVariants() && canEditScene(scene), mechanus: Boolean(averageDamageEnabled(scene)),
            hades: hadesModes.map(value => ({value, label: label(`hadesModes.${value}`), selected: (state.hades ?? "off") === value})),
            arcadia: Boolean(state.arcadiaStarted), minute, clock: arcadiaClock(minute),
            inspiration: game.settings.get(C.ID, inspirationKey),
            bloodlust: Boolean(bloodlustEnabled(scene)),
            outerPlanes, sceneOptions, directory, outlands,
            pane: plane && {
                hasDetails: Boolean(card || dndPlanes.has(plane.id)),
                canActivate: dnd5e && plane !== current && canEditScene(scene),
                id: plane.id, name: plane.name, onScene: plane === current,
                image: !planeGroups.special.includes(plane.id) && planeImage(plane.id),
                hint: card && label(`outer.${card.key}Hint`), actions,
                timers: main.running && !this.rulePlane && outerPlanes && planarVisitTimers(plane.id),
                details: card || dndPlanes.has(plane.id) ? label(`ruleDetails.${card?.key ?? plane.id}`).split("\n\n") : [],
                detailsOpen: this.expandedDetails.has(plane.id),
                arcadiaModern: arcadiaLightingMode(state) === "modern",
                arcadiaWhole: (state.arcadiaLightView ?? state.arboreaLightView) === "whole",
                arcadiaRealClock: state.arcadiaLightClock !== "world",
                arcadiaAngle: phase * 360,
                arcadiaMinute: arcadiaMinute(phase),
                arcadiaClock: arcadiaClock(arcadiaMinute(phase)),
                rules: actions.length || ["ysgard", "mechanus", "acheron"].includes(plane.id),
                ysgard: plane.id === "ysgard", mechanus: plane.id === "mechanus", acheron: plane.id === "acheron",
                hades: plane.id === "hades", arcadia: plane.id === "arcadia", outlands: plane.id === "outlands"
            },
            acheronImage: planeImage("acheron")
        };
    }

    _onRender(context, options) {
        super._onRender(context, options);
        placeSettingsWindow(this);
        const view = [viewedScene()?.id, context.section, context.pane?.id].join("/");
        if (view !== this.lastView) {
            this.element.querySelector(".pe-pane")?.scrollTo(0, 0);
            this.element.querySelector(".pe-workspace")?.scrollTo(0, 0);
            this.element.querySelector(".me-page")?.scrollTo(0,0);
            this.lastView = view;
        }
        this.element.querySelector(".pe-rule-details")?.addEventListener("toggle", event => {
            if (event.currentTarget.open) this.expandedDetails.add(context.pane.id);
            else this.expandedDetails.delete(context.pane.id);
        });
        for (const input of this.element.querySelectorAll("[data-condition]")) {
            input.addEventListener("change",()=>this.perform(()=>saveExposure(this.element,"edit")).catch(report));
        }
        const nav = this.element.querySelector(".pe-navigation");
        const current = nav?.querySelector('[aria-current="true"]');
        if (nav?.clientHeight && current) {
            const viewport = nav.getBoundingClientRect();
            const row = current.getBoundingClientRect();
            if (row.top < viewport.top || row.bottom > viewport.bottom) {
                nav.scrollTop += row.top - viewport.top - (nav.clientHeight - row.height) / 2;
            }
        }
        this.element.querySelector("select[name='hades']")?.addEventListener("change", event => {
            const mode = event.target.value;
            if (hadesModes.includes(mode)) this.performSceneEffect("hades", mode).catch(report);
        });
        this.element.querySelector("select[name='outerPlane']")?.addEventListener("change", event => {
            this.choosePlane(event.target.value).catch(report);
        });
        this.element.querySelector('[name="gravityOverride"]')?.addEventListener("change", event => {
            const value = event.target.value;
            const scene = viewedScene();
            const state = planarSettings(scene);
            if (!gravities.includes(value) || !canEditScene(scene) || context.pane.id !== state.outerPlane) return;
            this.perform(() => setSceneEffects(scene, selectGravity(state, value))).catch(report);
        });
        this.element.querySelector('[name="orbDistance"]')?.addEventListener("change", event => {
            const distance = event.target.valueAsNumber;
            if (Number.isFinite(distance) && distance >= 0) this.performSceneEffect("orbDistance", distance).catch(report);
        });
        this.element.querySelector('[name="etherealRegion"]')?.addEventListener("change", event => {
            this.performSceneEffect("etherealRegion", event.target.value).catch(report);
        });
        this.element.querySelector('[name="layerId"]')?.addEventListener("change", event => {
            const scene = viewedScene();
            const layerId = event.target.value;
            const id = planarSettings(scene).outerPlane;
            if (!canEditScene(scene) || context.pane.id !== id || (layerId && !layerOptions(id).some(row => row.id === layerId))) return;
            this.perform(() => setSceneEffects(scene, {layerId, orbDistance: 0, layerEffects: [],
                gravityOverride: ["3e", "3.5", "5e14", "off"].includes(context.model) ? context.model : "default"})).catch(report);
        });
        for (const input of this.element.querySelectorAll("[data-layer-effect]")) {
            input.addEventListener("change", () => {
                const scene = viewedScene();
                const state = planarSettings(scene);
                if (!canEditScene(scene) || context.pane.id !== state.outerPlane) return;
                const changes = toggleLayer(state, input.dataset.layerEffect, input.checked);
                if (changes) this.perform(() => setSceneEffects(scene, changes)).catch(report);
            });
        }
        this.element.querySelectorAll("[data-edition]").forEach(input => {
            input.addEventListener("change", () => {
                const key = input.dataset.edition;
                if (["physicalRules", "showLaws", "modernRules", "classicRules", "dissonanceRules"].includes(key)) this.performSceneEffect(key, input.checked).catch(report);
            });
        });
        this.element.querySelector('[name="planarScope"]')?.addEventListener("change", event => {
            const scope = event.target.value;
            this.perform(async () => {
                if (!game.user.isGM || !["scene", "world"].includes(scope)) return;
                await this.pausedSeek;
                await game.settings.set(C.ID, scopeKey, scope);
                this.arcadiaDraft = undefined;
                this.rulePlane = undefined;
            }).catch(report);
        });
        this.element.querySelector("select[name='rulePlane']")?.addEventListener("change", event => {
            this.browse(event.target.value).catch(report);
        });
        this.element.querySelector("select[name='outlandsRing']")?.addEventListener("change", event => {
            const ring = event.target.value;
            if (isOutlandsRing(ring) && sceneEffects().outerPlane === "outlands") {
                this.performSceneEffect("outlandsRing", ring).catch(report);
            }
        });
        this.element.querySelector("select[name='arcadiaLightView']")?.addEventListener("change", event => {
            const view = event.target.value;
            if (["border", "whole"].includes(view)) this.performSceneEffect("arcadiaLightView", view).catch(report);
        });
        this.element.querySelector("select[name='arcadiaLightClock']")?.addEventListener("change", event => {
            this.setArcadiaClock(event.target.value).catch(report);
        });
        this.element.querySelector('[name="acheronInspiration"]')?.addEventListener("change", event => {
            if (!game.user.isGM) return;
            const checked = event.target.checked;
            this.perform(() => game.settings.set(C.ID, inspirationKey, checked)).catch(report);
        });
        const slider = this.element.querySelector('[name="arcadiaTime"]');
        const output = this.element.querySelector(".pe-clock");
        slider?.addEventListener("input", () => {
            this.arcadiaDraft = {sceneId: viewedScene()?.id, minute: slider.valueAsNumber};
            output.value = arcadiaClock(slider.valueAsNumber);
        });
        slider?.addEventListener("change", () => this.seekArcadia(slider.valueAsNumber).catch(report));
        clearInterval(this.timer);
        const dial = this.element.querySelector(".pe-arcadia-dial");
        if (dial) {
            const seek = this.element.querySelector('[name="arcadiaLightMinute"]');
            const clock = this.element.querySelector(".pe-arcadia-modern-clock");
            const display = (minute, angle) => {
                clock.value = arcadiaClock(minute);
                dial.style.setProperty("--pe-arcadia-angle", `${angle}deg`);
            };
            seek?.addEventListener("input", () => display(seek.valueAsNumber, seek.valueAsNumber / 4));
            seek?.addEventListener("change", () => this.setArcadiaClock("real", seek.valueAsNumber).catch(report));
            this.timer = setInterval(() => {
                if (this.busy || seek?.matches(":active")) return;
                const phase = modernArcadiaPhase(sceneEffects());
                const minute = arcadiaMinute(phase);
                if (seek && !seek.matches(":focus")) seek.value = minute;
                display(minute, phase * 360);
            }, 1000);
        } else if (context.arcadia && slider) {
            this.timer = setInterval(() => {
                if (this.busy || slider.matches(":active, :focus")) return;
                const state = sceneEffects();
                const minute = arcadiaTime(state.arcadiaStarted, Date.now(), state.arcadiaOffset).minuteOfDay;
                slider.value = minute;
                output.value = arcadiaClock(minute);
            }, 1000);
        }
    }

    _onClose(options) {
        clearInterval(this.timer);
        if (PlanarEffectsApp.#openApp === this) PlanarEffectsApp.#openApp = undefined;
        super._onClose(options);
    }

    async choosePlane(plane) {
        const scene = viewedScene();
        if (!isOuterPlane(plane) || !canEditScene(scene)) return;
        return this.perform(async () => {
            await this.pausedSeek;
            if (viewedScene()!==scene) return;
            await activatePlane(scene, plane, initialTargets(scene, planarSettings(scene)));
            this.section = "planes";
            this.arcadiaDraft = undefined;
            this.rulePlane = undefined;
        });
    }

    async browse(plane) {
        if (!game.user.isGM || (plane !== undefined && !isOuterPlane(plane))) return;
        return this.perform(() => { this.rulePlane = plane; });
    }

    async performSceneEffect(key, value) {
        const scene = viewedScene();
        if (key === "arcadiaLightView" && sceneEffects(scene).outerPlane !== "arcadia") return;
        if (!canEditScene(scene) || (["mechanus", "beastTransform", "outlandsRing"].includes(key) && !isDnd5e())) return;
        return this.perform(() => setSceneEffect(scene, key, value));
    }

    async setArcadiaLighting(mode) {
        const scene = viewedScene();
        const state = sceneEffects(scene);
        if (!canEditScene(scene) || state.outerPlane !== "arcadia" || arcadiaLightingMode(state) === mode) return;
        const changes = {arcadiaLighting: mode};
        if (mode === "modern" && state.arcadiaLightClock !== "world") Object.assign(changes, arcadiaRealClock());
        return this.perform(() => setSceneEffects(scene, changes));
    }

    async setArcadiaClock(mode, minute) {
        const scene = viewedScene();
        if (!canEditScene(scene) || !modernArcadia(scene) || !["real", "world"].includes(mode)) return;
        if (mode === "world") return this.perform(() => setSceneEffect(scene, "arcadiaLightClock", mode));
        const offset = minute ?? arcadiaMinute(modernArcadiaPhase(sceneEffects(scene)));
        if (!Number.isInteger(offset) || offset < 0 || offset >= 1440) return;
        return this.perform(() => setSceneEffects(scene, arcadiaRealClock(offset)));
    }

    async seekArcadia(minute) {
        const scene = viewedScene();
        if (!canEditScene(scene) || !Number.isInteger(minute) || minute < 0 || minute >= 1440) return;
        if (sceneEffects(scene).arcadiaStarted) {
            this.arcadiaDraft = undefined;
            return this.perform(() => setSceneEffects(scene, {
                arcadiaOffset: minute, arcadiaStarted: Date.now()
            }));
        }
        const draft = this.arcadiaDraft;
        this.pausedSeek = this.pausedSeek.then(() => setSceneEffects(scene, {arcadiaPausedMinute: minute}, {
            "environment.darknessLevel": arcadiaTime(null, Date.now(), minute).darkness
        })).catch(report).finally(() => {
            if (this.arcadiaDraft === draft) this.arcadiaDraft = undefined;
        });
        return this.pausedSeek;
    }

    async toggleArcadia() {
        const scene = viewedScene();
        if (!canEditScene(scene)) return;
        const state = sceneEffects(scene);
        if (state.arcadiaStarted) return this.perform(() => setSceneEffect(scene, "arcadiaStarted", null));
        const draft = this.arcadiaDraft;
        const minute = draft?.sceneId === scene.id ? draft.minute
            : this.element.querySelector('[name="arcadiaTime"]')?.valueAsNumber;
        this.arcadiaDraft = undefined;
        return this.perform(async () => {
            await this.pausedSeek;
            await setSceneEffects(scene, {
                arcadiaStarted: Date.now(),
                arcadiaOffset: Number.isInteger(minute) ? minute : state.arcadiaPausedMinute ?? 360
            });
        });
    }

    async perform(action) {
        if (!game.user.isGM || this.busy) return;
        this.busy = true;
        const root = this.element;
        const focus = root.ownerDocument.activeElement;
        const control = focusKey(focus);
        const elements = [...root.querySelectorAll(".pe-content :is(button, select, input):not(:disabled)")];
        for (const element of elements) element.disabled = true;
        try {
            await action();
        } catch (error) {
            report(error);
        } finally {
            this.busy = false;
            for (const element of elements) element.disabled = false;
            if (this.rendered) {
                await this.render();
                if (control && !focus.isConnected && root.ownerDocument.activeElement === root.ownerDocument.body) {
                    const target = [...this.element.querySelectorAll(".pe-content :is(button[data-action], select[name], input[name])")]
                        .find(element => focusKey(element) === control);
                    (target ?? this.element.querySelector("#pe-plane-heading"))?.focus();
                }
            }
        }
    }
}

Hooks.once("init", () => {
    game.settings.register(C.ID, restBeforeKey, {scope: "world", config: false, type: String, default: ""});
    game.settings.register(C.ID, resetWorldKey, {scope: "world", config: false, type: String, default: ""});
    game.settings.register(C.ID, inspirationKey, {scope: "world", config: false, type: Boolean, default: false});
    registerPlanarSettings();
    registerFeywildSettings();
});

onComponentSetup("planarEffects", () => {
    if (isDnd5e()) {
        registerPreferences();
        registerHistory(()=>PlanarEffectsApp.refresh());
        registerWeather(()=>PlanarEffectsApp.refresh());
    }
    game.settings.registerMenu(C.ID, "planarEffects", {
        name: title, label: `${C.ID}.menus.open`, icon, type: PlanarEffectsApp, restricted: true
    });

    registerCanvasEffects(flagPath);
    for (const event of ["createToken", "deleteToken", "updateToken", "controlToken"]) {
        Hooks.on(event, (token, changes) => {
            if (token?.parent && token.parent.id!==viewedScene()?.id) return;
            if (event === "updateToken" && !["actorId", "actorLink", "name"].some(key => key in changes)) return;
            if (event === "controlToken" && (planarSettings().targetMode || planarSettings().outerPlane)) return;
            PlanarEffectsApp.refresh();
        });
    }
    Hooks.on("updateActor",(actor,changes)=>{
        if ((changes.name || changes.img || changes.system?.details?.alignment!==undefined ||
             changes.system?.attributes?.exhaustion!==undefined) &&
             viewedScene()?.tokens.some(t=>t.actor?.uuid===actor.uuid)) PlanarEffectsApp.refresh();
    });
    Hooks.on("canvasReady", () => PlanarEffectsApp.refresh());
    Hooks.on(rulesChanged, () => PlanarEffectsApp.refresh());
    Hooks.on("updateScene", (scene, changes) => {
        if ("active" in changes || (scene.id === viewedScene()?.id &&
            (changes.name || changes.flags?.[C.ID]?.[flag] || changes.flags?.[C.ID]?.weatherExposure ||
             changes.flags?.calendaria || Object.keys(changes).some(k=>k.startsWith("flags."))))) PlanarEffectsApp.refresh();
    });
    for (const hook of ["createSetting", "updateSetting"]) {
        Hooks.on(hook, setting => {
            if (setting.key === "dnd5e.restVariant" || setting.key === `${C.ID}.${inspirationKey}`) PlanarEffectsApp.refresh();
        });
    }
    Hooks.on("updateWorldTime", () => PlanarEffectsApp.refresh({timersOnly: true}));
    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        Hooks.on(hook, effect => {
            if (effectState(effect)) PlanarEffectsApp.refresh();
        });
    }

    if (isDnd5e()) {
        Hooks.once("ready", () => restoreLegacyHeroicRest().catch(report));
        Hooks.on("userConnected", () => restoreLegacyHeroicRest().catch(report));
        registerPlayerLaws();
        registerArcadiaLighting();
        Hooks.on("dnd5e.preRollAttack", applyTraits);
        Hooks.on("dnd5e.preRollAttackV2", applyTraits);
        registerPhysics();
        registerMechanus();
        registerBloodlust();
        registerOuterPlanes();
        registerFeywildTime();
        registerLimbo(() => PlanarEffectsApp.refresh());
        const module = game.modules.get(C.ID);
        module.api ??= {};
        module.api.planarEffects = {acheron: grantAcheron};
    }

    Hooks.on("getSceneControlButtons", controls => {
        if (!game.user.isGM || !controls.tokens?.tools) return;
        controls.tokens.tools["master-module-planar-effects"] = {
            name: "master-module-planar-effects", title, icon, order: 103, button: true,
            onChange: () => new PlanarEffectsApp().render({force: true}).catch(report)
        };
    });
});
