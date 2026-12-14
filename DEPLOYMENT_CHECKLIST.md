# Staple Production Deployment Checklist

## 1. Required Environment Variables (`server/.env`)
- `NODE_ENV=production`
- `PORT=5055`
- `MONGO_URI` — MongoDB replica set / Atlas URI
- `JWT_ACCESS_SECRET` — Random secret (>= 32 bytes)
- `OTP_HMAC_SECRET` — Separate random secret (>= 32 bytes)
- `TWO_FACTOR_ENCRYPTION_KEY` — 32-byte secret for AES-256-GCM TOTP secrets
- `FRONTEND_URL` & `CORS_ORIGIN` — Comma-separated allowed origins (no `*` in production)
- `REDIS_URL` — Redis connection URL (for rate limiting, caching, and BullMQ)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — Web Push VAPID keys
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — Transactional email SMTP
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloud media storage

## 2. Database Index Synchronization
Run idempotent index sync before routing production traffic:
```bash
cd server
npm run db:sync-indexes
```

## 3. Health & Readiness Probes
- **Liveness:** `GET /health/live` -> `200 OK`
- **Readiness:** `GET /health/ready` -> `200 OK` (verifies MongoDB & Redis pings; `503` otherwise)

## 4. Build & Container Verification
```bash
cd client && npm run build
cd ../server && npm test
```
