import { tracked } from "./history";
import { useState, useMemo, type CSSProperties } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  Folder,
  File,
  HardDrive,
  Images,
  Music,
  CodeXml,
  ScanLine,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  Search,
  ChevronRight,
  House,
  Square,
} from "lucide-react";
import { size, type Report } from "./data";

type Row = { name: string; bytes: number; files: number; folder: boolean };
import "./Disk.css";
const hues = [252, 199, 166, 324, 32, 222, 275, 185, 346, 148, 44, 234];
const tint = (index: number) =>
  ({ "--h": hues[index % hues.length] }) as CSSProperties;

// Area is proportional to bytes. Place each circle tangent to a previous one,
// choosing the available position closest to the center.
function pack(rows: Row[]) {
  const circles: { x: number; y: number; r: number; row: Row }[] = [];
  for (const row of rows.slice(0, 18)) {
    if (!row.bytes) break;
    const r = 100 * Math.sqrt(row.bytes / rows[0].bytes);
    if (r < 5) break;
    let x = 0,
      y = 0,
      best = Infinity;
    for (const c of circles) {
      for (let n = 0; n < 72; n++) {
        const angle = (n * Math.PI) / 36 - 0.5;
        const a = c.x + (r + c.r + 6) * Math.cos(angle),
          b = c.y + (r + c.r + 6) * Math.sin(angle);
        const score = a * a + b * b;
        if (
          score >= best ||
          circles.some(
            (p) => (a - p.x) ** 2 + (b - p.y) ** 2 < (p.r + r + 5.99) ** 2,
          )
        )
          continue;
        x = a;
        y = b;
        best = score;
      }
    }
    circles.push({ x, y, r, row });
  }
  if (!circles.length) return [];
  const left = Math.min(...circles.map((c) => c.x - c.r)),
    right = Math.max(...circles.map((c) => c.x + c.r));
  const top = Math.min(...circles.map((c) => c.y - c.r)),
    bottom = Math.max(...circles.map((c) => c.y + c.r));
  const scale = 94 / Math.max(right - left, bottom - top, 290);
  return circles.map(({ x, y, r, row }) => ({
    row,
    x: 50 + (x - (left + right) / 2) * scale,
    y: 50 + (y - (top + bottom) / 2) * scale,
    d: r * 2 * scale,
  }));
}
export function useDisk() {
  const [path, setPath] = useState("");
  const [cache, save] = useState(new Map<string, Report>());
  function reset() {
    save(new Map());
    setPath("");
  }
  return { path, setPath, cache, save, reset };
}
export function Disk({
  t,
  report,
  disk,
  lock,
}: {
  t: (vi: string, en: string) => string;
  report?: Report;
  disk: ReturnType<typeof useDisk>;
  lock: (busy: boolean) => void;
}) {
  const { path, setPath, cache, save } = disk;
  const current = cache.get(path) ?? (!path ? report : undefined);
  const [progress, update] = useState<{ folder: string; seen: number }>();
  const [message, notify] = useState("");
  const [filter, search] = useState("");
  const [kind, select] = useState("all");
  const [order, sort] = useState("size");
  const [limit, more] = useState(25);
  const [hover, point] = useState<Row>();
  const parts = path ? path.split("/") : [];
  function navigate(folder: string) {
    point(undefined);
    setPath(folder);
    search("");
    select("all");
    more(25);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  async function analyze(folder: string, refresh = false) {
    if (progress) return;
    notify("");
    if (!refresh && (cache.has(folder) || (!folder && report))) {
      navigate(folder);
      return;
    }
    lock(true);
    update({ folder, seen: 0 });
    const channel = new Channel<Report>();
    let live = true;
    channel.onmessage = (r) => {
      if (live) update({ folder, seen: r.seen });
    };
    try {
      const result = await tracked(
        3,
        "scan",
        "",
        invoke<Report>("start", { folder, channel }),
      );
      if (result.cancelled) {
        notify("cancel");
        return;
      }
      const next = refresh ? new Map<string, Report>() : new Map(cache);
      if (next.size >= 12) next.delete(next.keys().next().value!);
      next.set(folder, result);
      save(next);
      navigate(folder);
    } catch {
      notify("error");
    } finally {
      live = false;
      update(undefined);
      lock(false);
    }
  }
  const rows = useMemo<Row[]>(
    () =>
      current
        ? [
            ...current.folders
              .filter(([name]) => name)
              .map(([name, bytes, files]) => ({
                name,
                bytes,
                files,
                folder: true,
              })),
            ...current.direct.map(([name, bytes]) => ({
              name,
              bytes,
              files: 1,
              folder: false,
            })),
          ].sort((a, b) => b.bytes - a.bytes)
        : [],
    [current],
  );
  const total = rows.reduce((sum, r) => sum + r.bytes, 0);
  const count = rows.reduce((sum, r) => sum + r.files, 0);
  const visible = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            r.name.toLowerCase().includes(filter.toLowerCase()) &&
            (kind === "all" || (kind === "folder" ? r.folder : !r.folder)),
        )
        .sort((a, b) =>
          order === "name"
            ? a.name.localeCompare(b.name)
            : order === "files"
              ? b.files - a.files
              : b.bytes - a.bytes,
        ),
    [filter, kind, order, rows],
  );
  const bySize = useMemo(
    () => [...visible].sort((a, b) => b.bytes - a.bytes),
    [visible],
  );
  const circles = useMemo(() => pack(bySize), [bySize]);
  const ranks = useMemo(() => new Map(bySize.map((r, i) => [r, i])), [bySize]);
  const shown = visible.reduce((n, r) => n + r.bytes, 0);
  const focus = hover && ranks.has(hover) ? hover : undefined;
  function open(row: Row) {
    if (row.folder) analyze([path, row.name].filter(Boolean).join("/"));
    else {
      search(row.name);
      select("file");
    }
  }
  const notice = message && (
    <p className="diskNotice" role="status">
      {message === "cancel"
        ? t("Đã hủy quét.", "Scan cancelled.")
        : t(
            "Không thể đọc thư mục. Kiểm tra quyền truy cập hoặc quét lại.",
            "Cannot read folder. Check permissions or rescan.",
          )}
    </p>
  );
  const stop = (
    <button
      className="stopDisk"
      onClick={() => invoke("cancel").catch(() => notify("error"))}
    >
      <Square />
      {t("Hủy quét", "Cancel scan")}
    </button>
  );
  if (!current)
    return (
      <div className={"lensStart " + (progress ? "scanning" : "")}>
        <div className="planet">
          <div className="drive">
            <HardDrive />
          </div>
          <span>
            <Folder />
          </span>
          <span>
            <Images />
          </span>
          <span>
            <Music />
          </span>
          <span>
            <CodeXml />
          </span>
        </div>
        <h2>
          {progress
            ? progress.seen.toLocaleString() +
              " " +
              t("tệp đã quét", "files scanned")
            : t("Dung lượng đi đâu?", "Where did your space go?")}
        </h2>
        <p>
          {progress
            ? t(
                "Đang phân tích thư mục cá nhân…",
                "Analyzing your home folder…",
              )
            : t(
                "Xem bản đồ dung lượng và tìm những thư mục lớn nhất trong ~/.",
                "Explore your storage map and find the largest folders in ~/.",
              )}
        </p>
        {notice}
        {progress ? (
          stop
        ) : (
          <button className="primary" onClick={() => analyze("", true)}>
            <ScanLine />
            {t("Phân tích dung lượng", "Analyze storage")}
          </button>
        )}
        <p>
          <ShieldCheck />
          {t(
            "Chỉ đọc · Không thay đổi tệp",
            "Read only · Your files stay untouched",
          )}
        </p>
      </div>
    );
  return (
    <div className="lens">
      <div className="lensBar">
        <button
          disabled={!path || !!progress}
          aria-label={t("Quay lại", "Go up")}
          onClick={() => analyze(parts.slice(0, -1).join("/"))}
        >
          <ArrowLeft />
        </button>
        <div className="crumbs">
          <button disabled={!!progress} onClick={() => analyze("")}>
            <House />
            {t("Cá nhân", "Home")}
          </button>
          {parts.map((part, i) => (
            <span key={i}>
              <ChevronRight size={14} />
              <button
                disabled={!!progress}
                onClick={() => analyze(parts.slice(0, i + 1).join("/"))}
              >
                {part}
              </button>
            </span>
          ))}
        </div>
        {progress ? (
          stop
        ) : (
          <button onClick={() => analyze(path, true)}>
            <RefreshCw />
            {t("Quét lại", "Rescan")}
          </button>
        )}
      </div>
      {notice}
      <div className="diskTools">
        <label className="search">
          <Search />
          <input
            type="search"
            value={filter}
            placeholder={t("Tìm trong thư mục", "Search this folder")}
            onChange={(e) => {
              search(e.target.value);
              more(25);
            }}
          />
        </label>
        <select
          aria-label={t("Loại", "Type")}
          value={kind}
          onChange={(e) => {
            select(e.target.value);
            more(25);
          }}
        >
          <option value="all">{t("Tất cả", "All items")}</option>
          <option value="folder">{t("Thư mục", "Folders")}</option>
          <option value="file">{t("Tệp", "Files")}</option>
        </select>
        <select
          aria-label={t("Sắp xếp", "Sort")}
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          <option value="size">
            {t("Dung lượng giảm dần", "Largest first")}
          </option>
          <option value="files">{t("Số tệp giảm dần", "Most files")}</option>
          <option value="name">{t("Tên A–Z", "Name A–Z")}</option>
        </select>
      </div>
      <div className="explorer">
        <div className={"mapPane " + (progress ? "running" : "")}>
          <div className="mapTitle">
            <h2>
              {progress
                ? progress.seen.toLocaleString() + " " + t("tệp", "files")
                : size(shown)}
            </h2>
            <p>
              {progress
                ? t("Đang quét ~/", "Scanning ~/") + progress.folder
                : shown === total
                  ? count.toLocaleString() +
                    " " +
                    t("tệp", "files") +
                    " · " +
                    current.skipped +
                    " " +
                    t("mục bỏ qua", "skipped")
                  : t("Trong tổng số ", "Out of ") + size(total)}
            </p>
          </div>
          <div className="bubbleMap" key={path}>
            {circles.map(({ row: r, x, y, d }, i) => {
              const Icon = r.folder ? Folder : File;
              return (
                <button
                  key={r.name}
                  className={"bubble " + (focus === r ? "lit" : "")}
                  disabled={!!progress}
                  style={{
                    ...tint(i),
                    left: x + "%",
                    top: y + "%",
                    width: d + "%",
                  }}
                  title={r.name + " · " + size(r.bytes)}
                  onMouseEnter={() => point(r)}
                  onMouseLeave={() => point(undefined)}
                  onFocus={() => point(r)}
                  onBlur={() => point(undefined)}
                  onClick={() => open(r)}
                >
                  {d > 10 && <Icon />}
                  {d > 21 && (
                    <>
                      <b>{r.name}</b>
                      <span>{size(r.bytes)}</span>
                    </>
                  )}
                </button>
              );
            })}
            {!circles.length && (
              <p>{t("Không có dữ liệu dung lượng", "No storage data")}</p>
            )}
          </div>
          <div className="mapHint">
            {focus ? (
              <>
                <b className="truncate">{focus.name}</b> · {size(focus.bytes)} ·{" "}
                {total ? ((focus.bytes * 100) / total).toFixed(1) : 0}%
              </>
            ) : (
              t(
                "Vòng tròn càng lớn, dung lượng càng nhiều. Chọn thư mục để mở.",
                "Larger circles use more space. Select a folder to explore.",
              )
            )}
          </div>
        </div>
        <div className="filePane">
          <div className="paneHeading">
            <b>{t("Nội dung", "Contents")}</b>
            <p>
              {visible.length.toLocaleString()} {t("mục", "items")}
            </p>
          </div>
          <div className="fileScroll" key={path + filter + kind + order}>
            {visible.slice(0, limit).map((r) => {
              const Icon = r.folder ? Folder : File;
              return (
                <button
                  key={r.name}
                  className={"fileRow " + (focus === r ? "lit" : "")}
                  disabled={!!progress}
                  title={r.name}
                  style={tint(ranks.get(r) ?? 0)}
                  onMouseEnter={() => point(r)}
                  onMouseLeave={() => point(undefined)}
                  onFocus={() => point(r)}
                  onBlur={() => point(undefined)}
                  onClick={() => open(r)}
                >
                  <Icon />
                  <div>
                    <b className="truncate">{r.name}</b>
                    <p>
                      {r.folder
                        ? r.files.toLocaleString() + " " + t("tệp", "files")
                        : t("Tệp", "File")}{" "}
                      · {total ? ((r.bytes * 100) / total).toFixed(1) : 0}%
                    </p>
                  </div>
                  <b>{size(r.bytes)}</b>
                  {r.folder ? <ChevronRight /> : <span />}
                </button>
              );
            })}
            {!visible.length && (
              <p>{t("Không có mục phù hợp.", "No matching items.")}</p>
            )}
            {visible.length > limit && (
              <button onClick={() => more(limit + 50)}>
                {t("Xem thêm", "Show more")}
              </button>
            )}
          </div>
        </div>
      </div>
      {!!current.largest.length && (
        <details>
          <summary>
            {t("Tệp lớn ngoài nhóm cache", "Large files outside cache groups")}{" "}
            · ≥ 100 MiB
          </summary>
          {current.largest.map(([n, p]) => (
            <div key={p} className="row">
              <p className="break-all">
                ~/{path ? path + "/" : ""}
                {p}
              </p>
              <b className="shrink-0">{size(n)}</b>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
