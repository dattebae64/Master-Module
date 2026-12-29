export function isActor(actor) {
    return actor?.documentName === "Actor" && actor.prototypeToken && !actor.invalid && actor.visible !== false;
}

export function canReplace(actor) {
    return Boolean(game.user.isGM && isActor(actor) && !actor.pack && !actor.isToken
        && game.actors.get(actor.id) === actor && actor.canUserModify(game.user, "update"));
}

export function monsterChanges({name, everyone, token = "", portrait = "", scale, actorLink, dynamic = true}, modes) {
    name = name.trim();
    portrait = portrait.trim();
    token = token.trim();
    if (!name || ((token || scale !== null) && ![1, 2, 3].includes(scale))) throw new Error("Invalid name or token scale");
    const subject = {scale};
    const prototypeToken = {
        name, displayName: everyone ? modes.HOVER : modes.OWNER_HOVER,
        prependAdjective: false, appendNumber: false,
        ...(scale !== null && {texture: {scaleX: scale, scaleY: scale}, ring: {subject}})
    };
    if (typeof actorLink === "boolean") prototypeToken.actorLink = actorLink;
    if (token) {
        prototypeToken.randomImg = false;
        prototypeToken.texture.src = token;
        prototypeToken.ring.enabled = Boolean(dynamic);
        subject.texture = dynamic ? token : null;
    }
    const img = portrait || token;
    return {name, prototypeToken, ...(img && {img})};
}

export function replacementChanges(actor, draft, modes) {
    const changes = monsterChanges(draft, modes);
    const token = changes.prototypeToken;
    delete token.name;
    delete token.prependAdjective;
    delete token.appendNumber;
    if (!draft.changeVisibility) delete token.displayName;
    if (draft.actorLink === actor.prototypeToken.actorLink) delete token.actorLink;
    if (!draft.portrait?.trim()) delete changes.img;
    if (!Object.keys(token).length) delete changes.prototypeToken;
    if (changes.name === actor.name) delete changes.name;
    return changes;
}

export async function saveMonster(actor, draft, replace = false) {
    if (!game.user.isGM || !isActor(actor)) throw new Error("Missing actor or GM permission");
    if (replace) {
        if (!canReplace(actor)) throw new Error("Cannot change this actor");
        return actor.update(replacementChanges(actor, draft, CONST.TOKEN_DISPLAY_MODES));
    }
    const changes = monsterChanges(draft, CONST.TOKEN_DISPLAY_MODES);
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

// Tokenatra exports square images at base quality × scale.
export function exportScale(path, width, height) {
    const file = path.split(/[?#]/)[0].split("/").pop();
    const marker = file.match(/(?:^|[-_ .])(?:[xх×]([123])|([123])[xх×])\.\w+$/i);
    if (marker) return Number(marker[1] || marker[2]);
    if (width !== height) return null;
    const matches = [1, 2, 3].filter(scale => [256, 512, 1024, 2048].includes(width / scale));
    return matches.length === 1 ? matches[0] : null;
}

export function marginScale({width, height, data}) {
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] < 40) continue;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
    }
    if (right < 0) return null;
    const span = Math.max((right - left + 1) / width, (bottom - top + 1) / height);
    return span < 5 / 12 ? 3 : span < 0.75 ? 2 : 1;
}
