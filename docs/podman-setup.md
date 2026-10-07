# Coalrr Next.js — Podman Pod Setup Guide (Option B)

This document provides a complete guide for running the **Coalrr Next.js** application using **Native Podman Pods** (Option B).

---

## 1. Overview & Architecture

### What is a Podman Pod?
In Podman, a **Pod** is a group of one or more containers that share the same network namespace, IPC namespace, and port mappings—modeled directly after Kubernetes Pods.

### Why Option B (Podman Pods)?
1. **Localhost Loopback**: All containers in the pod communicate securely via `localhost`.
   - Next.js connects to PostgreSQL via `localhost:5432`
   - Next.js/BullMQ connects to Redis via `localhost:6379`
2. **Security**: PostgreSQL and Redis do not need their ports published to the host machine or public network; only the application port (`3000`) or reverse proxy (`80/443`) needs to be published on the host.
3. **Daemonless & Rootless**: Runs entirely in user space without requiring root privileges or a Docker daemon.
4. **Kubernetes Portability**: You can export the pod directly to Kubernetes YAML using `podman generate kube` and run it anywhere with `podman play kube`.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        POD: coalrr-pod                                  │
│                                                                        │
│   Host Port :3000 ─────────────┐                                       │
│                                ▼                                       │
│                    ┌──────────────────────┐                            │
│                    │   coalrr-app         │                            │
│                    │   (Next.js Standalone│                            │
│                    │    Port 3000)        │                            │
│                    └───────────┬──────────┘                            │
│                                │ (enqueues jobs)                       │
│             ┌──────────────────┴──────────────────┐                    │
│             │ (communicates over localhost)       │                    │
│             ▼                                     ▼                    │
│   ┌───────────────────┐                 ┌───────────────────┐          │
│   │  coalrr-postgres  │                 │   coalrr-redis    │          │
│   │  (Port 5432)      │                 │   (Port 6379)     │          │
│   └─────────┬─────────┘                 └─────────┬─────────┘          │
│             │                                     ▲                    │
│             │                                     │ (consumes jobs)    │
│             │                           ┌─────────┴─────────┐          │
│             │                           │   coalrr-worker   │          │
│             │                           │   (BullMQ Worker) │          │
│             │                           └─────────┬─────────┘          │
│             │                                     │ (shared uploads)   │
└─────────────┼─────────────────────────────────────┼────────────────────┘
              ▼                                     ▼
     Volume: coalrr_pgdata                 Volume: coalrr_uploads / redisdata
```

---

## 2. Prerequisites

1. **Podman** installed:
   - **Linux**: `sudo apt install podman` (Debian/Ubuntu) or `sudo dnf install podman` (RHEL/Fedora)
   - **Windows / macOS**: Podman Desktop or `podman machine init && podman machine start`
2. Rootless subuid/subgid configured (standard on Linux distributions with Podman).

---

## 3. Persistent Volumes Setup

Create named volumes for data persistence:

```bash
# 1. PostgreSQL data
podman volume create coalrr_pgdata

# 2. Redis data (BullMQ job queues)
podman volume create coalrr_redisdata

# 3. Application uploaded documents / files
podman volume create coalrr_uploads
```

> **Note on SELinux**: On RHEL/CentOS/Fedora systems, mounting volumes requires the `:Z` flag to set the correct SELinux container labels.

---

## 4. Environment Configuration

Create an environment file for the container (e.g., `.env.podman` or your production `.env`):

```ini
NODE_ENV=production
PORT=3000
HOSTNAME=0.0.0.0

# Database connects through localhost inside the pod
DATABASE_URL="postgresql://coalrr_admin:StrongPassword123@localhost:5432/coalrr_db?schema=public"

# Redis for BullMQ background jobs
REDIS_URL="redis://localhost:6379"

# Storage
STORAGE_PROVIDER="LOCAL"
UPLOAD_MAX_SIZE_MB=25
UPLOAD_MAX_FILES=10

