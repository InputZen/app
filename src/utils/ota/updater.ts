// Update orchestration, independent of the UI and of the transport (ported from firmware-ota/js/updater.js).
//   stage():  INFO -> BEGIN -> WRITE ... -> FINISH   (the keyboard keeps running its old firmware)
//   apply():  APPLY, then the keyboard copies the staged image over itself and restarts
import {
  OtaClient,
  OtaError,
  STATE,
  STATE_NAME,
  STATUS,
  type OtaTransportLike,
} from './ota-protocol';
import {crc32} from './crc32';

// 32-byte report - 3 header - 5 write header - 1 status byte
export const MAX_CHUNK = 23;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type StageProgress = {done: number; total: number};

export type StageOptions = {
  onProgress?: (p: StageProgress) => void;
  onLog?: (text: string) => void;
  signal?: AbortSignal;
};

// image: the firmware as one flat byte array
export async function stage(
  client: OtaClient,
  image: Uint8Array,
  {onProgress = () => {}, onLog = () => {}, signal}: StageOptions = {},
) {
  const info = await client.info();
  onLog(
    `Keyboard updater v${info.proto}, state ${STATE_NAME[info.state] || info.state}, ` +
      `flash ${info.flashKB} KB, max image ${info.maxImage} bytes, chunk ${info.chunk} bytes.`,
  );
  if (info.proto !== 1) {
    throw new OtaError(`Unsupported updater protocol version ${info.proto}.`);
  }
  if (info.maxImage === 0) {
    throw new OtaError(
      `The keyboard says updating is not safe on this board (flash chip not recognised, or no room: it reports ${info.flashKB} KB of flash).`,
    );
  }
  if (image.length > info.maxImage) {
    throw new OtaError(
      `The firmware (${image.length} bytes) does not fit the staging area (${info.maxImage} bytes).`,
    );
  }
  if (info.state === STATE.APPLYING) {
    throw new OtaError('The keyboard is busy applying an update.');
  }

  const chunk = Math.max(1, Math.min(info.chunk || MAX_CHUNK, MAX_CHUNK));
  const crc = crc32(image);

  if (info.state !== STATE.IDLE) {
    onLog('Discarding a previous unfinished update...');
    await client.abort();
  }
  await client.begin(image.length, crc);
  onLog(
    `Staging ${image.length} bytes (CRC ${crc.toString(16).padStart(8, '0')}), ${chunk} bytes per packet...`,
  );

  let offset = 0;
  let sinceCheck = 0;
  while (offset < image.length) {
    if (signal && signal.aborted) throw new OtaError('Cancelled.');
    const part = image.subarray(offset, Math.min(offset + chunk, image.length));
    try {
      await client.write(offset, part);
    } catch (e: any) {
      // Say where it stopped and whether the keyboard is still alive: that tells a hang from a refusal
      onLog(
        `Write failed at offset ${offset} (packet ${Math.floor(offset / chunk) + 1}): ${e.message}`,
      );
      try {
        const s = await client.status();
        onLog(
          `The keyboard still answers: state ${STATE_NAME[s.state] || s.state}, it holds ${s.next} bytes.`,
        );
      } catch (_) {
        onLog(
          'The keyboard no longer answers at all. It has probably stopped (crash during a flash write); unplug and replug it.',
        );
      }
      throw e;
    }
    offset += part.length;
    sinceCheck++;
    if (sinceCheck >= 512) {
      // every ~12 KB confirm the keyboard agrees where we are
      sinceCheck = 0;
      const s = await client.status();
      if (s.next !== offset) {
        throw new OtaError(
          `The keyboard is at offset ${s.next} but we are at ${offset}.`,
        );
      }
    }
    onProgress({done: offset, total: image.length});
  }

  onLog('Asking the keyboard to verify the staged image...');
  const fin = await client.finish();
  if (fin.status === STATUS.CRC_MISMATCH) {
    throw new OtaError(
      `The keyboard computed CRC ${fin.crc.toString(16)} instead of ${crc.toString(16)}: the transfer was corrupted. Nothing was changed.`,
      fin.status,
    );
  }
  if (fin.status !== STATUS.OK) {
    throw new OtaError(
      `Verify failed with status 0x${fin.status.toString(16)}.`,
      fin.status,
    );
  }
  if (fin.crc !== crc) {
    throw new OtaError('The keyboard reported a different CRC than expected.');
  }
  onLog(
    `Verified: the keyboard holds an identical copy (${client.retryCount} packet repeats).`,
  );
  return {size: image.length, crc};
}

// Starts the apply step, then waits for the keyboard to go down and come back.
// The keyboard is silent for a few seconds while it copies the image, and USB may not report a disconnect until it
// resets, so "the device is still listed" is not proof it is back: we must SEE it stop answering, then answer again.
export async function apply(
  client: OtaClient,
  transport: OtaTransportLike,
  size: number,
  {
    onLog = () => {},
    reconnectMs = 30000,
    neverDownMs = 10000,
  }: {onLog?: (text: string) => void; reconnectMs?: number; neverDownMs?: number} = {},
) {
  const s = await client.status();
  if (s.state !== STATE.STAGED) {
    throw new OtaError(
      `Nothing is staged (state: ${STATE_NAME[s.state] || s.state}).`,
    );
  }
  onLog(
    'Applying: the keyboard will stop responding and restart. Do not unplug it.',
  );
  await client.apply(size);

  const t0 = Date.now();
  let downAt = 0;
  for (;;) {
    await sleep(400);
    const alive = await transport.probe();
    const now = Date.now();
    if (!alive && !downAt) {
      downAt = now;
      onLog('The keyboard stopped answering: it is copying the new firmware...');
    } else if (alive && downAt) {
      onLog(`The keyboard is back after ${((now - downAt) / 1000).toFixed(1)} s.`);
      return;
    } else if (alive && now - t0 > neverDownMs) {
      throw new OtaError(
        'The keyboard never stopped answering, so the update was probably not started.',
      );
    }
    if (now - t0 > reconnectMs) {
      throw new OtaError(
        'The keyboard did not come back. Unplug it and plug it in again; if it shows up as RPI-RP2, copy a .uf2 to it.',
      );
    }
  }
}
