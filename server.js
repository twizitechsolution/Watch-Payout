'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');

const {
  db,
  nowSec,
  round2,
  hashPassword,
  verifyPassword,
  randomCode,
  formatRefPrefix,
  getSetting,
  getAllSettings,
  setSetting,
  addTimeline,
  addTransaction,
  generateSingleOrder,
  tickOrders,
  approvePayment,
  rejectPayment,
  approveWithdrawal,
  rejectWithdrawal,
  adjustUserWallet,
  settleWatchPayDeposit,
  settleWatchPayPayout
} = require('./src/db');

const watchpay = require('./src/watchpayService');

const userViews = require('./src/views/user');
const adminViews = require('./src/views/admin');

const PORT = Number(process.env.PORT || 3100);
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_COOKIE = 'wp_sid';
const SESSION_TTL = 60 * 60 * 24 * 7; // 7 days

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8'
};

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      const params = new URLSearchParams(data);
      const obj = {};
      for (const [k, v] of params.entries()) obj[k] = v;
      resolve(obj);
    });
    req.on('error', reject);
  });
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function sendPlain(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function sendHTML(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(html);
}

function sendJSON(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function redirect(res, location, extraHeaders = {}) {
  res.writeHead(302, { Location: location, ...extraHeaders });
  res.end();
}

function normalizeMobile(m) {
  const digits = String(m || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  const csrf = crypto.randomBytes(18).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)').run(
    token, userId, csrf, nowSec() + SESSION_TTL
  );
  return { token, csrf };
}

function getAuth(req) {
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE];
  if (!sid) return null;
  const sess = db.prepare(`
    SELECT s.token, s.csrf_token, s.expires_at, u.*
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ?
  `).get(sid, nowSec());
  if (!sess) return null;
  return {
    sessionToken: sess.token,
    csrfToken: sess.csrf_token,
    user: {
      id: sess.id,
      name: sess.name,
      mobile: sess.mobile,
      role: sess.role,
      status: sess.status,
      ref_code: sess.ref_code,
      referred_by: sess.referred_by,
      available_balance: Number(sess.available_balance),
      hold_balance: Number(sess.hold_balance),
      commission_earned: Number(sess.commission_earned),
      total_deposited: Number(sess.total_deposited),
      total_withdrawn: Number(sess.total_withdrawn),
      avatar_data: sess.avatar_data || '',
      created_at: sess.created_at
    }
  };
}

function checkCsrf(req, body, auth) {
  if (!auth) return true;
  const supplied = req.headers['x-csrf-token'] || (body && body._csrf) || '';
  return Boolean(supplied && supplied === auth.csrfToken);
}

function serveStatic(res, pathname) {
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch (_) {}
  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) return false;
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return false;
  const ext = path.extname(fullPath).toLowerCase();
  const isAssetCode = ext === '.css' || ext === '.js';
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': isAssetCode ? 'no-cache, must-revalidate' : 'public, max-age=86400'
  });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

// Pending registration cache (in-memory for simplicity)
const pendingRegs = new Map();

function getBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

