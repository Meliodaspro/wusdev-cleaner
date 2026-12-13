import { tracked } from "./history";
import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Server,
  Play,
  Square,
  RotateCw,
  Search,
  RefreshCw,
  User,
  Shield,
  Pause,
  LockKeyhole,
} from "lucide-react";
import { size } from "./data";
import "./Manager.css";
type Process = {
  pid: number;
  started: number;
  uid: number;
  name: string;
  cpu: number | null;
  rss: number;
  state: string;
  mine: boolean;
  can_end: boolean;
};
type Command = "start" | "stop" | "restart";
type Unit = {
  unit: string;
  description: string;
  active: string;
  sub: string;
  load: string;
  actions: Command[];
};
type Target = { proc: Process } | { unit: Unit; action: Command };
const glyph = { start: Play, stop: Square, restart: RotateCw };
export function ActivityManager({
  service,
  t,
  lock,
}: {
  service: boolean;
  t: (vi: string, en: string) => string;
  lock: (busy: boolean) => void;
}) {
  const [procs, setP] = useState<Process[]>([]);
  const [units, setU] = useState<Unit[]>([]);
  const [user, scope] = useState(false);
  const [paused, pause] = useState(false);
  const [query, search] = useState("");
  const [filter, select] = useState("all");
  const [order, sort] = useState("rss");
  const [limit, more] = useState(60);
  const [target, pick] = useState<Target>();
  const [busy, working] = useState(false);
  const [refresh, reload] = useState(0);
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const [loading, wait] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const verbs = {
    start: t("Khởi động", "Start"),
    stop: t("Dừng", "Stop"),
    restart: t("Khởi động lại", "Restart"),
    end: t("Yêu cầu thoát", "Request exit"),
  };
  const states: Record<string, string> = {
    R: t("Đang chạy", "Running"),
    S: t("Đang chờ", "Sleeping"),
    D: t("Chờ I/O", "I/O wait"),
    T: t("Tạm dừng", "Stopped"),
    Z: "Zombie",
    I: t("Nhàn rỗi", "Idle"),
    active: t("Hoạt động", "Active"),
    inactive: t("Không hoạt động", "Inactive"),
    failed: t("Lỗi", "Failed"),
  };
  const errors: Record<string, string> = {
    changed: t(
      "Mục đã thay đổi hoặc không còn tồn tại.",
      "The target changed or disappeared.",
    ),
    denied: t(
      "Không đủ quyền hoặc xác thực bị từ chối.",
      "Access or authentication denied.",
    ),
    offline: t("Không kết nối được systemd.", "Cannot reach systemd."),
    timeout: t(
      "Quá thời gian chờ. Tải lại để kiểm tra.",
      "Timed out. Refresh to verify.",
    ),
  };
  useEffect(() => {
    if (busy || target) return;
    let live = true,
      timer: number;
    async function poll() {
      if (!document.hidden) {
        try {
          if (service) {
            const rows = await invoke<Unit[]>("units", { user });
            if (live) setU(rows);
          } else {
            const rows = await invoke<Process[]>("processes");
            if (live) setP(rows);
          }
          if (live) fail("");
        } catch (e) {
          if (live) fail(String(e));
        } finally {
          if (live) wait(false);
        }
      }
      if (live && (!paused || document.hidden))
        timer = window.setTimeout(poll, service ? 6000 : 2500);
    }
    timer = window.setTimeout(poll, 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [user, service, refresh, busy, target, paused]);
  function confirm(target: Target) {
    pick(target);
    dialog.current?.showModal();
  }
  async function apply() {
    if (!target || busy) return;
    working(true);
    lock(true);
    notify("");
    dialog.current?.close();
    try {
      if ("proc" in target) {
        const { pid, started, name } = target.proc;
        await tracked(
          8,
          "terminate",
          name,
          invoke("terminate", { pid, started, name }),
        );
        notify(
          t("Đã gửi SIGTERM tới ", "Sent SIGTERM to ") + name + " · PID " + pid,
        );
      } else {
        const { unit, active } = target.unit;
        await tracked(
          9,
          target.action,
          unit,
          invoke("unit_action", {
            unit,
            active,
            user,
            action: target.action,
          }),
        );
        notify(
          t(
            "systemd đã nhận yêu cầu cho ",
            "systemd accepted the request for ",
          ) + unit,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 650));
    } catch (e) {
      notify(
        errors[String(e)] ??
          t(
            "Thao tác thất bại. Kiểm tra quyền và trạng thái hiện tại.",
            "Action failed. Check permissions and current state.",
          ),
      );
    } finally {
      pick(undefined);
      working(false);
      lock(false);
    }
  }
  const q = query.toLowerCase().trim();
  const processes = procs
    .filter(
      (p) =>
        (filter === "all" ||
          (filter === "mine" ? p.mine : p.state === filter)) &&
        [p.name, p.pid, p.uid].join(" ").toLowerCase().includes(q),
    )
    .sort((a, b) =>
      order === "cpu"
        ? (b.cpu ?? -1) - (a.cpu ?? -1)
        : order === "pid"
          ? a.pid - b.pid
          : order === "name"
            ? a.name.localeCompare(b.name)
            : b.rss - a.rss,
    );
  const services = units
    .filter(
      (u) =>
        (filter === "all" || u.active === filter) &&
        (u.unit + " " + u.description).toLowerCase().includes(q),
    )
    .sort((a, b) => a.unit.localeCompare(b.unit));
  const length = service ? services.length : processes.length;
  const title =
    target &&
    ("proc" in target
      ? target.proc.name + " · PID " + target.proc.pid
      : target.unit.unit);
  const Icon = service ? Server : Activity;
  return (
    <div className="manager activity">
      <article
        className={"serviceSummary " + (busy || loading ? "running" : "")}
      >
        <div className="serviceLine">
          <i>
            <Icon />
          </i>
          <div className="grow">
            <h3>
              {service
                ? "systemd"
                : t("Hoạt động tiến trình", "Process activity")}
            </h3>
            <p>
              {paused
                ? t("Đã tạm dừng cập nhật", "Updates paused")
                : service
                  ? t("Cập nhật mỗi 6 giây", "Refresh every 6s")
                  : t(
                      "CPU theo từng lõi · RAM theo RSS",
                      "CPU per core · RSS memory",
                    )}
            </p>
          </div>
          <button disabled={busy} onClick={() => pause(!paused)}>
            {paused ? <Play /> : <Pause />}
            {paused ? t("Tiếp tục", "Resume") : t("Tạm dừng", "Pause")}
          </button>
          <button
            title={t("Tải lại", "Refresh")}
            disabled={busy}
            onClick={() => {
              wait(true);
              reload((n) => n + 1);
            }}
          >
            <RefreshCw />
          </button>
        </div>
        {!loading && !error && (
          <div className="metrics">
            <div>
              <b>{service ? units.length : procs.length}</b>{" "}
              {t("tổng cộng", "total")}
            </div>
            <div>
              <b>
                {service
                  ? units.filter((u) => u.active === "active").length
                  : procs.filter((p) => p.state === "R").length}
              </b>{" "}
              {service ? states.active : states.R}
            </div>
            <div>
              <b>
                {service
                  ? units.filter((u) => u.active === "failed").length
                  : procs.filter((p) => p.mine).length}
              </b>{" "}
              {service ? states.failed : t("của tôi", "mine")}
            </div>
          </div>
        )}
      </article>
      {service && (
        <div className="serviceTabs">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              aria-pressed={v === user}
              disabled={busy}
              className={v === user ? "selected" : ""}
              onClick={() => {
                if (v === user) return;
                scope(v);
                setU([]);
                wait(true);
                search("");
                select("all");
                more(60);
                notify("");
                fail("");
              }}
            >
              {v ? <User /> : <Shield />}
              {v ? t("Người dùng", "User") : t("Hệ thống", "System")}
            </button>
          ))}
        </div>
      )}
      <div className="diskTools">
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder={
              service
                ? t("Tên hoặc mô tả", "Name or description")
                : t("Tên, PID hoặc UID", "Name, PID or UID")
            }
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(60);
            }}
          />
        </label>
        <select
          aria-label={t("Bộ lọc", "Filter")}
          value={filter}
          onChange={(e) => {
            select(e.target.value);
            more(60);
          }}
        >
          <option value="all">{t("Tất cả", "All")}</option>
          {!service && <option value="mine">{t("Của tôi", "Mine")}</option>}
          {(service
            ? ["active", "inactive", "failed"]
            : ["R", "S", "D", "T", "Z", "I"]
          ).map((v) => (
            <option key={v} value={v}>
              {states[v]}
            </option>
          ))}
        </select>
        {!service && (
          <select
            aria-label={t("Sắp xếp", "Sort")}
            value={order}
            onChange={(e) => sort(e.target.value)}
          >
            <option value="rss">RAM ↓</option>
            <option value="cpu">CPU ↓</option>
            <option value="pid">PID ↑</option>
            <option value="name">A–Z</option>
          </select>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error ? (
        <p role="alert" className="serviceError">
          {errors[error] ??
            t(
              "Không thể đọc dữ liệu. Hãy tải lại.",
              "Cannot read data. Refresh to retry.",
            )}
        </p>
      ) : loading ? (
        <p>{t("Đang đọc…", "Loading…")}</p>
      ) : (
        <article className="taskTable">
          <div className="taskCaption">
            <p>
              {length} {t("kết quả", "results")}
            </p>
            <p>
              {service
                ? t("Dịch vụ systemd đã nạp", "Loaded systemd units")
                : t("100% CPU = 1 lõi", "100% CPU = 1 core")}
            </p>
          </div>
          {!service && (
            <div className="processLine columnsHead">
              <span>{t("Tiến trình", "Process")}</span>
              <span>PID</span>
              <span>CPU</span>
              <span>RAM</span>
              <span>{t("Trạng thái", "State")}</span>
            </div>
          )}
          {service
            ? services.slice(0, limit).map((u) => (
                <div className="unitLine" key={u.unit}>
                  <div>
                    <b>{u.unit}</b>
                    <p>{u.description}</p>
                  </div>
                  <div>
                    <b className={u.active}>{states[u.active] ?? u.active}</b>
                    <p>{u.load !== "loaded" ? u.load : u.sub}</p>
                  </div>
                  <div className="flex justify-end">
                    {u.actions.length ? (
                      u.actions.map((action) => {
                        const Button = glyph[action];
                        return (
                          <button
                            disabled={busy}
                            key={action}
                            title={verbs[action]}
                            aria-label={verbs[action] + " " + u.unit}
                            onClick={() => confirm({ unit: u, action })}
                          >
                            <Button />
                          </button>
                        );
                      })
                    ) : (
                      <LockKeyhole size={15} />
                    )}
                  </div>
                </div>
              ))
            : processes.slice(0, limit).map((p) => (
                <div className="processLine" key={p.pid + "-" + p.started}>
                  <div>
                    <b>{p.name}</b>
                    <p>UID {p.uid}</p>
                  </div>
                  <span>{p.pid}</span>
                  <span className={(p.cpu ?? 0) > 50 ? "hot" : ""}>
                    {p.cpu == null ? "—" : p.cpu.toFixed(1) + "%"}
                  </span>
                  <span>{size(p.rss)}</span>
                  <span>{states[p.state] ?? p.state}</span>
                  {p.can_end ? (
                    <button
                      disabled={busy}
                      title={verbs.end}
                      aria-label={verbs.end + " " + p.name}
                      onClick={() => confirm({ proc: p })}
                    >
                      <Square />
                    </button>
                  ) : (
                    <LockKeyhole size={15} />
                  )}
                </div>
              ))}
          {length > limit && (
            <button onClick={() => more((n) => n + 60)}>
              {t("Xem thêm", "Show more")}
            </button>
          )}
        </article>
      )}
      <dialog ref={dialog} onClose={() => pick(undefined)}>
        <h3>
          {target && verbs["proc" in target ? "end" : target.action]} · {title}?
        </h3>
        <p>
          {service
            ? t(
                "Thao tác có thể ảnh hưởng đến dịch vụ phụ thuộc. systemd có thể yêu cầu xác thực qua Polkit.",
                "Dependent services may be affected. systemd may require Polkit authentication.",
              )
            : t(
                "Ứng dụng sẽ gửi SIGTERM. Hãy lưu công việc vì dữ liệu chưa lưu có thể bị mất.",
                "This sends SIGTERM. Save your work first to avoid losing unsaved changes.",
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
