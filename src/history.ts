import { invoke } from "@tauri-apps/api/core";
import type { Report } from "./data";
export type Entry = {
  id: number;
  at: number;
  kind: string;
  action: string;
  target: string;
  status: string;
  bytes?: number;
  count?: number;
};
export let historyError = false;
export async function tracked<T = void>(
  kind: number,
  action: string,
  target: string,
  op: Promise<T>,
): Promise<T> {
  const event: Partial<Entry> = {
    kind: String(kind),
    action,
    target: target.slice(0, 180),
    status: "failed",
  };
  try {
    const result = await op;
    event.status = kind === 8 || kind === 9 ? "sent" : "ok";
    if (kind === 1 || kind === 3) {
      const r = result as Report;
      event.count = r.seen;
      event.bytes =
        kind === 1
          ? r.groups.slice(0, 12).reduce((n, g) => n + g.bytes, 0)
          : r.folders.reduce((n, f) => n + f[1], 0);
      if (r.cancelled) event.status = "cancelled";
    } else if (kind === 2 || kind === 4) {
      const r = result as { moved: number; bytes: number; skipped: number };
      event.count = r.moved;
      event.bytes = r.bytes;
      if (r.skipped) event.status = r.moved ? "partial" : "failed";
    }
    return result;
  } finally {
    if (localStorage.getItem("privateMode") !== "true") {
      try {
        await invoke("history_add", { event });
        historyError = false;
        window.dispatchEvent(new Event("history-update"));
      } catch {
        historyError = true;
        window.dispatchEvent(new Event("history-update"));
      }
    }
  }
}
