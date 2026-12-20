export const SWIPE_CLOSE_DISTANCE = 90;
export const SWIPE_CLOSE_VELOCITY = 0.8;
export const SWIPE_START_DISTANCE = 6;

export function shouldStartSwipe(dx, dy) {
  return dy > SWIPE_START_DISTANCE && dy > Math.abs(dx);
}

export function shouldCloseSwipe(dy, vy) {
  return dy >= SWIPE_CLOSE_DISTANCE || (dy > SWIPE_START_DISTANCE * 2 && vy >= SWIPE_CLOSE_VELOCITY);
}
