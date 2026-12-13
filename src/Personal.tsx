import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Rocket,
  LockKeyhole,
  RefreshCw,
  Search,
  Trash2,
  History,
  Palette,
  SlidersHorizontal,
  ShieldCheck,
  Power,
  Check,
  Clock3,
  AlertCircle,
} from "lucide-react";
import { pages, size } from "./data";
import { historyError, tracked, type Entry } from "./history";
import "./Personal.css";
type T = (vi: string, en: string) => string;
type Startup = {
  id: string;
  name: string;
  enabled: boolean;
  personal: boolean;
  protected: boolean;
  revision: string;
};

export function StartupApps({ t, lock }: { t: T; lock: (v: boolean) => void }) {
  const [rows, set] = useState<Startup[]>([]);
  const [query, search] = useState("");
  const [mode, filter] = useState("all");
  const [target, pick] = useState<Startup>();
  const [busy, working] = useState(false);
  const [loading, wait] = useState(true);
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    wait(true);
    invoke<Startup[]>("startup_list")
      .then((r) => {
        if (live) set(r);
      })
      .catch(() => {
        if (live) {
          fail(true);
          set([]);
        }
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  const shown = rows.filter(
    (r) =>
      (mode === "all" ||
        (mode === "locked"
          ? r.protected
          : mode === "on"
            ? r.enabled
            : !r.enabled)) &&
      (r.name + " " + r.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  async function apply() {
    if (!target || busy) return;
    dialog.current?.close();
    working(true);
    lock(true);
    fail(false);
    try {
      await tracked(
        10,
        target.enabled ? "disable" : "enable",
        target.name,
        invoke("startup_switch", { id: target.id, revision: target.revision }),
      );
    } catch {
      fail(true);
    } finally {
      working(false);
      lock(false);
      reload((n) => n + 1);
    }
  }
  const action = (r: Startup) =>
    r.enabled ? t("Tắt", "Disable") : t("Bật", "Enable");
  return (
    <div className="manager personal">
      <article
        className={"serviceSummary " + (busy || loading ? "running" : "")}
      >
        <div className="serviceLine">
          <i>
            <Rocket />
          </i>
          <div>
            <h3>{t("Khi đăng nhập", "At login")}</h3>
            <p>
              {t(
                "Chỉ áp dụng cho tài khoản hiện tại từ lần đăng nhập sau.",
                "Applies to this account at the next login.",
              )}
            </p>
          </div>
          <button
            disabled={busy || loading}
            onClick={() => {
              fail(false);
              reload((n) => n + 1);
            }}
          >
            <RefreshCw />
            {t("Tải lại", "Refresh")}
          </button>
        </div>
        {!loading && (
          <div className="metrics">
            <div>
              <b>{rows.length}</b> {t("mục", "entries")}
            </div>
            <div>
              <b>{rows.filter((r) => r.enabled).length}</b>{" "}
              {t("đang bật", "enabled")}
            </div>
            <div>
              <b>{rows.filter((r) => r.protected).length}</b>{" "}
              {t("chỉ xem", "read only")}
            </div>
          </div>
        )}
      </article>
      <div className="diskTools">
        <label className="search">
          <Search />
          <input
            type="search"
            value={query}
            placeholder={t("Tìm ứng dụng", "Find an app")}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label={t("Trạng thái", "Status")}
          value={mode}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">{t("Tất cả", "All")}</option>
          <option value="on">{t("Đang bật", "Enabled")}</option>
          <option value="off">{t("Đã tắt", "Disabled")}</option>
          <option value="locked">{t("Chỉ xem", "Read only")}</option>
        </select>
      </div>
      {error && (
        <p className="serviceError" role="alert">
          {t(
            "Không thể đọc hoặc thay đổi cấu hình. Kiểm tra quyền và tải lại.",
            "Could not read or change settings. Check permissions and refresh.",
          )}
        </p>
      )}
      <article>
        {loading ? (
          <p>{t("Đang đọc…", "Loading…")}</p>
        ) : !shown.length ? (
          <p>{t("Không có mục phù hợp.", "No matching entries.")}</p>
        ) : (
          shown.map((r) => (
            <div className="personalLine" key={r.id}>
              <Power className={r.enabled ? "powered" : ""} />
              <div>
                <b>{r.name}</b>
                <p>
                  {r.personal ? t("Cá nhân", "User") : t("Hệ thống", "System")}{" "}
                  · {r.id}
                </p>
              </div>
              <p>{r.enabled ? t("Bật", "On") : t("Tắt", "Off")}</p>
              {r.protected ? (
                <span className="padlock" title={t("Chỉ xem", "Read only")}>
                  <LockKeyhole size={16} />
                </span>
              ) : (
                <Switch
                  value={r.enabled}
                  label={action(r) + " " + r.name}
                  disabled={busy}
                  toggle={() => {
                    pick(r);
                    dialog.current?.showModal();
                  }}
                />
              )}
            </div>
          ))
        )}
      </article>
      <dialog ref={dialog}>
        <h3>
          {target && action(target)} · {target?.name}?
        </h3>
        <p>
          {target?.enabled
            ? t(
                "Tắt tự khởi động khi đăng nhập. Ứng dụng đang chạy sẽ không bị dừng.",
                "Disable automatic startup. Running apps will stay open.",
              )
            : t(
                "Cho phép ứng dụng tự chạy vào lần đăng nhập sau. Chỉ bật ứng dụng bạn tin cậy.",
                "Allow automatic startup at the next login. Only enable apps you trust.",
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
function Switch({
  value,
  label,
  toggle,
  disabled = false,
}: {
  value: boolean;
  label: string;
  toggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="prefSwitch"
      role="switch"
      aria-label={label}
      aria-checked={value}
      onClick={toggle}
      disabled={disabled}
    >
      <span />
    </button>
  );
}
export function Journal({ t, en, off }: { t: T; en: boolean; off: boolean }) {
  const [rows, set] = useState<Entry[]>([]);
  const [error, fail] = useState(false);
  const [query, search] = useState("");
  const [kind, filter] = useState("all");
  const [refresh, reload] = useState(0);
  const [limit, more] = useState(40);
  const [through, cut] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      invoke<Entry[]>("history_list")
        .then((r) => {
          if (live) {
            set(r);
            fail(historyError);
          }
        })
        .catch(() => {
          if (live) fail(true);
        });
    load();
    window.addEventListener("history-update", load);
    return () => {
      live = false;
      window.removeEventListener("history-update", load);
    };
  }, [refresh]);
  async function clear() {
    dialog.current?.close();
    try {
      await invoke("history_clear", { through });
      reload((n) => n + 1);
    } catch {
      fail(true);
    }
  }
  const verbs: Record<string, string> = {
    scan: t("Quét", "Scan"),
    restore: t("Khôi phục", "Restore"),
    trash: t("Chuyển vào Thùng rác", "Move to Trash"),
    start: t("Khởi động", "Start"),
    restart: t("Khởi động lại", "Restart"),
    stop: t("Dừng", "Stop"),
    load: t("Nạp", "Load"),
    unload: t("Giải phóng", "Unload"),
    uninstall: t("Gỡ", "Uninstall"),
    terminate: t("Yêu cầu thoát", "Request exit"),
    enable: t("Bật", "Enable"),
    disable: t("Tắt", "Disable"),
  };
  const states: Record<string, string> = {
    ok: t("Hoàn tất", "Completed"),
    sent: t("Đã gửi", "Sent"),
    failed: t("Thất bại", "Failed"),
    partial: t("Một phần", "Partial"),
    cancelled: t("Đã hủy", "Cancelled"),
  };
  const title = (r: Entry) => pages[Number(r.kind)]?.[Number(en)] ?? r.kind;
  const visible = rows.filter(
    (r) =>
      (kind === "all" || r.kind === kind) &&
      [title(r), r.target, verbs[r.action], states[r.status]]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="manager ai personal">
      <article className="serviceSummary">
        <div className="serviceLine">
          <i>
            <History />
          </i>
          <div>
            <h3>
              {rows.length} {t("hoạt động", "activities")}
            </h3>
            <p>
              {off
                ? t("Đang tắt ghi lịch sử", "Recording disabled")
                : t(
                    "Lưu tối đa 500 hoạt động trên máy",
                    "Up to 500 activities stored locally",
                  )}
            </p>
          </div>
          <button
            disabled={!rows.length}
            onClick={() => {
              cut(rows[0].id);
              dialog.current?.showModal();
            }}
          >
            <Trash2 />
            {t("Xóa lịch sử", "Clear history")}
          </button>
        </div>
      </article>
      <div className="diskTools">
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder={t("Tìm hoạt động", "Search activities")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label={t("Nhóm", "Category")}
          value={kind}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">{t("Tất cả", "All")}</option>
          {pages.slice(1, 11).map((p, i) => (
            <option key={i} value={i + 1}>
              {p[Number(en)]}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="serviceError">
          {t(
            "Không thể đọc hoặc ghi lịch sử SQLite.",
            "Unable to read or write SQLite history.",
          )}
        </p>
      )}
      <article>
        {!visible.length && (
          <p>
            {rows.length
              ? t("Không có kết quả.", "No matches.")
              : t(
                  "Chưa có hoạt động. Kết quả quét và thao tác mới sẽ xuất hiện ở đây.",
                  "No activity yet. New scans and actions will appear here.",
                )}
          </p>
        )}
        {visible.slice(0, limit).map((r) => {
          const Icon =
            r.status === "ok"
              ? Check
              : r.status === "failed"
                ? AlertCircle
                : Clock3;
          return (
            <div className={"personalLine " + r.status} key={r.id}>
              <Icon />
              <div>
                <b>
                  {title(r)} · {verbs[r.action]}
                </b>
                <p>
                  {new Date(r.at * 1000).toLocaleString(en ? "en-GB" : "vi-VN")}
                  {r.target && " · " + r.target}
                  {r.count != null &&
                    " · " +
                      r.count.toLocaleString() +
                      " " +
                      (r.kind === "4"
                        ? t("thư mục", "folders")
                        : t("tệp", "files"))}
                  {r.bytes != null && " · " + size(r.bytes)}
                </p>
              </div>
              <span>{states[r.status]}</span>
            </div>
          );
        })}
        {visible.length > limit && (
          <button onClick={() => more((n) => n + 50)}>
            {t("Xem thêm", "Show more")}
          </button>
        )}
      </article>
      <dialog ref={dialog}>
        <h3>{t("Xóa toàn bộ lịch sử?", "Clear all history?")}</h3>
        <p>
          {t(
            "Xóa cả những mục ngoài bộ lọc. Không thể hoàn tác. Tệp và ứng dụng không bị ảnh hưởng.",
            "Includes entries outside the filter. This cannot be undone. Files and apps are unaffected.",
          )}
        </p>
        <div className="row">
          <button autoFocus onClick={() => dialog.current?.close()}>
            {t("Hủy", "Cancel")}
          </button>
          <button className="primary" onClick={clear}>
            {t("Xóa lịch sử", "Clear history")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
export function Preferences({
  t,
  options,
  seconds,
  interval,
  home,
  setHome,
  en,
}: {
  t: T;
  options: [string, string, boolean, () => void][];
  seconds: number;
  interval: (n: number) => void;
  home: number;
  setHome: (n: number) => void;
  en: boolean;
}) {
  return (
    <div className="manager personal">
      <article className="serviceSummary">
        <div className="serviceLine">
          <i>
            <SlidersHorizontal />
          </i>
          <div>
            <h3>WusDev Cleaner · 0.8.0</h3>
            <p>
              {t(
                "Tùy chọn được lưu tự động trên máy.",
                "Preferences are saved automatically on this device.",
              )}
            </p>
          </div>
        </div>
      </article>
      <article>
        <label>
          <Palette />
          {t("Giao diện", "Appearance")}
        </label>
        {options.slice(0, 4).map(([name, detail, value, toggle]) => (
          <div className="personalLine" key={name}>
            <div>
              <b>{name}</b>
              <p>{detail}</p>
            </div>
            <Switch value={value} label={name} toggle={toggle} />
          </div>
        ))}
      </article>
      <article>
        <label>
          <SlidersHorizontal />
          {t("Hoạt động", "Behavior")}
        </label>
        <div className="personalLine">
          <div>
            <b>{t("Trang khi mở ứng dụng", "Start page")}</b>
          </div>
          <select
            value={home}
            aria-label={t("Trang khi mở", "Start page")}
            onChange={(e) => setHome(Number(e.target.value))}
          >
            {pages.map((p, i) => (
              <option key={i} value={i}>
                {p[Number(en)]}
              </option>
            ))}
          </select>
        </div>
        <div className="personalLine">
          <div>
            <b>{t("Cập nhật Tổng quan", "Dashboard updates")}</b>
            <p>
              {t(
                "Khoảng cách dài hơn giảm số lần lấy mẫu.",
                "Longer intervals reduce sampling frequency.",
              )}
            </p>
          </div>
          <select
            value={seconds}
            aria-label={t("Chu kỳ", "Interval")}
            onChange={(e) => interval(Number(e.target.value))}
          >
            {[1, 2, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n} {t("giây", "seconds")}
              </option>
            ))}
          </select>
        </div>
      </article>
      <article>
        <label>
          <ShieldCheck />
          {t("Quyền riêng tư", "Privacy")}
        </label>
        {options.slice(4).map(([name, detail, value, toggle]) => (
          <div className="personalLine" key={name}>
            <div>
              <b>{name}</b>
              <p>{detail}</p>
            </div>
            <Switch value={value} label={name} toggle={toggle} />
          </div>
        ))}
      </article>
    </div>
  );
}
