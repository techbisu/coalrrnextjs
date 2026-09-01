# COALRR Dev Server Run Doc

## Reproduce artifacts
1. Copy `.env.local` from the main checkout if missing (already present in this worktree)
2. Dependencies are already installed (`node_modules` present)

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
