import {FC, ReactNode, useEffect, useMemo, useRef, useState} from 'react';
import styled, {css} from 'styled-components';
import {useTranslation} from 'react-i18next';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {
  faArrowDown,
  faArrowUp,
  faChevronDown,
  faChevronUp,
  faCircle,
  faFont,
  faKeyboard,
  faPlus,
  faSquare,
  faStopwatch,
  faTrash,
  faTriangleExclamation,
  faUndo,
  faXmark,
  IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import {AccentSelect} from 'src/components/inputs/accent-select';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {
  getMacroEditorSettings,
  setMacroEditorSettings,
} from 'src/store/settingsSlice';
import {getAutocompleteKeycodes} from 'src/utils/autocomplete-keycodes';
import {
  convertCharacterTaps,
  convertToCharacterStreams,
  expressionToSequence,
  foldKeydownKeyupKeys,
  mergeConsecutiveWaits,
  optimizedSequenceToRawSequence,
  sequenceToExpression,
  trimLastWait,
} from 'src/utils/macro-api/macro-api.common';
import {getMacroValidator} from 'src/utils/macro-api';
import {
  getMacroHolds,
  getMacroSteps,
  getUnreleasedKeys,
  isModifier,
  isSameSequence,
  MacroHold,
  MacroStep,
  pressSequence,
  releaseHeldKeys,
  removeStep,
  replaceStep,
  swapSteps,
} from 'src/utils/macro-api/macro-steps';
import {
  RawKeycodeSequence,
  RawKeycodeSequenceAction as Action,
} from 'src/utils/macro-api/types';
import {pipeline} from 'src/utils/pipeline';
import {useKeycodeRecorder} from 'src/utils/use-keycode-recorder';
import {getMacroKeyLabel} from './macro-key-label';
import {ScriptMode} from './script-mode';

const MAX_WAIT = 9999;
const DEFAULT_WAIT = 50;

const Editor = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  box-sizing: border-box;
  font-size: 15px;
  font-weight: 400;
  color: var(--macro_name);
`;

const Bar = styled.div`
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 6px 14px;
  box-sizing: border-box;
  white-space: nowrap;
`;

const Header = styled(Bar)`
  border-bottom: 1px solid var(--border_color_cell);
`;

const Footer = styled(Bar)`
  border-top: 1px solid var(--border_color_cell);
`;

const Spacer = styled.span`
  flex: 1;
`;

const Tile = styled.span<{$empty: boolean}>`
  flex: none;
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 500;
  border: 1px solid
    ${(p) => (p.$empty ? 'var(--macro_tile-empty)' : 'transparent')};
  color: ${(p) => (p.$empty ? 'var(--macro_muted)' : '#fff')};
  background: ${(p) => (p.$empty ? 'transparent' : 'var(--macro_tile)')};
`;

const Title = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 17px;
  font-weight: 500;
`;

const Muted = styled.span`
  font-size: 13px;
  color: var(--macro_muted);
`;

const Button = styled.button<{$primary?: boolean; $danger?: boolean}>`
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 11px;
  font: inherit;
  font-size: 14px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--macro_name);
  background: var(--macro_row);
  border: 1px solid var(--macro_line);
  &:hover:not(:disabled) {
    background: var(--macro_row-hover);
  }
  &:focus-visible {
    outline: 2px solid var(--macro_ring-focus);
    outline-offset: 1px;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  ${(p) =>
    (p.$primary || p.$danger) &&
    css`
      color: #fff;
      border-color: transparent;
      background: ${p.$danger ? '#c62828' : 'var(--macro_tile)'};
      &:hover:not(:disabled) {
        background: ${p.$danger ? '#e53935' : '#8b4df5'};
      }
    `}
`;

const Segments = styled.span`
  flex: none;
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: 7px;
  background: var(--macro_row);
  border: 1px solid var(--macro_line);
`;

const Segment = styled.button<{$on: boolean}>`
  height: 24px;
  padding: 0 10px;
  font: inherit;
  font-size: 13px;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  color: ${(p) => (p.$on ? 'var(--macro_name)' : 'var(--macro_muted)')};
  background: ${(p) => (p.$on ? 'var(--macro_row-selected)' : 'transparent')};
  box-shadow: ${(p) => (p.$on ? '0 0 0 1px var(--macro_line)' : 'none')};
  &:hover {
    color: var(--macro_name);
  }
  &:focus-visible {
    outline: 2px solid var(--macro_ring-focus);
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

const Check = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  cursor: pointer;
  input {
    margin: 0;
    width: 15px;
    height: 15px;
    accent-color: #7c3aed;
    cursor: inherit;
  }
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 14px;
  scrollbar-width: thin;
  scrollbar-color: var(--macro_line) transparent;
`;

const COLORS = {
  press: '#7c3aed',
  down: '#2f7de1',
  up: '#2f7de1',
  wait: '#c96a08',
  text: '#0f8a63',
};

// One per key that is held, so its key down and key up can be matched
const HOLD_COLORS = ['#2f7de1', '#0b8f8f', '#c7458b', '#8f7210', '#5b8a2a'];
const STUCK_COLOR = '#d93a3f';
const LANE_WIDTH = 12;

const holdColor = (hold: MacroHold, warn: boolean) =>
  warn && hold.to === undefined
    ? STUCK_COLOR
    : HOLD_COLORS[hold.lane % HOLD_COLORS.length];

const Row = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  box-sizing: border-box;
  border-bottom: 1px solid var(--macro_divider);
`;

const HoldLine = styled.span<{$first: boolean; $last: boolean}>`
  position: absolute;
  width: 2px;
  top: ${(p) => (p.$first ? '50%' : 0)};
  bottom: ${(p) => (p.$last ? '50%' : '-1px')};
  background: currentColor;
  /* a dot where the key goes down and where it comes up */
  &::before {
    content: ${(p) => (p.$first || p.$last ? "''" : 'none')};
    position: absolute;
    left: -3px;
    ${(p) => (p.$first ? 'top' : 'bottom')}: -4px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
`;

const ICONS: Record<MacroStep['type'], IconDefinition> = {
  press: faKeyboard,
  down: faArrowDown,
  up: faArrowUp,
  wait: faStopwatch,
  text: faFont,
};

const StepIcon = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  font-size: 12px;
  color: #fff;
`;

const StepLabel = styled.span`
  flex: none;
  width: 66px;
`;

const StepContent = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
`;

const Key = styled.kbd<{$stuck?: boolean}>`
  padding: 2px 8px;
  font: inherit;
  font-size: 14px;
  border-radius: 5px;
  background: var(--macro_row-hover);
  border: 1px solid ${(p) => (p.$stuck ? STUCK_COLOR : 'var(--macro_line)')};
  border-bottom-width: 2px;
`;

const Field = styled.input`
  height: 28px;
  padding: 0 8px;
  box-sizing: border-box;
  font: inherit;
  font-size: 14px;
  color: var(--macro_name);
  background: var(--macro_row);
  border: 1px solid var(--macro_line);
  border-radius: 5px;
  outline: none;
  user-select: text;
  &:focus {
    border-color: var(--macro_ring-focus);
  }
`;

const WaitField = styled(Field)`
  width: 78px;
  text-align: right;
`;

const TextField = styled(Field)`
  flex: 1;
  min-width: 60px;
  max-width: 420px;
`;

const Tools = styled.span`
  flex: none;
  display: inline-flex;
  gap: 2px;
`;

const ToolButton = styled.button`
  width: 26px;
  height: 26px;
  padding: 0;
  font-size: 12px;
  color: var(--macro_muted);
  background: transparent;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  &:hover:not(:disabled) {
    color: var(--macro_name);
    background: var(--macro_row-hover);
  }
  &[data-danger]:hover:not(:disabled) {
    color: #fff;
    background: #c62828;
  }
  &:focus-visible {
    outline: 2px solid var(--macro_ring-focus);
  }
  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
`;

const Notice = styled.div`
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 14px 0;
  padding: 6px 6px 6px 12px;
  border-radius: 7px;
  font-size: 14px;
  line-height: 1.3;
  background: rgba(201, 106, 8, 0.16);
  border: 1px solid rgba(201, 106, 8, 0.6);
  > span {
    flex: 1;
  }
`;

const Empty = styled.div`
  padding: 26px 0;
  line-height: 1.5;
  text-align: center;
  color: var(--macro_muted);
`;

const ScriptBody = styled(Body)`
  padding-top: 12px;
`;

const optimize = (sequence: RawKeycodeSequence) =>
  pipeline(
    sequence,
    convertCharacterTaps,
    trimLastWait,
    mergeConsecutiveWaits,
    foldKeydownKeyupKeys,
    convertToCharacterStreams,
  ) as RawKeycodeSequence;

// What the keyboard can store in a macro's text
const toPrintable = (text: string) => text.replace(/[^ -~]/g, '');
const clampWait = (value: string) =>
  Math.min(MAX_WAIT, Math.max(1, Math.round(Number(value)) || 1));

const WaitInput: FC<{
  ms: number;
  disabled: boolean;
  onChange: (ms: number) => void;
}> = ({ms, disabled, onChange}) => {
  const {t} = useTranslation();
  const [value, setValue] = useState(`${ms}`);
  useEffect(() => setValue(`${ms}`), [ms]);
  const commit = () => {
    // an untouched wait keeps its value, even one longer than the limit here
    if (value === `${ms}`) return;
    const next = clampWait(value);
    setValue(`${next}`);
    if (next !== ms) onChange(next);
  };
  return (
    <>
      <WaitField
        type="number"
        min={1}
        max={MAX_WAIT}
        value={value}
        disabled={disabled}
        aria-label={t('Wait in milliseconds')}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <Muted>ms</Muted>
    </>
  );
};

type NewStepType = 'press' | 'down' | 'up' | 'text' | 'wait';

const AddStep: FC<{
  isDelaySupported: boolean;
  onAdd: (items: RawKeycodeSequence) => void;
  onClose: () => void;
}> = ({isDelaySupported, onAdd, onClose}) => {
  const {t} = useTranslation();
  const [type, setType] = useState<NewStepType>('press');
  const [keys, setKeys] = useState<{label: string; value: string}[]>([]);
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [wait, setWait] = useState(`${DEFAULT_WAIT}`);

  const options = useMemo(
    () =>
      getAutocompleteKeycodes()
        .map(({code}) => ({label: getMacroKeyLabel(code), value: code}))
        .sort(
          (a, b) =>
            // modifiers first: most shortcuts start with one
            Number(isModifier(b.value)) - Number(isModifier(a.value)),
        ),
    [],
  );
  // typing "l" should offer L before Ctrl
  const sortedOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    const rank = ({label}: {label: string}) => {
      const text = label.toLowerCase();
      return text === query ? 0 : text.startsWith(query) ? 1 : 2;
    };
    return [...options].sort((a, b) => rank(a) - rank(b));
  }, [options, search]);
  const labels: Record<NewStepType, string> = {
    press: t('Press'),
    down: t('Key down'),
    up: t('Key up'),
    text: t('Type text'),
    wait: t('Wait'),
  };
  const onlyOneKey = type === 'down' || type === 'up';
  const codes = keys.map((key) => key.value);
  const ready =
    type === 'text' ? !!text : type === 'wait' ? Number(wait) > 0 : !!keys[0];

  const add = () => {
    if (!ready) return;
    onAdd(
      type === 'text'
        ? [[Action.CharacterStream, text]]
        : type === 'wait'
          ? [[Action.Delay, clampWait(wait)]]
          : type === 'press'
            ? pressSequence(codes)
            : [[type === 'down' ? Action.Down : Action.Up, codes[0]]],
    );
    setKeys([]);
    setText('');
  };

  return (
    <>
      <Footer>
        <Segments role="group" aria-label={t('Step type')}>
          {(Object.keys(labels) as NewStepType[]).map((key) => (
            <Segment
              key={key}
              $on={type === key}
              aria-pressed={type === key}
              disabled={key === 'wait' && !isDelaySupported}
              title={
                key === 'wait' && !isDelaySupported
                  ? t('Upgrade firmware to use delays')
                  : undefined
              }
              onClick={() => {
                setType(key);
                setKeys((old) => old.slice(0, key === 'press' ? undefined : 1));
              }}
            >
              {labels[key]}
            </Segment>
          ))}
        </Segments>
        <Spacer />
        <ToolButton
          title={t('Close')}
          aria-label={t('Close')}
          onClick={onClose}
        >
          <FontAwesomeIcon icon={faXmark} />
        </ToolButton>
      </Footer>
      <Bar style={{paddingTop: 0}}>
        {type === 'text' ? (
          <TextField
            autoFocus
            style={{maxWidth: 'none', height: 36}}
            value={text}
            placeholder={t('Text to type')}
            onChange={(e) => setText(toPrintable(e.target.value))}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
        ) : type === 'wait' ? (
          <>
            <WaitField
              autoFocus
              type="number"
              min={1}
              max={MAX_WAIT}
              style={{height: 36}}
              value={wait}
              aria-label={t('Wait in milliseconds')}
              onChange={(e) => setWait(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
            <Muted>ms</Muted>
            <Spacer />
          </>
        ) : (
          <AccentSelect
            key={onlyOneKey ? 'one' : 'many'}
            autoFocus
            isMulti={!onlyOneKey}
            menuPlacement="top"
            maxMenuHeight={190}
            {...({width: '100%'} as object)}
            options={sortedOptions}
            onInputChange={(value) => setSearch(value)}
            value={onlyOneKey ? (keys[0] ?? null) : keys}
            placeholder={
              onlyOneKey
                ? t('Search for a key')
                : t('Search for keys, e.g. Cmd then L')
            }
            onChange={(value: any) =>
              setKeys(!value ? [] : Array.isArray(value) ? value : [value])
            }
          />
        )}
        <Button
          $primary
          style={{height: 36}}
          disabled={!ready}
          // the select would otherwise swallow the first click
          onMouseDown={(e) => e.preventDefault()}
          onClick={add}
        >
          {t('Add')}
        </Button>
      </Bar>
    </>
  );
};

export const MacroEditor: FC<{
  macroIndex: number;
  name: string | undefined;
  // what the keyboard has
  saved: RawKeycodeSequence;
  // unsaved changes to this macro, kept by the parent
  draft: RawKeycodeSequence | undefined;
  setDraft: (draft: RawKeycodeSequence | undefined) => void;
  onSave: (sequence: RawKeycodeSequence) => Promise<void>;
  protocol: number;
  isDelaySupported: boolean;
  usage: ReactNode;
}> = ({
  macroIndex,
  name,
  saved,
  draft,
  setDraft,
  onSave,
  protocol,
  isDelaySupported,
  usage,
}) => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const {smartOptimizeEnabled, recordDelaysEnabled} = useAppSelector(
    getMacroEditorSettings,
  );
  const [view, setView] = useState<'steps' | 'script'>('steps');
  const [detailed, setDetailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useKeycodeRecorder(
    isRecording,
    recordDelaysEnabled && isDelaySupported,
  );
  const enteredFullscreen = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const current = draft ?? saved;
  // a recording goes after the steps that are already there
  const sequence = useMemo(
    () => (isRecording ? [...current, ...recording] : current),
    [isRecording, current, recording],
  );
  const steps = useMemo(
    () => getMacroSteps(sequence, detailed),
    [sequence, detailed],
  );
  const holds = useMemo(
    () => getMacroHolds(sequence, steps),
    [sequence, steps],
  );
  const lanes = Math.max(0, ...holds.map((hold) => hold.lane + 1));
  const isStuck = (key: string, row: number) =>
    !isRecording &&
    holds.some(
      (hold) => hold.key === key && hold.to === undefined && hold.from <= row,
    );
  const unreleased = isRecording ? [] : getUnreleasedKeys(sequence);
  const dirty = !!draft;
  const locked = isRecording || saving;

  // Earlier drafts for Undo; undefined is the saved macro
  const [history, setHistory] = useState<(RawKeycodeSequence | undefined)[]>(
    [],
  );
  // Typing in one field is one change to undo, not one for each letter
  const typingIn = useRef<string>();
  const change = (next: RawKeycodeSequence, field?: string) => {
    setError('');
    const merged = mergeConsecutiveWaits(next) as RawKeycodeSequence;
    if (isSameSequence(merged, current)) return;
    if (!field || field !== typingIn.current) {
      setHistory((old) => [...old, draft]);
    }
    typingIn.current = field;
    setDraft(isSameSequence(merged, saved) ? undefined : merged);
  };
  const undo = () => {
    typingIn.current = undefined;
    setDraft(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };
  const forgetHistory = () => {
    typingIn.current = undefined;
    setHistory([]);
  };

  const scrollToEnd = () =>
    requestAnimationFrame(() =>
      bodyRef.current?.scrollTo({top: bodyRef.current.scrollHeight}),
    );

  // Fullscreen lets Chrome hand over shortcuts
  // the system would otherwise take, such as Cmd+Tab
  const startRecording = async () => {
    setError('');
    setAdding(false);
    setConfirmClear(false);
    (document.activeElement as HTMLElement | null)?.blur();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        enteredFullscreen.current = true;
      }
      await navigator.keyboard?.lock();
    } catch (e) {
      // not allowed: ordinary keys can still be recorded
    }
    setRecording([]);
    setIsRecording(true);
  };

  const stopRecording = (withEscape = false) => {
    setIsRecording(false);
    navigator.keyboard?.unlock();
    // Holding Esc leaves fullscreen: that press isn't part of the macro
    const last = recording[recording.length - 1];
    const recorded =
      withEscape && last?.[0] === Action.Down && last[1] === 'KC_ESC'
        ? recording.slice(0, -1)
        : recording;
    if (recorded.length) {
      change([
        ...current,
        ...(smartOptimizeEnabled ? optimize(recorded) : trimLastWait(recorded)),
      ]);
    }
    if (enteredFullscreen.current && document.fullscreenElement) {
      document.exitFullscreen();
    }
    enteredFullscreen.current = false;
  };

  const stopRef = useRef(stopRecording);
  stopRef.current = stopRecording;
  useEffect(() => {
    if (!isRecording) return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) stopRef.current(true);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      navigator.keyboard?.unlock();
    };
  }, [isRecording]);

  // Another macro was picked while recording
  useEffect(
    () => () => {
      if (enteredFullscreen.current && document.fullscreenElement) {
        document.exitFullscreen();
      }
    },
    [],
  );

  useEffect(() => {
    if (isRecording) scrollToEnd();
  }, [recording, isRecording]);

  const save = async (next: RawKeycodeSequence) => {
    setSaving(true);
    setError('');
    try {
      await onSave(next);
      forgetHistory();
    } catch (e) {
      setError(
        /exceeds buffer size/.test(String(e))
          ? t('Not enough macro space on the keyboard. Shorten a macro first.')
          : t('Could not save the macro to the keyboard. Please try again.'),
      );
    } finally {
      setSaving(false);
    }
  };

  // Script view: valid text becomes the draft as it is typed, so both views
  // show the same macro
  const savedScript = useMemo(() => sequenceToExpression(saved), [saved]);
  const {script: initialScript, draft: initialDraft} = useMemo(
    () => ({script: sequenceToExpression(current), draft}),
    // only when the view opens: after that the text field is in charge
    [view, saved],
  );
  const parseScript = (script: string) =>
    optimizedSequenceToRawSequence(expressionToSequence(script));
  const onScriptChange = (script: string) => {
    if (script === initialScript.trimEnd()) {
      // not edited (yet), or edited back
      setDraft(initialDraft);
      return;
    }
    if (getMacroValidator(protocol)(script).isValid) {
      change(parseScript(script), 'script');
    }
  };

  const countText =
    steps.length === 1
      ? t('1 step')
      : t('{{steps}} steps', {steps: steps.length});

  const renderKey = (key: string, row: number, i = 0) => {
    const stuck = isStuck(key, row);
    return (
      <Key
        key={i}
        $stuck={stuck}
        title={stuck ? t('This key is never released') : undefined}
      >
        {getMacroKeyLabel(key)}
      </Key>
    );
  };

  const renderStep = (step: MacroStep, row: number) => {
    switch (step.type) {
      case 'press':
        return step.keys.map((key, i) => renderKey(key, row, i));
      case 'down':
      case 'up':
        return renderKey(step.key, row);
      case 'wait':
        return (
          <WaitInput
            ms={step.ms}
            disabled={locked}
            onChange={(ms) =>
              change(replaceStep(sequence, step, [[Action.Delay, ms]]))
            }
          />
        );
      case 'text':
        // a field would drop line breaks, so text with any stays read-only
        return /[^ -~]/.test(step.text) ? (
          <span style={{whiteSpace: 'pre-wrap'}}>{step.text}</span>
        ) : (
          <TextField
            value={step.text}
            disabled={locked}
            aria-label={t('Text to type')}
            onChange={(e) =>
              change(
                replaceStep(sequence, step, [
                  [Action.CharacterStream, toPrintable(e.target.value)],
                ]),
                `text ${step.start}`,
              )
            }
          />
        );
    }
  };

  // Key down and key up get the color of the line that joins them
  const tileColor = (step: MacroStep, row: number) => {
    const hold =
      step.type === 'down' || step.type === 'up'
        ? holds.find(
            ({key, from, to}) =>
              key === step.key &&
              from <= row &&
              (to === undefined || to >= row),
          )
        : undefined;
    return hold ? holdColor(hold, !isRecording) : COLORS[step.type];
  };

  const labels: Record<MacroStep['type'], string> = {
    press: t('Press'),
    down: t('Key down'),
    up: t('Key up'),
    wait: t('Wait'),
    text: t('Type'),
  };

  return (
    <Editor>
      <Header>
        <Tile $empty={!saved.length}>M{macroIndex}</Tile>
        {name && <Title title={name}>{name}</Title>}
        <Muted>{sequence.length ? countText : t('Empty')}</Muted>
        <Spacer />
        {/* the script view has its own Save, which checks the text first */}
        {history.length > 0 && view !== 'script' && !isRecording && (
          <ToolButton
            disabled={saving}
            title={t('Undo')}
            aria-label={t('Undo')}
            onClick={undo}
          >
            <FontAwesomeIcon icon={faUndo} />
          </ToolButton>
        )}
        {view === 'script' ? null : dirty && !isRecording ? (
          <>
            <Button
              disabled={saving}
              onClick={() => {
                setDraft(undefined);
                forgetHistory();
              }}
            >
              {t('Discard')}
            </Button>
            <Button $primary disabled={saving} onClick={() => save(current)}>
              {saving ? t('Saving...') : t('Save macro')}
            </Button>
          </>
        ) : confirmClear ? (
          <>
            <Muted>{t('Clear this macro?')}</Muted>
            <Button
              $danger
              disabled={saving}
              onClick={() => save([]).then(() => setConfirmClear(false))}
            >
              {t('Clear')}
            </Button>
            <Button disabled={saving} onClick={() => setConfirmClear(false)}>
              {t('Cancel')}
            </Button>
          </>
        ) : (
          !!saved.length &&
          !isRecording && (
            <ToolButton
              data-danger
              title={t('Clear macro')}
              aria-label={t('Clear macro')}
              onClick={() => setConfirmClear(true)}
            >
              <FontAwesomeIcon icon={faTrash} />
            </ToolButton>
          )
        )}
        <Segments role="group" aria-label={t('View')}>
          <Segment
            $on={view === 'steps' && !detailed}
            aria-pressed={view === 'steps' && !detailed}
            disabled={isRecording && view === 'script'}
            title={t('One row per shortcut')}
            onClick={() => {
              setView('steps');
              setDetailed(false);
            }}
          >
            {t('Steps')}
          </Segment>
          <Segment
            $on={view === 'steps' && detailed}
            aria-pressed={view === 'steps' && detailed}
            title={t('One row for every key down and key up')}
            onClick={() => {
              setView('steps');
              setDetailed(true);
            }}
          >
            {t('Key down/up')}
          </Segment>
          <Segment
            $on={view === 'script'}
            aria-pressed={view === 'script'}
            disabled={isRecording}
            title={t('Edit the macro as text')}
            onClick={() => setView('script')}
          >
            {t('Script')}
          </Segment>
        </Segments>
      </Header>

      {error && (
        <Notice role="alert">
          <FontAwesomeIcon icon={faTriangleExclamation} />
          <span>{error}</span>
        </Notice>
      )}
      {unreleased.length > 0 && (
        <Notice>
          <FontAwesomeIcon icon={faTriangleExclamation} />
          <span>
            {t('{{keys}} is pressed but never released, so it stays held.', {
              keys: unreleased.map(getMacroKeyLabel).join(' + '),
            })}
          </span>
          {view === 'steps' && (
            <Button
              disabled={locked}
              onClick={() => change(releaseHeldKeys(sequence))}
            >
              {t('Release it')}
            </Button>
          )}
        </Notice>
      )}

      {view === 'script' ? (
        <ScriptBody>
          <ScriptMode
            key={savedScript}
            macro={savedScript}
            initialValue={initialScript}
            macroIndex={macroIndex}
            protocol={protocol}
            isDelaySupported={isDelaySupported}
            setUnsavedMacro={onScriptChange}
            saveMacros={(script) => save(parseScript(script))}
          />
        </ScriptBody>
      ) : (
        <>
          <Body ref={bodyRef}>
            {steps.map((step, i) => (
              <Row
                key={i}
                style={{paddingLeft: lanes ? lanes * LANE_WIDTH + 4 : 0}}
              >
                {holds
                  .filter(
                    ({from, to}) => from <= i && (to === undefined || to >= i),
                  )
                  .map((hold) => (
                    <HoldLine
                      key={`${hold.key} ${hold.from}`}
                      aria-hidden
                      $first={hold.from === i}
                      $last={hold.to === i}
                      style={{
                        left: hold.lane * LANE_WIDTH + 4,
                        color: holdColor(hold, !isRecording),
                      }}
                    />
                  ))}
                <StepIcon style={{background: tileColor(step, i)}}>
                  <FontAwesomeIcon icon={ICONS[step.type]} />
                </StepIcon>
                <StepLabel>{labels[step.type]}</StepLabel>
                <StepContent>{renderStep(step, i)}</StepContent>
                {!isRecording && (
                  <Tools>
                    <ToolButton
                      disabled={locked || i === 0}
                      title={t('Move up')}
                      aria-label={t('Move up')}
                      onClick={() =>
                        change(swapSteps(sequence, steps[i - 1], step))
                      }
                    >
                      <FontAwesomeIcon icon={faChevronUp} />
                    </ToolButton>
                    <ToolButton
                      disabled={locked || i === steps.length - 1}
                      title={t('Move down')}
                      aria-label={t('Move down')}
                      onClick={() =>
                        change(swapSteps(sequence, step, steps[i + 1]))
                      }
                    >
                      <FontAwesomeIcon icon={faChevronDown} />
                    </ToolButton>
                    <ToolButton
                      data-danger
                      disabled={locked}
                      title={t('Delete step')}
                      aria-label={t('Delete step')}
                      onClick={() => change(removeStep(sequence, step))}
                    >
                      <FontAwesomeIcon icon={faTrash} />
                    </ToolButton>
                  </Tools>
                )}
              </Row>
            ))}
            {!steps.length && (
              <Empty>
                {isRecording
                  ? t('Recording. Press the keys you want in this macro.')
                  : t('Nothing here yet. Add a step or record your keys.')}
              </Empty>
            )}
          </Body>
          {adding && !isRecording ? (
            <AddStep
              isDelaySupported={isDelaySupported}
              onAdd={(items) => {
                change([...sequence, ...items]);
                scrollToEnd();
              }}
              onClose={() => setAdding(false)}
            />
          ) : (
            <Footer>
              {isRecording ? (
                <>
                  <Button $danger onClick={() => stopRecording()}>
                    <FontAwesomeIcon icon={faSquare} />
                    {t('Stop recording')}
                  </Button>
                  <Muted>{t('New keys are added to the end.')}</Muted>
                </>
              ) : (
                <>
                  <Button disabled={locked} onClick={() => setAdding(true)}>
                    <FontAwesomeIcon icon={faPlus} />
                    {t('Add step')}
                  </Button>
                  <Button
                    disabled={locked}
                    title={t('Record in fullscreen, added to the end')}
                    onClick={startRecording}
                  >
                    <FontAwesomeIcon icon={faCircle} color="#e53935" />
                    {t('Record')}
                  </Button>
                  <Check
                    title={
                      isDelaySupported
                        ? t('Also record the time between keys')
                        : t('Upgrade firmware to use delays')
                    }
                  >
                    <input
                      type="checkbox"
                      disabled={!isDelaySupported}
                      checked={recordDelaysEnabled && isDelaySupported}
                      onChange={() =>
                        dispatch(
                          setMacroEditorSettings({
                            recordDelaysEnabled: !recordDelaysEnabled,
                          }),
                        )
                      }
                    />
                    {t('Timing')}
                  </Check>
                  <Check
                    title={t(
                      'Turn recorded letters into text, which takes less space',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={smartOptimizeEnabled}
                      onChange={() =>
                        dispatch(
                          setMacroEditorSettings({
                            smartOptimizeEnabled: !smartOptimizeEnabled,
                          }),
                        )
                      }
                    />
                    {t('Tidy up')}
                  </Check>
                  <Spacer />
                  <Muted>{usage}</Muted>
                </>
              )}
            </Footer>
          )}
        </>
      )}
    </Editor>
  );
};
