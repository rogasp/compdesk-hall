// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Listens to one JudoTimer, as its own second displays do. It says nothing to the timer. It must
 * always read at once: the timer waits for a listener that has stopped reading (see docs/follow.md).
 */
import net from "node:net";
import type { Code } from "./faults.ts";
import { LIVE_PORT, reader, TYPE, type Format, type Label } from "./wire.ts";

const CONNECT_MS = 3_000;
const AGAIN_MS = 3_000;
/** A timer without a free place closes at once and says nothing. */
const TURNED_AWAY_MS = 1_500;

export type LinkNews = { up: true; format: Format } | { up: false; code: Code; error?: string };

export class TimerLink {
  readonly address: string;
  private readonly port: number;
  private readonly onNews: (n: LinkNews) => void;
  private readonly onLabel: (l: Label) => void;
  private socket: net.Socket | null = null;
  private again: NodeJS.Timeout | undefined;
  private closed = false;
  private wasUp = false;

  constructor(address: string, onNews: (n: LinkNews) => void, onLabel: (l: Label) => void, port = LIVE_PORT) {
    this.address = address;
    this.port = port;
    this.onNews = onNews;
    this.onLabel = onLabel;
    this.connect();
  }
  close(): void {
    this.closed = true;
    clearTimeout(this.again);
    this.socket?.destroy();
  }

  private connect(): void {
    const [host = "", port] = this.address.split(":");
    const socket = net.connect({ host, port: port === undefined ? this.port : Number(port) });
    this.socket = socket;
    let connected = 0;
    let format: Format | null = null;
    let why: { code: Code; error?: string } | null = null;
    const late = setTimeout(() => {
      why = { code: this.wasUp ? "TIMER-6" : "TIMER-2" };
      socket.destroy();
    }, CONNECT_MS);
    socket.on("connect", () => {
      clearTimeout(late);
      connected = Date.now();
      // A cable that is pulled says nothing: this finds it out in about 13 seconds.
      socket.setKeepAlive(true, 3_000);
    });
    socket.on("error", (e: NodeJS.ErrnoException) => {
      const error = e.code ?? "ERROR";
      why ??= { code: this.wasUp ? "TIMER-6" : error === "ECONNREFUSED" ? "TIMER-3" : error === "ETIMEDOUT" ? "TIMER-2" : "TIMER-6", error };
    });
    socket.on("data", reader((m) => {
      if (!m.ok) {
        if (m.format === null) return;
        why = { code: "TIMER-4" };
        socket.destroy();
        return;
      }
      if (m.type !== TYPE.LABEL || m.label === undefined) return;
      if (format === null) {
        format = m.format;
        this.wasUp = true;
        this.onNews({ up: true, format });
      }
      this.onLabel(m.label);
    }));
    socket.on("close", () => {
      clearTimeout(late);
      if (this.closed) return;
      const silent = format === null && connected !== 0;
      const code: Code = silent && why?.code !== "TIMER-4" && Date.now() - connected < TURNED_AWAY_MS ? "TIMER-5" : (why?.code ?? "TIMER-6");
      this.onNews({ up: false, code, ...(why?.error === undefined ? {} : { error: why.error }) });
      this.again = setTimeout(() => this.connect(), AGAIN_MS);
    });
  }
}
