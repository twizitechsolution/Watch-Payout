'use strict';

const { esc, fmtINR, fmtDate, fmtDay, ICONS, authLayout, appLayout } = require('./layout');

function statusPill(s) {
  if (s === 'success' || s === 'approved' || s === 'active') return `<span class="pill pill-ok">${esc(cap(s))}</span>`;
  if (s === 'pending' || s === 'processing' || s === 'reserved') return `<span class="pill pill-warn">${esc(cap(s))}</span>`;
  if (s === 'failed' || s === 'rejected' || s === 'suspended') return `<span class="pill pill-bad">${esc(cap(s))}</span>`;
  return `<span class="pill pill-muted">${esc(cap(s || 'unknown'))}</span>`;
}

function cap(s) {
  s = String(s || '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function loginPage({ settings, csrfToken, error = '', mobile = '', msg = '' }) {
  return authLayout({
    title: 'Log in',
    settings,
    activeTab: 'login',
    body: `
      <h1>Sign in</h1>
      <p class="sub">Enter your mobile number to continue.</p>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <form method="post" action="/login">
        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
        <div class="field">
          <label for="mobile">Mobile number</label>
          <input id="mobile" name="mobile" type="tel" inputmode="numeric" autocomplete="tel" placeholder="+91 98765 43210" value="${esc(mobile)}" required>
        </div>
        <div class="field">
          <label for="password">Password</label>
          <div class="pw">
            <input id="password" name="password" type="password" autocomplete="current-password" required>
            <button type="button">Show</button>
          </div>
          <div class="hint" style="text-align:right"><a href="/forgot">Forgot password?</a></div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">LOG IN</button>
      </form>
    `,
    footerExtra: `New here? <a href="/register">Create an account</a>`
  });
}

function registerPage({ settings, csrfToken, error = '', form = {}, otpStep = false, demoOtp = '' }) {
  if (otpStep) {
    return authLayout({
      title: 'Verify OTP',
      settings,
      activeTab: 'register',
      body: `
        <h1>Verify mobile number</h1>
        <p class="sub">Enter the 6-digit OTP sent to +91 ${esc(form.mobile || '')}.</p>
        ${demoOtp ? `<div class="alert alert-ok">Verification OTP: <b>${esc(demoOtp)}</b></div>` : ''}
        ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
        <form method="post" action="/register/verify">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <input type="hidden" name="mobile" value="${esc(form.mobile || '')}">
          <div class="field">
            <label for="otp">6-digit OTP</label>
            <input id="otp" class="otp-input" name="otp" type="text" inputmode="numeric" maxlength="6" pattern="\\d{6}" placeholder="000000" required>
          </div>
          <button class="btn btn-primary btn-block" type="submit">VERIFY &amp; CREATE ACCOUNT</button>
        </form>
      `,
      footerExtra: `<a href="/register">‹ Back to registration</a>`
    });
  }
  return authLayout({
    title: 'Create account',
    settings,
    activeTab: 'register',
    body: `
      <h1>Create account</h1>
      <p class="sub">Set up your account in seconds.</p>
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <form method="post" action="/register">
        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
        <div class="field">
          <label for="name">Full name</label>
          <input id="name" name="name" type="text" value="${esc(form.name || '')}" required>
        </div>
        <div class="field">
          <label for="mobile">Mobile number (+91)</label>
          <input id="mobile" name="mobile" type="tel" inputmode="numeric" placeholder="9876543210" value="${esc(form.mobile || '')}" required>
        </div>
        <div class="field">
          <label for="password">Password (min 6 characters)</label>
          <div class="pw">
            <input id="password" name="password" type="password" minlength="6" required>
            <button type="button">Show</button>
          </div>
        </div>
        <div class="field">
          <label for="password2">Confirm password</label>
          <div class="pw">
            <input id="password2" name="password2" type="password" minlength="6" required>
            <button type="button">Show</button>
          </div>
        </div>
        <div class="field">
          <label for="ref">Referral code (optional)</label>
          <input id="ref" name="ref" type="text" value="${esc(form.ref || '')}" placeholder="e.g. CKHX2F9">
        </div>
        <p class="small muted" style="margin:0 0 12px">By creating an account you accept our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
        <button class="btn btn-primary btn-block" type="submit">CREATE ACCOUNT</button>
      </form>
    `,
    footerExtra: `Already registered? <a href="/login">Log in</a>`
  });
}

function forgotPage({ settings, csrfToken, error = '', step = 'mobile', mobile = '', demoOtp = '' }) {
  if (step === 'reset') {
    return authLayout({
      title: 'Reset password',
      settings,
      body: `
        <h1>Set new password</h1>
        <p class="sub">Enter the 6-digit OTP for +91 ${esc(mobile)} and choose a new password.</p>
        ${demoOtp ? `<div class="alert alert-ok">Verification OTP: <b>${esc(demoOtp)}</b></div>` : ''}
        ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
        <form method="post" action="/forgot/reset">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <input type="hidden" name="mobile" value="${esc(mobile)}">
          <div class="field">
            <label for="otp">6-digit OTP</label>
            <input id="otp" class="otp-input" name="otp" type="text" inputmode="numeric" maxlength="6" pattern="\\d{6}" required>
          </div>
          <div class="field">
            <label for="password">New password</label>
            <div class="pw">
              <input id="password" name="password" type="password" minlength="6" required>
              <button type="button">Show</button>
            </div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">RESET PASSWORD</button>
        </form>
      `,
      footerExtra: `<a href="/login">‹ Back to login</a>`
    });
  }
  return authLayout({
    title: 'Forgot password',
    settings,
    body: `
      <h1>Forgot password</h1>
      <p class="sub">Enter your registered mobile number. We will send a 6-digit OTP by SMS.</p>
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <form method="post" action="/forgot">
        <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
        <div class="field">
          <label for="mobile">Mobile number</label>
          <input id="mobile" name="mobile" type="tel" inputmode="numeric" value="${esc(mobile)}" required>
        </div>
        <button class="btn btn-primary btn-block" type="submit">SEND OTP</button>
      </form>
    `,
    footerExtra: `<a href="/login">‹ Back to login</a>`
  });
}

function termsPage({ settings }) {
  const clauses = String(settings.terms_text || '').split('\n').filter(Boolean);
  return authLayout({
    title: 'Terms',
    settings,
    body: `
      <h1>Terms &amp; conditions</h1>
      <ol class="how" style="margin-top:14px">
        ${clauses.map((c) => `<li>${esc(c)}</li>`).join('\n        ')}
      </ol>
      <div style="margin-top:18px"><a class="btn btn-block" href="javascript:history.back()">‹ Back</a></div>
    `
  });
}

function privacyPage({ settings }) {
  return authLayout({
    title: 'Privacy',
    settings,
    body: `
      <h1>Privacy policy</h1>
      <p class="muted" style="margin-top:12px">${esc(settings.privacy_text)}</p>
      <div style="margin-top:18px"><a class="btn btn-block" href="javascript:history.back()">‹ Back</a></div>
    `
  });
}

function homePage({ settings, user, csrfToken }) {
  return appLayout({
    title: 'Orders',
    settings,
    user,
    csrfToken,
    active: 'home',
    body: `
      <section class="hero">
        <div class="hero-top">
          <div class="lbl">Available Balance</div>
          <span class="hero-badge"><i></i> Verified Account</span>
        </div>
        <div class="big">${fmtINR(user.available_balance)}</div>
        <div class="hero-divider"></div>
        <div class="hero-metrics-clean">
          <div class="hmc"><span>Commission Earned</span><b>${fmtINR(user.commission_earned)}</b></div>
          <div class="hmc"><span>On Hold</span><b>${fmtINR(user.hold_balance)}</b></div>
          <div class="hmc"><span>Total Deposited</span><b>${fmtINR(user.total_deposited)}</b></div>
        </div>
        <div class="acts">
          <a class="btn btn-primary" href="/withdraw">Withdraw Funds</a>
          <a class="btn" href="/wallet">View Wallet</a>
        </div>
      </section>

      <div class="live-bar">
        <div>
          <h1>Order Desk</h1>
          <span class="live"><i></i> Live · <b id="cnt">22</b> Open Now</span>
        </div>
        <div class="toolbar">
          <input type="hidden" id="sort" value="">
          <div class="sortdd" id="sortDd">
            <button type="button" class="sortdd-btn" id="sortBtn" aria-haspopup="listbox" aria-expanded="false">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M7 12h10M10 18h4"/></svg>
              <span class="sortdd-lbl">Sort:</span>
              <span class="sortdd-val" id="sortVal">Newest first</span>
              <svg class="sortdd-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div class="sortdd-menu hidden" id="sortMenu" role="listbox">
              <button type="button" class="sortdd-item on" data-val="" data-label="Newest first">
                <span>Newest first</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m20 6-11 11-5-5"/></svg>
              </button>
              <button type="button" class="sortdd-item" data-val="low" data-label="Amount: Low to High">
                <span>Amount: Low to High</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m20 6-11 11-5-5"/></svg>
              </button>
              <button type="button" class="sortdd-item" data-val="high" data-label="Amount: High to Low">
                <span>Amount: High to Low</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m20 6-11 11-5-5"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div id="orders" class="orders" aria-live="polite">
        <div class="skel"></div>
        <div class="skel"></div>
        <div class="skel"></div>
      </div>

      <div id="payModal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="m-title">
        <div class="sheet sheet-pro">
          <div class="sheet-head">
            <div class="sheet-brand">
              <img id="m-logo" class="av logo" src="/assets/img/logo.png" alt="Source">
              <div>
                <h2 id="m-title">Confirm order</h2>
                <div class="small muted">Order <span id="m-ordno" class="mono">—</span> · <span id="m-src-pill" class="src">—</span></div>
              </div>
            </div>
            <div class="res-pill" title="Time remaining to complete confirmation">
              <i></i> <span id="m-left">03:00</span>
            </div>
          </div>

          <div class="sheet-summary">
            <div>
              <div class="s-lbl">Total payable</div>
              <div id="m-amt" class="s-amt">₹0</div>
            </div>
            <div style="text-align:right">
              <div class="s-lbl">Total return</div>
              <div id="m-return" class="s-ret">₹0</div>
            </div>
          </div>

          <div class="m-steps">
            <div class="ms on"><b>1</b><span>Reserve</span></div>
            <div class="ms-line"></div>
            <div class="ms"><b>2</b><span>Pay UPI</span></div>
            <div class="ms-line"></div>
            <div class="ms"><b>3</b><span>Wallet Credit</span></div>
          </div>

          <div class="m-grid">
            <div class="m-grid-title">Payment Breakdown</div>
            <dl class="kv">
              <div class="kv-row"><dt>Order Amount</dt><dd id="m-amt-row">₹0</dd></div>
              <div class="kv-row"><dt>Commission Bonus</dt><dd id="m-comm" class="amt-in">+₹0</dd></div>
              <div class="kv-row"><dt>Total Wallet Credit</dt><dd id="m-total" class="amt-in">₹0</dd></div>
              <div class="kv-row"><dt>Merchant Source</dt><dd><span id="m-src" class="src">—</span></dd></div>
              <div class="kv-row"><dt>Estimated Settlement</dt><dd class="kv-soft">5–15 Min After Verification</dd></div>
            </dl>
          </div>

          <div class="m-info">
            <span class="m-info-ico">${ICONS.shield}</span>
            <p id="m-note"></p>
          </div>

          <form id="m-form" method="post" action="/pay/start">
            <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
            <input id="m-no" type="hidden" name="order_no" value="">
            <div class="m-acts">
              <button id="m-cancel" class="btn" type="button">Cancel</button>
              <button id="m-pay" class="btn btn-primary" type="submit">Proceed to Pay</button>
            </div>
          </form>
        </div>
      </div>
    `
  });
}


function payCheckoutPage({ settings, user, csrfToken, order, payment, error = '' }) {
  return appLayout({
    title: `Pay ${order.order_no}`,
    settings,
    user,
    csrfToken,
    active: 'orders',
    body: `
      <div class="pagehead">
        <h1>Complete payment</h1>
        ${statusPill(payment.status)}
      </div>
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <div class="card">
        <div class="lbl muted small">Amount to pay</div>
        <div class="bal-big">${fmtINR(payment.amount)}</div>
        <dl class="kv">
          <div class="kv-row"><dt>Order ID</dt><dd class="mono">${esc(order.order_no)}</dd></div>
          <div class="kv-row"><dt>Payment Ref</dt><dd class="mono">${esc(payment.merchant_order_id || payment.pay_ref)}</dd></div>
          ${payment.platform_order_id ? `<div class="kv-row"><dt>Gateway Order ID</dt><dd class="mono">${esc(payment.platform_order_id)}</dd></div>` : ''}
          <div class="kv-row"><dt>Source</dt><dd><span class="src">${esc(order.source_name)}</span></dd></div>
          <div class="kv-row"><dt>Commission on completion</dt><dd class="amt-in">+${fmtINR(order.commission)} (${order.comm_pct}%)</dd></div>
          <div class="kv-row"><dt>Merchant UPI</dt><dd class="mono">${esc(settings.merchant_upi)}</dd></div>
        </dl>
        ${payment.pay_url ? `<div style="margin-top:14px"><a class="btn btn-primary btn-block" href="${esc(payment.pay_url)}">Open WatchPay Checkout →</a></div>` : ''}
      </div>
      <div class="card">
        <h2>Submit payment confirmation</h2>
        <p class="small muted" style="margin:6px 0 12px">
          ${settings.fulfillment_mode === 'auto'
            ? `Auto-verification is enabled. Once submitted, your deposit + commission will be credited automatically in ~${esc(settings.auto_fulfill_sec)} seconds.`
            : `After paying via UPI, submit your 12-digit UTR / reference number. Admin can approve it from the Admin Panel → Payments.`}
        </p>
        <form method="post" action="/pay/${esc(payment.pay_ref)}/confirm">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <div class="field">
            <label for="utr">UTR / Transaction reference (optional in demo)</label>
            <input id="utr" name="utr_ref" type="text" maxlength="40" value="${esc(payment.utr_ref || '')}" placeholder="e.g. 436512345678">
          </div>
          <div class="acts">
            <a class="btn" href="/orders/${esc(order.order_no)}">View order</a>
            <button class="btn btn-primary" type="submit">I HAVE PAID</button>
          </div>
        </form>
      </div>
    `
  });
}


function depositReturnPage({ settings, user, csrfToken, payment, order, note = '' }) {
  const st = payment ? String(payment.status || 'pending').toLowerCase() : 'failed';
  const isOk = st === 'success';
  const isFail = st === 'failed';
  const badge = isOk ? 'pill-ok' : (isFail ? 'pill-bad' : 'pill-warn');
  const title = isOk ? 'Payment Successful' : (isFail ? 'Payment Failed' : 'Payment Pending');
  const subtitle = isOk
    ? 'Your deposit and commission have been credited to your wallet.'
    : (isFail
      ? 'This payment could not be completed or has expired. No wallet balance was charged.'
      : 'Awaiting confirmation from WatchPay. Your wallet will credit automatically once verified.');

  return appLayout({
    title: 'Payment status',
    settings,
    user,
    csrfToken,
    active: 'orders',
    body: `
      <div class="card" style="text-align:center;padding:28px 20px">
        <span class="pill ${badge}" style="margin-bottom:10px;font-size:0.8rem">${esc(st.toUpperCase())}</span>
        <h1 style="margin-bottom:6px">${esc(title)}</h1>
        <p class="muted small" style="margin:0 0 16px">${esc(note || subtitle)}</p>
        ${payment ? `
        <div class="m-grid" style="text-align:left">
          <dl class="kv">
            <div class="kv-row"><dt>Merchant Order ID</dt><dd class="mono">${esc(payment.merchant_order_id || payment.pay_ref)}</dd></div>
            ${payment.platform_order_id ? `<div class="kv-row"><dt>WatchPay Order ID</dt><dd class="mono">${esc(payment.platform_order_id)}</dd></div>` : ''}
            <div class="kv-row"><dt>Amount</dt><dd>${fmtINR(payment.actual_amount || payment.amount)}</dd></div>
            ${payment.utr_ref ? `<div class="kv-row"><dt>UTR Reference</dt><dd class="mono">${esc(payment.utr_ref)}</dd></div>` : ''}
            ${order ? `<div class="kv-row"><dt>Commission</dt><dd class="amt-in">+${fmtINR(order.commission)}</dd></div>` : ''}
          </dl>
        </div>` : ''}
        <div class="acts" style="margin-top:16px">
          <a class="btn btn-primary" href="/wallet/transactions">Transaction History</a>
          <a class="btn" href="/orders">My Orders</a>
        </div>
      </div>
    `
  });
}

function myOrdersPage({ settings, user, csrfToken, orders, filter = 'all', q = '', counts = { all: 0, success: 0, pending: 0, failed: 0 } }) {
  const tabs = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'success', label: 'Successful', count: counts.success },
    { key: 'failed', label: 'Failed', count: counts.failed }
  ];
  const body = orders.length
    ? `<div class="myorders-grid">${orders.map((o) => {
        const logoHtml = o.logo
          ? `<img class="av logo" src="${esc(o.logo)}" alt="${esc(o.source_name)}" loading="lazy">`
          : `<div class="av logo" style="background:var(--surface2);color:var(--text)">${esc((o.source_name || 'O').slice(0, 2).toUpperCase())}</div>`;
        return `
        <a class="myorder-card" href="/orders/${esc(o.order_no)}">
          <div class="mo-top">
            <div class="mo-left">
              ${logoHtml}
              <div>
                <div class="mo-amt">${fmtINR(o.amount)}</div>
                <div class="mo-comm amt-in">+${fmtINR(o.commission)} <span class="muted small">(${o.comm_pct}%)</span></div>
                <div class="mo-meta"><span class="src">${esc(o.source_name)}</span></div>
              </div>
            </div>
            <div class="mo-right">
              ${statusPill(o.status === 'processing' ? 'pending' : o.status)}
              <div class="small muted" style="margin-top:5px">${esc(cap(o.status))}</div>
            </div>
          </div>
          <div class="mo-foot">
            <span class="mono small muted">${esc(o.order_no)} · ${fmtDate(o.created_at)}</span>
            <span class="mo-link">View details ›</span>
          </div>
        </a>`;
      }).join('')}</div>`
    : `<div class="card empty">
        ${ICONS.orders}
        <h3>No orders found</h3>
        <p>${q ? 'Try clearing your search or switching filter tabs.' : 'Orders you accept and pay will appear here.'}</p>
        <a class="btn btn-primary" href="${q ? '/orders' : '/'}">${q ? 'Clear filter' : 'Browse live orders'}</a>
      </div>`;

  return appLayout({
    title: 'My orders',
    settings,
    user,
    csrfToken,
    active: 'orders',
    body: `
      <div class="pagehead">
        <div>
          <h1>My orders</h1>
          <div class="small muted">Track every accepted order, payment status, and credited commission.</div>
        </div>
        <a class="btn btn-primary btn-sm" href="/">+ New order</a>
      </div>

      <div class="stats cols4">
        <div class="stat"><div class="sl">Total orders</div><div class="sv">${counts.all}</div></div>
        <div class="stat"><div class="sl">Pending</div><div class="sv" style="color:var(--amber)">${counts.pending}</div></div>
        <div class="stat"><div class="sl">Successful</div><div class="sv amt-in">${counts.success}</div></div>
        <div class="stat"><div class="sl">Failed</div><div class="sv" style="color:var(--red)">${counts.failed}</div></div>
      </div>

      <div class="filter-panel">
        <div class="tabs" style="margin-bottom:0">
          ${tabs.map((t) => `<a href="/orders?s=${t.key}${q ? '&q=' + encodeURIComponent(q) : ''}" class="${filter === t.key ? 'on' : ''}">${t.label} <span class="tab-cnt">${t.count}</span></a>`).join('')}
        </div>
        <form method="get" action="/orders" class="order-search">
          <input type="hidden" name="s" value="${esc(filter)}">
          <input type="search" name="q" value="${esc(q)}" placeholder="Search Order ID or source...">
          <button class="btn btn-sm" type="submit">Filter</button>
        </form>
      </div>
      ${body}
    `
  });
}

