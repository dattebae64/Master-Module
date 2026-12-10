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
