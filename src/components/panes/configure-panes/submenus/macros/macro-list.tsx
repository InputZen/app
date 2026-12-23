import {
  FC,
  KeyboardEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styled, {css} from 'styled-components';
import {useTranslation} from 'react-i18next';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {faCheck, faPen} from '@fortawesome/free-solid-svg-icons';
import {SubmenuOverflowCell} from '../../../grid';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getAST, getMacroCount} from 'src/store/macrosSlice';
import {
  getViaExtraCaps,
  getViaExtraLayersPending,
  getViaExtraMacroNames,
  renameMacro,
} from 'src/store/viaExtraSlice';
import {getMacroSteps} from 'src/utils/macro-api/macro-steps';
import {sanitizeName} from 'src/utils/via-extra';

// All macros at once, without a scroll bar: the list measures the pane and
// picks the number of columns and the row height that fit. Tall windows get
// two-line rows with the step count, short ones get a single line.

const GAP = 4;
const PADDING = 12;
const HEADER_HEIGHT = 26;
// kept free for the macro editor on the right
const EDITOR_MIN_WIDTH = 540;

type Layout = {
  columns: number;
  rows: number;
  rowHeight: number;
  columnWidth: number;
  twoLines: boolean;
};

const ROOMY = {min: 40, max: 46, columnWidth: 172, twoLines: true};
const COMPACT = {min: 24, max: 34, columnWidth: 160, twoLines: false};

const listWidth = (columns: number, columnWidth: number) =>
  columns * columnWidth + (columns - 1) * GAP + 2 * PADDING;

export const getMacroListLayout = (
  count: number,
  paneWidth: number,
  paneHeight: number,
): Layout => {
  const height = paneHeight - 2 * PADDING - HEADER_HEIGHT;
  const fit = (
    {min, max, columnWidth, twoLines}: typeof ROOMY,
    maxWidth: number,
    force?: boolean,
  ): Layout | null => {
    const maxRows = Math.max(1, Math.floor((height + GAP) / (min + GAP)));
    let columns = Math.max(1, Math.ceil(count / maxRows));
    if (listWidth(columns, columnWidth) > maxWidth) {
      if (!force) return null;
      // tiny window: as many columns as fit, and the pane scrolls after all
      while (columns > 1 && listWidth(columns, columnWidth) > maxWidth) {
        columns--;
      }
    }
    const rows = Math.max(1, Math.ceil(count / columns));
    const rowHeight = Math.floor((height + GAP) / rows) - GAP;
    return {
      columns,
      rows,
      columnWidth,
      twoLines,
      rowHeight: Math.min(max, Math.max(min, rowHeight)),
    };
  };
  return (
    fit(ROOMY, paneWidth * 0.45) ??
    fit(COMPACT, paneWidth - EDITOR_MIN_WIDTH, true)!
  );
};

// Shared by the macro list and the macro editor
export const macroColors = css`
  --macro_name: #e4dddb;
  --macro_muted: #978d8b;
  --macro_row: rgba(255, 255, 255, 0.05);
  --macro_row-hover: rgba(255, 255, 255, 0.11);
  --macro_row-selected: rgba(255, 255, 255, 0.15);
  --macro_ring: rgba(255, 255, 255, 0.85);
  --macro_glow: 0 0 7px rgba(255, 255, 255, 0.4);
  --macro_tile: #7c3aed;
  --macro_line: rgba(255, 255, 255, 0.2);
  --macro_divider: rgba(255, 255, 255, 0.08);
  --macro_ring-focus: #b9b0ae;
  --macro_tile-empty: rgba(255, 255, 255, 0.16);
  html[data-theme-mode='light'] & {
    --macro_name: #2b2524;
    --macro_muted: #776a67;
    --macro_row: rgba(255, 255, 255, 0.5);
    --macro_row-hover: rgba(255, 255, 255, 0.85);
    --macro_row-selected: #fffbfb;
    --macro_ring: #fff;
    --macro_glow:
      0 0 8px rgba(255, 255, 255, 0.95), 0 1px 6px rgba(70, 50, 45, 0.35);
    --macro_tile-empty: rgba(70, 50, 45, 0.25);
    --macro_line: rgba(70, 50, 45, 0.28);
    --macro_divider: rgba(70, 50, 45, 0.12);
    --macro_ring-focus: #5f5452;
  }
`;

const Cell = styled(SubmenuOverflowCell)`
  box-sizing: border-box;
  padding: ${PADDING}px;
  background: var(--bg_menu);
  ${macroColors}
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  height: ${HEADER_HEIGHT}px;
  padding: 0 4px;
  box-sizing: border-box;
  white-space: nowrap;
  font-size: 13px;
  color: var(--macro_muted);
`;

