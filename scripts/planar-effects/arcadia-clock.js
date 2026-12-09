const minutesPerDay = 24 * 60;
const secondsPerDay = minutesPerDay * 60;

export function arcadiaPhase(seconds) {
    return ((seconds % secondsPerDay) + secondsPerDay) % secondsPerDay / secondsPerDay;
}

export function arcadiaMinute(phase) {
    return Math.floor(phase * minutesPerDay + 1e-9) % minutesPerDay;
}

function worldArcadiaPhase(time = globalThis.game?.time?.worldTime ?? 0) {
    const clock = globalThis.game?.time?.calendar?.timeToComponents?.(time);
    const seconds = Number.isFinite(clock?.hour) && Number.isFinite(clock?.minute)
        ? clock.hour * 3600 + clock.minute * 60 + (clock.second ?? 0)
        : time;
    return arcadiaPhase(seconds);
}

export function arcadiaLightingMode(state) {
    return state.arcadiaLighting ?? state.arboreaLighting ?? "modern";
}

export function arcadiaRealClock(minute = arcadiaMinute(worldArcadiaPhase()), now = Date.now()) {
    return {arcadiaLightClock: "real", arcadiaLightMinute: minute, arcadiaLightAnchor: now};
}

export function hasArcadiaRealClock(state) {
    return state.arcadiaLightClock === "real" && Number.isFinite(state.arcadiaLightAnchor)
        && Number.isInteger(state.arcadiaLightMinute) && state.arcadiaLightMinute >= 0 && state.arcadiaLightMinute < minutesPerDay;
}

export function modernArcadiaPhase(state, worldTime, now = Date.now()) {
    if (!hasArcadiaRealClock(state)) return worldArcadiaPhase(worldTime);
    // One real second advances the orb by one in-game minute.
    const elapsedMinutes = Math.floor(Math.max(0, now - state.arcadiaLightAnchor) / 1000);
    return arcadiaPhase((state.arcadiaLightMinute + elapsedMinutes) * 60);
}
