import crypto from "node:crypto";
import type { Express, Request, Response } from "express";

export interface LegalRouteHelpers {
  app: Express;
  db: any;
  onSaveSettings?: () => void;
  onSaveLegalRequests?: () => void;
  requireAdmin?: any;
  resolveSiteUrl: (req?: Request) => string;
  renderStaticPage: (
    req: Request,
    opts: {
      canonicalPath: string;
      title: string;
      description: string;
      breadcrumbs: Array<{ name: string; path: string }>;
      extraJsonLd?: any[];
      bodyHtml: string;
      robots?: string;
      ogType?: string;
    }
  ) => string;
  escHtml: (v: any) => string;
  siteName: string;
  tgBotHandle: string;
  tgBotUrl: string;
  tgChannelHandle: string;
  tgChannelUrl: string;
  tgChatUrl: string;
}

export const LEGAL_EFFECTIVE_DATE = "24 декабря 2026 г.";
export const LEGAL_EFFECTIVE_ISO = "2026-12-24";
export const LEGAL_VERSION = "1.0";

const REQUEST_WINDOW_MS = 10 * 60 * 1000;
const REQUEST_MAX_PER_IP = 5;
export const MAX_OPEN_LEGAL_REQUESTS = 2000;
export const MAX_CLOSED_LEGAL_REQUESTS = 500;

export const ALLOWED_LEGAL_STATUSES = new Set([
  "received",
  "in_progress",
  "done",
  "rejected",
]);

export function resolveLegalClientIp(req: Request): string {
  return (
    String(req.ip || req.socket?.remoteAddress || "unknown")
      .trim()
      .slice(0, 64) || "unknown"
  );
}

export function isOpenLegalRequest(entry: any): boolean {
  const st = String(entry?.status || "received").trim().toLowerCase();
  return st === "received" || st === "in_progress";
}

export function getLegalRequestCounts(list: any[]) {
  const items = Array.isArray(list) ? list : [];
  let received = 0;
  let inProgress = 0;
  let done = 0;
  let rejected = 0;
  for (const r of items) {
    if (!r || typeof r !== "object") continue;
    const st = String(r.status || "received").trim().toLowerCase();
    if (st === "in_progress") inProgress += 1;
    else if (st === "done") done += 1;
    else if (st === "rejected") rejected += 1;
    else received += 1;
  }
  return {
    total: received + inProgress + done + rejected,
    open: received + inProgress,
    received,
    inProgress,
    done,
    rejected,
  };
}

/**
 * Keeps every open 152-FZ request intact and only trims the oldest closed
 * entries (done/rejected) beyond MAX_CLOSED_LEGAL_REQUESTS.
 */
export function pruneLegalRequests(list: any[]): any[] {
  if (!Array.isArray(list)) return [];
  const next: any[] = [];
  let closedKept = 0;
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    if (isOpenLegalRequest(item)) {
      next.push(item);
    } else if (closedKept < MAX_CLOSED_LEGAL_REQUESTS) {
      next.push(item);
      closedKept += 1;
    }
  }
  return next;
}

const ALLOWED_REQUEST_TYPES = new Set([
  "delete",
  "export",
  "rectify",
  "withdraw",
  "other",
]);

const REQUEST_TYPE_LABELS: Record<string, string> = {
  delete: "Удаление персональных данных и логов",
  export: "Выгрузка (копия) обрабатываемых данных",
  rectify: "Уточнение или исправление данных",
  withdraw: "Отзыв согласия на обработку ПДн",
  other: "Иное обращение по 152-ФЗ",
};

export interface OperatorInfo {
  name: string;
  inn: string;
  ogrn: string;
  address: string;
  email: string;
  isConfigured: boolean;
}

function getOperatorInfo(db: any): OperatorInfo {
  const s = db?.settings || {};
  const lo = s.legalOperator || {};
  const name = String(lo.name || process.env.LEGAL_OPERATOR_NAME || "").trim();
  const inn = String(lo.inn || process.env.LEGAL_OPERATOR_INN || "").trim();
  const ogrn = String(lo.ogrn || process.env.LEGAL_OPERATOR_OGRN || "").trim();
  const address = String(lo.address || process.env.LEGAL_OPERATOR_ADDRESS || "").trim();
  const email = String(lo.email || process.env.LEGAL_OPERATOR_EMAIL || "").trim();
  return {
    name,
    inn,
    ogrn,
    address,
    email,
    isConfigured: Boolean(name || inn || email),
  };
}

function renderOperatorBlock(h: LegalRouteHelpers): string {
  const e = h.escHtml;
  const op = getOperatorInfo(h.db);
  const rows: string[] = [
    `<li><b>Проект / платформа:</b> ${e(h.siteName)} (футбольный симулятор, веб-приложение и Telegram Mini App)</li>`,
  ];
  if (op.name) {
    rows.push(`<li><b>Оператор ПДн:</b> ${e(op.name)}</li>`);
  } else {
    rows.push(`<li><b>Оператор / администрация:</b> Администрация проекта ${e(h.siteName)} (контактный канал указан ниже)</li>`);
  }
  if (op.inn) rows.push(`<li><b>ИНН:</b> ${e(op.inn)}</li>`);
  if (op.ogrn) rows.push(`<li><b>ОГРН / ОГРНИП:</b> ${e(op.ogrn)}</li>`);
  if (op.address) rows.push(`<li><b>Адрес:</b> ${e(op.address)}</li>`);
  if (op.email) {
    rows.push(
      `<li><b>Email для юридических обращений:</b> <a href="mailto:${e(op.email)}">${e(op.email)}</a></li>`
    );
  }
  rows.push(
    `<li><b>Официальный бот (связь и поддержка):</b> <a href="${e(h.tgBotUrl)}" target="_blank" rel="noopener noreferrer">${e(h.tgBotHandle)}</a></li>`,
    `<li><b>Официальный канал:</b> <a href="${e(h.tgChannelUrl)}" target="_blank" rel="noopener noreferrer">${e(h.tgChannelHandle)}</a></li>`,
    `<li><b>Чат сообщества:</b> <a href="${e(h.tgChatUrl)}" target="_blank" rel="noopener noreferrer">${e(h.tgChatUrl)}</a></li>`
  );
  return `<ul>${rows.join("")}</ul>`;
}

function renderLegalSubnav(activePath: string, escHtml: (v: any) => string): string {
  const items = [
    { path: "/legal", label: "Правовой центр" },
    { path: "/privacy", label: "Политика (152-ФЗ)" },
    { path: "/terms", label: "Соглашение" },
    { path: "/offer", label: "Оферта" },
    { path: "/cookies", label: "Cookie и хранилище" },
  ];
  return `<nav aria-label="Юридические документы" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px">${items
    .map((it) => {
      const active = activePath === it.path;
      const cls = active ? "btn" : "btn btn-alt";
      return `<a class="${cls}" href="${escHtml(it.path)}" style="padding:7px 14px;font-size:13.5px;white-space:nowrap"${
        active ? ' aria-current="page"' : ""
      }>${escHtml(it.label)}</a>`;
    })
    .join("")}</nav>`;
}

