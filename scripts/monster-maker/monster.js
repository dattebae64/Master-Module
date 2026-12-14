export function isActor(actor) {
    return actor?.documentName === "Actor" && actor.prototypeToken && !actor.invalid && actor.visible !== false;
}

export function canReplace(actor) {
    return Boolean(game.user.isGM && isActor(actor) && !actor.pack && !actor.isToken
        && game.actors.get(actor.id) === actor && actor.canUserModify(game.user, "update"));
}

export function monsterChanges({name, everyone, token = "", portrait = "", scale, dynamic}, modes) {
    name = name.trim();
    portrait = portrait.trim();
    token = token.trim();
    if (!name || ![1, 2, 3].includes(scale)) throw new Error("Invalid name or token scale");
    const subject = {scale};
    const prototypeToken = {
        name, displayName: everyone ? modes.ALWAYS : modes.OWNER,
        prependAdjective: false, appendNumber: false,
        texture: {scaleX: scale, scaleY: scale}, ring: {subject}
    };
    if (token) {
        prototypeToken.randomImg = false;
        prototypeToken.texture.src = token;
        prototypeToken.ring.enabled = Boolean(dynamic);
        subject.texture = dynamic ? token : null;
    }
    const img = portrait || token;
    return {name, prototypeToken, ...(img && {img})};
}

export async function saveMonster(actor, draft, replace = false) {
    if (!game.user.isGM || !isActor(actor)) throw new Error("Missing actor or GM permission");
    const changes = monsterChanges(draft, CONST.TOKEN_DISPLAY_MODES);
    if (replace) {
        if (!canReplace(actor)) throw new Error("Cannot change this actor");
        return actor.update(changes);
    }
    const Actor = CONFIG.Actor.documentClass;
    if (!Actor.canUserCreate(game.user)) throw new Error("Cannot create actors");
    const source = actor.pack ? game.actors.fromCompendium(actor) : actor.toObject();
    // Generate a new actor ID, but keep item, effect and activity references intact.
    delete source._id;
    delete source.ownership;
    delete source.sort;
    if (actor.pack || actor.isToken) delete source.folder;
    const data = foundry.utils.mergeObject(source, changes, {inplace: false});
    return Actor.create(data, {keepEmbeddedIds: true, renderSheet: false});
}
