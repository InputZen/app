// Client for the BuildBox in-firmware updater, carried over the via_extra channel (0xE0),
// ops 0x80..0x86 (PROTOCOL.md rev 16, "Firmware updater"). Ported from the firmware session's kit
// (firmware-ota/js/ota-protocol.js). It needs a transport with
//   exchange(bytes, timeoutMs) -> Uint8Array(32)   one 32-byte request, one 32-byte reply
//   probe() -> boolean                             true when the keyboard answers right now

export const VIA_EXTRA_CMD = 0xe0;
export const VIA_EXTRA_VERSION = 1;
export const REPORT_SIZE = 32;

export const OP = {
  INFO: 0x80,
  BEGIN: 0x81,
  WRITE: 0x82,
  FINISH: 0x83,
  STATUS: 0x84,
  APPLY: 0x85,
  ABORT: 0x86,
} as const;

export const STATE = {IDLE: 0, RECEIVING: 1, STAGED: 2, APPLYING: 3} as const;
export const STATE_NAME = ['idle', 'receiving', 'staged', 'applying'];

export const STATUS = {
  OK: 0x00,
  UNKNOWN_OP: 0x01,
  BAD_ARGS: 0x02,
  BUSY: 0x03,
  UNSUPPORTED_VERSION: 0x04,
  STORAGE_ERROR: 0x05,
  BAD_STATE: 0x10,
  BAD_OFFSET: 0x11,
  TOO_BIG: 0x12,
  FLASH_ERROR: 0x13,
  CRC_MISMATCH: 0x14,
} as const;
const STATUS_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(STATUS).map(([k, v]) => [v, k]),
);

export interface OtaTransportLike {
  exchange(bytes: number[], timeoutMs: number): Promise<Uint8Array>;
  probe(): Promise<boolean>;
}

export class OtaError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'OtaError';
    this.status = status;
  }
}

export type OtaInfo = {
  proto: number;
  state: number;
  maxImage: number;
  chunk: number;
  flashKB: number;
};

const u32 = (v: number) => [
  v & 0xff,
  (v >>> 8) & 0xff,
  (v >>> 16) & 0xff,
  (v >>> 24) & 0xff,
];
const readU32 = (a: Uint8Array, i: number) =>
  (a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24)) >>> 0;

export class OtaClient {
  transport: OtaTransportLike;
  timeoutMs: number;
  retries: number;
  // total repeats so far, shown in the UI
  retryCount = 0;

  // retries: how many times a request is repeated after a timeout (all ops except APPLY are safe to repeat)
  constructor(
    transport: OtaTransportLike,
    {timeoutMs = 600, retries = 4}: {timeoutMs?: number; retries?: number} = {},
  ) {
    this.transport = transport;
    this.timeoutMs = timeoutMs;
    this.retries = retries;
  }

  // Sends [E0, ver, op, ...args], checks the echo and returns { status, data }.
  // The reply is the request echoed back, then the status byte, then the data.
  async request(
    op: number,
    args: number[] = [],
    {retry = true}: {retry?: boolean} = {},
  ): Promise<{status: number; data: Uint8Array}> {
    const req = [VIA_EXTRA_CMD, VIA_EXTRA_VERSION, op, ...args];
    if (req.length >= REPORT_SIZE) {
      throw new OtaError('Request too long for one report.');
    }
    let lastError: Error | null = null;
    const attempts = retry ? this.retries + 1 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) this.retryCount++;
      let reply: Uint8Array;
      try {
        reply = await this.transport.exchange(req, this.timeoutMs);
      } catch (e: any) {
        lastError = e;
        continue; // timeout: try again
      }
      for (let i = 0; i < req.length; i++) {
        if (reply[i] !== req[i]) {
          throw new OtaError(
            'The keyboard did not understand the updater command. Is this firmware new enough to include the updater?',
          );
        }
      }
      return {status: reply[req.length], data: reply.subarray(req.length + 1)};
    }
    throw new OtaError(
      `No reply from the keyboard (${lastError ? lastError.message : 'timeout'}).`,
    );
  }

  async call(
    op: number,
    args: number[] = [],
    opts?: {retry?: boolean},
  ): Promise<Uint8Array> {
    const r = await this.request(op, args, opts);
    if (r.status !== STATUS.OK) {
      const name = STATUS_NAME[r.status] || '0x' + r.status.toString(16);
      throw new OtaError(
        `The keyboard refused the command: ${name}.`,
        r.status,
      );
    }
    return r.data;
  }

  async info(): Promise<OtaInfo> {
    const d = await this.call(OP.INFO, []);
    return {
      proto: d[0],
      state: d[1],
      maxImage: readU32(d, 2),
      chunk: d[6],
      flashKB: d[7] | (d[8] << 8),
    };
  }

  begin(size: number, crc: number) {
    return this.call(OP.BEGIN, [...u32(size), ...u32(crc)]);
  }

  write(offset: number, bytes: Uint8Array) {
    return this.call(OP.WRITE, [...u32(offset), bytes.length, ...bytes]);
  }

  async finish(): Promise<{status: number; crc: number}> {
    // The keyboard checks the CRC of what it staged. Not an error here: the caller decides.
    const r = await this.request(OP.FINISH, []);
    return {status: r.status, crc: readU32(r.data, 0)};
  }

  async status(): Promise<{state: number; next: number}> {
    const d = await this.call(OP.STATUS, []);
    return {state: d[0], next: readU32(d, 1)};
  }

  // After the reply the keyboard restarts, so a lost reply is expected: never repeat this one.
  async apply(size: number) {
    try {
      await this.call(OP.APPLY, [...u32(size), 0xa5, 0x5a], {retry: false});
    } catch (e) {
      if (e instanceof OtaError && e.status !== null) throw e; // a real refusal
      // timeout / disconnect: the keyboard is probably already restarting
    }
  }

  abort() {
    return this.call(OP.ABORT, []);
  }
}
