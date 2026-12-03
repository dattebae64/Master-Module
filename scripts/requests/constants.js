export const Constants = {ID: "master-module"};
export const LEGACY_ID = "advanced-requests";
export const ROOT = `modules/${Constants.ID}`;
export const LEVELS = ["first", "second", "third"];

export function visualNovelIsActive() {
    const module = game.modules.get("visual-novel-dialogues");
    return Boolean(module?.active && foundry.utils.isNewerVersion(module.version, "1.5.9"));
}

export const localize = key => game.i18n.localize(`${Constants.ID}.${key}`);
export const report = error => console.error(`${Constants.ID} | Advanced Requests`, error);
