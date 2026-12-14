import {createSlice, PayloadAction} from '@reduxjs/toolkit';
import type {KeyboardAPI} from 'src/utils/keyboard-api';
import {reloadKeymapFromDevice} from './keymapSlice';
import {
  isBuiltinLayerName,
  sanitizeName,
  ViaExtraError,
  ViaExtraSetting,
  ViaExtraStatus,
  findRgbEffectOptions,
  getSettingName,
  type ViaExtraCaps,
} from 'src/utils/via-extra';
import type {ConnectedDevice} from '../types/types';
import {getSelectedKeyboardAPI} from './devicesSlice';
import {getSelectedDefinition} from './definitionsSlice';
import type {AppThunk, RootState} from './index';

// State of the via_extra keyboard extension (layer names/icons stored on the keyboard).
// `caps` is null when the keyboard does not support via_extra.
type ViaExtraState = {
  caps: ViaExtraCaps | null;
  layerNames: string[];
  layerIcons: number[];
  macroNames: string[];
  // layers were added or removed and not saved on the keyboard yet
  layersPending: boolean;
  // layer the keyboard is currently on (highest active layer), null if unknown
  activeLayer: number | null;
  // bitmask of all active layers
  layerMask: number;
  // device settings, null until read from the keyboard
  screensaverMinutes: number | null;
  dialHoldMs: number | null;
};

const viaExtraInitialState: ViaExtraState = {
  caps: null,
  layerNames: [],
  layerIcons: [],
  macroNames: [],
  layersPending: false,
  activeLayer: null,
  layerMask: 0,
  screensaverMinutes: null,
  dialHoldMs: null,
};

const viaExtraSlice = createSlice({
  name: 'viaExtra',
  initialState: viaExtraInitialState,
  reducers: {
    resetViaExtra: () => viaExtraInitialState,
    loadViaExtraSuccess: (
      state,
      action: PayloadAction<{
        caps: ViaExtraCaps;
        layerNames: string[];
        layerIcons: number[];
      }>,
    ) => {
      state.caps = action.payload.caps;
      state.layerNames = action.payload.layerNames;
      state.layerIcons = action.payload.layerIcons;
    },
    setLayerNameSuccess: (
      state,
      action: PayloadAction<{layer: number; name: string}>,
    ) => {
      state.layerNames[action.payload.layer] = action.payload.name;
    },
    setLayerDataSuccess: (
      state,
      action: PayloadAction<{
        count: number;
        names: string[];
        icons: number[];
        pending: boolean;
      }>,
    ) => {
      const {count, names, icons, pending} = action.payload;
      if (state.caps) {
        state.caps.layerCount = count;
      }
      state.layerNames = names;
      state.layerIcons = icons;
      state.layersPending = pending;
    },
    setLayersPending: (state, action: PayloadAction<boolean>) => {
      state.layersPending = action.payload;
    },
    setMacroNamesSuccess: (state, action: PayloadAction<string[]>) => {
      state.macroNames = action.payload;
    },
    setMacroNameSuccess: (
      state,
      action: PayloadAction<{macro: number; name: string}>,
    ) => {
      state.macroNames[action.payload.macro] = action.payload.name;
    },
    setLayerIconSuccess: (
      state,
      action: PayloadAction<{layer: number; icon: number}>,
    ) => {
      state.layerIcons[action.payload.layer] = action.payload.icon;
    },
    setViaExtraSettingsSuccess: (
      state,
      action: PayloadAction<{screensaverMinutes: number; dialHoldMs: number}>,
    ) => {
      state.screensaverMinutes = action.payload.screensaverMinutes;
      state.dialHoldMs = action.payload.dialHoldMs;
    },
    setViaExtraStateSuccess: (
      state,
      action: PayloadAction<{activeLayer: number; layerMask: number}>,
    ) => {
      state.activeLayer = action.payload.activeLayer;
      state.layerMask = action.payload.layerMask;
    },
  },
});

export const {
  resetViaExtra,
  loadViaExtraSuccess,
  setLayerNameSuccess,
  setLayerIconSuccess,
  setLayerDataSuccess,
  setLayersPending,
  setMacroNamesSuccess,
  setMacroNameSuccess,
  setViaExtraStateSuccess,
  setViaExtraSettingsSuccess,
} = viaExtraSlice.actions;

export default viaExtraSlice.reducer;