const Heading = styled.span`
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--macro_name);
`;

const ErrorText = styled.span`
  color: var(--color_error, #e53935);
`;

const List = styled.div`
  display: grid;
  grid-auto-flow: column;
  gap: ${GAP}px;
`;

const PenButton = styled.button`
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  font-size: 10px;
  color: var(--macro_muted);
  background: transparent;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  /* takes no room until it shows, so names can use the full row */
  display: none;
  &:hover:not(:disabled) {
    color: var(--macro_name);
    background: var(--macro_row-hover);
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

const MacroTab = styled.div<{$selected: boolean; $empty: boolean}>`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  box-sizing: border-box;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
  outline: none;
  transition: background 0.12s ease;
  background: ${(p) => (p.$empty ? 'transparent' : 'var(--macro_row)')};
  &:hover {
    background: var(--macro_row-hover);
  }
  &:focus-visible {
    border-color: var(--macro_ring);
  }
  &:hover ${PenButton}, &[aria-selected='true'] ${PenButton} {
    display: inline-block;
  }
  ${(p) =>
    p.$selected &&
    css`
      background: var(--macro_row-selected);
      border-color: var(--macro_ring);
      box-shadow: var(--macro_glow);
      &:hover {
        background: var(--macro_row-selected);
      }
    `}
`;

const Tile = styled.span<{$empty: boolean; $large: boolean}>`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: ${(p) => (p.$large ? 34 : 30)}px;
  height: ${(p) => (p.$large ? 28 : 20)}px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid
    ${(p) => (p.$empty ? 'var(--macro_tile-empty)' : 'transparent')};
  color: ${(p) => (p.$empty ? 'var(--macro_muted)' : '#fff')};
  background: ${(p) => (p.$empty ? 'transparent' : 'var(--macro_tile)')};
`;

const Texts = styled.span`
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
`;

const Name = styled.span<{$default: boolean}>`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 15px;
  font-weight: 400;
  font-style: ${(p) => (p.$default ? 'italic' : 'normal')};
  color: ${(p) => (p.$default ? 'var(--macro_muted)' : 'var(--macro_name)')};
`;

const Steps = styled.span`
  font-size: 12px;
  white-space: nowrap;
  color: var(--macro_muted);
`;

// Same as Enter, for anyone who looks for a button
const SaveName = styled.button`
  flex: none;
  margin-left: -4px;
  width: 20px;
  height: 22px;
  padding: 0;
  font-size: 12px;
  color: #fff;
  background: var(--macro_tile);
  border: none;
  border-radius: 5px;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #8b4df5;
  }
  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`;

const UnsavedDot = styled.span`
  flex: none;
  width: 7px;
  height: 7px;
  margin-left: auto;
  margin-right: 3px;
  border-radius: 50%;
  background: #e08a1e;
`;

const NameInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 22px;
  margin-left: -3px;
  padding: 0 3px;
  box-sizing: border-box;
  font: inherit;
  font-size: 15px;
  color: var(--macro_name);
  background: var(--bg_control);
  border: 1px solid var(--macro_muted);
  border-radius: 4px;
  outline: none;
`;

