import { ADD_ACTIONS, BAR_HEIGHT, MENU_GAP, MENU_ITEM_HEIGHT, distanceMoved, hitItem, menuGeometry } from '../src/utils/addMenu';

const geo = menuGeometry({ windowWidth: 400, windowHeight: 800, barBottom: 28 });

describe('menuGeometry', () => {
  test('menu berpusat dan menumpuk ke atas dari bar', () => {
    expect(geo.width).toBe(290);
    expect(geo.left).toBe(55);
    expect(geo.right).toBe(345);
    expect(geo.items).toHaveLength(ADD_ACTIONS.length);
    expect(geo.items[0].bottom).toBe(800 - (28 + BAR_HEIGHT + 16));
    expect(geo.items[0].bottom - geo.items[0].top).toBe(MENU_ITEM_HEIGHT);
    expect(geo.items[0].top - geo.items[1].bottom).toBe(MENU_GAP);
  });

  test('layar sempit tidak membuat menu melebihi lebar layar', () => {
    const narrow = menuGeometry({ windowWidth: 300, windowHeight: 600, barBottom: 20 });
    expect(narrow.width).toBe(260);
    expect(narrow.left).toBe(20);
  });
});

describe('hitItem', () => {
  test.each([0, 1, 2])('titik di tengah item %i mengenai item itu', (i) => {
    const it = geo.items[i];
    expect(hitItem({ x: 200, y: (it.top + it.bottom) / 2 }, geo)).toBe(i);
  });

  test('celah antar item dan di luar menu tidak mengenai apa pun', () => {
    const gap = (geo.items[0].top + geo.items[1].bottom) / 2;
    expect(hitItem({ x: 200, y: gap }, geo)).toBeNull();
    expect(hitItem({ x: 10, y: geo.items[0].top + 10 }, geo)).toBeNull();
    expect(hitItem({ x: 390, y: geo.items[0].top + 10 }, geo)).toBeNull();
    expect(hitItem({ x: 200, y: 20 }, geo)).toBeNull();
  });

  test('masukan tidak valid aman', () => {
    expect(hitItem(null, geo)).toBeNull();
    expect(hitItem({ x: NaN, y: 100 }, geo)).toBeNull();
    expect(hitItem({ x: 1, y: 1 }, null)).toBeNull();
  });
});

describe('distanceMoved', () => {
  test('jarak Euclid dan aman untuk null', () => {
    expect(distanceMoved({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(distanceMoved(null, { x: 1, y: 1 })).toBe(0);
  });
});

describe('ADD_ACTIONS', () => {
  test('urutan dari bawah: sendiri, bareng, gabung', () => {
    expect(ADD_ACTIONS.map((a) => a.key)).toEqual(['solo', 'group', 'join']);
  });
});
