# tevau-mock

Dev-only CLI that inserts mock Tevau rows into the **local** Mongo used by wallet-be and admin-be, and wipes them again. Refuses any non-local `MONGO_URI`.

```
npm install
npm run mock -- scenarios
npm run mock -- seed refund-to-send [--env ../tonpass-wallet-admin-be/.env]
npm run mock -- list
npm run mock -- wipe
```

Full docs come later (see tasks/2026-12-17-tevau-seeder/PLAN.md).
