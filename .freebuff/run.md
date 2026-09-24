# COALRR Dev Server Run Doc

## Reproduce artifacts
1. Env: this project uses a committed `.env` at repo root (no `.env.local` exists). For a fresh checkout, copy `.env` from the main checkout or secret store — never commit real secrets.
2. Dependencies: `npm install` (package-lock.json present). Verify `node_modules/.bin/next` exists.
3. Database: Prisma/Postgres reachable per `.env`; run `npx prisma generate` if `node_modules/.prisma` is missing.

## Start the dev server
```powershell
powershell -NoProfile -Command "Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','dev' -RedirectStandardOutput 'D:\coalrrnextjs\.freebuff\preview-e3001889-0f09-4c78-b1ba-deb23c13a0ad.log' -RedirectStandardError 'D:\coalrrnextjs\.freebuff\preview-e3001889-0f09-4c78-b1ba-deb23c13a0ad.log.err' -WindowStyle Hidden"
```

## Verify
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000
```
Should return `200`.

## Port
- Default: 3000
- Log: `.freebuff/preview-e3001889-0f09-4c78-b1ba-deb23c13a0ad.log`
