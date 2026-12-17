# tevau-mock

Dev-only CLI that inserts realistic Tevau rows into the **local** Mongo that wallet-be and admin-be use, and wipes them again. Built because Tevau is in maintenance, so wallet-be can't create card data. It writes the database directly: no mock Tevau API, no webhooks, no changes to wallet-be or admin-be.

**Never point it at a shared, staging or production database.** It refuses any `MONGO_URI` that isn't `mongodb://` to `localhost` / `127.0.0.1`, before connecting.

## Setup

```
npm install
cp .env.example .env
```

Set `MONGO_URI` in `.env` to the same local Mongo as your admin-be / wallet-be (their `MONGO_URI`), and `TEVAU_BSC_NETWORK` to wallet-be's value (`testnet` → chains row `BSC Testnet`, `mainnet` → `BSC`). `.env` is gitignored. `--env <file>` reads another file instead (relative to where you run the command).

## Commands

```
npm run mock -- scenarios                         # list scenario names
npm run mock -- seed <scenario...>                # one mock user + BSC wallet per scenario
npm run mock -- seed --all                        # every scenario except refund-in-flight
npm run mock -- seed card-active three-ds --user <ObjectId|username|telegramId>   # attach to your own user (repeatable)
npm run mock -- seed refund-in-flight --include-in-flight
npm run mock -- seed ... --now 2026-12-17T08:00:00Z   # pin the clock (tests; see below)
npm run mock -- list                              # mock rows per collection and scenario
npm run mock -- wipe                              # delete every mock row
```

Every command prints `db <name> @ <host:port>` first. `seed` prints, per scenario, the user, the card ids (`MOCK-CARD-…`) and the refund ids.

**Marking.** Every inserted row carries `_mock: { tool: 'tevau-mock', scenario, runId }`, and every invented id starts with `MOCK-`. `wipe` deletes `{ '_mock.tool': 'tevau-mock' }` from the collections it writes (including mock `users` and `wallets`). The tool only inserts; it never updates or deletes rows it didn't create. A failed seed deletes the rows of its own run and names the scenario that failed.

**`--user`.** Attaches every scenario to an existing user so your logged-in frontend shows the data. The user must have an active BSC wallet on the chosen chain for scenarios that pay or are paid (refunds, orders); the tool never creates wallets for real users. A user has one Tevau account: an existing one is reused, and `kyc-unverified` / `kyc-rejected` are then skipped with a warning.

**`--now`.** Pins the run's clock, so the same `--now` builds the same documents (tests use it). wallet-be compares against its own clock, so pinned past times can make rows look expired (e.g. a 3DS check is only "pending" while `expiresAt` is in the future). The same `--now` can't be seeded twice without a `wipe` in between.

## Scenarios

