// Build a setting write for Foundry document batches that also update other documents.
export function settingOperation(key, value) {
    const stored = game.settings.storage.get("world").getSetting(key);
    const data = {key, value: JSON.stringify(value)};
    return stored
        ? {action: "update", documentName: "Setting", updates: [{_id: stored.id, value: data.value}]}
        : {action: "create", documentName: "Setting", data: [data]};
}
