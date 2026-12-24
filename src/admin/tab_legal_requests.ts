import { setHtml } from "../safe_dom.ts";
import type { AdminTabRuntime } from "./admin_shared.ts";

interface LegalRequestItem {
  id: string;
  type: string;
  typeLabel?: string;
  contact: string;
  tgId?: string;
  details?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  status: string;
  adminNote?: string;
}

interface LegalRequestCounts {
  total: number;
  open: number;
  received: number;
  inProgress: number;
  done: number;
  rejected: number;
}

const STATUS_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  received: {
    label: "Новая",
    bg: "#dbeafe",
    color: "#1e40af",
    border: "#93c5fd",
  },
  in_progress: {
    label: "В работе",
    bg: "#fef3c7",
    color: "#92400e",
    border: "#fcd34d",
  },
  done: {
    label: "Выполнена",
    bg: "#dcfce7",
    color: "#166534",
    border: "#86efac",
  },
  rejected: {
    label: "Отклонена",
    bg: "#fee2e2",
    color: "#991b1b",
    border: "#fca5a5",
  },
};

const FILTERS: Array<{ id: string; label: string }> = [
  { id: "open", label: "Открытые" },
  { id: "all", label: "Все" },
  { id: "received", label: "Новые" },
  { id: "in_progress", label: "В работе" },
  { id: "done", label: "Выполненные" },
  { id: "rejected", label: "Отклонённые" },
];

