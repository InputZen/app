import {FC, KeyboardEvent, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {getUIScale} from 'src/utils/ui-scale';
import styled, {css} from 'styled-components';
import {useTranslation} from 'react-i18next';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {
  faArrowsRotate,
  faCheck,
  faPen,
  faPlus,
  faTrash,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import {useStore} from 'react-redux';
import {RootState} from 'src/store';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {
  getNumberOfLayers,
  getSelectedLayerIndex,
  setLayer,
} from 'src/store/keymapSlice';
import {
  addLayer,
  cancelLayerChanges,
  changeLayerIcon,
  getViaExtraActiveLayer,
  getViaExtraCaps,
  getViaExtraLayerIcons,
  getViaExtraLayerNames,
  getViaExtraLayersPending,
  removeLayer,
  renameLayer,
  resetLayer,
  saveLayerChanges,
} from 'src/store/viaExtraSlice';
import {sanitizeName} from 'src/utils/via-extra';
import {getSelectedDefinition} from 'src/store/definitionsSlice';
import {isBuildBoxDefinition} from './buildbox-layout';
import {
  VIA_EXTRA_ICON_GROUPS,
  viaExtraIconUrl,
} from 'src/utils/via-extra-icons';

// Same purple as the render's dial ring, underglow and the screen's L number
const PURPLE = '#a855f7';

// BuildBox: the layers as a vertical tab strip left of the 2D render, in place
// of VIA's "LAYER 0 1 2 3" row. Clicking a tab picks the layer to edit; each tab
// also carries the editing tools of the Layers menu (name, icon, restore
// default, remove), and Add layer sits at the bottom like a browser's new tab.
// Uses the same via_extra actions as the Layers menu, so both stay in sync.

const Strip = styled.div`
  position: absolute;
  left: 15px;
  top: 10px;
  width: 290px;
  font-weight: 400;

  /* the tabs sit straight on the canvas, so their colors follow the theme */
  --tabs_text: #fff;
  --tabs_text-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
  --tabs_name: var(--color_label-highlighted);
  --tabs_name-default: var(--color_label);
  --tabs_number: ${PURPLE};
  --tabs_bg: rgba(0, 0, 0, 0.22);
  --tabs_bg-hover: rgba(0, 0, 0, 0.36);
  --tabs_bg-selected: var(--bg_menu);
  --tabs_glow:
    0 0 6px rgba(255, 255, 255, 0.55), 0 0 16px rgba(255, 255, 255, 0.25);
  --tabs_tool: #e6e6e6;
  --tabs_tool-hover: #fff;
  --tabs_tool-bg: rgba(255, 255, 255, 0.14);
  --tabs_tool-bg-hover: rgba(255, 255, 255, 0.28);
  --tabs_add-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
  --tabs_add-bg: rgba(0, 0, 0, 0.14);
  --tabs_add-bg-hover: rgba(0, 0, 0, 0.3);
  --tabs_add-border: rgba(255, 255, 255, 0.85);
  html[data-keycap-theme='KEYGARDEN'] & {
    --tabs_name-default: #a0a0a0;
  }
  html[data-keycap-theme='KEYGARDEN'][data-theme-mode='light'] & {
    --tabs_text: #3b3130;
    --tabs_text-shadow: none;
    --tabs_name: #2b2524;
    --tabs_name-default: #5f5452;
    --tabs_number: #6d28d9;
    --tabs_bg: rgba(255, 255, 255, 0.32);
    --tabs_bg-hover: rgba(255, 255, 255, 0.55);
    --tabs_bg-selected: #fffbfb;
    --tabs_glow:
      0 0 8px rgba(255, 255, 255, 0.95), 0 0 18px rgba(255, 255, 255, 0.7),
      0 2px 6px rgba(70, 50, 45, 0.22);
    --tabs_tool: #4a3f3d;
    --tabs_tool-hover: #1d1b1b;
    --tabs_tool-bg: rgba(70, 50, 45, 0.1);
    --tabs_tool-bg-hover: rgba(70, 50, 45, 0.22);
    --tabs_add-shadow: none;
    --tabs_add-bg: var(--tabs_bg);
    --tabs_add-bg-hover: var(--tabs_bg-hover);
    --tabs_add-border: rgba(70, 50, 45, 0.5);
  }
`;

const Heading = styled.div`
  margin: 0 0 6px 4px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--tabs_text);
  text-shadow: var(--tabs_text-shadow);
`;

const TabList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const Tab = styled.div<{$selected?: boolean}>`
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 6px 0 7px;
  box-sizing: border-box;
  border-radius: 8px;
  cursor: pointer;
  outline: none;
  color: var(--tabs_name);
  border: 1px solid transparent;
  transition: background 0.12s ease;
  background: var(--tabs_bg);
  &:hover {
    background: var(--tabs_bg-hover);
  }
  &:focus-visible {
    border-color: ${PURPLE};
  }
  ${(p) =>
    p.$selected &&
    css`
      background: var(--tabs_bg-selected);
      border-color: rgba(255, 255, 255, 0.85);
      /* white LED glow */
      box-shadow: var(--tabs_glow);
      &:hover {
        background: var(--tabs_bg-selected);
      }
    `}
`;

// The layer icon on its white tile; hovering shows a pencil (it opens the picker)
const IconButton = styled.button`
  position: relative;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  overflow: hidden;
  &:disabled {
    cursor: default;
  }
  img {
    width: 22px;
    height: 22px;
  }
`;

const IconHover = styled.span`
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: #fff;
  background: rgba(124, 58, 237, 0.72);
  opacity: 0;
  transition: opacity 0.12s ease;
  ${IconButton}:hover:not(:disabled) &,
  ${IconButton}:focus-visible & {
    opacity: 1;
  }
`;

// No icon stored (or the keyboard has no icons): the layer number instead
const IconPlaceholder = styled.span`
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: #333;
`;

const NameArea = styled.span`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
`;

const NameText = styled.span<{$default: boolean}>`
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 16px;
  font-style: ${(p) => (p.$default ? 'italic' : 'normal')};
  color: ${(p) =>
    p.$default ? 'var(--tabs_name-default)' : 'var(--tabs_name)'};
`;

// Small borderless icon buttons inside a tab
const TinyButton = styled.button<{$danger?: boolean}>`
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--color_label);
  background: transparent;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  &:hover:not(:disabled) {
    color: ${(p) =>
      p.$danger
        ? 'var(--color_error, #e53935)'
        : 'var(--color_label-highlighted)'};
    background: rgba(255, 255, 255, 0.1);
  }
  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
`;

const PenButton = styled(TinyButton)`
  width: 20px;
  height: 20px;
  font-size: 10px;
  opacity: 0;
  ${Tab}:hover &, ${Tab}[aria-selected='true'] &, &:focus-visible {
    opacity: 1;
  }
  &:disabled {
    opacity: 0;
  }
`;

// Restore default and remove: faint until the tab is hovered or selected
const TabTools = styled.span`
  display: flex;
  align-items: center;
  gap: 3px;
  ${TinyButton} {
    color: var(--tabs_tool);
    background: var(--tabs_tool-bg);
  }
  ${TinyButton}:hover:not(:disabled) {
    color: var(--tabs_tool-hover);
    background: var(--tabs_tool-bg-hover);
  }
  ${TinyButton}[data-danger='true']:hover:not(:disabled) {
    color: #fff;
    background: #c62828;
  }
`;

const LayerNumber = styled.span`
  flex: none;
  min-width: 22px;
  text-align: right;
  font-family: 'Source Code Pro', ui-monospace, monospace;
  font-size: 12px;
  color: var(--tabs_number);
`;

// The layer the keyboard itself is on right now
const ActiveDot = styled.span<{$on: boolean}>`
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${(p) => (p.$on ? '#22c55e' : 'transparent')};
  box-shadow: ${(p) => (p.$on ? '0 0 6px rgba(34, 197, 94, 0.8)' : 'none')};
`;

const NameInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 6px;
  box-sizing: border-box;
  font-size: 15px;
  color: var(--color_label-highlighted);
  background: var(--bg_control);
  border: 1px solid ${PURPLE};
  border-radius: 4px;
  outline: none;
`;

const ConfirmText = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const SmallButton = styled.button`
  flex: none;
  height: 26px;
  padding: 0 9px;
  font-size: 13px;
  border-radius: 4px;
  cursor: pointer;
  color: var(--color_accent-text);
  background: var(--bg_outside-accent, transparent);
  border: 1px solid var(--border_color_accent);
  &:hover:not(:disabled) {
    color: var(--color_inside-accent);
    background: var(--color_accent);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const DangerButton = styled(SmallButton)`
  color: #fff;
  background: #c62828;
  border-color: #c62828;
  &:hover:not(:disabled) {
    color: #fff;
    background: #e53935;
  }
`;

const AddTab = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 12px;
  font-size: 14px;
  color: var(--tabs_text);
  text-shadow: var(--tabs_add-shadow);
  background: var(--tabs_add-bg);
  border: 1.5px dashed var(--tabs_add-border);
  border-radius: 8px;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: var(--tabs_add-bg-hover);
    border-color: var(--tabs_text);
    box-shadow: 0 0 8px rgba(255, 255, 255, 0.35);
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
`;

const PendingBar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 6px 8px;
  font-size: 13px;
  color: var(--color_label-highlighted);
  background: var(--bg_menu);
  border: 1px solid ${PURPLE};
  border-radius: 8px;
  span {
    flex: 1;
  }
`;

const ErrorText = styled.div`
  margin-top: 8px;
  font-size: 13px;
  white-space: normal;
  color: var(--color_error, #e53935);
`;

// Icon picker, floating to the right of the tab (over the render). Drawn at
// page level (portal) so the configure section below can't cover it.
const PANEL_MAX_HEIGHT = 420;
const IconPanel = styled.div`
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
  width: 492px; /* 12 icons of 34px, gaps, padding, border and the scrollbar */
  max-height: ${PANEL_MAX_HEIGHT}px;
  overflow-y: auto;
  padding: 6px;
  line-height: normal;
  cursor: default;
  background: var(--bg_menu);
  border: 4px solid var(--border_color_cell);
  box-shadow: rgba(0, 0, 0, 0.3) 0 4px 12px;
`;

const IconGroup = styled.div`
  &:not(:first-child) {
    margin-top: 10px;
  }
`;

const IconGroupTitle = styled.div`
  margin: 0 2px 5px;
  font-size: 14px;
  color: var(--color_label);
`;

const IconGroupGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(12, 34px);
  gap: 4px;
`;

const PickerButton = styled.button<{$selected: boolean}>`
  width: 34px;
  height: 34px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  border-radius: 5px;
  cursor: pointer;
  border: 2px solid ${(p) => (p.$selected ? '#e53935' : 'transparent')};
  &:hover:not(:disabled) {
    border-color: rgba(229, 57, 53, 0.6);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const stop = (e: {stopPropagation: () => void}) => e.stopPropagation();

type LayerTabProps = {
  index: number;
  name: string | undefined;
  maxLength: number;
  selected: boolean;
  active: boolean;
  editable: boolean;
  icon: number | undefined;
  iconCount: number;
  // false while another layer change is running
  idle: boolean;
  onSelect: () => void;
  onRename: (name: string) => Promise<void>;
  onChangeIcon: (icon: number) => Promise<void>;
  onReset: () => Promise<void>;
  onRemove?: () => Promise<void>;
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  tabRef: (el: HTMLDivElement | null) => void;
};

const LayerTab: FC<LayerTabProps> = ({
  index,
  name,
  maxLength,
  selected,
  active,
  editable,
  icon,
  iconCount,
  idle,
  onSelect,
  onRename,
  onChangeIcon,
  onReset,
  onRemove,
  picking,
  onPickingChange,
  onKeyDown,
  tabRef,
}) => {
  const {t} = useTranslation();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState('');
  const tabEl = useRef<HTMLDivElement | null>(null);
  const panelEl = useRef<HTMLDivElement | null>(null);
  // where the picker goes: right of the tab, kept inside the window
  const [panelPos, setPanelPos] = useState<{left: number; top: number}>();
  // the parent passes a new callback on every render (the layer poll
  // re-renders it), so read it through a ref instead of re-running the effect
  const onPickingChangeRef = useRef(onPickingChange);
  onPickingChangeRef.current = onPickingChange;

  // Close the icon panel on an outside click or Escape
  useEffect(() => {
    if (!picking) {
      return;
    }
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !tabEl.current?.contains(target) &&
        !panelEl.current?.contains(target)
      ) {
        onPickingChangeRef.current(false);
      }
    };
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onPickingChangeRef.current(false);
      }
    };
    const place = () => {
      const rect = tabEl.current?.getBoundingClientRect();
      if (!rect) return;
      const margin = 8;
      const scale = getUIScale();
      setPanelPos({
        left: rect.right / scale + margin,
        top: Math.max(
          margin,
          Math.min(
            rect.top / scale,
            window.innerHeight / scale - PANEL_MAX_HEIGHT - margin,
          ),
        ),
      });
    };
    place();
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onEscape);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onEscape);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [picking]);

  const busy = saving || !idle;

  const run = async (action: () => Promise<void>, after?: () => void) => {
    setSaving(true);
    try {
      await action();
      after?.();
    } catch (e) {
      // the strip shows the error
    } finally {
      setSaving(false);
    }
  };

  // Set once the edit is being applied or cancelled, so the field's blur (a click outside, the
  // field closing) does not apply it again
  const editDone = useRef(false);
  const startEdit = () => {
    onPickingChange(false);
    setConfirming(false);
    setDraft(name ?? '');
    editDone.current = false;
    setEditing(true);
  };
  const cancelEdit = () => {
    editDone.current = true;
    setEditing(false);
  };
  const commit = () => {
    if (editDone.current) return;
    editDone.current = true;
    const next = draft.trim();
    if (next === (name ?? '')) {
      setEditing(false);
      return;
    }
    run(
      () => onRename(next),
      () => setEditing(false),
    ).then(() => {
      // a failed save keeps the field open: let the person try again
      editDone.current = false;
    });
  };

  const iconsAvailable = icon !== undefined && editable;
  const displayName = name || `${t('Layer')} ${index}`;

  return (
    <Tab
      ref={(el) => {
        tabEl.current = el;
        tabRef(el);
      }}
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      $selected={selected}
      title={active ? t('The keyboard is on this layer') : undefined}
      onClick={() => {
        if (!editing && !confirming) onSelect();
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        onKeyDown(e);
      }}
    >
      <IconButton
        disabled={!iconsAvailable || busy}
        title={iconsAvailable ? t('Edit icon') : undefined}
        aria-label={t('Edit icon')}
        onClick={(e) => {
          stop(e);
          setEditing(false);
          setConfirming(false);
          onPickingChange(!picking);
        }}
      >
        {icon !== undefined && icon > 0 ? (
          <img src={viaExtraIconUrl(icon)} alt="" />
        ) : (
          <IconPlaceholder>{index}</IconPlaceholder>
        )}
        {iconsAvailable && (
          <IconHover>
            <FontAwesomeIcon icon={faPen} />
          </IconHover>
        )}
      </IconButton>

      {editing ? (
        <>
          <NameInput
            autoFocus
            value={draft}
            maxLength={maxLength}
            disabled={saving}
            placeholder={t('Built-in name')}
            onClick={stop}
            onChange={(e) => setDraft(sanitizeName(e.target.value))}
            // a click outside the field applies the name, like the check button
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') cancelEdit();
            }}
          />
          <TabTools>
            <TinyButton
              disabled={saving}
              title={t('Save')}
              aria-label={t('Save')}
              // keeps the focus in the field, so its blur does not apply the name first
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                stop(e);
                commit();
              }}
            >
              <FontAwesomeIcon icon={faCheck} />
            </TinyButton>
            <TinyButton
              disabled={saving}
              title={t('Cancel')}
              aria-label={t('Cancel')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                stop(e);
                cancelEdit();
              }}
            >
              <FontAwesomeIcon icon={faXmark} />
            </TinyButton>
          </TabTools>
        </>
      ) : confirming ? (
        <>
          <ConfirmText>{t('Remove layer?')}</ConfirmText>
          <DangerButton
            disabled={busy}
            onClick={(e) => {
              stop(e);
              setConfirming(false);
              onRemove && run(onRemove);
            }}
          >
            {t('Remove')}
          </DangerButton>
          <SmallButton
            onClick={(e) => {
              stop(e);
              setConfirming(false);
            }}
          >
            {t('Cancel')}
          </SmallButton>
        </>
      ) : (
        <>
          <NameArea>
            <NameText $default={!name}>{displayName}</NameText>
            <PenButton
              disabled={!editable || busy}
              title={t('Edit name')}
              aria-label={t('Edit name')}
              onClick={(e) => {
                stop(e);
                startEdit();
              }}
            >
              <FontAwesomeIcon icon={faPen} />
            </PenButton>
          </NameArea>
          <ActiveDot $on={active} />
          <LayerNumber>L{index}</LayerNumber>
          <TabTools>
            <TinyButton
              disabled={!editable || busy}
              title={t('Restore default')}
              aria-label={t('Restore default')}
              onClick={(e) => {
                stop(e);
                onPickingChange(false);
                run(onReset);
              }}
            >
              <FontAwesomeIcon icon={faArrowsRotate} />
            </TinyButton>
            <TinyButton
              $danger
              data-danger="true"
              disabled={!onRemove || busy}
              style={onRemove ? undefined : {visibility: 'hidden'}}
              title={t('Remove layer')}
              aria-label={t('Remove layer')}
              onClick={(e) => {
                stop(e);
                onPickingChange(false);
                setConfirming(true);
              }}
            >
              <FontAwesomeIcon icon={faTrash} />
            </TinyButton>
          </TabTools>
        </>
      )}

      {picking &&
        iconsAvailable &&
        panelPos &&
        createPortal(
          <IconPanel ref={panelEl} style={panelPos} onClick={stop}>
            {VIA_EXTRA_ICON_GROUPS.map((group) => {
              // only icons the keyboard knows (ids 1..iconCount)
              const icons = group.icons.filter((i) => i.id <= iconCount);
              return icons.length === 0 ? null : (
                <IconGroup key={group.label}>
                  <IconGroupTitle>{t(group.label)}</IconGroupTitle>
                  <IconGroupGrid>
                    {icons.map((i) => (
                      <PickerButton
                        key={i.id}
                        $selected={icon === i.id}
                        disabled={saving}
                        title={i.name}
                        onClick={() =>
                          run(
                            () => onChangeIcon(i.id),
                            () => onPickingChange(false),
                          )
                        }
                      >
                        <img
                          src={viaExtraIconUrl(i.id)}
                          width={22}
                          height={22}
                          alt=""
                        />
                      </PickerButton>
                    ))}
                  </IconGroupGrid>
                </IconGroup>
              );
            })}
          </IconPanel>,
          document.body,
        )}
    </Tab>
  );
};

