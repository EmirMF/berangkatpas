import { shouldCloseSwipe, shouldStartSwipe } from '../src/utils/swipeClose';

describe('swipeClose', () => {
  test('geser ke bawah yang dominan vertikal dimulai, geser ke samping atau ke atas tidak', () => {
    expect(shouldStartSwipe(2, 12)).toBe(true);
    expect(shouldStartSwipe(30, 12)).toBe(false);
    expect(shouldStartSwipe(0, -20)).toBe(false);
    expect(shouldStartSwipe(0, 3)).toBe(false);
  });

  test('menutup bila jarak cukup jauh atau gesekan cepat', () => {
    expect(shouldCloseSwipe(90, 0)).toBe(true);
    expect(shouldCloseSwipe(40, 0.2)).toBe(false);
    expect(shouldCloseSwipe(40, 1.2)).toBe(true);
    expect(shouldCloseSwipe(5, 2)).toBe(false);
  });
});
