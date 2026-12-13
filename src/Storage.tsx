import { tracked } from "./history";
import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CodeXml,
  Braces,
  Box,
  Package,
  Coffee,
  Terminal,
  Images,
  RotateCcw,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { size } from "./data";

type Translate = (vi: string, en: string) => string;
interface Plan {
  token: number;
  restore: boolean;
  skipped: number;
  items: {
    tool: string;
    files: number;
    folder: string;
    name: string;
    bytes: number;
  }[];
}
interface Outcome {
  moved: number;
  bytes: number;
  skipped: number;
}
export function Cleanup({
  t,
  changed,
  lock,
  locked,
  developer,
}: {
  t: Translate;
  changed: () => void;
  lock: (v: boolean) => void;
  locked: boolean;
  developer: boolean;
}) {
  const [restore, mode] = useState(false);
  const [plan, set] = useState<Plan>();
  const [chosen, choose] = useState(new Set<number>());
  const [result, finish] = useState<Outcome>();
  const [error, fail] = useState("");
  const [reload, refresh] = useState(0);
  const [page, go] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    set(undefined);
    choose(new Set());
    go(0);
    fail("");
    invoke<Plan>("cleanup_preview", { restore, developer })
      .then((p) => {
        if (active) set(p);
      })
      .catch((e) => {
        if (active) fail(String(e));
      });
    return () => {
      active = false;
    };
  }, [restore, reload, developer]);
  const items = plan?.items ?? [];
  const bytes = items.reduce((n, f, i) => n + (chosen.has(i) ? f.bytes : 0), 0);
  const unit = developer ? t("thư mục", "folders") : t("tệp", "files");
  const total = items.reduce((n, f) => n + f.bytes, 0);
  const action = restore
    ? t("Khôi phục", "Restore")
    : t("Chuyển vào Thùng rác", "Move to Trash");
  async function apply() {
    if (!plan || locked || !chosen.size) return;
    dialog.current?.close();
    lock(true);
    finish(undefined);
    try {
      const out = await tracked(
        developer ? 4 : 2,
        restore ? "restore" : "trash",
        "",
        invoke<Outcome>("cleanup_apply", {
          token: plan.token,
          selected: [...chosen],
        }),
      );
      finish(out);
      if (out.moved) changed();
      refresh((v) => v + 1);
    } catch (e) {
      fail(String(e));
      set(undefined);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <article className={developer ? "devHead" : ""}>
        <label>
          {developer ? (
            <>
              <Terminal />
              {t("Cache gói phát triển", "Developer package caches")}
            </>
          ) : (
            <>
              <Images />
              {t("Cache ảnh thu nhỏ", "Thumbnail cache")}
            </>
          )}
        </label>
        <div className="row">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              disabled={locked}
              className={restore === v ? "selected" : ""}
              onClick={() => {
                mode(v);
                finish(undefined);
              }}
            >
              {v ? <RotateCcw /> : developer ? <CodeXml /> : <Images />}
              {v
                ? t("Khôi phục", "Restore")
                : developer
                  ? t("Bộ nhớ đệm", "Caches")
                  : t("Ảnh thu nhỏ", "Thumbnails")}
            </button>
          ))}
          <button disabled={locked} onClick={() => refresh((v) => v + 1)}>
            <RefreshCw />
            {t("Tải lại", "Refresh")}
          </button>
        </div>
        <p>
          {developer
            ? restore
              ? t(
                  "Khôi phục về đường dẫn gốc. Thư mục đã được tạo lại sẽ được bỏ qua.",
                  "Restore to the original paths. Recreated folders are skipped.",
                )
              : t(
                  "Đóng các công cụ đang cài gói hoặc biên dịch. Sau khi dọn, bạn có thể cần mạng để tải lại gói.",
                  "Stop package installs and builds first. You may need internet access to download packages again.",
                )
            : t(
                "Chỉ xử lý ảnh thu nhỏ PNG chuẩn. Bạn có thể khôi phục trước khi làm trống Thùng rác.",
                "Only standard PNG thumbnails are eligible. Restore them before emptying Trash.",
              )}
        </p>
      </article>
      {result && (
        <article className="mt-4" role="status">
          {t("Đã chuyển", "Moved")} {result.moved} {unit} · {size(result.bytes)}{" "}
          · {result.skipped} {t("bỏ qua", "skipped")}
          {result.skipped > 0 && (
            <p>
              {t(
                "Tệp đã thay đổi, trùng tên hoặc không thể truy cập.",
                "Files changed, conflicted or were inaccessible.",
              )}
            </p>
          )}
        </article>
      )}
      {error ? (
        <article role="alert" className="mt-4">
          {error === "XDG"
            ? t(
                "Chỉ hỗ trợ đường dẫn XDG mặc định.",
                "Only default XDG paths are supported.",
              )
            : t(
                "Không thể xử lý. Hãy tải lại danh sách.",
                "Unable to process. Refresh the list.",
              )}
        </article>
      ) : !plan ? (
        <p className="mt-4">{t("Đang đọc…", "Loading…")}</p>
      ) : (
        <>
          <div className="row">
            <h3>
              {items.length} {unit} · {size(total)}
            </h3>
            <button
              className="primary"
              disabled={!chosen.size || locked}
              onClick={() => dialog.current?.showModal()}
            >
              {restore ? <RotateCcw /> : <Trash2 />}
              {locked ? t("Đang xử lý…", "Working…") : action} ({chosen.size}) ·{" "}
              {size(bytes)}
            </button>
          </div>
          {plan.skipped > 0 && (
            <p>
              {plan.skipped}{" "}
              {t(
                "mục không đủ điều kiện hoặc không đọc được",
                "ineligible or inaccessible entries",
              )}
            </p>
          )}
          {developer ? (
            <div className="devList">
              {!items.length && (
                <article>
                  <p>
                    {restore
                      ? t(
                          "Chưa có cache để khôi phục.",
                          "No caches to restore.",
                        )
                      : t(
                          "Không tìm thấy cache phù hợp.",
                          "No eligible caches found.",
                        )}
                  </p>
                </article>
              )}
              {items.map((item, i) => {
                const Icon =
                  item.tool === "npm"
                    ? Package
                    : item.tool === "pip"
                      ? Braces
                      : item.tool === "Gradle"
                        ? Coffee
                        : Box;
                const pct = total ? (item.bytes / total) * 100 : 0;
                return (
                  <label
                    className={"devItem " + (chosen.has(i) ? "picked" : "")}
                    key={item.folder + item.name}
                  >
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={chosen.has(i)}
                      onChange={() => {
                        const next = new Set(chosen);
                        if (!next.delete(i)) next.add(i);
                        choose(next);
                      }}
                    />
                    <i className={item.tool}>
                      <Icon />
                    </i>
                    <div className="grow min-w-0">
                      <div className="devLine">
                        <b>{item.tool}</b>
                        <b>{size(item.bytes)}</b>
                      </div>
                      <div className="devLine">
                        <p>
                          ~/{item.folder}/{item.name}
                        </p>
                        <p>
                          {item.files.toLocaleString()} {t("tệp", "files")}
                        </p>
                      </div>
                      <div className="track">
                        <div style={{ width: pct + "%" }} />
                      </div>
                    </div>
                  </label>
                );
              })}
              <p>
                {t(
                  "Chỉ quét cache mặc định của npm, pip, Gradle và Cargo. Không chọn sẵn thư mục nào.",
                  "Only default npm, pip, Gradle and Cargo caches are scanned. No folders are preselected.",
                )}
              </p>
            </div>
          ) : (
            <article>
              {!items.length ? (
                <p>
                  {t(
                    "Không có ảnh thu nhỏ phù hợp.",
                    "No eligible thumbnails.",
                  )}
                </p>
              ) : (
                <>
                  <div className="row">
                    <label>
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={chosen.size === items.length}
                        onChange={(e) =>
                          choose(new Set(e.target.checked ? items.keys() : []))
                        }
                      />
                      {t("Chọn tất cả", "Select all")} ({items.length})
                    </label>
                    <div className="flex items-center gap-2">
                      <button disabled={!page} onClick={() => go(page - 1)}>
                        ‹
                      </button>
                      {page + 1} / {Math.ceil(items.length / 10)}
                      <button
                        disabled={(page + 1) * 10 >= items.length}
                        onClick={() => go(page + 1)}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                  {items.slice(page * 10, page * 10 + 10).map((f, j) => {
                    const i = page * 10 + j;
                    return (
                      <label className="thumb" key={i}>
                        <input
                          type="checkbox"
                          checked={chosen.has(i)}
                          disabled={locked}
                          onChange={() => {
                            const next = new Set(chosen);
                            if (!next.delete(i)) next.add(i);
                            choose(next);
                          }}
                        />
                        {f.folder}/{f.name}
                        <span>{size(f.bytes)}</span>
                      </label>
                    );
                  })}
                </>
              )}
            </article>
          )}
          <dialog ref={dialog}>
            <h3>{action}?</h3>
            <h2>
              {chosen.size} {unit} · {size(bytes)}
            </h2>
            <p>
              {developer
                ? restore
                  ? t(
                      "Không ghi đè thư mục đã tồn tại.",
                      "Existing folders will not be overwritten.",
                    )
                  : t(
                      "Chuyển toàn bộ thư mục đã chọn vào Thùng rác. Chỉ khi làm trống Thùng rác mới giải phóng dung lượng. Các bản dựng ngoại tuyến có thể thất bại.",
                      "Move the selected folders to Trash. Space is reclaimed when Trash is emptied. Offline builds may fail.",
                    )
                : restore
                  ? t(
                      "Đưa về ~/.cache/thumbnails. Tệp trùng tên sẽ được bỏ qua.",
                      "Return to ~/.cache/thumbnails. Existing files will be skipped.",
                    )
                  : t(
                      "Dung lượng chỉ được giải phóng khi bạn làm trống Thùng rác. Ứng dụng không tự làm trống.",
                      "Space is reclaimed only when you empty Trash. This app never empties it.",
                    )}
            </p>
            <div className="review">
              {[...chosen].map((i) => (
                <p key={i}>
                  {developer ? "~/" : ""}
                  {items[i].folder}/{items[i].name} · {size(items[i].bytes)}
                </p>
              ))}
            </div>
            <div className="row">
              <button autoFocus onClick={() => dialog.current?.close()}>
                {t("Hủy", "Cancel")}
              </button>
              <button className="primary" onClick={apply}>
                {t("Xác nhận", "Confirm")}
              </button>
            </div>
          </dialog>
        </>
      )}
    </>
  );
}
