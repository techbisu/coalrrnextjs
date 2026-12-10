# Coalrr Next.js — Podman Setup & Runner Guide

This guide covers building, running, and rebuilding the **Coalrr Next.js** application stack using **Podman** (with **Redis**, **BullMQ Worker**, and **ngrok**).

> **Quick Navigation**
> - [1. Quick Rebuild & Redeploy (Day-to-Day)](#1-quick-rebuild--redeploy-day-to-day)
> - [2. First-Time Runner Setup (`--network host` + Host PostgreSQL + ngrok)](#2-first-time-runner-setup---network-host--host-postgresql--ngrok)
> - [3. Image Build Options (`Containerfile.standalone` vs `Containerfile`)](#3-image-build-options-containerfilestandalone-vs-containerfile)
> - [4. Alternative: Self-Contained Podman Pod (`coalrr-pod` + Containerized PostgreSQL)](#4-alternative-self-contained-podman-pod-coalrr-pod--containerized-postgresql)
> - [5. Runner Lifecycle & Verification Commands](#5-runner-lifecycle--verification-commands)
> - [6. Document Engine (LibreOffice) & Antivirus (ClamAV)](#6-document-engine-libreoffice--antivirus-clamav)
> - [7. Systemd Integration (Linux Auto-Start)](#7-systemd-integration-linux-auto-start)
> - [8. Troubleshooting & FAQ](#8-troubleshooting--faq)

---

## Architecture Overview

Choose the runner mode that matches your environment:

| Mode | Best For | Database | Networking |
| :--- | :--- | :--- | :--- |
| **Host-Network Runner (Recommended on Windows/WSL2)** | Local production preview, ngrok sharing, fast rebuilds | Existing PostgreSQL on host (`127.0.0.1:5432` or `:5433`) | `--network host` across `coalrr-redis`, `coalrr-app`, `coalrr-worker`, `coalrr-ngrok` |
| **Podman Pod (`coalrr-pod` / `podman play kube`)** | Linux servers, isolated staging, self-contained DB | Containerized `coalrr-postgres` inside pod | Shared pod network (`localhost` inside pod) |

```text
Host Machine (Windows / Linux)
├── PostgreSQL (Host port 5432 / 5433)
└── Podman (--network host)
    ├── coalrr-redis   (redis:7-alpine, port 6379, volume: coalrr_redisdata)
    ├── coalrr-app     (localhost/coalrr-app:latest -> node server.js, port 3000, volume: coalrr_uploads)
    ├── coalrr-worker  (localhost/coalrr-app:latest -> node worker.js, volume: coalrr_uploads)
    └── coalrr-ngrok   (ngrok/ngrok:latest -> http 3000, inspector port 4040)
```

---

## 1. Quick Rebuild & Redeploy (Day-to-Day)

Use this workflow whenever application code, Prisma schema, or worker jobs change. `coalrr-redis` and `coalrr-ngrok` stay running—only `coalrr-app` and `coalrr-worker` need to be recreated.

### Step 1: Build Standalone Bundle + Worker on Host

`npm run build` in [package.json](file:///d:/coalrrnextjs/package.json) automatically runs:
1. `prisma generate`
2. `next build` (outputs `.next/standalone`)
3. Copies `.next/static` and `public` into `.next/standalone`
4. `npm run build:worker` (bundles `.next/standalone/worker.js` via `esbuild`)

```powershell
npm run build
```

*(If you only changed background job handlers in `src/core/jobs/` and not Next.js routes, you can run `npm run build:worker` instead of a full `npm run build`.)*

### Step 2: Rebuild the Standalone Image (~15 seconds)

```powershell
podman build -t localhost/coalrr-app:latest -f Containerfile.standalone .
```

### Step 3: Recreate `coalrr-app` and `coalrr-worker`

Make sure no Windows `next dev` process is occupying port `3000` (see [Port 3000 EADDRINUSE](#issue-coalrr-app-crash-loops-with-eaddrinuse-00003000-or-ngrok-shows-turbopack-next-dev-errors)), then replace the app and worker containers:

#### Windows (PowerShell)
```powershell
podman rm -f coalrr-app coalrr-worker

podman run -d --name coalrr-app --network host --restart unless-stopped `
  --env-file .env.podman `
  -v coalrr_uploads:/app/uploads `
  localhost/coalrr-app:latest

podman run -d --name coalrr-worker --network host --restart unless-stopped `
  --env-file .env.podman `
  -v coalrr_uploads:/app/uploads `
  localhost/coalrr-app:latest node worker.js
```

#### Linux / macOS (Bash)
```bash
podman rm -f coalrr-app coalrr-worker

podman run -d --name coalrr-app --network host --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads \
  localhost/coalrr-app:latest

podman run -d --name coalrr-worker --network host --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads \
  localhost/coalrr-app:latest node worker.js
```

### Step 4: Verify Startup & Public URL

```powershell
podman ps --format "table {{.Names}}`t{{.Status}}`t{{.Ports}}"
podman logs --tail 20 coalrr-app
(Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels").tunnels | Select-Object public_url, @{N='addr';E={$_.config.addr}}
```

---

## 2. First-Time Runner Setup (`--network host` + Host PostgreSQL + ngrok)

### 2.1 Prerequisites

1. **Podman** installed:
   - **Windows / macOS**: Podman Desktop or `podman machine init` followed by `podman machine start`
   - **Linux**: `sudo apt install podman` (Debian/Ubuntu) or `sudo dnf install podman` (RHEL/Fedora)
2. **PostgreSQL** running on the host (e.g., port `5432` or `5433`) and accessible via `127.0.0.1` from WSL2/host-networked containers.
3. **ngrok** authenticated config file on host:
   - **Windows**: `%LOCALAPPDATA%\ngrok\ngrok.yml` (created by `ngrok config add-authtoken <TOKEN>`)
   - **Linux / macOS**: `~/.config/ngrok/ngrok.yml`

Check Podman machine status on Windows/macOS:
```powershell
podman machine list
# If stopped:
podman machine start
```

### 2.2 Persistent Volumes

```powershell
podman volume create coalrr_redisdata
podman volume create coalrr_uploads
```

> **SELinux Note (RHEL/Fedora/CentOS)**: Add `:Z` to volume mounts (e.g., `-v coalrr_uploads:/app/uploads:Z`). On Windows WSL2, omit `:Z`.

### 2.3 Environment File (`.env.podman`)

Create `.env.podman` in the repo root (never commit real secrets). See [.env.example](file:///d:/coalrrnextjs/.env.example) for all supported variables:

```ini
NODE_ENV=production
PORT=3000
HOSTNAME=0.0.0.0

# Connects to host PostgreSQL (use 5432 or 5433 matching your local PostgreSQL port)
DATABASE_URL="postgresql://postgres:YOUR_LOCAL_DB_PASSWORD@127.0.0.1:5432/coalrr?schema=public"

# Local Redis container
REDIS_URL="redis://127.0.0.1:6379"

# Storage & PDF Engine
STORAGE_PROVIDER="LOCAL"
UPLOAD_MAX_SIZE_MB=25
UPLOAD_MAX_FILES=10
LIBREOFFICE_PATH="/usr/bin/soffice"

# Auth & Cryptography (minimum 32 random chars each in production)
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="replace-with-a-secure-32-char-random-secret"
ENCRYPTION_SECRET="replace-with-a-secure-32-char-random-key"
PAN_HASH_SECRET="replace-with-a-secure-32-char-random-hmac-secret"
PAN_HASH_PEPPER="replace-with-a-secure-32-char-random-salt-1"
AADHAAR_HASH_PEPPER="replace-with-a-secure-32-char-random-salt-2"

# Public URL (set to your ngrok URL or http://localhost:3000)
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

### 2.4 Build & Start All 4 Runner Containers

#### Windows (PowerShell)
```powershell
# 1. Build standalone output + container image
npm run build
podman build -t localhost/coalrr-app:latest -f Containerfile.standalone .

# 2. Start Redis
podman run -d --name coalrr-redis --network host --restart unless-stopped `
  -v coalrr_redisdata:/data `
  docker.io/library/redis:7-alpine redis-server --appendonly yes

# 3. Start Next.js App Server
podman run -d --name coalrr-app --network host --restart unless-stopped `
  --env-file .env.podman `
  -v coalrr_uploads:/app/uploads `
  localhost/coalrr-app:latest

# 4. Start BullMQ Background Worker
podman run -d --name coalrr-worker --network host --restart unless-stopped `
  --env-file .env.podman `
  -v coalrr_uploads:/app/uploads `
  localhost/coalrr-app:latest node worker.js

# 5. Start ngrok Tunnel (mounts Windows host ngrok.yml for auth)
podman run -d --name coalrr-ngrok --network host --restart unless-stopped `
  -v "$env:LOCALAPPDATA\ngrok\ngrok.yml:/etc/ngrok.yml:ro" `
  docker.io/ngrok/ngrok:latest http 3000 --host-header=localhost:3000 --config=/etc/ngrok.yml
```

#### Linux / macOS (Bash)
```bash
# 1. Build standalone output + container image
npm run build
podman build -t localhost/coalrr-app:latest -f Containerfile.standalone .

# 2. Start Redis
podman run -d --name coalrr-redis --network host --restart unless-stopped \
  -v coalrr_redisdata:/data \
  docker.io/library/redis:7-alpine redis-server --appendonly yes

# 3. Start Next.js App Server
podman run -d --name coalrr-app --network host --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads \
  localhost/coalrr-app:latest

# 4. Start BullMQ Background Worker
podman run -d --name coalrr-worker --network host --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads \
  localhost/coalrr-app:latest node worker.js

# 5. Start ngrok Tunnel (mounts host ngrok.yml for auth)
podman run -d --name coalrr-ngrok --network host --restart unless-stopped \
  -v "$HOME/.config/ngrok/ngrok.yml:/etc/ngrok.yml:ro" \
  docker.io/ngrok/ngrok:latest http 3000 --host-header=localhost:3000 --config=/etc/ngrok.yml
```

> **Note on `ngrok` token vs config mount**: If you don't have a host `ngrok.yml`, pass `-e NGROK_AUTHTOKEN="<your-token>"` instead of `-v .../ngrok.yml:/etc/ngrok.yml:ro` and omit `--config=/etc/ngrok.yml`.

---

## 3. Image Build Options (`Containerfile.standalone` vs `Containerfile`)

| Feature | [Containerfile.standalone](file:///d:/coalrrnextjs/Containerfile.standalone) | [Containerfile](file:///d:/coalrrnextjs/Containerfile) |
| :--- | :--- | :--- |
| **Use case** | Fast local rebuilds (~15s) | Clean CI/CD or cross-OS builds |
| **Prerequisite** | Run `npm run build` on host first | None (runs `npm ci` + `npm run build` inside container) |
| **Build command** | `podman build -t localhost/coalrr-app:latest -f Containerfile.standalone .` | `podman build --network=host -t localhost/coalrr-app:latest -f Containerfile .` |
| **Base & runtime** | `node:22-bookworm-slim` + OpenSSL + `libreoffice-nogui` + fonts | Same 3-stage output |
| **Context filter** | Uses [.containerignore](file:///d:/coalrrnextjs/.containerignore) (keeps `.next/standalone` & `.next/static`, excludes `node_modules`) | Uses [.containerignore](file:///d:/coalrrnextjs/.containerignore) |

### Important Build Notes
1. **Default `NODE_ENV` in Containerfiles**: Both [Containerfile](file:///d:/coalrrnextjs/Containerfile) and [Containerfile.standalone](file:///d:/coalrrnextjs/Containerfile.standalone) set `ENV NODE_ENV=development` on the runner stage as a fallback. Always pass `--env-file .env.podman` (with `NODE_ENV=production`) or `-e NODE_ENV=production` when running production containers so Next.js and BullMQ (`JobDispatcherService`) run in production mode.
2. **Turbopack Symlink Resolution**: [Containerfile.standalone](file:///d:/coalrrnextjs/Containerfile.standalone) automatically rewrites any host-path symlinks/junctions inside `.next/node_modules` to `/app/node_modules/...` so Windows-built standalone outputs run cleanly inside the Linux container.
3. **Standalone Tracing Config**: [next.config.ts](file:///d:/coalrrnextjs/next.config.ts) sets `output: "standalone"`, `outputFileTracingRoot`, and `outputFileTracingExcludes` (`./uploads/**`, `./tests/**`, `./docs/**`, `./scripts/**`, `./.git/**`) to keep the image compact.
4. **Build Networking (`--network=host`)**: On WSL2 or rootless Linux where `netavark` bridge networking blocks `apt-get` during image builds, add `--network=host` to `podman build`.

---

## 4. Alternative: Self-Contained Podman Pod (`coalrr-pod` + Containerized PostgreSQL)

Use this option on Linux hosts or when you want PostgreSQL running inside Podman alongside Redis, the app, and the worker. In a Podman Pod, all containers share the same network namespace and communicate over `localhost`.

### 4.1 Manual Pod Creation (`podman pod`)

```bash
# 1. Create volumes
podman volume create coalrr_pgdata
podman volume create coalrr_redisdata
podman volume create coalrr_uploads

# 2. Create pod exposing port 3000 (add -p 4040:4040 if running ngrok inside pod)
podman pod create --name coalrr-pod -p 3000:3000 -p 4040:4040

# 3. Start PostgreSQL
podman run -d \
  --pod coalrr-pod \
  --name coalrr-postgres \
  --restart unless-stopped \
  -e POSTGRES_DB=coalrr_db \
  -e POSTGRES_USER=coalrr_admin \
  -e POSTGRES_PASSWORD=StrongPassword123 \
  -v coalrr_pgdata:/var/lib/postgresql/data:Z \
  docker.io/library/postgres:16-alpine

# 4. Start Redis
podman run -d \
  --pod coalrr-pod \
  --name coalrr-redis \
  --restart unless-stopped \
  -v coalrr_redisdata:/data:Z \
  docker.io/library/redis:7-alpine redis-server --appendonly yes

# 5. Start App & Worker (ensure .env.podman points DATABASE_URL to localhost:5432)
podman run -d \
  --pod coalrr-pod \
  --name coalrr-app \
  --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads:Z \
  localhost/coalrr-app:latest

podman run -d \
  --pod coalrr-pod \
  --name coalrr-worker \
  --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads:Z \
  localhost/coalrr-app:latest node worker.js
```

### 4.2 Declarative YAML Manifests (`podman play kube` / `podman compose`)

The repository also includes reference manifests (review and populate secrets before running):
- [coalrr-pod.local.yaml](file:///d:/coalrrnextjs/coalrr-pod.local.yaml) — Pod YAML parameterized with `${DATABASE_URL}`, `${PAN_HASH_PEPPER}`, `${AADHAAR_HASH_PEPPER}`, `${NGROK_AUTHTOKEN}` (connects to host PostgreSQL).
- [coalrr-pod.yaml](file:///d:/coalrrnextjs/coalrr-pod.yaml) — Self-contained Pod YAML template.
- [compose.yaml](file:///d:/coalrrnextjs/compose.yaml) — Docker/Podman Compose definition (`redis`, `app`, `worker`, `ngrok`).

```bash
# Launch from kube YAML
podman play kube coalrr-pod.local.yaml

# Stop & remove pod from kube YAML
podman play kube --down coalrr-pod.local.yaml
```

---

## 5. Runner Lifecycle & Verification Commands

| Operation | Command |
| :--- | :--- |
| **List all containers & status** | `podman ps -a` |
| **List pods (if using Pod mode)** | `podman pod ps` and `podman ps --pod` |
| **View app logs** | `podman logs -f --tail 50 coalrr-app` |
| **View worker logs** | `podman logs -f --tail 50 coalrr-worker` |
| **View Redis logs** | `podman logs -f --tail 50 coalrr-redis` |
| **View ngrok logs** | `podman logs -f --tail 50 coalrr-ngrok` |
| **Get active ngrok public URL (PowerShell)** | `(Invoke-RestMethod http://127.0.0.1:4040/api/tunnels).tunnels.public_url` |
| **Get active ngrok public URL (Bash/curl)** | `curl -s http://127.0.0.1:4040/api/tunnels` |
| **Probe local app** | `Invoke-WebRequest -Uri http://127.0.0.1:3000 -UseBasicParsing` |
| **Restart app only** | `podman restart coalrr-app` |
| **Restart worker only** | `podman restart coalrr-worker` |
| **Restart all 4 runner containers** | `podman restart coalrr-redis coalrr-app coalrr-worker coalrr-ngrok` |
| **Stop all 4 runner containers** | `podman stop coalrr-app coalrr-worker coalrr-ngrok coalrr-redis` |
| **Remove all 4 runner containers (keeps volumes)** | `podman rm -f coalrr-app coalrr-worker coalrr-ngrok coalrr-redis` |

---

## 6. Document Engine (LibreOffice) & Antivirus (ClamAV)

### 6.1 Headless LibreOffice PDF Rendering

The statutory Document Engine injects data and photographs into DOCX templates and converts them to tamper-proof PDFs via [`LibreOfficeConversionAdapter.ts`](file:///d:/coalrrnextjs/src/lib/engines/pdf/LibreOfficeConversionAdapter.ts):
1. Reads `process.env.LIBREOFFICE_PATH` first if set.
2. Auto-discovers `/usr/bin/soffice`, `/usr/local/bin/soffice`, `/usr/bin/libreoffice`, `/usr/lib/libreoffice/program/soffice` on Linux.
3. Auto-discovers standard Windows/macOS install paths during local host dev.

Both [Containerfile](file:///d:/coalrrnextjs/Containerfile) and [Containerfile.standalone](file:///d:/coalrrnextjs/Containerfile.standalone) install:
```bash
libreoffice-nogui fonts-dejavu-core fonts-liberation
```
at `/usr/bin/soffice`. On RPM-based hosts (RHEL/Rocky/Fedora), install `libreoffice-headless libreoffice-writer liberation-serif-fonts liberation-sans-fonts dejavu-sans-fonts`.

> **Why Font Packages are Mandatory**: DOCX templates (Form-I, Form-A, Form-VII, etc.) reference *Times New Roman*, *Arial*, and *Calibri*. `fonts-liberation` provides metric-compatible equivalents so generated PDFs do not overflow tables or render missing glyphs.

### 6.2 File Upload Antivirus Scanning (ClamAV)

Uploads can be scanned via [`ClamAVScanner.ts`](file:///d:/coalrrnextjs/src/modules/file-management/security/ClamAVScanner.ts) when `ENABLE_VIRUS_SCAN=true` and `NODE_ENV=production` (`CLAMAV_HOST:CLAMAV_PORT`, default `127.0.0.1:3310`):

- **Containerized ClamAV**:
  ```powershell
  podman run -d --name coalrr-clamav --network host --restart unless-stopped `
    -e CLAMAV_NO_FRESHCLAMD=false `
    docker.io/clamav/clamav:latest
  ```
- **RHEL / Rocky Linux Host Packages**:
  ```bash
  sudo dnf install -y epel-release
  sudo dnf install -y clamav clamd clamav-update
  sudo freshclam
  sudo sed -i 's/^#TCPSocket 3310/TCPSocket 3310/' /etc/clamd.d/scan.conf
  sudo sed -i 's/^#TCPAddr 127.0.0.1/TCPAddr 127.0.0.1/' /etc/clamd.d/scan.conf
  sudo systemctl enable --now clamd@scan
  ```

---

## 7. Systemd Integration (Linux Auto-Start)

In production Linux environments running `coalrr-pod`:

```bash
mkdir -p ~/.config/systemd/user
cd ~/.config/systemd/user
podman generate systemd --name coalrr-pod --files
systemctl --user daemon-reload
systemctl --user enable --now pod-coalrr-pod.service
loginctl enable-linger $USER
```

---

## 8. Troubleshooting & FAQ

### Issue: `coalrr-app` crash-loops with `EADDRINUSE: 0.0.0.0:3000` (or ngrok shows `next dev` / Turbopack errors)
- **Cause**: On Windows with WSL2, a host `npm run dev` (`next dev`) process is already bound to port `3000`. Because `coalrr-app` uses `--network host`, WSL2 shares port `3000` with Windows, so `coalrr-app` fails with `EADDRINUSE` and `coalrr-ngrok` routes public traffic to the Windows `next dev` server instead of the container.
- **Fix (PowerShell)**:
  ```powershell
  # 1. Find the process holding port 3000
  netstat -ano | findstr :3000

  # 2. Stop the conflicting node.exe process tree (replace <PID>)
  Stop-Process -Id <PID> -Force

  # 3. Restart coalrr-app and verify it binds 0.0.0.0:3000 cleanly
  podman restart coalrr-app
  Start-Sleep -Seconds 3
  podman ps
  podman logs --tail 15 coalrr-app
  ```

### Issue: `podman` fails with `storage.conf: Access is denied` or cannot connect to machine
- **Cause**: Restricted sandbox shell or `podman-machine-default` is stopped after a Windows reboot.
- **Fix**: Run Podman commands in a normal Windows PowerShell terminal and ensure the WSL VM is started:
  ```powershell
  podman machine list
  podman machine start
  ```

### Issue: Cannot connect to PostgreSQL from containers
- **Cause (`--network host` mode)**: `.env.podman` points to the wrong port (e.g., `5432` when Windows PostgreSQL is on `5433`, or vice versa) or PostgreSQL isn't listening on `127.0.0.1`.
- **Cause (Pod mode)**: Using `host.containers.internal` inside a Podman Pod when `coalrr-postgres` is a container in the same pod (must be `localhost:5432`).
- **Fix**: Verify the PostgreSQL listening port on host and update `DATABASE_URL` in `.env.podman`, then recreate `coalrr-app` and `coalrr-worker`.

### Issue: ngrok returns `403` or `Invalid Host Header` on Next.js Server Actions
- **Cause**: Next.js App Router validates `Host` / `Origin` headers on Server Actions.
- **Fix**: Always run ngrok with `--host-header=localhost:3000` (not `rewrite`), as configured in the runner command above.

### Issue: LibreOffice executable not found (`LibreOfficeConversionAdapter`)
- **Cause**: Container image built without `libreoffice-nogui`, or stale container image.
- **Fix**: Rebuild using [Containerfile.standalone](file:///d:/coalrrnextjs/Containerfile.standalone) or [Containerfile](file:///d:/coalrrnextjs/Containerfile) (both include `libreoffice-nogui`, `fonts-dejavu-core`, and `fonts-liberation`).

### Issue: Permission denied writing to `/app/uploads`
- **Cause**: Rootless UID mismatch or missing SELinux label on Linux.
- **Fix**: Mount `-v coalrr_uploads:/app/uploads:Z` on SELinux-enabled Linux systems and ensure the container runs as `USER node`.
