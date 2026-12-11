// via_extra: keyboard extension protocol between this web app and the BuildBox firmware.
// The single source of truth is D:\Claude_Software\buildbox-protocol\PROTOCOL.md
// (protocol v1; the constants here follow spec revision 19). Change that spec first,
// then update the constants here.

export const VIA_EXTRA_CMD = 0xe0;
export const VIA_EXTRA_VERSION = 1;

export const ViaExtraOp = {
  GET_CAPS: 0x01,
  GET_FW_VERSION: 0x02,
  GET_LAYER_NAME: 0x10,
  SET_LAYER_NAME: 0x11,
  GET_LAYER_ICON: 0x20,
  SET_LAYER_ICON: 0x21,
  SAVE: 0x30,
  CANCEL: 0x31,
  GET_STATE: 0x41,
  GET_SETTING: 0x50,
  SET_SETTING: 0x51,
  LIST_SETTING: 0x52,
  GET_MACRO_NAME: 0x60,
  SET_MACRO_NAME: 0x61,
  GET_LAYER_COUNT: 0x70,
  ADD_LAYER: 0x71,
  REMOVE_LAYER: 0x72,
} as const;

// Device settings the app uses by name (PROTOCOL.md section 4a; the full list is SETTING_NAMES).
// Values are unsigned 16-bit, big-endian.
export const ViaExtraSetting = {
  SCREENSAVER_IDLE_MINUTES: 0x01,
  DIAL_SETTING_HOLD_MS: 0x02,
  SHOW_TUTORIAL: 0x03,
  RGB_ENABLED: 0x10,
  RGB_EFFECT: 0x11,
} as const;

// Names of the setting ids (PROTOCOL.md section 4a), written into backup files for people to read.
// The ids are what counts; an id that is not here (a newer firmware) is saved as SETTING_<hex>.
const SETTING_NAMES: Record<number, string> = {
  0x01: 'SCREENSAVER_IDLE_MINUTES',
  0x02: 'DIAL_SETTING_HOLD_MS',
  0x03: 'SHOW_TUTORIAL',
  0x04: 'LCD_SLEEP',
  0x05: 'LCD_BRIGHTNESS',
  0x06: 'BOOT_ANIMATION',
  0x07: 'SCREENSAVER_EFFECT',
  0x08: 'THEME_HUE',
  0x09: 'KNOB_FUNCTION',
  0x0a: 'KNOB_SENSITIVITY',
  0x0b: 'KNOB_RGB_MODE',
  0x0c: 'LAYER_RGB_ENABLED',
  0x10: 'RGB_ENABLED',
  0x11: 'RGB_EFFECT',
  0x12: 'RGB_HUE',
  0x13: 'RGB_SAT',
  0x14: 'RGB_BRIGHTNESS',
  0x15: 'RGB_SPEED',
};

export const getSettingName = (id: number): string => {
  if (SETTING_NAMES[id]) return SETTING_NAMES[id];
  if (id >= 0x20 && id <= 0x27) return `LAYER_COLOR_HUE_${id - 0x20}`;
  if (id >= 0x28 && id <= 0x2f) return `LAYER_COLOR_SAT_${id - 0x28}`;
  return `SETTING_${id.toString(16).toUpperCase().padStart(2, '0')}`;
};

