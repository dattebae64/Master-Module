const centeredWindows = new WeakSet();

export function placeSettingsWindow(app) {
    const element = app.element;
    const view = element.ownerDocument.defaultView;
    view.requestAnimationFrame(() => {
        if (!element.isConnected || app.element !== element) return;
        const {left, top, width, height} = element.getBoundingClientRect();
        const availableX = Math.max(0, view.innerWidth - width);
        const availableY = Math.max(0, view.innerHeight - height);
        const firstRender = !centeredWindows.has(element);
        const x = Math.round(firstRender ? availableX / 2 : Math.min(availableX, Math.max(0, left)));
        const y = Math.round(firstRender ? availableY / 2 : Math.min(availableY, Math.max(0, top)));
        centeredWindows.add(element);
        if (Math.abs(x - left) > 0.5 || Math.abs(y - top) > 0.5) app.setPosition({left: x, top: y});
    });
}
