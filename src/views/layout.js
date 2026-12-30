'use strict';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtINR(n) {
  const num = Number(n || 0);
  const hasDec = Math.abs(num % 1) > 0.001;
  return '₹' + num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDec ? 2 : 0,
    maximumFractionDigits: hasDec ? 2 : 0
  });
}

function fmtDate(sec) {
  if (!sec) return '—';
  const d = new Date(Number(sec) * 1000);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function fmtDay(sec) {
  if (!sec) return '—';
  const d = new Date(Number(sec) * 1000);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

const ICONS = {
  orders: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v16l-3-2-2 2-2-2-2 2-2-2-3 2V4a1 1 0 0 1 1-1Z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>`,
  home: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>`,
  invite: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>`,
  profile: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>`,
  wallet: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h14a1 1 0 0 1 1 1v3"/><rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="16.5" cy="13" r="1.2"/></svg>`,
  sun: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  moon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>`,
  up: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`,
  dash: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
  users: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 11a3 3 0 1 0 0-6M21.5 20a5.5 5.5 0 0 0-4.5-5.4"/></svg>`,
  pay: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>`,
  lock: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  shield: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.4 8.5 8 9.5 4.6-1 8-4.5 8-9.5V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>`,
  support: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>`,
  file: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>`,
  logout: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>`,
  camera: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
  gear: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  chart: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-3"/></svg>`,
  layers: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 10 5-10 5L2 7l10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>`
};

function htmlHead(title, csrfToken = '') {
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="csrf-token" content="${esc(csrfToken)}">
<title>${esc(title)}</title>
<link rel="icon" type="image/png" href="/assets/img/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/app.css?v=31">
<script>try{var t=localStorage.getItem('bz_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}</script>
</head>`;
}

function authLayout({ title, settings, body, footerExtra = '', activeTab = '' }) {
  const showTabs = activeTab === 'login' || activeTab === 'register';
  return `${htmlHead(`${title} · ${settings.site_name}`)}
<body>
<div class="authwrap">
  <div class="authshell">
    <div class="authaside">
      <div class="aa-top">
        <img src="/assets/img/logo.png" alt="${esc(settings.site_name)}">
        <div>
          <div class="aa-name">${esc(settings.site_name)}</div>
          <div class="aa-tag">${esc(settings.tagline)}</div>
        </div>
      </div>
      <div class="aa-center">
        <div class="aa-headline">Smarter order payouts.</div>
        <div class="aa-subline">Fast. Verified. Direct to UPI &amp; Bank.</div>
      </div>
      <div class="aa-trust">
        <span>256-bit SSL</span>
        <span>Instant UPI</span>
        <span>24/7 Desk</span>
      </div>
    </div>
    <div class="authmain">
      ${showTabs ? `
      <div class="authtabs">
        <a href="/login" class="${activeTab === 'login' ? 'on' : ''}">Log in</a>
        <a href="/register" class="${activeTab === 'register' ? 'on' : ''}">Create account</a>
      </div>` : ''}
      ${body}
      <div class="authfoot">
        ${footerExtra ? `<div style="margin-bottom:6px">${footerExtra}</div>` : ''}
        <div class="links"><a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></div>
      </div>
    </div>
  </div>
</div>
<script src="/assets/js/app.js?v=25"></script>
</body>
</html>`;
}

function appLayout({ title, settings, user, csrfToken, active = 'home', body }) {
  const nav = [
    { key: 'home', href: '/', label: 'Home', icon: ICONS.home },
    { key: 'orders', href: '/orders', label: 'Orders', icon: ICONS.orders },
    { key: 'invite', href: '/invite', label: 'Invite', icon: ICONS.invite },
    { key: 'profile', href: '/profile', label: 'Profile', icon: ICONS.profile }
  ];
  return `${htmlHead(`${title} · ${settings.site_name}`, csrfToken)}
<body class="app">
<header class="topbar">
  <a class="brand" href="/">
    <img src="/assets/img/logo.png" alt="${esc(settings.site_name)}">
    <span>${esc(settings.site_name)}</span>
  </a>
  <div class="tools">
    <a class="chip" href="/wallet" title="Available balance">${ICONS.wallet} <span>${fmtINR(user.available_balance)}</span></a>
    <button class="iconbtn" id="themeToggle" type="button" aria-label="Switch theme">
      <span class="i-sun">${ICONS.sun}</span>
      <span class="i-moon">${ICONS.moon}</span>
    </button>
  </div>
</header>
<main>
  ${body}
</main>
<nav class="bottomnav" aria-label="Main">
  ${nav.map((n) => `<a href="${n.href}" class="${active === n.key ? 'on' : ''}">${n.icon}<span>${n.label}</span></a>`).join('\n  ')}
</nav>
<script src="/assets/js/app.js?v=25"></script>
</body>
</html>`;
}

function adminLayout({ title, settings, user, csrfToken, active = 'dash', body }) {
  const sections = [
    {
      label: 'Overview',
      items: [
        { key: 'dash', href: '/admin', label: 'Dashboard', icon: ICONS.dash },
        { key: 'reports', href: '/admin/reports', label: 'Reports & Analytics', icon: ICONS.chart }
      ]
    },
    {
      label: 'Operations',
      items: [
        { key: 'orders', href: '/admin/orders', label: 'Orders', icon: ICONS.orders },
        { key: 'sources', href: '/admin/sources', label: 'Order Sources', icon: ICONS.layers },
        { key: 'payments', href: '/admin/payments', label: 'Payments', icon: ICONS.pay },
        { key: 'withdrawals', href: '/admin/withdrawals', label: 'Withdrawals', icon: ICONS.up }
      ]
    },
    {
      label: 'Management',
      items: [
        { key: 'users', href: '/admin/users', label: 'Users', icon: ICONS.users },
        { key: 'settings', href: '/admin/settings', label: 'Settings & Gateway', icon: ICONS.gear }
      ]
    }
  ];
  const wpOn = settings.watchpay_enabled === '1' && settings.watchpay_api_key && settings.watchpay_api_secret;
  return `${htmlHead(`${title} · Admin Console · ${settings.site_name}`, csrfToken)}
<body class="app admin adm-pro">
<aside class="adm-side" aria-label="Admin Navigation">
  <a class="adm-brand" href="/admin">
    <img src="/assets/img/logo.png" alt="${esc(settings.site_name)}">
    <div>
      <div class="adm-bname">${esc(settings.site_name)}</div>
      <div class="adm-bsub">Control Center</div>
    </div>
  </a>
  <div class="adm-nav">
    ${sections.map((sec) => `
      <div class="adm-sec-lbl">${esc(sec.label)}</div>
      ${sec.items.map((n) => `<a href="${n.href}" class="${active === n.key ? 'on' : ''}">${n.icon}<span>${n.label}</span></a>`).join('')}
    `).join('')}
  </div>
  <div class="adm-side-foot">
    <div class="adm-user">
      <div class="adm-uav">${esc((user.name || 'A').charAt(0).toUpperCase())}</div>
      <div>
        <div class="adm-uname">${esc(user.name)}</div>
        <div class="adm-urole">Administrator</div>
      </div>
    </div>
  </div>
</aside>
<header class="topbar adm-topbar">
  <div class="adm-crumb">
    <span class="adm-ctop">Admin Console</span>
    <span class="adm-csep">/</span>
    <span class="adm-ccur">${esc(title)}</span>
  </div>
  <div class="tools">
    <span class="pill ${wpOn ? 'pill-ok' : 'pill-muted'}">${wpOn ? '● WatchPay Live' : '● Manual Mode'}</span>
    <a class="btn btn-sm" href="/" target="_blank">User App</a>
    <button class="iconbtn" id="themeToggle" type="button" aria-label="Switch theme">
      <span class="i-sun">${ICONS.sun}</span>
      <span class="i-moon">${ICONS.moon}</span>
    </button>
    <form method="post" action="/admin/logout" style="margin:0">
      <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
      <button class="btn btn-danger btn-sm" type="submit">Log out</button>
    </form>
  </div>
</header>
<main class="adm-main">
  ${body}
</main>
<script src="/assets/js/app.js?v=25"></script>
</body>
</html>`;
}

module.exports = {
  esc,
  fmtINR,
  fmtDate,
  fmtDay,
  ICONS,
  authLayout,
  appLayout,
  adminLayout
};