# Security / Hashing (ensure minimum 32 random characters for production)
PAN_HASH_PEPPER="replace-with-a-secure-32-char-random-salt-1"
AADHAAR_HASH_PEPPER="replace-with-a-secure-32-char-random-salt-2"

# Public URL
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

---

## 5. Step-by-Step Pod Setup

### Step 5.1: Create the Pod
Create the shared pod exposing only port `3000` (or `80` if binding directly to HTTP):

```bash
podman pod create \
  --name coalrr-pod \
  -p 3000:3000
```

*(Optional: If you need to access PostgreSQL or Redis directly from your host for debugging/GUI tools like DBeaver, add `-p 5432:5432 -p 6379:6379` to the pod creation command).*

---

### Step 5.2: Start PostgreSQL in the Pod

```bash
podman run -d \
  --pod coalrr-pod \
  --name coalrr-postgres \
  --restart unless-stopped \
  -e POSTGRES_DB=coalrr_db \
  -e POSTGRES_USER=coalrr_admin \
  -e POSTGRES_PASSWORD=StrongPassword123 \
  -v coalrr_pgdata:/var/lib/postgresql/data:Z \
  docker.io/library/postgres:16-alpine
```

---

### Step 5.3: Start Redis in the Pod (BullMQ)

```bash
podman run -d \
  --pod coalrr-pod \
  --name coalrr-redis \
  --restart unless-stopped \
  -v coalrr_redisdata:/data:Z \
  docker.io/library/redis:7-alpine redis-server --appendonly yes
```

---

### Step 5.4: Build the Coalrr Next.js Image

Build the container image using the project's [Containerfile](file:///d:/coalrrnextjs/Containerfile):

```bash
podman build -t coalrr-app:latest -f Containerfile .
```

---

### Step 5.5: Run DB Migrations / Schema Sync (One-off)

Before starting the main app server, verify or run migrations using a transient container inside the pod:

```bash
podman run --rm \
  --pod coalrr-pod \
  --env-file .env.podman \
  coalrr-app:latest \
  npx prisma migrate deploy
```

---

### Step 5.6: Start the Coalrr Next.js Application in the Pod

```bash
podman run -d \
  --pod coalrr-pod \
  --name coalrr-app \
  --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads:Z \
  coalrr-app:latest
```

The application is now running at `http://localhost:3000`!

---

### Step 5.7: Start the BullMQ Worker in the Pod

Start the background worker container to consume and process asynchronous jobs (PDF/DOCX generation, audit log archiving, outbox event sweeps):

```bash
podman run -d \
  --pod coalrr-pod \
  --name coalrr-worker \
  --restart unless-stopped \
  --env-file .env.podman \
  -v coalrr_uploads:/app/uploads:Z \
  coalrr-app:latest \
  node worker.js
```

---

## 6. One-Command Deployment via Kubernetes YAML (`podman play kube`)

Podman supports declarative pod deployment using standard Kubernetes YAML syntax.

