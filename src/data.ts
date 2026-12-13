import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface Report {
  groups: { files: number; bytes: number; skipped: number }[];
  seen: number;
  skipped: number;
  ms: number;
  step: number;
  cancelled: boolean;
  direct: [string, number][];
  folders: [string, number, number][];
  largest: [number, string][];
}
interface Snapshot {
  host: string;
  os: string;
  kernel: string;
  model: string;
  temp: number | null;
  uptime: number;
  ticks: number;
  idle: number;
  ram: number;
  free: number;
  swap: number;
  swapFree: number;
  disk: number;
  used: number;
  rx: number;
  tx: number;
  processes: number;
}
export type Reading = Snapshot & { cpu?: number; down?: number; up?: number };
export function useMonitor(active: boolean, seconds: number) {
  const [samples, set] = useState<Reading[]>([]);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (!active) return;
    let stopped = false,
      timer: number,
      prev: Snapshot | undefined;
    async function poll() {
      if (!document.hidden) {
        try {
          const s = await invoke<Reading>("snapshot");
          if (stopped) return;
          if (prev && s.ticks > prev.ticks && s.uptime > prev.uptime) {
            s.cpu = Math.max(
              0,
              100 * (1 - (s.idle - prev.idle) / (s.ticks - prev.ticks)),
            );
            s.down = Math.max(0, s.rx - prev.rx) / (s.uptime - prev.uptime);
            s.up = Math.max(0, s.tx - prev.tx) / (s.uptime - prev.uptime);
          }
          prev = s;
          set((a) => [...a.slice(-29), s]);
          fail(false);
        } catch {
          if (!stopped) fail(true);
        }
      } else prev = undefined;
      if (!stopped) timer = window.setTimeout(poll, seconds * 1000);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, seconds]);
  return { samples, s: samples[samples.length - 1], error };
}
export function size(n?: number) {
  if (n == null || !Number.isFinite(n)) return "—";
  let i = 0;
  while (n >= 1024 && i < 4) {
    n /= 1024;
    i++;
  }
  return (
    Number(n.toFixed(i ? 2 : 0)) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][i]
  );
}
export const pages = [
  ["Tổng quan", "Overview"],
  ["Quét thông minh", "Smart Scan"],
  ["Dọn rác hệ thống", "System cleanup"],
  ["Phân tích ổ đĩa", "Disk analyzer"],
  ["Dọn dẹp Developer", "Developer cleanup"],
  ["Quản lý Docker", "Docker manager"],
  ["Quản lý Ollama", "Ollama manager"],
  ["Gỡ ứng dụng", "App Uninstaller"],
  ["Quản lý tiến trình", "Processes"],
  ["Dịch vụ hệ thống", "System services"],
  ["Ứng dụng khởi động", "Startup apps"],
  ["Lịch sử", "History"],
  ["Cài đặt", "Settings"],
];
export const groups = [
  ["Cache người dùng", "User cache"],
  ["Ảnh thu nhỏ", "Thumbnails"],
  ["Tệp tạm", "Temporary files"],
  ["Thùng rác", "Trash"],
  ["APT", "APT"],
  ["Nhật ký hệ thống", "System journal"],
  ["Cache trình duyệt", "Browser cache"],
  ["npm", "npm"],
  ["pip", "pip"],
  ["Gradle", "Gradle"],
  ["Cargo", "Cargo"],
  ["Docker BuildKit", "Docker BuildKit"],
  ["Tệp lớn ≥ 100 MiB", "Large files ≥ 100 MiB"],
];
