import {onComponentSetup} from "./module-selector.js";
import {Constants as C} from "./requests/constants.js";

export function activationReasons(module, {modules, system, version, availability, compatible}) {
    const reasons = [];
    const seen = new Set();

    function check(pkg) {
        if (seen.has(pkg.id)) return;
        seen.add(pkg.id);
        const title = pkg.title || pkg.id;
        const {minimum, maximum} = pkg.compatibility ?? {};
        if (pkg.availability === availability.REQUIRES_CORE_DOWNGRADE && maximum) {
            reasons.push({key: "coreMaximum", title, version, bound: maximum});
        }
        if ([availability.REQUIRES_CORE_UPGRADE_STABLE, availability.REQUIRES_CORE_UPGRADE_UNSTABLE,
            availability.REQUIRES_CORE_UPGRADE_UNKNOWN].includes(pkg.availability) && minimum) {
            reasons.push({key: "coreMinimum", title, version, bound: minimum});
        }

        const systems = [...(pkg.relationships?.systems ?? [])];
        const support = systems.find(entry => entry.id === system.id);
        if (systems.length && !support) {
            reasons.push({
                key: "wrongSystem", title, system: system.title || system.id,
                supported: systems.map(entry => entry.id).join(", ")
            });
        } else if (support?.compatibility && !compatible(support.compatibility, system)) {
            addVersionReason(title, system, support.compatibility);
        }

        for (const requirement of pkg.relationships?.requires ?? []) {
            const dependency = requirement.type === "system"
                ? (requirement.id === system.id ? system : undefined) : modules.get(requirement.id);
            if (!dependency) {
                reasons.push({key: requirement.type === "system" ? "requiredSystem" : "missingModule",
                    title, dependency: requirement.id});
                continue;
            }
            if (requirement.compatibility && !compatible(requirement.compatibility, dependency)) {
                addVersionReason(title, dependency, requirement.compatibility);
            }
            if (dependency !== system) check(dependency);
        }
    }

    function addVersionReason(title, dependency, {minimum, maximum}) {
        const bound = minimum && maximum ? `${minimum}–${maximum}` : minimum ?? maximum;
        if (!bound) return;
        reasons.push({
            key: minimum && maximum ? "versionRange" : minimum ? "versionMinimum" : "versionMaximum",
            title, dependency: dependency.title || dependency.id, version: dependency.version, bound
        });
    }

    check(module);
    return reasons;
}

function renderReasons(_app, element, context) {
    if (!context?.editable || !context.modules) return;
    const Module = foundry.packages.Module;
    const state = {
        modules: game.modules, system: game.system, version: game.version, availability: CONST.PACKAGE_AVAILABILITY_CODES,
        compatible: (limits, dependency) => Module.testDependencyCompatibility(limits, dependency)
    };
    const checkboxes = [...element.querySelectorAll('input[type="checkbox"][disabled]')];
    const packageRows = [...element.querySelectorAll("[data-module-id], [data-package-id]")];
    for (const entry of context.modules) {
        if (entry.active || entry.enableable !== false) continue;
        const module = game.modules.get(entry.id);
        if (!module) continue;
        const reasons = activationReasons(module, state);
        if (!reasons.length) continue;

        const row = packageRows.find(node => (node.dataset.moduleId ?? node.dataset.packageId) === entry.id);
        const checkbox = row?.matches("input") ? row : row?.querySelector('input[type="checkbox"]')
            ?? checkboxes.find(input => [entry.id, `modules.${entry.id}`].includes(input.name) || input.value === entry.id);
        const scope = checkbox?.closest("li, [data-module-id]:not(input), [data-package-id]:not(input), .module") ?? row ?? checkbox?.parentElement;
        if (!scope) continue;

        const list = element.ownerDocument.createElement("ul");
        const descriptions = new Set(reasons.map(({key, ...data}) => game.i18n.format(`${C.ID}.whyNotWorking.${key}`, data)));
        for (const description of descriptions) {
            const item = element.ownerDocument.createElement("li");
            item.textContent = description;
            list.append(item);
        }

        const anchors = new Set([scope, checkbox, checkbox?.closest("label")]);
        const original = game.i18n.localize(entry.tooltip ?? "");
        for (const target of scope.querySelectorAll("[data-tooltip], [data-tooltip-text], [data-tooltip-html]")) {
            if (entry.tooltip && [target.dataset.tooltip, target.dataset.tooltipText, target.dataset.tooltipHtml]
                .some(value => value === entry.tooltip || value === original)) anchors.add(target);
        }
        for (const anchor of anchors) {
            if (!anchor) continue;
            anchor.removeAttribute("data-tooltip");
            anchor.removeAttribute("data-tooltip-text");
            anchor.dataset.tooltipHtml = list.outerHTML;
        }
        checkbox?.setAttribute("aria-description", [...descriptions].join(" "));
    }
}

onComponentSetup("whyNotWorking", () => Hooks.on("renderModuleManagement", renderReasons));