export async function renderAdminLegalRequestsTab(rt: AdminTabRuntime): Promise<void> {
  const { __cliCtx, ab, ov, isAlive } = rt;
  const e = __cliCtx.e;
  const api = __cliCtx.api;
  const toast = __cliCtx.toast;

  let currentFilter = "open";
  let currentQuery = "";
  let busyId = "";
  let confirmDeleteId = "";
  let items: LegalRequestItem[] = [];
  let counts: LegalRequestCounts = {
    total: 0,
    open: 0,
    received: 0,
    inProgress: 0,
    done: 0,
    rejected: 0,
  };
  let slaDays = 10;

  const fmtDate = (iso?: string) => {
    if (!iso) return "—";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return iso;
    return new Date(ms).toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getSlaBadge = (item: LegalRequestItem) => {
    const st = String(item.status || "received").toLowerCase();
    if (st === "done" || st === "rejected") return "";
    const createdMs = Date.parse(String(item.createdAt || ""));
    if (!Number.isFinite(createdMs)) return "";
    const dueMs = createdMs + slaDays * 24 * 60 * 60 * 1000;
    const diffDays = Math.ceil((dueMs - Date.now()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0) {
      return `<span class="tag" style="background:#fee2e2;color:#991b1b;border-color:#fca5a5;font-weight:700">Просрочено на ${Math.abs(diffDays)} дн.</span>`;
    }
    if (diffDays <= 2) {
      return `<span class="tag" style="background:#fef3c7;color:#92400e;border-color:#fcd34d;font-weight:700">Срок: ${diffDays === 0 ? "сегодня" : diffDays + " дн."}</span>`;
    }
    return `<span class="tag">Срок: ещё ${diffDays} дн.</span>`;
  };

  const syncTabBadge = () => {
    ov.legalRequestsOpenCount = counts.open;
    ov.legalRequestsTotalCount = counts.total;
    const tabBtn = ab.parentElement?.querySelector('[data-a="legal_requests"]');
    if (tabBtn) {
      tabBtn.textContent = `📋 152-ФЗ${counts.open ? ` (${counts.open})` : ""}`;
    }
  };

  const loadData = async () => {
    const qs = new URLSearchParams();
    qs.set("status", currentFilter);
    if (currentQuery.trim()) qs.set("q", currentQuery.trim());
    const data = await api(`/admin/legal-requests?${qs.toString()}`);
    if (!isAlive() || __cliCtx.AT !== "legal_requests") return;
    items = Array.isArray(data?.items) ? data.items : [];
    counts = data?.counts || counts;
    slaDays = Number(data?.slaDays || 10);
    syncTabBadge();
    render();
  };

  const updateRequest = async (id: string, payload: { status?: string; note?: string }) => {
    busyId = id;
    confirmDeleteId = "";
    render();
    try {
      const res = await api(`/admin/legal-requests/${encodeURIComponent(id)}/status`, payload);
      if (!isAlive() || __cliCtx.AT !== "legal_requests") return;
      if (res?.counts) counts = res.counts;
      syncTabBadge();
      toast?.("Обращение обновлено");
      busyId = "";
      await loadData();
    } catch (err: any) {
      busyId = "";
      render();
      toast?.(err?.message || "Не удалось обновить обращение", true);
    }
  };

  const deleteRequest = async (id: string) => {
    busyId = id;
    confirmDeleteId = "";
    render();
    try {
      const res = await api(`/admin/legal-requests/${encodeURIComponent(id)}/delete`, {});
      if (!isAlive() || __cliCtx.AT !== "legal_requests") return;
      if (res?.counts) counts = res.counts;
      syncTabBadge();
      toast?.("Обращение удалено");
      busyId = "";
      await loadData();
    } catch (err: any) {
      busyId = "";
      render();
      toast?.(err?.message || "Не удалось удалить обращение", true);
    }
  };

  const render = () => {
    const listHtml = items.length
      ? items
          .map((item) => {
            const st = String(item.status || "received").toLowerCase();
            const meta = STATUS_META[st] || STATUS_META.received;
            const isBusy = busyId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;
            return `
              <div class="panel" data-lr-card="${e(item.id)}" style="margin-top:10px;border-color:${st === "received" ? "#93c5fd" : st === "in_progress" ? "#fcd34d" : "#e2e8f0"}">
                <div class="row sp" style="gap:10px;flex-wrap:wrap;align-items:flex-start">
                  <div style="flex:1;min-width:230px">
                    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
                      <code style="font-weight:700;font-size:13px">${e(item.id)}</code>
                      <span class="tag" style="background:${meta.bg};color:${meta.color};border-color:${meta.border};font-weight:700">${e(meta.label)}</span>
                      <span class="tag">${e(item.typeLabel || item.type || "152-ФЗ")}</span>
                      ${getSlaBadge(item)}
                    </div>
                    <div class="small muted" style="margin-top:6px">
                      Создано: <b>${e(fmtDate(item.createdAt))}</b>
                      ${item.updatedAt ? ` · Обновлено: ${e(fmtDate(item.updatedAt))}` : ""}
                      ${item.resolvedAt ? ` · Закрыто: ${e(fmtDate(item.resolvedAt))}` : ""}
                    </div>
                    <div style="margin-top:8px;display:grid;gap:4px">
                      <div class="small"><b>Контакт:</b> ${e(item.contact)}</div>
                      ${item.tgId ? `<div class="small"><b>Telegram ID:</b> <code>${e(item.tgId)}</code></div>` : ""}
                      ${item.details ? `<div class="small" style="white-space:pre-wrap;word-break:break-word;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-top:4px">${e(item.details)}</div>` : ""}
                    </div>
                  </div>
                </div>

                <div style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;display:grid;gap:8px">
                  <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
                    <input
                      type="text"
                      data-lr-note="${e(item.id)}"
                      value="${e(item.adminNote || "")}"
                      maxlength="1000"
                      placeholder="Внутренний комментарий / результат обработки"
                      style="flex:1;min-width:220px"
                      ${isBusy ? "disabled" : ""}
                    />
                    <button type="button" class="btn alt sm" data-lr-save-note="${e(item.id)}" ${isBusy ? "disabled" : ""}>Сохранить заметку</button>
                  </div>
                  <div class="row sp" style="gap:8px;flex-wrap:wrap;align-items:center">
                    <div class="row" style="gap:6px;flex-wrap:wrap">
                      ${st !== "in_progress" ? `<button type="button" class="btn alt sm" data-lr-status="in_progress" data-lr-id="${e(item.id)}" ${isBusy ? "disabled" : ""}>В работу</button>` : ""}
                      ${st !== "done" ? `<button type="button" class="btn sm" data-lr-status="done" data-lr-id="${e(item.id)}" ${isBusy ? "disabled" : ""}>Выполнено</button>` : ""}
                      ${st !== "rejected" ? `<button type="button" class="btn alt sm" data-lr-status="rejected" data-lr-id="${e(item.id)}" ${isBusy ? "disabled" : ""}>Отклонить</button>` : ""}
                      ${st !== "received" ? `<button type="button" class="btn alt sm" data-lr-status="received" data-lr-id="${e(item.id)}" ${isBusy ? "disabled" : ""}>Вернуть в новые</button>` : ""}
                    </div>
                    <div>
                      ${isConfirmingDelete
                        ? `<span class="small muted" style="margin-right:6px">Удалить запись?</span>
                           <button type="button" class="btn sm" style="background:#dc2626;border-color:#dc2626;color:#fff" data-lr-confirm-del="${e(item.id)}" ${isBusy ? "disabled" : ""}>Да, удалить</button>
                           <button type="button" class="btn alt sm" data-lr-cancel-del="${e(item.id)}" ${isBusy ? "disabled" : ""}>Отмена</button>`
                        : `<button type="button" class="btn alt sm" data-lr-ask-del="${e(item.id)}" ${isBusy ? "disabled" : ""}>Удалить</button>`}
                    </div>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="panel" style="margin-top:10px"><div class="small muted">Обращений по выбранному фильтру нет.</div></div>`;

    setHtml(
      ab,
      `
      <div class="panel">
        <div class="row sp" style="gap:10px;flex-wrap:wrap;align-items:center">
          <div>
            <h2 style="margin:0;font-size:18px">📋 Обращения по 152-ФЗ</h2>
            <div class="small muted" style="margin-top:2px">Заявки пользователей на выгрузку, исправление, отзыв согласия и удаление персональных данных. Открытые обращения не удаляются автоматически; хранятся до ${500} последних закрытых.</div>
          </div>
          <button type="button" class="btn alt sm" id="lr_refresh_btn">Обновить</button>
        </div>

        <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:12px">
          <div class="panel" style="margin:0;padding:10px 14px;min-width:110px;flex:1">
            <div class="small muted">Всего</div>
            <div style="font-size:18px;font-weight:800">${counts.total}</div>
          </div>
          <div class="panel" style="margin:0;padding:10px 14px;min-width:110px;flex:1;background:${counts.open ? "#eff6ff" : "#f8fafc"};border-color:${counts.open ? "#93c5fd" : "#e2e8f0"}">
            <div class="small muted">Открытых</div>
            <div style="font-size:18px;font-weight:800;color:${counts.open ? "#1e40af" : "#334155"}">${counts.open}</div>
          </div>
          <div class="panel" style="margin:0;padding:10px 14px;min-width:110px;flex:1">
            <div class="small muted">Выполнено</div>
            <div style="font-size:18px;font-weight:800;color:#15803d">${counts.done}</div>
          </div>
          <div class="panel" style="margin:0;padding:10px 14px;min-width:110px;flex:1">
            <div class="small muted">Отклонено</div>
            <div style="font-size:18px;font-weight:800;color:#991b1b">${counts.rejected}</div>
          </div>
        </div>

        <div class="row sp" style="gap:10px;flex-wrap:wrap;margin-top:12px;align-items:center">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${FILTERS.map((f) => {
              const active = currentFilter === f.id;
              return `<button type="button" class="btn sm ${active ? "" : "alt"}" data-lr-filter="${e(f.id)}">${e(f.label)}</button>`;
            }).join("")}
          </div>
          <form id="lr_search_form" class="row" style="gap:6px;flex:1;min-width:220px;max-width:340px;margin:0">
            <input type="text" id="lr_search_input" value="${e(currentQuery)}" placeholder="Поиск: ID, @username, email, TG ID" style="flex:1;margin:0" />
            <button type="submit" class="btn alt sm">Найти</button>
          </form>
        </div>
      </div>
      ${listHtml}
      `
    );

    const refreshBtn = ab.querySelector("#lr_refresh_btn");
    if (refreshBtn) refreshBtn.onclick = () => { loadData().catch((err: any) => toast?.(err?.message || "Ошибка загрузки", true)); };

    const searchForm = ab.querySelector("#lr_search_form");
    const searchInput = ab.querySelector("#lr_search_input");
    if (searchForm && searchInput) {
      searchForm.onsubmit = (ev: any) => {
        ev.preventDefault();
        currentQuery = String(searchInput.value || "").trim();
        loadData().catch((err: any) => toast?.(err?.message || "Ошибка поиска", true));
      };
    }

    ab.querySelectorAll("[data-lr-filter]").forEach((btn: any) => {
      btn.onclick = () => {
        currentFilter = btn.dataset.lrFilter || "open";
        confirmDeleteId = "";
        loadData().catch((err: any) => toast?.(err?.message || "Ошибка фильтрации", true));
      };
    });

    ab.querySelectorAll("[data-lr-save-note]").forEach((btn: any) => {
      btn.onclick = () => {
        const id = btn.dataset.lrSaveNote || "";
        const noteEl = ab.querySelector(`[data-lr-note="${CSS.escape(id)}"]`);
        updateRequest(id, { note: noteEl ? noteEl.value : "" });
      };
    });

    ab.querySelectorAll("[data-lr-status]").forEach((btn: any) => {
      btn.onclick = () => {
        const id = btn.dataset.lrId || "";
        const status = btn.dataset.lrStatus || "";
        const noteEl = ab.querySelector(`[data-lr-note="${CSS.escape(id)}"]`);
        updateRequest(id, { status, note: noteEl ? noteEl.value : undefined });
      };
    });

    ab.querySelectorAll("[data-lr-ask-del]").forEach((btn: any) => {
      btn.onclick = () => {
        confirmDeleteId = btn.dataset.lrAskDel || "";
        render();
      };
    });

    ab.querySelectorAll("[data-lr-cancel-del]").forEach((btn: any) => {
      btn.onclick = () => {
        confirmDeleteId = "";
        render();
      };
    });

    ab.querySelectorAll("[data-lr-confirm-del]").forEach((btn: any) => {
      btn.onclick = () => {
        const id = btn.dataset.lrConfirmDel || "";
        if (id) deleteRequest(id);
      };
    });
  };

  setHtml(ab, `<div class="panel"><div class="small muted">Загрузка обращений по 152-ФЗ…</div></div>`);
  try {
    await loadData();
  } catch (err: any) {
    if (!isAlive()) return;
    setHtml(ab, `<div class="panel"><div class="err">Не удалось загрузить обращения по 152-ФЗ: ${e(err?.message || err)}</div></div>`);
  }
}
