'use strict';

const crypto = require('node:crypto');
const { getAllSettings } = require('./db');

/**
 * Exact WatchPay SHA256 signature algorithm:
 * 1. Remove `sign`
 * 2. Exclude null, undefined, "", "none", "null" (case-insensitive after trimming)
 * 3. Convert booleans to "true" / "false"
 * 4. Sort remaining keys alphabetically in ASCII ascending order
 * 5. Join as raw key=value pairs with & (no URL encoding)
 * 6. Append &key=<watchpay_api_secret>
 * 7. SHA256 -> lowercase hex string
 */
function buildSignString(payload, secret) {
  const keys = Object.keys(payload || {})
    .filter((k) => {
      if (k === 'sign') return false;
      const v = payload[k];
      if (v === null || v === undefined) return false;
      if (typeof v === 'boolean') return true;
      const s = String(v).trim();
      if (s === '' || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') return false;
      return true;
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const pairs = keys.map((k) => {
    const v = payload[k];
    const str = typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
    return `${k}=${str}`;
  });
  return `${pairs.join('&')}&key=${secret}`;
}

function generateSign(payload, secret) {
  const str = buildSignString(payload, secret);
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex').toLowerCase();
}

function verifySign(payload, secret) {
  if (!payload || !secret) return false;
  const received = String(payload.sign || '').trim().toLowerCase();
  if (!received || !/^[a-f0-9]{64}$/.test(received)) return false;
  const expected = generateSign(payload, secret);
  const a = Buffer.from(received, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getWatchPayConfig() {
  const s = getAllSettings();
  const baseUrl = String(s.watchpay_base_url || 'https://watchpay.cc').trim().replace(/\/+$/, '');
  const apiKey = String(s.watchpay_api_key || '').trim();
  const apiSecret = String(s.watchpay_api_secret || '').trim();
  return {
    enabled: s.watchpay_enabled === '1' && Boolean(apiKey) && Boolean(apiSecret),
    payoutEnabled: s.watchpay_enabled === '1' && s.watchpay_payout_enabled === '1' && Boolean(apiKey) && Boolean(apiSecret),
    baseUrl,
    apiKey,
    apiSecret
  };
}

async function watchPayPost(endpoint, body, timeoutMs = 10000) {
  const cfg = getWatchPayConfig();
  if (!cfg.apiKey || !cfg.apiSecret) {
    throw new Error('WatchPay API credentials are not configured in Admin Settings.');
  }
  const signedBody = { ...body };
  signedBody.sign = generateSign(signedBody, cfg.apiSecret);

  const url = `${cfg.baseUrl}${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': cfg.apiKey,
      'X-Api-Secret': cfg.apiSecret
    },
    body: JSON.stringify(signedBody),
    signal: AbortSignal.timeout(timeoutMs)
  });

  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) {}

  if (!res.ok) {
    const msg = (data && (data.message || data.error || data.detail)) || text || `HTTP ${res.status}`;
    const err = new Error(`WatchPay API error (${res.status}): ${msg}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data || {};
}

// 1. Create Deposit (Pay-in)
async function createDeposit({ merchant_order_id, amount, user_name, notify_url, redirect_url, currency = 'INR', ext = '' }) {
  const payload = {
    merchant_order_id,
    amount: Number(amount).toFixed(2),
    user_name: String(user_name || 'user'),
    notify_url,
    redirect_url,
    currency
  };
  if (ext) payload.ext = String(ext);
  return watchPayPost('/api/v1/pay/create', payload, 12000);
}

// 2. Query Deposit Status
async function queryDeposit(merchant_order_id, timeoutMs = 5000) {
  return watchPayPost('/api/v1/pay/query', { merchant_order_id }, timeoutMs);
}

// 3. Bind / Submit UTR
async function bindUtr(merchant_order_id, utr) {
  return watchPayPost('/api/v1/pay/bind-utr', { merchant_order_id, utr: String(utr || '').trim() }, 10000);
}

// 4. Create Withdrawal (Pay-out)
async function createPayout({ merchant_order_id, amount, account_name, account_number, ifsc_code, notify_url, currency = 'INR', ext = '' }) {
  const payload = {
    merchant_order_id,
    amount: Number(amount).toFixed(2),
    account_name: String(account_name || '').trim(),
    account_number: String(account_number || '').trim(),
    ifsc_code: String(ifsc_code || '').trim().toUpperCase(),
    notify_url,
    currency
  };
  if (ext) payload.ext = String(ext);
  return watchPayPost('/api/v1/payout/create', payload, 12000);
}

// 5. Query Withdrawal Status
async function queryPayout(merchant_order_id, timeoutMs = 5000) {
  return watchPayPost('/api/v1/payout/query', { merchant_order_id }, timeoutMs);
}

module.exports = {
  buildSignString,
  generateSign,
  verifySign,
  getWatchPayConfig,
  createDeposit,
  queryDeposit,
  bindUtr,
  createPayout,
  queryPayout
};
