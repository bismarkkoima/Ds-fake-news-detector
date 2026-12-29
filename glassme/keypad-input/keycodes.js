/** Nokia Series 40 key codes, as delivered to Canvas.keyPressed(). */
export const KEY = {
  UP: -1, DOWN: -2, LEFT: -3, RIGHT: -4, FIRE: -5, SOFT1: -6, SOFT2: -7, SEND: -10, END: -11,
  NUM0: 48, NUM1: 49, NUM2: 50, NUM3: 51, NUM4: 52, NUM5: 53, NUM6: 54, NUM7: 55, NUM8: 56, NUM9: 57, STAR: 42, POUND: 35,
};
/** The T9 grid in display order: [code, digit, letters, spoken name]. */
export const T9 = [
  [49, '1', '.,?!', '1'], [50, '2', 'ABC', '2, up'], [51, '3', 'DEF', '3'],
  [52, '4', 'GHI', '4, left'], [53, '5', 'JKL', '5, fire'], [54, '6', 'MNO', '6, right'],
  [55, '7', 'PQRS', '7'], [56, '8', 'TUV', '8, down'], [57, '9', 'WXYZ', '9'],
  [42, '*', '+', 'Star'], [48, '0', 'Space', '0'], [35, '#', 'Hold: mute', 'Hash. Hold to mute'],
];
/** Physical keyboard mapping for desktop use. */
export const KEYBOARD = {
  ArrowUp: -1, ArrowDown: -2, ArrowLeft: -3, ArrowRight: -4, Enter: -5, KeyQ: -6, KeyW: -7, F1: -6, F2: -7,
  NumpadMultiply: 42, NumpadDivide: 35, Minus: 42, Equal: 35,
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [[`Digit${i}`, 48 + i], [`Numpad${i}`, 48 + i]]).flat()),
};

/**
 * Directions for a touch at (dx, dy) from the pad centre, in units of its radius.
 * Inside the centre button: FIRE. Diagonals give two keys within a 36° wedge.
 */
export function naviKeys(dx, dy, fire = 0.4) {
  if (Math.hypot(dx, dy) < fire) return [KEY.FIRE];
  const deg = (Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360, near = (a) => Math.min(Math.abs(deg - a), 360 - Math.abs(deg - a)) <= 63;
  return [[90, KEY.UP], [270, KEY.DOWN], [180, KEY.LEFT], [0, KEY.RIGHT]].filter(([a]) => near(a)).map(([, k]) => k);
}
