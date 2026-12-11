// BuildBox Macropad: geometry of the 2D render, measured from the product render
// (4x4 keys on the left, LCD top right, dial with a light ring under it, two red
// buttons either side of the dial).
//
// The keys still come from the keyboard definition: only their positions are
// moved so they line up with the drawing. If the definition ever stops looking
// like a BuildBox (more keys, no dial...), placeBuildBoxKeys() returns null and
// the app falls back to VIA's normal 2D render.
import {VIAKey} from '@the-via/reader';
import {VIADefinitionV2, VIADefinitionV3} from '@the-via/reader';
import {CSSVarObject} from 'src/utils/keyboard-rendering';

// VID 0x4B57, PID 0xBB00
export const BUILDBOX_VENDOR_PRODUCT_ID = 0x4b57bb00;

export const isBuildBoxDefinition = (
  definition?: VIADefinitionV2 | VIADefinitionV3 | null,
) => definition?.vendorProductId === BUILDBOX_VENDOR_PRODUCT_ID;

// One key unit, in px (VIA's 2D key pitch)
const U = CSSVarObject.keyXPos;
const KEYS_GRID = 4;

export const keysBlockWidth =
  KEYS_GRID * CSSVarObject.keyXPos - CSSVarObject.keyXSpacing;
export const keysBlockHeight =
  KEYS_GRID * CSSVarObject.keyYPos - CSSVarObject.keyYSpacing;

// All in px, relative to the top-left corner of the case.
export const BuildBoxGeometry = {
  width: Math.round(8.72 * U),
  height: Math.round(1.05 * U + keysBlockHeight + 0.46 * U),
  radius: Math.round(0.36 * U),
  keys: {left: Math.round(0.58 * U), top: Math.round(1.05 * U)},
  screen: {
    left: Math.round(5.38 * U),
    top: Math.round(1.03 * U),
    width: Math.round(2.6 * U),
    // the LCD is 320x240
    height: Math.round((2.6 * U * 3) / 4),
  },
  dial: {
    centerX: Math.round(6.67 * U),
    centerY: Math.round(4.08 * U),
    // diameter of the knob itself, in key units (it is drawn by VIA's encoder)
    knobUnits: 1.55,
    ringRadius: Math.round(0.9 * U),
    ringWidth: Math.max(4, Math.round(0.1 * U)),
  },
  buttons: {
    centerY: Math.round(4.84 * U),
    leftX: Math.round(5.49 * U),
    rightX: Math.round(7.87 * U),
    radius: Math.round(0.25 * U),
  },
};

type RenderKey = VIAKey & {ei?: number};

// Key x/y (in key units) that puts the centre of a w x w key on (px, py),
// in the coordinate space of the keys block.
const unitsForCenter = (px: number, py: number, w: number) => ({
  x:
    (px -
      (w * CSSVarObject.keyWidth) / 2 -
      ((w - 1) * CSSVarObject.keyXSpacing) / 2) /
    CSSVarObject.keyXPos,
  y:
    (py -
      (w * CSSVarObject.keyHeight) / 2 -
      ((w - 1) * CSSVarObject.keyYSpacing) / 2) /
    CSSVarObject.keyYPos,
});

// Returns the definition's keys moved onto the BuildBox drawing (same order and
// length, so key indexes, selection and keymaps are untouched), or null if the
// layout doesn't look like a BuildBox.
export const placeBuildBoxKeys = (keys: RenderKey[]): RenderKey[] | null => {
  const real = keys.filter((k) => !k.d);
  const encoders = real.filter((k) => k.ei !== undefined);
  const switches = real.filter((k) => k.ei === undefined);
  if (
    encoders.length > 1 ||
    switches.length === 0 ||
    switches.length > KEYS_GRID * KEYS_GRID ||
    switches.some((k) => k.r)
  ) {
    return null;
  }
  const minX = Math.min(...switches.map((k) => k.x));
  const minY = Math.min(...switches.map((k) => k.y));
  const fits = switches.every(
    (k) =>
      k.x - minX + k.w <= KEYS_GRID + 0.01 &&
      k.y - minY + k.h <= KEYS_GRID + 0.01,
  );
  if (!fits) {
    return null;
  }
  const {dial, keys: keysOrigin} = BuildBoxGeometry;
  const knob = unitsForCenter(
    dial.centerX - keysOrigin.left,
    dial.centerY - keysOrigin.top,
    dial.knobUnits,
  );
  return keys.map((k) => {
    if (k.d) {
      return {...k, x: 0, y: 0};
    }
    if (k.ei !== undefined) {
      return {
        ...k,
        x: knob.x,
        y: knob.y,
        w: dial.knobUnits,
        h: dial.knobUnits,
        x2: undefined,
        y2: undefined,
        w2: undefined,
        h2: undefined,
      } as RenderKey;
    }
    return {...k, x: k.x - minX, y: k.y - minY};
  });
};
