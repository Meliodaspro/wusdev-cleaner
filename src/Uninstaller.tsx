import { tracked } from "./history";
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Blocks,
  Trash2,
  Search,
  ShieldCheck,
  LockKeyhole,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { size } from "./data";
import "./Uninstaller.css";
type App = {
  source: "DEB" | "Snap";
  name: string;
  id: string;
  version: string;
  protected: boolean;
  bytes: number | null;
  icon: string;
};
type Preview = { app: App; others: string[]; token: number | null };
function Badge({ app }: { app: App }) {
  return app.icon ? (
    <img src={app.icon} alt="" width={40} height={40} />
  ) : (
    <i>
      <Blocks />
    </i>
  );
}
export function Uninstaller({
  t,
  lock,
  changed,
}: {
  t: (vi: string, en: string) => string;
  lock: (v: boolean) => void;
  changed: () => void;
}) {
  const [apps, set] = useState<App[]>([]);
  const [loading, wait] = useState(true);
  const [refresh, reload] = useState(0);
  const [source, filter] = useState("all");
  const [query, search] = useState("");
  const [order, sort] = useState("size");
  const [selected, pick] = useState<App>();
  const [preview, plan] = useState<Preview>();
  const [error, fail] = useState("");
  const [done, success] = useState("");
  const [busy, working] = useState(false);
  const [ack, check] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const errors: Record<string, string> = {
    changed: t(
      "Gói hoặc danh sách phụ thuộc đã thay đổi. Hãy tải lại.",
      "Package or dependencies changed. Refresh and retry.",
    ),
    expired: t(
      "Bản xem trước hết hạn. Hãy xem lại trước khi gỡ.",
      "Preview expired. Review the app again.",
    ),
    blocked: t(
      "Không xác minh được tác động. Đã chặn gỡ gói.",
      "Cannot verify the impact. Removal blocked.",
    ),
    denied: t(
      "Đã hủy hoặc không được cấp quyền qua Polkit.",
      "Polkit authorization cancelled or denied.",
    ),
    missing: t(
      "Thiếu công cụ quản lý gói hoặc pkexec.",
      "Package tool or pkexec is missing.",
    ),
    timeout: t(
      "Kiểm tra quá thời gian. Hãy thử lại.",
      "Check timed out. Try again.",
    ),
  };
  const message =
    errors[error] ??
    t(
      "Không thể hoàn tất. Hãy kiểm tra trình quản lý gói và tải lại.",
      "Unable to complete. Check the package manager and refresh.",
    );
  useEffect(() => {
    let live = true;
    wait(true);
    const id = setTimeout(() => {
      invoke<App[]>("applications")
        .then((data) => {
          if (live) set(data);
        })
        .catch((e) => {
          if (live) {
            fail(String(e));
            set([]);
          }
        })
        .finally(() => {
          if (live) wait(false);
        });
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [refresh]);
  const rows = apps
    .filter(
      (app) =>
        (source === "all" ||
          app.source === source ||
          (source === "protected" && app.protected)) &&
        (app.name + " " + app.id)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      order === "size"
        ? (b.bytes ?? 0) - (a.bytes ?? 0)
        : a.name.localeCompare(b.name),
    );
  async function review(app: App) {
    if (busy || app.protected) return;
    pick(app);
    lock(true);
    working(true);
    plan(undefined);
    check(false);
    fail("");
    success("");
    dialog.current?.showModal();
    try {
      plan(
        await invoke<Preview>("preview_uninstall", {
          id: app.id,
          version: app.version,
          source: app.source,
        }),
      );
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
      working(false);
    }
  }
  async function remove() {
    if (!preview?.token || !ack || busy) return;
    working(true);
    lock(true);
    try {
      await tracked(
        7,
        "uninstall",
        preview.app.id,
        invoke("uninstall", { token: preview.token }),
      );
      success(preview.app.name);
      changed();
    } catch (e) {
      fail(String(e));
    } finally {
      working(false);
      lock(false);
      dialog.current?.close();
      reload((v) => v + 1);
    }
  }
  return (
    <div className="manager ai uninstall">
      <article className={"serviceSummary " + (loading ? "running" : "")}>
        <div className="serviceLine">
          <i>
            <Blocks />
          </i>
          <div>
            <h3>{t("Ứng dụng đã cài", "Installed applications")}</h3>
            <p>
              {t(
                "Ứng dụng desktop · DEB và Snap",
                "Desktop apps · DEB and Snap",
              )}
            </p>
          </div>
          <button
            disabled={loading || busy}
            onClick={() => {
              fail("");
              success("");
              reload((v) => v + 1);
            }}
          >
            <RefreshCw />
            {t("Tải lại", "Refresh")}
          </button>
        </div>
        {!loading && (
          <div className="metrics">
            <div>
              <b>{apps.length}</b> {t("ứng dụng", "apps")}
            </div>
            <div>
              <b>{size(apps.reduce((n, a) => n + (a.bytes ?? 0), 0))}</b>{" "}
              {t("ước tính", "estimated")}
            </div>
            <div>
              <b>{apps.filter((a) => a.protected).length}</b>{" "}
              {t("được bảo vệ", "protected")}
            </div>
          </div>
        )}
      </article>
      <div className="diskTools">
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder={t("Tên ứng dụng hoặc gói", "App or package name")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label={t("Nguồn", "Source")}
          value={source}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">{t("Tất cả", "All")}</option>
          <option>DEB</option>
          <option>Snap</option>
          <option value="protected">{t("Được bảo vệ", "Protected")}</option>
        </select>
        <select
          aria-label={t("Sắp xếp", "Sort")}
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          <option value="size">{t("Dung lượng ↓", "Size ↓")}</option>
          <option value="name">{t("Tên A–Z", "Name A–Z")}</option>
        </select>
      </div>
      {done && (
        <p role="status">
          <ShieldCheck />
          {t("Đã gỡ", "Removed")} · {done}
        </p>
      )}
      {error && !selected && (
        <p className="serviceError" role="alert">
          <AlertCircle />
          {message}
        </p>
      )}
      {loading ? (
        <p>{t("Đang đọc ứng dụng…", "Loading applications…")}</p>
      ) : (
        <article className="appList">
          <p>
            {rows.length}{" "}
            {t("kết quả · Xem trước khi gỡ", "results · Review before removal")}
          </p>
          {rows.map((app) => (
            <div className="appLine" key={app.source + app.id}>
              <Badge app={app} />
              <div className="min-w-0">
                <b>{app.name}</b>
                <p title={app.id + " · " + app.version} className="truncate">
                  {app.id} · {app.version}
                </p>
              </div>
              <span>{app.source}</span>
              <b>{size(app.bytes ?? undefined)}</b>
              {app.protected ? (
                <p>
                  <LockKeyhole />
                  {t("Bảo vệ", "Protected")}
                </p>
              ) : (
                <button disabled={busy} onClick={() => review(app)}>
                  <Trash2 />
                  {t("Gỡ…", "Remove…")}
                </button>
              )}
            </div>
          ))}
        </article>
      )}
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          if (preview?.token)
            void invoke("discard_uninstall", { token: preview.token }).catch(
              () => fail("expired"),
            );
          pick(undefined);
          plan(undefined);
        }}
      >
        {selected && (
          <>
            <div className="serviceLine">
              <Badge app={selected} />
              <div>
                <h3>{selected.name}</h3>
                <p>
                  {selected.source} · {selected.id} · {selected.version}
                </p>
              </div>
            </div>
            {busy ? (
              <p role="status">
                {preview
                  ? t(
                      "Đang chờ Polkit và trình quản lý gói. Giữ ứng dụng mở.",
                      "Waiting for Polkit and the package manager. Keep the app open.",
                    )
                  : t("Đang kiểm tra tác động…", "Checking impact…")}
              </p>
            ) : error ? (
              <p role="alert" className="serviceError">
                {message}
              </p>
            ) : (
              preview && (
                <>
                  <p>
                    {t("Kích thước gói ước tính", "Estimated package size")} ·{" "}
                    {size(selected.bytes ?? undefined)}
                  </p>
                  {preview.others.length ? (
                    <>
                      <p role="alert" className="serviceError">
                        {t(
                          "Đã chặn vì APT cũng sẽ gỡ các gói sau.",
                          "Blocked because APT would also remove these packages.",
                        )}
                      </p>
                      <div className="review">
                        {preview.others.map((id) => (
                          <p key={id}>{id}</p>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <p>
                        {selected.source === "Snap"
                          ? t(
                              "Snap sẽ gỡ tất cả phiên bản và có thể xóa dữ liệu ứng dụng của mọi người dùng. Hãy sao lưu trước. Không đảm bảo có bản khôi phục.",
                              "Snap removes all revisions and may remove app data for all users. Back up first. Recovery is not guaranteed.",
                            )
                          : t(
                              "APT dự kiến chỉ gỡ gói này. Không purge cấu hình hay tự gỡ phụ thuộc. Thao tác áp dụng cho mọi người dùng.",
                              "APT expects only this package to be removed. No purge or dependency cleanup. Applies to all users.",
                            )}
                      </p>
                      <p>
                        {t(
                          "Không thể hoàn tác bằng Thùng rác. Polkit có thể yêu cầu xác thực.",
                          "Trash cannot undo this action. Polkit may request authorization.",
                        )}
                      </p>
                      <label>
                        <input
                          type="checkbox"
                          checked={ack}
                          onChange={(e) => check(e.target.checked)}
                        />
                        {t(
                          "Tôi đã đóng ứng dụng và sao lưu dữ liệu cần giữ.",
                          "I closed the app and backed up important data.",
                        )}
                      </label>
                    </>
                  )}
                </>
              )
            )}
            <div className="row">
              <button
                autoFocus
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                {t("Hủy", "Cancel")}
              </button>
              {preview?.token && (
                <button
                  className="removeApp"
                  disabled={!ack || busy}
                  onClick={remove}
                >
                  <Trash2 />
                  {t("Xác nhận gỡ", "Confirm removal")}
                </button>
              )}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