export const BuildBoxLayerTabs: FC = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const numberOfLayers = useAppSelector(getNumberOfLayers);
  const selectedLayer = useAppSelector(getSelectedLayerIndex);
  const activeLayer = useAppSelector(getViaExtraActiveLayer);
  const caps = useAppSelector(getViaExtraCaps);
  const names = useAppSelector(getViaExtraLayerNames);
  const icons = useAppSelector(getViaExtraLayerIcons);
  const pending = useAppSelector(getViaExtraLayersPending);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickingLayer, setPickingLayer] = useState<number | null>(null);
  const tabRefs = useRef<(HTMLDivElement | null)[]>([]);
  const store = useStore<RootState>();

  const canEditLayers = !!caps?.hasLayerEditing;
  const canAdd = canEditLayers && numberOfLayers < (caps?.layerMax ?? 0);

  // Runs one via_extra call; shows `message` if it fails
  const attempt = async (action: () => Promise<void>, message: string) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(message);
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const quietly = (p: Promise<void>) => p.catch(() => undefined);

  const focusTab = (idx: number) => {
    const next = (idx + numberOfLayers) % numberOfLayers;
    dispatch(setLayer(next));
    tabRefs.current[next]?.focus();
  };

  return (
    <Strip>
      <Heading>{t('Layers')}</Heading>
      <TabList role="tablist" aria-orientation="vertical">
        {new Array(numberOfLayers).fill(0).map((_, idx) => (
          <LayerTab
            key={idx}
            index={idx}
            name={names[idx]}
            maxLength={caps?.nameLen ?? 16}
            selected={selectedLayer === idx}
            active={activeLayer === idx}
            editable={!!caps && idx < caps.layerCount}
            icon={caps?.hasIcons ? icons[idx] : undefined}
            iconCount={caps?.iconCount ?? 0}
            idle={!busy}
            onSelect={() => dispatch(setLayer(idx))}
            onRename={(name) =>
              attempt(
                () => dispatch(renameLayer(idx, name)),
                t('Could not save the name to the keyboard. Please try again.'),
              )
            }
            onChangeIcon={(icon) =>
              attempt(
                () => dispatch(changeLayerIcon(idx, icon)),
                t('Could not save the icon to the keyboard. Please try again.'),
              )
            }
            onReset={() =>
              attempt(
                () => dispatch(resetLayer(idx)),
                t(
                  'Could not restore the defaults on the keyboard. Please try again.',
                ),
              )
            }
            onRemove={
              canEditLayers && idx > 0 && numberOfLayers > 1
                ? () =>
                    attempt(
                      () => dispatch(removeLayer(idx)),
                      t(
                        'Could not change the layers on the keyboard. Please try again.',
                      ),
                    )
                : undefined
            }
            picking={pickingLayer === idx}
            onPickingChange={(open) => setPickingLayer(open ? idx : null)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusTab(idx + 1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                focusTab(idx - 1);
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                dispatch(setLayer(idx));
              }
            }}
            tabRef={(el) => {
              tabRefs.current[idx] = el;
            }}
          />
        ))}
        {canAdd && (
          <AddTab
            disabled={busy}
            onClick={async () => {
              try {
                await attempt(
                  () => dispatch(addLayer()),
                  t(
                    'Could not change the layers on the keyboard. Please try again.',
                  ),
                );
              } catch (e) {
                return;
              }
              // open the new layer, ready to map its keys
              const count = getNumberOfLayers(store.getState());
              if (count > 0) dispatch(setLayer(count - 1));
            }}
          >
            <FontAwesomeIcon icon={faPlus} /> {t('Add layer')}
          </AddTab>
        )}
      </TabList>
      {canEditLayers && pending && (
        <PendingBar>
          <span>{t('Unsaved layer changes')}</span>
          <SmallButton
            disabled={busy}
            onClick={() =>
              quietly(
                attempt(
                  () => dispatch(saveLayerChanges()),
                  t(
                    'Could not change the layers on the keyboard. Please try again.',
                  ),
                ),
              )
            }
          >
            {t('Save')}
          </SmallButton>
          <SmallButton
            disabled={busy}
            onClick={() =>
              quietly(
                attempt(
                  () => dispatch(cancelLayerChanges()),
                  t(
                    'Could not change the layers on the keyboard. Please try again.',
                  ),
                ),
              )
            }
          >
            {t('Cancel')}
          </SmallButton>
        </PendingBar>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Strip>
  );
};

// BuildBox with via_extra layer names: the tab strip; anything else keeps
// VIA's "LAYER 0 1 2 3" row (other keyboards' renders are too wide for it)
export const useShowsLayerTabs = () => {
  const definition = useAppSelector(getSelectedDefinition);
  const caps = useAppSelector(getViaExtraCaps);
  return !!definition && isBuildBoxDefinition(definition) && !!caps?.hasNames;
};

export const LayerSelector: FC<{fallback: FC}> = ({fallback: Fallback}) => {
  return useShowsLayerTabs() ? (
    <BuildBoxLayerTabs />
  ) : (
    <Fallback />
  );
};
