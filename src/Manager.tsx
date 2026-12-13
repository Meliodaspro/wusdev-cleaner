import { tracked } from "./history";
import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Container,
  Layers,
  Database,
  BrainCircuit,
  RefreshCw,
  Search,
  Play,
  Square,
  RotateCw,
  AlertCircle,
  MemoryStick,
  Power,
  ChevronDown,
} from "lucide-react";
import { size } from "./data";
import "./Manager.css";

type Kind = "containers" | "images" | "volumes" | "models";
type Row = {
  id: string;
  name: string;
  state: string;
  detail?: string;
  extra?: string;
  params?: string;
  quant?: string;
  bytes?: number;
  memory?: number;
  vram?: number;
};
type Action = "start" | "stop" | "restart" | "load" | "unload";
const tabs = ["containers", "images", "volumes"] as const;
const icons = {
  containers: Container,
  images: Layers,
  volumes: Database,
  models: BrainCircuit,
};
const buttons = {
  start: Play,
  stop: Square,
  restart: RotateCw,
  load: MemoryStick,
  unload: Power,
};
const active = (r: Row) => ["running", "loaded"].includes(r.state);
function actions(kind: Kind, r: Row): Action[] {
  if (kind === "containers") {
    if (r.state === "running") return ["restart", "stop"];
    if (["exited", "created"].includes(r.state)) return ["start"];
  }
  if (kind === "models") {
    if (r.state === "loaded") return ["unload"];
    if (r.state === "idle") return ["load"];
  }
  return [];
}
export function Manager({
  ollama,
  t,
  lock,
}: {
  ollama: boolean;
  t: (vi: string, en: string) => string;
  lock: (v: boolean) => void;
}) {
  const [kind, select] = useState<Kind>(ollama ? "models" : "containers");
  const [rows, set] = useState<Row[]>();
  const [refresh, reload] = useState(0);
  const [query, search] = useState("");
  const [only, filter] = useState(false);
  const [error, fail] = useState("");
  const [busy, working] = useState(false);
  const [done, success] = useState("");
  const [target, choose] = useState<{ row: Row; action: Action }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const labels = {
    containers: "Container",
    images: "Image",
    volumes: "Volume",
    models: t("Mô hình", "Models"),
  };
  const verbs = {
    start: t("Khởi động", "Start"),
    stop: t("Dừng", "Stop"),
    restart: t("Khởi động lại", "Restart"),
    load: t("Nạp", "Load"),
    unload: t("Giải phóng", "Unload"),
  };
  const states: Record<string, string> = {
    running: t("Đang chạy", "Running"),
    exited: t("Đã dừng", "Exited"),
    created: t("Đã tạo", "Created"),
    paused: t("Tạm dừng", "Paused"),
    loaded: t("Đã nạp", "Loaded"),
    idle: t("Chưa nạp", "Idle"),
    unknown: t("Chỉ xem", "Read only"),
  };
  const errors: Record<string, string> = {
    auto_remove: t(
      "Container được cấu hình tự xóa khi dừng. Ứng dụng đã bỏ qua thao tác.",
      "This container removes itself on exit. Action skipped.",
    ),
    denied: t(
      "Không đủ quyền kết nối. Kiểm tra quyền truy cập dịch vụ.",
      "Access denied. Check your service permissions.",
    ),
    offline: t(
      "Không kết nối được. Kiểm tra dịch vụ cục bộ.",
      "Connection unavailable. Check the local service.",
    ),
    missing:
      t("Thiếu công cụ", "Missing tool") +
      " " +
      (ollama ? "/usr/bin/curl" : "/usr/bin/docker"),
    changed: t(
      "Mục đã thay đổi. Hãy tải lại trước khi thử lại.",
      "Item changed. Refresh before trying again.",
    ),
    timeout: t(
      "Quá thời gian chờ. Tải lại để kiểm tra trạng thái.",
      "Timed out. Refresh to verify the current state.",
    ),
    limit: t("Danh sách vượt giới hạn 8 MiB.", "Inventory exceeds 8 MiB."),
  };
  const Icon = icons[kind];
  const visible = rows?.filter(
    (r) =>
      (!only || active(r)) &&
      [r.name, r.id, r.detail, r.extra, r.params, r.quant]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const running = rows?.filter(active).length;
  const memory = rows?.reduce((sum, r) => sum + (r.memory ?? 0), 0);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    const id = setTimeout(() => {
      invoke<Row[]>("inventory", { kind })
        .then((data) => {
          if (live) set(data);
        })
        .catch((e) => {
          if (live) fail(String(e));
        });
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [kind, refresh]);
  function reset() {
    success("");
    fail("");
    set(undefined);
    reload((n) => n + 1);
  }
  async function apply() {
    if (!target || busy) return;
    const { action, row } = target;
    dialog.current?.close();
    lock(true);
    working(true);
    fail("");
    success("");
    try {
      await tracked(
        ollama ? 6 : 5,
        action,
        row.name,
        invoke("change_state", {
          kind,
          id: row.id,
          name: row.name,
          action,
        }),
      );
      success(row.name);
      reload((n) => n + 1);
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
      working(false);
    }
  }
  return (
    <div className={"manager " + (ollama ? "ai" : "")}>
      <article
        className={
          "serviceSummary " + (busy || (!rows && !error) ? "running" : "")
        }
      >
        <div className="serviceLine">
          <i>
            <Icon />
          </i>
          <div>
            <h3>{ollama ? "Ollama" : "Docker Engine"}</h3>
            <p>{ollama ? "127.0.0.1:11434" : "/var/run/docker.sock"}</p>
          </div>
          <button disabled={busy} onClick={reset}>
            <RefreshCw />
            {t("Tải lại", "Refresh")}
          </button>
        </div>
        {rows && (
          <div className="metrics">
            <div>
              <b>{rows.length}</b> {labels[kind]}
            </div>
            {(ollama || kind === "containers") && (
              <div>
                <b>{running}</b>{" "}
                {ollama ? t("đã nạp", "loaded") : t("đang chạy", "running")}
              </div>
            )}
            {ollama && (
              <div>
                <b>{size(memory)}</b> {t("bộ nhớ", "memory")}
              </div>
            )}
            {kind === "images" && (
              <div>
                <b>{new Set(rows.map((r) => r.id)).size}</b> ID
              </div>
            )}
          </div>
        )}
      </article>
      {!ollama && (
        <div className="serviceTabs">
          {tabs.map((k) => {
            const Tab = icons[k];
            return (
              <button
                key={k}
                disabled={busy}
                aria-pressed={kind === k}
                className={kind === k ? "selected" : ""}
                onClick={() => {
                  if (k !== kind) {
                    select(k);
                    set(undefined);
                    search("");
                    filter(false);
                    fail("");
                    success("");
                  }
                }}
              >
                <Tab />
                {labels[k]}
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p className="serviceError" role="alert">
          <AlertCircle />
          {errors[error] ??
            t(
              "Thao tác thất bại. Kiểm tra dịch vụ và tải lại.",
              "Request failed. Check the service and refresh.",
            )}
        </p>
      )}
      {done && (
        <p role="status">
          {t("Đã gửi lệnh thành công", "Command completed")} · {done}
        </p>
      )}
      {busy && (
        <p role="status">
          {t("Đang xử lý", "Working")} · {target?.row.name}
        </p>
      )}
      {!rows && !error && (
        <p role="status">{t("Đang đọc dữ liệu…", "Loading…")}</p>
      )}
      {rows && (
        <>
          <div className="serviceTools">
            <label className="search">
              <Search />
              <input
                type="search"
                value={query}
                placeholder={t("Tìm tên hoặc ID", "Search name or ID")}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {(ollama || kind === "containers") && (
              <label>
                <input
                  type="checkbox"
                  checked={only}
                  onChange={(e) => filter(e.target.checked)}
                />
                {ollama ? t("Đã nạp", "Loaded") : t("Đang chạy", "Running")}
              </label>
            )}
            <p>
              {visible?.length} / {rows.length}
            </p>
          </div>
          {!visible?.length && (
            <article>
              {rows.length
                ? t("Không tìm thấy kết quả.", "No matches.")
                : t("Chưa có dữ liệu cho mục này.", "No items yet.")}
            </article>
          )}
          {visible?.map((r, i) => (
            <article className="resource" key={r.id + r.name + i}>
              <div className="serviceLine">
                <Icon />
                <div className="grow min-w-0">
                  <b title={r.name}>{r.name}</b>
                  <p>
                    {ollama
                      ? [size(r.bytes), r.detail, r.params, r.quant]
                          .filter(Boolean)
                          .join(" · ")
                      : r.detail}
                  </p>
                </div>
                <span className={active(r) ? "online" : ""}>
                  {kind === "images" || kind === "volumes"
                    ? r.state
                    : (states[r.state] ?? r.state)}
                </span>
                {actions(kind, r).map((a) => {
                  const Button = buttons[a];
                  return (
                    <button
                      key={a}
                      disabled={busy || !!error}
                      title={verbs[a]}
                      aria-label={verbs[a] + " " + r.name}
                      onClick={() => {
                        choose({ row: r, action: a });
                        dialog.current?.showModal();
                      }}
                    >
                      <Button />
                      {a !== "restart" && verbs[a]}
                    </button>
                  );
                })}
              </div>
              {ollama && active(r) && (
                <p className="mt-3">
                  RAM{" "}
                  {r.memory != null && r.vram != null
                    ? size(Math.max(0, r.memory - r.vram))
                    : "—"}{" "}
                  · VRAM {size(r.vram)}
                </p>
              )}
              {kind !== "volumes" && (
                <details>
                  <summary>
                    <ChevronDown />
                    {t("Chi tiết", "Details")}
                  </summary>
                  <p>ID · {r.id}</p>
                  {r.extra && (
                    <p>
                      {t("Cổng", "Ports")} · {r.extra}
                    </p>
                  )}
                </details>
              )}
            </article>
          ))}
        </>
      )}
      <dialog ref={dialog}>
        <h3>
          {target && verbs[target.action]} · {target?.row.name}?
        </h3>
        <p>
          {target?.action === "load"
            ? t(
                "Nạp model vào bộ nhớ trong 5 phút. Thao tác này có thể dùng nhiều RAM hoặc VRAM.",
                "Load for 5 minutes. This may use substantial RAM or VRAM.",
              )
            : target?.action === "unload"
              ? t(
                  "Yêu cầu giải phóng bộ nhớ. Tệp model vẫn còn trên ổ đĩa.",
                  "Release memory and keep model files on disk.",
                )
              : target?.action === "start"
                ? t(
                    "Container sẽ chạy với cấu hình hiện có.",
                    "The container will run with its existing configuration.",
                  )
                : t(
                    "Dịch vụ đang chạy có thể bị gián đoạn. Hãy lưu công việc trước khi tiếp tục.",
                    "This can interrupt running services. Save your work first.",
                  )}
        </p>
        <div className="row">
          <button autoFocus onClick={() => dialog.current?.close()}>
            {t("Hủy", "Cancel")}
          </button>
          <button className="primary" onClick={apply}>
            {t("Xác nhận", "Confirm")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