async function handleRequest(req, res) {
  const u = new URL(req.url, getBaseUrl(req));
  const pathname = u.pathname;
  const method = req.method;

  // Static files
  if (method === 'GET' && (pathname.startsWith('/assets/') || pathname === '/favicon.ico')) {
    if (serveStatic(res, pathname === '/favicon.ico' ? '/assets/img/logo.svg' : pathname)) return;
    res.writeHead(404); res.end('Not found'); return;
  }

  const settings = getAllSettings();
  const auth = getAuth(req);

  // Public WatchPay Webhooks (NO auth, NO CSRF — strict SHA256 signature verification)
  if (pathname === '/api/webhooks/watchpay/deposit' && method === 'POST') {
    const raw = await readRawBody(req);
    let payload = null;
    try { payload = JSON.parse(raw); } catch (_) { return sendPlain(res, 400, 'invalid json'); }
    const cfg = watchpay.getWatchPayConfig();
    if (!cfg.apiSecret || !watchpay.verifySign(payload, cfg.apiSecret)) {
      return sendPlain(res, 400, 'invalid sign');
    }
    const merchantOid = String(payload.merchant_order_id || '').trim();
    if (merchantOid) {
      try { settleWatchPayDeposit(merchantOid, payload); } catch (err) { console.error('WatchPay deposit webhook error:', err); }
    }
    return sendPlain(res, 200, 'success');
  }

  if (pathname === '/api/webhooks/watchpay/payout' && method === 'POST') {
    const raw = await readRawBody(req);
    let payload = null;
    try { payload = JSON.parse(raw); } catch (_) { return sendPlain(res, 400, 'invalid json'); }
    const cfg = watchpay.getWatchPayConfig();
    if (!cfg.apiSecret || !watchpay.verifySign(payload, cfg.apiSecret)) {
      return sendPlain(res, 400, 'invalid sign');
    }
    const merchantOid = String(payload.merchant_order_id || '').trim();
    if (merchantOid) {
      try { settleWatchPayPayout(merchantOid, payload); } catch (err) { console.error('WatchPay payout webhook error:', err); }
    }
    return sendPlain(res, 200, 'success');
  }

  // Public routes
  if (pathname === '/terms' && method === 'GET') {
    return sendHTML(res, 200, userViews.termsPage({ settings }));
  }
  if (pathname === '/privacy' && method === 'GET') {
    return sendHTML(res, 200, userViews.privacyPage({ settings }));
  }
  if (pathname === '/support' && method === 'GET') {
    return redirect(res, settings.support_url || 'https://t.me/watchpayout_support');
  }

  // Auth pages
  if (pathname === '/login') {
    if (method === 'GET') {
      if (auth) return redirect(res, auth.user.role === 'admin' ? '/admin' : '/');
      return sendHTML(res, 200, userViews.loginPage({ settings, csrfToken: '', msg: u.searchParams.get('msg') || '' }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      const mobile = normalizeMobile(body.mobile);
      const password = body.password || '';
      const row = db.prepare('SELECT * FROM users WHERE mobile = ?').get(mobile);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendHTML(res, 401, userViews.loginPage({ settings, csrfToken: '', error: 'Invalid mobile number or password.', mobile }));
      }
      if (row.status === 'suspended') {
        return sendHTML(res, 403, userViews.loginPage({ settings, csrfToken: '', error: 'Your account has been suspended. Contact support.', mobile }));
      }
      const { token } = createSession(row.id);
      const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL}`;
      return redirect(res, row.role === 'admin' ? '/admin' : '/', { 'Set-Cookie': cookie });
    }
  }

  if (pathname === '/register') {
    if (method === 'GET') {
      const ref = (u.searchParams.get('ref') || '').toUpperCase().trim();
      return sendHTML(res, 200, userViews.registerPage({ settings, csrfToken: '', form: { ref } }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      const mobile = normalizeMobile(body.mobile);
      const password = String(body.password || '');
      const password2 = String(body.password2 || '');
      const ref = String(body.ref || '').trim().toUpperCase();

      if (name.length < 2) return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', error: 'Enter your full name.', form: body }));
      if (!/^\d{10}$/.test(mobile)) return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', error: 'Enter a valid 10-digit mobile number.', form: body }));
      if (password.length < 6) return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', error: 'Password must be at least 6 characters.', form: body }));
      if (password !== password2) return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', error: 'Passwords do not match.', form: body }));
      const exists = db.prepare('SELECT id FROM users WHERE mobile = ?').get(mobile);
      if (exists) return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', error: 'This mobile number is already registered.', form: body }));

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      pendingRegs.set(mobile, { name, mobile, password, ref, otp, expiresAt: nowSec() + 600 });
      db.prepare('INSERT INTO otps (mobile, code, purpose, expires_at) VALUES (?, ?, ?, ?)').run(mobile, otp, 'register', nowSec() + 600);
      return sendHTML(res, 200, userViews.registerPage({ settings, csrfToken: '', otpStep: true, form: { mobile }, demoOtp: otp }));
    }
  }

  if (pathname === '/register/verify' && method === 'POST') {
    const body = await readBody(req);
    const mobile = normalizeMobile(body.mobile);
    const otp = String(body.otp || '').trim();
    const pending = pendingRegs.get(mobile);
    if (!pending || pending.expiresAt < nowSec() || pending.otp !== otp) {
      return sendHTML(res, 400, userViews.registerPage({ settings, csrfToken: '', otpStep: true, form: { mobile }, demoOtp: pending ? pending.otp : '', error: 'Invalid or expired OTP.' }));
    }
    pendingRegs.delete(mobile);
    db.prepare('UPDATE otps SET used = 1 WHERE mobile = ? AND code = ?').run(mobile, otp);

    let referrer = null;
    if (pending.ref) {
      referrer = db.prepare('SELECT * FROM users WHERE ref_code = ?').get(pending.ref);
    }
    let refCode = randomCode(7);
    while (db.prepare('SELECT id FROM users WHERE ref_code = ?').get(refCode)) refCode = randomCode(7);

    const t = nowSec();
    const r = db.prepare(`
      INSERT INTO users (name, mobile, password_hash, role, status, ref_code, referred_by, otp_verified, created_at)
      VALUES (?, ?, ?, 'user', 'active', ?, ?, 1, ?)
    `).run(pending.name, mobile, hashPassword(pending.password), refCode, referrer ? referrer.id : null, t);
    const newUserId = Number(r.lastInsertRowid);

    if (referrer) {
      const bonus = round2(Number(settings.referral_join_bonus || 10));
      db.prepare('INSERT INTO referrals (referrer_id, referred_id, join_bonus_paid, order_rewards_total, created_at) VALUES (?, ?, ?, 0, ?)').run(
        referrer.id, newUserId, bonus, t
      );
      if (bonus > 0) {
        db.prepare('UPDATE users SET available_balance = ROUND(available_balance + ?, 2) WHERE id = ?').run(bonus, referrer.id);
        addTransaction(referrer.id, 'referral', bonus, 'in', `Referral joining bonus for ${pending.name}`, refCode);
      }
    }

    const { token } = createSession(newUserId);
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL}`;
    return redirect(res, '/', { 'Set-Cookie': cookie });
  }

  if (pathname === '/forgot') {
    if (method === 'GET') {
      return sendHTML(res, 200, userViews.forgotPage({ settings, csrfToken: '' }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      const mobile = normalizeMobile(body.mobile);
      const row = db.prepare('SELECT id FROM users WHERE mobile = ?').get(mobile);
      if (!row) return sendHTML(res, 404, userViews.forgotPage({ settings, csrfToken: '', mobile, error: 'Mobile number not found.' }));
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      db.prepare('INSERT INTO otps (mobile, code, purpose, expires_at) VALUES (?, ?, ?, ?)').run(mobile, otp, 'forgot', nowSec() + 600);
      return sendHTML(res, 200, userViews.forgotPage({ settings, csrfToken: '', step: 'reset', mobile, demoOtp: otp }));
    }
  }

  if (pathname === '/forgot/reset' && method === 'POST') {
    const body = await readBody(req);
    const mobile = normalizeMobile(body.mobile);
    const otp = String(body.otp || '').trim();
    const password = String(body.password || '');
    const otpRow = db.prepare('SELECT * FROM otps WHERE mobile = ? AND code = ? AND purpose = ? AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1').get(mobile, otp, 'forgot', nowSec());
    if (!otpRow) return sendHTML(res, 400, userViews.forgotPage({ settings, csrfToken: '', step: 'reset', mobile, error: 'Invalid or expired OTP.' }));
    if (password.length < 6) return sendHTML(res, 400, userViews.forgotPage({ settings, csrfToken: '', step: 'reset', mobile, error: 'Password must be at least 6 characters.' }));
    db.prepare('UPDATE otps SET used = 1 WHERE id = ?').run(otpRow.id);
    db.prepare('UPDATE users SET password_hash = ? WHERE mobile = ?').run(hashPassword(password), mobile);
    return redirect(res, '/login?msg=Password+reset+successfully');
  }

  // Logout
  if (pathname === '/logout' && method === 'POST') {
    if (auth) db.prepare('DELETE FROM sessions WHERE token = ?').run(auth.sessionToken);
    return redirect(res, '/login', { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0` });
  }

  // Dedicated Admin Login & Logout (separate from user /login)
  if (pathname === '/admin/login') {
    if (method === 'GET') {
      if (auth && auth.user.role === 'admin') return redirect(res, '/admin');
      return sendHTML(res, 200, adminViews.adminLoginPage({ settings }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      const mobile = normalizeMobile(body.mobile);
      const password = body.password || '';
      const row = db.prepare('SELECT * FROM users WHERE mobile = ?').get(mobile);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return sendHTML(res, 401, adminViews.adminLoginPage({ settings, error: 'Invalid admin credentials.', mobile }));
      }
      if (row.role !== 'admin') {
        return sendHTML(res, 403, adminViews.adminLoginPage({ settings, error: 'Administrator access required for this console.', mobile }));
      }
      if (row.status === 'suspended') {
        return sendHTML(res, 403, adminViews.adminLoginPage({ settings, error: 'This administrator account is suspended.', mobile }));
      }
      const { token } = createSession(row.id);
      const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL}`;
      return redirect(res, '/admin', { 'Set-Cookie': cookie });
    }
  }

  if (pathname === '/admin/logout' && method === 'POST') {
    if (auth) db.prepare('DELETE FROM sessions WHERE token = ?').run(auth.sessionToken);
    return redirect(res, '/admin/login', { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0` });
  }

  // Require auth for all remaining routes
  if (!auth) {
    if (pathname.startsWith('/api/')) return sendJSON(res, 401, { ok: false, login: true });
    if (pathname.startsWith('/admin')) return redirect(res, '/admin/login');
    return redirect(res, '/login');
  }

  const user = auth.user;
  const csrfToken = auth.csrfToken;

  // JSON APIs
  if (pathname === '/api/orders' && method === 'GET') {
    const t = nowSec();
    const sort = u.searchParams.get('sort') || '';
    let orderBy = 'o.created_at DESC';
    if (sort === 'low') orderBy = 'o.amount ASC';
    if (sort === 'high') orderBy = 'o.amount DESC';

    const rows = db.prepare(`
      SELECT o.*, s.short_label, s.logo, s.color, s.bg_color
      FROM orders o
      LEFT JOIN sources s ON s.id = o.source_id
      WHERE o.status IN ('available', 'reserved') AND o.expires_at > ?
      ORDER BY ${orderBy}
      LIMIT 40
    `).all(t);

    const orders = rows.map((o) => {
      let state = 'available';
      if (o.status === 'reserved') {
        state = o.reserved_by === user.id ? 'mine' : 'taken';
      }
      return {
        no: o.order_no,
        source: o.source_name,
        logo: o.logo || '',
        short_label: o.short_label || o.source_name.slice(0, 2).toUpperCase(),
        color: o.color || '#ffffff',
        bg_color: o.bg_color || '#151b25',
        amount: o.amount,
        commission: o.commission,
        comm_pct: o.comm_pct,
        state,
        demo: false,
        life: o.life_seconds,
        expires_in: Math.max(0, o.expires_at - t),
        res_in: o.reserved_until ? Math.max(0, o.reserved_until - t) : 0
      };
    });
    return sendJSON(res, 200, { ok: true, demo: false, open_count: orders.length, orders });
  }

  if (pathname === '/api/orders/reserve' && method === 'POST') {
    const body = await readBody(req);
    if (!checkCsrf(req, body, auth)) return sendJSON(res, 403, { ok: false, error: 'Invalid CSRF token' });
    const orderNo = String(body.order_no || '').trim();
    const o = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    const t = nowSec();
    if (!o || o.expires_at <= t) return sendJSON(res, 404, { ok: false, error: 'Order expired or unavailable' });
    if (o.status === 'reserved' && o.reserved_by !== user.id && o.reserved_until > t) {
      return sendJSON(res, 409, { ok: false, error: 'Order is already reserved by another user' });
    }
    if (!['available', 'reserved'].includes(o.status)) {
      return sendJSON(res, 409, { ok: false, error: 'Order is no longer available' });
    }
    const timeout = Math.max(30, Number(settings.reserve_timeout_sec || 180));
    const resUntil = t + timeout;
    db.prepare(`UPDATE orders SET status = 'reserved', reserved_by = ?, reserved_until = ? WHERE id = ?`).run(user.id, resUntil, o.id);
    if (o.status !== 'reserved') addTimeline(o.id, 'Reserved', `Reserved by ${user.name}`);
    return sendJSON(res, 200, { ok: true, order_no: o.order_no, res_in: timeout });
  }

  if (pathname === '/api/orders/release' && method === 'POST') {
    const body = await readBody(req);
    if (!checkCsrf(req, body, auth)) return sendJSON(res, 403, { ok: false, error: 'Invalid CSRF token' });
    const orderNo = String(body.order_no || '').trim();
    const o = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    const t = nowSec();
    if (o && o.status === 'reserved' && o.reserved_by === user.id) {
      const nextStatus = o.expires_at > t ? 'available' : 'expired';
      db.prepare('UPDATE orders SET status = ?, reserved_by = NULL, reserved_until = NULL WHERE id = ?').run(nextStatus, o.id);
      addTimeline(o.id, 'Released', 'Reservation cancelled by user');
    }
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/orders/') && method === 'GET') {
    const orderNo = decodeURIComponent(pathname.slice('/api/orders/'.length));
    const o = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    const t = nowSec();
    if (!o) return sendJSON(res, 404, { ok: false, error: 'Order not found' });
    return sendJSON(res, 200, {
      ok: true,
      fulfillment_mode: settings.fulfillment_mode,
      order: {
        no: o.order_no,
        source: o.source_name,
        amount: o.amount,
        commission: o.commission,
        comm_pct: o.comm_pct,
        demo: o.demo === 1,
        res_in: o.reserved_until ? Math.max(0, o.reserved_until - t) : Number(settings.reserve_timeout_sec || 180)
      }
    });
  }

  // User App Pages
  if (pathname === '/' && method === 'GET') {
    return sendHTML(res, 200, userViews.homePage({ settings, user, csrfToken }));
  }

  if (pathname === '/pay/start' && method === 'POST') {
    const body = await readBody(req);
    if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
    const orderNo = String(body.order_no || '').trim();
    const o = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    if (!o) return redirect(res, '/');
    if (o.status === 'processing' && o.reserved_by === user.id) {
      const existing = db.prepare('SELECT pay_ref, pay_url, status FROM order_payments WHERE order_id = ? ORDER BY id DESC LIMIT 1').get(o.id);
      if (existing) {
        if (existing.status === 'pending' && existing.pay_url) return redirect(res, existing.pay_url);
        return redirect(res, `/pay/${existing.pay_ref}`);
      }
    }
    const payRef = formatRefPrefix('PAY');
    const merchantOrderId = `DEP_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const t = nowSec();
    const wpCfg = watchpay.getWatchPayConfig();

    db.prepare(`UPDATE orders SET status = 'processing', reserved_by = ?, reserved_until = NULL WHERE id = ?`).run(user.id, o.id);
    db.prepare(`
      INSERT INTO order_payments (pay_ref, merchant_order_id, gateway, currency, order_id, order_no, user_id, amount, status, payment_note, created_at, updated_at)
      VALUES (?, ?, ?, 'INR', ?, ?, ?, ?, 'pending', 'Awaiting payment confirmation', ?, ?)
    `).run(payRef, merchantOrderId, wpCfg.enabled ? 'watchpay' : 'manual', o.id, o.order_no, user.id, o.amount, t, t);
    addTimeline(o.id, 'Processing', `Payment started: ${merchantOrderId}`);

    if (wpCfg.enabled) {
      try {
        const base = getBaseUrl(req);
        const wpRes = await watchpay.createDeposit({
          merchant_order_id: merchantOrderId,
          amount: o.amount,
          user_name: user.name || `user_${user.id}`,
          notify_url: `${base}/api/webhooks/watchpay/deposit`,
          redirect_url: `${base}/deposit/return?order=${encodeURIComponent(merchantOrderId)}`,
          currency: 'INR',
          ext: o.order_no
        });
        const platformOid = wpRes.order_id || wpRes.platform_order_id || '';
        const payUrl = wpRes.pay_url || '';
        db.prepare('UPDATE order_payments SET platform_order_id = ?, pay_url = ?, payment_note = ?, updated_at = ? WHERE pay_ref = ?').run(
          platformOid || null, payUrl || null, 'Redirected to WatchPay gateway', nowSec(), payRef
        );
        if (payUrl) return redirect(res, payUrl);
      } catch (err) {
        console.error('WatchPay createDeposit error:', err.message);
        db.prepare('UPDATE order_payments SET payment_note = ?, updated_at = ? WHERE pay_ref = ?').run(
          `Gateway error: ${err.message}`, nowSec(), payRef
        );
        return redirect(res, `/pay/${payRef}?err=${encodeURIComponent(err.message)}`);
      }
    }

    return redirect(res, `/pay/${payRef}`);
  }

  // Return URL from WatchPay — never blindly fakes success!
  if (pathname === '/deposit/return' && method === 'GET') {
    const merchantOid = String(u.searchParams.get('order') || '').trim();
    let payment = merchantOid
      ? db.prepare('SELECT * FROM order_payments WHERE merchant_order_id = ?').get(merchantOid)
      : null;
    let note = '';

    if (payment && payment.status === 'pending' && payment.gateway === 'watchpay') {
      const wpCfg = watchpay.getWatchPayConfig();
      if (wpCfg.enabled) {
        try {
          const qRes = await watchpay.queryDeposit(merchantOid, 5000);
          const qStatus = String(qRes.status || '').toUpperCase();
          if (['SUCCESS', 'PARTIAL', 'FAILED'].includes(qStatus)) {
            settleWatchPayDeposit(merchantOid, qRes);
            payment = db.prepare('SELECT * FROM order_payments WHERE id = ?').get(payment.id);
          }
        } catch (err) {
          note = 'Still awaiting live confirmation from WatchPay. Please refresh in a moment.';
        }
      }
    }
    const order = payment ? db.prepare('SELECT * FROM orders WHERE id = ?').get(payment.order_id) : null;
    const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) || user;
    return sendHTML(res, 200, userViews.depositReturnPage({
      settings, user: freshUser, csrfToken, payment, order, note
    }));
  }

  const payConfirmMatch = pathname.match(/^\/pay\/([^/]+)\/confirm$/);
  if (payConfirmMatch && method === 'POST') {
    const body = await readBody(req);
    if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
    const payRef = decodeURIComponent(payConfirmMatch[1]);
    const pay = db.prepare('SELECT * FROM order_payments WHERE pay_ref = ? AND user_id = ?').get(payRef, user.id);
    if (!pay) return redirect(res, '/orders');
    const utr = String(body.utr_ref || '').trim();
    db.prepare('UPDATE order_payments SET utr_ref = ?, payment_note = ?, updated_at = ? WHERE id = ?').run(
      utr || null,
      settings.fulfillment_mode === 'auto' ? 'Auto-verification queued' : 'Submitted by user · awaiting admin approval',
      nowSec(),
      pay.id
    );
    if (utr && pay.gateway === 'watchpay' && pay.merchant_order_id && watchpay.getWatchPayConfig().enabled) {
      try { await watchpay.bindUtr(pay.merchant_order_id, utr); } catch (_) {}
    }
    addTimeline(pay.order_id, 'Payment submitted', utr ? `UTR submitted: ${utr}` : 'User confirmed payment');
    if (settings.fulfillment_mode === 'auto' && Number(settings.auto_fulfill_sec || 15) <= 5) {
      try { approvePayment(pay.id, 'Auto-verified'); } catch (_) {}
    }
    return redirect(res, `/orders/${pay.order_no}`);
  }

  const payMatch = pathname.match(/^\/pay\/([^/]+)$/);
  if (payMatch && method === 'GET') {
    const payRef = decodeURIComponent(payMatch[1]);
    const payment = db.prepare('SELECT * FROM order_payments WHERE pay_ref = ? AND user_id = ?').get(payRef, user.id);
    if (!payment) return redirect(res, '/orders');
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(payment.order_id);
    return sendHTML(res, 200, userViews.payCheckoutPage({
      settings, user, csrfToken, order, payment, error: u.searchParams.get('err') || ''
    }));
  }

  if (pathname === '/orders' && method === 'GET') {
    const filter = u.searchParams.get('s') || 'all';
    const q = String(u.searchParams.get('q') || '').trim();
    const allRows = db.prepare('SELECT status FROM orders WHERE reserved_by = ?').all(user.id);
    const counts = { all: allRows.length, success: 0, pending: 0, failed: 0 };
    for (const r of allRows) {
      if (r.status === 'success') counts.success++;
      else if (r.status === 'reserved' || r.status === 'processing') counts.pending++;
      else if (r.status === 'failed' || r.status === 'expired') counts.failed++;
    }
    let where = 'o.reserved_by = ?';
    const params = [user.id];
    if (filter === 'success') where += " AND o.status = 'success'";
    else if (filter === 'pending') where += " AND o.status IN ('reserved', 'processing')";
    else if (filter === 'failed') where += " AND o.status IN ('failed', 'expired')";
    if (q) {
      where += ' AND (o.order_no LIKE ? OR o.source_name LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    const orders = db.prepare(`
      SELECT o.*, s.logo
      FROM orders o
      LEFT JOIN sources s ON s.id = o.source_id
      WHERE ${where}
      ORDER BY o.created_at DESC
      LIMIT 100
    `).all(...params);
    return sendHTML(res, 200, userViews.myOrdersPage({ settings, user, csrfToken, orders, filter, q, counts }));
  }

  const orderDetailMatch = pathname.match(/^\/orders\/([^/]+)$/);
  if (orderDetailMatch && method === 'GET') {
    const orderNo = decodeURIComponent(orderDetailMatch[1]);
    const order = db.prepare('SELECT * FROM orders WHERE order_no = ? AND (reserved_by = ? OR ? = \'admin\')').get(orderNo, user.id, user.role);
    if (!order) return redirect(res, '/orders');
    const payments = db.prepare('SELECT * FROM order_payments WHERE order_id = ? ORDER BY id DESC').all(order.id);
    const timeline = db.prepare('SELECT * FROM order_timeline WHERE order_id = ? ORDER BY id ASC').all(order.id);
    return sendHTML(res, 200, userViews.orderDetailPage({ settings, user, csrfToken, order, payments, timeline }));
  }

  if (pathname === '/wallet' && method === 'GET') {
    const transactions = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 10').all(user.id);
    return sendHTML(res, 200, userViews.walletPage({ settings, user, csrfToken, transactions }));
  }

  if (pathname === '/wallet/transactions' && method === 'GET') {
    const filter = u.searchParams.get('type') || 'all';
    const valid = ['deposit', 'commission', 'withdrawal', 'refund', 'adjustment', 'referral'];
    const transactions = valid.includes(filter)
      ? db.prepare('SELECT * FROM transactions WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 150').all(user.id, filter)
      : db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 150').all(user.id);
    return sendHTML(res, 200, userViews.transactionsPage({ settings, user, csrfToken, transactions, filter }));
  }

  if (pathname === '/withdraw') {
    if (method === 'GET') {
      return sendHTML(res, 200, userViews.withdrawPage({
        settings, user, csrfToken, idemKey: crypto.randomBytes(12).toString('hex')
      }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const idemKey = String(body.idem || '').trim();
      const amount = round2(Number(body.amount || 0));
      const minW = Number(settings.min_withdraw || 200);
      const maxW = Number(settings.max_withdraw || 50000);
      const methodType = body.method === 'bank' ? 'bank' : 'upi';

      if (idemKey && db.prepare('SELECT id FROM withdrawals WHERE idem_key = ?').get(idemKey)) {
        return redirect(res, '/withdrawals');
      }
      if (!(amount >= minW && amount <= maxW)) {
        return sendHTML(res, 400, userViews.withdrawPage({ settings, user, csrfToken, idemKey: crypto.randomBytes(12).toString('hex'), error: `Amount must be between ₹${minW} and ₹${maxW}.` }));
      }
      if (user.available_balance < amount) {
        return sendHTML(res, 400, userViews.withdrawPage({ settings, user, csrfToken, idemKey: crypto.randomBytes(12).toString('hex'), error: 'Insufficient available balance.' }));
      }

      const wdRef = formatRefPrefix('WD');
      const merchantOrderId = `WD_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const t = nowSec();
      const wpCfg = watchpay.getWatchPayConfig();
      const useWpPayout = wpCfg.payoutEnabled && methodType === 'bank';
      let wdId = null;
      db.exec('BEGIN');
      try {
        db.prepare(`
          UPDATE users
          SET available_balance = ROUND(available_balance - ?, 2),
              hold_balance = ROUND(hold_balance + ?, 2)
          WHERE id = ?
        `).run(amount, amount, user.id);
        const wRes = db.prepare(`
          INSERT INTO withdrawals (wd_ref, merchant_order_id, gateway, user_id, method, upi_id, holder, bank_name, account_no, ifsc, amount, status, idem_key, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          wdRef, merchantOrderId, useWpPayout ? 'watchpay' : 'manual', user.id, methodType,
          methodType === 'upi' ? String(body.upi_id || '').trim() : null,
          methodType === 'bank' ? String(body.holder || '').trim() : null,
          methodType === 'bank' ? String(body.bank || '').trim() : null,
          methodType === 'bank' ? String(body.account || '').trim() : null,
          methodType === 'bank' ? String(body.ifsc || '').trim().toUpperCase() : null,
          amount, useWpPayout ? 'processing' : 'pending', idemKey || wdRef, t, t
        );
        wdId = Number(wRes.lastInsertRowid);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        return sendHTML(res, 500, userViews.withdrawPage({ settings, user, csrfToken, idemKey: crypto.randomBytes(12).toString('hex'), error: 'Could not submit withdrawal request.' }));
      }

      if (useWpPayout && wdId) {
        try {
          const base = getBaseUrl(req);
          const pRes = await watchpay.createPayout({
            merchant_order_id: merchantOrderId,
            amount,
            account_name: String(body.holder || '').trim(),
            account_number: String(body.account || '').trim(),
            ifsc_code: String(body.ifsc || '').trim().toUpperCase(),
            notify_url: `${base}/api/webhooks/watchpay/payout`,
            currency: 'INR',
            ext: wdRef
          });
          db.prepare('UPDATE withdrawals SET platform_order_id = ?, admin_note = ?, updated_at = ? WHERE id = ?').run(
            pRes.order_id || pRes.platform_order_id || null, 'Submitted to WatchPay payout gateway', nowSec(), wdId
          );
        } catch (err) {
          console.error('WatchPay createPayout error:', err.message);
          try {
            rejectWithdrawal(wdId, `WatchPay payout failed: ${err.message}`);
          } catch (_) {}
          const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) || user;
          return sendHTML(res, 502, userViews.withdrawPage({
            settings, user: freshUser, csrfToken,
            idemKey: crypto.randomBytes(12).toString('hex'),
            error: `Payout gateway rejected request (${err.message}). Your amount has been refunded to your wallet.`
          }));
        }
      }
      return redirect(res, '/withdrawals');
    }
  }

  if (pathname === '/withdrawals' && method === 'GET') {
    const withdrawals = db.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(user.id);
    return sendHTML(res, 200, userViews.withdrawalsPage({ settings, user, csrfToken, withdrawals }));
  }

  if (pathname === '/invite' && method === 'GET') {
    const invites = db.prepare(`
      SELECT r.*, u.name, u.created_at
      FROM referrals r JOIN users u ON u.id = r.referred_id
      WHERE r.referrer_id = ?
      ORDER BY r.id DESC
    `).all(user.id);
    let joinTotal = 0;
    let orderTotal = 0;
    for (const iv of invites) {
      joinTotal += Number(iv.join_bonus_paid || 0);
      orderTotal += Number(iv.order_rewards_total || 0);
    }
    return sendHTML(res, 200, userViews.invitePage({
      settings, user, csrfToken, baseUrl: getBaseUrl(req), invites, joinTotal: round2(joinTotal), orderTotal: round2(orderTotal)
    }));
  }

  if (pathname === '/profile' && method === 'GET') {
    return sendHTML(res, 200, userViews.profilePage({ settings, user, csrfToken }));
  }

  if (pathname === '/profile/avatar' && method === 'POST') {
    const body = await readBody(req);
    if (!checkCsrf(req, body, auth)) return sendJSON(res, 403, { ok: false, error: 'Invalid CSRF token' });
    const dataUrl = String(body.avatar_data || '').trim();
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
      return sendJSON(res, 400, { ok: false, error: 'Invalid image format' });
    }
    if (dataUrl.length > 450000) {
      return sendJSON(res, 400, { ok: false, error: 'Image too large. Please pick a smaller photo.' });
    }
    db.prepare('UPDATE users SET avatar_data = ? WHERE id = ?').run(dataUrl, user.id);
    return sendJSON(res, 200, { ok: true, avatar_data: dataUrl });
  }

  if (pathname === '/password') {
    if (method === 'GET') {
      return sendHTML(res, 200, userViews.passwordPage({ settings, user, csrfToken }));
    }
    if (method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const full = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!verifyPassword(body.current || '', full.password_hash)) {
        return sendHTML(res, 400, userViews.passwordPage({ settings, user, csrfToken, error: 'Current password is incorrect.' }));
      }
      const p1 = String(body.password || '');
      const p2 = String(body.password2 || '');
      if (p1.length < 6) return sendHTML(res, 400, userViews.passwordPage({ settings, user, csrfToken, error: 'New password must be at least 6 characters.' }));
      if (p1 !== p2) return sendHTML(res, 400, userViews.passwordPage({ settings, user, csrfToken, error: 'New passwords do not match.' }));
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(p1), user.id);
      return sendHTML(res, 200, userViews.passwordPage({ settings, user, csrfToken, msg: 'Password updated successfully.' }));
    }
  }

  // ======================= ADMIN PANEL =======================
  if (pathname.startsWith('/admin')) {
    if (user.role !== 'admin') {
      return sendHTML(res, 403, userViews.homePage({ settings, user, csrfToken }));
    }

    if (pathname === '/admin' && method === 'GET') {
      const t = nowSec();
      const dayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
      const stats = {
        users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
        activeUsers: db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").get().c,
        openOrders: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status IN ('available', 'reserved') AND expires_at > ?").get(t).c,
        processingOrders: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'processing'").get().c,
        completedOrders: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'success'").get().c,
        pendingPayments: db.prepare("SELECT COUNT(*) AS c FROM order_payments WHERE status = 'pending'").get().c,
        pendingPaymentsAmt: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM order_payments WHERE status = 'pending'").get().s,
        pendingWithdraws: db.prepare("SELECT COUNT(*) AS c FROM withdrawals WHERE status = 'pending'").get().c,
        pendingWithdrawsAmt: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM withdrawals WHERE status = 'pending'").get().s,
        totalDeposited: db.prepare('SELECT COALESCE(SUM(total_deposited), 0) AS s FROM users').get().s,
        totalCommission: db.prepare('SELECT COALESCE(SUM(commission_earned), 0) AS s FROM users').get().s,
        totalWithdrawn: db.prepare('SELECT COALESCE(SUM(total_withdrawn), 0) AS s FROM users').get().s,
        totalReferrals: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'referral'").get().s,
        todayDeposited: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'deposit' AND created_at >= ?").get(dayStart).s,
        todayCommission: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'commission' AND created_at >= ?").get(dayStart).s,
        todayWithdrawn: db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE type = 'withdrawal' AND created_at >= ?").get(dayStart).s
      };
      const recentPayments = db.prepare(`
        SELECT p.*, u.name AS user_name
        FROM order_payments p JOIN users u ON u.id = p.user_id
        WHERE p.status = 'pending' ORDER BY p.id DESC LIMIT 6
      `).all();
      const recentWithdrawals = db.prepare(`
        SELECT w.*, u.name AS user_name
        FROM withdrawals w JOIN users u ON u.id = w.user_id
        WHERE w.status = 'pending' ORDER BY w.id DESC LIMIT 6
      `).all();
      return sendHTML(res, 200, adminViews.adminDashboard({ settings, user, csrfToken, stats, recentPayments, recentWithdrawals }));
    }

    if (pathname === '/admin/reports' && method === 'GET') {
      const totalDeposited = db.prepare('SELECT COALESCE(SUM(total_deposited), 0) AS s FROM users').get().s;
      const totalWithdrawn = db.prepare('SELECT COALESCE(SUM(total_withdrawn), 0) AS s FROM users').get().s;
      const totalCommission = db.prepare('SELECT COALESCE(SUM(commission_earned), 0) AS s FROM users').get().s;
      const successOrders = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'success'").get().c;
      const failedOrders = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status IN ('failed', 'expired')").get().c;
      const avgOrder = db.prepare("SELECT COALESCE(AVG(amount), 0) AS a FROM orders WHERE status = 'success'").get().a;
      const totalAttempts = successOrders + failedOrders;
      const summary = {
        totalDeposited,
        netFlow: round2(totalDeposited - totalWithdrawn),
        totalCommission,
        successOrders,
        failedOrders,
        avgOrder: round2(avgOrder),
        successRate: totalAttempts > 0 ? Math.round((successOrders / totalAttempts) * 100) : 0
      };
      const bySource = db.prepare(`
        SELECT s.name, s.logo,
               COUNT(o.id) AS total_orders,
               SUM(CASE WHEN o.status = 'success' THEN 1 ELSE 0 END) AS completed_orders,
               COALESCE(SUM(CASE WHEN o.status = 'success' THEN o.amount ELSE 0 END), 0) AS volume,
               COALESCE(SUM(CASE WHEN o.status = 'success' THEN o.commission ELSE 0 END), 0) AS comm_paid
        FROM sources s
        LEFT JOIN orders o ON o.source_id = s.id
        GROUP BY s.id
        ORDER BY volume DESC, total_orders DESC
      `).all();
      const daily = db.prepare(`
        SELECT date(created_at, 'unixepoch', 'localtime') AS day,
               COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount ELSE 0 END), 0) AS deposits,
               COALESCE(SUM(CASE WHEN type = 'commission' THEN amount ELSE 0 END), 0) AS commissions,
               COALESCE(SUM(CASE WHEN type = 'withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals,
               COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS refunds,
               COALESCE(SUM(CASE WHEN type = 'referral' THEN amount ELSE 0 END), 0) AS referrals
        FROM transactions
        GROUP BY day
        ORDER BY day DESC
        LIMIT 14
      `).all();
      const recentTx = db.prepare(`
        SELECT t.*, u.name AS user_name, u.mobile AS user_mobile
        FROM transactions t JOIN users u ON u.id = t.user_id
        ORDER BY t.id DESC LIMIT 30
      `).all();
      return sendHTML(res, 200, adminViews.adminReportsPage({ settings, user, csrfToken, summary, bySource, daily, recentTx }));
    }

    if (pathname === '/admin/reports/export' && method === 'GET') {
      const type = String(u.searchParams.get('type') || 'transactions');
      const csvEsc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      let rows = [];
      let headers = [];
      if (type === 'users') {
        headers = ['id', 'name', 'mobile', 'role', 'status', 'ref_code', 'available_balance', 'hold_balance', 'commission_earned', 'total_deposited', 'total_withdrawn'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM users ORDER BY id DESC`).all();
      } else if (type === 'payments') {
        headers = ['pay_ref', 'merchant_order_id', 'platform_order_id', 'gateway', 'order_no', 'amount', 'actual_amount', 'status', 'utr_ref', 'created_at'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM order_payments ORDER BY id DESC`).all();
      } else if (type === 'withdrawals') {
        headers = ['wd_ref', 'merchant_order_id', 'platform_order_id', 'gateway', 'method', 'amount', 'status', 'utr', 'fail_reason', 'created_at'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM withdrawals ORDER BY id DESC`).all();
      } else {
        headers = ['id', 'user_id', 'type', 'direction', 'amount', 'balance_after', 'ref_id', 'description', 'created_at'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM transactions ORDER BY id DESC LIMIT 1000`).all();
      }
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEsc(r[h])).join(','))].join('\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="watchpayout-${type}.csv"`
      });
      return res.end(csv);
    }

    if (pathname === '/admin/orders' && method === 'GET') {
      const filter = u.searchParams.get('s') || 'all';
      const valid = ['available', 'reserved', 'processing', 'success', 'failed', 'expired'];
      const orders = valid.includes(filter)
        ? db.prepare(`
            SELECT o.*, u.name AS user_name, u.mobile AS user_mobile,
                   (SELECT id FROM order_payments p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS payment_id
            FROM orders o LEFT JOIN users u ON u.id = o.reserved_by
            WHERE o.status = ? ORDER BY o.id DESC LIMIT 100
          `).all(filter)
        : db.prepare(`
            SELECT o.*, u.name AS user_name, u.mobile AS user_mobile,
                   (SELECT id FROM order_payments p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS payment_id
            FROM orders o LEFT JOIN users u ON u.id = o.reserved_by
            ORDER BY o.id DESC LIMIT 100
          `).all();
      const sources = db.prepare('SELECT * FROM sources ORDER BY name ASC').all();
      return sendHTML(res, 200, adminViews.adminOrdersPage({
        settings, user, csrfToken, orders, sources, filter,
        msg: u.searchParams.get('msg') || '', error: u.searchParams.get('err') || ''
      }));
    }

    if (pathname === '/admin/orders/generate' && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const count = Math.max(1, Math.min(30, Number(body.count || 10)));
      for (let i = 0; i < count; i++) generateSingleOrder({ initialAgeSec: 0 });
      return redirect(res, `/admin/orders?msg=Generated+${count}+orders`);
    }

    if (pathname === '/admin/orders/create' && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      generateSingleOrder({
        sourceId: Number(body.source_id),
        amount: Number(body.amount),
        commPct: Number(body.comm_pct),
        lifeSeconds: Number(body.life_seconds || 300),
        demo: body.demo === '1',
        autoGenerated: false
      });
      return redirect(res, '/admin/orders?msg=Manual+order+created');
    }

    const delOrderMatch = pathname.match(/^\/admin\/orders\/(\d+)\/delete$/);
    if (delOrderMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      db.prepare('DELETE FROM orders WHERE id = ?').run(Number(delOrderMatch[1]));
      return redirect(res, '/admin/orders?msg=Order+deleted');
    }

    if (pathname === '/admin/payments' && method === 'GET') {
      const filter = u.searchParams.get('s') || 'all';
      const valid = ['pending', 'success', 'failed'];
      const payments = valid.includes(filter)
        ? db.prepare(`
            SELECT p.*, o.source_name, o.commission, u.name AS user_name, u.mobile AS user_mobile
            FROM order_payments p JOIN orders o ON o.id = p.order_id JOIN users u ON u.id = p.user_id
            WHERE p.status = ? ORDER BY p.id DESC LIMIT 120
          `).all(filter)
        : db.prepare(`
            SELECT p.*, o.source_name, o.commission, u.name AS user_name, u.mobile AS user_mobile
            FROM order_payments p JOIN orders o ON o.id = p.order_id JOIN users u ON u.id = p.user_id
            ORDER BY p.id DESC LIMIT 120
          `).all();
      return sendHTML(res, 200, adminViews.adminPaymentsPage({
        settings, user, csrfToken, payments, filter,
        msg: u.searchParams.get('msg') || '', error: u.searchParams.get('err') || ''
      }));
    }

    const payActMatch = pathname.match(/^\/admin\/payments\/(\d+)\/(approve|reject)$/);
    if (payActMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const pid = Number(payActMatch[1]);
      try {
        if (payActMatch[2] === 'approve') {
          approvePayment(pid, 'Verified & credited by admin');
          return redirect(res, '/admin/payments?msg=Payment+approved+and+wallet+credited');
        }
        rejectPayment(pid, 'Rejected by admin');
        return redirect(res, '/admin/payments?msg=Payment+marked+failed');
      } catch (err) {
        return redirect(res, `/admin/payments?err=${encodeURIComponent(err.message)}`);
      }
    }

    if (pathname === '/admin/withdrawals' && method === 'GET') {
      const filter = u.searchParams.get('s') || 'all';
      const valid = ['pending', 'approved', 'rejected'];
      const withdrawals = valid.includes(filter)
        ? db.prepare(`
            SELECT w.*, u.name AS user_name, u.mobile AS user_mobile
            FROM withdrawals w JOIN users u ON u.id = w.user_id
            WHERE w.status = ? ORDER BY w.id DESC LIMIT 120
          `).all(filter)
        : db.prepare(`
            SELECT w.*, u.name AS user_name, u.mobile AS user_mobile
            FROM withdrawals w JOIN users u ON u.id = w.user_id
            ORDER BY w.id DESC LIMIT 120
          `).all();
      return sendHTML(res, 200, adminViews.adminWithdrawalsPage({
        settings, user, csrfToken, withdrawals, filter,
        msg: u.searchParams.get('msg') || '', error: u.searchParams.get('err') || ''
      }));
    }

    const wdActMatch = pathname.match(/^\/admin\/withdrawals\/(\d+)\/(approve|reject)$/);
    if (wdActMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const wid = Number(wdActMatch[1]);
      try {
        if (wdActMatch[2] === 'approve') {
          approveWithdrawal(wid, 'Paid by admin');
          return redirect(res, '/admin/withdrawals?msg=Withdrawal+approved');
        }
        rejectWithdrawal(wid, 'Rejected by admin — refunded');
        return redirect(res, '/admin/withdrawals?msg=Withdrawal+rejected+and+refunded+to+wallet');
      } catch (err) {
        return redirect(res, `/admin/withdrawals?err=${encodeURIComponent(err.message)}`);
      }
    }

    if (pathname === '/admin/users' && method === 'GET') {
      const q = String(u.searchParams.get('q') || '').trim();
      const users = q
        ? db.prepare('SELECT * FROM users WHERE name LIKE ? OR mobile LIKE ? ORDER BY id DESC LIMIT 100').all(`%${q}%`, `%${q}%`)
        : db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT 100').all();
      return sendHTML(res, 200, adminViews.adminUsersPage({
        settings, user, csrfToken, users, q,
        msg: u.searchParams.get('msg') || '', error: u.searchParams.get('err') || ''
      }));
    }

    const userAdjMatch = pathname.match(/^\/admin\/users\/(\d+)\/adjust$/);
    if (userAdjMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      try {
        adjustUserWallet(Number(userAdjMatch[1]), body.direction === 'out' ? 'out' : 'in', Number(body.amount), 'Admin manual wallet adjustment');
        return redirect(res, '/admin/users?msg=Wallet+adjusted');
      } catch (err) {
        return redirect(res, `/admin/users?err=${encodeURIComponent(err.message)}`);
      }
    }

    const userToggleMatch = pathname.match(/^\/admin\/users\/(\d+)\/toggle-status$/);
    if (userToggleMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const uid = Number(userToggleMatch[1]);
      const target = db.prepare('SELECT status, role FROM users WHERE id = ?').get(uid);
      if (target && target.role !== 'admin') {
        const next = target.status === 'active' ? 'suspended' : 'active';
        db.prepare('UPDATE users SET status = ? WHERE id = ?').run(next, uid);
      }
      return redirect(res, '/admin/users?msg=User+status+updated');
    }

    if (pathname === '/admin/sources' && method === 'GET') {
      const sources = db.prepare('SELECT * FROM sources ORDER BY id ASC').all();
      return sendHTML(res, 200, adminViews.adminSourcesPage({
        settings, user, csrfToken, sources,
        msg: u.searchParams.get('msg') || '', error: u.searchParams.get('err') || ''
      }));
    }

    if (pathname === '/admin/sources/create' && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const name = String(body.name || '').trim();
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      try {
        db.prepare(`
          INSERT INTO sources (name, slug, short_label, color, bg_color, min_amount, max_amount, min_comm_pct, max_comm_pct, active)
          VALUES (?, ?, ?, '#ffffff', ?, ?, ?, ?, ?, 1)
        `).run(name, slug, String(body.short_label || name.slice(0, 2)).toUpperCase(), body.bg_color || '#152036', Number(body.min_amount), Number(body.max_amount), Number(body.min_comm_pct), Number(body.max_comm_pct));
        return redirect(res, '/admin/sources?msg=Source+added');
      } catch (err) {
        return redirect(res, `/admin/sources?err=${encodeURIComponent(err.message)}`);
      }
    }

    const srcToggleMatch = pathname.match(/^\/admin\/sources\/(\d+)\/toggle$/);
    if (srcToggleMatch && method === 'POST') {
      const body = await readBody(req);
      if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
      const sid = Number(srcToggleMatch[1]);
      db.prepare('UPDATE sources SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?').run(sid);
      return redirect(res, '/admin/sources?msg=Source+updated');
    }

    if (pathname === '/admin/settings') {
      if (method === 'GET') {
        return sendHTML(res, 200, adminViews.adminSettingsPage({
          settings, user, csrfToken, msg: u.searchParams.get('msg') || '', baseUrl: getBaseUrl(req)
        }));
      }
      if (method === 'POST') {
        const body = await readBody(req);
        if (!checkCsrf(req, body, auth)) return sendHTML(res, 403, 'Invalid CSRF token');
        setSetting('demo_mode', body.demo_mode === '1' ? '1' : '0');
        setSetting('auto_generate_orders', body.auto_generate_orders === '1' ? '1' : '0');
        setSetting('watchpay_enabled', body.watchpay_enabled === '1' ? '1' : '0');
        setSetting('watchpay_payout_enabled', body.watchpay_payout_enabled === '1' ? '1' : '0');
        if (body.watchpay_base_url !== undefined) {
          setSetting('watchpay_base_url', String(body.watchpay_base_url).trim().replace(/\/+$/, '') || 'https://watchpay.cc');
        }
        if (body.watchpay_api_key !== undefined) {
          setSetting('watchpay_api_key', String(body.watchpay_api_key).trim());
        }
        // Only overwrite secret if admin entered a non-empty new value
        if (body.watchpay_api_secret && String(body.watchpay_api_secret).trim()) {
          setSetting('watchpay_api_secret', String(body.watchpay_api_secret).trim());
        }
        const keys = [
          'target_open_orders', 'order_lifetime_sec', 'reserve_timeout_sec',
          'fulfillment_mode', 'auto_fulfill_sec', 'min_withdraw', 'max_withdraw',
          'referral_join_bonus', 'referral_order_pct', 'site_name', 'tagline',
          'support_url', 'merchant_upi', 'terms_text', 'privacy_text'
        ];
        for (const k of keys) {
          if (body[k] !== undefined) setSetting(k, String(body[k]).trim());
        }
        return redirect(res, '/admin/settings?msg=Settings+saved');
      }
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 Not found');
}

// Background order generator & expiration tick every 4 seconds for smooth rotation
setInterval(() => {
  try { tickOrders(); } catch (err) { console.error('tickOrders error:', err); }
}, 4000);

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('Request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal server error');
    }
  });
});

const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`Watch Payout running at http://${HOST}:${PORT}`);
  console.log(`Admin Panel: http://${HOST}:${PORT}/admin`);
});
