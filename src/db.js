'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, '..', 'watchpayout.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function randomCode(len = 7) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function formatRefPrefix(prefix) {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${prefix}${yy}${mm}${dd}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      ref_code TEXT NOT NULL UNIQUE,
      referred_by INTEGER,
      available_balance REAL NOT NULL DEFAULT 0,
      hold_balance REAL NOT NULL DEFAULT 0,
      commission_earned REAL NOT NULL DEFAULT 0,
      total_deposited REAL NOT NULL DEFAULT 0,
      total_withdrawn REAL NOT NULL DEFAULT 0,
      otp_verified INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (referred_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      csrf_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile TEXT NOT NULL,
      code TEXT NOT NULL,
      purpose TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      short_label TEXT NOT NULL,
      color TEXT NOT NULL,
      bg_color TEXT NOT NULL,
      min_amount INTEGER NOT NULL DEFAULT 500,
      max_amount INTEGER NOT NULL DEFAULT 12000,
      min_comm_pct REAL NOT NULL DEFAULT 21.0,
      max_comm_pct REAL NOT NULL DEFAULT 25.0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT NOT NULL UNIQUE,
      source_id INTEGER,
      source_name TEXT NOT NULL,
      source_slug TEXT NOT NULL,
      amount REAL NOT NULL,
      commission REAL NOT NULL,
      comm_pct REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      reserved_by INTEGER,
      reserved_until INTEGER,
      expires_at INTEGER NOT NULL,
      life_seconds INTEGER NOT NULL DEFAULT 240,
      demo INTEGER NOT NULL DEFAULT 0,
      auto_generated INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      completed_at INTEGER,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE SET NULL,
      FOREIGN KEY (reserved_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pay_ref TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL,
      order_no TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      utr_ref TEXT,
      payment_note TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      note TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      direction TEXT NOT NULL,
      description TEXT NOT NULL,
      ref_id TEXT,
      balance_after REAL NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wd_ref TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      method TEXT NOT NULL,
      upi_id TEXT,
      holder TEXT,
      bank_name TEXT,
      account_no TEXT,
      ifsc TEXT,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT,
      idem_key TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_id INTEGER NOT NULL,
      referred_id INTEGER NOT NULL UNIQUE,
      join_bonus_paid REAL NOT NULL DEFAULT 0,
      order_rewards_total REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (referrer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(reserved_by);
    CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_wd_user ON withdrawals(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_pay_user ON order_payments(user_id, created_at);
  `);
}

const DEFAULT_SETTINGS = {
  site_name: 'Watch Payout',
  tagline: 'Secure orders · Verified payments · Fast withdrawals',
  demo_mode: '0',
  auto_generate_orders: '1',
  target_open_orders: '27',
  order_lifetime_sec: '240',
  reserve_timeout_sec: '180',
  fulfillment_mode: 'manual',
  auto_fulfill_sec: '15',
  min_withdraw: '200',
  max_withdraw: '50000',
  referral_join_bonus: '10',
  referral_order_pct: '10',
  support_url: 'https://t.me/watchpayout_support',
  merchant_upi: 'watchpayout@upi',
  terms_text: [
    'You agree to pay only for orders you actively reserve and confirm within the checkout window.',
    'The commission percentage and rupee amount displayed on each order are credited to your wallet once the order payment is verified and completed.',
    'Higher-value and bulk orders may be processed on a priority queue for faster withdrawal verification.',
    'Withdrawal requests are verified against completed orders and payout details. If a withdrawal is rejected, the held amount is automatically refunded to your wallet.',
    'Duplicate accounts, fraudulent payment proofs, or abuse of the referral program may result in temporary or permanent account suspension.'
  ].join('\n'),
  privacy_text: 'We store your name, mobile number, transaction history, and payout details solely to operate your Watch Payout account. Passwords are securely hashed with scrypt, payout details are protected in transit and at rest, and we never sell your personal information to third parties.',
  watchpay_enabled: '0',
  watchpay_base_url: 'https://watchpay.cc',
  watchpay_api_key: '',
  watchpay_api_secret: '',
  watchpay_payout_enabled: '0'
};

const DEFAULT_SOURCES = [
  { name: '1win', slug: '1win', short_label: '1win', logo: '/assets/img/sources/1win.png', color: '#ffffff', bg_color: '#0e1320', min_amount: 900, max_amount: 9500, min_comm_pct: 21.5, max_comm_pct: 24.5 },
  { name: 'Tivit Bet', slug: 'tivit-bet', short_label: 'TIVIT', logo: '/assets/img/sources/Tivit%20Bet.png', color: '#f5b942', bg_color: '#111622', min_amount: 1500, max_amount: 12000, min_comm_pct: 21.0, max_comm_pct: 24.0 },
  { name: 'Teen Patti', slug: 'teen-patti', short_label: 'TP', logo: '/assets/img/sources/TEEN%20PATTI.png', color: '#ffd76a', bg_color: '#6b1c2c', min_amount: 500, max_amount: 6500, min_comm_pct: 22.0, max_comm_pct: 25.0 },
  { name: 'Royal Win', slug: 'royal-win', short_label: 'RW', logo: '/assets/img/sources/Royal%20Win.png', color: '#ffe194', bg_color: '#3c1f6e', min_amount: 1200, max_amount: 8500, min_comm_pct: 21.5, max_comm_pct: 24.8 },
  { name: 'MegaPari', slug: 'megapari', short_label: 'MP', logo: '/assets/img/sources/MegaPari.png', color: '#ff5d5d', bg_color: '#172133', min_amount: 2000, max_amount: 11000, min_comm_pct: 21.2, max_comm_pct: 23.9 },
  { name: 'CricBuzz', slug: 'cricbuzz', short_label: 'CB', logo: '/assets/img/sources/CRICBUZZ.png', color: '#ffffff', bg_color: '#0f9d58', min_amount: 700, max_amount: 5500, min_comm_pct: 21.5, max_comm_pct: 24.2 },
  { name: '1xBet', slug: '1xbet', short_label: '1X', logo: '/assets/img/sources/1xbet.png', color: '#7cc4ff', bg_color: '#0c2c59', min_amount: 1000, max_amount: 10500, min_comm_pct: 21.0, max_comm_pct: 24.3 },
  { name: 'BDG', slug: 'bdg', short_label: 'BDG', logo: '/assets/img/sources/BDG.png', color: '#ffd86b', bg_color: '#202634', min_amount: 600, max_amount: 7000, min_comm_pct: 21.8, max_comm_pct: 25.0 },
  { name: '3Patti', slug: '3patti', short_label: '3P', logo: '/assets/img/sources/3PATTI.png', color: '#ffdf8c', bg_color: '#7c201b', min_amount: 800, max_amount: 6000, min_comm_pct: 22.0, max_comm_pct: 24.7 },
  { name: 'Rummy Go', slug: 'rummy-go', short_label: 'RG', logo: '/assets/img/sources/Rummy%20Go.png', color: '#75f0b2', bg_color: '#0d3d2a', min_amount: 1000, max_amount: 8000, min_comm_pct: 21.5, max_comm_pct: 24.4 },
  { name: 'Melbet', slug: 'melbet', short_label: 'MB', logo: '/assets/img/sources/melbet.png', color: '#ffc938', bg_color: '#1b1b1b', min_amount: 1400, max_amount: 9900, min_comm_pct: 21.2, max_comm_pct: 23.8 },
  { name: 'MostBet', slug: 'mostbet', short_label: 'MST', logo: '/assets/img/sources/mostbet.png', color: '#ff7a2f', bg_color: '#122244', min_amount: 1100, max_amount: 9200, min_comm_pct: 21.4, max_comm_pct: 24.4 },
  { name: 'Veer Game', slug: 'veer-game', short_label: 'VG', logo: '/assets/img/sources/Veer%20Game.png', color: '#9ee8ff', bg_color: '#183654', min_amount: 900, max_amount: 7500, min_comm_pct: 21.6, max_comm_pct: 24.5 },
  { name: 'Crore Bet', slug: 'crore-bet', short_label: 'CR', logo: '/assets/img/sources/Crore%20Bet.png', color: '#f8d06b', bg_color: '#242b38', min_amount: 1600, max_amount: 12500, min_comm_pct: 21.0, max_comm_pct: 24.1 }
];

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

function addTimeline(orderId, title, note = '') {
  db.prepare('INSERT INTO order_timeline (order_id, title, note, created_at) VALUES (?, ?, ?, ?)').run(orderId, title, note, nowSec());
}

function addTransaction(userId, type, amount, direction, description, refId = '') {
  const u = db.prepare('SELECT available_balance FROM users WHERE id = ?').get(userId);
  const balanceAfter = u ? Number(u.available_balance) : 0;
  db.prepare(`
    INSERT INTO transactions (user_id, type, amount, direction, description, ref_id, balance_after, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, type, round2(amount), direction, description, refId, round2(balanceAfter), nowSec());
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateSingleOrder(opts = {}) {
  const activeSources = db.prepare('SELECT * FROM sources WHERE active = 1').all();
  if (!activeSources.length) return null;

  const source = opts.sourceId
    ? (db.prepare('SELECT * FROM sources WHERE id = ?').get(opts.sourceId) || activeSources[0])
    : activeSources[randomInt(0, activeSources.length - 1)];

  const amount = opts.amount != null
    ? Math.max(100, Math.round(Number(opts.amount)))
    : randomInt(source.min_amount, source.max_amount);

  const commPct = opts.commPct != null
    ? round2(Number(opts.commPct))
    : round2(source.min_comm_pct + Math.random() * (source.max_comm_pct - source.min_comm_pct));

  const commission = round2((amount * commPct) / 100);
  const lifeSeconds = Number(opts.lifeSeconds || getSetting('order_lifetime_sec', '240'));
  const t = nowSec();
  const offset = opts.initialAgeSec || 0;
  const createdAt = t - offset;
  const expiresAt = createdAt + lifeSeconds;
  const demo = opts.demo != null ? (opts.demo ? 1 : 0) : (getSetting('demo_mode', '1') === '1' ? 1 : 0);
  const autoGen = opts.autoGenerated === false ? 0 : 1;
  const orderNo = formatRefPrefix('ORD');

  const res = db.prepare(`
    INSERT INTO orders (order_no, source_id, source_name, source_slug, amount, commission, comm_pct, status, expires_at, life_seconds, demo, auto_generated, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?, ?)
  `).run(orderNo, source.id, source.name, source.slug, amount, commission, commPct, expiresAt, lifeSeconds, demo, autoGen, createdAt);

  const orderId = Number(res.lastInsertRowid);
  addTimeline(orderId, 'Available', autoGen ? 'Created (auto-generated)' : 'Created manually by admin');
  return orderId;
}

let dynamicTarget = 22;
let lastTargetShift = 0;
let lastChurnAt = 0;
let nextChurnGap = 12;

function tickOrders() {
  const t = nowSec();

  // Release expired reservations back to available (if order itself hasn't expired)
  const expiredRes = db.prepare(`
    SELECT id FROM orders WHERE status = 'reserved' AND reserved_until IS NOT NULL AND reserved_until <= ?
  `).all(t);
  for (const row of expiredRes) {
    db.prepare(`
      UPDATE orders SET status = CASE WHEN expires_at > ? THEN 'available' ELSE 'expired' END,
      reserved_by = NULL, reserved_until = NULL WHERE id = ?
    `).run(t, row.id);
    addTimeline(row.id, 'Reservation expired', 'Returned to marketplace');
  }

  // Expire unreserved orders past expires_at
  db.prepare(`
    UPDATE orders SET status = 'expired'
    WHERE status = 'available' AND expires_at <= ?
  `).run(t);

  // Auto-fulfill processing orders if fulfillment_mode == 'auto'
  if (getSetting('fulfillment_mode', 'manual') === 'auto') {
    const autoSec = Math.max(3, Number(getSetting('auto_fulfill_sec', '15')));
    const duePayments = db.prepare(`
      SELECT id FROM order_payments
      WHERE status = 'pending' AND created_at <= ?
    `).all(t - autoSec);
    for (const p of duePayments) {
      try {
        approvePayment(p.id, 'Auto-verified by system');
      } catch (_) {}
    }
  }

  // Dynamically rotate the target open order pool between 10 and 30
  // AND continuously churn 1–2 old orders out + 1–2 fresh orders in every 10–15s
  if (getSetting('auto_generate_orders', '1') === '1') {
    const life = Number(getSetting('order_lifetime_sec', '240'));
    if (t - lastTargetShift >= 20 || lastTargetShift === 0) {
      dynamicTarget = randomInt(10, 30);
      lastTargetShift = t;
    }

    // Continuous live churn: replace 1–2 oldest available orders with brand-new ones every 10–15s
    if (lastChurnAt === 0) {
      lastChurnAt = t;
    } else if (t - lastChurnAt >= nextChurnGap) {
      lastChurnAt = t;
      nextChurnGap = randomInt(10, 15);
      const dropCount = randomInt(1, 2);
      const oldToDrop = db.prepare(`
        SELECT id FROM orders WHERE status = 'available' AND expires_at > ?
        ORDER BY created_at ASC LIMIT ?
      `).all(t, dropCount);
      for (const row of oldToDrop) {
        db.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(row.id);
      }
      const addCount = randomInt(1, 2);
      for (let i = 0; i < addCount; i++) {
        generateSingleOrder({ initialAgeSec: 0, demo: false });
      }
    }

    const openRows = db.prepare(`
      SELECT id FROM orders WHERE status IN ('available', 'reserved') AND expires_at > ? ORDER BY expires_at ASC
    `).all(t);
    const openCount = openRows.length;

    if (openCount < dynamicTarget) {
      const gap = dynamicTarget - openCount;
      const toCreate = openCount === 0 ? dynamicTarget : Math.min(gap, randomInt(1, 3));
      for (let i = 0; i < toCreate; i++) {
        const age = openCount === 0
          ? Math.floor((i / Math.max(1, toCreate)) * (life - 25))
          : 0;
        generateSingleOrder({ initialAgeSec: age, demo: false });
      }
    } else if (openCount > dynamicTarget) {
      const excess = Math.min(openCount - dynamicTarget, randomInt(1, 2));
      const oldest = db.prepare(`
        SELECT id FROM orders WHERE status = 'available' AND expires_at > ? ORDER BY created_at ASC LIMIT ?
      `).all(t, excess);
      for (const row of oldest) {
        db.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(row.id);
      }
    }
  }

  // Prune expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(t);
}

function approvePayment(paymentId, note = 'Verified & credited by admin') {
  const pay = db.prepare('SELECT * FROM order_payments WHERE id = ?').get(paymentId);
  if (!pay) throw new Error('Payment not found');
  if (pay.status !== 'pending') throw new Error('Payment already processed');

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(pay.order_id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(pay.user_id);
  if (!order || !user) throw new Error('Order or user missing');

  const t = nowSec();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE order_payments SET status = 'success', payment_note = ?, updated_at = ? WHERE id = ?`).run(note, t, pay.id);
    db.prepare(`UPDATE orders SET status = 'success', completed_at = ? WHERE id = ?`).run(t, order.id);

    // Credit deposit amount
    db.prepare(`
      UPDATE users
      SET available_balance = ROUND(available_balance + ?, 2),
          total_deposited = ROUND(total_deposited + ?, 2)
      WHERE id = ?
    `).run(order.amount, order.amount, user.id);
    addTransaction(user.id, 'deposit', order.amount, 'in', `Order deposit · ${order.order_no} (${order.source_name})`, pay.pay_ref);

    // Credit commission
    db.prepare(`
      UPDATE users
      SET available_balance = ROUND(available_balance + ?, 2),
          commission_earned = ROUND(commission_earned + ?, 2)
      WHERE id = ?
    `).run(order.commission, order.commission, user.id);
    addTransaction(user.id, 'commission', order.commission, 'in', `Commission (${order.comm_pct}%) · ${order.order_no}`, order.order_no);

    addTimeline(order.id, 'Successful', `Deposit ₹${order.amount} + Commission ₹${order.commission} credited. ${note}`);

    // Credit referral order reward if referred
    if (user.referred_by) {
      const pct = Number(getSetting('referral_order_pct', '10'));
      if (pct > 0) {
        const reward = round2((order.amount * pct) / 100);
        if (reward > 0) {
          db.prepare(`UPDATE users SET available_balance = ROUND(available_balance + ?, 2) WHERE id = ?`).run(reward, user.referred_by);
          db.prepare(`
            INSERT INTO referrals (referrer_id, referred_id, join_bonus_paid, order_rewards_total, created_at)
            VALUES (?, ?, 0, ?, ?)
            ON CONFLICT(referred_id) DO UPDATE SET order_rewards_total = ROUND(order_rewards_total + ?, 2)
          `).run(user.referred_by, user.id, reward, t, reward);
          addTransaction(user.referred_by, 'referral', reward, 'in', `Referral ${pct}% order reward from ${user.name} (${order.order_no})`, order.order_no);
        }
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function rejectPayment(paymentId, note = 'Rejected by admin') {
  const pay = db.prepare('SELECT * FROM order_payments WHERE id = ?').get(paymentId);
  if (!pay) throw new Error('Payment not found');
  if (pay.status !== 'pending') throw new Error('Payment already processed');

  const t = nowSec();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE order_payments SET status = 'failed', payment_note = ?, updated_at = ? WHERE id = ?`).run(note, t, pay.id);
    db.prepare(`UPDATE orders SET status = 'failed', completed_at = ? WHERE id = ?`).run(t, pay.order_id);
    addTimeline(pay.order_id, 'Failed', note);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function approveWithdrawal(wdId, note = 'Paid successfully') {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(wdId);
  if (!wd) throw new Error('Withdrawal not found');
  if (wd.status !== 'pending') throw new Error('Withdrawal already processed');

  const t = nowSec();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE withdrawals SET status = 'approved', admin_note = ?, updated_at = ? WHERE id = ?`).run(note, t, wd.id);
    db.prepare(`
      UPDATE users
      SET hold_balance = ROUND(MAX(0, hold_balance - ?), 2),
          total_withdrawn = ROUND(total_withdrawn + ?, 2)
      WHERE id = ?
    `).run(wd.amount, wd.amount, wd.user_id);
    addTransaction(wd.user_id, 'withdrawal', wd.amount, 'out', `Withdrawal approved · ${wd.method.toUpperCase()} · ${wd.wd_ref}`, wd.wd_ref);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function rejectWithdrawal(wdId, note = 'Rejected and refunded to wallet') {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(wdId);
  if (!wd) throw new Error('Withdrawal not found');
  if (wd.status !== 'pending') throw new Error('Withdrawal already processed');

  const t = nowSec();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE withdrawals SET status = 'rejected', admin_note = ?, updated_at = ? WHERE id = ?`).run(note, t, wd.id);
    db.prepare(`
      UPDATE users
      SET hold_balance = ROUND(MAX(0, hold_balance - ?), 2),
          available_balance = ROUND(available_balance + ?, 2)
      WHERE id = ?
    `).run(wd.amount, wd.amount, wd.user_id);
    addTransaction(wd.user_id, 'refund', wd.amount, 'in', `Withdrawal refund · ${wd.wd_ref} (${note})`, wd.wd_ref);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function adjustUserWallet(userId, direction, amount, reason = 'Admin adjustment') {
  const amt = round2(Math.abs(Number(amount)));
  if (!(amt > 0)) throw new Error('Amount must be greater than 0');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('User not found');

  db.exec('BEGIN');
  try {
    if (direction === 'out') {
      if (user.available_balance < amt) throw new Error('Insufficient user balance');
      db.prepare('UPDATE users SET available_balance = ROUND(available_balance - ?, 2) WHERE id = ?').run(amt, userId);
    } else {
      db.prepare('UPDATE users SET available_balance = ROUND(available_balance + ?, 2) WHERE id = ?').run(amt, userId);
    }
    addTransaction(userId, 'adjustment', amt, direction === 'out' ? 'out' : 'in', reason, 'ADJ');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seed() {
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v);
  }

  // Ensure logo column exists on sources table (migration for existing DBs)
  const cols = db.prepare('PRAGMA table_info(sources)').all();
  if (!cols.some((c) => c.name === 'logo')) {
    db.exec("ALTER TABLE sources ADD COLUMN logo TEXT NOT NULL DEFAULT ''");
  }

  // Ensure avatar_data column exists on users table (migration for profile photos)
  const uCols = db.prepare('PRAGMA table_info(users)').all();
  if (!uCols.some((c) => c.name === 'avatar_data')) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_data TEXT NOT NULL DEFAULT ''");
  }

  // WatchPay columns on order_payments (deposits / pay-in)
  const opCols = db.prepare('PRAGMA table_info(order_payments)').all().map((c) => c.name);
  const addOpCol = (name, def) => {
    if (!opCols.includes(name)) db.exec(`ALTER TABLE order_payments ADD COLUMN ${name} ${def}`);
  };
  addOpCol('merchant_order_id', "TEXT");
  addOpCol('platform_order_id', "TEXT");
  addOpCol('gateway', "TEXT NOT NULL DEFAULT 'manual'");
  addOpCol('actual_amount', "REAL");
  addOpCol('currency', "TEXT NOT NULL DEFAULT 'INR'");
  addOpCol('pay_url', "TEXT");
  addOpCol('raw_callback', "TEXT");
  addOpCol('completed_at', "INTEGER");

  // WatchPay columns on withdrawals (pay-out)
  const wdCols = db.prepare('PRAGMA table_info(withdrawals)').all().map((c) => c.name);
  const addWdCol = (name, def) => {
    if (!wdCols.includes(name)) db.exec(`ALTER TABLE withdrawals ADD COLUMN ${name} ${def}`);
  };
  addWdCol('merchant_order_id', "TEXT");
  addWdCol('platform_order_id', "TEXT");
  addWdCol('gateway', "TEXT NOT NULL DEFAULT 'manual'");
  addWdCol('fee_charged', "REAL NOT NULL DEFAULT 0");
  addWdCol('utr', "TEXT");
  addWdCol('fail_reason', "TEXT");
  addWdCol('raw_callback', "TEXT");
  addWdCol('completed_at', "INTEGER");

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_op_merchant_oid ON order_payments(merchant_order_id) WHERE merchant_order_id IS NOT NULL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_wd_merchant_oid ON withdrawals(merchant_order_id) WHERE merchant_order_id IS NOT NULL');

  for (const s of DEFAULT_SOURCES) {
    db.prepare(`
      INSERT INTO sources (name, slug, short_label, logo, color, bg_color, min_amount, max_amount, min_comm_pct, max_comm_pct, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(slug) DO UPDATE SET logo = excluded.logo
    `).run(s.name, s.slug, s.short_label, s.logo, s.color, s.bg_color, s.min_amount, s.max_amount, s.min_comm_pct, s.max_comm_pct);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    const t = nowSec();
    // Seed Admin
    db.prepare(`
      INSERT INTO users (name, mobile, password_hash, role, status, ref_code, otp_verified, created_at)
      VALUES (?, ?, ?, 'admin', 'active', 'ADMIN01', 1, ?)
    `).run('Admin Manager', '9999999999', hashPassword('admin123'), t - 86400 * 10);

    // Seed Demo User matching the reference account structure
    const uRes = db.prepare(`
      INSERT INTO users (name, mobile, password_hash, role, status, ref_code, available_balance, hold_balance, commission_earned, total_deposited, total_withdrawn, otp_verified, created_at)
      VALUES (?, ?, ?, 'user', 'active', 'CKHX2F9', 0, 0, 0, 0, 0, 1, ?)
    `).run('Rajkumar', '8280472590', hashPassword('123456'), t - 86400);
    const demoUserId = Number(uRes.lastInsertRowid);

    // Seed 3 sample pending orders for Rajkumar just like the reference screenshot
    const mp = db.prepare('SELECT * FROM sources WHERE slug = ?').get('megapari');
    const samplePending = [
      { source: mp, amount: 6410, pct: 22.01, age: 420 },
      { source: db.prepare('SELECT * FROM sources WHERE slug = ?').get('1win'), amount: 2350, pct: 23.10, age: 900 },
      { source: db.prepare('SELECT * FROM sources WHERE slug = ?').get('teen-patti'), amount: 1840, pct: 24.05, age: 1500 }
    ];
    for (const sp of samplePending) {
      const orderNo = formatRefPrefix('ORD');
      const payRef = formatRefPrefix('PAY');
      const comm = round2((sp.amount * sp.pct) / 100);
      const createdAt = t - sp.age;
      const oRes = db.prepare(`
        INSERT INTO orders (order_no, source_id, source_name, source_slug, amount, commission, comm_pct, status, reserved_by, expires_at, life_seconds, demo, auto_generated, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, 240, 1, 1, ?)
      `).run(orderNo, sp.source.id, sp.source.name, sp.source.slug, sp.amount, comm, sp.pct, demoUserId, createdAt + 240, createdAt);
      const oid = Number(oRes.lastInsertRowid);
      addTimeline(oid, 'Available', 'Created (auto-generated)');
      addTimeline(oid, 'Reserved', 'Reserved by user');
      addTimeline(oid, 'Processing', `Payment started: ${payRef}`);
      db.prepare(`
        INSERT INTO order_payments (pay_ref, order_id, order_no, user_id, amount, status, payment_note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending', 'Awaiting verification', ?, ?)
      `).run(payRef, oid, orderNo, demoUserId, sp.amount, createdAt + 30, createdAt + 30);
    }
  }

  tickOrders();
}

initSchema();
seed();

function settleWatchPayDeposit(merchantOrderId, payload = {}) {
  const pay = db.prepare('SELECT * FROM order_payments WHERE merchant_order_id = ?').get(merchantOrderId);
  if (!pay) return { found: false, alreadyProcessed: false, status: null };

  const incomingStatus = String(payload.status || '').toUpperCase();
  if (!['SUCCESS', 'PARTIAL', 'FAILED'].includes(incomingStatus)) {
    return { found: true, alreadyProcessed: false, status: pay.status };
  }

  const t = nowSec();
  const rawJson = JSON.stringify(payload);
  const platformOid = payload.platform_order_id || payload.order_id || pay.platform_order_id || '';
  const utr = payload.utr ? String(payload.utr).trim() : (pay.utr_ref || null);
  const actualAmtNum = Number(payload.actual_amount);
  const creditAmount = (Number.isFinite(actualAmtNum) && actualAmtNum > 0) ? round2(actualAmtNum) : round2(pay.amount);

  db.exec('BEGIN IMMEDIATE');
  try {
    // Atomic idempotency guard: only transition if currently pending
    const upd = db.prepare(`
      UPDATE order_payments
      SET status = ?,
          platform_order_id = ?,
          actual_amount = ?,
          utr_ref = COALESCE(?, utr_ref),
          raw_callback = ?,
          payment_note = ?,
          completed_at = ?,
          updated_at = ?
      WHERE id = ? AND status = 'pending'
    `).run(
      incomingStatus === 'FAILED' ? 'failed' : 'success',
      platformOid || null,
      incomingStatus === 'FAILED' ? 0 : creditAmount,
      utr,
      rawJson,
      incomingStatus === 'FAILED'
        ? 'WatchPay payment failed'
        : `WatchPay ${incomingStatus} · UTR ${utr || '—'}`,
      t,
      t,
      pay.id
    );

    if (upd.changes === 0) {
      db.exec('COMMIT');
      return { found: true, alreadyProcessed: true, status: pay.status };
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(pay.order_id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(pay.user_id);

    if (incomingStatus === 'FAILED') {
      if (order) {
        db.prepare("UPDATE orders SET status = 'failed', completed_at = ? WHERE id = ?").run(t, order.id);
        addTimeline(order.id, 'Failed', `WatchPay payment failed (${merchantOrderId})`);
      }
      db.exec('COMMIT');
      return { found: true, alreadyProcessed: false, status: 'failed' };
    }

    if (order && user) {
      db.prepare("UPDATE orders SET status = 'success', completed_at = ? WHERE id = ?").run(t, order.id);

      // Credit verified actual_amount (fallback to order amount)
      db.prepare(`
        UPDATE users
        SET available_balance = ROUND(available_balance + ?, 2),
            total_deposited = ROUND(total_deposited + ?, 2)
        WHERE id = ?
      `).run(creditAmount, creditAmount, user.id);
      addTransaction(user.id, 'deposit', creditAmount, 'in', `WatchPay deposit · ${order.order_no}${utr ? ' · UTR ' + utr : ''}`, merchantOrderId);

      // Credit order commission
      db.prepare(`
        UPDATE users
        SET available_balance = ROUND(available_balance + ?, 2),
            commission_earned = ROUND(commission_earned + ?, 2)
        WHERE id = ?
      `).run(order.commission, order.commission, user.id);
      addTransaction(user.id, 'commission', order.commission, 'in', `Commission (${order.comm_pct}%) · ${order.order_no}`, order.order_no);

      addTimeline(order.id, incomingStatus === 'PARTIAL' ? 'Successful (Partial)' : 'Successful', `WatchPay verified ₹${creditAmount} + Commission ₹${order.commission} credited${utr ? ' · UTR ' + utr : ''}`);

      // Credit referral order reward if referred
      if (user.referred_by) {
        const pct = Number(getSetting('referral_order_pct', '10'));
        if (pct > 0) {
          const reward = round2((creditAmount * pct) / 100);
          if (reward > 0) {
            db.prepare('UPDATE users SET available_balance = ROUND(available_balance + ?, 2) WHERE id = ?').run(reward, user.referred_by);
            db.prepare(`
              INSERT INTO referrals (referrer_id, referred_id, join_bonus_paid, order_rewards_total, created_at)
              VALUES (?, ?, 0, ?, ?)
              ON CONFLICT(referred_id) DO UPDATE SET order_rewards_total = ROUND(order_rewards_total + ?, 2)
            `).run(user.referred_by, user.id, reward, t, reward);
            addTransaction(user.referred_by, 'referral', reward, 'in', `Referral ${pct}% order reward from ${user.name} (${order.order_no})`, order.order_no);
          }
        }
      }
    }

    db.exec('COMMIT');
    return { found: true, alreadyProcessed: false, status: incomingStatus.toLowerCase() };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function settleWatchPayPayout(merchantOrderId, payload = {}) {
  const wd = db.prepare('SELECT * FROM withdrawals WHERE merchant_order_id = ?').get(merchantOrderId);
  if (!wd) return { found: false, alreadyProcessed: false, status: null };

  const incomingStatus = String(payload.status || '').toUpperCase();
  if (!['SUCCESS', 'FAILED'].includes(incomingStatus)) {
    return { found: true, alreadyProcessed: false, status: wd.status };
  }

  const t = nowSec();
  const rawJson = JSON.stringify(payload);
  const platformOid = payload.platform_order_id || payload.order_id || wd.platform_order_id || '';
  const utr = payload.utr ? String(payload.utr).trim() : (wd.utr || null);
  const failReason = payload.fail_reason ? String(payload.fail_reason).trim() : (incomingStatus === 'FAILED' ? 'WatchPay payout failed' : null);

  db.exec('BEGIN IMMEDIATE');
  try {
    const targetStatus = incomingStatus === 'SUCCESS' ? 'approved' : 'rejected';
    const upd = db.prepare(`
      UPDATE withdrawals
      SET status = ?,
          platform_order_id = ?,
          utr = COALESCE(?, utr),
          fail_reason = ?,
          admin_note = ?,
          raw_callback = ?,
          completed_at = ?,
          updated_at = ?
      WHERE id = ? AND status IN ('pending', 'processing')
    `).run(
      targetStatus,
      platformOid || null,
      utr,
      failReason,
      incomingStatus === 'SUCCESS' ? `WatchPay paid · UTR ${utr || '—'}` : `Refunded · ${failReason}`,
      rawJson,
      t,
      t,
      wd.id
    );

    if (upd.changes === 0) {
      db.exec('COMMIT');
      return { found: true, alreadyProcessed: true, status: wd.status };
    }

    const refundTotal = round2(Number(wd.amount) + Number(wd.fee_charged || 0));
    if (incomingStatus === 'SUCCESS') {
      db.prepare(`
        UPDATE users
        SET hold_balance = ROUND(MAX(0, hold_balance - ?), 2),
            total_withdrawn = ROUND(total_withdrawn + ?, 2)
        WHERE id = ?
      `).run(refundTotal, wd.amount, wd.user_id);
      addTransaction(wd.user_id, 'withdrawal', wd.amount, 'out', `WatchPay payout success · ${wd.wd_ref}${utr ? ' · UTR ' + utr : ''}`, merchantOrderId);
    } else {
      db.prepare(`
        UPDATE users
        SET hold_balance = ROUND(MAX(0, hold_balance - ?), 2),
            available_balance = ROUND(available_balance + ?, 2)
        WHERE id = ?
      `).run(refundTotal, refundTotal, wd.user_id);
      addTransaction(wd.user_id, 'refund', refundTotal, 'in', `WatchPay payout refund · ${wd.wd_ref} (${failReason})`, merchantOrderId);
    }

    db.exec('COMMIT');
    return { found: true, alreadyProcessed: false, status: targetStatus };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = {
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
};
