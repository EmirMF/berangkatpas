export const ADD_ACTIONS = [
  { key: 'solo', label: 'Berangkat sendiri', hint: 'Pengingat untuk rutinitasmu', icon: 'person', tone: 'primary' },
  { key: 'group', label: 'Berangkat bareng', hint: 'Satu titik temu, jam berangkat sendiri', icon: 'groups', tone: 'secondary' },
  { key: 'join', label: 'Gabung pakai kode', hint: 'Punya kode dari teman', icon: 'vpn-key', tone: 'primary' },
];

export const BAR_HEIGHT = 72;
export const MENU_ITEM_HEIGHT = 64;
export const MENU_GAP = 8;
export const MENU_WIDTH = 290;
export const MENU_LIFT = 16;
export const HIT_SLOP = 6;
export const HOLD_CANCEL_DISTANCE = 120;

export function menuGeometry({ windowWidth, windowHeight, barBottom, count = ADD_ACTIONS.length }) {
  const width = Math.min(MENU_WIDTH, Math.max(0, windowWidth - 40));
  const left = (windowWidth - width) / 2;
  const bottomEdge = windowHeight - (barBottom + BAR_HEIGHT + MENU_LIFT);
  const items = [];
  for (let i = 0; i < count; i++) {
    const bottom = bottomEdge - i * (MENU_ITEM_HEIGHT + MENU_GAP);
    items.push({ index: i, top: bottom - MENU_ITEM_HEIGHT, bottom });
  }
  return { left, width, right: left + width, bottomEdge, items };
}

export function hitItem(point, geometry) {
  if (!point || !geometry) return null;
  const { x, y } = point;
  if (![x, y].every(Number.isFinite)) return null;
  if (x < geometry.left - HIT_SLOP || x > geometry.right + HIT_SLOP) return null;
  for (const item of geometry.items) {
    if (y >= item.top - HIT_SLOP / 2 && y <= item.bottom + HIT_SLOP / 2) return item.index;
  }
  return null;
}

export function distanceMoved(from, to) {
  if (!from || !to) return 0;
  return Math.hypot(to.x - from.x, to.y - from.y);
}
