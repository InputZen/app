import {FC, useState} from 'react';
import styled from 'styled-components';
import stringify from 'json-stringify-pretty-compact';
import {ErrorMessage, SuccessMessage} from '../../styled';
import {AccentUploadButton} from '../../inputs/accent-upload-button';
import {AccentButton} from '../../inputs/accent-button';
import {ModalBackground, ModalContainer} from '../../inputs/dialog-base';
import {getByteForCode, getCodeForByte} from '../../../utils/key';
import deprecatedKeycodes from '../../../utils/key-to-byte/deprecated-keycodes';
import {title, component} from '../../icons/save';
import {CenterPane} from '../pane';
import {Detail, Label, ControlRow, SpanOverflowCell} from '../grid';
import {
  getBasicKeyToByte,
  getSelectedDefinition,
} from 'src/store/definitionsSlice';
import {
  getSelectedRawLayers,
  saveRawKeymapToDevice,
} from 'src/store/keymapSlice';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {
  getSelectedConnectedDevice,
  getSelectedKeyboardAPI,
} from 'src/store/devicesSlice';
import {
  cancelLayerChanges,
  getViaExtraCaps,
  getViaExtraLayersPending,
  restoreViaExtraBackup,
  createViaExtraBackup,
  saveLayerChanges,
  setLayersPending,
  type ViaExtraBackup,
} from 'src/store/viaExtraSlice';
import {ViaExtraSetting} from 'src/utils/via-extra';
import {getExpressions, saveMacros} from 'src/store/macrosSlice';
import {useTranslation} from 'react-i18next';
import {getSelectedDefinitionName} from 'src/store/definitionNameSlice';

// What to load from a backup file
type ImportOptions = {
  keymap: boolean;
  layers: boolean;
  macros: boolean;
  settings: boolean;
};

type ViaSaveFile = {
  name: string;
  vendorProductId: number;
  layers: string[][];
  macros?: string[];
  encoders?: [string, string][][];
  // layer names, icons and macro names; the original VIA ignores this field
  viaExtra?: ViaExtraBackup;
};

const isViaSaveFile = (obj: any): obj is ViaSaveFile =>
  obj && obj.name && obj.layers && obj.vendorProductId;

const SaveLoadPane = styled(CenterPane)`
  height: 100%;
  background: var(--color_dark_grey);
`;

const Container = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0 12px;
`;

const ImportTitle = styled.div`
  font-size: 20px;
  color: var(--color_label-highlighted);
`;

const ImportChoices = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const ImportChoice = styled.label<{$disabled: boolean}>`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 18px;
  color: var(--color_label);
  opacity: ${(p) => (p.$disabled ? 0.4 : 1)};
  cursor: ${(p) => (p.$disabled ? 'not-allowed' : 'pointer')};
`;

const ImportNote = styled.div`
  max-width: 340px;
  font-size: 14px;
  color: var(--color_label);
`;

const ImportButtons = styled.div`
  display: flex;
  gap: 12px;
