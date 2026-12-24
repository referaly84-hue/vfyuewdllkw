(function () {
  if (window.__VRPL_LEGAL_CONSENT_INIT__) return;
  window.__VRPL_LEGAL_CONSENT_INIT__ = true;

  var STORAGE_KEY = 'rpl_legal_consent_v1';
  var CONSENT_VERSION = 1;

  function safeGet() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        version: Number(parsed.version || CONSENT_VERSION),
        essential: true,
        diagnostics: parsed.diagnostics !== false,
        ads: parsed.ads !== false,
        updatedAt: String(parsed.updatedAt || ''),
      };
    } catch (e) {
      return null;
    }
  }

  function safeSave(choice) {
    var rec = {
      version: CONSENT_VERSION,
      essential: true,
      diagnostics: !!choice.diagnostics,
      ads: !!choice.ads,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
    } catch (e) {}
    try {
      window.dispatchEvent(new CustomEvent('vrpl:consent-updated', { detail: rec }));
    } catch (e) {}
    return rec;
  }

  window.__VRPL_GET_CONSENT__ = function () {
    return safeGet();
  };

  window.__VRPL_CAN_SEND_DIAGNOSTICS__ = function () {
    var st = safeGet();
    return st ? st.diagnostics !== false : true;
  };

  window.__VRPL_CAN_LOAD_ADS__ = function () {
    var st = safeGet();
    return st ? st.ads !== false : true;
  };

  function injectStyles() {
    if (document.getElementById('vrpl-legal-consent-styles')) return;
    var style = document.createElement('style');
    style.id = 'vrpl-legal-consent-styles';
    style.textContent = [
      '@keyframes vrplCookieSlideIn{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
      '@keyframes vrplModalFadeIn{from{opacity:0}to{opacity:1}}',
      '@keyframes vrplModalPopIn{from{opacity:0;transform:translate3d(0,10px,0) scale(.985)}to{opacity:1;transform:translate3d(0,0,0) scale(1)}}',

      '.vrpl-cookie-bar{',
        'position:fixed;left:16px;',
        'bottom:calc(16px + max(var(--mob-nav-h,0px), env(safe-area-inset-bottom,0px)));',
        'z-index:9990;width:fit-content;max-width:calc(100vw - 32px);',
        'background:rgba(251,253,251,.96);',
        '-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);',
        'color:#10261c;',
        'border:1px solid rgba(13,47,33,.12);',
        'border-radius:14px;',
        'padding:7px 7px 7px 14px;',
        'box-shadow:0 12px 30px rgba(13,47,33,.14),0 2px 6px rgba(13,47,33,.06);',
        'display:inline-flex;align-items:center;gap:14px;',
        'font:500 13.5px/1.2 Onest,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
        'box-sizing:border-box;',
        'animation:vrplCookieSlideIn .22s cubic-bezier(.16,1,.3,1) both;',
        'transition:opacity .16s ease,transform .16s ease',
      '}',
      '.vrpl-cookie-bar.is-closing{opacity:0;transform:translate3d(0,8px,0);pointer-events:none}',
      '.vrpl-cookie-bar[hidden]{display:none!important}',

      '.vrpl-cookie-label{display:inline-flex;align-items:center;gap:8px;color:#0d2f21;white-space:nowrap}',
      '.vrpl-cookie-icon{color:#1b5c3f;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}',

      '.vrpl-cbtn{',
        'font:600 13px/1 Onest,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
        'border-radius:9px;padding:9px 15px;min-height:34px;',
        'cursor:pointer;border:1px solid transparent;',
        'white-space:nowrap;flex-shrink:0;',
        'display:inline-flex;align-items:center;justify-content:center;',
        'transition:background-color .15s ease,border-color .15s ease,color .15s ease,transform .1s ease',
      '}',
      '.vrpl-cbtn:active{transform:scale(.97)}',
      '.vrpl-cbtn:focus-visible{outline:2px solid #f0c419;outline-offset:2px}',
      '.vrpl-cbtn-primary{background:#0d2f21;color:#fff}',
      '.vrpl-cbtn-primary:hover{background:#1b5c3f}',
      '.vrpl-cbtn-secondary{background:#eff4f0;color:#10261c;border-color:#d4dfd7}',
      '.vrpl-cbtn-secondary:hover{background:#e3ece5;border-color:#c2d2c7}',

      /* Modal */
      '.vrpl-cmodal-bg{',
        'position:fixed;inset:0;z-index:9995;',
        'background:rgba(9,24,17,.46);',
        '-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);',
        'display:flex;align-items:center;justify-content:center;padding:16px;',
        'font:400 14px/1.5 Onest,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
        'animation:vrplModalFadeIn .18s ease both',
      '}',
      '.vrpl-cmodal-bg[hidden]{display:none!important}',
      '.vrpl-cmodal{',
        'width:100%;max-width:500px;max-height:90dvh;overflow-y:auto;',
        'background:#fbfdfb;color:#10261c;',
        'border:1px solid rgba(13,47,33,.12);',
        'border-radius:18px;padding:22px 22px 20px;',
        'box-shadow:0 24px 60px rgba(8,26,18,.26);',
        'box-sizing:border-box;',
        'animation:vrplModalPopIn .22s cubic-bezier(.16,1,.3,1) both',
      '}',
      '.vrpl-cmodal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:6px}',
      '.vrpl-cmodal h2{margin:0;font:700 17px/1.3 Unbounded,Onest,system-ui,sans-serif;color:#0d2f21;letter-spacing:-.01em}',
      '.vrpl-cmodal-close{',
        'width:32px;height:32px;border-radius:9px;border:0;',
        'background:#eff4f0;color:#4a5f53;cursor:pointer;',
        'display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;',
        'transition:background-color .14s ease,color .14s ease',
      '}',
      '.vrpl-cmodal-close:hover{background:#e1ebe3;color:#0d2f21}',
      '.vrpl-cmodal-close:focus-visible{outline:2px solid #f0c419;outline-offset:2px}',
      '.vrpl-cmodal-lead{margin:0 0 16px;font-size:13.5px;line-height:1.5;color:#4a5f53}',

      '.vrpl-copt-list{border-top:1px solid #e1e8e3;border-bottom:1px solid #e1e8e3;margin-bottom:14px}',
      '.vrpl-copt{',
        'display:flex;align-items:flex-start;justify-content:space-between;gap:14px;',
        'padding:14px 2px;margin:0;',
      '}',
      '.vrpl-copt + .vrpl-copt{border-top:1px solid #edf2ee}',
      '.vrpl-copt-text{min-width:0;flex:1}',
      '.vrpl-copt-title{display:block;font:600 13.5px/1.35 Onest,system-ui,sans-serif;color:#0d2f21}',
      '.vrpl-copt-desc{display:block;font-size:12.5px;line-height:1.45;color:#52675b;margin-top:3px}',
      '.vrpl-copt-always{font:500 12px/1.3 Onest,system-ui,sans-serif;color:#1b5c3f;white-space:nowrap;padding-top:2px;flex-shrink:0}',

      /* Custom toggle switch */
      '.vrpl-switch{position:relative;display:inline-block;width:40px;height:24px;flex-shrink:0;margin-top:1px;cursor:pointer}',
      '.vrpl-switch input{position:absolute;opacity:0;width:1px;height:1px;margin:0}',
      '.vrpl-switch-track{',
        'position:absolute;inset:0;border-radius:999px;',
        'background:#cfd9d2;transition:background-color .18s ease',
      '}',
      '.vrpl-switch-track::before{',
        'content:"";position:absolute;left:3px;top:3px;',
        'width:18px;height:18px;border-radius:50%;',
        'background:#fff;box-shadow:0 1px 3px rgba(13,47,33,.22);',
        'transition:transform .18s cubic-bezier(.16,1,.3,1)',
      '}',
      '.vrpl-switch input:checked + .vrpl-switch-track{background:#1b5c3f}',
      '.vrpl-switch input:checked + .vrpl-switch-track::before{transform:translate3d(16px,0,0)}',
      '.vrpl-switch input:focus-visible + .vrpl-switch-track{outline:2px solid #f0c419;outline-offset:2px}',

      '.vrpl-clinks{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12.5px;margin:0 0 18px;color:#52675b}',
      '.vrpl-clinks a{color:#4a5f53;text-decoration:none;white-space:nowrap;transition:color .14s ease}',
      '.vrpl-clinks a:hover{color:#0d2f21;text-decoration:underline;text-underline-offset:2px}',
      '.vrpl-cmodal-foot{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}',

      /* Responsive mobile compact bar */
      '@media(max-width:720px){',
        '.vrpl-cookie-bar{',
          'left:12px;right:12px;margin:0 auto;',
          'bottom:calc(12px + max(var(--mob-nav-h,0px), env(safe-area-inset-bottom,0px)));',
          'padding:7px 7px 7px 13px;border-radius:13px;',
          'justify-content:space-between;gap:12px;width:auto;max-width:340px',
        '}',
        '.vrpl-cookie-label{font-size:13px}',
        '.vrpl-cbtn{padding:9px 14px;min-height:36px;font-size:13px}',
        '.vrpl-cmodal{padding:18px 16px 16px;border-radius:16px}',
        '.vrpl-cmodal h2{font-size:15.5px}',
        '.vrpl-cmodal-foot{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
        '.vrpl-cmodal-foot .vrpl-cbtn-primary{grid-column:1/-1;order:-1}',
      '}',

      '@media(prefers-reduced-motion:reduce){',
        '.vrpl-cookie-bar,.vrpl-cmodal-bg,.vrpl-cmodal,.vrpl-switch-track,.vrpl-switch-track::before,.vrpl-cbtn{animation:none!important;transition:none!important}',
      '}',

      '.vrpl-spa-footer{border-top:1px solid #cdd9d0;background:#dfe8e1;color:#41564b;padding:12px 16px calc(14px + env(safe-area-inset-bottom,0px));font:12.5px/1.45 Onest,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;margin-top:8px}',
      '.vrpl-spa-footer-in{max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap}',
      '.vrpl-spa-footer-nav{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}',
      '.vrpl-spa-footer-nav a,.vrpl-spa-footer-nav button{color:#0d2f21;font-weight:500;text-decoration:none;background:none;border:0;padding:0;font:inherit;cursor:pointer;white-space:nowrap}',
      '.vrpl-spa-footer-nav a:hover,.vrpl-spa-footer-nav button:hover{text-decoration:underline}',
      '.vrpl-spa-footer-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;color:#4e6357;font-size:12px}',
      '.vrpl-spa-footer-meta a{color:#1b5c3f;text-decoration:none;white-space:nowrap}',
      '.vrpl-spa-footer-meta a:hover{text-decoration:underline}',
      '@media(min-width:1440px){.vrpl-spa-footer-in{max-width:1320px}}',
      '@media(min-width:1680px){.vrpl-spa-footer-in{max-width:1520px}}',
    ].join('');
    document.head.appendChild(style);
  }

  var barEl = null;
  var modalBgEl = null;
  var diagCheckEl = null;
  var adsCheckEl = null;

  var COOKIE_SVG =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/>' +
      '<path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/>' +
    '</svg>';

  var CLOSE_SVG =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>' +
    '</svg>';

  function hideBanner() {
    if (!barEl || barEl.hidden) return;
    barEl.classList.add('is-closing');
    setTimeout(function () {
      if (barEl) {
        barEl.hidden = true;
        barEl.classList.remove('is-closing');
      }
    }, 170);
  }

  function ensureBanner() {
    if (barEl) return barEl;
    injectStyles();
    barEl = document.createElement('div');
    barEl.id = 'vrpl-cookie-banner';
    barEl.className = 'vrpl-cookie-bar';
    barEl.setAttribute('role', 'region');
    barEl.setAttribute('aria-label', 'Уведомление о cookie');
    barEl.innerHTML =
      '<span class="vrpl-cookie-label">' +
        '<span class="vrpl-cookie-icon" aria-hidden="true">' + COOKIE_SVG + '</span>' +
        '<span>Мы используем cookie</span>' +
      '</span>' +
      '<button type="button" class="vrpl-cbtn vrpl-cbtn-primary" data-vrpl-consent="accept-all">Принять</button>';

    barEl.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-vrpl-consent]') : null;
      if (!t) return;
      var act = t.getAttribute('data-vrpl-consent');
      if (act === 'accept-all') {
        safeSave({ diagnostics: true, ads: true });
        hideBanner();
      } else if (act === 'essential-only') {
        safeSave({ diagnostics: false, ads: false });
        hideBanner();
      } else if (act === 'customize') {
        openModal();
      }
    });

    document.body.appendChild(barEl);
    return barEl;
  }

  function ensureModal() {
    if (modalBgEl) return modalBgEl;
    injectStyles();
    modalBgEl = document.createElement('div');
    modalBgEl.id = 'vrpl-cookie-modal';
    modalBgEl.className = 'vrpl-cmodal-bg';
    modalBgEl.hidden = true;
    modalBgEl.setAttribute('role', 'dialog');
    modalBgEl.setAttribute('aria-modal', 'true');
    modalBgEl.setAttribute('aria-labelledby', 'vrpl-cmodal-title');

    modalBgEl.innerHTML =
      '<div class="vrpl-cmodal">' +
        '<div class="vrpl-cmodal-head">' +
          '<h2 id="vrpl-cmodal-title">Настройки cookie</h2>' +
          '<button type="button" class="vrpl-cmodal-close" data-vrpl-modal="close" aria-label="Закрыть">' + CLOSE_SVG + '</button>' +
        '</div>' +
        '<p class="vrpl-cmodal-lead">Выберите, какие данные можно использовать. Изменить решение можно в любой момент в подвале сайта.</p>' +
        '<div class="vrpl-copt-list">' +
          '<div class="vrpl-copt">' +
            '<div class="vrpl-copt-text">' +
              '<span class="vrpl-copt-title">Обязательные</span>' +
              '<span class="vrpl-copt-desc">Обеспечивают безопасный вход, сохранение прогнозов и выбранного часового пояса.</span>' +
            '</div>' +
            '<span class="vrpl-copt-always">Всегда вкл.</span>' +
          '</div>' +
          '<label class="vrpl-copt" style="cursor:pointer">' +
            '<span class="vrpl-copt-text">' +
              '<span class="vrpl-copt-title">Диагностика сбоев</span>' +
              '<span class="vrpl-copt-desc">Помогает быстрее находить и исправлять ошибки. Личные данные и коды доступа не передаются.</span>' +
            '</span>' +
            '<span class="vrpl-switch">' +
              '<input type="checkbox" id="vrpl-consent-diag" role="switch" />' +
              '<span class="vrpl-switch-track" aria-hidden="true"></span>' +
            '</span>' +
          '</label>' +
          '<label class="vrpl-copt" style="cursor:pointer">' +
            '<span class="vrpl-copt-text">' +
              '<span class="vrpl-copt-title">Реклама и бонусы</span>' +
              '<span class="vrpl-copt-desc">Добровольные задания и показы партнёров (Adsgram, MGRAM, Flyer, Linkni) для игровых наград.</span>' +
            '</span>' +
            '<span class="vrpl-switch">' +
              '<input type="checkbox" id="vrpl-consent-ads" role="switch" />' +
              '<span class="vrpl-switch-track" aria-hidden="true"></span>' +
            '</span>' +
          '</label>' +
        '</div>' +
        '<div class="vrpl-clinks">' +
          '<a href="/cookies">Политика cookie</a>' +
          '<a href="/privacy">Конфиденциальность (152-ФЗ)</a>' +
          '<a href="/terms">Соглашение</a>' +
          '<a href="/offer">Оферта</a>' +
          '<a href="/legal">Правовой центр</a>' +
        '</div>' +
        '<div class="vrpl-cmodal-foot">' +
          '<button type="button" class="vrpl-cbtn vrpl-cbtn-secondary" data-vrpl-modal="essential">Только нужные</button>' +
          '<button type="button" class="vrpl-cbtn vrpl-cbtn-secondary" data-vrpl-modal="save">Сохранить выбор</button>' +
          '<button type="button" class="vrpl-cbtn vrpl-cbtn-primary" data-vrpl-modal="accept-all">Принять все</button>' +
        '</div>' +
      '</div>';

    diagCheckEl = modalBgEl.querySelector('#vrpl-consent-diag');
    adsCheckEl = modalBgEl.querySelector('#vrpl-consent-ads');

    modalBgEl.addEventListener('click', function (ev) {
      if (ev.target === modalBgEl) {
        modalBgEl.hidden = true;
        return;
      }
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-vrpl-modal]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-vrpl-modal');
      if (act === 'close') {
        modalBgEl.hidden = true;
        return;
      }
      if (act === 'essential') {
        safeSave({ diagnostics: false, ads: false });
      } else if (act === 'save') {
        safeSave({
          diagnostics: diagCheckEl ? !!diagCheckEl.checked : false,
          ads: adsCheckEl ? !!adsCheckEl.checked : false,
        });
      } else if (act === 'accept-all') {
        safeSave({ diagnostics: true, ads: true });
      }
      modalBgEl.hidden = true;
      hideBanner();
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && modalBgEl && !modalBgEl.hidden) {
        modalBgEl.hidden = true;
      }
    });

    document.body.appendChild(modalBgEl);
    return modalBgEl;
  }

  function openModal() {
    ensureModal();
    var cur = safeGet();
    if (diagCheckEl) diagCheckEl.checked = cur ? cur.diagnostics !== false : true;
    if (adsCheckEl) adsCheckEl.checked = cur ? cur.ads !== false : true;
    modalBgEl.hidden = false;
  }

  window.__VRPL_OPEN_COOKIE_SETTINGS__ = openModal;

  function ensureSpaFooter() {
    if (!document.documentElement.classList.contains('js-app')) return;
    if (document.getElementById('vrpl-spa-legal-footer')) return;
    injectStyles();
    var f = document.createElement('footer');
    f.id = 'vrpl-spa-legal-footer';
    f.className = 'vrpl-spa-footer';
    f.setAttribute('aria-label', 'Правовая информация и доверие');
    f.innerHTML =
      '<div class="vrpl-spa-footer-in">' +
        '<nav class="vrpl-spa-footer-nav" aria-label="Юридические документы">' +
          '<a href="/legal">Правовой центр</a>' +
          '<a href="/privacy">Конфиденциальность (152-ФЗ)</a>' +
          '<a href="/terms">Соглашение</a>' +
          '<a href="/offer">Оферта</a>' +
          '<a href="/cookies">Cookie</a>' +
          '<button type="button" data-open-cookie-settings>Настройки cookie</button>' +
        '</nav>' +
        '<div class="vrpl-spa-footer-meta">' +
          '<span>Бесплатный симулятор · Без ставок на реальные деньги</span>' +
          '<span aria-hidden="true">·</span>' +
          '<a href="https://t.me/RPLVIRT_bot" target="_blank" rel="noopener noreferrer">@RPLVIRT_bot</a>' +
          '<span aria-hidden="true">·</span>' +
          '<a href="https://t.me/matchsmotr" target="_blank" rel="noopener noreferrer">@matchsmotr</a>' +
        '</div>' +
      '</div>';
    document.body.appendChild(f);
  }

  function bindTriggers() {
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-open-cookie-settings]') : null;
      if (!btn) return;
      ev.preventDefault();
      openModal();
    });
  }

  function bootConsent() {
    bindTriggers();
    if (!safeGet()) {
      ensureBanner().hidden = false;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootConsent);
  } else {
    bootConsent();
  }
})();
