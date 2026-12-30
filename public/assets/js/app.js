(() => {
  'use strict';

  const metaCsrf = document.querySelector('meta[name="csrf-token"]');
  const csrf = metaCsrf ? metaCsrf.getAttribute('content') : '';

  // Theme initialization & toggle
  const html = document.documentElement;
  try {
    const saved = localStorage.getItem('bz_theme');
    if (saved === 'light' || saved === 'dark') html.setAttribute('data-theme', saved);
  } catch (_) {}

  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      html.setAttribute('data-theme', next);
      try { localStorage.setItem('bz_theme', next); } catch (_) {}
    });
  }

  // Password show/hide toggles
  document.querySelectorAll('.pw button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input');
      if (!input) return;
      const isPw = input.type === 'password';
      input.type = isPw ? 'text' : 'password';
      btn.textContent = isPw ? 'Hide' : 'Show';
    });
  });

  // Confirm dialogs on forms
  document.querySelectorAll('form[data-confirm]').forEach((f) => {
    f.addEventListener('submit', (e) => {
      if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault();
    });
  });

  // Copy button (#icopy)
  const copyBtn = document.getElementById('icopy');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = copyBtn.getAttribute('data-text') || '';
      const orig = copyBtn.textContent;
      try {
        await navigator.clipboard.writeText(text);
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      copyBtn.textContent = 'Copied ✓';
      setTimeout(() => { copyBtn.textContent = orig; }, 1600);
    });
  }

  // API helper
  async function api(method, url, data) {
    const opts = {
      method,
      credentials: 'same-origin',
      headers: {
        'Accept': 'application/json',
        'X-CSRF-Token': csrf
      }
    };
    if (method === 'POST' && data) {
      opts.headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(data)) params.append(k, String(v));
      opts.body = params.toString();
    }
    const res = await fetch(url, opts);
    const json = await res.json().catch(() => ({ ok: false, error: 'Invalid response' }));
    if (json && json.login) {
      window.location.href = '/login';
      throw new Error('Login required');
    }
    return json;
  }

  function fmtINR(n) {
    const num = Number(n || 0);
    const hasDec = Math.abs(num % 1) > 0.001;
    return '₹' + num.toLocaleString('en-IN', {
      minimumFractionDigits: hasDec ? 2 : 0,
      maximumFractionDigits: hasDec ? 2 : 0
    });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  // Live Orders Marketplace
  const ordersEl = document.getElementById('orders');
  if (ordersEl) {
    const sortEl = document.getElementById('sort');
    const cntEl = document.getElementById('cnt');
    const modal = document.getElementById('payModal');
    const mAmt = document.getElementById('m-amt');
    const mAmtRow = document.getElementById('m-amt-row');
    const mReturn = document.getElementById('m-return');
    const mTotal = document.getElementById('m-total');
    const mComm = document.getElementById('m-comm');
    const mSrc = document.getElementById('m-src');
    const mSrcPill = document.getElementById('m-src-pill');
    const mOrdNo = document.getElementById('m-ordno');
    const mLogo = document.getElementById('m-logo');
    const mNo = document.getElementById('m-no');
    const mNote = document.getElementById('m-note');
    const mLeft = document.getElementById('m-left');
    const mCancel = document.getElementById('m-cancel');
    const mPay = document.getElementById('m-pay');

    let orders = [];
    let fetchedAt = Date.now();
    let lastSig = '';
    let seenNos = new Set();
    let activeOrderNo = null;
    let modalResEndsAt = 0;
    let modalTimer = null;

    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function renderOrders() {
      if (!orders.length) {
        ordersEl.innerHTML = `<div class="card empty"><h3>No open orders right now</h3><p>New orders appear automatically in a few seconds.</p></div>`;
        return;
      }
      const isFirst = seenNos.size === 0;
      const elapsed = (Date.now() - fetchedAt) / 1000;
      ordersEl.innerHTML = orders.map((o) => {
        const isNew = !isFirst && !seenNos.has(o.no);
        const rem = Math.max(0, o.expires_in - elapsed);
        const pctWidth = Math.max(0, Math.min(100, (rem / (o.life || 240)) * 100));
        const barTone = pctWidth < 20 ? 'is-urgent' : (pctWidth < 45 ? 'is-mid' : '');
        const amtNum = Number(o.amount || 0);
        const tierCls = amtNum >= 8000 ? 'tier-high' : (amtNum >= 4000 ? 'tier-mid' : 'tier-std');
        const tierLabel = amtNum >= 8000 ? 'HIGH YIELD' : (amtNum >= 4000 ? 'PRIORITY' : 'STANDARD');
        const cls = (o.state === 'taken' ? 'taken' : (o.state === 'sold' ? 'sold' : '')) + (isNew ? ' is-new' : '') + ' ' + tierCls;
        let btnLabel = 'Accept Order →';
        let disabled = '';
        if (o.state === 'mine') {
          btnLabel = 'Continue →';
        } else if (o.state === 'taken') {
          btnLabel = 'Reserved';
          disabled = 'disabled';
        } else if (o.state === 'sold') {
          btnLabel = 'Completed';
          disabled = 'disabled';
        }
        const logoHtml = o.logo
          ? `<img class="av logo" src="${esc(o.logo)}" alt="${esc(o.source)}" loading="lazy" onerror="this.style.display='none'">`
          : `<div class="av logo" style="background:${esc(o.bg_color || '#151b25')};color:${esc(o.color || '#ffffff')}">${esc(o.short_label || o.source.slice(0, 2).toUpperCase())}</div>`;
        let rightTime = fmtTime(rem);
        if (o.state === 'mine') rightTime = `Yours · ${fmtTime(Math.max(0, (o.res_in || 0) - elapsed))}`;
        else if (o.state === 'taken') rightTime = 'Reserved';
        else if (o.state === 'sold') rightTime = 'Closed';
        return `
          <article class="ocard ${cls}" data-no="${esc(o.no)}">
            <div class="oc-top3">
              <div class="oc-merchant">
                ${logoHtml}
                <div class="oc-mmeta">
                  <div class="oc-mname">${esc(o.source)}</div>
                  <div class="oc-id mono">${esc(o.no)}</div>
                </div>
              </div>
              <div class="oc-center-amt">
                <div class="oc-amt">${fmtINR(o.amount)}</div>
                <span class="oc-tier">${tierLabel}</span>
              </div>
              <div class="oc-stat">
                <span class="oc-rate">+${o.comm_pct}%</span>
                <div class="oc-comm-val">+${fmtINR(o.commission)}</div>
              </div>
            </div>

            <div class="oc-timer-wrap">
              <div class="oc-timer-row">
                <span class="oc-live-lbl"><i></i> Live · Time Left</span>
                <span class="o-time" data-exp="${o.expires_in}" data-res="${o.res_in || 0}" data-state="${esc(o.state)}" data-pct="${o.comm_pct}">${rightTime}</span>
              </div>
              <div class="bar"><i class="${barTone}" data-life="${o.life || 240}" data-exp="${o.expires_in}" style="width:${pctWidth.toFixed(1)}%"></i></div>
            </div>

            <div class="oc-action-row">
              <span class="oc-comm-hint">Return: <b>${fmtINR(amtNum + Number(o.commission || 0))}</b></span>
              <button type="button" class="pay-btn" data-accept="${esc(o.no)}" ${disabled}>${btnLabel}</button>
            </div>
          </article>
        `;
      }).join('');
      seenNos = new Set(orders.map((o) => o.no));
    }

    async function loadOrders() {
      const sort = sortEl ? sortEl.value : '';
      const qs = sort ? `?sort=${encodeURIComponent(sort)}` : '';
      try {
        const res = await api('GET', '/api/orders' + qs);
        if (!res.ok) return;
        orders = res.orders || [];
        fetchedAt = Date.now();
        if (cntEl) cntEl.textContent = String(res.open_count ?? orders.length);
        const sig = orders.map((o) => `${o.no}|${o.state}|${o.source}|${o.amount}`).join(';');
        if (sig !== lastSig) {
          lastSig = sig;
          renderOrders();
        } else {
          // update countdown baselines without flickering DOM
          orders.forEach((o) => {
            const card = ordersEl.querySelector(`.ocard[data-no="${o.no}"]`);
            if (!card) return;
            const te = card.querySelector('.o-time');
            const bi = card.querySelector('.bar i');
            if (te) { te.dataset.exp = o.expires_in; te.dataset.res = o.res_in || 0; }
            if (bi) { bi.dataset.exp = o.expires_in; }
          });
        }
      } catch (_) {}
    }

    function tick() {
      const elapsed = (Date.now() - fetchedAt) / 1000;
      ordersEl.querySelectorAll('.ocard').forEach((card) => {
        const te = card.querySelector('.o-time');
        const bi = card.querySelector('.bar i');
        if (te) {
          const st = te.dataset.state;
          const pct = te.dataset.pct;
          if (st === 'available') {
            const rem = Math.max(0, Number(te.dataset.exp) - elapsed);
            te.textContent = fmtTime(rem);
          } else if (st === 'mine') {
            const rem = Math.max(0, Number(te.dataset.res) - elapsed);
            te.textContent = `Yours · ${fmtTime(rem)}`;
          }
        }
        if (bi) {
          const life = Number(bi.dataset.life) || 240;
          const rem = Math.max(0, Number(bi.dataset.exp) - elapsed);
          const pct = Math.max(0, Math.min(100, (rem / life) * 100));
          bi.style.width = `${pct.toFixed(1)}%`;
          bi.classList.toggle('is-urgent', pct < 20);
          bi.classList.toggle('is-mid', pct >= 20 && pct < 45);
        }
      });
    }

    function closeModal() {
      if (modal) modal.classList.add('hidden');
      if (modalTimer) { clearInterval(modalTimer); modalTimer = null; }
      activeOrderNo = null;
    }

    async function openOrderModal(orderNo) {
      try {
        const r = await api('POST', '/api/orders/reserve', { order_no: orderNo });
        if (!r.ok) {
          alert(r.error || 'Could not reserve order');
          loadOrders();
          return;
        }
        const detail = await api('GET', `/api/orders/${encodeURIComponent(orderNo)}`);
        if (!detail.ok) {
          alert(detail.error || 'Order unavailable');
          loadOrders();
          return;
        }
        const o = detail.order;
        const cached = orders.find((x) => x.no === o.no);
        const totalCredit = Number(o.amount) + Number(o.commission);
        activeOrderNo = o.no;
        if (mAmt) mAmt.textContent = fmtINR(o.amount);
        if (mAmtRow) mAmtRow.textContent = fmtINR(o.amount);
        if (mReturn) mReturn.textContent = fmtINR(totalCredit);
        if (mTotal) mTotal.textContent = fmtINR(totalCredit);
        if (mComm) mComm.textContent = `+${fmtINR(o.commission)} (${o.comm_pct}%)`;
        if (mSrc) mSrc.textContent = o.source;
        if (mSrcPill) mSrcPill.textContent = o.source;
        if (mOrdNo) mOrdNo.textContent = o.no;
        if (mLogo) {
          mLogo.src = (cached && cached.logo) ? cached.logo : '/assets/img/logo.png';
          mLogo.alt = o.source;
        }
        if (mNo) mNo.value = o.no;
        if (mNote) {
          mNote.textContent = detail.fulfillment_mode === 'auto'
            ? 'Payments are automatically verified after you submit your UTR reference, and both your deposit and commission are credited straight to your wallet.'
            : 'After you complete the UPI transfer and submit your UTR reference, our verification team reviews it and credits both your deposit and commission directly to your wallet.';
        }
        if (mPay) mPay.disabled = false;

        modalResEndsAt = Date.now() + (o.res_in || 180) * 1000;
        if (mLeft) mLeft.textContent = fmtTime(o.res_in || 180);
        if (modal) modal.classList.remove('hidden');

        if (modalTimer) clearInterval(modalTimer);
        modalTimer = setInterval(() => {
          const left = Math.max(0, Math.floor((modalResEndsAt - Date.now()) / 1000));
          if (mLeft) mLeft.textContent = fmtTime(left);
          if (left <= 0) {
            closeModal();
            loadOrders();
          }
        }, 500);
        loadOrders();
      } catch (err) {
        alert('Network error while reserving order');
      }
    }

    ordersEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-accept]');
      if (!btn || btn.disabled) return;
      openOrderModal(btn.getAttribute('data-accept'));
    });

    if (mCancel) {
      mCancel.addEventListener('click', async () => {
        const no = activeOrderNo;
        closeModal();
        if (no) {
          try { await api('POST', '/api/orders/release', { order_no: no }); } catch (_) {}
          loadOrders();
        }
      });
    }

    // Custom sort dropdown
    const sortDd = document.getElementById('sortDd');
    const sortBtn = document.getElementById('sortBtn');
    const sortMenu = document.getElementById('sortMenu');
    const sortVal = document.getElementById('sortVal');
    if (sortDd && sortBtn && sortMenu && sortEl) {
      sortBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = sortDd.classList.toggle('open');
        sortMenu.classList.toggle('hidden', !isOpen);
        sortBtn.setAttribute('aria-expanded', String(isOpen));
      });
      sortMenu.addEventListener('click', (e) => {
        const item = e.target.closest('.sortdd-item');
        if (!item) return;
        const val = item.getAttribute('data-val') || '';
        const lbl = item.getAttribute('data-label') || 'Newest first';
        sortEl.value = val;
        if (sortVal) sortVal.textContent = lbl;
        sortMenu.querySelectorAll('.sortdd-item').forEach((b) => b.classList.toggle('on', b === item));
        sortDd.classList.remove('open');
        sortMenu.classList.add('hidden');
        sortBtn.setAttribute('aria-expanded', 'false');
        lastSig = '';
        loadOrders();
      });
      document.addEventListener('click', (e) => {
        if (!sortDd.contains(e.target)) {
          sortDd.classList.remove('open');
          sortMenu.classList.add('hidden');
          sortBtn.setAttribute('aria-expanded', 'false');
        }
      });
    } else if (sortEl) {
      sortEl.addEventListener('change', () => { lastSig = ''; loadOrders(); });
    }

    loadOrders();
    setInterval(() => { if (!document.hidden) loadOrders(); }, 4000);
    setInterval(() => {
      tick();
      // Trigger immediate refresh if any card hits 00:00
      const elapsed = (Date.now() - fetchedAt) / 1000;
      const expiredNow = orders.some((o) => o.state === 'available' && (o.expires_in - elapsed) <= 0);
      if (expiredNow && !document.hidden) loadOrders();
    }, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadOrders(); });
  }

  // Profile picture upload (client-side resize to crisp 200x200 JPEG)
  const avatarInput = document.getElementById('avatarInput');
  if (avatarInput) {
    avatarInput.addEventListener('change', () => {
      const file = avatarInput.files && avatarInput.files[0];
      if (!file) return;
      const statusEl = document.getElementById('avatarStatus');
      const box = document.getElementById('profAvatar');
      if (statusEl) {
        statusEl.textContent = 'Uploading photo...';
        statusEl.classList.remove('hidden');
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = async () => {
          const canvas = document.createElement('canvas');
          const size = 200;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          try {
            const res = await api('POST', '/profile/avatar', { avatar_data: dataUrl });
            if (res && res.ok) {
              if (box) box.innerHTML = `<img id="profAvatarImg" src="${res.avatar_data}" alt="Profile">`;
              if (statusEl) {
                statusEl.textContent = 'Profile picture updated ✓';
                setTimeout(() => statusEl.classList.add('hidden'), 2200);
              }
            } else if (statusEl) {
              statusEl.textContent = (res && res.error) || 'Could not upload photo.';
            }
          } catch (_) {
            if (statusEl) statusEl.textContent = 'Upload failed. Try again.';
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Withdraw page logic
  const wdForm = document.getElementById('wdForm');
  if (wdForm) {
    const boxUpi = document.getElementById('box-upi');
    const boxBank = document.getElementById('box-bank');
    const cModal = document.getElementById('confirmModal');
    const cMethod = document.getElementById('c-method');
    const cTo = document.getElementById('c-to');
    const cAmt = document.getElementById('c-amt');
    const cBack = document.getElementById('c-back');
    const cOk = document.getElementById('c-ok');
    let confirmed = false;

    function syncMethod() {
      const sel = wdForm.querySelector('input[name="method"]:checked');
      const isBank = sel && sel.value === 'bank';
      if (boxUpi) {
        boxUpi.classList.toggle('hidden', isBank);
        boxUpi.querySelectorAll('input').forEach((i) => { i.disabled = isBank; });
      }
      if (boxBank) {
        boxBank.classList.toggle('hidden', !isBank);
        boxBank.querySelectorAll('input').forEach((i) => { i.disabled = !isBank; });
      }
    }

    wdForm.querySelectorAll('input[name="method"]').forEach((r) => {
      r.addEventListener('change', syncMethod);
    });
    syncMethod();

    wdForm.addEventListener('submit', (e) => {
      if (confirmed) return;
      e.preventDefault();
      const sel = wdForm.querySelector('input[name="method"]:checked');
      const method = sel ? sel.value : 'upi';
      const amt = Number(wdForm.amount.value || 0);
      if (method === 'bank') {
        const a1 = wdForm.account.value.trim();
        const a2 = wdForm.account2.value.trim();
        if (a1 !== a2) {
          alert('Account numbers do not match.');
          return;
        }
        if (cMethod) cMethod.textContent = 'Bank transfer';
        if (cTo) cTo.textContent = `${wdForm.holder.value.trim()} · ${wdForm.bank.value.trim()} (${a1.slice(-4)})`;
      } else {
        if (cMethod) cMethod.textContent = 'UPI';
        if (cTo) cTo.textContent = wdForm.upi_id.value.trim();
      }
      if (cAmt) cAmt.textContent = fmtINR(amt);
      if (cModal) cModal.classList.remove('hidden');
    });

    if (cBack && cModal) cBack.addEventListener('click', () => cModal.classList.add('hidden'));
    if (cOk) {
      cOk.addEventListener('click', () => {
        confirmed = true;
        wdForm.submit();
      });
    }
  }
})();