function orderDetailPage({ settings, user, csrfToken, order, payments, timeline }) {
  const credited = order.status === 'success';
  return appLayout({
    title: 'Order details',
    settings,
    user,
    csrfToken,
    active: 'orders',
    body: `
      <div class="pagehead">
        <h1>Order details</h1>
        ${statusPill(order.status)}
      </div>
      <div class="card">
        <dl class="kv">
          <div class="kv-row"><dt>Order ID</dt><dd class="mono">${esc(order.order_no)}</dd></div>
          <div class="kv-row"><dt>Amount</dt><dd>${fmtINR(order.amount)}</dd></div>
          <div class="kv-row"><dt>Commission</dt><dd class="amt-in">${fmtINR(order.commission)} (${order.comm_pct}%)</dd></div>
          <div class="kv-row"><dt>Source</dt><dd>${esc(order.source_name)}</dd></div>
          <div class="kv-row"><dt>Reserved</dt><dd>${fmtDate(order.created_at)}</dd></div>
          <div class="kv-row"><dt>Wallet credited (deposit)</dt><dd>${credited ? fmtINR(order.amount) : '₹0'}</dd></div>
          <div class="kv-row"><dt>Commission credited</dt><dd>${credited ? fmtINR(order.commission) : 'Not yet'}</dd></div>
        </dl>
      </div>

      <h2 style="margin:16px 0 10px">Payments</h2>
      <div class="card list">
        ${payments.length ? payments.map((p) => `
          <div class="row">
            <div>
              <div class="title">${fmtINR(p.actual_amount || p.amount)} ${p.gateway === 'watchpay' ? `<span class="pill pill-blue">WatchPay</span>` : ''}</div>
              <div class="meta mono">${esc(p.merchant_order_id || p.pay_ref)} · ${fmtDate(p.created_at)}</div>
              ${p.platform_order_id ? `<div class="meta mono">Platform ID: ${esc(p.platform_order_id)}</div>` : ''}
              ${p.utr_ref ? `<div class="meta mono">UTR: ${esc(p.utr_ref)}</div>` : ''}
            </div>
            <div class="right">
              ${statusPill(p.status)}
              ${p.status === 'pending' && p.pay_url ? `<div style="margin-top:6px"><a class="btn btn-sm btn-primary" href="${esc(p.pay_url)}">Pay Now</a></div>` : (p.status === 'pending' ? `<div style="margin-top:6px"><a class="btn btn-sm btn-primary" href="/pay/${esc(p.pay_ref)}">Pay / UTR</a></div>` : '')}
            </div>
          </div>`).join('') : `<div class="row"><span class="muted">No payments started.</span></div>`}
      </div>

      <h2 style="margin:16px 0 10px">Timeline</h2>
      <div class="card">
        <ul class="timeline">
          ${timeline.map((ev) => `
            <li>
              <div class="tl-t">${esc(ev.title)}</div>
              <div class="tl-m">${esc(ev.note || '')} · ${fmtDate(ev.created_at)}</div>
            </li>`).join('')}
        </ul>
      </div>
      <a class="btn" href="/orders">‹ All orders</a>
    `
  });
}