// The names of the RGB effects, from the keyboard definition's lighting menu (index = effect number),
// or null if the definition has none
export const findRgbEffectOptions = (definition: any): string[] | null => {
  const walk = (node: any): string[] | null => {
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = walk(item);
        if (found) return found;
      }
    } else if (node && typeof node === 'object') {
      if (
        Array.isArray(node.content) &&
        node.content[0] === 'id_qmk_rgb_matrix_effect' &&
        Array.isArray(node.options) &&
        node.options.every((o: unknown) => typeof o === 'string')
      ) {
        return node.options;
      }
      for (const value of Object.values(node)) {
        const found = walk(value);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(definition?.menus);
};

// DIAL_SETTING_HOLD_MS: since spec rev 19 the keyboard accepts any multiple of 100 from 500 to 5000
// (older firmware only 1000, 1500, 2000, 2500 and 3000). The app offers half-second steps.
export const DIAL_SETTING_HOLD_MIN_MS = 500;
export const DIAL_SETTING_HOLD_MAX_MS = 5000;
export const DIAL_SETTING_HOLD_OPTIONS_MS = Array.from(
  {length: (DIAL_SETTING_HOLD_MAX_MS - DIAL_SETTING_HOLD_MIN_MS) / 500 + 1},
  (_, i) => DIAL_SETTING_HOLD_MIN_MS + i * 500,
);

export enum ViaExtraStatus {
  OK = 0x00,
  UNKNOWN_OP = 0x01,
  BAD_ARGS = 0x02,
  BUSY = 0x03,
  UNSUPPORTED_VERSION = 0x04,
  STORAGE_ERROR = 0x05,
}

// Bits of the `features` byte returned by GET_CAPS
const FEATURE_NAMES = 0x01;
const FEATURE_ICONS = 0x02;
const FEATURE_STATE = 0x04;
const FEATURE_SETTINGS = 0x10;
const FEATURE_MACRO_NAMES = 0x20;
const FEATURE_LAYER_EDIT = 0x40;

// Built-in layer names of the BuildBox firmware (PROTOCOL.md, Appendix B).
// The protocol does not say whether a name is custom, so the UI compares the
// name it reads against this list to tell a custom name from the built-in one.
export const BUILTIN_LAYER_NAMES = ['Default', 'Media', 'Mouse', 'RGB LED'];

// True when the keyboard shows the built-in name of this layer position: one of the names
// above, or the firmware's "Layer n" (always English, whatever language the app shows).
export const isBuiltinLayerName = (name: string | undefined, index: number) =>
  !name || name === BUILTIN_LAYER_NAMES[index] || name === `Layer ${index}`;

// The name field on the wire is always 16 bytes, whatever name_len is.
export const VIA_EXTRA_NAME_FIELD_LEN = 16;

export type ViaExtraCaps = {
  firmwareVersion: number;
  hasNames: boolean;
  hasIcons: boolean;
  hasState: boolean;
  hasSettings: boolean;
  hasMacroNames: boolean;
  // layers can be added and removed (staged until SAVE), up to layerMax
  hasLayerEditing: boolean;
  layerMax: number;
  layerCount: number;
  nameLen: number;
  iconCount: number;
  // macros that can have a name, and the longest name the keyboard accepts
  macroCount: number;
  macroNameLen: number;
};

export class ViaExtraError extends Error {
  status: number;
  constructor(op: number, status: number) {
    super(
      `via_extra operation 0x${op.toString(16)} failed: ${
        ViaExtraStatus[status] ?? `status 0x${status.toString(16)}`
      }`,
    );
    this.status = status;
  }
}

export const parseCaps = (data: number[]): ViaExtraCaps => {
  const [
    firmwareVersion,
    features,
    layerCount,
    nameLen,
    iconCount,
    macroCount,
    macroNameLen,
    layerMax,
  ] = data;
  const hasMacroNames = (features & FEATURE_MACRO_NAMES) !== 0;
  const hasLayerEditing =
    (features & FEATURE_LAYER_EDIT) !== 0 && layerMax !== undefined;
  return {
    firmwareVersion,
    hasNames: (features & FEATURE_NAMES) !== 0,
    hasIcons: (features & FEATURE_ICONS) !== 0,
    hasState: (features & FEATURE_STATE) !== 0,
    hasSettings: (features & FEATURE_SETTINGS) !== 0,
    hasMacroNames,
    hasLayerEditing,
    // byte 11 only means something when the keyboard advertises layer editing
    layerMax: hasLayerEditing ? layerMax : 0,
    layerCount,
    nameLen: Math.min(nameLen, VIA_EXTRA_NAME_FIELD_LEN),
    iconCount,
    // bytes 9 and 10 only mean something when the keyboard advertises macro names
    macroCount: hasMacroNames ? macroCount : 0,
    macroNameLen: hasMacroNames
      ? Math.min(macroNameLen, VIA_EXTRA_NAME_FIELD_LEN)
      : 0,
  };
};

// Names are printable ASCII only (0x20..0x7E)
export const sanitizeName = (name: string) => name.replace(/[^\x20-\x7e]/g, '');

export const encodeName = (name: string): number[] => {
  if (name.length > VIA_EXTRA_NAME_FIELD_LEN || sanitizeName(name) !== name) {
    throw new Error('Layer name must be printable ASCII, 16 characters max');
  }
  const bytes = new Array<number>(VIA_EXTRA_NAME_FIELD_LEN).fill(0);
  for (let i = 0; i < name.length; i++) {
    bytes[i] = name.charCodeAt(i);
  }
  return bytes;
};

// data = [len, chars x 16]
export const decodeName = (data: number[]): string => {
  const len = Math.min(data[0], VIA_EXTRA_NAME_FIELD_LEN);
  return String.fromCharCode(...data.slice(1, 1 + len));
};