const readSettings = async (api: KeyboardAPI) => ({
  screensaverMinutes: await api.getViaExtraSetting(
    ViaExtraSetting.SCREENSAVER_IDLE_MINUTES,
  ),
  dialHoldMs: await api.getViaExtraSetting(ViaExtraSetting.DIAL_SETTING_HOLD_MS),
});

// SAVE also writes staged layer changes, so after it nothing is pending.
const saveAll = async (
  api: KeyboardAPI,
  dispatch: (action: ReturnType<typeof setLayersPending>) => unknown,
) => {
  await api.saveViaExtra();
  dispatch(setLayersPending(false));
};

// Thrown by a single change (a name, an icon, a setting) while layers are added or removed
// and not saved: its SAVE would also save the staged layers without asking.
export class LayersPendingError extends Error {
  constructor() {
    super('Save or cancel the layer changes first.');
    this.name = 'LayersPendingError';
  }
}

const assertNoPendingLayers = (state: RootState) => {
  if (state.viaExtra.layersPending) {
    throw new LayersPendingError();
  }
};

// Names and icons of layers 0..count-1, as the keyboard reports them
const readLayerData = async (api: KeyboardAPI, caps: ViaExtraCaps, count: number) => {
  const names: string[] = [];
  const icons: number[] = [];
  for (let layer = 0; layer < count; layer++) {
    if (caps.hasNames) {
      names[layer] = await api.getLayerName(layer);
    }
    if (caps.hasIcons) {
      icons[layer] = await api.getLayerIcon(layer);
    }
  }
  return {names, icons};
};

// Never throws: a keyboard without via_extra (or a failed read) just leaves via_extra off,
// and the app falls back to its browser-only layer names.
export const loadViaExtra =
  (_connectedDevice: ConnectedDevice): AppThunk =>
  async (dispatch, getState) => {
    dispatch(resetViaExtra());
    try {
      const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
      const caps = await api.getViaExtraCaps();
      if (!caps) {
        return;
      }
      // Layers staged before the page was reloaded are what the keymap shows too:
      // GET_LAYER_COUNT gives that count, GET_CAPS may not
      let pending = false;
      if (caps.hasLayerEditing) {
        try {
          const layerCount = await api.getViaExtraLayerCount();
          caps.layerCount = layerCount.count;
          pending = layerCount.pending;
        } catch (e) {
          // the count of GET_CAPS stays, pending stays false
        }
      }
      const {names: layerNames, icons: layerIcons} = await readLayerData(
        api,
        caps,
        caps.layerCount,
      );
      dispatch(loadViaExtraSuccess({caps, layerNames, layerIcons}));
      dispatch(setLayersPending(pending));
      if (caps.hasMacroNames) {
        try {
          const macroNames: string[] = [];
          for (let macro = 0; macro < caps.macroCount; macro++) {
            macroNames[macro] = await api.getMacroName(macro);
          }
          dispatch(setMacroNamesSuccess(macroNames));
        } catch (e) {
          // macro names stay unknown; the rest still works
        }
      }
      if (caps.hasSettings) {
        try {
          dispatch(setViaExtraSettingsSuccess(await readSettings(api)));
        } catch (e) {
          // settings stay unknown; names and icons still work
        }
      }
    } catch (e) {
      dispatch(resetViaExtra());
    }
  };

// Writes the name to the keyboard, saves it, then reads it back so the UI shows
// what the keyboard really stores (an empty name returns the built-in name).
// Rejects if the keyboard refuses or the connection fails, or with LayersPendingError.
export const renameLayer =
  (layer: number, name: string): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    assertNoPendingLayers(getState());
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.setLayerName(layer, name);
    await saveAll(api, dispatch);
    const stored = await api.getLayerName(layer);
    dispatch(setLayerNameSuccess({layer, name: stored}));
  };

// Writes a macro's name to the keyboard, saves it, then reads it back.
// An empty name clears it. Rejects if the keyboard refuses or the connection fails,
// or with LayersPendingError.
export const renameMacro =
  (macro: number, name: string): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    assertNoPendingLayers(getState());
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.setMacroName(macro, name);
    await saveAll(api, dispatch);
    const stored = await api.getMacroName(macro);
    dispatch(setMacroNameSuccess({macro, name: stored}));
  };

// icon 0 restores the layer's default icon. Reads back the icon the keyboard
// really uses, since the default depends on the layer. Rejects with LayersPendingError
// while layer changes are staged.
export const changeLayerIcon =
  (layer: number, icon: number): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    assertNoPendingLayers(getState());
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.setLayerIcon(layer, icon);
    await saveAll(api, dispatch);
    const stored = await api.getLayerIcon(layer);
    dispatch(setLayerIconSuccess({layer, icon: stored}));
  };

