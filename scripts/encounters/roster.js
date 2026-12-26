import {calculate, encounterData, ratings, worldEdition, xpFor} from "./rules.js";

export function eligible(actor, calculator) {
    if (!actor || actor.invalid || actor.visible === false) return false;
    if (actor.type === "npc") return ratings.includes(actor.system.details?.cr);
    return calculator && actor.type === "character"
        && Number.isInteger(actor.system.details?.level) && actor.system.details.level >= 1 && actor.system.details.level <= 20;
}

export class Roster {
    party = [];
    enemies = [];
    edition = "auto";
    name = "";

    add(actor) {
        if (!eligible(actor, true)) return false;
        if (actor.type === "character") {
            if (!this.party.some(row => row.actor?.uuid === actor.uuid)) {
                this.party.push({actor, level: actor.system.details.level, count: 1});
            }
        } else {
            const row = this.enemies.find(enemy => enemy.actor.uuid === actor.uuid);
            if (row) row.count++;
            else {
                const cr = actor.system.details.cr;
                this.enemies.push({actor, cr, xp: actor.system.details.xp?.value ?? xpFor(cr), count: 1, minor: false});
            }
        }
        return true;
    }

    result() {
        return calculate(this.edition === "auto" ? worldEdition() : this.edition, this.party, this.enemies);
    }

    async create() {
        const Actor = CONFIG.Actor.documentClass;
        if (!game.user.isGM || game.system.id !== "dnd5e" || !Actor.canUserCreate(game.user)) {
            throw new Error("Cannot create encounters");
        }
        const data = encounterData(this.name, this.enemies);
        // Keep the original UUIDs, including compendium references. Never import
        // or spawn a second copy of each creature just to build an encounter.
        const sources = await Promise.all(data.system.members.map(m => foundry.utils.fromUuid(m.uuid)));
        if (!game.user.isGM || sources.some((actor, index) => {
            const row = this.enemies[index];
            return actor?.type !== "npc" || actor.visible === false || actor.invalid || actor.isToken
                || actor.system.details.cr !== row.cr || (actor.system.details.xp?.value ?? xpFor(row.cr)) !== row.xp;
        })) return null;
        return Actor.create(data, {renderSheet: false});
    }
}
