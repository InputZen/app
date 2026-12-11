// Transport for the firmware updater on top of the app's own HID connection.
//
// Why not the app's command queue: that queue waits for a reply with no timeout, and after APPLY the keyboard
// restarts and never answers, so the queue would hang. The updater needs timeouts and retries instead.
//
// Sending goes through the app's HID object (so the app's own state stays correct). Replies are claimed with an
// input-report handler, so they never reach the app's reply buffer (a stray report there would be taken as the
// answer to the next normal command). After the keyboard restarts the browser gives a NEW HIDDevice object for it:
// probe() then switches to that device and listens to it directly.
import {OP, REPORT_SIZE, type OtaTransportLike} from './ota-protocol';
import {VIA_EXTRA_CMD} from '../via-extra';

// A reply of the updater (via_extra, ops 0x80..0x86), whichever request it answers
const isUpdaterReply = (report: Uint8Array) =>
  report[0] === VIA_EXTRA_CMD && report[2] >= OP.INFO && report[2] <= OP.ABORT;

// The reply starts with the request echoed back (the request header is enough to tell them apart)
const echoes = (reply: Uint8Array, request: number[]) =>
  request.slice(0, 8).every((byte, i) => reply[i] === byte);
const RAW_HID_USAGE_PAGE = 0xff60;
const RAW_HID_USAGE = 0x61;

type AppHid = {
  write(bytes: number[]): Promise<void>;
  addInputReportHandler(handler: (message: Uint8Array) => boolean): () => void;
  _hidDevice?: {_device: HIDDevice};
};

export class OtaTransport implements OtaTransportLike {
  private hid: AppHid;
  private pending: ((data: Uint8Array) => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private removeHandler: () => void;
  // set once the keyboard came back with a new device object
  private raw: HIDDevice | null = null;
  private vendorId: number;
  private productId: number;

  constructor(hid: AppHid) {
    this.hid = hid;
    const device = hid._hidDevice?._device;
    this.vendorId = device?.vendorId ?? -1;
    this.productId = device?.productId ?? -1;
    this.removeHandler = hid.addInputReportHandler((message) => {
      const report = message.slice(0, REPORT_SIZE);
      if (this.pending) {
        this.pending(report);
        return true;
      }
      // a late updater reply with nobody waiting: keep it out of the app's reply buffer
      return isUpdaterReply(report);
    });
  }

  private onRawInput = (e: HIDInputReportEvent) => {
    if (this.pending) {
      this.pending(
        new Uint8Array(
          e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + REPORT_SIZE),
        ),
      );
    }
  };

  // Stops listening. Call when the updater screen is left.
  close() {
    this.removeHandler();
    if (this.raw) this.raw.removeEventListener('inputreport', this.onRawInput);
  }

  private send(data: Uint8Array): Promise<void> {
    if (this.raw) return this.raw.sendReport(0, data);
    // the app's HID object expects the report id first
    return this.hid.write([0, ...data]);
  }

  // One request, one reply. Calls are serialized so replies cannot be mixed up.
  exchange(bytes: number[], timeoutMs = 600): Promise<Uint8Array> {
    const run = () =>
      new Promise<Uint8Array>((resolve, reject) => {
        const data = new Uint8Array(REPORT_SIZE);
        data.set(bytes);
        const timer = setTimeout(() => {
          this.pending = null;
          reject(new Error('timeout'));
        }, timeoutMs);
        this.pending = (d) => {
          // a late reply to an earlier request that timed out: drop it and keep waiting
          if (isUpdaterReply(d) && !echoes(d, bytes)) return;
          clearTimeout(timer);
          this.pending = null;
          resolve(d);
        };
        this.send(data).catch((e) => {
          clearTimeout(timer);
          this.pending = null;
          reject(e);
        });
      });
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  private async findDevice(): Promise<HIDDevice | undefined> {
    const devices = await navigator.hid.getDevices();
    return devices.find(
      (d) =>
        d.vendorId === this.vendorId &&
        d.productId === this.productId &&
        d.collections.some(
          (c) => c.usagePage === RAW_HID_USAGE_PAGE && c.usage === RAW_HID_USAGE,
        ),
    );
  }

  // True when the keyboard answers a request right now (INFO: any reply at all means it is alive).
  async probe(timeoutMs = 500): Promise<boolean> {
    try {
      const found = await this.findDevice();
      if (!found) return false;
      const current = this.raw ?? this.hid._hidDevice?._device;
      if (found !== current) {
        if (this.raw) this.raw.removeEventListener('inputreport', this.onRawInput);
        this.raw = found;
        found.addEventListener('inputreport', this.onRawInput);
      }
      if (!found.opened) await found.open();
      await this.exchange([0xe0, 1, 0x80], timeoutMs);
      return true;
    } catch (_) {
      return false;
    }
  }
}
