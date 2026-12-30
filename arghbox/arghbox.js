/*! ArghBox 0.6.0 | MIT | arghbox.com */
(function (window, document) {
  'use strict';
  var VERSION = '0.6.0';
  /* arghbox:labels:start */
  var LABELS = {"en":"Feedback","ar":"\u0645\u0644\u0627\u062d\u0638\u0627\u062a","az":"R\u0259y","bg":"\u041e\u0431\u0440\u0430\u0442\u043d\u0430 \u0432\u0440\u044a\u0437\u043a\u0430","bn":"\u09ae\u09a4\u09be\u09ae\u09a4","cs":"Zp\u011btn\u00e1 vazba","da":"Feedback","de":"Feedback","el":"\u0397 \u03b3\u03bd\u03ce\u03bc\u03b7 \u03c3\u03b1\u03c2","es":"Sugerencias","et":"Tagasiside","fa":"\u0628\u0627\u0632\u062e\u0648\u0631\u062f","fi":"Palaute","fil":"Feedback","fr":"Avis","he":"\u05de\u05e9\u05d5\u05d1","hi":"\u092b\u093c\u0940\u0921\u092c\u0948\u0915","hr":"Mi\u0161ljenje","hu":"Visszajelz\u00e9s","id":"Masukan","it":"Feedback","ja":"\u30d5\u30a3\u30fc\u30c9\u30d0\u30c3\u30af","ko":"\ud53c\ub4dc\ubc31","lt":"Atsiliepimai","lv":"Atsauksmes","ms":"Maklum balas","nl":"Feedback","no":"Tilbakemelding","pl":"Opinie","pt":"Sugest\u00f5es","pt-BR":"Feedback","ro":"Feedback","ru":"\u041e\u0431\u0440\u0430\u0442\u043d\u0430\u044f \u0441\u0432\u044f\u0437\u044c","sk":"Sp\u00e4tn\u00e1 v\u00e4zba","sl":"Mnenja","sr":"\u0423\u0442\u0438\u0441\u0446\u0438","sr-Latn":"Utisci","sv":"Feedback","th":"\u0e02\u0e49\u0e2d\u0e40\u0e2a\u0e19\u0e2d\u0e41\u0e19\u0e30","tr":"Geri bildirim","uk":"\u0412\u0456\u0434\u0433\u0443\u043a\u0438","vi":"G\u00f3p \u00fd","zh":"\u610f\u89c1\u53cd\u9988","zh-TW":"\u610f\u898b\u56de\u994b"};
  /* arghbox:labels:end */
  /* arghbox:langs:start */
  var LANGS = ["en","ar","az","bg","bn","cs","da","de","el","es","et","fa","fi","fil","fr","he","hi","hr","hu","id","it","ja","ko","lt","lv","ms","nl","no","pl","pt","pt-BR","ro","ru","sk","sl","sr","sr-Latn","sv","th","tr","uk","vi","zh","zh-TW"];
  /* arghbox:langs:end */
  var api = window.ArghBox = window.ArghBox || { version: VERSION };
  if (api._on) return;
  var cur = document.currentScript;
  if (!api.open) api.open = api.close = api.showTab = api.hideTab = function () { return Promise.resolve(); };
  if (window.__arghboxTest) api._h = { matchLang, parseHash };

  function matchLang(want, list) {
    // other codes for the same language, and Traditional Chinese by script or region
    want = (want || '').toLowerCase().replace(/_/g, '-').replace(/^zh-(hant|hk|mo)\b.*/, 'zh-tw')
      .replace(/^(nb|nn|iw|in|tl)\b/, function (m) { return { nb: 'no', nn: 'no', iw: 'he', in: 'id', tl: 'fil' }[m]; });
    var p = want.split('-');
    function find(w) { return list.find(function (l) { return l.toLowerCase() == w; }); }
    return find(want) || find(p[0] + '-' + p[1]) || find(p[0]) || 'en';
  }
  function parseHash(hash) {
    var m = /^#arghbox(?:-(add(-[a-z]\w{1,19})?|bug|news|\d+))?$/i.exec(hash);
    if (!m) return null;
    var k = m[1] && m[1].toLowerCase();
    return k > 'n' ? { view: k } : k > 'a' ? { view: 'add', type: k == 'add' ? 'idea' : k.replace('add-', '') } : { view: 'list', id: +k || 0 };
  }

  var CSS = '.ab{all:initial;font:600 14px/1.2 var(--arghbox-font,system-ui,sans-serif);--ac:var(--arghbox-accent,#e8553d);--acs:color-mix(in srgb,var(--ac) 78%,#000)}' +
    '@supports(color:oklch(from red l c h)){.ab{--acs:oklch(from color-mix(in srgb,var(--ac) 78%,#000) min(l,.5) c h)}}' +
    '.tw:not([hidden]),.t{display:flex;flex-direction:column}' +
    '.tw{position:fixed;top:var(--off);z-index:var(--z);width:40px;transform:translateY(-50%);background:var(--acs);color:#fff;box-shadow:0 2px 14px #0005}' +
    '[data-pos=right] .tw{right:0;border-radius:14px 0 0 14px}' +
    '[data-pos=left] .tw{left:0;border-radius:0 14px 14px 0;flex-direction:column-reverse}' +
    ':where(.tw button){all:unset;cursor:pointer}' +
    '.t{align-items:center;gap:8px;padding:12px 0}.t[aria-busy]{opacity:.7}' +
    '.l{writing-mode:vertical-rl}[data-pos=left] .l{transform:rotate(180deg)}' +
    '.x{line-height:32px;text-align:center;font-size:20px;border-block:1px solid #fff6}' +
    '.tw :focus-visible{outline:3px solid #fff;outline-offset:-5px}' +
    '.t svg{width:28px;fill:#fff}' +
    '.m{position:absolute;right:48px;width:240px;padding:10px;border-radius:10px;background:#2b1d1a;color:#fff}[data-pos=left] .m{right:auto;left:48px}';

  var cfg, wrap, shadow, host, tw, tabBtn, ctl, appP, prefetched;
  var forced, memDismiss, tabOff, preview, days, narrow, seq = 0, lastHash = '', shown;

  function ls(k, v) {
    try {
      return v === undefined ? localStorage.getItem(k) : v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch (e) { }
  }
  function emit(name, detail) { dispatchEvent(new CustomEvent(name, { detail })); }
  function paintTab() {
    var h = !forced && (tabOff || memDismiss || (preview && !ls('arghbox:preview')) || (narrow && narrow.matches) || +ls('arghbox:hidden') > Date.now());
    tw.hidden = h;
    if (shown != !h) {
      shown = !h;
      host.setAttribute('data-tab', shown ? 'shown' : 'hidden');
      emit('arghbox:tab', { visible: shown });
    }
  }
  function hide() { forced = 0; memDismiss = 1; paintTab(); }
  function attach() {
    if (!host.isConnected && document.body) document.body.appendChild(host);
  }

  function loadApp() {
    return window.__arghboxApp ? Promise.resolve(window.__arghboxApp) : appP || (appP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.nonce = cfg.nonce;
      s.src = cfg.su(cfg.appUrl);
      s.onload = s.onerror = function () {
        s.remove();
        if (window.__arghboxApp) resolve(window.__arghboxApp); else { appP = 0; reject(); }
      };
      document.head.appendChild(s);
    }));
  }

  function open(o) {
    attach();
    var from = document.activeElement;
    while (from && from.shadowRoot && from.shadowRoot.activeElement) from = from.shadowRoot.activeElement;
    if (!from || from == document.body) from = tabBtn;
    var me = ++seq;
    tabBtn.setAttribute('aria-busy', 'true');
    return loadApp().then(function (app) {
      if (me != seq) return;
      ctl = ctl || app.mount(shadow, cfg);
      ctl.open(o || {}, from);
    }).catch(function () {
      if (me != seq) return;
      var m = shadow.querySelector('.m') || tw.appendChild(document.createElement('div'));
      m.className = 'm';
      m.dir = 'ltr'; // English, also on a right to left page
      m.setAttribute('role', 'alert');
      m.textContent = 'Could not load. Are you offline?';
      setTimeout(function () { m.remove(); }, 7000);
    }).then(function () { if (me == seq) tabBtn.removeAttribute('aria-busy'); });
  }

  function go(r) {
    ls('arghbox:preview', '1');
    paintTab();
    open(r);
  }
  function route() {
    var r = parseHash(location.hash);
    if (!r) return;
    history.replaceState(history.state, '', location.pathname + location.search + lastHash);
    go(r);
  }
  function onClick(ev) {
    if (ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    var p = ev.composedPath(), i, a, r;
    for (i = 0; i < p.length; i++) {
      a = p[i];
      if (a.tagName == 'A') {
        r = a.target != '_blank' && a.href.split('#')[0] == location.href.split('#')[0] && parseHash(a.hash);
        if (r) { ev.preventDefault(); go(r); }
        return;
      }
    }
  }

  function init() {
    var script = cur;
    if (!script) { var l = document.querySelectorAll('script[src*="arghbox.js"]'); script = l[l.length - 1]; }
    if (!script) return;
    var src = script.src;
    function data(n, d) { return script.getAttribute('data-' + n) || d; }
    var base = src.replace(/[^\/?#]*([?#].*)?$/, '');
    var v = (/[?&]v=([^&#]*)/.exec(src) || [0, VERSION])[1];
    var pos = data('position') == 'left' ? 'left' : 'right';
    var off = Math.min(90, Math.max(10, parseFloat(data('offset', 50)) || 50));
    var pol;
    try { pol = trustedTypes && trustedTypes.createPolicy('arghbox', { createScriptURL: function (u) { return u; } }); } catch (e) { }
    days = parseFloat(data('dismiss-days', 30));
    tabOff = data('tab') == 'off';
    preview = data('preview') == 'on';
    var mw = parseFloat(data('tab-min-width', 0));
    narrow = mw > 0 && matchMedia('(max-width:' + (mw - 0.02) + 'px)');

    // again when the page changes <html lang>; an open dialog keeps its language until the next open
    function relang() {
      cfg.want = data('lang', document.documentElement.lang);
      cfg.lang = matchLang(cfg.want, LANGS);
      tabBtn.lastChild.textContent = data('label', LABELS[cfg.lang] || LABELS.en);
    }

    wrap = document.createElement('div');
    cfg = {
      api: data('api', base + 'api.php'), base, ver: v,
      appUrl: base + 'arghbox-app.js?v=' + v, wrap, theme: data('theme', 'auto'),
      tone: data('tone') == 'neutral' ? 'neutral' : 'funny', z: parseInt(data('z')) || 2147483000,
      credit: data('credit') != 'off', page: data('page', ''), nonce: script.nonce,
      su: function (u) { return pol ? pol.createScriptURL(u) : u; }
    };

    host = document.createElement('div');
    host.id = 'arghbox-root';
    host.style.cssText = 'all:initial!important;position:fixed!important;z-index:' + cfg.z + '!important';
    ['letter-spacing', 'word-spacing', 'line-height'].forEach(function (p) { host.style.removeProperty(p); });
    shadow = host.attachShadow({ mode: 'open' });
    var sh = new CSSStyleSheet();
    sh.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sh];
    wrap.className = 'ab';
    wrap.setAttribute('data-pos', pos);
    wrap.style.cssText = '--z:' + cfg.z + ';--off:' + off + '%';
    if (data('accent')) wrap.style.setProperty('--arghbox-accent', data('accent'));

    tw = document.createElement('div');
    tw.className = 'tw';
    tabBtn = tw.appendChild(document.createElement('button'));
    tabBtn.className = 't';
    tabBtn.setAttribute('aria-haspopup', 'dialog');
    var NS = 'http://www.w3.org/2000/svg', svg = tabBtn.appendChild(document.createElementNS(NS, 'svg'));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.appendChild(document.createElementNS(NS, 'path')).setAttribute('d', 'M1 6a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5zM12 3v18h6a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3zM15.5 17a1 1 0 0 1 2 0 1 1 0 0 1-2 0zM15.5 7a1 1 0 0 1 2 0v7a1 1 0 0 1-2 0zM5.5 17a1 1 0 0 0 2 0 1 1 0 0 0-2 0zM3 9.5a1 1 0 0 0 2 0 1.5 1.5 0 1 1 2.25 1.3 3.5 3.5 0 0 0-1.75 3 1 1 0 0 0 2 0 1.5 1.5 0 0 1 .75-1.3A3.5 3.5 0 1 0 3 9.5z');
    tabBtn.appendChild(document.createElement('span')).className = 'l';
    tabBtn.lastChild.dir = 'auto';
    relang();
    tabBtn.onclick = function () { open({}); };
    tabBtn.onpointerenter = tabBtn.onfocus = function () {
      if (!prefetched) { prefetched = 1; fetch(cfg.appUrl, { credentials: 'omit', mode: 'no-cors' }).catch(function () {}); }
    };
    if (data('closable') != 'off') {
      var x = tw.appendChild(document.createElement('button'));
      x.className = 'x';
      x.setAttribute('aria-label', 'Hide feedback button');
      x.textContent = '\u00d7';
      x.onclick = function () {
        if (days > 0) ls('arghbox:hidden', Date.now() + days * 864e5);
        hide();
        emit('arghbox:dismiss');
      };
    }
    wrap.appendChild(tw);
    shadow.appendChild(wrap);
    paintTab();
    document.body.appendChild(host);
    if (!parseHash(location.hash)) lastHash = location.hash;
    function onHash() { if (!parseHash(location.hash)) lastHash = location.hash; try { route(); } catch (e) {} }
    addEventListener('hashchange', onHash);
    document.addEventListener('click', onClick, true);
    if (narrow) narrow.addEventListener('change', paintTab);
    var mo = new MutationObserver(function () { attach(); watch(); relang(); });
    function watch() {
      mo.observe(document.documentElement, { childList: true, attributeFilter: ['lang'] });
      mo.observe(document.body, { childList: true });
    }
    watch();
    host._off = function () {
      removeEventListener('hashchange', onHash);
      document.removeEventListener('click', onClick, true);
      if (narrow) narrow.removeEventListener('change', paintTab);
      mo.disconnect();
      if (ctl) ctl.destroy();
      host.remove();
    };
    api.open = open;
    api.close = function () { seq++; tabBtn.removeAttribute('aria-busy'); try { ctl.close(); } catch (e) {} };
    api.showTab = function () { attach(); forced = 1; memDismiss = 0; ls('arghbox:hidden', null); paintTab(); };
    api.hideTab = hide;
    api._on = 1;
    route();
    emit('arghbox:ready');
  }

  function start() {
    if (api._on) return;
    var old = document.getElementById('arghbox-root');
    if (old && old._off) old._off();
    try { init(); } catch (e) { if (host) host.remove(); }
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})(window, document);
