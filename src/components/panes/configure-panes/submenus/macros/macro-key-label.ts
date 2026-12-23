import {getKeycodes, IKeycode} from 'src/utils/key';

const isMac = /Mac/.test(navigator.platform);

// Says left or right only for the right-hand keys: the left ones are the norm
const MODIFIERS: Record<string, string> = {
  CTL: 'Ctrl',
  SFT: 'Shift',
  ALT: isMac ? 'Option' : 'Alt',
  GUI: isMac ? 'Cmd' : 'Win',
};

let keycodeMap: Record<string, IKeycode> | undefined;

export const getMacroKeyLabel = (code: string): string => {
  const modifier = /^KC_([LR])(CTL|SFT|ALT|GUI)$/.exec(code);
  if (modifier) {
    return `${modifier[1] === 'R' ? 'Right ' : ''}${MODIFIERS[modifier[2]]}`;
  }
  keycodeMap ??= Object.fromEntries(
    getKeycodes()
      .flatMap((menu) => menu.keycodes)
      .map((keycode) => [keycode.code, keycode]),
  );
  const keycode = keycodeMap[code];
  if (!keycode) {
    // a letter the recorder's clean-up turned into text, or an unknown key
    return code?.length === 1 ? code.toUpperCase() : (code ?? '?');
  }
  if (keycode.keys?.length === 1) {
    return keycode.keys.toUpperCase();
  }
  return (keycode.title ?? keycode.name).replace(/\s*\n\s*/g, ' ');
};
