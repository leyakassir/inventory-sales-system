# SITEK ERP Backend

NestJS API backed by PostgreSQL and Prisma.

## Local setup

```powershell
Copy-Item .env.example .env
npm install
npx prisma migrate deploy
npm run start:dev
```

Set `DATABASE_URL`, `FRONTEND_ORIGIN`, and optional `PORT` in `.env`.

## Validation

```powershell
npm run build
npm run lint
npm test
npm run test:e2e
```

## Production

```powershell
npx prisma generate
npm run build
npm run migrate:deploy
npm run start:prod
```

The backend automatically accepts database and frontend settings from environment variables. The public health check is `GET /health`.
