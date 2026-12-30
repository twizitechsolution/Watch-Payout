# Watch Payout — aaPanel VPS Deployment Guide

Zero external npm dependencies! Built on **Node.js built-in `http`, `crypto`, and `node:sqlite`**.

## Requirements
- **Node.js v22.5+** (recommended **v24** or **v26** — required for built-in `node:sqlite`)
- **aaPanel** with **Nginx** (and optional **PM2 Manager**)

## Steps in aaPanel
1. **SSH into your VPS** and clone the repo:
   ```bash
   cd /www/wwwroot
   git clone https://github.com/twizitechsolution/Watch-Payout.git watchpayout
   cd watchpayout
   ```
2. **Start with PM2:**
   ```bash
   pm2 start ecosystem.config.js
   pm2 save
   pm2 startup
   ```
   *(Server listens on `http://127.0.0.1:3100` — SQLite DB `watchpayout.db` is created automatically on first boot.)*
3. **Add Website + Reverse Proxy in aaPanel:**
   - Website → **Add site** → enter your domain (e.g. `yourdomain.com`)
   - Enable **SSL** (Let's Encrypt)
   - Site settings → **Reverse proxy** → **Add reverse proxy**:
     - Target URL: `http://127.0.0.1:3100`
     - Send Domain: `$host`
4. **Update later from GitHub:**
   ```bash
   cd /www/wwwroot/watchpayout
   git pull origin main
   pm2 restart watchpayout
   ```

## Default Accounts (change passwords after login!)
- **Admin Panel (`/admin`):** `9999999999` / `admin123`
- **Sample User (`/`):** `8280472590` / `123456`