| Name | What it creates | Shows up as |
|---|---|---|
| `refund-to-send` | closed card + pending card_close refund `"40.00"` to the user's wallet | admin: `to_send` |
| `refund-on-hold` | closed card + pending refund `"25.00"` + an Authorization-only purchase `"7.50"` | admin: `on_hold` |
| `refund-late` | closed card + `paid` refund `"10.00"` + a merchant Refund `"12.30"` 30 min after close | admin: `paid` + `held_by_tevau` |
| `refund-amount-unknown` | closed card + pending refund with `usd: null` | admin: `amount_unknown` |
| `refund-blocked` | three `"5.00"` refunds: no payout; payout not the user's wallet; card still `closing` | admin: `blocked` ×3 |
| `refund-order` | refunded top-up order + pending `order` refund `"15.00"` | admin: `blocked` (unsupported source) |
| `kyc-unverified` | account, KYC not started | wallet: KYC not started |
| `kyc-rejected` | account, KYC rejected with a reason | wallet: KYC rejected |
| `card-active` | approved KYC, paid open-card order, active card, card-created event, 4 purchases: cleared (paid in EUR, card charged in USD + FX fee), refunded, reversed, declined | wallet: card + history |
| `card-pending-purchase` | as `card-active`, with one purchase only authorized | wallet: pending purchase |
| `card-frozen` | approved KYC + card frozen by its owner | wallet: frozen |
| `card-risk-hold` | approved KYC + card on Tevau risk hold since 1 h ago | wallet: risk hold |
| `three-ds` | approved KYC + card + a pending 3DS check (280 s left of Tevau's 290 s window) and an expired one | wallet: 3DS prompt |
| `topup-orders` | top-ups: awaiting payment (30 min left), needs ops with an error, expired; they credit the user's first open card of the run, else none | wallet: orders list |
| `refund-in-flight` | **only with `--include-in-flight`**: an `approved` `"20.00"` and a `sending` `"30.00"` refund | admin: `inFlight` |

After `wipe` and `seed --all` on a DB with no other refunds or closed cards, admin-be's `GET /admin/onecard/refunds/summary` is: toSend `{1, "40.00"}`, waitingForPendingPurchases `{1, "25.00", pendingPurchaseCount 1}`, sentFromRefundFund `{1, "10.00"}`, inFlight `{0, "0.00"}`, lateHeldByTevau `{1, "12.30"}`, blocked `{4, "30.00"}`, amountUnknown `{1}`.

## How close it is to real Tevau data

Values Tevau sends follow its official docs (https://api-en.tevau.io, checked 2026-12-17): transaction `status` / `subStatus` / `subType` per event (Authorization `1/5/"1"`, declined `2/5/"13"`, Clearing `1/1/"12"`, Reversal `2/2/"5"`, Refund `2/null/"9"`), fees always present (`"0"` when none), `channel: "ECOMMERCE"`, ISO-2 merchant countries, 3DS answerable for 290 s with epoch-millisecond times, and open-card orders without a Tevau order number. Orders expire after wallet-be's 30 min. Ids deliberately stay `MOCK-…` (real ones look like `CIDV001007252153`, `CQ77262710`, `CT2607020455006212`); the full comparison is in `tasks/2026-12-17-tevau-seeder/TEVAU-DOCS-CHECK.md`. `test/wallet-be-schema.ts` restates the documented codes, so a builder that drifts fails `npm test`.

## Warnings

- **Refund signer.** `refund-in-flight` rows are dangerous for a locally running wallet-be refund signer: it would sign the `approved` row (testnet USDT) and rebroadcast the `sending` row's fake signed tx. Don't run the signer while these rows exist; `wipe` when done.
- **wallet-be's `enabled` flag.** `GET tevau-card/me` returns `enabled: false` unless wallet-be's `TEVAU_CARD_ENABLED` metadata flag is `true` and its Tevau env vars are set. The seeder doesn't touch either; cards and KYC are returned anyway.
- **wallet-be background jobs.** A running wallet-be acts on mock rows: statement reconcile and unknown-close-amount fill call Tevau for `MOCK-` cards (they fail and log warnings while Tevau is down), and expiry sweeps move mock orders and 3DS checks to `expired` over time. Updated rows keep their `_mock` marker, so `wipe` still removes them.

## wallet-be routes that work on seeded data (Tevau in maintenance)

Checked against wallet-be `feat/tevau-visa-card` (`src/tevau-card/tevau-card.controller.ts` and the services it calls): these read Mongo only and never call `TevauApiClient`.

| Route | Reads | Note |
|---|---|---|
| `GET tevau-card/me` | `tevau_cards`, `tevau_refunds`, `tevau_accounts`, metadata `TEVAU_CARD_ENABLED` | `enabled` is false unless that flag is `true` and wallet-be's Tevau env vars are set; cards and KYC are returned anyway |
| `GET tevau-card/orders` | `tevau_orders`, `chains` | `payment` (calldata) only for `awaiting_payment` orders without a txHash |
| `GET tevau-card/orders/:orderCode` | same | |
| `GET tevau-card/cards/:cardRef/transactions` | `tevau_cards`, `tevau_transactions` | `cardRef` is the `MOCK-CARD-…` id |
| `GET tevau-card/3ds/pending` | `tevau_three_ds_challenges` | only `pending` with `expiresAt` after wallet-be's clock |

Still failing while Tevau is down (live calls): card detail/balance, card-number URL, freeze/unfreeze, close, KYC submit/refresh/liveness, order fulfillment, 3DS decision.

## Checking the data (dev helpers)

```
scripts/admin-get.sh refunds/summary                 # admin-be must be running; signs a 10-min admin token from admin-be's .env
scripts/wallet-get.sh <user ObjectId> me              # wallet-be must be running; signs a 10-min user token from wallet-be's .env
```

## When wallet-be changes its Tevau schemas

Field lists and enums are copied from wallet-be `feat/tevau-visa-card` @ `4adf1d20`, `src/tevau-card/{kyc/tevau-account,card/tevau-card,event/tevau-card-event,order/tevau-order,transaction/tevau-transaction,three-ds/tevau-three-ds,refund/tevau-refund}.schema.ts`. To refresh:

1. Diff those files between the pinned commit and wallet-be's current branch (`git -C ../tonpass-wallet-be diff --stat 4adf1d20 -- 'src/tevau-card/*.schema.ts'`).
2. Update `test/wallet-be-schema.ts` (fields, enums) and the commit it names; run `npm test`. The field spec fails on every builder that misses a new field or keeps a removed one.
3. Fix the builders in `src/builders/`, then `npm test -- -u` only if the snapshot change is the intended one.
4. If admin-be's refund rules changed, re-check `test/summary.spec.ts` against `scripts/admin-get.sh refunds/summary`.

## Tests

`npm test` (vitest, no database needed) · `npm run typecheck`.