function walletPage({ settings, user, csrfToken, transactions }) {
  const total = Number(user.available_balance) + Number(user.hold_balance);
  return appLayout({
    title: 'Wallet',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="pagehead"><h1>Wallet</h1></div>
      <div class="card balance">
        <div class="small muted">Total wallet balance</div>
        <div class="bal-big">${fmtINR(total)}</div>
        <div class="stats">
          <div class="stat"><div class="sl">Available</div><div class="sv">${fmtINR(user.available_balance)}</div></div>
          <div class="stat"><div class="sl">Pending (withdrawals)</div><div class="sv">${fmtINR(user.hold_balance)}</div></div>
          <div class="stat"><div class="sl">Total deposited</div><div class="sv">${fmtINR(user.total_deposited)}</div></div>
          <div class="stat"><div class="sl">Commission earned</div><div class="sv amt-in">${fmtINR(user.commission_earned)}</div></div>
          <div class="stat"><div class="sl">Total withdrawn</div><div class="sv">${fmtINR(user.total_withdrawn)}</div></div>
        </div>
        <a class="btn btn-primary btn-block" href="/withdraw">WITHDRAW</a>
      </div>

      <div class="pagehead" style="margin-top:18px">
        <h2>Recent activity</h2>
        <a class="small" href="/wallet/transactions">View all</a>
      </div>
      ${transactions.length ? `<div class="card list">${transactions.map(txRow).join('')}</div>`
        : `<div class="card empty">${ICONS.wallet}<h3>No transactions yet</h3><p>Deposits, commissions, and withdrawals will show up here.</p></div>`}
    `
  });
}

function txRow(t) {
  const isIn = t.direction === 'in';
  return `
    <div class="row">
      <div>
        <div class="title">${esc(cap(t.type))}</div>
        <div class="meta">${esc(t.description)} · ${fmtDate(t.created_at)}</div>
      </div>
      <div class="right">
        <div class="title ${isIn ? 'amt-in' : 'amt-out'}">${isIn ? '+' : '-'}${fmtINR(t.amount)}</div>
        <div class="meta">Bal ${fmtINR(t.balance_after)}</div>
      </div>
    </div>`;
}

function transactionsPage({ settings, user, csrfToken, transactions, filter = 'all' }) {
  const tabs = [
    { key: 'all', label: 'All' },
    { key: 'deposit', label: 'Deposit' },
    { key: 'commission', label: 'Commission' },
    { key: 'withdrawal', label: 'Withdrawal' },
    { key: 'refund', label: 'Refund' },
    { key: 'adjustment', label: 'Adjustment' },
    { key: 'referral', label: 'Referral' }
  ];
  return appLayout({
    title: 'Transaction history',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="pagehead"><h1>Transaction history</h1></div>
      <div class="tabs">
        ${tabs.map((t) => `<a href="/wallet/transactions${t.key === 'all' ? '' : '?type=' + t.key}" class="${filter === t.key ? 'on' : ''}">${t.label}</a>`).join('')}
      </div>
      ${transactions.length ? `<div class="card list">${transactions.map(txRow).join('')}</div>`
        : `<div class="card empty">${ICONS.wallet}<h3>No transactions yet</h3></div>`}
    `
  });
}