function renderConsentStatusInlineScript(): string {
  return `<script>
(function(){
  var KEY = 'rpl_legal_consent_v1';
  function readState(){
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) { return null; }
  }
  function paintStatus(){
    var box = document.getElementById('legal_consent_status_text');
    if (!box) return;
    var st = readState();
    if (!st) {
      box.textContent = 'Согласие ещё не сохранено — выбор доступен в баннере внизу страницы или по кнопке ниже.';
      return;
    }
    var parts = ['Необходимые (cookie vrpl_gid и сессия): включены'];
    parts.push('Логи ошибок (/api/client-error): ' + (st.diagnostics !== false ? 'включены' : 'отключены'));
    parts.push('Реклама и партнёры (Adsgram, MGRAM, Flyer, Linkni): ' + (st.ads !== false ? 'включены' : 'отключены'));
    box.textContent = parts.join(' · ') + '.';
  }
  paintStatus();
  window.addEventListener('vrpl:consent-updated', paintStatus);
  document.querySelectorAll('[data-open-cookie-settings]').forEach(function(btn){
    btn.addEventListener('click', function(){
      if (typeof window.__VRPL_OPEN_COOKIE_SETTINGS__ === 'function') {
        window.__VRPL_OPEN_COOKIE_SETTINGS__();
      }
    });
  });
})();
</script>`;
}

function renderDataRequestFormScript(): string {
  return `<script>
(function(){
  var form = document.getElementById('pd_request_form');
  if (!form) return;
  var out = document.getElementById('pd_request_result');
  var btn = document.getElementById('pd_request_submit');
  form.addEventListener('submit', function(ev){
    ev.preventDefault();
    if (!out || !btn) return;
    var typeEl = form.querySelector('[name="requestType"]');
    var contactEl = form.querySelector('[name="contact"]');
    var tgIdEl = form.querySelector('[name="tgId"]');
    var detailsEl = form.querySelector('[name="details"]');
    var confirmEl = form.querySelector('[name="confirm152"]');
    var payload = {
      requestType: typeEl ? typeEl.value : 'delete',
      contact: contactEl ? contactEl.value.trim() : '',
      tgId: tgIdEl ? tgIdEl.value.trim() : '',
      details: detailsEl ? detailsEl.value.trim() : '',
      confirm152: confirmEl ? !!confirmEl.checked : false
    };
    if (!payload.contact) {
      out.style.display = 'block';
      out.style.background = '#fef2f2';
      out.style.borderColor = '#fca5a5';
      out.style.color = '#7f1d1d';
      out.textContent = 'Укажите Telegram @username или email для ответа по обращению.';
      return;
    }
    if (!payload.confirm152) {
      out.style.display = 'block';
      out.style.background = '#fef2f2';
      out.style.borderColor = '#fca5a5';
      out.style.color = '#7f1d1d';
      out.textContent = 'Подтвердите согласие на обработку указанного контакта для рассмотрения заявки.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Отправка…';
    fetch('/api/legal/data-request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function(r){
      return r.json().then(function(d){ return { ok: r.ok, data: d }; });
    }).then(function(res){
      out.style.display = 'block';
      if (res.ok && res.data && res.data.ok) {
        out.style.background = '#f0fdf4';
        out.style.borderColor = '#86efac';
        out.style.color = '#14532d';
        out.textContent = 'Заявка зарегистрирована. Номер обращения: ' + res.data.requestId + '. Для ускоренного подтверждения личности напишите боту @RPLVIRT_bot и укажите этот номер.';
        form.reset();
      } else {
        out.style.background = '#fef2f2';
        out.style.borderColor = '#fca5a5';
        out.style.color = '#7f1d1d';
        out.textContent = (res.data && res.data.error) ? res.data.error : 'Не удалось отправить заявку. Попробуйте ещё раз позже.';
      }
    }).catch(function(){
      out.style.display = 'block';
      out.style.background = '#fef2f2';
      out.style.borderColor = '#fca5a5';
      out.style.color = '#7f1d1d';
      out.textContent = 'Ошибка соединения. Попробуйте позже или напишите напрямую в @RPLVIRT_bot.';
    }).finally(function(){
      btn.disabled = false;
      btn.textContent = 'Отправить обращение';
    });
  });
})();
</script>`;
}

