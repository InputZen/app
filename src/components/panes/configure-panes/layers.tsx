import {FC, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';
import {useTranslation} from 'react-i18next';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {
  faArrowsRotate,
  faPen,
  faPlus,
  faTrash,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import {title, component} from '../../icons/layers';
import {ControlRow, Detail, Label, SpanOverflowCell} from '../grid';
import {CenterPane} from '../pane';
import {AccentButton} from '../../inputs/accent-button';
import TextInput from '../../inputs/text-input';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedConnectedDevice} from 'src/store/devicesSlice';
import {getNumberOfLayers} from 'src/store/keymapSlice';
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
import {isBuiltinLayerName, sanitizeName} from 'src/utils/via-extra';
import {
  VIA_EXTRA_ICON_GROUPS,
  viaExtraIconUrl,
} from 'src/utils/via-extra-icons';
import {loadLayerNames, saveLayerNames} from 'src/utils/layer-names';
import {ErrorMessage} from '../../styled';

const LayersPane = styled(CenterPane)`
  height: 100%;
  background: var(--color_dark_grey);
`;

const Container = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0 12px;
`;

// Narrower than the shared 960px rows used by the other sections
const NarrowRow = styled(ControlRow)`
  max-width: 540px;
`;

const LayerNumber = styled.span`
  display: inline-block;
  min-width: 26px;
  color: var(--color_label-highlighted);
  font-variant-numeric: tabular-nums;
`;

const DefaultName = styled.span`
  font-style: italic;
`;

// A name the user changed: white, like the layer number
const CustomName = styled.span`
  color: var(--color_label-highlighted);
`;

// Row content as fixed columns: number | icon | name | active badge.
// The name and badge columns have a fixed width, so the badge stays in the
// same vertical place on every row when the active layer changes.
const RowContent = styled.span`
  display: flex;
  align-items: center;
`;

const NameCell = styled.span`
  display: flex;
  align-items: center;
  width: 176px;
  white-space: nowrap;
  overflow: hidden;
`;

const ActiveSlot = styled.span`
  display: flex;
  align-items: center;
  width: 64px;
  margin-left: 6px;
`;

const ActiveBadge = styled.span`
  display: inline-block;
  padding: 0 7px;
  font-size: 13px;
  line-height: 18px;
  vertical-align: middle;
  color: var(--color_accent-text);
  border: 1px solid var(--border_color_accent);
  border-radius: 10px;
`;

// Fixed columns: edit name | edit icon | restore default | remove, so each
// button sits in the same place on every row (the remove slot stays empty on layer 0)
const Buttons = styled(Detail)`
  display: grid;
  grid-template-columns: 32px 84px 32px 32px;
  column-gap: 6px;
  align-items: center;
`;

// Save and cancel while the name is edited: use the whole width
const EditingButtons = styled.span`
  grid-column: 1 / -1;
  display: flex;
  column-gap: 6px;
`;

const NameInput = styled(TextInput)`
  margin-bottom: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 0.25rem 0.4rem;
`;

// Smaller than the default 100px-wide accent button
const CompactButton = styled(AccentButton)`
  min-width: 0;
  height: 32px;
  line-height: 30px;
  padding: 0 10px;
  font-size: 16px;
`;

// Right of the remove button, outside the row, on the same line
const RemoveBox = styled.span`
  position: absolute;
  left: 100%;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 10px;
  padding: 0 8px;
  white-space: nowrap;
  font-size: 16px;
  line-height: 40px;
  color: var(--color_label-highlighted);
  border: 1px solid var(--border_color_accent);
  border-radius: 4px;
`;

const FullWidthButton = styled(CompactButton)`
  width: 100%;
`;

const SquareButton = styled(CompactButton)`
  width: 32px;
  padding: 0;
`;

// The 22x22 icons have a white background, so they sit on a white tile
const IconTile = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-right: 8px;
  vertical-align: middle;
  background: #fff;
  border-radius: 5px;
`;

const iconUrl = (icon: number) => viaExtraIconUrl(icon);

const PopoverAnchor = styled.span`
  position: relative;
  display: inline-flex;
`;

// Floating panel under the "Edit icon" button, in the style of the color picker
const IconPanel = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  box-sizing: border-box;
  width: 492px; /* 12 icons of 34px, gaps, padding, border and the scrollbar */
  max-height: 420px;
  overflow-y: auto;
  padding: 6px;
  line-height: normal;
  background: var(--bg_menu);
  border: 4px solid var(--border_color_cell);
  box-shadow: rgba(0, 0, 0, 0.3) 0 4px 12px;
`;

// One group of icons: the space above separates it from the previous group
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

type LayerRowProps = {
  index: number;
  name: string | undefined;
  maxLength: number;
  // true when the name is stored on the keyboard (printable ASCII only)
  onKeyboard: boolean;
  editable: boolean;
  active: boolean;
  // set when the keyboard stores icons: current icon and how many exist
  icon: number | undefined;
  iconCount: number;
  onRename: (name: string) => Promise<void> | void;
  onChangeIcon: (icon: number) => Promise<void>;
  // restore the built-in name and the default icon
  onReset: () => Promise<void>;
  // set when layers can be removed (not for layer 0)
  onRemove?: () => void;
  // the remove button was clicked: show the warning with Remove / Cancel
  confirmRemove: boolean;
  onConfirmRemove: () => void;
  onCancelRemove: () => void;
  // the icon panel of this row is open; only one row has it open at a time
  picking: boolean;
  onPickingChange: (open: boolean) => void;
};

const LayerRow: FC<LayerRowProps> = ({
  index,
  name,
  maxLength,
  onKeyboard,
  editable,
  active,
  icon,
  iconCount,
  onRename,
  onChangeIcon,
  onReset,
  onRemove,
  confirmRemove,
  onConfirmRemove,
  onCancelRemove,
  picking,
  onPickingChange,
}) => {
  const {t} = useTranslation();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState('');
  const pickerRef = useRef<HTMLSpanElement>(null);

  // Close the icon panel on an outside click or Escape, like the color picker
  useEffect(() => {
    if (!picking) {
      return;
    }
    const onMouseDown = (e: MouseEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) {
        onPickingChange(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onPickingChange(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [picking, onPickingChange]);

  const startEdit = () => {
    onPickingChange(false);
    setDraft(name ?? '');
    setEditing(true);
  };
  const commit = async () => {
    const next = draft.trim();
    if (next === (name ?? '')) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onRename(next);
      setEditing(false);
    } catch (e) {
      // the screen shows the error; stay in edit mode so nothing is lost
    } finally {
      setSaving(false);
    }
  };
  const pickIcon = async (next: number) => {
    setSaving(true);
    try {
      await onChangeIcon(next);
      onPickingChange(false);
    } catch (e) {
      // the screen shows the error; keep the panel open
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    try {
      await onReset();
      onPickingChange(false);
    } catch (e) {
      // the screen shows the error
    } finally {
      setSaving(false);
    }
  };

  const iconsDisabled = icon === undefined || !editable;
  // keyboard names: custom unless it equals the built-in name of this layer
  const isCustomName = onKeyboard
    ? !isBuiltinLayerName(name, index)
    : !!name;

  return (
    <NarrowRow>
      <Label>
        <RowContent>
          <LayerNumber>{index}</LayerNumber>
          {icon !== undefined && icon > 0 && (
            <IconTile>
              <img src={iconUrl(icon)} width={22} height={22} alt="" />
            </IconTile>
          )}
          <NameCell>
            {editing ? (
              <NameInput
                autoFocus
                value={draft}
                maxLength={maxLength}
                disabled={saving}
                placeholder={
                  onKeyboard ? t('Built-in name') : `${t('Layer')} ${index}`
                }
                onChange={(e) =>
                  setDraft(
                    onKeyboard ? sanitizeName(e.target.value) : e.target.value,
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commit();
                  if (e.key === 'Escape') setEditing(false);
                }}
              />
            ) : name ? (
              isCustomName ? (
                <CustomName>{name}</CustomName>
              ) : (
                name
              )
            ) : (
              <DefaultName>{`${t('Layer')} ${index}`}</DefaultName>
            )}
          </NameCell>
          <ActiveSlot>
            {active && <ActiveBadge>{t('Active')}</ActiveBadge>}
          </ActiveSlot>
        </RowContent>
      </Label>
      <Buttons>
        {editing ? (
          <EditingButtons>
            <CompactButton disabled={saving} onClick={commit}>
              {t('Save')}
            </CompactButton>
            <SquareButton
              disabled={saving}
              title={t('Cancel')}
              onClick={() => setEditing(false)}
            >
              <FontAwesomeIcon icon={faXmark} />
            </SquareButton>
          </EditingButtons>
        ) : (
          <>
            <SquareButton
              disabled={!editable}
              title={t('Edit name')}
              onClick={startEdit}
            >
              <FontAwesomeIcon icon={faPen} />
            </SquareButton>
            <PopoverAnchor ref={pickerRef}>
              <FullWidthButton
                disabled={iconsDisabled}
                title={
                  icon === undefined
                    ? t('This keyboard does not store layer icons')
                    : undefined
                }
                onClick={() => onPickingChange(!picking)}
              >
                {t('Edit icon')}
              </FullWidthButton>
              {picking && !iconsDisabled && (
                <IconPanel>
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
                              onClick={() => pickIcon(i.id)}
                            >
                              <img
                                src={iconUrl(i.id)}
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
                </IconPanel>
              )}
            </PopoverAnchor>
            <SquareButton
              disabled={!editable || saving}
              title={t('Restore default')}
              onClick={reset}
            >
              <FontAwesomeIcon icon={faArrowsRotate} />
            </SquareButton>
            {onRemove ? (
              <SquareButton
                disabled={saving}
                title={t('Remove layer')}
                onClick={onRemove}
              >
                <FontAwesomeIcon icon={faTrash} />
              </SquareButton>
            ) : (
              <span />
            )}
          </>
        )}
      </Buttons>
      {confirmRemove && (
        <RemoveBox>
          {t('Layers above move down; layer keys are not renumbered')}
          <CompactButton onClick={onConfirmRemove}>{t('Remove')}</CompactButton>
          <CompactButton onClick={onCancelRemove}>{t('Cancel')}</CompactButton>
        </RemoveBox>
      )}
    </NarrowRow>
  );
};

// Save and Cancel for unsaved layer changes: no frame, centered
const PendingButtons = styled.div`
  display: flex;
  justify-content: center;
  gap: 6px;
  margin: 6px 0;
`;

const PendingNote = styled.div`
  margin-top: 10px;
  font-size: 14px;
  color: var(--color_label);
`;

export const Pane: FC = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const device = useAppSelector(getSelectedConnectedDevice);
  const numberOfLayers = useAppSelector(getNumberOfLayers);
  const viaExtraCaps = useAppSelector(getViaExtraCaps);
  const keyboardNames = useAppSelector(getViaExtraLayerNames);
  const keyboardIcons = useAppSelector(getViaExtraLayerIcons);
  const activeLayer = useAppSelector(getViaExtraActiveLayer);
  const layersPending = useAppSelector(getViaExtraLayersPending);
  const canEditLayers = !!viaExtraCaps?.hasLayerEditing;
  const [removing, setRemoving] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // layer whose icon panel is open: only one panel at a time
  const [pickingLayer, setPickingLayer] = useState<number | null>(null);
  const vendorProductId = device?.vendorProductId;
  const namesOnKeyboard = !!viaExtraCaps?.hasNames;
  const iconsOnKeyboard = !!viaExtraCaps?.hasIcons;
  const [error, setError] = useState('');

  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    setNames(
      vendorProductId === undefined ? {} : loadLayerNames(vendorProductId),
    );
  }, [vendorProductId]);

  const rename = async (index: number, name: string) => {
    setError('');
    if (namesOnKeyboard) {
      try {
        await dispatch(renameLayer(index, name));
      } catch (e) {
        setError(
          t('Could not save the name to the keyboard. Please try again.'),
        );
        throw e;
      }
      return;
    }
    if (vendorProductId === undefined) return;
    const next = {...names};
    if (name) next[index] = name;
    else delete next[index];
    setNames(next);
    saveLayerNames(vendorProductId, next);
  };

  const changeIcon = async (index: number, icon: number) => {
    setError('');
    try {
      await dispatch(changeLayerIcon(index, icon));
    } catch (e) {
      setError(t('Could not save the icon to the keyboard. Please try again.'));
      throw e;
    }
  };

  // Runs a layer editing call; the screen shows the error, never throws
  const runLayerEdit = async (action: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(t('Could not change the layers on the keyboard. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async (index: number) => {
    setRemoving(null);
    await runLayerEdit(() => dispatch(removeLayer(index)));
  };

  const reset = async (index: number) => {
    setError('');
    if (!viaExtraCaps) {
      // browser-only names: just forget the custom name
      await rename(index, '');
      return;
    }
    try {
      await dispatch(resetLayer(index));
    } catch (e) {
      setError(t('Could not restore the defaults on the keyboard. Please try again.'));
      throw e;
    }
  };

  return (
    <SpanOverflowCell>
      <LayersPane>
        <Container>
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          {numberOfLayers === 0 ? (
            <NarrowRow>
              <Label>{t('No layers found on this keyboard.')}</Label>
            </NarrowRow>
          ) : (
            new Array(numberOfLayers)
              .fill(0)
              .map((_, idx) => (
                <LayerRow
                  key={idx}
                  index={idx}
                  name={namesOnKeyboard ? keyboardNames[idx] : names[idx]}
                  maxLength={namesOnKeyboard ? viaExtraCaps!.nameLen : 32}
                  onKeyboard={namesOnKeyboard}
                  // while layer changes are staged, a name or icon change would save them too
                  editable={
                    !viaExtraCaps ||
                    (idx < viaExtraCaps.layerCount && !layersPending)
                  }
                  active={activeLayer === idx}
                  icon={iconsOnKeyboard ? keyboardIcons[idx] : undefined}
                  iconCount={viaExtraCaps?.iconCount ?? 0}
                  onRename={(name) => rename(idx, name)}
                  onChangeIcon={(icon) => changeIcon(idx, icon)}
                  onReset={() => reset(idx)}
                  onRemove={
                    canEditLayers && idx > 0 && numberOfLayers > 1 && !busy
                      ? () => setRemoving(idx)
                      : undefined
                  }
                  confirmRemove={removing === idx}
                  onConfirmRemove={() => confirmRemove(idx)}
                  onCancelRemove={() => setRemoving(null)}
                  picking={pickingLayer === idx}
                  onPickingChange={(open) => setPickingLayer(open ? idx : null)}
                />
              ))
          )}
          {canEditLayers && numberOfLayers < viaExtraCaps!.layerMax && (
            <NarrowRow
              style={{
                justifyContent: 'center',
                borderBottom: 'none',
                marginTop: 14,
              }}
            >
              <CompactButton
                disabled={busy}
                title={t('Add layer')}
                onClick={() => runLayerEdit(() => dispatch(addLayer()))}
              >
                <FontAwesomeIcon icon={faPlus} /> {t('Add layer')}
              </CompactButton>
            </NarrowRow>
          )}
          {canEditLayers && layersPending && (
            <>
              <PendingNote>
                {t('Save or cancel the layer changes before changing names or icons.')}
              </PendingNote>
              <PendingButtons>
                <CompactButton
                  disabled={busy}
                  onClick={() => runLayerEdit(() => dispatch(saveLayerChanges()))}
                >
                  {t('Save')}
                </CompactButton>
                <CompactButton
                  disabled={busy}
                  onClick={() =>
                    runLayerEdit(() => dispatch(cancelLayerChanges()))
                  }
                >
                  {t('Cancel')}
                </CompactButton>
              </PendingButtons>
            </>
          )}
        </Container>
      </LayersPane>
    </SpanOverflowCell>
  );
};

export const Title = title;
export const Icon = component;