// Sends the settings to the keyboard, saves them, then reads them back so the
// screen shows what the keyboard really stores. `dialHoldMs` is null when the hold
// time is unchanged (firmware before spec rev 19 can hold a value that its SET refuses).
// Rejects if the keyboard refuses a value or the connection fails, or with LayersPendingError.
export const saveViaExtraSettings =
  (
    screensaverMinutes: number,
    dialHoldMs: number | null,
  ): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    assertNoPendingLayers(getState());
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.setViaExtraSetting(
      ViaExtraSetting.SCREENSAVER_IDLE_MINUTES,
      screensaverMinutes,
    );
    if (dialHoldMs !== null) {
      await api.setViaExtraSetting(
        ViaExtraSetting.DIAL_SETTING_HOLD_MS,
        dialHoldMs,
      );
    }
    await saveAll(api, dispatch);
    dispatch(setViaExtraSettingsSuccess(await readSettings(api)));
  };

// Restores the layer's built-in name and default icon, saves, and reads both back.
export const resetLayer =
  (layer: number): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    const state = getState();
    assertNoPendingLayers(state);
    const caps = state.viaExtra.caps;
    const api = getSelectedKeyboardAPI(state) as KeyboardAPI;
    if (caps?.hasNames) {
      await api.setLayerName(layer, '');
    }
    if (caps?.hasIcons) {
      await api.setLayerIcon(layer, 0);
    }
    await saveAll(api, dispatch);
    if (caps?.hasNames) {
      const name = await api.getLayerName(layer);
      dispatch(setLayerNameSuccess({layer, name}));
    }
    if (caps?.hasIcons) {
      const icon = await api.getLayerIcon(layer);
      dispatch(setLayerIconSuccess({layer, icon}));
    }
  };

// Layer editing (PROTOCOL.md rev 13): add/remove only change a copy in the keyboard
// until saveLayerChanges. After each change the keymap, names and icons are read again,
// because removing a layer moves the ones above it down.
const refreshLayers =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const caps = getState().viaExtra.caps;
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    if (!caps) {
      return;
    }
    const {count, pending} = await api.getViaExtraLayerCount();
    const {names, icons} = await readLayerData(api, caps, count);
    dispatch(setLayerDataSuccess({count, names, icons, pending}));
    await dispatch(reloadKeymapFromDevice());
  };

// Add and remove are saved right away, like every other layer change, so nothing waits for a
// Save. If the SAVE fails the layer stays staged and the Save / Cancel bar offers to retry.
export const addLayer = (): AppThunk<Promise<void>> => async (dispatch, getState) => {
  const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
  await api.addViaExtraLayer();
  dispatch(setLayersPending(true));
  try {
    await saveAll(api, dispatch);
  } finally {
    await dispatch(refreshLayers());
  }
};

export const removeLayer =
  (index: number): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.removeViaExtraLayer(index);
    dispatch(setLayersPending(true));
    try {
      await saveAll(api, dispatch);
    } finally {
      await dispatch(refreshLayers());
    }
  };

// Writes the staged layers (and every other unsaved via_extra change) to the keyboard
export const saveLayerChanges =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await saveAll(api, dispatch);
    await dispatch(refreshLayers());
  };

// Drops the staged layers; the keyboard also reloads the saved layer and macro names
export const cancelLayerChanges =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    await api.cancelViaExtra();
    await dispatch(refreshLayers());
    const caps = getState().viaExtra.caps;
    if (caps?.hasMacroNames) {
      const macroNames: string[] = [];
      for (let macro = 0; macro < caps.macroCount; macro++) {
        macroNames[macro] = await api.getMacroName(macro);
      }
      dispatch(setMacroNamesSuccess(macroNames));
    }
  };

// Names and icons kept in the backup file next to the keymap (an extra field the
// original VIA ignores). An empty layer name means the built-in name.
export type ViaExtraBackup = {
  layerNames?: string[];
  layerIcons?: number[];
  // size of the icon pool the icon ids belong to; ids of another pool mean other icons
  iconCount?: number;
  macroNames?: string[];
  // Version 2 (spec rev 19): every user setting, by id. Raised only when the meaning of an existing entry changes.
  backupVersion?: number;
  // firmware label when the file was saved (informative; a load never fails because of it)
  fwLabel?: string;
  settings?: BackupSetting[];
};

