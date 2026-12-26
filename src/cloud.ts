// SPDX-License-Identifier: GPL-3.0-or-later
/** CompDesk's cloud through its device API only: pairing, the mats' packages and the outbox. */
import type { MatPackage } from "@compdesk/mat-package";
import type { Hall } from "./hall.ts";
import type { Answer, Me, Pairing, Result, Store } from "./store.ts";

const ASK_MS = 5_000;
const TIMEOUT_MS = 10_000;
const BATCH = 50;

type Outcome = { id: string; outcome: "saved" | "already" | "conflict" | "refused"; reason?: string };
export class CloudError extends Error {
  readonly status: number;
  constructor(status: number, text: string) {
    super(text);
    this.status = status;
  }
}

export async function call<T>(cloud: string, token: string | null, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(new URL(`/api${path}`, cloud), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new CloudError(res.status, `${String(res.status)} from ${path}`);
  return (await res.json()) as T;
}

/** Only https, except to this computer or an address of a closed test. */
export function cloudAddress(text: string, allowHttp = false): string {
  const url = new URL(text);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && (local || allowHttp)))
    throw new Error("the cloud's address must start with https://");
  return url.origin;
}

export async function claim(cloud: string, code: string, name: string): Promise<Pairing> {
  const got = await call<{ token: string; deviceId: string; eventId: string }>(cloud, null, "POST", "/devices/pair", { code, name, allMats: true });
  return { cloud, token: got.token, deviceId: got.deviceId, eventId: got.eventId };
}
export async function pair(store: Store, cloud: string, code: string, name: string): Promise<void> {
  const had = store.pairing;
  const got = await claim(cloud, code, name);
  // One folder, one competition: another event's matches must not mix with results waiting here.
  if (had !== null && had.eventId !== got.eventId)
    throw new Error("this folder belongs to another competition; start with a new --data folder");
  store.pairing = got;
}

export class Cloud {
  state: "not-paired" | "starting" | "online" | "offline" | "unpaired" = "starting";
  /** When the cloud last answered. */
  heard: number | null = null;
  problem: string | null = null;
  private rev: string | null = null;
  private served = "";
  private running = false;
  private again = false;
  private timer: NodeJS.Timeout | undefined;
  private readonly store: Store;
  private readonly hall: Hall;
  private readonly log: (text: string) => void;
  private readonly changed: (mats: readonly number[]) => void;

  constructor(store: Store, hall: Hall, log: (text: string) => void, changed: (mats: readonly number[]) => void) {
    this.store = store;
    this.hall = hall;
    this.log = log;
    this.changed = changed;
  }

  start(): void {
    void this.round();
    this.timer = setInterval(() => void this.round(), ASK_MS);
  }
  stop(): void {
    clearInterval(this.timer);
  }

  /** Sends what waits and asks what is new. Called every few seconds and after each result. */
  async round(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.once();
      } while (this.again);
    } finally {
      this.running = false;
    }
  }

  private set(state: Cloud["state"], why = ""): void {
    if (state !== this.state) this.log(`cloud: ${state}${why === "" ? "" : ` (${why})`}`);
    this.state = state;
  }

  private async once(): Promise<void> {
    const p = this.store.pairing;
    if (p === null) return this.set("not-paired");
    try {
      const me = await call<Me & Record<string, unknown>>(p.cloud, p.token, "GET", "/device/me");
      const was = this.hall.mats;
      this.hall.setMe({ eventName: me.eventName, matCount: me.matCount, judoshiaiMats: me.judoshiaiMats });
      await this.send(p);
      await this.fetchPackages(p);
      this.heard = Date.now();
      this.set("online");
      this.changed(this.hall.mats.filter((m) => !was.includes(m)));
    } catch (e) {
      if (e instanceof CloudError && e.status === 401) return this.set("unpaired", "the pairing was ended in CompDesk");
      const why = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
      this.set("offline", why);
    }
  }

  private async send(p: Pairing): Promise<void> {
    for (;;) {
      // A result for a mat where the mode is off waits until it is on again.
      const batch = this.hall.unsent.filter((r) => this.hall.mats.includes(r.mat)).slice(0, BATCH);
      if (batch.length === 0) return;
      let outcomes: Outcome[];
      try {
        outcomes = await this.post(p, batch);
      } catch (e) {
        if (!(e instanceof CloudError) || e.status !== 400) throw e;
        // One the cloud cannot read must not stop the others.
        outcomes = [];
        for (const r of batch)
          try {
            outcomes.push(...(await this.post(p, [r])));
          } catch (x) {
            if (!(x instanceof CloudError) || x.status !== 400) throw x;
            outcomes.push({ id: r.id, outcome: "refused", reason: "not-understood" });
          }
      }
      let done = 0;
      for (const o of outcomes) {
        if (!batch.some((r) => r.id === o.id) || (o.outcome === "refused" && o.reason === "mode-off")) continue;
        const a: Answer = { k: "answer", id: o.id, outcome: o.outcome, ...(o.reason === undefined ? {} : { reason: o.reason }) };
        this.hall.answer(a);
        done++;
        this.log(`cloud: ${batch.find((r) => r.id === o.id)?.matchId ?? ""} ${o.outcome}${o.reason === undefined ? "" : ` (${o.reason})`}`);
      }
      if (done === 0) return;
    }
  }

  private async post(p: Pairing, batch: readonly Result[]): Promise<Outcome[]> {
    const results = batch.map(({ id, matchId, mat, digest, at, program, score }) => ({ id, matchId, mat, digest, at, program, score }));
    return (await call<{ results: Outcome[] }>(p.cloud, p.token, "POST", "/device/reported-results", { results })).results;
  }

  private async fetchPackages(p: Pairing): Promise<void> {
    // Read before the packages: a change in between means one fetch too many, never one too few.
    const { queueRev } = await call<{ queueRev: string | null }>(p.cloud, p.token, "GET", "/device/queue-rev");
    const mats = this.hall.mats;
    if (queueRev !== null && queueRev === this.rev && this.served === mats.join()) return;
    const problems: string[] = [];
    for (const mat of mats) {
      const got = await call<{ package: MatPackage | null; digest?: string; savedAt: string | null }>(p.cloud, p.token, "GET", `/device/package?mat=${String(mat)}`);
      // No saved schedule: what is on disk stays. An empty mat in a saved one is a fact.
      if (got.savedAt === null || got.digest === undefined) continue;
      const wrong = this.hall.setPackage(mat, { digest: got.digest, package: got.package, savedAt: got.savedAt });
      if (wrong !== null) problems.push(`mat ${String(mat)}: the package was not accepted (${wrong})`);
      this.log(`cloud: package for mat ${String(mat)}${wrong === null ? "" : ` REFUSED: ${wrong}`}`);
    }
    this.problem = problems.length === 0 ? null : problems.join("; ");
    this.rev = queueRev;
    this.served = mats.join();
    this.changed(mats);
  }
}
