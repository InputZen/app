import {
  RawKeycodeSequence,
  RawKeycodeSequenceAction as Action,
  RawKeycodeSequenceItem,
} from './types';

// VIA stores a macro as a flat list of taps, key downs, key ups, waits and
// text. A shortcut such as Cmd+L is four entries: Cmd down, L down, Cmd up,
// L up. For the editor these are grouped into steps a person recognises. A step
// is only a view: `start` and `end` point into the stored list, which is never
// rewritten just to show it.

export type MacroStep = {
  start: number;
  // exclusive
  end: number;
} & (
  | {type: 'press'; keys: string[]}
  | {type: 'down'; key: string}
  | {type: 'up'; key: string}
  | {type: 'wait'; ms: number}
  | {type: 'text'; text: string}
);

// Keys go down, optionally one key is tapped, then the same keys come up in any
// order: that is one shortcut, even if some of the keys never come up again.
// Returns undefined for anything else, such as a key that is held while other
// steps run.
const matchPress = (sequence: RawKeycodeSequence, start: number) => {
  const keys: string[] = [];
  let i = start;
  while (
    sequence[i]?.[0] === Action.Down &&
    !keys.includes(sequence[i][1] as string)
  ) {
    keys.push(sequence[i][1] as string);
    i++;
  }
  const shown = [...keys];
  const tapped = sequence[i];
  if (
    tapped &&
    (tapped[0] === Action.Tap ||
      // the recorder's clean-up turns a tapped letter into text
      (tapped[0] === Action.CharacterStream &&
        /^[!-~]$/.test(String(tapped[1]))))
  ) {
    shown.push(tapped[1] as string);
    i++;
  }
  const waiting = new Set(keys);
  while (
    waiting.size &&
    sequence[i]?.[0] === Action.Up &&
    waiting.delete(sequence[i][1] as string)
  ) {
    i++;
  }
  const releasedLater = sequence
    .slice(i)
    .some(
      ([action, arg]) => action === Action.Up && waiting.has(arg as string),
    );
  if (releasedLater || (waiting.size && shown.length === 1)) {
    return undefined;
  }
  return {keys: shown, end: i};
};

// With `detailed`, every key down and key up is its own step
export const getMacroSteps = (
  sequence: RawKeycodeSequence,
  detailed = false,
): MacroStep[] => {
  const steps: MacroStep[] = [];
  let i = 0;
  while (i < sequence.length) {
    const [action, arg] = sequence[i];
    const base = {start: i, end: i + 1};
    const press =
      action === Action.Down && !detailed ? matchPress(sequence, i) : undefined;
    if (press) {
      steps.push({...base, type: 'press', keys: press.keys, end: press.end});
      i = press.end;
      continue;
    }
    switch (action) {
      case Action.Down:
        steps.push({...base, type: 'down', key: arg as string});
        break;
      case Action.Up:
        steps.push({...base, type: 'up', key: arg as string});
        break;
      case Action.Tap:
        steps.push({...base, type: 'press', keys: [arg as string]});
        break;
      case Action.Delay:
        steps.push({...base, type: 'wait', ms: Number(arg)});
        break;
      case Action.CharacterStream:
        steps.push({...base, type: 'text', text: String(arg)});
        break;
    }
    i++;
  }
  return steps;
};

// A key that stays down across several steps. Holds can overlap in any way: keys
// are often let go in the order they were pressed.
export type MacroHold = {
  key: string;
  // rows in the list of steps
  from: number;
  // undefined: never released
  to?: number;
  // which of the lines next to the steps shows it
  lane: number;
};

export const getMacroHolds = (
  sequence: RawKeycodeSequence,
  steps: MacroStep[],
): MacroHold[] => {
  const holds: MacroHold[] = [];
  const active = new Map<string, MacroHold>();
  steps.forEach((step, row) => {
    sequence.slice(step.start, step.end).forEach(([action, arg]) => {
      const key = arg as string;
      if (action === Action.Down && !active.has(key)) {
        const hold = {key, from: row, lane: 0};
        active.set(key, hold);
        holds.push(hold);
      }
      const hold = active.get(key);
      if (action === Action.Up && hold) {
        hold.to = row;
        active.delete(key);
      }
    });
  });
  const shown = holds.filter((hold) => hold.to !== hold.from);
  shown.forEach((hold, i) => {
    const taken = shown
      .slice(0, i)
      .filter((other) => other.to === undefined || other.to >= hold.from)
      .map((other) => other.lane);
    while (taken.includes(hold.lane)) hold.lane++;
  });
  return shown;
};

// Keys the macro presses but never lets go: they stay held after it ends
export const getUnreleasedKeys = (sequence: RawKeycodeSequence): string[] => {
  const held = new Set<string>();
  sequence.forEach(([action, arg]) => {
    if (action === Action.Down) held.add(arg as string);
    if (action === Action.Up) held.delete(arg as string);
  });
  return [...held];
};

export const isModifier = (key: string) =>
  /^KC_[LR](CTL|SFT|ALT|GUI)$/.test(key);

// One key is a tap. More are pressed in order, modifiers first, and released in
// reverse
export const pressSequence = (keys: string[]): RawKeycodeSequence => {
  if (keys.length === 1) {
    return [[Action.Tap, keys[0]]];
  }
  const ordered = [
    ...keys.filter(isModifier),
    ...keys.filter((key) => !isModifier(key)),
  ];
  return [
    ...ordered.map((key) => [Action.Down, key] as RawKeycodeSequenceItem),
    ...[...ordered]
      .reverse()
      .map((key) => [Action.Up, key] as RawKeycodeSequenceItem),
  ];
};

export const removeStep = (sequence: RawKeycodeSequence, step: MacroStep) => [
  ...sequence.slice(0, step.start),
  ...sequence.slice(step.end),
];

export const replaceStep = (
  sequence: RawKeycodeSequence,
  step: MacroStep,
  items: RawKeycodeSequence,
) => [...sequence.slice(0, step.start), ...items, ...sequence.slice(step.end)];

// Swaps two neighbouring steps, each with all of its entries
export const swapSteps = (
  sequence: RawKeycodeSequence,
  first: MacroStep,
  second: MacroStep,
) => [
  ...sequence.slice(0, first.start),
  ...sequence.slice(second.start, second.end),
  ...sequence.slice(first.start, first.end),
  ...sequence.slice(second.end),
];

export const isSameSequence = (a: RawKeycodeSequence, b: RawKeycodeSequence) =>
  a.length === b.length &&
  a.every(([action, arg], i) => action === b[i][0] && arg === b[i][1]);

// Lets go of every key that is still down at the end. A second key down of a
// key that is already held does nothing, so that one becomes the missing key up.
export const releaseHeldKeys = (
  sequence: RawKeycodeSequence,
): RawKeycodeSequence => {
  const fixed = [...sequence];
  getUnreleasedKeys(sequence).forEach((key) => {
    const downs = fixed.flatMap(([action, arg], i) =>
      action === Action.Down && arg === key ? [i] : [],
    );
    const last = downs[downs.length - 1];
    const before = fixed.slice(0, last);
    if (getUnreleasedKeys(before).includes(key)) {
      fixed[last] = [Action.Up, key];
    } else {
      fixed.push([Action.Up, key]);
    }
  });
  return fixed;
};
