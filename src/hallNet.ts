// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The organiser's own network. Clubs run JudoShiai on a closed one, and one computer is on another
 * network too, for the internet. With HALL_NET (192.168.1.0/24) this program looks for the hall's
 * programs, and answers, on that network only. Without it: on every network it has.
 */
import net from "node:net";
import os from "node:os";

export type HallNet = { has: (address: string) => boolean };

export function hallNet(text: string | undefined): HallNet {
  if (text === undefined || text === "") return { has: () => true };
  const [address = "", bits = ""] = text.split("/");
  if (!net.isIPv4(address) || !/^\d{1,2}$/.test(bits) || Number(bits) < 8 || Number(bits) > 32)
    throw new Error("HALL_NET must be a network such as 192.168.1.0/24.");
  const list = new net.BlockList();
  list.addSubnet(address, Number(bits));
  return { has: (a) => list.check(a.replace(/^::ffff:/i, "")) };
}

/** Read once: every part of the program must mean the same network. */
const ours = hallNet(process.env["HALL_NET"]);

/** This computer's addresses on the hall's network. */
export const myAddresses = () =>
  Object.values(os.networkInterfaces()).flatMap((x) => (x ?? []).filter((a) => a.family === "IPv4" && !a.internal && ours.has(a.address)).map((a) => a.address));

/** Closes what comes from any other network, by the sender: a cable may not be in yet when we start. */
export function hallOnly<T extends net.Server>(server: T, hall: HallNet = ours): T {
  server.prependListener("connection", (s: net.Socket) => {
    const from = s.remoteAddress ?? "";
    if (!from.startsWith("127.") && from !== "::1" && !from.startsWith("::ffff:127.") && !hall.has(from)) s.destroy();
  });
  return server;
}
