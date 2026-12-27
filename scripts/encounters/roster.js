import {calculate, encounterData, ratings, worldEdition, monsterXP, maxCount} from "./rules.js";

export function eligible(actor, calculator) {
    if (!actor || actor.invalid || actor.visible === false) return false;
    if (actor.type === "npc") return ratings.includes(actor.system.details?.cr);
    return calculator && actor.type === "character"
        && Number.isInteger(actor.system.details?.level) && actor.system.details.level >= 1 && actor.system.details.level <= 20;
}

export function groupHeroes(group) {
    return (group?.system.members ?? []).map(member => member.actor)
        .filter(actor => actor?.type === "character" && eligible(actor, true));
}

async function memberCount(quantity) {
    if (typeof quantity === "number") return quantity;
    if (quantity?.value != null) return quantity.value;
    if (!quantity?.formula) return 1;
    const Roll = foundry.dice?.Roll ?? globalThis.Roll;
    const roll = await new Roll(quantity.formula).evaluate({allowInteractive: false});
    return roll.total;
}

// Read dnd5e references without spawning tokens, importing actors or modifying the source encounter.
export async function rosterEntries(actors) {
    const entries = [];
    let skipped = 0;
    for (const actor of actors) {
        if (!actor || actor.invalid || actor.visible === false) continue;
        if (actor.type === "group") {
            for (const hero of groupHeroes(actor)) entries.push({actor: hero, count: 1});
        } else if (actor.type === "encounter") {
            const system = actor.system;
            let resolved;
            // getMembers resolves compendium documents in bulk, but omits missing references.
            try {
                if (system.getMembers) {
                    const members = await system.getMembers();
                    resolved = new Map(members.map(m => [m.uuid, m.actor]));
                }
            } catch { /* Fall back to independent lookups when one pack is unavailable. */ }
            for (const member of system.members ?? []) {
                try {
                    const count = await memberCount(member.quantity);
                    if (count === 0) continue;
                    const npc = resolved ? resolved.get(member.uuid) : member.actor ?? await foundry.utils.fromUuid(member.uuid);
                    if (!Number.isSafeInteger(count) || count < 1 || !eligible(npc, false) || npc.isToken) {
                        skipped++;
                        continue;
                    }
                    entries.push({actor: npc, count});
                } catch { skipped++; }
            }
        } else {
            const source = actor.isToken ? game.actors.get(actor.id) : actor;
            if (eligible(source, true)) entries.push({actor: source, count: 1});
        }
    }
    return {entries, skipped};
}

export class Roster {
    party = [];
    enemies = [];
    edition = "auto";
    name = "";

    add(actor, count = 1) {
        if (!eligible(actor, true) || !Number.isSafeInteger(count) || count < 1) return false;
        if (actor.type === "character") {
            if (!this.party.some(row => row.actor?.uuid === actor.uuid)) {
                this.party.push({actor, level: actor.system.details.level, count: 1});
            }
        } else {
            const row = this.enemies.find(enemy => enemy.actor.uuid === actor.uuid);
            if (row) row.count = Math.min(maxCount, row.count + count);
            else {
                const cr = actor.system.details.cr;
                this.enemies.push({actor, cr, xp: monsterXP(actor), count: Math.min(maxCount, count), minor: false});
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
                || actor.system.details.cr !== row.cr || monsterXP(actor) !== row.xp;
        })) return null;
        return Actor.create(data, {renderSheet: false});
    }
}
