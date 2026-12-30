'use strict';

const { esc, fmtINR, fmtDate, fmtDay, adminLayout } = require('./layout');
const { statusPill } = require('./user');

function adminLoginPage({ settings, error = '', mobile = '' }) {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Admin Console Sign In · ${esc(settings.site_name)}</title>
<link rel="icon" type="image/png" href="/assets/img/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/app.css?v=31">
</head>
<body class="adm-login-body">
  <div class="adm-login-wrap">
    <div class="adm-login-card">
      <div class="adm-login-head">
        <img src="/assets/img/logo.png" alt="${esc(settings.site_name)}">
        <div>
          <span class="adm-login-badge">CONTROL CENTER</span>
          <h1>${esc(settings.site_name)}</h1>
        </div>
      </div>
      <p class="adm-login-sub">Authorized administrator access only. Sign in with your admin credentials to manage orders, settlements, and gateway settings.</p>
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <form method="post" action="/admin/login">
        <div class="field">
          <label for="adm_mobile">Admin Mobile / ID</label>
          <input id="adm_mobile" name="mobile" type="tel" inputmode="numeric" placeholder="9999999999" value="${esc(mobile)}" required autocomplete="username">
        </div>
        <div class="field">
          <label for="adm_password">Password</label>
          <div class="pw">
            <input id="adm_password" name="password" type="password" required autocomplete="current-password" placeholder="Enter admin password">
            <button type="button">Show</button>
          </div>
        </div>
        <button class="btn btn-primary btn-block adm-login-btn" type="submit">Sign In to Console →</button>
      </form>
      <div class="adm-login-foot">
        <span>256-bit Encrypted</span>
        <span>·</span>
        <span>CSRF Protected</span>
        <span>·</span>
        <span>Role Verified</span>
      </div>
    </div>
  </div>
<script src="/assets/js/app.js?v=25"></script>
</body>
</html>`;
}

function adminDashboard({ settings, user, csrfToken, stats, recentPayments, recentWithdrawals }) {
  const netFlow = Number(stats.totalDeposited || 0) - Number(stats.totalWithdrawn || 0);
  return adminLayout({
    title: 'Dashboard',
    settings,
    user,
    csrfToken,
    active: 'dash',
    body: `
      <section class="hero adm-hero">
        <div class="hero-top">
          <div class="lbl">Net Platform Flow (Deposits − Withdrawals)</div>
          <span class="hero-badge"><i></i> Real-Time Telemetry</span>
        </div>
        <div class="big">${fmtINR(netFlow)}</div>
        <div class="hero-divider"></div>
        <div class="hero-metrics-clean">
          <div class="hmc"><span>Today Deposits</span><b>${fmtINR(stats.todayDeposited || 0)}</b></div>
          <div class="hmc"><span>Today Commissions</span><b>${fmtINR(stats.todayCommission || 0)}</b></div>
          <div class="hmc"><span>Today Withdrawals</span><b>${fmtINR(stats.todayWithdrawn || 0)}</b></div>
        </div>
        <div class="acts" style="max-width:520px">
          <form method="post" action="/admin/orders/generate" style="margin:0;flex:1">
            <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
            <input type="hidden" name="count" value="10">
            <button class="btn btn-primary btn-block" type="submit">+ Generate 10 Orders</button>
          </form>
          <a class="btn" href="/admin/reports" style="flex:1">Open Full Reports →</a>
        </div>
      </section>

      <div class="grid kpis">
        <div class="kpi"><div class="kl">Total Users</div><div class="kv-num">${stats.users}</div><div class="ks">${stats.activeUsers} active accounts</div></div>
        <div class="kpi"><div class="kl">Open Orders</div><div class="kv-num">${stats.openOrders}</div><div class="ks">${stats.processingOrders} processing now</div></div>
        <div class="kpi"><div class="kl">Pending Payments</div><div class="kv-num" style="color:var(--amber)">${stats.pendingPayments}</div><div class="ks">${fmtINR(stats.pendingPaymentsAmt)} awaiting</div></div>
        <div class="kpi"><div class="kl">Pending Withdrawals</div><div class="kv-num" style="color:var(--amber)">${stats.pendingWithdraws}</div><div class="ks">${fmtINR(stats.pendingWithdrawsAmt)} held</div></div>
        <div class="kpi"><div class="kl">Total Deposited</div><div class="kv-num amt-in">${fmtINR(stats.totalDeposited)}</div><div class="ks">${stats.completedOrders} completed orders</div></div>
        <div class="kpi"><div class="kl">Commissions Paid</div><div class="kv-num amt-in">${fmtINR(stats.totalCommission)}</div><div class="ks">All merchant tiers</div></div>
        <div class="kpi"><div class="kl">Total Withdrawn</div><div class="kv-num">${fmtINR(stats.totalWithdrawn)}</div><div class="ks">Approved payouts</div></div>
        <div class="kpi"><div class="kl">Referral Payouts</div><div class="kv-num">${fmtINR(stats.totalReferrals)}</div><div class="ks">Join + order bonuses</div></div>
      </div>

      <div class="form-grid cols2">
        <div>
          <div class="pagehead"><h2>Recent pending payments</h2><a class="small" href="/admin/payments">Manage all</a></div>
          <div class="card list">
            ${recentPayments.length ? recentPayments.map((p) => `
              <div class="row">
                <div>
                  <div class="title">${fmtINR(p.amount)} · ${esc(p.user_name)}</div>
                  <div class="meta mono">${esc(p.pay_ref)} · ${esc(p.order_no)}</div>
                  <div class="meta">${fmtDate(p.created_at)}${p.utr_ref ? ` · UTR: ${esc(p.utr_ref)}` : ''}</div>
                </div>
                <div class="inline-acts">
                  <form method="post" action="/admin/payments/${p.id}/approve" style="margin:0">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <button class="btn btn-primary btn-sm" type="submit">Approve</button>
                  </form>
                  <form method="post" action="/admin/payments/${p.id}/reject" style="margin:0" data-confirm="Reject this payment?">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <button class="btn btn-danger btn-sm" type="submit">Reject</button>
                  </form>
                </div>
              </div>`).join('') : `<div class="row"><span class="muted">No pending payments</span></div>`}
          </div>
        </div>
        <div>
          <div class="pagehead"><h2>Recent pending withdrawals</h2><a class="small" href="/admin/withdrawals">Manage all</a></div>
          <div class="card list">
            ${recentWithdrawals.length ? recentWithdrawals.map((w) => `
              <div class="row">
                <div>
                  <div class="title">${fmtINR(w.amount)} · ${esc(w.user_name)}</div>
                  <div class="meta">${esc(w.method.toUpperCase())} · ${esc(w.method === 'upi' ? w.upi_id : `${w.bank_name} (${String(w.account_no || '').slice(-4)})`)}</div>
                  <div class="meta mono">${esc(w.wd_ref)} · ${fmtDate(w.created_at)}</div>
                </div>
                <div class="inline-acts">
                  <form method="post" action="/admin/withdrawals/${w.id}/approve" style="margin:0">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <button class="btn btn-primary btn-sm" type="submit">Approve</button>
                  </form>
                  <form method="post" action="/admin/withdrawals/${w.id}/reject" style="margin:0" data-confirm="Reject and refund to wallet?">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <button class="btn btn-danger btn-sm" type="submit">Refund</button>
                  </form>
                </div>
              </div>`).join('') : `<div class="row"><span class="muted">No pending withdrawals</span></div>`}
          </div>
        </div>
      </div>
    `
  });
}

function adminOrdersPage({ settings, user, csrfToken, orders, sources, filter = 'all', msg = '', error = '' }) {
  const tabs = ['all', 'available', 'reserved', 'processing', 'success', 'failed', 'expired'];
  return adminLayout({
    title: 'Orders',
    settings,
    user,
    csrfToken,
    active: 'orders',
    body: `
      <div class="adminbar">
        <h1>Orders management</h1>
        <form method="post" action="/admin/orders/generate" class="inline-acts" style="margin:0">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <input type="hidden" name="count" value="10">
          <button class="btn btn-primary btn-sm" type="submit">+ Generate 10 orders</button>
        </form>
      </div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}

      <details class="sec">
        <summary><span>+ Create manual order</span><span class="muted small">Click to expand</span></summary>
        <div class="sec-body">
          <form method="post" action="/admin/orders/create">
            <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
            <div class="form-grid cols3">
              <div class="field">
                <label>Source</label>
                <select name="source_id" required>
                  ${sources.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Amount (₹)</label>
                <input name="amount" type="number" min="100" step="1" value="2500" required>
              </div>
              <div class="field">
                <label>Commission (%)</label>
                <input name="comm_pct" type="number" min="0.1" max="100" step="0.01" value="22.5" required>
              </div>
            </div>
            <div class="form-grid cols2">
              <div class="field">
                <label>Lifetime (seconds)</label>
                <input name="life_seconds" type="number" min="60" max="3600" value="300" required>
              </div>
              <div class="field" style="display:flex;align-items:flex-end">
                <label class="switch"><input type="checkbox" name="demo" value="1" ${settings.demo_mode === '1' ? 'checked' : ''}> Mark as DEMO order</label>
              </div>
            </div>
            <button class="btn btn-primary" type="submit">Create order</button>
          </form>
        </div>
      </details>

      <div class="tabs">
        ${tabs.map((t) => `<a href="/admin/orders?s=${t}" class="${filter === t ? 'on' : ''}">${t.charAt(0).toUpperCase() + t.slice(1)}</a>`).join('')}
      </div>

      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Source</th>
              <th>Amount</th>
              <th>Commission</th>
              <th>Status</th>
              <th>User</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${orders.length ? orders.map((o) => `
              <tr>
                <td class="mono">${esc(o.order_no)}</td>
                <td><span class="src">${esc(o.source_name)}</span></td>
                <td><b>${fmtINR(o.amount)}</b></td>
                <td class="amt-in">+${fmtINR(o.commission)} <span class="muted small">(${o.comm_pct}%)</span></td>
                <td>${statusPill(o.status)}</td>
                <td>${o.user_name ? `${esc(o.user_name)}<div class="muted small">${esc(o.user_mobile)}</div>` : '<span class="muted">—</span>'}</td>
                <td class="small muted">${fmtDate(o.created_at)}</td>
                <td>
                  <div class="inline-acts">
                    ${o.payment_id && o.status === 'processing' ? `
                      <form method="post" action="/admin/payments/${o.payment_id}/approve" style="margin:0">
                        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                        <button class="btn btn-primary btn-sm" type="submit">Complete</button>
                      </form>` : ''}
                    <form method="post" action="/admin/orders/${o.id}/delete" style="margin:0" data-confirm="Delete this order?">
                      <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                      <button class="btn btn-danger btn-sm" type="submit">Delete</button>
                    </form>
                  </div>
                </td>
              </tr>`).join('') : `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No orders found.</td></tr>`}
          </tbody>
        </table>
      </div>
    `
  });
}

function adminPaymentsPage({ settings, user, csrfToken, payments, filter = 'all', msg = '', error = '' }) {
  const tabs = ['all', 'pending', 'success', 'failed'];
  return adminLayout({
    title: 'Payments',
    settings,
    user,
    csrfToken,
    active: 'payments',
    body: `
      <div class="adminbar"><h1>Order payments</h1></div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <div class="tabs">
        ${tabs.map((t) => `<a href="/admin/payments?s=${t}" class="${filter === t ? 'on' : ''}">${t.charAt(0).toUpperCase() + t.slice(1)}</a>`).join('')}
      </div>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Payment Ref</th>
              <th>Order</th>
              <th>User</th>
              <th>Amount / Comm</th>
              <th>UTR</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${payments.length ? payments.map((p) => `
              <tr>
                <td class="mono">${esc(p.merchant_order_id || p.pay_ref)}${p.gateway === 'watchpay' ? ` <span class="pill pill-blue">WatchPay</span>` : ''}${p.platform_order_id ? `<div class="muted small">${esc(p.platform_order_id)}</div>` : ''}</td>
                <td class="mono">${esc(p.order_no)}<div class="muted small">${esc(p.source_name)}</div></td>
                <td>${esc(p.user_name)}<div class="muted small">${esc(p.user_mobile)}</div></td>
                <td><b>${fmtINR(p.amount)}</b><div class="amt-in small">+${fmtINR(p.commission)}</div></td>
                <td class="mono small">${esc(p.utr_ref || '—')}</td>
                <td>${statusPill(p.status)}</td>
                <td class="small muted">${fmtDate(p.created_at)}</td>
                <td>
                  ${p.status === 'pending' ? `
                    <div class="inline-acts">
                      <form method="post" action="/admin/payments/${p.id}/approve" style="margin:0">
                        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                        <button class="btn btn-primary btn-sm" type="submit">Approve</button>
                      </form>
                      <form method="post" action="/admin/payments/${p.id}/reject" style="margin:0" data-confirm="Mark payment as failed?">
                        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                        <button class="btn btn-danger btn-sm" type="submit">Reject</button>
                      </form>
                    </div>` : `<span class="small muted">${esc(p.payment_note || 'Done')}</span>`}
                </td>
              </tr>`).join('') : `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">No payments found.</td></tr>`}
          </tbody>
        </table>
      </div>
    `
  });
}

function adminWithdrawalsPage({ settings, user, csrfToken, withdrawals, filter = 'all', msg = '', error = '' }) {
  const tabs = ['all', 'pending', 'approved', 'rejected'];
  return adminLayout({
    title: 'Withdrawals',
    settings,
    user,
    csrfToken,
    active: 'withdrawals',
    body: `
      <div class="adminbar"><h1>Withdrawal requests</h1></div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <div class="tabs">
        ${tabs.map((t) => `<a href="/admin/withdrawals?s=${t}" class="${filter === t ? 'on' : ''}">${t.charAt(0).toUpperCase() + t.slice(1)}</a>`).join('')}
      </div>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Ref</th>
              <th>User</th>
              <th>Amount</th>
              <th>Method &amp; Payout Details</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${withdrawals.length ? withdrawals.map((w) => `
              <tr>
                <td class="mono">${esc(w.merchant_order_id || w.wd_ref)}${w.gateway === 'watchpay' ? ` <span class="pill pill-blue">WatchPay</span>` : ''}${w.platform_order_id ? `<div class="muted small">${esc(w.platform_order_id)}</div>` : ''}</td>
                <td>${esc(w.user_name)}<div class="muted small">${esc(w.user_mobile)}</div></td>
                <td><b>${fmtINR(w.amount)}</b></td>
                <td class="small">
                  <span class="pill pill-blue">${esc(w.method.toUpperCase())}</span>
                  ${w.method === 'upi'
                    ? `<div class="mono" style="margin-top:4px">${esc(w.upi_id)}</div>`
                    : `<div style="margin-top:4px">${esc(w.holder)} · ${esc(w.bank_name)}</div><div class="mono muted">${esc(w.account_no)} / ${esc(w.ifsc)}</div>`}
                  ${w.utr ? `<div class="mono amt-in" style="margin-top:3px">UTR: ${esc(w.utr)}</div>` : ''}
                  ${w.fail_reason ? `<div class="amt-out" style="margin-top:3px">${esc(w.fail_reason)}</div>` : ''}
                </td>
                <td>${statusPill(w.status)}</td>
                <td class="small muted">${fmtDate(w.created_at)}</td>
                <td>
                  ${w.status === 'pending' ? `
                    <div class="inline-acts">
                      <form method="post" action="/admin/withdrawals/${w.id}/approve" style="margin:0">
                        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                        <button class="btn btn-primary btn-sm" type="submit">Approve</button>
                      </form>
                      <form method="post" action="/admin/withdrawals/${w.id}/reject" style="margin:0" data-confirm="Reject and refund amount to user wallet?">
                        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                        <button class="btn btn-danger btn-sm" type="submit">Reject &amp; Refund</button>
                      </form>
                    </div>` : `<span class="small muted">${esc(w.admin_note || 'Done')}</span>`}
                </td>
              </tr>`).join('') : `<tr><td colspan="7" class="muted" style="text-align:center;padding:24px">No withdrawals found.</td></tr>`}
          </tbody>
        </table>
      </div>
    `
  });
}

function adminUsersPage({ settings, user, csrfToken, users, q = '', msg = '', error = '' }) {
  return adminLayout({
    title: 'Users',
    settings,
    user,
    csrfToken,
    active: 'users',
    body: `
      <div class="adminbar">
        <h1>Users directory</h1>
        <form method="get" action="/admin/users" class="inline-acts" style="margin:0">
          <input type="text" name="q" value="${esc(q)}" placeholder="Search name or mobile" style="padding:7px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--text)">
          <button class="btn btn-sm" type="submit">Search</button>
        </form>
      </div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Balance / Hold</th>
              <th>Comm / Dep / Wd</th>
              <th>Ref Code</th>
              <th>Status</th>
              <th>Adjust Wallet</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${users.map((u) => `
              <tr>
                <td>
                  <b>${esc(u.name)}</b> ${u.role === 'admin' ? `<span class="pill pill-blue">Admin</span>` : ''}
                  <div class="muted small">+91 ${esc(u.mobile)} · ${fmtDay(u.created_at)}</div>
                </td>
                <td><b>${fmtINR(u.available_balance)}</b><div class="muted small">Hold: ${fmtINR(u.hold_balance)}</div></td>
                <td class="small">
                  <div class="amt-in">Comm: ${fmtINR(u.commission_earned)}</div>
                  <div class="muted">Dep: ${fmtINR(u.total_deposited)} · Wd: ${fmtINR(u.total_withdrawn)}</div>
                </td>
                <td class="mono small">${esc(u.ref_code)}</td>
                <td>${statusPill(u.status)}</td>
                <td>
                  <form method="post" action="/admin/users/${u.id}/adjust" class="inline-acts" style="margin:0">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <select name="direction" style="padding:5px;border-radius:8px;border:1px solid var(--line);background:var(--bg2);color:var(--text)">
                      <option value="in">+ Add</option>
                      <option value="out">- Deduct</option>
                    </select>
                    <input name="amount" type="number" min="1" step="0.01" placeholder="₹" style="width:74px;padding:5px 7px;border-radius:8px;border:1px solid var(--line);background:var(--bg2);color:var(--text)" required>
                    <button class="btn btn-sm" type="submit">Apply</button>
                  </form>
                </td>
                <td>
                  ${u.role !== 'admin' ? `
                    <form method="post" action="/admin/users/${u.id}/toggle-status" style="margin:0">
                      <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                      <button class="btn btn-sm ${u.status === 'active' ? 'btn-danger' : 'btn-primary'}" type="submit">
                        ${u.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </form>` : '<span class="muted small">—</span>'}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `
  });
}

function adminSourcesPage({ settings, user, csrfToken, sources, msg = '', error = '' }) {
  return adminLayout({
    title: 'Order Sources',
    settings,
    user,
    csrfToken,
    active: 'sources',
    body: `
      <div class="adminbar">
        <h1>Order sources</h1>
        <a class="btn btn-sm" href="/admin/orders">‹ Back to orders</a>
      </div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}

      <details class="sec">
        <summary><span>+ Add new source</span><span class="muted small">Click to expand</span></summary>
        <div class="sec-body">
          <form method="post" action="/admin/sources/create">
            <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
            <div class="form-grid cols3">
              <div class="field"><label>Name</label><input name="name" required placeholder="e.g. Winzo"></div>
              <div class="field"><label>Short badge label</label><input name="short_label" maxlength="6" required placeholder="WZ"></div>
              <div class="field"><label>Badge bg color</label><input name="bg_color" type="color" value="#152036"></div>
            </div>
            <div class="form-grid cols2">
              <div class="field"><label>Min / Max Amount (₹)</label><div style="display:flex;gap:8px"><input name="min_amount" type="number" value="800" required><input name="max_amount" type="number" value="9000" required></div></div>
              <div class="field"><label>Min / Max Commission (%)</label><div style="display:flex;gap:8px"><input name="min_comm_pct" type="number" step="0.1" value="21.0" required><input name="max_comm_pct" type="number" step="0.1" value="24.5" required></div></div>
            </div>
            <button class="btn btn-primary" type="submit">Add source</button>
          </form>
        </div>
      </details>

      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Badge</th>
              <th>Source Name</th>
              <th>Amount Range</th>
              <th>Commission %</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${sources.map((s) => `
              <tr>
                <td>${s.logo ? `<img src="${esc(s.logo)}" alt="${esc(s.name)}" class="av logo" style="width:40px;height:40px;border-radius:11px;object-fit:cover;display:block">` : `<div class="av logo" style="width:40px;height:40px;border-radius:11px;background:${esc(s.bg_color)};color:${esc(s.color)};font-size:0.74rem">${esc(s.short_label)}</div>`}</td>
                <td><b>${esc(s.name)}</b></td>
                <td class="small">${fmtINR(s.min_amount)} – ${fmtINR(s.max_amount)}</td>
                <td class="amt-in small">${s.min_comm_pct}% – ${s.max_comm_pct}%</td>
                <td>${statusPill(s.active ? 'active' : 'suspended')}</td>
                <td>
                  <form method="post" action="/admin/sources/${s.id}/toggle" style="margin:0">
                    <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
                    <button class="btn btn-sm" type="submit">${s.active ? 'Disable' : 'Enable'}</button>
                  </form>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `
  });
}

function adminSettingsPage({ settings, user, csrfToken, msg = '', baseUrl = '' }) {
  const hasSecret = Boolean(settings.watchpay_api_secret && String(settings.watchpay_api_secret).trim());
  const depHook = `${baseUrl || ''}/api/webhooks/watchpay/deposit`;
  const wdHook = `${baseUrl || ''}/api/webhooks/watchpay/payout`;
  return adminLayout({
    title: 'Settings',
    settings,
    user,
    csrfToken,
    active: 'settings',
    body: `
      <div class="adminbar"><h1>System settings</h1></div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      <form method="post" action="/admin/settings">
        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">

        <details class="sec" open>
          <summary><span>WatchPay Merchant Gateway</span><span class="pill ${settings.watchpay_enabled === '1' ? 'pill-ok' : 'pill-muted'}">${settings.watchpay_enabled === '1' ? 'Enabled' : 'Disabled'}</span></summary>
          <div class="sec-body">
            <div class="form-grid cols2" style="margin-top:10px">
              <div class="field">
                <label class="switch">
                  <input type="checkbox" name="watchpay_enabled" value="1" ${settings.watchpay_enabled === '1' ? 'checked' : ''}>
                  Enable WatchPay Pay-in (Deposits)
                </label>
              </div>
              <div class="field">
                <label class="switch">
                  <input type="checkbox" name="watchpay_payout_enabled" value="1" ${settings.watchpay_payout_enabled === '1' ? 'checked' : ''}>
                  Enable WatchPay Automated Pay-out
                </label>
              </div>
            </div>
            <div class="field">
              <label>WatchPay Base URL</label>
              <input name="watchpay_base_url" type="url" value="${esc(settings.watchpay_base_url || 'https://watchpay.cc')}" placeholder="https://watchpay.cc">
            </div>
            <div class="form-grid cols2">
              <div class="field">
                <label>API Key (X-Api-Key)</label>
                <input name="watchpay_api_key" type="text" value="${esc(settings.watchpay_api_key || '')}" placeholder="Enter X-Api-Key" autocomplete="off">
              </div>
              <div class="field">
                <label>API Secret (X-Api-Secret)</label>
                <input name="watchpay_api_secret" type="password" value="" placeholder="${hasSecret ? '•••••••• (saved — leave blank to keep)' : 'Enter X-Api-Secret'}" autocomplete="new-password">
                <div class="hint">${hasSecret ? 'Secret is securely saved on backend only (never exposed to browser).' : 'Required for SHA256 signing & webhook verification.'}</div>
              </div>
            </div>
            <div class="m-grid" style="margin-top:6px">
              <div class="m-grid-title">Webhook URLs (copy into WatchPay Portal)</div>
              <div class="small muted">Deposit: <code class="mono">${esc(depHook)}</code></div>
              <div class="small muted" style="margin-top:4px">Payout: <code class="mono">${esc(wdHook)}</code></div>
            </div>
          </div>
        </details>

        <div class="modebox">
          <div>
            <b>Demo / Sandbox Mode</b>
            <div class="small muted">Shows demo watermark bar and marks generated orders as simulated.</div>
          </div>
          <label class="switch">
            <input type="checkbox" name="demo_mode" value="1" ${settings.demo_mode === '1' ? 'checked' : ''}>
          </label>
        </div>

        <details class="sec" open>
          <summary><span>Orders &amp; fulfillment</span><span class="muted small">Auto-gen / timeout</span></summary>
          <div class="sec-body">
            <div class="field" style="margin-top:8px">
              <label class="switch">
                <input type="checkbox" name="auto_generate_orders" value="1" ${settings.auto_generate_orders === '1' ? 'checked' : ''}>
                Auto-generate live open orders
              </label>
            </div>
            <div class="form-grid cols3">
              <div class="field"><label>Target open orders</label><input name="target_open_orders" type="number" min="4" max="40" value="${esc(settings.target_open_orders)}"></div>
              <div class="field"><label>Order lifetime (sec)</label><input name="order_lifetime_sec" type="number" min="60" max="3600" value="${esc(settings.order_lifetime_sec)}"></div>
              <div class="field"><label>Reserve timeout (sec)</label><input name="reserve_timeout_sec" type="number" min="30" max="900" value="${esc(settings.reserve_timeout_sec)}"></div>
            </div>
            <div class="form-grid cols2">
              <div class="field">
                <label>Payment fulfillment mode</label>
                <select name="fulfillment_mode">
                  <option value="manual" ${settings.fulfillment_mode === 'manual' ? 'selected' : ''}>Manual (Admin approves in Payments)</option>
                  <option value="auto" ${settings.fulfillment_mode === 'auto' ? 'selected' : ''}>Auto-verify after delay</option>
                </select>
              </div>
              <div class="field"><label>Auto-verify delay (sec)</label><input name="auto_fulfill_sec" type="number" min="3" max="300" value="${esc(settings.auto_fulfill_sec)}"></div>
            </div>
          </div>
        </details>

        <details class="sec" open>
          <summary><span>Withdrawals &amp; referrals</span><span class="muted small">Limits / rewards</span></summary>
          <div class="sec-body">
            <div class="form-grid cols2" style="margin-top:8px">
              <div class="field"><label>Minimum withdrawal (₹)</label><input name="min_withdraw" type="number" min="1" value="${esc(settings.min_withdraw)}"></div>
              <div class="field"><label>Maximum withdrawal (₹)</label><input name="max_withdraw" type="number" min="100" value="${esc(settings.max_withdraw)}"></div>
              <div class="field"><label>Referral joining bonus (₹)</label><input name="referral_join_bonus" type="number" min="0" step="1" value="${esc(settings.referral_join_bonus)}"></div>
              <div class="field"><label>Referral order reward (%)</label><input name="referral_order_pct" type="number" min="0" max="50" step="0.5" value="${esc(settings.referral_order_pct)}"></div>
            </div>
          </div>
        </details>

        <details class="sec">
          <summary><span>Branding, UPI &amp; legal text</span><span class="muted small">Site config</span></summary>
          <div class="sec-body">
            <div class="form-grid cols2" style="margin-top:8px">
              <div class="field"><label>Site name</label><input name="site_name" value="${esc(settings.site_name)}"></div>
              <div class="field"><label>Merchant UPI ID</label><input name="merchant_upi" value="${esc(settings.merchant_upi)}"></div>
            </div>
            <div class="field"><label>Tagline</label><input name="tagline" value="${esc(settings.tagline)}"></div>
            <div class="field"><label>Customer support URL (Telegram)</label><input name="support_url" value="${esc(settings.support_url)}"></div>
            <div class="field"><label>Terms &amp; conditions (one clause per line)</label><textarea name="terms_text" rows="5">${esc(settings.terms_text)}</textarea></div>
            <div class="field"><label>Privacy policy</label><textarea name="privacy_text" rows="3">${esc(settings.privacy_text)}</textarea></div>
          </div>
        </details>

        <div class="savebar">
          <span class="small muted">Changes apply immediately across User &amp; Admin panels.</span>
          <button class="btn btn-primary" type="submit">Save settings</button>
        </div>
      </form>
    `
  });
}

function adminReportsPage({ settings, user, csrfToken, summary, bySource, daily, recentTx }) {
  const maxVol = Math.max(1, ...bySource.map((s) => Number(s.volume || 0)));
  return adminLayout({
    title: 'Reports & Analytics',
    settings,
    user,
    csrfToken,
    active: 'reports',
    body: `
      <div class="adminbar">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <div class="small muted">Detailed revenue, merchant source performance, daily cashflow, and full ledger audit.</div>
        </div>
        <div class="inline-acts">
          <a class="btn btn-sm" href="/admin/reports/export?type=transactions">Export Ledger CSV</a>
          <a class="btn btn-sm" href="/admin/reports/export?type=payments">Payments CSV</a>
          <a class="btn btn-sm" href="/admin/reports/export?type=withdrawals">Withdrawals CSV</a>
          <a class="btn btn-sm btn-primary" href="/admin/reports/export?type=users">Users CSV</a>
        </div>
      </div>

      <div class="grid kpis">
        <div class="kpi"><div class="kl">Gross Deposits</div><div class="kv-num amt-in">${fmtINR(summary.totalDeposited)}</div><div class="ks">${summary.successOrders} completed orders</div></div>
        <div class="kpi"><div class="kl">Net Platform Flow</div><div class="kv-num">${fmtINR(summary.netFlow)}</div><div class="ks">Deposits − Withdrawals</div></div>
        <div class="kpi"><div class="kl">Commissions Paid</div><div class="kv-num amt-in">${fmtINR(summary.totalCommission)}</div><div class="ks">Avg Order: ${fmtINR(summary.avgOrder)}</div></div>
        <div class="kpi"><div class="kl">Success Rate</div><div class="kv-num">${summary.successRate}%</div><div class="ks">${summary.failedOrders} failed / expired</div></div>
      </div>

      <div class="pagehead" style="margin-top:18px"><h2>Merchant Source Performance</h2><span class="pill pill-blue">${bySource.length} sources</span></div>
      <div class="tablewrap" style="margin-bottom:20px">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Total Orders</th>
              <th>Completed</th>
              <th>Completed Volume</th>
              <th>Commission Paid</th>
              <th style="min-width:160px">Share</th>
            </tr>
          </thead>
          <tbody>
            ${bySource.map((s) => {
              const pct = Math.round((Number(s.volume || 0) / maxVol) * 100);
              return `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    ${s.logo ? `<img src="${esc(s.logo)}" alt="${esc(s.name)}" class="av logo" style="width:32px;height:32px;border-radius:8px;object-fit:cover">` : ''}
                    <b>${esc(s.name)}</b>
                  </div>
                </td>
                <td>${s.total_orders}</td>
                <td>${s.completed_orders}</td>
                <td><b>${fmtINR(s.volume)}</b></td>
                <td class="amt-in">+${fmtINR(s.comm_paid)}</td>
                <td>
                  <div class="rep-bar"><i style="width:${pct}%"></i></div>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div class="pagehead"><h2>Daily Cashflow (Last 14 Days)</h2></div>
      <div class="tablewrap" style="margin-bottom:20px">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Deposits</th>
              <th>Commissions</th>
              <th>Withdrawals</th>
              <th>Refunds</th>
              <th>Referrals</th>
              <th>Net Flow</th>
            </tr>
          </thead>
          <tbody>
            ${daily.length ? daily.map((d) => `
              <tr>
                <td class="mono">${esc(d.day)}</td>
                <td class="amt-in">+${fmtINR(d.deposits)}</td>
                <td class="amt-in">+${fmtINR(d.commissions)}</td>
                <td class="amt-out">-${fmtINR(d.withdrawals)}</td>
                <td>${fmtINR(d.refunds)}</td>
                <td>${fmtINR(d.referrals)}</td>
                <td><b>${fmtINR(d.deposits - d.withdrawals)}</b></td>
              </tr>`).join('') : `<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">No ledger activity recorded yet.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="pagehead"><h2>Recent Ledger Audit Feed</h2><span class="pill pill-muted">Latest 30</span></div>
      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Type</th>
              <th>Amount</th>
              <th>Balance After</th>
              <th>Reference</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${recentTx.length ? recentTx.map((t) => `
              <tr>
                <td class="small muted">${fmtDate(t.created_at)}</td>
                <td><b>${esc(t.user_name)}</b><div class="muted small">${esc(t.user_mobile)}</div></td>
                <td><span class="pill pill-blue">${esc(String(t.type).toUpperCase())}</span></td>
                <td class="${t.direction === 'in' ? 'amt-in' : 'amt-out'}"><b>${t.direction === 'in' ? '+' : '-'}${fmtINR(t.amount)}</b></td>
                <td class="mono">${fmtINR(t.balance_after)}</td>
                <td class="mono small">${esc(t.ref_id || '—')}</td>
                <td class="small muted">${esc(t.description)}</td>
              </tr>`).join('') : `<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">No transactions yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `
  });
}

module.exports = {
  adminLoginPage,
  adminDashboard,
  adminReportsPage,
  adminOrdersPage,
  adminPaymentsPage,
  adminWithdrawalsPage,
  adminUsersPage,
  adminSourcesPage,
  adminSettingsPage
};
