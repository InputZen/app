import {FC, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';
import {useTranslation} from 'react-i18next';
import {ControlRow, Detail, Label, SpanOverflowCell} from '../grid';
import {CenterPane} from '../pane';
import {AccentButton} from '../../inputs/accent-button';
import {AccentSelect} from '../../inputs/accent-select';
import {
  ModalBackground,
  ModalContainer,
  PromptText,
} from '../../inputs/dialog-base';
import {ErrorMessage, SuccessMessage} from '../../styled';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedKeyboardAPI} from 'src/store/devicesSlice';
import {getSelectedDefinitionName} from 'src/store/definitionNameSlice';
import {
  cancelLayerChanges,
  getViaExtraLayersPending,
  saveLayerChanges,
} from 'src/store/viaExtraSlice';
import {usbDetect} from 'src/utils/usb-hid';
import type {KeyboardAPI} from 'src/utils/keyboard-api';
import {
  OtaClient,
  OtaError,
  STATUS,
  type OtaInfo,
} from 'src/utils/ota/ota-protocol';
import {OtaTransport} from 'src/utils/ota/ota-transport';
import {setOtaBusy} from 'src/utils/ota/ota-busy';
import {apply, stage, type StageProgress} from 'src/utils/ota/updater';
import {
  findFirmwareLabel,
  parseUf2,
  validateImage,
  type Uf2Image,
} from 'src/utils/ota/uf2';

const FirmwarePane = styled(CenterPane)`
  height: 100%;
  background: var(--color_dark_grey);
`;

const Container = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0 12px;
`;

const NarrowRow = styled(ControlRow)`
  max-width: 540px;
`;

const CurrentFirmware = styled.div`
  width: 100%;
  max-width: 540px;
  box-sizing: border-box;
  padding: 0 5px 4px;
  font-size: 20px;
  text-align: center;
  color: var(--color_label-highlighted);
`;

// A long file name is cut with "..." so the Choose file button stays in place
const FileLabel = styled(Label)`
  flex: 1;
  min-width: 0;
  margin-right: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const PaneTitle = styled.div`
  width: 100%;
  max-width: 540px;
  box-sizing: border-box;
  padding: 14px 5px 8px;
  font-size: 22px;
  font-weight: 400;
  font-style: italic;
  text-align: center;
  color: var(--color_label-highlighted);
`;

const Block = styled.div`
  width: 100%;
  max-width: 540px;
  box-sizing: border-box;
  margin-top: 12px;
  text-align: center;
  color: var(--color_label);
`;

const Buttons = styled.div`
  display: flex;
  justify-content: center;
  gap: 12px;
  margin-top: 12px;
`;

const Bar = styled.div`
  height: 10px;
  border-radius: 5px;
  border: 1px solid var(--border_color_accent);
  overflow: hidden;
  margin: 8px 0 4px;
`;

const BarFill = styled.div`
  height: 100%;
  background: var(--color_accent);
`;

type InfoState =
  | {kind: 'checking'}
  | {kind: 'ready'; info: OtaInfo}
  | {kind: 'none'}
  | {kind: 'error'; text: string};

// sending: the firmware goes to the keyboard and is checked; applying: the keyboard installs it and restarts
type Phase = 'idle' | 'sending' | 'applying' | 'done';

type Message = {ok: boolean; text: string};

// public/firmware/index.json: the firmware files that come with the app
type ServerFirmware = {
  file: string;
  version: string;
  // not shown; kept in the file for people who read it
  date?: string;
  notes?: string;
};
type ServerList = {latest?: string; firmware: ServerFirmware[]};

// a plain file name only: the list must not point outside the firmware folder
const SAFE_FILE = /^[\w.\-]+\.uf2$/;

// the last line of the list: a file of the user's own
const USER_UPLOAD = '__user_upload__';

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

// the step-by-step lines of an update go to the browser console (there is no log box)
const logStep = (text: string) => console.debug('[firmware update]', text);