export function registerLegalRoutes(h: LegalRouteHelpers): void {
  const { app, escHtml: e, renderStaticPage, resolveSiteUrl } = h;
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();
  const saveLegal = () => {
    if (h.onSaveLegalRequests) h.onSaveLegalRequests();
    else h.onSaveSettings?.();
  };

  app.get("/api/legal/info", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const op = getOperatorInfo(h.db);
    res.setHeader("Cache-Control", "public, max-age=600");
    return res.json({
      service: h.siteName,
      version: LEGAL_VERSION,
      effectiveDate: LEGAL_EFFECTIVE_ISO,
      lawReference: "Федеральный закон РФ № 152-ФЗ «О персональных данных»",
      pages: {
        hub: `${baseUrl}/legal`,
        privacy: `${baseUrl}/privacy`,
        terms: `${baseUrl}/terms`,
        offer: `${baseUrl}/offer`,
        cookies: `${baseUrl}/cookies`,
      },
      dataCollected: [
        "Telegram ID",
        "Telegram username",
        "Telegram display name",
        "Telegram profile photo URL",
        "Signed guest cookie (vrpl_gid, HttpOnly)",
        "Client diagnostic error logs (/api/client-error)",
        "Gameplay predictions, votes, club settings",
      ],
      adAndPartnerServices: [
        { name: "Adsgram", domain: "sad.adsgram.ai", purpose: "Вознаграждаемая реклама" },
        { name: "MGRAM", domain: "api.mgram.biz", purpose: "Рекламные задания и бонусы" },
        { name: "Flyer (Flyero)", domain: "api.flyerservice.io", purpose: "Проверка партнёрских подписок" },
        { name: "Linkni", domain: "go.linkni.me", purpose: "Спонсорские переходы" },
      ],
      realMoneyGambling: false,
      operatorConfigured: op.isConfigured,
      contacts: {
        bot: h.tgBotUrl,
        channel: h.tgChannelUrl,
        chat: h.tgChatUrl,
        ...(op.email ? { email: op.email } : {}),
      },
    });
  });

  app.post("/api/legal/data-request", (req: Request, res: Response) => {
    const ip = resolveLegalClientIp(req);
    const now = Date.now();
    const bucket = ipBuckets.get(ip);
    if (bucket && now < bucket.resetAt) {
      if (bucket.count >= REQUEST_MAX_PER_IP) {
        return res.status(429).json({
          ok: false,
          error: "Слишком много обращений с вашего адреса. Повторите попытку через 10 минут.",
        });
      }
      bucket.count += 1;
    } else {
      ipBuckets.set(ip, { count: 1, resetAt: now + REQUEST_WINDOW_MS });
      if (ipBuckets.size > 500) {
        for (const [k, v] of ipBuckets) {
          if (now >= v.resetAt) ipBuckets.delete(k);
        }
      }
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const requestTypeRaw = String(body.requestType || "delete").trim().toLowerCase();
    const requestType = ALLOWED_REQUEST_TYPES.has(requestTypeRaw) ? requestTypeRaw : "other";
    const contact = String(body.contact || "").trim().slice(0, 140);
    const tgIdRaw = String(body.tgId || "").replace(/\D+/g, "").slice(0, 20);
    const details = String(body.details || "").trim().slice(0, 1200);
    const confirm152 = Boolean(body.confirm152);

    if (!contact || contact.length < 3) {
      return res.status(400).json({
        ok: false,
        error: "Укажите корректный Telegram @username или адрес электронной почты для ответа.",
      });
    }
    if (!confirm152) {
      return res.status(400).json({
        ok: false,
        error: "Необходимо подтвердить согласие на обработку контакта для рассмотрения обращения.",
      });
    }

    if (h.db && typeof h.db === "object") {
      if (!Array.isArray(h.db.legalRequests)) h.db.legalRequests = [];
      const counts = getLegalRequestCounts(h.db.legalRequests);
      if (counts.open >= MAX_OPEN_LEGAL_REQUESTS) {
        return res.status(503).json({
          ok: false,
          error: `Очередь обращений временно переполнена. Пожалуйста, направьте запрос напрямую боту ${h.tgBotHandle}.`,
        });
      }
    }

    const requestId = `VRPL-REQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const entry = {
      id: requestId,
      type: requestType,
      typeLabel: REQUEST_TYPE_LABELS[requestType] || REQUEST_TYPE_LABELS.other,
      contact,
      tgId: tgIdRaw,
      details,
      createdAt: new Date(now).toISOString(),
      status: "received",
    };

    try {
      if (h.db && typeof h.db === "object") {
        if (!Array.isArray(h.db.legalRequests)) h.db.legalRequests = [];
        h.db.legalRequests.unshift(entry);
        h.db.legalRequests = pruneLegalRequests(h.db.legalRequests);
        saveLegal();
      }
    } catch (err: any) {
      console.error("[legal] save request failed:", err?.message || err);
      return res.status(500).json({
        ok: false,
        error: `Не удалось сохранить обращение. Повторите попытку позже или напишите боту ${h.tgBotHandle}.`,
      });
    }

    return res.status(201).json({
      ok: true,
      requestId,
      type: requestType,
      status: "received",
      slaDays: 10,
      note: "Обращение зарегистрировано. Для подтверждения владения аккаунтом Telegram напишите боту @RPLVIRT_bot с указанным номером.",
    });
  });

  if (typeof h.requireAdmin === "function") {
    app.get("/api/admin/legal-requests", h.requireAdmin, (req: Request, res: Response) => {
      const list = Array.isArray(h.db?.legalRequests) ? h.db.legalRequests : [];
      const counts = getLegalRequestCounts(list);
      const statusFilter = String(req.query.status || "all").trim().toLowerCase();
      const q = String(req.query.q || "").trim().toLowerCase().slice(0, 120);

      const items = list
        .filter((r: any) => r && typeof r === "object")
        .filter((r: any) => {
          const st = String(r.status || "received").trim().toLowerCase();
          if (statusFilter === "open") return st === "received" || st === "in_progress";
          if (statusFilter && statusFilter !== "all") return st === statusFilter;
          return true;
        })
        .filter((r: any) => {
          if (!q) return true;
          const hay = [r.id, r.contact, r.tgId, r.details, r.typeLabel, r.adminNote]
            .map((v) => String(v || "").toLowerCase())
            .join(" ");
          return hay.includes(q);
        })
        .slice()
        .sort((a: any, b: any) => {
          const ta = Date.parse(String(a.createdAt || "")) || 0;
          const tb = Date.parse(String(b.createdAt || "")) || 0;
          return tb - ta;
        });

      return res.json({
        ok: true,
        items,
        counts,
        slaDays: 10,
      });
    });

    app.post("/api/admin/legal-requests/:id/status", h.requireAdmin, (req: Request, res: Response) => {
      const id = String(req.params.id || "").trim();
      if (!id || id.length > 40) {
        return res.status(400).json({ ok: false, error: "Некорректный идентификатор обращения." });
      }
      const list = Array.isArray(h.db?.legalRequests) ? h.db.legalRequests : [];
      const item = list.find((r: any) => r && String(r.id || "") === id);
      if (!item) {
        return res.status(404).json({ ok: false, error: "Обращение не найдено." });
      }
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const nextStatusRaw = body.status !== undefined ? String(body.status).trim().toLowerCase() : String(item.status || "received").toLowerCase();
      if (!ALLOWED_LEGAL_STATUSES.has(nextStatusRaw)) {
        return res.status(400).json({ ok: false, error: "Недопустимый статус обращения." });
      }
      item.status = nextStatusRaw;
      item.updatedAt = new Date().toISOString();
      if (nextStatusRaw === "done" || nextStatusRaw === "rejected") {
        item.resolvedAt = item.resolvedAt || item.updatedAt;
      } else {
        delete item.resolvedAt;
      }
      if (typeof body.note === "string") {
        item.adminNote = body.note.trim().slice(0, 1000);
      }
      h.db.legalRequests = pruneLegalRequests(list);
      saveLegal();
      return res.json({
        ok: true,
        item,
        counts: getLegalRequestCounts(h.db.legalRequests),
      });
    });

    app.post("/api/admin/legal-requests/:id/delete", h.requireAdmin, (req: Request, res: Response) => {
      const id = String(req.params.id || "").trim();
      if (!id || id.length > 40) {
        return res.status(400).json({ ok: false, error: "Некорректный идентификатор обращения." });
      }
      const list = Array.isArray(h.db?.legalRequests) ? h.db.legalRequests : [];
      const idx = list.findIndex((r: any) => r && String(r.id || "") === id);
      if (idx < 0) {
        return res.status(404).json({ ok: false, error: "Обращение не найдено." });
      }
      list.splice(idx, 1);
      h.db.legalRequests = list;
      saveLegal();
      return res.json({
        ok: true,
        deletedId: id,
        counts: getLegalRequestCounts(h.db.legalRequests),
      });
    });
  }

  // --- /legal : Правовой центр и доверие ---
  app.get("/legal", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const html = renderStaticPage(req, {
      canonicalPath: "/legal",
      title: "Правовой центр и доверие",
      description:
        "Правовые документы VRPL: Политика конфиденциальности (152-ФЗ), Пользовательское соглашение, Оферта, Политика Cookie и раскрытие рекламных партнёров Adsgram, MGRAM, Flyer, Linkni.",
      breadcrumbs: [
        { name: "Главная", path: "/" },
        { name: "Правовой центр", path: "/legal" },
      ],
      extraJsonLd: [
        {
          "@type": "WebPage",
          name: `Правовой центр и доверие — ${h.siteName}`,
          url: `${baseUrl}/legal`,
          dateModified: LEGAL_EFFECTIVE_ISO,
          inLanguage: "ru-RU",
        },
      ],
      bodyHtml: `
        ${renderLegalSubnav("/legal", e)}
        <section class="seo-hero">
          <h1>Правовой центр и признаки доверия VRPL</h1>
          <p>Открытая информация о том, как платформа обрабатывает данные Telegram, ведёт технические журналы ошибок, использует файлы cookie и взаимодействует с рекламными партнёрами. Редакция от ${e(LEGAL_EFFECTIVE_DATE)}.</p>
          <div class="seo-hero-actions">
            <a class="btn btn-gold" href="/privacy#data-request">Удалить или выгрузить данные</a>
            <button type="button" class="btn btn-dark-alt" data-open-cookie-settings style="cursor:pointer">Настройки cookie</button>
          </div>
        </section>

        <div class="kpi-row">
          <div class="kpi"><b>0 ₽</b><span>Без ставок на реальные деньги</span></div>
          <div class="kpi"><b>152-ФЗ</b><span>Раскрытие обработки ПДн</span></div>
          <div class="kpi"><b>4 SDK</b><span>Рекламные партнёры перечислены</span></div>
          <div class="kpi"><b>HttpOnly</b><span>Подписанная cookie сессии</span></div>
        </div>

        <section class="card">
          <h2>Юридические документы</h2>
          <div class="grid2">
            <a class="item-link" href="/privacy">
              <strong>Политика конфиденциальности (152-ФЗ)</strong>
              <span>Telegram ID, юзернейм, фото профиля, логи ошибок, сроки хранения, права субъекта ПДн и форма обращения.</span>
            </a>
            <a class="item-link" href="/terms">
              <strong>Пользовательское соглашение</strong>
              <span>Правила использования симулятора, ограничения, роль ИИ-комментариев и отсутствие денежных ставок.</span>
            </a>
            <a class="item-link" href="/offer">
              <strong>Публичная оферта</strong>
              <span>Бесплатный характер сервиса, статус виртуальной валюты (€) и монет прогнозов, добровольность рекламных заданий.</span>
            </a>
            <a class="item-link" href="/cookies">
              <strong>Политика Cookie и хранилища браузера</strong>
              <span>Полный реестр cookie vrpl_gid, ключей localStorage/sessionStorage и управление согласием.</span>
            </a>
          </div>
        </section>

        <section class="card">
          <h2>Краткая сводка: какие данные собирает VRPL</h2>
          <div class="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Категория</th>
                  <th>Конкретные поля</th>
                  <th>Цель</th>
                  <th>Обязательность</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>Профиль Telegram</b></td>
                  <td>Telegram ID, @username, имя/фамилия, URL фото профиля, подпись <code>initData</code></td>
                  <td>Вход в Mini App, отображение имени и аватара в рейтингах и прогнозах, уведомления бота</td>
                  <td>Только при входе через Telegram</td>
                </tr>
                <tr>
                  <td><b>Сессия гостя и клуба</b></td>
                  <td>Cookie <code>vrpl_gid</code> (HttpOnly), токен <code>tok</code>, ID клиента</td>
                  <td>Защита голосований и прогнозов от накрутки, работа кабинета владельца</td>
                  <td>Строго необходимо</td>
                </tr>
                <tr>
                  <td><b>Диагностика сбоев</b></td>
                  <td>Тип/код ошибки, URL страницы, версия, статус сети, усечённый стек</td>
                  <td>Обнаружение и исправление ошибок загрузки и API (<code>/api/client-error</code>)</td>
                  <td>Можно отключить в настройках cookie</td>
                </tr>
                <tr>
                  <td><b>Реклама и партнёры</b></td>
                  <td>Статус показа / выполнения заданий и ID пользователя для начисления бонусов</td>
                  <td>Показ рекламы Adsgram, MGRAM, проверка подписок Flyer, переходы Linkni</td>
                  <td>Только по выбору и с согласием</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <h2>Раскрытие рекламных и партнёрских сервисов</h2>
          <div class="grid2">
            <div>
              <h3>Adsgram</h3>
              <p>Скрипт <code>sad.adsgram.ai</code> загружается для показа добровольной вознаграждаемой рекламы внутри Telegram Mini App и браузера. За просмотр начисляются только внутриигровые бонусы (игровые евро € или монеты прогнозов).</p>
            </div>
            <div>
              <h3>MGRAM</h3>
              <p>Сервис <code>api.mgram.biz</code> используется для показа рекламных заданий с внутриигровым вознаграждением. Выполнение заданий является добровольным и не требует денежной оплаты.</p>
            </div>
            <div>
              <h3>Flyer (Flyero)</h3>
              <p>Сервисы <code>api.flyerservice.io</code> и <code>api.flyerhubs.com</code> могут применяться для проверки партнёрских подписок в Telegram (не чаще установленного интервала, по умолчанию 1 раз в 24 часа).</p>
            </div>
            <div>
              <h3>Linkni</h3>
              <p>Сервис <code>go.linkni.me</code> используется для спонсорских заданий и переходов с проверкой выполнения и начислением игровых бонусов внутри платформы.</p>
            </div>
          </div>
          <p class="meta-line" style="margin-top:12px">Ваше текущее согласие: <span id="legal_consent_status_text">проверяем…</span></p>
          <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:10px">
            <button type="button" class="btn" data-open-cookie-settings style="cursor:pointer">Изменить настройки cookie</button>
            <a class="btn btn-alt" href="/about">О проекте и методике</a>
          </div>
        </section>

        <section class="card">
          <h2>Официальные контакты и статус оператора</h2>
          ${renderOperatorBlock(h)}
        </section>
        ${renderConsentStatusInlineScript()}
      `,
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.status(200).send(html);
  });

  // --- /privacy : Политика конфиденциальности (152-ФЗ) ---
  app.get("/privacy", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const html = renderStaticPage(req, {
      canonicalPath: "/privacy",
      title: "Политика конфиденциальности (152-ФЗ)",
      description:
        "Политика конфиденциальности и обработки персональных данных VRPL в соответствии с 152-ФЗ: сбор Telegram ID, username, фото профиля, логов ошибок и передача в Adsgram, MGRAM, Flyer, Linkni.",
      breadcrumbs: [
        { name: "Главная", path: "/" },
        { name: "Правовой центр", path: "/legal" },
        { name: "Политика конфиденциальности", path: "/privacy" },
      ],
      extraJsonLd: [
        {
          "@type": "WebPage",
          name: `Политика конфиденциальности и обработки персональных данных — ${h.siteName}`,
          url: `${baseUrl}/privacy`,
          dateModified: LEGAL_EFFECTIVE_ISO,
          inLanguage: "ru-RU",
        },
      ],
      bodyHtml: `
        ${renderLegalSubnav("/privacy", e)}
        <section class="seo-hero">
          <h1>Политика конфиденциальности и обработки персональных данных</h1>
          <p>Составлена с учётом требований Федерального закона РФ от 27.07.2006 № 152-ФЗ «О персональных данных». Версия ${e(LEGAL_VERSION)} · вступила в силу ${e(LEGAL_EFFECTIVE_DATE)}.</p>
          <div class="seo-hero-actions">
            <a class="btn btn-gold" href="#data-request">Подать запрос по 152-ФЗ</a>
            <button type="button" class="btn btn-dark-alt" data-open-cookie-settings style="cursor:pointer">Настройки cookie</button>
          </div>
        </section>

        <section class="card">
          <h2>1. Общие положения и оператор данных</h2>
          <p>Настоящая Политика определяет порядок обработки и защиты персональных и технических данных пользователей платформы <strong>${e(h.siteName)}</strong> (далее — «Сервис»), доступной через браузер и Telegram Mini App (${e(h.tgBotHandle)}).</p>
          <p>Используя Сервис, авторизуясь через Telegram Mini App или направляя согласие через баннер cookie, пользователь подтверждает, что ознакомлен с настоящей Политикой и условиями обработки данных в соответствии со ст. 6 и ст. 9 № 152-ФЗ.</p>
          ${renderOperatorBlock(h)}
        </section>

        <section class="card">
          <h2>2. Какие данные мы собираем</h2>
          <p>Сервис не запрашивает паспортные данные, номера банковских карт, домашние адреса или телефоны. Объём обрабатываемых сведений ограничен задачами работы игрового симулятора:</p>
          <div class="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Тип данных</th>
                  <th>Источник</th>
                  <th>Зачем используется</th>
                  <th>Срок хранения</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>Telegram ID</b> (числовой идентификатор)</td>
                  <td>Telegram WebApp <code>initData</code></td>
                  <td>Уникальная идентификация профиля, привязка прогнозов, наград и статуса владельца клуба, уведомления через бота</td>
                  <td>На время использования аккаунта или до запроса на удаление</td>
                </tr>
                <tr>
                  <td><b>@username, имя и фамилия</b></td>
                  <td>Telegram WebApp <code>initData</code></td>
                  <td>Отображение имени в таблицах лидеров прогнозов, комментариях и вопросах лучшему игроку матча</td>
                  <td>До обновления в Telegram или удаления профиля</td>
                </tr>
                <tr>
                  <td><b>Фото профиля (<code>photo_url</code>)</b></td>
                  <td>Telegram WebApp <code>initData</code></td>
                  <td>Показ аватара рядом с ником в профиле и рейтингах (сохраняется ссылка на изображение, не бинарный файл)</td>
                  <td>До смены фото или удаления профиля</td>
                </tr>
                <tr>
                  <td><b>Криптоподпись <code>initData</code></b></td>
                  <td>Telegram WebApp SDK</td>
                  <td>Серверная проверка подлинности входа по алгоритму HMAC-SHA256 (защита от подделки чужого Telegram ID)</td>
                  <td>Не хранится постоянно, проверяется на запросе</td>
                </tr>
                <tr>
                  <td><b>Гостевая cookie <code>vrpl_gid</code> и ID клиента</b></td>
                  <td>Сервер и браузер</td>
                  <td>Работа без Telegram, защита голосований/прогнозов от повторных накруток, подсчёт онлайна</td>
                  <td>До 365 дней (cookie) или до очистки браузера</td>
                </tr>
                <tr>
                  <td><b>Токен доступа клуба (<code>tok</code>)</b></td>
                  <td>Вводится по выданному коду <code>XXXX-XXXX</code></td>
                  <td>Авторизация владельца виртуального клуба (сам код доступа автоматически удаляется из <code>localStorage</code>)</td>
                  <td>До выхода из сессии или отзыва администратором</td>
                </tr>
                <tr>
                  <td><b>Логи ошибок (<code>/api/client-error</code>)</b></td>
                  <td>Браузер (если включена диагностика)</td>
                  <td>Тип/код сбоя, сообщение, усечённый стек вызовов, путь страницы, версия, статус сети, <code>clientId</code> / <code>tgId</code></td>
                  <td>До 30 дней в оперативных журналах стабильности</td>
                </tr>
                <tr>
                  <td><b>Игровая активность</b></td>
                  <td>Действия пользователя</td>
                  <td>Прогнозы, голоса «Симпатии», вопросы MOTM, история рекламных наград в игровой валюте</td>
                  <td>На период игрового сезона и архивов лиги</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <h2>3. Цели и правовые основания обработки (152-ФЗ)</h2>
          <ul>
            <li>Предоставление доступа к функциям симулятора, матчам, лиге прогнозов и кабинету владельца клуба (исполнение пользовательского соглашения, п. 5 ч. 1 ст. 6 № 152-ФЗ).</li>
            <li>Отображение публичных игровых профилей в турнирных и прогнозных рейтингах (согласие пользователя, п. 1 ч. 1 ст. 6 № 152-ФЗ).</li>
            <li>Предотвращение злоупотреблений, мультиаккаунтинга, ботов и накрутки голосований (законный интерес оператора и обеспечение работоспособности сервиса).</li>
            <li>Диагностика технических сбоев и повышение стабильности веб-приложения и Mini App.</li>
            <li>Показ добровольных рекламных материалов и начисление внутриигровых бонусов (только при согласии пользователя в баннере cookie / при явном запуске задания).</li>
          </ul>
        </section>

        <section class="card">
          <h2>4. Передача данных третьим лицам и рекламные SDK</h2>
          <p>Сервис не продаёт базы пользователей. Взаимодействие с внешними сервисами происходит исключительно для работы указанных функций:</p>
          <div class="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Получатель / Сервис</th>
                  <th>Домен / API</th>
                  <th>Назначение и передаваемый контекст</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>Telegram Messenger Inc.</b></td>
                  <td><code>telegram.org</code>, <code>api.telegram.org</code></td>
                  <td>Передача <code>initData</code>, доставка игровых уведомлений и проверка подписки через Telegram Bot API</td>
                </tr>
                <tr>
                  <td><b>Adsgram</b></td>
                  <td><code>sad.adsgram.ai</code></td>
                  <td>Загрузка рекламного SDK и показ вознаграждаемой рекламы (обрабатывает технические параметры браузера и устройства согласно собственной политике Adsgram)</td>
                </tr>
                <tr>
                  <td><b>MGRAM</b></td>
                  <td><code>api.mgram.biz</code></td>
                  <td>Проверка выполнения рекламных заданий и начисление внутриигровых наград (может передаваться Telegram ID для зачёта задания)</td>
                </tr>
                <tr>
                  <td><b>Flyer (Flyero)</b></td>
                  <td><code>api.flyerservice.io</code>, <code>api.flyerhubs.com</code></td>
                  <td>Проверка партнёрской подписки при входе (передаётся Telegram ID пользователя для проверки факта подписки)</td>
                </tr>
                <tr>
                  <td><b>Linkni</b></td>
                  <td><code>go.linkni.me</code>, <code>t.me/linknibot/app</code></td>
                  <td>Спонсорские переходы и проверка выполнения задания для выдачи игрового бонуса</td>
                </tr>
                <tr>
                  <td><b>ИИ-провайдеры (Gemini и др.)</b></td>
                  <td>Серверный API</td>
                  <td>Генерация текстовых комментариев, интервью и разборов матчей. Передаются только игровые данные (составы, счёт, события матча) без Telegram ID и личных контактов</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p style="margin-top:10px">Поскольку Telegram, Adsgram и часть партнёрских сервисов могут обрабатывать технические данные на серверах за пределами РФ, авторизуясь через Telegram Mini App и соглашаясь на рекламную категорию в настройках cookie, пользователь выражает осведомлённое согласие на соответствующую трансграничную передачу в объёме, необходимом для работы выбранного сервиса (ст. 12 № 152-ФЗ).</p>
        </section>

        <section class="card">
          <h2>5. Меры безопасности и защиты данных</h2>
          <ul>
            <li>Криптографическая проверка подписи Telegram <code>initData</code> (HMAC-SHA256) с защитой от сравнения по времени (<code>timingSafeEqual</code>).</li>
            <li>Гостевая cookie <code>vrpl_gid</code> устанавливается с флагами <code>HttpOnly</code>, подписью HMAC и <code>SameSite=None; Secure</code> на HTTPS.</li>
            <li>Клиентский модуль диагностики (<code>stability_client.ts</code>) перед отправкой лога автоматически маскирует коды доступа (<code>[CODE]</code>), заголовки <code>Bearer [REDACTED]</code> и чувствительные query-параметры (<code>token</code>, <code>api_key</code>, <code>secret</code>, <code>password</code>).</li>
            <li>Ограничение частоты запросов (rate limiting) и размера принимаемых диагностических отчётов (до 64 КБ).</li>
            <li>Отказ от хранения паролей и платёжных реквизитов — Сервис не принимает платежи с банковских карт.</li>
          </ul>
        </section>

        <section class="card">
          <h2>6. Права пользователя (ст. 14, 21 № 152-ФЗ)</h2>
          <p>Вы вправе в любой момент:</p>
          <ul>
            <li>Получить сведения о том, какие данные о вас обрабатываются, и запросить их копию.</li>
            <li>Потребовать уточнения, блокирования или удаления своих данных (в том числе Telegram ID, <code>@username</code>, ссылки на фото и диагностических логов).</li>
            <li>Отозвать согласие на обработку персональных данных и/или отключить диагностику и рекламу через <button type="button" class="btn btn-alt" data-open-cookie-settings style="padding:3px 10px;font-size:12.5px;cursor:pointer;vertical-align:baseline">настройки cookie</button>.</li>
            <li>Направить жалобу в уполномоченный орган по защите прав субъектов ПДн (Роскомнадзор).</li>
          </ul>
          <p class="meta-line">Срок ответа на обращение — до 10 рабочих дней с момента подтверждения личности заявителя (в порядке ч. 3 ст. 14 № 152-ФЗ).</p>
        </section>

        <section class="card" id="data-request">
          <h2>7. Форма обращения по персональным данным (152-ФЗ)</h2>
          <p>Оставьте заявку на выгрузку, исправление, отзыв согласия или удаление ваших данных. Система присвоит ей уникальный номер регистрации.</p>
          <form id="pd_request_form" style="display:grid;gap:12px;max-width:640px;margin-top:12px">
            <div>
              <label for="pd_req_type" style="display:block;font-weight:600;margin-bottom:4px;font-size:14px">Тип обращения</label>
              <select id="pd_req_type" name="requestType" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;font:inherit">
                <option value="delete">Удаление данных профиля и логов ошибок</option>
                <option value="export">Выгрузка копии моих данных</option>
                <option value="rectify">Уточнение / исправление данных</option>
                <option value="withdraw">Отзыв согласия на обработку ПДн</option>
                <option value="other">Другой вопрос по 152-ФЗ</option>
              </select>
            </div>
            <div class="grid2" style="gap:12px">
              <div>
                <label for="pd_req_contact" style="display:block;font-weight:600;margin-bottom:4px;font-size:14px">Telegram @username или email *</label>
                <input id="pd_req_contact" name="contact" type="text" required maxlength="140" placeholder="@username или name@example.ru" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;font:inherit" />
              </div>
              <div>
                <label for="pd_req_tgid" style="display:block;font-weight:600;margin-bottom:4px;font-size:14px">Telegram ID (если известен)</label>
                <input id="pd_req_tgid" name="tgId" type="text" inputmode="numeric" maxlength="20" placeholder="Например, 123456789" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;font:inherit" />
              </div>
            </div>
            <div>
              <label for="pd_req_details" style="display:block;font-weight:600;margin-bottom:4px;font-size:14px">Комментарий</label>
              <textarea id="pd_req_details" name="details" rows="3" maxlength="1200" placeholder="Уточните, какие сведения нужно удалить, выгрузить или исправить" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;font:inherit;resize:vertical"></textarea>
            </div>
            <label style="display:flex;gap:8px;align-items:flex-start;font-size:13.5px;color:var(--muted);cursor:pointer">
              <input type="checkbox" name="confirm152" required style="margin-top:4px;width:auto" />
              <span>Я согласен(на) на обработку указанного контакта исключительно для рассмотрения настоящего обращения в соответствии с 152-ФЗ.</span>
            </label>
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
              <button type="submit" id="pd_request_submit" class="btn" style="cursor:pointer">Отправить обращение</button>
              <a class="btn btn-alt" href="${e(h.tgBotUrl)}" target="_blank" rel="noopener noreferrer">Написать в ${e(h.tgBotHandle)}</a>
            </div>
            <div id="pd_request_result" role="status" aria-live="polite" style="display:none;padding:12px 14px;border:1px solid var(--line);border-radius:8px;font-size:14px"></div>
          </form>
        </section>
        ${renderDataRequestFormScript()}
        ${renderConsentStatusInlineScript()}
      `,
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.status(200).send(html);
  });

  // --- /terms : Пользовательское соглашение ---
  app.get("/terms", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const html = renderStaticPage(req, {
      canonicalPath: "/terms",
      title: "Пользовательское соглашение",
      description:
        "Пользовательское соглашение VRPL: правила участия в симуляторе и лиге прогнозов, отсутствие ставок на реальные деньги, права на контент, реклама и ответственность.",
      breadcrumbs: [
        { name: "Главная", path: "/" },
        { name: "Правовой центр", path: "/legal" },
        { name: "Пользовательское соглашение", path: "/terms" },
      ],
      extraJsonLd: [
        {
          "@type": "WebPage",
          name: `Пользовательское соглашение — ${h.siteName}`,
          url: `${baseUrl}/terms`,
          dateModified: LEGAL_EFFECTIVE_ISO,
          inLanguage: "ru-RU",
        },
      ],
      bodyHtml: `
        ${renderLegalSubnav("/terms", e)}
        <section class="seo-hero">
          <h1>Пользовательское соглашение</h1>
          <p>Условия доступа и правила участия в футбольном симуляторе ${e(h.siteName)}. Версия ${e(LEGAL_VERSION)} · вступило в силу ${e(LEGAL_EFFECTIVE_DATE)}.</p>
        </section>

        <section class="card">
          <h2>1. Предмет и принятие условий</h2>
          <p>1.1. Настоящее Соглашение регулирует отношения между администрацией проекта <strong>${e(h.siteName)}</strong> (далее — «Администрация») и физическим лицом, использующим веб-приложение, справочные разделы или Telegram Mini App ${e(h.tgBotHandle)} (далее — «Пользователь»).</p>
          <p>1.2. Начало использования Сервиса (просмотр страниц, запуск Mini App, участие в прогнозах, голосованиях или вход по коду клуба) означает полное и безоговорочное принятие условий настоящего Соглашения, <a href="/privacy">Политики конфиденциальности</a> и <a href="/offer">Публичной оферты</a>.</p>
          <p>1.3. Если вы не согласны с любым из положений, прекратите использование Сервиса.</p>
        </section>

        <section class="card">
          <h2>2. Статус симулятора (не азартная игра)</h2>
          <ul>
            <li><strong>${e(h.siteName)}</strong> является бесплатным развлекательно-спортивным симулятором.</li>
            <li>Сервис <strong>не является букмекерской конторой</strong>, тотализатором или организатором азартных игр.</li>
            <li>Все монеты в «Лиге прогнозов», бюджеты клубов в евро (€), трансферные суммы, кредиты и депозиты «VLF Банка» — исключительно <strong>виртуальные игровые показатели</strong> без реальной денежной стоимости.</li>
            <li>Сервис не принимает денежные ставки и не осуществляет денежные выплаты или вывод игровых показателей в реальную валюту.</li>
          </ul>
        </section>

        <section class="card">
          <h2>3. Доступ, роли и возрастные ограничения</h2>
          <p>3.1. Использование базовых разделов (таблицы, календарь, LIVE-матчи, справочные страницы) доступно всем пользователям бесплатно и без регистрации. Рекомендуемый возраст — 12+.</p>
          <p>3.2. Интерактивные функции (прогнозы на тур, голосования, вопросы лучшему игроку матча) требуют запуска через Telegram Mini App или идентификации гостевой сессией. Рекламные и партнёрские задания могут иметь возрастное ограничение 18+ в соответствии с правилами конкретной рекламной площадки.</p>
          <p>3.3. Код владельца клуба формата <code>XXXX-XXXX</code> выдаётся Администрацией индивидуально. Пользователь обязан сохранять конфиденциальность кода и не передавать его третьим лицам.</p>
        </section>

        <section class="card">
          <h2>4. Правила честной игры</h2>
          <p>Пользователю запрещается:</p>
          <ul>
            <li>Создавать множественные аккаунты (мультиаккаунтинг) для накрутки прогнозов, рейтингов, голосований «Симпатии» или рекламных наград.</li>
            <li>Использовать ботов, скрипты автоматизации, эмуляторы кликов или перехват/подделку запросов к API (включая подделку Telegram <code>initData</code>).</li>
            <li>Размещать в комментариях, вопросах к игрокам и формах обратной связи оскорбления, спам, рекламу, мошеннические ссылки или материалы, нарушающие законодательство РФ.</li>
            <li>Предпринимать попытки нарушения работоспособности Сервиса, обхода ограничений частоты запросов (rate limit) или получения несанкционированного доступа к административным разделам.</li>
          </ul>
          <p>При нарушении Администрация вправе временно ограничить доступ, аннулировать нечестные игровые очки/прогнозы или отозвать код управления клубом без компенсации виртуальных ценностей.</p>
        </section>

        <section class="card">
          <h2>5. Контент, ИИ-генерация и сторонние бренды</h2>
          <p>5.1. Игровые текстовые трансляции, комментарии, интервью и студийные разборы могут создаваться с применением алгоритмов искусственного интеллекта на основе расчётов игрового движка. Такие тексты носят художественный и развлекательный характер и не являются официальными заявлениями реальных клубов, игроков, тренеров, лиг или телеканалов.</p>
          <p>5.2. Все упоминания реальных футбольных клубов, турниров и стадионов используются исключительно в информационных, справочных и игровых целях фан-симулятора. ${e(h.siteName)} является независимым проектом и не заявляет официального партнёрства с РФС, РПЛ или реальными клубами.</p>
        </section>

        <section class="card">
          <h2>6. Реклама и партнёрские интеграции</h2>
          <p>Для поддержания бесплатной работы проекта Сервис может отображать рекламные блоки и спонсорские задания через сторонние площадки: <strong>Adsgram</strong>, <strong>MGRAM</strong>, <strong>Flyer (Flyero)</strong> и <strong>Linkni</strong>. Переходя по внешним рекламным ссылкам, Пользователь руководствуется правилами и политиками конфиденциальности соответствующих площадок. Администрация не несёт ответственности за содержание и доступность сторонних сайтов и каналов.</p>
        </section>

        <section class="card">
          <h2>7. Ограничение ответственности и изменение условий</h2>
          <p>7.1. Сервис предоставляется по принципу «как есть» (<em>as is</em>). Администрация принимает разумные меры для стабильной работы, но не гарантирует абсолютную непрерывность доступа, отсутствие задержек Telegram/хостинга или сохранность игрового прогресса при критических сбоях сторонних провайдеров.</p>
          <p>7.2. Администрация вправе обновлять настоящее Соглашение, публикуя новую редакцию на странице <code>/terms</code> с указанием даты обновления.</p>
          <p>7.3. Все вопросы и споры разрешаются в претензионном порядке через официального бота <a href="${e(h.tgBotUrl)}" target="_blank" rel="noopener noreferrer">${e(h.tgBotHandle)}</a> или по указанным в разделе <a href="/legal">Правовой центр</a> контактам. Применимое право — законодательство Российской Федерации.</p>
        </section>
      `,
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.status(200).send(html);
  });

  // --- /offer : Публичная оферта ---
  app.get("/offer", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const html = renderStaticPage(req, {
      canonicalPath: "/offer",
      title: "Публичная оферта",
      description:
        "Публичная оферта VRPL (ст. 435, 437 ГК РФ): бесплатный доступ к симулятору, правовой статус виртуальных евро (€) и монет прогнозов, добровольные рекламные активности Adsgram/MGRAM/Flyer/Linkni.",
      breadcrumbs: [
        { name: "Главная", path: "/" },
        { name: "Правовой центр", path: "/legal" },
        { name: "Публичная оферта", path: "/offer" },
      ],
      extraJsonLd: [
        {
          "@type": "WebPage",
          name: `Публичная оферта — ${h.siteName}`,
          url: `${baseUrl}/offer`,
          dateModified: LEGAL_EFFECTIVE_ISO,
          inLanguage: "ru-RU",
        },
      ],
      bodyHtml: `
        ${renderLegalSubnav("/offer", e)}
        <section class="seo-hero">
          <h1>Публичная оферта</h1>
          <p>Официальное предложение о предоставлении бесплатного доступа к игровому и информационному сервису ${e(h.siteName)} (в порядке ст. 435 и п. 2 ст. 437 Гражданского кодекса РФ). Редакция от ${e(LEGAL_EFFECTIVE_DATE)}.</p>
        </section>

        <section class="card">
          <h2>1. Общие положения</h2>
          <p>1.1. Настоящий документ является публичной офертой проекта <strong>${e(h.siteName)}</strong> (далее — «Исполнитель») и адресован любому дееспособному лицу (далее — «Пользователь»).</p>
          <p>1.2. Акцептом (полным принятием) настоящей Оферты является любой из следующих фактов: вход в Сервис через Telegram Mini App (${e(h.tgBotHandle)}), активация кода клуба, отправка игрового прогноза, голоса или запуск вознаграждаемой рекламной активности.</p>
          <p>1.3. Настоящая Оферта не требует подписания на бумажном носителе и имеет юридическую силу с момента публикации на данной странице.</p>
        </section>

        <section class="card">
          <h2>2. Предмет оферты и стоимость</h2>
          <p>2.1. Исполнитель предоставляет Пользователю безвозмездный (бесплатный) доступ к функциональности интерактивного футбольного симулятора, включая просмотр таблиц, матчей, статистики, участие в «Лиге прогнозов», а при выдаче кода лиги — к инструментам управления виртуальным клубом.</p>
          <p>2.2. Базовое использование Сервиса <strong>не предполагает обязательной оплаты</strong>, подписок с автосписанием или внесения реальных денежных депозитов.</p>
        </section>

        <section class="card">
          <h2>3. Правовой режим виртуальных игровых ценностей</h2>
          <ul>
            <li>Внутриигровые бюджеты клубов в условных «евро (€)», балансы «VLF Банка», виртуальные монеты «Лиги прогнозов», бонусы и достижения являются исключительно элементами программного кода (игровыми параметрами).</li>
            <li>Указанные единицы <strong>не являются деньгами</strong>, электронными денежными средствами, иностранной валютой, ценными бумагами или цифровой валютой.</li>
            <li>Они не подлежат обмену на реальные денежные средства, не возвращаются и не компенсируются в денежном эквиваленте ни при прекращении работы Сервиса, ни при изменении баланса/сезона, ни при блокировке за нарушение правил.</li>
          </ul>
        </section>

        <section class="card">
          <h2>4. Реклама и партнёрские задания</h2>
          <p>4.1. В целях покрытия расходов на серверы и развитие проекта Пользователю может предлагаться добровольно посмотреть рекламный ролик (Adsgram), выполнить рекламное задание (MGRAM), перейти по спонсорской ссылке (Linkni) либо подтвердить подписку на партнёрские Telegram-каналы (Flyer / Flyero).</p>
          <p>4.2. За подтверждённое выполнение такого действия начисляется исключительно внутриигровой бонус (монеты прогнозов или виртуальный бюджет клуба). Показ рекламы или недоступность рекламного инвентаря зависят от сторонних провайдеров; отсутствие доступных объявлений не считается нарушением обязательств Исполнителя.</p>
          <p>4.3. Пользователь вправе отказаться от участия в рекламных активностях и изменить своё согласие в <button type="button" class="btn btn-alt" data-open-cookie-settings style="padding:3px 10px;font-size:12.5px;cursor:pointer;vertical-align:baseline">настройках cookie</button>.</p>
        </section>

        <section class="card">
          <h2>5. Отказ от гарантий и ответственность сторон</h2>
          <p>5.1. Доступ к Сервису предоставляется «как есть». Исполнитель не несёт ответственности за временные перебои в работе Telegram, интернет-провайдеров, рекламных SDK или браузера Пользователя.</p>
          <p>5.2. Совокупная ответственность Исполнителя по любым претензиям в рамках бесплатной оферты ограничена суммой, фактически уплаченной Пользователем Исполнителю (0 рублей, если платные услуги не оказывались).</p>
        </section>

        <section class="card">
          <h2>6. Контакты и реквизиты Исполнителя</h2>
          ${renderOperatorBlock(h)}
          <p class="meta-line" style="margin-top:10px">Связанные документы: <a href="/privacy">Политика конфиденциальности (152-ФЗ)</a> · <a href="/terms">Пользовательское соглашение</a> · <a href="/cookies">Политика Cookie</a>.</p>
        </section>
        ${renderConsentStatusInlineScript()}
      `,
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.status(200).send(html);
  });

  // --- /cookies : Политика Cookie и локального хранилища ---
  app.get("/cookies", (req: Request, res: Response) => {
    const baseUrl = resolveSiteUrl(req);
    const html = renderStaticPage(req, {
      canonicalPath: "/cookies",
      title: "Политика Cookie и локального хранилища",
      description:
        "Какие cookie и ключи localStorage/sessionStorage использует VRPL (vrpl_gid, tok, rpl_client_uid, rpl_legal_consent_v1), зачем они нужны и как управлять согласием.",
      breadcrumbs: [
        { name: "Главная", path: "/" },
        { name: "Правовой центр", path: "/legal" },
        { name: "Политика Cookie", path: "/cookies" },
      ],
      extraJsonLd: [
        {
          "@type": "WebPage",
          name: `Политика Cookie — ${h.siteName}`,
          url: `${baseUrl}/cookies`,
          dateModified: LEGAL_EFFECTIVE_ISO,
          inLanguage: "ru-RU",
        },
      ],
      bodyHtml: `
        ${renderLegalSubnav("/cookies", e)}
        <section class="seo-hero">
          <h1>Политика использования Cookie и локального хранилища</h1>
          <p>Полный перечень файлов cookie, записей <code>localStorage</code> и <code>sessionStorage</code>, используемых сайтом ${e(h.siteName)} и подключёнными модулями. Редакция от ${e(LEGAL_EFFECTIVE_DATE)}.</p>
          <div class="seo-hero-actions">
            <button type="button" class="btn btn-gold" data-open-cookie-settings style="cursor:pointer">Изменить настройки cookie</button>
            <a class="btn btn-dark-alt" href="/privacy">Политика конфиденциальности</a>
          </div>
        </section>

        <section class="card">
          <h2>Ваш текущий выбор согласия</h2>
          <p id="legal_consent_status_text">Загружаем сохранённые настройки…</p>
          <button type="button" class="btn" data-open-cookie-settings style="cursor:pointer;margin-top:6px">Открыть настройки cookie</button>
        </section>

        <section class="card">
          <h2>Реестр cookie и локальных ключей ${e(h.siteName)}</h2>
          <div class="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ключ</th>
                  <th>Хранилище</th>
                  <th>Категория</th>
                  <th>Назначение</th>
                  <th>Срок</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>vrpl_gid</code></td>
                  <td>Cookie (HttpOnly, HMAC)</td>
                  <td>Строго необходимая</td>
                  <td>Подписанный идентификатор гостевой сессии, защита голосований и прогнозов от накрутки</td>
                  <td>365 дней</td>
                </tr>
                <tr>
                  <td><code>tok</code></td>
                  <td><code>localStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>Токен активной сессии владельца клуба</td>
                  <td>До выхода / сброса</td>
                </tr>
                <tr>
                  <td><code>rpl_club_tid</code></td>
                  <td><code>localStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>ID выбранного клуба владельца для быстрого открытия кабинета</td>
                  <td>До выхода / сброса</td>
                </tr>
                <tr>
                  <td><code>rpl_client_uid</code></td>
                  <td><code>localStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>Анонимный идентификатор клиента для защиты опросов и прогнозов вне Telegram</td>
                  <td>До очистки браузера</td>
                </tr>
                <tr>
                  <td><code>rpl_presence_client_id</code></td>
                  <td><code>localStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>Обезличенный подсчёт пользователей онлайн в матче</td>
                  <td>До очистки браузера</td>
                </tr>
                <tr>
                  <td><code>rpl_time_mode</code>, <code>rpl_tz_mode</code></td>
                  <td><code>localStorage</code></td>
                  <td>Функциональная</td>
                  <td>Выбранный режим отображения времени матчей («ИГРА» / «РЕАЛ») и часовой пояс</td>
                  <td>До очистки браузера</td>
                </tr>
                <tr>
                  <td><code>rpl_legal_consent_v1</code></td>
                  <td><code>localStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>Запоминание вашего выбора в баннере cookie (диагностика и реклама)</td>
                  <td>До изменения выбора</td>
                </tr>
                <tr>
                  <td><code>rpl_boot_retries</code></td>
                  <td><code>sessionStorage</code></td>
                  <td>Строго необходимая</td>
                  <td>Счётчик попыток восстановления при сбое загрузки приложения</td>
                  <td>Текущая вкладка</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <h2>Сторонние технологии (Telegram и рекламные сети)</h2>
          <p>При разрешении категории «Реклама и партнёрские задания» браузер может взаимодействовать со сторонними доменами, которые используют собственные механизмы хранения данных:</p>
          <ul>
            <li><strong>Telegram WebApp SDK</strong> (<code>telegram.org</code>) — передача данных мини-приложения и параметров темы.</li>
            <li><strong>Adsgram</strong> (<code>sad.adsgram.ai</code>) — учёт показов, лимитов частоты и защиты от фрода при просмотре рекламы.</li>
            <li><strong>MGRAM</strong> (<code>api.mgram.biz</code>), <strong>Flyer / Flyero</strong> (<code>api.flyerservice.io</code>, <code>api.flyerhubs.com</code>), <strong>Linkni</strong> (<code>go.linkni.me</code>) — обработка переходов и подтверждение выполнения рекламных заданий.</li>
          </ul>
          <p>Вы также можете в любой момент удалить cookie и записи <code>localStorage</code> средствами вашего браузера (или двойным нажатием на метку версии в приложении).</p>
        </section>
        ${renderConsentStatusInlineScript()}
      `,
    });
    res.setHeader("Cache-Control", "public, max-age=600");
    res.status(200).send(html);
  });
}
