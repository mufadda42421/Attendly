# Attendly

Universal attendance management SaaS. Next.js (TypeScript) + Tailwind + Prisma + PostgreSQL.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the local embedded PostgreSQL (port 5433):

   ```bash
   npm run db:start
   ```

3. Generate Prisma client, apply migrations, and seed demo data:

   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```

   Or run everything at once:

   ```bash
   npm run setup
   ```

4. Start the dev server:

   ```bash
   npm run dev
   ```

   Open http://127.0.0.1:3000

## Demo accounts

Password for all demo accounts: `Demo@12345` (platform admin uses `Admin@12345`).

- Platform admin: `admin@attendly.local`
- Northwind (office): `admin@northwind.test`, `manager@northwind.test`, `employee@northwind.test`, `hr@northwind.test`
- Greenwood (school): `principal@greenwood.test`, `teacher@greenwood.test`, `parent@greenwood.test`
- CityCare (hospital): `admin@citycare.test`, `hr@citycare.test`
- TechConf (event): `admin@techconf.test`, `ops@techconf.test`
- BrightStars (coaching): `owner@brightstars.test`

## Scripts

- `npm run dev` — dev server on 127.0.0.1:3000
- `npm run build` — production build
- `npm run typecheck` — TypeScript check
- `npm run db:start` / `npm run db:stop` — local PostgreSQL
- `npm run db:seed` — seed demo data

## Environment

See `.env.example`. Key vars: `DATABASE_URL`, `SESSION_SECRET`, `PASSWORD_PEPPER`. Optional: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`.

## License

MIT. See `LICENSE`.

## Contact

jaorawalamuaddal7@gmail.com