function withdrawPage({ settings, user, csrfToken, idemKey, error = '', msg = '' }) {
  const minW = Number(settings.min_withdraw || 200);
  const maxW = Number(settings.max_withdraw || 50000);
  return appLayout({
    title: 'Withdraw',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="pagehead">
        <h1>Withdraw</h1>
        <a class="btn btn-sm" href="/withdrawals">History</a>
      </div>
      <div class="card balance">
        <div class="small muted">Available to withdraw</div>
        <div class="bal-big" style="margin-bottom:0">${fmtINR(user.available_balance)}</div>
      </div>
      <div class="alert alert-ok">Withdrawal requests may take approximately 10–20 minutes to process. Processing times may vary depending on verification and banking services.</div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}

      <div class="card">
        <form id="wdForm" method="post" action="/withdraw">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <input type="hidden" name="idem" value="${esc(idemKey)}">
          <div class="seg">
            <label><input type="radio" name="method" value="upi" checked>UPI</label>
            <label><input type="radio" name="method" value="bank">Bank transfer</label>
          </div>
          <div id="box-upi">
            <div class="field">
              <label for="upi_id">UPI ID</label>
              <input id="upi_id" name="upi_id" type="text" placeholder="name@bank" maxlength="80" required>
            </div>
          </div>
          <div id="box-bank" class="hidden">
            <div class="field">
              <label for="holder">Account holder name</label>
              <input id="holder" name="holder" type="text" maxlength="80" required disabled>
            </div>
            <div class="field">
              <label for="bank">Bank name</label>
              <input id="bank" name="bank" type="text" maxlength="80" required disabled>
            </div>
            <div class="field">
              <label for="account">Account number</label>
              <input id="account" name="account" type="text" inputmode="numeric" pattern="\\d{9,18}" maxlength="18" required disabled>
            </div>
            <div class="field">
              <label for="account2">Confirm account number</label>
              <input id="account2" name="account2" type="text" inputmode="numeric" pattern="\\d{9,18}" maxlength="18" required disabled>
            </div>
            <div class="field">
              <label for="ifsc">IFSC code</label>
              <input id="ifsc" name="ifsc" type="text" pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" maxlength="11" style="text-transform:uppercase" placeholder="SBIN0001234" required disabled>
            </div>
          </div>
          <div class="field">
            <label for="amount">Amount (₹)</label>
            <input id="amount" name="amount" type="number" inputmode="numeric" min="${minW}" max="${maxW}" step="1" required>
            <div class="hint">Minimum ${fmtINR(minW)} · Maximum ${fmtINR(maxW)} per request</div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">REVIEW WITHDRAWAL</button>
        </form>
      </div>

      <div id="confirmModal" class="modal hidden" role="dialog" aria-modal="true">
        <div class="sheet">
          <h2>Confirm withdrawal</h2>
          <div class="m-grid">
            <dl class="kv">
              <div class="kv-row"><dt>Method</dt><dd id="c-method">UPI</dd></div>
              <div class="kv-row"><dt>To</dt><dd id="c-to" class="mono">—</dd></div>
              <div class="kv-row"><dt>Amount</dt><dd id="c-amt">₹0</dd></div>
            </dl>
          </div>
          <p class="small muted" style="margin:0">The amount will be placed on hold while verified. If rejected, it returns automatically to your wallet.</p>
          <div class="m-acts">
            <button id="c-back" class="btn" type="button">Back</button>
            <button id="c-ok" class="btn btn-primary" type="button">CONFIRM</button>
          </div>
        </div>
      </div>
    `
  });
}


function withdrawalsPage({ settings, user, csrfToken, withdrawals }) {
  return appLayout({
    title: 'Withdrawal history',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="pagehead">
        <h1>Withdrawal history</h1>
        <a class="btn btn-sm btn-primary" href="/withdraw">New</a>
      </div>
      ${withdrawals.length ? `<div class="card list">${withdrawals.map((w) => `
        <div class="row">
          <div>
            <div class="title">${fmtINR(w.amount)} · ${esc(w.method.toUpperCase())} ${w.gateway === 'watchpay' ? `<span class="pill pill-blue">WatchPay</span>` : ''}</div>
            <div class="meta mono">${esc(w.merchant_order_id || w.wd_ref)} · ${esc(w.method === 'upi' ? w.upi_id : `${w.bank_name} (${String(w.account_no || '').slice(-4)})`)}</div>
            ${w.platform_order_id ? `<div class="meta mono">Platform ID: ${esc(w.platform_order_id)}</div>` : ''}
            ${w.utr ? `<div class="meta mono">UTR: ${esc(w.utr)}</div>` : ''}
            <div class="meta">${fmtDate(w.created_at)}${w.fail_reason ? ` · ${esc(w.fail_reason)}` : (w.admin_note ? ` · ${esc(w.admin_note)}` : '')}</div>
          </div>
          <div class="right">${statusPill(w.status)}</div>
        </div>`).join('')}</div>`
        : `<div class="card empty">${ICONS.up}<h3>No withdrawals yet</h3></div>`}
    `
  });
}