export type BackupSetting = {
  id: number;
  name: string;
  value: number;
  // RGB effect only: the effect's name, so a restore can find it if the numbers moved
  label?: string;
};

// What to put in a backup file, or undefined when the keyboard stores none of it
export const getViaExtraBackup = (state: RootState): ViaExtraBackup | undefined => {
  const {caps, layerNames, layerIcons, macroNames} = state.viaExtra;
  if (!caps) {
    return undefined;
  }
  const backup: ViaExtraBackup = {};
  if (caps.hasNames) {
    backup.layerNames = layerNames.map((name, i) =>
      isBuiltinLayerName(name, i) ? '' : name,
    );
  }
  if (caps.hasIcons) {
    backup.layerIcons = [...layerIcons];
    backup.iconCount = caps.iconCount;
  }
  if (caps.hasMacroNames) {
    backup.macroNames = [...macroNames];
  }
  return Object.keys(backup).length ? backup : undefined;
};

// Icon ids 1..103 are the same in every pool of 103 or more icons (108 since spec rev 18, ids only added);
// the old 24-icon pool used other ids, so its backups must not be applied.
const isSamePapirusPool = (fileCount: number | undefined, keyboardCount: number) =>
  fileCount !== undefined && fileCount >= 103 && keyboardCount >= 103;

// The setting ids the keyboard has: all of them if it can list them, else the two of the first version
const listSettingIds = async (api: KeyboardAPI, caps: ViaExtraCaps) =>
  (await api.listViaExtraSettings()) ?? (caps.hasSettings ? [1, 2] : []);

// Everything for a backup file: the stored names and icons plus every setting the keyboard has.
// Undefined when the keyboard stores none of it.
export const createViaExtraBackup =
  (): AppThunk<Promise<ViaExtraBackup | undefined>> =>
  async (dispatch, getState) => {
    const state = getState();
    const caps = state.viaExtra.caps;
    const backup: ViaExtraBackup = {...getViaExtraBackup(state)};
    if (caps?.hasSettings) {
      const api = getSelectedKeyboardAPI(state) as KeyboardAPI;
      const options = findRgbEffectOptions(getSelectedDefinition(state));
      const settings: BackupSetting[] = [];
      for (const id of await listSettingIds(api, caps)) {
        let value: number;
        try {
          value = await api.getViaExtraSetting(id);
        } catch (e) {
          if (e instanceof ViaExtraError) continue; // listed but refused: leave it out
          throw e;
        }
        const entry: BackupSetting = {id, name: getSettingName(id), value};
        if (id === ViaExtraSetting.RGB_EFFECT && options?.[value]) {
          entry.label = options[value];
        }
        settings.push(entry);
      }
      if (settings.length) {
        backup.settings = settings;
      }
    }
    if (!Object.keys(backup).length) {
      return undefined;
    }
    backup.backupVersion = 2;
    const label = await (getSelectedKeyboardAPI(state) as KeyboardAPI).getFirmwareLabel();
    if (label) {
      backup.fwLabel = label;
    }
    return backup;
  };