Save the following specification as `coalrr-pod.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: coalrr-pod
spec:
  containers:
    # 1. PostgreSQL Database
    - name: coalrr-postgres
      image: docker.io/library/postgres:16-alpine
      env:
        - name: POSTGRES_DB
          value: coalrr_db
        - name: POSTGRES_USER
          value: coalrr_admin
        - name: POSTGRES_PASSWORD
          value: StrongPassword123
      volumeMounts:
        - mountPath: /var/lib/postgresql/data
          name: pgdata

    # 2. Redis Cache & BullMQ Queue
    - name: coalrr-redis
      image: docker.io/library/redis:7-alpine
      command: ["redis-server", "--appendonly", "yes"]
      volumeMounts:
        - mountPath: /data
          name: redisdata

    # 3. Next.js Standalone Application
    - name: coalrr-app
      image: localhost/coalrr-app:latest
      env:
        - name: NODE_ENV
          value: production
        - name: PORT
          value: "3000"
        - name: DATABASE_URL
          value: postgresql://coalrr_admin:StrongPassword123@localhost:5432/coalrr_db?schema=public
        - name: REDIS_URL
          value: redis://localhost:6379
        - name: STORAGE_PROVIDER
          value: LOCAL
        - name: PAN_HASH_PEPPER
          value: replace-with-a-secure-32-char-random-salt-1
        - name: AADHAAR_HASH_PEPPER
          value: replace-with-a-secure-32-char-random-salt-2
      ports:
        - containerPort: 3000
          hostPort: 3000
      volumeMounts:
        - mountPath: /app/uploads
          name: uploads

    # 4. BullMQ Background Worker Container
    - name: coalrr-worker
      image: localhost/coalrr-app:latest
      command: ["node", "worker.js"]
      env:
        - name: NODE_ENV
          value: production
        - name: DATABASE_URL
          value: postgresql://coalrr_admin:StrongPassword123@localhost:5432/coalrr_db?schema=public
        - name: REDIS_URL
          value: redis://localhost:6379
        - name: STORAGE_PROVIDER
          value: LOCAL
        - name: PAN_HASH_PEPPER
          value: replace-with-a-secure-32-char-random-salt-1
        - name: AADHAAR_HASH_PEPPER
          value: replace-with-a-secure-32-char-random-salt-2
      volumeMounts:
        - mountPath: /app/uploads
          name: uploads

  volumes:
    - name: pgdata
      persistentVolumeClaim:
        claimName: coalrr_pgdata
    - name: redisdata
      persistentVolumeClaim:
        claimName: coalrr_redisdata
    - name: uploads
      persistentVolumeClaim:
        claimName: coalrr_uploads
```

### Launch the Pod with One Command:
```bash
podman play kube coalrr-pod.yaml
```

### Stop and Teardown the Pod:
```bash
podman play kube --down coalrr-pod.yaml
```

---

## 7. Pod Lifecycle & Operational Commands

| Operation | Command |
| :--- | :--- |
| **Check Pod Status** | `podman pod ps` |
| **List Containers in Pod** | `podman ps --pod` |
| **View App Logs** | `podman logs -f coalrr-app` |
| **View Worker Logs** | `podman logs -f coalrr-worker` |
| **View Postgres Logs** | `podman logs -f coalrr-postgres` |
| **View Redis Logs** | `podman logs -f coalrr-redis` |
| **Restart App Only** | `podman restart coalrr-app` |
| **Restart Worker Only** | `podman restart coalrr-worker` |
| **Restart Entire Pod** | `podman pod restart coalrr-pod` |
| **Stop Entire Pod** | `podman pod stop coalrr-pod` |
| **Remove Pod & Containers** | `podman pod rm -f coalrr-pod` |

---

## 8. Systemd Integration (Auto-start on Host Boot)

In production Linux environments, rootless Podman integrates directly with `systemd`:

```bash
# Generate systemd service files for the pod
mkdir -p ~/.config/systemd/user
cd ~/.config/systemd/user
podman generate systemd --name coalrr-pod --files

# Enable and start the systemd service
systemctl --user daemon-reload
systemctl --user enable --now pod-coalrr-pod.service

# Enable lingering so user services run without an active SSH session
loginctl enable-linger $USER
```

---

## 9. Troubleshooting & FAQ

### Issue: Cannot connect to PostgreSQL from the Next.js container
- **Cause**: Using `host.containers.internal` or Docker-style bridge aliases.
- **Fix**: Because all containers share the pod network in Option B, the address **must** be `localhost:5432`.

### Issue: Permission denied when writing to `/app/uploads`
- **Cause**: Rootless UID mapping or missing SELinux volume context.
- **Fix**: Mount the volume with the `:Z` suffix (`-v coalrr_uploads:/app/uploads:Z`) and verify the container runner is `USER node` (UID 1000/1001).

### Issue: OpenSSL / Prisma engine error on startup
- **Cause**: Minimal Linux base missing `libssl`.
- **Fix**: The [Containerfile](file:///d:/coalrrnextjs/Containerfile) uses `node:22-bookworm-slim` with `apt-get install -y openssl`, ensuring complete ABI compatibility with Prisma 7.
