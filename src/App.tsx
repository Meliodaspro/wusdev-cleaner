import { StartupApps, Journal, Preferences } from "./Personal";
import { tracked } from "./history";
import { Uninstaller } from "./Uninstaller";
import { ActivityManager } from "./ActivityManager";
import { Manager } from "./Manager";
import { useEffect, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { motion } from "motion/react";
import { lazy, Suspense } from "react";
import {
  Images,
  LayoutDashboard,
  ScanLine,
  Trash2,
  ChartPie,
  CodeXml,
  Container,
  BrainCircuit,
  Blocks,
  Activity,
  Server,
  Rocket,
  History,
  Settings,
  Layers,
  Cpu,
  HardDrive,
  MemoryStick,
  Wifi,
  ShieldCheck,
  Moon,
  Sun,
  Monitor,
  ArrowDown,
  ArrowUp,
  Clock3,
} from "lucide-react";
import { groups, pages, size, useMonitor, type Report } from "./data";
import "./App.css";
import { Disk, useDisk } from "./Disk";
import { Cleanup } from "./Storage";

const Chart = lazy(() => import("./Chart"));
const icons = [
  LayoutDashboard,
  ScanLine,
  Trash2,
  ChartPie,
  CodeXml,
  Container,
  BrainCircuit,
  Blocks,
  Activity,
  Server,
  Rocket,
  History,
  Settings,
];
function preference(key: string) {
  const [value, set] = useState(localStorage.getItem(key) === "true");
  useEffect(() => localStorage.setItem(key, String(value)), [value, key]);
  return [value, () => set(!value)] as const;
}
function Meter({ used, total }: { used: number; total: number }) {
  return (
    <div className="track">
      <div style={{ width: (total ? (100 * used) / total : 0) + "%" }} />
    </div>
  );
}
export default function App() {
  const [home, setHome] = useState(() => {
    const n = Number(localStorage.getItem("startPage"));
    return pages[n] ? n : 0;
  });
  const [page, go] = useState(home);
  const [seconds, interval] = useState(() => {
    const n = Number(localStorage.getItem("seconds"));
    return [1, 2, 5, 10].includes(n) ? n : 2;
  });
  useEffect(() => {
    localStorage.setItem("startPage", String(home));
    localStorage.setItem("seconds", String(seconds));
  }, [home, seconds]);
  const [reduced, motionToggle] = preference("reduced");
  const [off, record] = preference("privateMode");
  const [light, theme] = preference("light"),
    [en, language] = preference("english"),
    [solid, glass] = preference("solid");
  const t = (vi: string, eng: string) => (en ? eng : vi);
  const l = Number(en);
  const { s, samples, error } = useMonitor(!page, seconds);
  const [locked, lock] = useState(false);
  const disk = useDisk();
  const [report, show] = useState<Report>();
  const [busy, run] = useState(false),
    [failed, fail] = useState(false);
  const bytes = report?.groups.slice(0, 12).reduce((a, b) => a + b.bytes, 0);
  async function scan() {
    if (locked) return;
    go(1);
    if (busy) return;
    disk.reset();
    run(true);
    fail(false);
    show(undefined);
    const channel = new Channel<Report>();
    let live = true;
    channel.onmessage = (r) => {
      if (live) show(r);
    };
    try {
      show(await tracked(1, "scan", "", invoke<Report>("start", { channel })));
    } catch {
      fail(true);
    } finally {
      live = false;
      run(false);
    }
  }
  const scanButton = (
    <button className="primary" disabled={locked} onClick={scan}>
      <ScanLine />
      {busy ? t("Xem tiến độ", "View progress") : pages[1][l]}
    </button>
  );
  function chart(field: string, color: string) {
    return (
      <Suspense fallback={<div className="chart" />}>
        <Chart field={field} color={color} samples={samples} />
      </Suspense>
    );
  }
  return (
    <div
      className={
        "shell " +
        (light ? "light " : "") +
        (solid ? "solid" : "") +
        (reduced ? " reduced" : "")
      }
      lang={en ? "en" : "vi"}
    >
      <aside>
        <strong>
          <i>
            <Layers size={24} />
          </i>
          WusDev<span>Cleaner</span>
        </strong>
        <nav>
          {pages.map((name, i) => {
            const Icon = icons[i];
            return (
              <div key={i}>
                {[0, 4, 7].includes(i) && (
                  <small>
                    {i === 0
                      ? t("Không gian", "Workspace")
                      : i === 4
                        ? t("Phát triển", "Development")
                        : t("Hệ thống", "System")}
                  </small>
                )}
                <button
                  className={page === i ? "selected" : ""}
                  disabled={locked}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {name[l]}
                  {i === 1 && busy && <b className="dot" />}
                </button>
              </div>
            );
          })}
        </nav>
        <footer>WusDev Cleaner · v0.8.0</footer>
      </aside>
      <main>
        <header>
          <h1>{pages[page][l]}</h1>
          <div className="flex items-center gap-3">
            <button onClick={language}>{en ? "EN" : "VI"}</button>
            <button title={t("Đổi giao diện", "Switch theme")} onClick={theme}>
              {light ? <Moon /> : <Sun />}
            </button>
          </div>
        </header>
        <motion.section
          key={page}
          initial={reduced ? false : { opacity: 0, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
        >
          {page === 0 ? (
            <>
              {error && (
                <p role="alert">
                  {t(
                    "Không đọc được hệ thống. Hãy mở bằng Tauri.",
                    "System unavailable. Open in Tauri.",
                  )}
                </p>
              )}
              <article className="hero">
                <div className="orb">
                  <ScanLine size={49} />
                </div>
                <div className="relative">
                  <label>
                    <Monitor />
                    {s?.host || "Linux"}
                  </label>
                  <h2>
                    {busy
                      ? t("Đang quét…", "Scanning…")
                      : report && !report.cancelled && !failed
                        ? size(bytes) + t(" cần xem xét", " to review")
                        : t("Sẵn sàng quét", "Ready to scan")}
                  </h2>
                  <p>
                    {s?.os} · Kernel {s?.kernel || "—"}
                  </p>
                  {scanButton}
                </div>
              </article>
              <div className="row">
                <h3>{t("Hoạt động hệ thống", "System activity")}</h3>
                <p>
                  <Clock3 />
                  {s
                    ? Math.floor(s.uptime / 3600) +
                      " h " +
                      Math.floor((s.uptime / 60) % 60) +
                      " min"
                    : "—"}{" "}
                  · {s?.processes ?? "—"} {t("tiến trình", "processes")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <article>
                  <label>
                    <Cpu />
                    CPU <span>{s?.temp != null ? s.temp + " °C" : "—"}</span>
                  </label>
                  <h2>{s?.cpu == null ? "—" : s.cpu.toFixed(1) + "%"}</h2>
                  <p className="truncate" title={s?.model}>
                    {s?.model || "—"}
                  </p>
                  {chart("cpu", "#8f86ff")}
                </article>
                <article>
                  <label>
                    <MemoryStick />
                    RAM{" "}
                    <span>
                      {size(s?.free)} {t("khả dụng", "available")}
                    </span>
                  </label>
                  <h2>
                    {size(s?.ram - s?.free)} <em>/ {size(s?.ram)}</em>
                  </h2>
                  <Meter used={s?.ram - s?.free} total={s?.ram} />
                  <p>
                    Swap · {size(s?.swap - s?.swapFree)} / {size(s?.swap)}
                  </p>
                </article>
                <article>
                  <label>
                    <HardDrive />
                    {t("Ổ đĩa", "Disk")} /{" "}
                    <span>
                      {s ? Math.round((100 * s.used) / s.disk) + "%" : ""}
                    </span>
                  </label>
                  <h2>
                    {size(s?.used)} <em>/ {size(s?.disk)}</em>
                  </h2>
                  <Meter used={s?.used} total={s?.disk} />
                  <p>
                    {size(s?.disk - s?.used)} {t("còn trống", "free")}
                  </p>
                </article>
                <article>
                  <label>
                    <Wifi />
                    {t("Kết nối mạng", "Network")}
                  </label>
                  <h3 className="flex items-center gap-2 mt-5">
                    <ArrowDown />
                    {size(s?.down)}/s <ArrowUp />
                    {size(s?.up)}/s
                  </h3>
                  {chart("down", "#21cdd8")}
                </article>
              </div>
            </>
          ) : page === 1 ? (
            <>
              <article className={"scan " + (busy ? "running" : "")}>
                <label>
                  <ShieldCheck />
                  {t(
                    "Chỉ phân tích · Không xóa dữ liệu",
                    "Read only · No files deleted",
                  )}
                </label>
                <div className="row">
                  <h2>
                    {failed
                      ? t("Quét thất bại", "Scan failed")
                      : busy
                        ? t("Đang quét", "Scanning") +
                          " " +
                          ((report?.step ?? 0) + 1) +
                          "/7"
                        : report?.cancelled
                          ? t("Đã hủy", "Cancelled")
                          : report
                            ? size(bytes)
                            : t("13 nhóm dữ liệu", "13 categories")}
                  </h2>
                  {busy ? (
                    <button
                      className="primary"
                      onClick={() => invoke("cancel").catch(() => fail(true))}
                    >
                      {t("Hủy quét", "Cancel")}
                    </button>
                  ) : (
                    scanButton
                  )}
                </div>
                <p>
                  {report
                    ? report.seen.toLocaleString() +
                      " " +
                      t("tệp đã kiểm tra", "files checked") +
                      " · " +
                      (report.ms / 1000).toFixed(2) +
                      " s · " +
                      report.skipped +
                      " " +
                      t("mục bỏ qua", "skipped")
                    : t(
                        "Quét thư mục cá nhân và các vùng hệ thống có thể đọc.",
                        "Scan home and readable system locations.",
                      )}
                </p>
              </article>
              {report && !failed && !busy && !report.cancelled && (
                <div className="row">
                  <button onClick={() => go(3)}>
                    <ChartPie />
                    {pages[3][l]}
                  </button>
                  <button onClick={() => go(2)}>
                    <Images />
                    {t("Xem cache ảnh thu nhỏ", "View thumbnail cache")}
                  </button>
                </div>
              )}
              <p className="my-4">
                {t(
                  "Cần xem xét trước khi dọn. Tổng không gồm nhóm tệp lớn. Dấu * chỉ nhóm có mục không đọc được.",
                  "Review before cleaning. Total excludes the large files group. * indicates unreadable entries.",
                )}
              </p>
              <article className="tablePanel">
                {groups.map((name, i) => {
                  const g = report?.groups[i];
                  return (
                    <div className="entry" key={i}>
                      <b>
                        {name[l]}
                        {g?.skipped ? " *" : ""}
                      </b>
                      <span
                        className={
                          "risk" +
                          ([2, 3, 5, 11, 12].includes(i)
                            ? 2
                            : [0, 6, 9].includes(i)
                              ? 1
                              : 0)
                        }
                      >
                        {[2, 3, 5, 11, 12].includes(i)
                          ? t("Thận trọng", "Caution")
                          : [0, 6, 9].includes(i)
                            ? t("Xem xét", "Review")
                            : t("Rủi ro thấp", "Low risk")}
                      </span>
                      <p>
                        {g
                          ? g.files.toLocaleString() + " " + t("tệp", "files")
                          : "—"}
                      </p>
                      <b>{g ? size(g.bytes) : "—"}</b>
                    </div>
                  );
                })}
              </article>
              {!!report?.largest.length && (
                <article className="mt-4">
                  <label>
                    {t("Tệp lớn nhất trong ~/", "Largest files in ~/")}
                  </label>
                  {report.largest.map(([n, path]) => (
                    <div key={path} className="row">
                      <p className="break-all">{path}</p>
                      <b className="shrink-0">{size(n)}</b>
                    </div>
                  ))}
                </article>
              )}
            </>
          ) : page === 2 || page === 4 ? (
            busy ? (
              scanButton
            ) : (
              <Cleanup
                key={page}
                developer={page === 4}
                t={t}
                locked={locked}
                lock={lock}
                changed={() => {
                  disk.reset();
                  show(undefined);
                }}
              />
            )
          ) : page === 3 ? (
            busy ? (
              scanButton
            ) : (
              <Disk
                t={t}
                report={
                  report && !report.cancelled && !failed ? report : undefined
                }
                disk={disk}
                lock={lock}
              />
            )
          ) : page === 5 || page === 6 ? (
            <Manager key={page} ollama={page === 6} t={t} lock={lock} />
          ) : page === 7 ? (
            <Uninstaller
              t={t}
              lock={lock}
              changed={() => {
                disk.reset();
                show(undefined);
              }}
            />
          ) : page === 8 || page === 9 ? (
            <ActivityManager
              key={page}
              service={page === 9}
              t={t}
              lock={lock}
            />
          ) : page === 10 ? (
            <StartupApps t={t} lock={lock} />
          ) : page === 11 ? (
            <Journal t={t} en={en} off={off} />
          ) : (
            <Preferences
              t={t}
              en={en}
              home={home}
              setHome={setHome}
              seconds={seconds}
              interval={interval}
              options={[
                [
                  t("Dùng tiếng Anh", "Use English"),
                  en ? "English" : "Tiếng Việt",
                  en,
                  language,
                ],
                [
                  t("Chế độ sáng", "Light mode"),
                  light ? t("Sáng", "Light") : t("Tối", "Dark"),
                  light,
                  theme,
                ],
                [
                  t("Hiệu ứng kính", "Glass effect"),
                  t("Nền trong mờ trên các bảng", "Translucent panels"),
                  !solid,
                  glass,
                ],
                [
                  t("Giảm chuyển động", "Reduce motion"),
                  t(
                    "Tắt hiệu ứng chuyển trang và hoạt ảnh",
                    "Disable transitions and animations",
                  ),
                  reduced,
                  motionToggle,
                ],
                [
                  t("Lưu lịch sử", "Record activity"),
                  t(
                    "Tắt để ngừng ghi hoạt động mới. Lịch sử cũ vẫn được giữ.",
                    "Turning this off stops new entries and keeps existing records.",
                  ),
                  !off,
                  record,
                ],
              ]}
            />
          )}
        </motion.section>
      </main>
    </div>
  );
}
