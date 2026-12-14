// Lets something outside the configure menus (e.g. the BuildBox dial in the 2D
// render) open a configure menu and one of its sub-pages, e.g.
// openConfigureMenu({menu: 'BUILDBOX CONFIGS', item: 'Knob'}).
//
// The configure grid registers a handler that switches to the menu; the
// menu's pane picks the requested sub-page when it mounts (or right away if it
// is already showing).
export type MenuTarget = {menu: string; item?: string};

const sameLabel = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

let openRow: ((menu: string) => boolean) | null = null;
let pending: MenuTarget | null = null;
const itemListeners = new Set<(target: MenuTarget) => void>();

// Configure grid: switch to the menu titled `menu`, return false if none
export const registerMenuOpener = (fn: (menu: string) => boolean) => {
  openRow = fn;
  return () => {
    if (openRow === fn) {
      openRow = null;
    }
  };
};

// Returns false if the menu isn't available, so the caller can fall back
export const openConfigureMenu = (target: MenuTarget) => {
  if (!openRow) {
    return false;
  }
  pending = target;
  if (!openRow(target.menu)) {
    pending = null;
    return false;
  }
  itemListeners.forEach((listener) => listener(target));
  return true;
};

// Menu pane, while rendering: the sub-page requested for this menu, if any,
// without consuming it (React may run a render more than once, e.g. in
// StrictMode or after a suspended mount)
export const peekRequestedMenuItem = (menuTitle: string) =>
  pending && sameLabel(pending.menu, menuTitle) ? pending.item : undefined;

// Menu pane, once mounted (in an effect): consume the request
export const takeRequestedMenuItem = (menuTitle: string) => {
  if (pending && sameLabel(pending.menu, menuTitle)) {
    const {item} = pending;
    pending = null;
    return item;
  }
  return undefined;
};

// Menu pane, while mounted: requests made while it is already showing
export const onMenuItemRequest = (
  menuTitle: string,
  fn: (item: string) => void,
) => {
  const listener = (target: MenuTarget) => {
    const item = takeRequestedMenuItem(menuTitle);
    if (item) {
      fn(item);
    }
  };
  itemListeners.add(listener);
  return () => {
    itemListeners.delete(listener);
  };
};

export const isSameMenuLabel = sameLabel;