function invitePage({ settings, user, csrfToken, baseUrl, invites, joinTotal, orderTotal }) {
  const link = `${baseUrl}/register?ref=${user.ref_code}`;
  const waText = encodeURIComponent(`Join ${settings.site_name} and earn commission on every order! ${link}`);
  const joinBonus = Number(settings.referral_join_bonus || 10);
  const orderPct = Number(settings.referral_order_pct || 10);
  return appLayout({
    title: 'Invite & earn',
    settings,
    user,
    csrfToken,
    active: 'invite',
    body: `
      <section class="hero invite-hero">
        <div class="hero-top">
          <div class="lbl">Invite &amp; earn</div>
          <span class="hero-badge"><i></i> Lifetime Rewards</span>
        </div>
        <div class="big">${fmtINR(joinTotal + orderTotal)}</div>
        <div class="hero-metrics">
          <div class="hm"><span>Friends joined</span><b>${invites.length}</b></div>
          <div class="hm"><span>Joining rewards</span><b>${fmtINR(joinTotal)}</b></div>
          <div class="hm"><span>Order rewards</span><b>${fmtINR(orderTotal)}</b></div>
        </div>
      </section>

      <div class="card">
        <div class="pagehead" style="margin-bottom:6px">
          <h2>Your referral link</h2>
          <span class="pill pill-ok mono">Code: ${esc(user.ref_code)}</span>
        </div>
        <p class="small muted" style="margin:0 0 8px">Share this personal invite link with friends to automatically link them to your account.</p>
        <div id="ilink" class="copybox">${esc(link)}</div>
        <div class="acts">
          <button id="icopy" class="btn btn-primary" type="button" data-text="${esc(link)}" style="flex:1">Copy link</button>
          <a class="btn" href="https://wa.me/?text=${waText}" target="_blank" rel="noopener" style="flex:1">Share on WhatsApp</a>
        </div>
      </div>

      <div class="card">
        <h2 style="margin-bottom:14px">How it works</h2>
        <div class="inv-steps">
          <div class="inv-step">
            <div class="is-num">1</div>
            <div>
              <div class="is-title">Share your unique invite link</div>
              <div class="is-desc">Copy your personal link above or tap Share on WhatsApp to send it directly to friends and groups.</div>
            </div>
          </div>
          <div class="inv-step">
            <div class="is-num">2</div>
            <div>
              <div class="is-title">Friend registers &amp; verifies mobile OTP</div>
              <div class="is-desc">When your friend creates an account using your link or referral code (${esc(user.ref_code)}), their mobile number is verified via OTP.</div>
            </div>
          </div>
          <div class="inv-step">
            <div class="is-num">3</div>
            <div>
              <div class="is-title">Earn ${fmtINR(joinBonus)} instant joining bonus</div>
              <div class="is-desc">As soon as their verification completes, ${fmtINR(joinBonus)} is credited automatically to your available wallet balance.</div>
            </div>
          </div>
          <div class="inv-step">
            <div class="is-num">4</div>
            <div>
              <div class="is-title">Earn ${orderPct}% on every completed order</div>
              <div class="is-desc">Every time your referred friend completes an order, you receive ${orderPct}% of that order amount directly in your wallet with no cap.</div>
            </div>
          </div>
        </div>
        <div class="m-info" style="margin-top:14px">
          <span class="m-info-ico">${ICONS.shield}</span>
          <p>All referral bonuses are credited automatically and appear in your Wallet → Transaction History under the <b>Referral</b> category.</p>
        </div>
      </div>

      <div class="pagehead" style="margin-top:18px">
        <h2>Your invites</h2>
        <span class="pill pill-muted">${invites.length} joined</span>
      </div>
      ${invites.length ? `<div class="card list">${invites.map((iv) => `
        <div class="row">
          <div>
            <div class="title">${esc(iv.name)}</div>
            <div class="meta">Joined ${fmtDay(iv.created_at)}</div>
          </div>
          <div class="right">
            <div class="title amt-in">+${fmtINR(Number(iv.join_bonus_paid) + Number(iv.order_rewards_total))}</div>
            <div class="meta">Join ${fmtINR(iv.join_bonus_paid)} · Orders ${fmtINR(iv.order_rewards_total)}</div>
          </div>
        </div>`).join('')}</div>`
        : `<div class="card empty">${ICONS.invite}<h3>No invites yet</h3><p>Share your referral link above to start earning lifetime rewards.</p></div>`}
    `
  });
}

