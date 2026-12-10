import {activationReasons} from "../module-availability.js";

export function planModuleActivation(profile) {
    const {modules, system, version} = game;
    const availability = CONST.PACKAGE_AVAILABILITY_CODES;
    const supported = new Set([availability.UNKNOWN, availability.VERIFIED, availability.UNVERIFIED_BUILD,
        availability.UNVERIFIED_SYSTEM, availability.UNVERIFIED_GENERATION].filter(Number.isInteger));
    const state = {modules, system, version, availability,
        compatible: (limits, dependency) => foundry.packages.Module.testDependencyCompatibility(limits, dependency)};
    const matchingSystem = !profile.source.system || profile.source.system === system.id;
    const candidates = profile.modules.map(id => modules.get(id)).filter(module => module && !module.active && module.id !== "master-world");
    const ready = new Set(candidates.filter(module => matchingSystem && supported.has(module.availability)
        && !activationReasons(module, state).length).map(module => module.id));
    let removed;
    do {
        removed = false;
        for (const id of ready) {
            const requires = modules.get(id).relationships?.requires ?? [];
            if ([...requires].some(dep => dep.type !== "system" && !modules.get(dep.id)?.active && !ready.has(dep.id))) {
                ready.delete(id);
                removed = true;
            }
        }
    } while (removed);
    return {enable: [...ready], blocked: candidates.filter(module => !ready.has(module.id)).map(module => module.id)};
}

export async function activateProfileModules(profile, stage) {
    if (!game.user.isGM || !game.user.can("SETTINGS_MODIFY")) return false;
    const {enable} = planModuleActivation(profile);
    if (!enable.length) return false;
    const configuration = game.settings.get("core", "moduleConfiguration");
    if (!configuration || typeof configuration !== "object" || Array.isArray(configuration)) throw new Error("Missing module configuration");
    stage();
    await game.settings.set("core", "moduleConfiguration", {
        ...configuration, ...Object.fromEntries(enable.map(id => [id, true]))
    });
    return true;
}