export const Pane: FC = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const api = useAppSelector(getSelectedKeyboardAPI);
  const layersPending = useAppSelector(getViaExtraLayersPending);
  // the keyboard's name, as the badge at the top right shows it
  const keyboardName = useAppSelector(getSelectedDefinitionName);

  // the firmware's own version label: undefined while reading, null if the keyboard does not report it
  const [fwVersion, setFwVersion] = useState<string | null | undefined>(
    undefined,
  );
  const [info, setInfo] = useState<InfoState>({kind: 'checking'});
  const [file, setFile] = useState<{
    name: string;
    parsed: Uf2Image;
    // version label found inside the image, null if there is none
    label: string | null;
    // stop the update; the warnings of the file itself are in parsed.warnings
    problems: string[];
  } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState<StageProgress | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The firmware files on the server, in the order of index.json (newest first), and the choice in the
  // dropdown: null until the user picks a line, then a file name from that list, or USER_UPLOAD
  const [serverList, setServerList] = useState<ServerFirmware[]>([]);
  const [latestFile, setLatestFile] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const transportRef = useRef<OtaTransport | null>(null);
  const clientRef = useRef<OtaClient | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastProgressRef = useRef(0);
  // counts firmware choices, so the answer to an earlier choice cannot replace a later one
  const loadIdRef = useRef(0);
  // set once an update finished: the app must reload before it uses the keyboard again
  const doneRef = useRef(false);

  // The updater talks to the keyboard through its own client; made on first use
  const getClient = () => {
    if (!clientRef.current) {
      const hid = (api as KeyboardAPI).getHID();
      transportRef.current = new OtaTransport(hid);
      clientRef.current = new OtaClient(transportRef.current);
    }
    return {
      client: clientRef.current as OtaClient,
      transport: transportRef.current as OtaTransport,
    };
  };

  // Asks the keyboard whether it has the updater (INFO). Nothing else may use the channel meanwhile.
  const checkUpdater = async () => {
    if (!api) return;
    setInfo({kind: 'checking'});
    setOtaBusy(true);
    try {
      setFwVersion(await api.getFirmwareLabel());
      // in the command queue, so it cannot meet a command of the app that is still loading the keyboard
      const result = await api.runExclusive(() => getClient().client.info());
      setInfo({kind: 'ready', info: result});
    } catch (e: any) {
      const noUpdater =
        e instanceof OtaError &&
        (e.status === STATUS.UNKNOWN_OP ||
          e.status === STATUS.UNSUPPORTED_VERSION ||
          /did not understand/.test(e.message));
      setInfo(
        noUpdater
          ? {kind: 'none'}
          : {kind: 'error', text: String(e?.message ?? e)},
      );
    } finally {
      setOtaBusy(false);
    }
  };

  useEffect(() => {
    checkUpdater();
    return () => {
      // leaving the screen: stop an unfinished transfer and release the channel
      abortRef.current?.abort();
      transportRef.current?.close();
      clientRef.current = null;
      transportRef.current = null;
      setOtaBusy(false);
      // After an update the keyboard came back as a new device that the app does not know yet:
      // leaving the page reloads the app (at the page the person went to), like "Reload VIA" does.
      if (doneRef.current) {
        window.location.reload();
      }
    };
  }, [api]);

  // The list of firmware files that come with the app (public/firmware/index.json)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `${import.meta.env.BASE_URL}firmware/index.json`,
          {cache: 'no-store'},
        );
        if (!response.ok) return;
        const list: ServerList = await response.json();
        const entries = (list.firmware ?? []).filter(
          (f) => f && SAFE_FILE.test(f.file) && typeof f.version === 'string',
        );
        const latest =
          entries.find((f) => f.file === list.latest) ?? entries[0] ?? null;
        if (!cancelled) {
          setServerList(entries);
          setLatestFile(latest ? latest.file : null);
        }
      } catch (_) {
        // no list, or not JSON (a missing file may answer with the app's own page): nothing to offer
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadServerFirmware = async (entry: ServerFirmware) => {
    const id = ++loadIdRef.current;
    setMessage(null);
    try {
      const response = await fetch(
        `${import.meta.env.BASE_URL}firmware/${entry.file}`,
        {cache: 'no-store'},
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      if (id !== loadIdRef.current) return; // another choice was made meanwhile
      await loadImage(buffer, entry.file);
    } catch (e: any) {
      if (id !== loadIdRef.current) return;
      setFile(null);
      setMessage({
        ok: false,
        text: `${t('Could not get the firmware from the server.')} ${String(e?.message ?? e)}`,
      });
    }
  };

  // One firmware at a time: a new choice clears what the previous one loaded
  const pickFirmware = (value: string) => {
    if (locked || value === selected) return;
    loadIdRef.current++; // drops a download that is still running
    setSelected(value);
    setFile(null);
    setMessage(null);
    setProgress(null);
    const entry = serverList.find((f) => f.file === value);
    if (entry) loadServerFirmware(entry);
  };

  const chooseFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    await loadImage(await chosen.arrayBuffer(), chosen.name);
  };

  // Reads and checks a firmware image, whether it was chosen or fetched. The version is read from the data.
  const loadImage = async (buffer: ArrayBuffer, name: string) => {
    setMessage(null);
    setProgress(null);
    try {
      const parsed = parseUf2(buffer);
      const maxImage = info.kind === 'ready' ? info.info.maxImage : undefined;
      const problems = validateImage(parsed.image, maxImage);
      setFile({
        name,
        parsed,
        label: findFirmwareLabel(parsed.image),
        problems,
      });
      setPhase('idle');
    } catch (e: any) {
      setFile(null);
      setMessage({ok: false, text: String(e?.message ?? e)});
    }
  };

  // One run: send the firmware, let the keyboard check it, install it, wait until it is back.
  const upload = async () => {
    if (!file || !api) return;
    const {client, transport} = getClient();
    const abort = new AbortController();
    abortRef.current = abort;
    setPhase('sending');
    setMessage(null);
    setProgress(null);
    setOtaBusy(true);
    let installing = false;
    try {
      // Nothing else may talk to the keyboard meanwhile: the whole run holds the command queue
      await api.runExclusive(async () => {
        try {
          await stage(client, file.parsed.image, {
            signal: abort.signal,
            onLog: logStep,
            onProgress: (p) => {
              // the keyboard takes about 40 packets a second: do not redraw for every one
              const now = performance.now();
              if (now - lastProgressRef.current > 150 || p.done === p.total) {
                lastProgressRef.current = now;
                setProgress(p);
              }
            },
          });
          if (abort.signal.aborted) throw new OtaError('Cancelled.');
        } catch (e) {
          try {
            await client.abort();
          } catch (_) {
            // the keyboard may be gone; the message below says what happened
          }
          throw e;
        }

        // The keyboard now holds a checked copy. From here it installs it and restarts, and it
        // disappears for a few seconds: the app must not tear the screen down meanwhile.
        installing = true;
        abortRef.current = null;
        setPhase('applying');
        usbDetect.shouldMonitor = false;
        await apply(client, transport, file.parsed.size, {onLog: logStep});
      });
      setPhase('done');
      doneRef.current = true;
      setMessage({
        ok: true,
        text: t('Firmware updated successfully!'),
      });
    } catch (e: any) {
      if (installing) {
        setPhase('idle');
        setMessage({ok: false, text: String(e?.message ?? e)});
      } else {
        setPhase('idle');
        setMessage({
          ok: false,
          text:
            abort.signal.aborted && e?.message === 'Cancelled.'
              ? t('Cancelled. No firmware changes were made.')
              : `${String(e?.message ?? e)} ${t('The keyboard still runs its old firmware.')}`,
        });
      }
    } finally {
      // the app watches plugging and unplugging again, whatever the outcome
      if (installing) usbDetect.shouldMonitor = true;
      setOtaBusy(false);
      abortRef.current = null;
    }
  };

  // After the confirmation. Unsaved layer changes are resolved first (the restart would lose them).
  const confirmUpload = async (layerChanges?: 'save' | 'discard') => {
    setConfirmOpen(false);
    try {
      if (layerChanges === 'save') await dispatch(saveLayerChanges());
      if (layerChanges === 'discard') await dispatch(cancelLayerChanges());
    } catch (e) {
      setMessage({
        ok: false,
        text: t('Could not save the layer changes. Nothing was uploaded.'),
      });
      return;
    }
    await upload();
  };

  const selectedEntry = serverList.find((f) => f.file === selected);
  // the file chooser is available only for "User upload" (or when the server has no list)
  const userUpload = serverList.length === 0 || selected === USER_UPLOAD;
  const firmwareOptions = [
    ...serverList.map((f) => ({
      label: `${f.version}${f.file === latestFile ? ` (${t('latest')})` : ''}`,
      value: f.file,
    })),
    {label: '--- User upload ---', value: USER_UPLOAD},
  ];

  const ready = info.kind === 'ready';
  // nothing may be changed while an update runs, or after it finished (the app must reload first)
  const locked = phase !== 'idle';
  const canSend =
    ready &&
    !!file &&
    file.problems.length === 0 &&
    phase === 'idle';
  const percent = progress ? (progress.done / progress.total) * 100 : 0;

  return (
    <SpanOverflowCell>
      <FirmwarePane>
        <Container>
          <PaneTitle>{t('Firmware update')}</PaneTitle>
          <CurrentFirmware>
            {t('Current firmware:')} {keyboardName ? `${keyboardName} - ` : ''}
            {fwVersion === undefined ? '...' : fwVersion ?? t('unknown')}
          </CurrentFirmware>

          <Block>
            {!api && t('No keyboard is connected.')}
            {api && info.kind === 'checking' && t('Checking the keyboard...')}
            {info.kind === 'none' &&
              t('The current firmware does not support web-updater')}
          </Block>
          {info.kind === 'ready' && info.info.maxImage === 0 && (
            <Block>
              <ErrorMessage>
                {t('The keyboard refuses updates (flash chip not recognised, or no room).')}
              </ErrorMessage>
            </Block>
          )}
          {info.kind === 'error' && (
            <Block>
              <ErrorMessage>{info.text}</ErrorMessage>
              <Buttons>
                <AccentButton onClick={checkUpdater}>{t('Try again')}</AccentButton>
              </Buttons>
            </Block>
          )}

          {ready && (
            <>
              {serverList.length > 0 && (
                <NarrowRow>
                  <Label>{t('Firmware')}</Label>
                  <Detail style={{flexShrink: 0}}>
                    <AccentSelect
                      {...({width: 300} as object)}
                      isDisabled={locked}
                      isSearchable={false}
                      placeholder={t('Choose file...')}
                      value={
                        firmwareOptions.find((o) => o.value === selected) ??
                        null
                      }
                      options={firmwareOptions}
                      onChange={(option: any) => {
                        if (option) pickFirmware(option.value);
                      }}
                    />
                  </Detail>
                </NarrowRow>
              )}
              {selectedEntry?.notes && <Block>{selectedEntry.notes}</Block>}
              {selectedEntry &&
                selectedEntry.file === latestFile &&
                fwVersion === selectedEntry.version && (
                  <Block>
                    {t('Your keyboard is already running the latest firmware version.')}
                  </Block>
                )}

              {userUpload && (
                <NarrowRow>
                  <FileLabel title={file?.name}>
                    {file ? file.name : t('Firmware file (.uf2)')}
                  </FileLabel>
                  <Detail style={{flexShrink: 0}}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".uf2"
                      style={{display: 'none'}}
                      onChange={(e) => {
                        chooseFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <AccentButton
                      disabled={locked}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('Choose file')}
                    </AccentButton>
                  </Detail>
                </NarrowRow>
              )}

              {file && (
                <Block>
                  <div>
                    {file.label ?? t('Version unknown')} - {kb(file.parsed.size)}{' '}
                    - CRC {file.parsed.crc.toString(16).padStart(8, '0')}
                  </div>
                  {file.problems.length > 0 && (
                    <ErrorMessage>
                      {file.problems.map((p) => (
                        <div key={p}>{p}</div>
                      ))}
                    </ErrorMessage>
                  )}
                  {file.parsed.warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                  {phase === 'idle' &&
                    file.problems.length === 0 &&
                    file.parsed.warnings.length === 0 && (
                      <SuccessMessage>
                        {t('Firmware verified. Ready to flash.')}
                      </SuccessMessage>
                    )}
                </Block>
              )}

              {phase === 'sending' && progress && (
                <Block>
                  <Bar>
                    <BarFill style={{width: `${percent}%`}} />
                  </Bar>
                  {percent < 100
                    ? t('Sending: {{percent}}%', {percent: percent.toFixed(0)})
                    : t('The keyboard is checking the firmware...')}
                </Block>
              )}

              {phase === 'idle' && (
                <Buttons>
                  <AccentButton
                    disabled={!canSend}
                    onClick={() => setConfirmOpen(true)}
                  >
                    {t('Upload firmware')}
                  </AccentButton>
                </Buttons>
              )}

              {phase === 'sending' && percent < 100 && (
                <Buttons>
                  <AccentButton onClick={() => abortRef.current?.abort()}>
                    {t('Cancel')}
                  </AccentButton>
                </Buttons>
              )}

              {phase === 'applying' && (
                <Block>
                  {t('The keyboard is installing the firmware and will restart. Do not unplug it.')}
                </Block>
              )}

              {phase === 'done' && (
                <Buttons>
                  <AccentButton
                    onClick={() => {
                      // back to the start page (Configure), not the Firmware page
                      window.location.assign(import.meta.env.BASE_URL);
                    }}
                  >
                    {t('Reload VIA')}
                  </AccentButton>
                </Buttons>
              )}
            </>
          )}

          {confirmOpen && (
            <ModalBackground onClick={() => setConfirmOpen(false)}>
              <ModalContainer onClick={(e) => e.stopPropagation()}>
                <PromptText>
                  <div>{t('Do not unplug your keyboard during the process.')}</div>
                  <div>{t('All settings and keymaps will be preserved.')}</div>
                </PromptText>
                {layersPending && (
                  <ErrorMessage>
                    {t('Layer changes are not saved and would be lost when the keyboard restarts.')}
                  </ErrorMessage>
                )}
                <Buttons>
                  {layersPending ? (
                    <>
                      <AccentButton onClick={() => confirmUpload('save')}>
                        {t('Save changes and upload')}
                      </AccentButton>
                      <AccentButton onClick={() => confirmUpload('discard')}>
                        {t('Discard changes and upload')}
                      </AccentButton>
                    </>
                  ) : (
                    <AccentButton onClick={() => confirmUpload()}>
                      {t('Upload')}
                    </AccentButton>
                  )}
                  <AccentButton onClick={() => setConfirmOpen(false)}>
                    {t('Cancel')}
                  </AccentButton>
                </Buttons>
              </ModalContainer>
            </ModalBackground>
          )}

          {message && (
            <Block>
              {message.ok ? (
                <SuccessMessage>{message.text}</SuccessMessage>
              ) : (
                <ErrorMessage>{message.text}</ErrorMessage>
              )}
            </Block>
          )}
        </Container>
      </FirmwarePane>
    </SpanOverflowCell>
  );
};