function profilePage({ settings, user, csrfToken }) {
  const initial = (user.name || 'U').trim().charAt(0).toUpperCase();
  const acctId = 'WP-' + String(user.id).padStart(4, '0');
  const avatarInner = user.avatar_data
    ? `<img id="profAvatarImg" src="${esc(user.avatar_data)}" alt="${esc(user.name)}">`
    : `<span id="profAvatarInitial">${esc(initial)}</span>`;
  return appLayout({
    title: 'Profile',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="card profile-card">
        <div class="profile-head-pro">
          <div class="profile-id">
            <label class="avatar-upload" for="avatarInput" title="Upload profile picture">
              <div class="avatar" id="profAvatar">${avatarInner}</div>
              <span class="avatar-cam">${ICONS.camera}</span>
              <input id="avatarInput" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            </label>
            <div>
              <div class="profile-name-row">
                <h2>${esc(user.name)}</h2>
                <span class="pill pill-ok">● Verified</span>
              </div>
              <div class="muted small">+91 ${esc(user.mobile)}</div>
              <div class="muted small">Member since ${fmtDay(user.created_at)}</div>
            </div>
          </div>
          <div class="profile-side">
            <div class="ps-chip">
              <span>Account ID</span>
              <b class="mono">${esc(acctId)}</b>
            </div>
          </div>
        </div>
        <div id="avatarStatus" class="small muted hidden" style="margin-top:10px"></div>
      </div>

      <div class="stats cols4">
        <div class="stat"><div class="sl">Wallet balance</div><div class="sv">${fmtINR(user.available_balance)}</div></div>
        <div class="stat"><div class="sl">Commission earned</div><div class="sv amt-in">${fmtINR(user.commission_earned)}</div></div>
        <div class="stat"><div class="sl">Total deposits</div><div class="sv">${fmtINR(user.total_deposited)}</div></div>
        <div class="stat"><div class="sl">Total withdrawals</div><div class="sv">${fmtINR(user.total_withdrawn)}</div></div>
      </div>

      <div class="card menu">
        <a class="row" href="/wallet">
          <span class="menu-left"><span class="menu-ico">${ICONS.wallet}</span><span class="title">Wallet</span></span>
          <span class="menu-chev">›</span>
        </a>
        <a class="row" href="/wallet/transactions">
          <span class="menu-left"><span class="menu-ico">${ICONS.orders}</span><span class="title">Transaction history</span></span>
          <span class="menu-chev">›</span>
        </a>
        <a class="row" href="/withdrawals">
          <span class="menu-left"><span class="menu-ico">${ICONS.up}</span><span class="title">Withdrawal history</span></span>
          <span class="menu-chev">›</span>
        </a>
        <a class="row" href="/password">
          <span class="menu-left"><span class="menu-ico">${ICONS.lock}</span><span class="title">Change password</span></span>
          <span class="menu-chev">›</span>
        </a>
        ${user.role === 'admin' ? `<a class="row" href="/admin">
          <span class="menu-left"><span class="menu-ico blue">${ICONS.shield}</span><span class="title" style="color:var(--blue)">Admin panel</span></span>
          <span class="menu-chev">›</span>
        </a>` : ''}
        <a class="row" href="/support" target="_blank" rel="noopener">
          <span class="menu-left"><span class="menu-ico">${ICONS.support}</span><span class="title">Customer support (Telegram)</span></span>
          <span class="menu-chev">›</span>
        </a>
        <a class="row" href="/terms">
          <span class="menu-left"><span class="menu-ico">${ICONS.file}</span><span class="title">Terms &amp; privacy</span></span>
          <span class="menu-chev">›</span>
        </a>
        <form method="post" action="/logout" style="margin:0">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <button class="logout-btn" type="submit">
            <span class="menu-left"><span class="menu-ico red">${ICONS.logout}</span><span>Log out</span></span>
          </button>
        </form>
      </div>
    `
  });
}


function passwordPage({ settings, user, csrfToken, error = '', msg = '' }) {
  return appLayout({
    title: 'Change password',
    settings,
    user,
    csrfToken,
    active: 'profile',
    body: `
      <div class="pagehead"><h1>Change password</h1></div>
      ${msg ? `<div class="alert alert-ok">${esc(msg)}</div>` : ''}
      ${error ? `<div class="alert alert-bad">${esc(error)}</div>` : ''}
      <div class="card">
        <form method="post" action="/password">
          <input type="hidden" name="_csrf" value="${esc(csrfToken)}">
          <div class="field">
            <label for="current">Current password</label>
            <div class="pw">
              <input id="current" name="current" type="password" required>
              <button type="button">Show</button>
            </div>
          </div>
          <div class="field">
            <label for="password">New password</label>
            <div class="pw">
              <input id="password" name="password" type="password" minlength="6" maxlength="72" required>
              <button type="button">Show</button>
            </div>
          </div>
          <div class="field">
            <label for="password2">Confirm new password</label>
            <div class="pw">
              <input id="password2" name="password2" type="password" minlength="6" maxlength="72" required>
              <button type="button">Show</button>
            </div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">UPDATE PASSWORD</button>
        </form>
      </div>
    `
  });
}


module.exports = {
  statusPill,
  loginPage,
  registerPage,
  forgotPage,
  termsPage,
  privacyPage,
  homePage,
  payCheckoutPage,
  depositReturnPage,
  myOrdersPage,
  orderDetailPage,
  walletPage,
  transactionsPage,
  withdrawPage,
  withdrawalsPage,
  invitePage,
  profilePage,
  passwordPage
};