`;

export const Pane: FC = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const selectedDefinition = useAppSelector(getSelectedDefinition);
  const selectedDefinitionName = useAppSelector(getSelectedDefinitionName);
  const selectedDevice = useAppSelector(getSelectedConnectedDevice);
  const api = useAppSelector(getSelectedKeyboardAPI);
  const viaExtraCaps = useAppSelector(getViaExtraCaps);
  const rawLayers = useAppSelector(getSelectedRawLayers);
  const macros = useAppSelector((state) => state.macros);
  const expressions = useAppSelector(getExpressions);
  const {basicKeyToByte, byteToKey} = useAppSelector(getBasicKeyToByte);
  const layersPending = useAppSelector(getViaExtraLayersPending);

  // All hooks come before the early return below: React needs the same hooks on every render
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // A loaded file waits here while the person chooses what to load
  const [pendingFile, setPendingFile] = useState<{
    saveFile: ViaSaveFile;
    available: ImportOptions;
  } | null>(null);
  const [importOptions, setImportOptions] = useState<ImportOptions>({
    keymap: true,
    layers: true,
    macros: true,
    settings: true,
  });

  // TODO: improve typing so we can remove this
  if (!selectedDefinition || !selectedDevice || !api) {
    return null;
  }

  const getEncoderValues = async () => {
    const {layouts} = selectedDefinition;
    const {keys, optionKeys} = layouts;
    const encoders = [
      ...keys,
      ...Object.values(optionKeys)
        .flatMap((a) => Object.values(a))
        .flat(),
    ]
      .filter((a) => 'ei' in a)
      .map((a) => a.ei as number);
    if (encoders.length > 0) {
      const maxEncoder = Math.max(...encoders) + 1;
      const numberOfLayers = rawLayers.length;
      const encoderValues = await Promise.all(
        Array(maxEncoder)
          .fill(0)
          .map((_, i) =>
            Promise.all(
              Array(numberOfLayers)
                .fill(0)
                .map((_, j) =>
                  Promise.all([
                    api.getEncoderValue(j, i, false),
                    api.getEncoderValue(j, i, true),
                  ]).then(
                    (a) =>
                      a.map(
                        (keyByte) =>
                          getCodeForByte(keyByte, basicKeyToByte, byteToKey) ||
                          '',
                      ) as [string, string],
                  ),
                ),
            ),
          ),
      );
      return encoderValues;
    } else {
      return [];
    }
  };

  const saveLayout = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const {vendorProductId} = selectedDefinition;
    const name = selectedDefinitionName;
    const suggestedName =
      name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase() + '.inputzen.json';
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
      });
      const encoderValues = await getEncoderValues();
      const saveFile: ViaSaveFile = {
        name,
        vendorProductId,
        macros: [...expressions],
        layers: rawLayers.map(
          (layer: {keymap: number[]}) =>
            layer.keymap.map(
              (keyByte: number) =>
                getCodeForByte(keyByte, basicKeyToByte, byteToKey) || '',
            ), // TODO: should empty string be empty keycode instead?
        ),
        encoders: encoderValues,
        viaExtra: await dispatch(createViaExtraBackup()),
      };

      const content = stringify(saveFile);
      const blob = new Blob([content], {type: 'application/json'});
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      setSuccessMessage(t('Layout saved to {{file}}.', {file: handle.name}));
    } catch (err: any) {
      // The browser also reports a folder it refuses as an abort, so a cancel and a
      // refused folder look the same. Any other error shows its name and text.
      console.error('Could not save the layout file', err);
      setErrorMessage(
        err?.name === 'AbortError'
          ? t('Unable to save file: operation cancelled or permission denied.')
          : `${t('Unable to save file:')} ${err?.name ?? ''}: ${
              err?.message ?? err
            }`,
      );
    }
  };

  // Loads the chosen parts of a backup file into the keyboard
  const importLayout = async (saveFile: ViaSaveFile, opts: ImportOptions) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    // The load ends with a SAVE, which would also save layer changes the person has not decided on
    if (layersPending) {
      setErrorMessage(t('Save or cancel the layer changes first.'));
      return;
    }

    // A file with more layers than the keyboard has: the keyboard must be able to add them
    const extraLayers = saveFile.layers.length - rawLayers.length;
    const addLayers = opts.layers && extraLayers > 0;
    if (
      addLayers &&
      (!viaExtraCaps?.hasLayerEditing ||
        saveFile.layers.length > viaExtraCaps.layerMax)
    ) {
      setErrorMessage(t('Could not import layout: exceeded number of layers'));
      return;
    }

    // A file from firmware with another number of macros: pad with empty macros,
    // or trim empty ones. Macros with content that do not fit stop the load.
    if (opts.macros && macros.isFeatureSupported && saveFile.macros) {
      let fileMacros = saveFile.macros;
      if (fileMacros.length < expressions.length) {
        fileMacros = [
          ...fileMacros,
          ...new Array(expressions.length - fileMacros.length).fill(''),
        ];
      } else if (fileMacros.length > expressions.length) {
        const dropped = fileMacros
          .slice(expressions.length)
          .filter((macro) => macro.trim() !== '').length;
        if (dropped > 0) {
          setErrorMessage(
            t('Could not import layout: exceeded number of macros'),
          );
          return;
        }
        fileMacros = fileMacros.slice(0, expressions.length);
      }

      // Nothing is written if the macros are too big for the keyboard's macro memory
      try {
        await dispatch(saveMacros(selectedDevice, fileMacros));
      } catch (e) {
        setErrorMessage(t('Could not import layout: macros are too long'));
        return;
      }
    }

    // Drops layers this load added but did not save, so nothing stays staged behind the screen
    const dropAddedLayers = async () => {
      try {
        await dispatch(cancelLayerChanges());
      } catch (e) {
        // the Layers screen still shows Save / Cancel for them
      }
    };

    if (addLayers) {
      // Add the missing layers; they are saved after the keymap is written into them
      try {
        for (let i = 0; i < extraLayers; i++) {
          await api.addViaExtraLayer();
          dispatch(setLayersPending(true));
        }
      } catch (e) {
        await dropAddedLayers();
        setErrorMessage(t('Could not add layers to the keyboard.'));
        return;
      }
    }

    // Without the Layers option, layers the keyboard does not have are left out
    const layerCount = addLayers ? saveFile.layers.length : rawLayers.length;
    if (opts.keymap) {
      const keymap: number[][] = saveFile.layers
        .slice(0, layerCount)
        .map((layer) =>
          layer.map((key) =>
            getByteForCode(`${deprecatedKeycodes[key] ?? key}`, basicKeyToByte),
          ),
        );
      try {
        // John you drongo, don't trust the compiler, dispatches are totes awaitable for async thunks
        await dispatch(saveRawKeymapToDevice(keymap, selectedDevice));
      } catch (e) {
        if (addLayers) await dropAddedLayers();
        setErrorMessage(t('Could not write the keymap to the keyboard.'));
        return;
      }
    }

    if (addLayers) {
      try {
        await dispatch(saveLayerChanges());
      } catch (e) {
        await dropAddedLayers();
        setErrorMessage(t('Could not save the new layers to the keyboard.'));
        return;
      }
    }

    // Names and icons live in the keyboard, not in the keymap: set them last, after
    // any layers were added. A failure here leaves the rest loaded.
    let skippedSettings = 0;
    let partFailed = false;
    if (saveFile.viaExtra && (opts.layers || opts.macros || opts.settings)) {
      try {
        const result = await dispatch(
          restoreViaExtraBackup({
            layerNames: opts.layers ? saveFile.viaExtra.layerNames : undefined,
            layerIcons: opts.layers ? saveFile.viaExtra.layerIcons : undefined,
            iconCount: saveFile.viaExtra.iconCount,
            macroNames: opts.macros ? saveFile.viaExtra.macroNames : undefined,
            settings: opts.settings ? saveFile.viaExtra.settings : undefined,
          }),
        );
        skippedSettings = result.skippedSettings;
      } catch (e) {
        partFailed = true;
        setErrorMessage(
          t(
            'The layout was loaded, but the names and icons could not be saved to the keyboard.',
          ),
        );
      }
    }

    if (opts.keymap && saveFile.encoders) {
      try {
        await Promise.all(
          saveFile.encoders.map((encoder, id) =>
            Promise.all(
              encoder.slice(0, layerCount).map((layer, layerId) =>
                Promise.all([
                  api.setEncoderValue(
                    layerId,
                    id,
                    false,
                    getByteForCode(
                      `${deprecatedKeycodes[layer[0]] ?? layer[0]}`,
                      basicKeyToByte,
                    ),
                  ),
                  api.setEncoderValue(
                    layerId,
                    id,
                    true,
                    getByteForCode(
                      `${deprecatedKeycodes[layer[1]] ?? layer[1]}`,
                      basicKeyToByte,
                    ),
                  ),
                ]),
              ),
            ),
          ),
        );
      } catch (e) {
        partFailed = true;
        setErrorMessage(
          t('The layout was loaded, but the encoders could not be written.'),
        );
      }
    }

    // An error above already says what was not loaded
    if (partFailed) {
      return;
    }

    const parts = [
      opts.keymap && t('layout'),
      opts.layers && t('layers'),
      opts.macros && t('macros'),
      opts.settings && t('settings'),
    ].filter(Boolean) as string[];
    const what =
      parts.length > 1
        ? `${parts.slice(0, -1).join(', ')} ${t('and')} ${parts[parts.length - 1]}`
        : parts[0];
    setSuccessMessage(
      t('Successfully updated {{what}}!', {what}) +
        (skippedSettings > 0
          ? ' ' +
            t('{{count}} settings were skipped (this keyboard does not have them).', {
              count: skippedSettings,
            })
          : ''),
    );
  };

  // Reads the file and checks it; the person then picks what to load
  const loadLayout = ([file]: Blob[]) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const reader = new FileReader();

    reader.onabort = () => setErrorMessage(t('File reading was cancelled.'));
    reader.onerror = () => setErrorMessage(t('Failed to read file.'));

    reader.onload = () => {
      let saveFile: any;
      try {
        saveFile = JSON.parse((reader as any).result.toString());
      } catch (e) {
        saveFile = null;
      }
      if (!isViaSaveFile(saveFile)) {
        setErrorMessage(t('Could not load file: invalid data.'));
        return;
      }

      if (saveFile.vendorProductId !== selectedDefinition.vendorProductId) {
        setErrorMessage(
          t(
            'Could not import layout. This file was created for a different keyboard: {{name}}',
            {name: saveFile.name},
          ),
        );
        return;
      }

      if (
        saveFile.layers.findIndex(
          (layer) => layer.length !== rawLayers[0].keymap.length,
        ) > -1
      ) {
        setErrorMessage(
          t(
            'Could not import layout: incorrect number of keys in one or more layers.',
          ),
        );
        return;
      }

      // Parts the file or the keyboard does not have cannot be chosen
      const extra = saveFile.viaExtra;
      const available: ImportOptions = {
        keymap: true,
        layers:
          saveFile.layers.length > rawLayers.length ||
          !!(viaExtraCaps?.hasNames && extra?.layerNames) ||
          !!(viaExtraCaps?.hasIcons && extra?.layerIcons),
        macros:
          macros.isFeatureSupported &&
          (!!saveFile.macros ||
            !!(viaExtraCaps?.hasMacroNames && extra?.macroNames)),
        settings: !!(viaExtraCaps?.hasSettings && extra?.settings?.length),
      };
      setImportOptions({...available});
      setPendingFile({saveFile, available});
    };

    reader.readAsBinaryString(file);
  };

  const closeImportDialog = () => setPendingFile(null);

  const confirmImport = async () => {
    const file = pendingFile;
    setPendingFile(null);
    if (file) {
      await importLayout(file.saveFile, importOptions);
    }
  };

  return (
    <SpanOverflowCell>
      <SaveLoadPane>
        <Container>
          <ControlRow>
            <Label>{t('Save Current Layout')}</Label>
            <Detail>
              <AccentButton onClick={saveLayout}>{t('Save')}</AccentButton>
            </Detail>
          </ControlRow>
          <ControlRow>
            <Label>{t('Load Saved Layout')}</Label>
            <Detail>
              <AccentUploadButton onLoad={loadLayout}>
                {t('Load')}
              </AccentUploadButton>
            </Detail>
          </ControlRow>
          {pendingFile && (
            <ModalBackground onClick={closeImportDialog}>
              <ModalContainer onClick={(e) => e.stopPropagation()}>
                <ImportTitle>{t('Choose what to load')}</ImportTitle>
                <ImportChoices>
                  {(
                    [
                      ['keymap', t('Layout & keymap')],
                      ['layers', t('Layers')],
                      ['macros', t('Macros')],
                      ['settings', t('Settings')],
                    ] as const
                  ).map(([key, label]) => (
                    <ImportChoice
                      key={key}
                      $disabled={!pendingFile.available[key]}
                    >
                      <input
                        type="checkbox"
                        checked={importOptions[key]}
                        disabled={!pendingFile.available[key]}
                        onChange={(e) =>
                          setImportOptions({
                            ...importOptions,
                            [key]: e.target.checked,
                          })
                        }
                      />
                      {label}
                    </ImportChoice>
                  ))}
                </ImportChoices>
                {importOptions.settings &&
                  pendingFile.saveFile.viaExtra?.settings?.some(
                    (s) =>
                      s?.id === ViaExtraSetting.SHOW_TUTORIAL && s.value === 1,
                  ) && (
                    <ImportNote>
                      {t(
                        'This file asks for the first-boot tutorial: it will run again at the next boot.',
                      )}
                    </ImportNote>
                  )}
                <ImportButtons>
                  <AccentButton
                    disabled={
                      !importOptions.keymap &&
                      !importOptions.layers &&
                      !importOptions.macros &&
                      !importOptions.settings
                    }
                    onClick={confirmImport}
                  >
                    {t('Load')}
                  </AccentButton>
                  <AccentButton onClick={closeImportDialog}>
                    {t('Cancel')}
                  </AccentButton>
                </ImportButtons>
              </ModalContainer>
            </ModalBackground>
          )}
          {errorMessage ? <ErrorMessage>{errorMessage}</ErrorMessage> : null}
          {successMessage ? (
            <SuccessMessage>{successMessage}</SuccessMessage>
          ) : null}
        </Container>
      </SaveLoadPane>
    </SpanOverflowCell>
  );
};

export const Icon = component;
export const Title = title;