export const MacroList: FC<{
  selectedMacro: number;
  onSelect: (macro: number) => void;
  // macros with changes that are not on the keyboard yet
  unsaved: number[];
}> = ({selectedMacro, onSelect, unsaved}) => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const ast = useAppSelector(getAST);
  const macroCount = useAppSelector(getMacroCount);
  const caps = useAppSelector(getViaExtraCaps);
  const macroNames = useAppSelector(getViaExtraMacroNames);
  // a name saved now would also save the staged layer changes
  const layersPending = useAppSelector(getViaExtraLayersPending);

  const [editingMacro, setEditingMacro] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // set when Escape is pressed, so the blur that follows does not save
  const cancelled = useRef(false);

  const cellRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [paneSize, setPaneSize] = useState<{width: number; height: number}>();

  // Measures the whole pane (list + editor), not the list: its own width
  // follows from the result
  useLayoutEffect(() => {
    const pane = cellRef.current?.parentElement;
    if (!pane) return;
    const measure = () =>
      setPaneSize({width: pane.clientWidth, height: pane.clientHeight});
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  // Names are stored in the keyboard's EEPROM (via_extra), not in the macro
  // text. Without keyboard support there is no pencil.
  const canName = (idx: number) =>
    !!caps?.hasMacroNames && idx < caps.macroCount;

  const startEdit = (idx: number) => {
    if (!canName(idx) || saving || layersPending) return;
    cancelled.current = false;
    setError('');
    setDraft(macroNames[idx] ?? '');
    setEditingMacro(idx);
  };

  // Saved to the keyboard as soon as editing finishes (Enter or leaving the field)
  const finishEdit = async (idx: number) => {
    if (cancelled.current) {
      cancelled.current = false;
      setEditingMacro(null);
      return;
    }
    const next = draft.trim();
    if (next === (macroNames[idx] ?? '')) {
      setEditingMacro(null);
      return;
    }
    setSaving(true);
    try {
      await dispatch(renameMacro(idx, next));
    } catch (e) {
      setError(
        t('Could not save the macro name to the keyboard. Please try again.'),
      );
    } finally {
      setEditingMacro(null);
      setSaving(false);
    }
  };

  const layout =
    paneSize && getMacroListLayout(macroCount, paneSize.width, paneSize.height);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, idx: number) => {
    if (e.target !== e.currentTarget || !layout) return;
    const step = {
      ArrowUp: -1,
      ArrowDown: 1,
      ArrowLeft: -layout.rows,
      ArrowRight: layout.rows,
    }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = idx + step;
    if (next < 0 || next >= macroCount) return;
    onSelect(next);
    tabRefs.current[next]?.focus();
  };

  const stepCounts = useMemo(
    () => ast.map((sequence) => getMacroSteps(sequence).length),
    [ast],
  );
  const used = ast.filter((sequence) => sequence.length > 0).length;

  return (
    <Cell ref={cellRef}>
      {layout && (
        <div
          style={{
            width: listWidth(layout.columns, layout.columnWidth) - 2 * PADDING,
          }}
        >
          <Header>
            {error ? (
              <ErrorText role="alert">{error}</ErrorText>
            ) : (
              <>
                <Heading>{t('Macros')}</Heading>
                <span>
                  {t('{{used}} of {{total}} used', {used, total: macroCount})}
                </span>
              </>
            )}
          </Header>
          <List
            role="tablist"
            aria-label={t('Macros')}
            style={{
              gridTemplateRows: `repeat(${layout.rows}, ${layout.rowHeight}px)`,
              gridTemplateColumns: `repeat(${layout.columns}, ${layout.columnWidth}px)`,
            }}
          >
            {Array.from({length: macroCount}, (_, idx) => {
              const steps = stepCounts[idx] ?? 0;
              const name = macroNames[idx];
              const empty = !steps && !name;
              const selected = selectedMacro === idx;
              const stepsText = !steps
                ? t('Empty')
                : steps === 1
                  ? t('1 step')
                  : t('{{steps}} steps', {steps});
              return (
                <MacroTab
                  key={idx}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  title={`${name || `M${idx}`}: ${stepsText}${
                    unsaved.includes(idx) ? `, ${t('not saved yet')}` : ''
                  }`}
                  $selected={selected}
                  $empty={empty}
                  onClick={() => onSelect(idx)}
                  onDoubleClick={() => editingMacro !== idx && startEdit(idx)}
                  onKeyDown={(e) => onKeyDown(e, idx)}
                >
                  <Tile $empty={!steps} $large={layout.twoLines}>
                    M{idx}
                  </Tile>
                  {editingMacro === idx ? (
                    <>
                      <NameInput
                        autoFocus
                        value={draft}
                        maxLength={caps!.macroNameLen}
                        disabled={saving}
                        placeholder={t('Name')}
                        onChange={(e) => setDraft(sanitizeName(e.target.value))}
                        onBlur={() => finishEdit(idx)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                          if (e.key === 'Escape') {
                            cancelled.current = true;
                            e.currentTarget.blur();
                          }
                        }}
                      />
                      <SaveName
                        disabled={saving}
                        title={t('Save name')}
                        aria-label={t('Save name')}
                        // keeps the focus in the field: leaving it saves too
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          // leaving the field is what saves
                          (
                            document.activeElement as HTMLElement | null
                          )?.blur();
                        }}
                      >
                        <FontAwesomeIcon icon={faCheck} />
                      </SaveName>
                    </>
                  ) : (
                    <>
                      {!empty && (
                        <Texts>
                          <Name $default={!name}>{name || t('No name')}</Name>
                          {layout.twoLines && <Steps>{stepsText}</Steps>}
                        </Texts>
                      )}
                      {canName(idx) && (
                        <PenButton
                          title={
                            layersPending
                              ? t('Save or cancel the layer changes first.')
                              : t('Edit macro name')
                          }
                          aria-label={t('Edit macro name')}
                          disabled={saving || layersPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(idx);
                            startEdit(idx);
                          }}
                        >
                          <FontAwesomeIcon icon={faPen} />
                        </PenButton>
                      )}
                      {unsaved.includes(idx) && <UnsavedDot />}
                    </>
                  )}
                </MacroTab>
              );
            })}
          </List>
        </div>
      )}
    </Cell>
  );
};