// Writes the names and icons of a backup file to the keyboard and saves them.
// Layers or macros that the keyboard does not have are skipped; ones the file does
// not mention stay as they are. Settings the keyboard does not have, or refuses, are skipped and counted.
// `restored` is false when the keyboard stored none of it.
// Rejects if the keyboard refuses a value or the connection fails.
export const restoreViaExtraBackup =
  (
    backup: ViaExtraBackup,
  ): AppThunk<Promise<{restored: boolean; skippedSettings: number}>> =>
  async (dispatch, getState) => {
    assertNoPendingLayers(getState());
    const caps = getState().viaExtra.caps;
    const api = getSelectedKeyboardAPI(getState()) as KeyboardAPI;
    const fileSettings = Array.isArray(backup.settings) ? backup.settings : [];
    if (!caps) {
      return {restored: false, skippedSettings: fileSettings.length};
    }
    let restored = false;
    let skippedSettings = 0;
    // The keyboard refusing one entry (BAD_ARGS) only skips that entry
    const setOrSkip = async (write: () => Promise<void>) => {
      try {
        await write();
        restored = true;
      } catch (e) {
        if (
          !(
            e instanceof ViaExtraError &&
            (e.status === ViaExtraStatus.BAD_ARGS ||
              e.status === ViaExtraStatus.UNKNOWN_OP)
          )
        ) {
          throw e;
        }
      }
    };
    if (caps.hasNames && Array.isArray(backup.layerNames)) {
      for (let i = 0; i < Math.min(backup.layerNames.length, caps.layerCount); i++) {
        const name = backup.layerNames[i];
        if (typeof name === 'string') {
          await setOrSkip(() =>
            api.setLayerName(i, sanitizeName(name).slice(0, caps.nameLen)),
          );
        }
      }
    }
    if (
      caps.hasIcons &&
      Array.isArray(backup.layerIcons) &&
      isSamePapirusPool(backup.iconCount, caps.iconCount)
    ) {
      for (let i = 0; i < Math.min(backup.layerIcons.length, caps.layerCount); i++) {
        const icon = backup.layerIcons[i];
        if (Number.isInteger(icon) && icon >= 0 && icon <= caps.iconCount) {
          await setOrSkip(() => api.setLayerIcon(i, icon));
        }
      }
    }
    if (caps.hasMacroNames && Array.isArray(backup.macroNames)) {
      for (let i = 0; i < Math.min(backup.macroNames.length, caps.macroCount); i++) {
        const name = backup.macroNames[i];
        if (typeof name === 'string') {
          await setOrSkip(() =>
            api.setMacroName(i, sanitizeName(name).slice(0, caps.macroNameLen)),
          );
        }
      }
    }
    if (fileSettings.length) {
      const ids = new Set(caps.hasSettings ? await listSettingIds(api, caps) : []);
      const options = findRgbEffectOptions(getSelectedDefinition(getState()));
      for (const setting of fileSettings) {
        let value = setting?.value;
        if (
          !Number.isInteger(setting?.id) ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 0xffff ||
          !ids.has(setting.id)
        ) {
          skippedSettings++;
          continue;
        }
        if (
          setting.id === ViaExtraSetting.RGB_EFFECT &&
          typeof setting.label === 'string' &&
          options
        ) {
          // the effect numbers may have moved: go by the name
          value = options.indexOf(setting.label);
          if (value < 0) {
            skippedSettings++;
            continue;
          }
        }
        let written = false;
        const toWrite = value;
        await setOrSkip(async () => {
          await api.setViaExtraSetting(setting.id, toWrite);
          written = true;
        });
        if (!written) skippedSettings++;
      }
    }
    if (!restored) {
      return {restored: false, skippedSettings};
    }
    await saveAll(api, dispatch);
    // read back what the keyboard really stores
    const {names, icons} = await readLayerData(api, caps, caps.layerCount);
    dispatch(
      setLayerDataSuccess({count: caps.layerCount, names, icons, pending: false}),
    );
    if (caps.hasMacroNames) {
      const macroNames: string[] = [];
      for (let macro = 0; macro < caps.macroCount; macro++) {
        macroNames[macro] = await api.getMacroName(macro);
      }
      dispatch(setMacroNamesSuccess(macroNames));
    }
    if (caps.hasSettings) {
      dispatch(setViaExtraSettingsSuccess(await readSettings(api)));
    }
    return {restored: true, skippedSettings};
  };

// Reads which layer the keyboard is on. Errors are ignored: a missed poll is harmless.
export const pollViaExtraState =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const state = getState();
    if (!state.viaExtra.caps?.hasState) {
      return;
    }
    try {
      const api = getSelectedKeyboardAPI(state) as KeyboardAPI;
      dispatch(setViaExtraStateSuccess(await api.getViaExtraState()));
    } catch (e) {
      // ignore
    }
  };

export const getViaExtraCaps = (state: RootState) => state.viaExtra.caps;
export const getViaExtraLayerNames = (state: RootState) => state.viaExtra.layerNames;
export const getViaExtraLayerIcons = (state: RootState) => state.viaExtra.layerIcons;
export const getViaExtraMacroNames = (state: RootState) =>
  state.viaExtra.macroNames;
export const getViaExtraLayersPending = (state: RootState) =>
  state.viaExtra.layersPending;
export const getScreensaverMinutes = (state: RootState) =>
  state.viaExtra.screensaverMinutes;
export const getDialHoldMs = (state: RootState) => state.viaExtra.dialHoldMs;
export const getViaExtraActiveLayer = (state: RootState) => state.viaExtra.activeLayer;
export const getViaExtraLayerMask = (state: RootState) => state.viaExtra.layerMask;
