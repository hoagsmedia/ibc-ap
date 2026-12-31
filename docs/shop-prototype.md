# IBC merchandise shop: Stripe-first development prototype

## Try locally

The prototype is integrated with the existing IBC public layout and uses the site's own warm
parchment, amber, sage and dark-mode theme tokens, default large typography, and actual logo.
The existing navbar adds a **Shop (Demo)** link only in local development when explicitly enabled.
The route is inaccessible in deployed builds. No real member data, production DB or payments are used.

```sh
pnpm install --frozen-lockfile
IBC_SHOP_PROTOTYPE=1 pnpm dev --host 127.0.0.1
# Open http://localhost:5173/shop-prototype
```

Run from a clean dev checkout with no production `DATABASE_URL` or Redis credentials. The existing
IBC dev hook can access the configured database. Never copy production .env files into the prototype.
Use a separate local Redis if available and set `REDIS_URL` and an isolated `IBC_CACHE_REDIS_PREFIX`.

### Stripe sandbox setup

- Select or create a dedicated **IBC sandbox** in Stripe; don't use the live account or an unrelated
  business sandbox. Save an account-scoped restricted test server key in the existing Agent vault.
  It needs Products/Prices and Checkout Sessions permissions for the implemented operations.
  It must start with `rk_test_` or `sk_test_`; no live keys are accepted. Inject it **server-side**
  as `IBC_STRIPE_TEST_SECRET` via the existing authorized 1Password development setup. Do not paste it
  into chat, commit it, put it into the browser, configure the public demo, or expose it in logs.
- With the key, add synthetic merchandise through Manage inventory. The first catalog is empty.
  Each size/color combination becomes a Stripe Product with stable scoped product ID, name,
  description, public image URL, grouping/variant metadata, and one-time USD Price. Product and Price
  data persist in Stripe across app restarts. The local PostgreSQL ledger retains stock across app restarts.
  Missing SKUs start at zero. No Neon writes.
- Product edits are verified by direct retrieve, not eventual-consistency Search. Stock-only edits
  skip Stripe mutations; repricing creates a new Price and changes the default Price instead of
  mutating the amount. Older Prices remain intact in the sandbox. Removing variants is intentionally
  blocked until a separate archive workflow is added. The operation uses per-variant idempotency keys
  and stable identifiers; a failed multi-SKU edit can be retried, and mixed group details fail closed
  at checkout. Do not assume a multi-SKU update is atomic in Stripe.
- The browse catalog uses the existing Redis read-through wrapper with finite 120-second TTL,
  cache namespace/version, in-flight read coalescing and invalidation after edits. With no Redis,
  source reads still work. Checkout always re-reads current Stripe Products and default Prices
  plus local stock, rejects unavailable quantities, and sends Stripe persisted Price IDs, not
  browser-submitted amounts. A return from Checkout never means verified payment.
- Without a key, the local prototype retains sample catalog and simulated subtotal. No actual Stripe
  account request or test Checkout has been performed yet; adapter tests use synthetic responses.

## Division of responsibility for production

| Service                    | Role                                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe Products and Prices | Canonical catalog, per-SKU name, description, public images (up to 8 URLs), metadata, active status and immutable Price IDs                                                         |
| Stripe Checkout            | Hosted card/wallet payment flow, optional promo codes and shipping rates, payment status, receipts and refunds                                                                      |
| UploadThing                | Existing photo hosting; Stripe stores image URLs, not image bytes                                                                                                                   |
| Redis                      | Short-lived public catalog and safe stock-availability snapshot; invalidate after local edits and verified Stripe product/price events                                              |
| Neon                       | Small authoritative stock and reservation table, order and fulfillment state, permission audit and webhook event deduplication; no duplicate product descriptions, prices or images |

## Test the checkout ledger locally

Use Node 22 and a **disposable local PostgreSQL cluster**. The ledger only accepts
127.0.0.1:55483, role ibc_test, database postgres. It ignores DATABASE_URL. Never forward
this port to a shared service. The SQL below belongs only to this disposable cluster.

```sh
# With local PostgreSQL binaries installed, in a clean shell without cloud credentials
export PGDATA="$(mktemp -d)"
initdb -U ibc_test -A trust -E UTF8 --locale=C
pg_ctl -o "-h 127.0.0.1 -p 55483 -k ''" -l "$PGDATA/server.log" -w start
psql -h 127.0.0.1 -p 55483 -U ibc_test -d postgres -v ON_ERROR_STOP=1 -f src/lib/server/shop-prototype/sandbox.sql
export IBC_SHOP_TEST_PORT=55483
pnpm exec vitest run shop-prototype src/lib/server/redis.test.ts src/lib/server/redis-timeout.test.ts
pg_ctl -m fast stop
```

The four PostgreSQL tests skip without the explicit port. They use synthetic responses and
signed fixtures. Seed mode still works without a database. For a later authorized IBC sandbox
run, start the same database, set the port, and inject the approved test key and a separate
IBC_STRIPE_TEST_WEBHOOK_SECRET server-side. Use the Stripe CLI authenticated to that sandbox only
to forward checkout.session.completed and checkout.session.expired to
http://127.0.0.1:5173/shop-prototype/webhook. Keep the CLI running. Use a fresh local cluster
per sandbox. The Stripe inventory save action requires the existing signed-in user to match
IBC_SHOP_MANAGER_ID. Use a synthetic account with isolated local app auth data. No one has been
assigned. The staff tabs appear for that manager in Stripe mode. In seed mode they use sample data.
Reapply sandbox.sql to an existing local ledger before running this revision.

## Staff walkthrough

Open /shop-prototype. In Manage inventory, search for an item or filter by stock level.
Add a product, set a USD price and add a row per option (for example Medium, Navy).
Stock is the available count. Reserved units appear separately in sandbox mode.
Existing Stripe option names stay fixed to preserve SKU identity. Edits during a hold
are blocked by the ledger. Refresh before editing, as stale forms can overwrite later counts.

Orders shows searchable item details, totals and status. Use Mark packed after preparing
a paid order, then Mark fulfilled and confirm after handoff. No shipping label, email, charge,
refund or inventory adjustment is triggered. Concurrent updates require the expected prior
stage. Paid order details come from item snapshots, with a SKU fallback on older rows.
Seed checkout adds a simulated order without decrementing sample stock. Seed changes reset
on server restart. Real customer details are excluded from the prototype.

Checkout revalidates against Stripe and local stock. A transaction holds all items or none,
then Stripe receives a card-only request with a one-hour expiry. Retry the unchanged bag with
the same attempt after a timeout. The ledger preserves the original request fields and stops
creation retries after 23 hours. A verified event triggers direct Session and line-item retrieval.
Only complete/paid or expired/unpaid can settle the locked order. Replays are harmless.
Neither a browser return nor a local timer releases inventory. If creation is ambiguous or
events are missed, stock stays held. Redeliver the original event or reconcile the known
Session ID with checkoutService.reconcile. Automated recovery of abandoned attempts, manager
edit conflict detection across stale tabs, refunds and fulfillment remain open. Cache revision
invalidation is per dev process. A deployed implementation needs shared invalidation.

See [Session expiry](https://docs.stripe.com/api/checkout/sessions/create),
[idempotency](https://docs.stripe.com/api/idempotent_requests),
[fulfillment](https://docs.stripe.com/checkout/fulfillment?ui=full-page)
and [signature verification](https://docs.stripe.com/webhooks).

## Stripe API capabilities to adopt

- [Products/Prices](https://docs.stripe.com/products-prices/how-products-and-prices-work): one Product
  per size/color SKU, grouping metadata, default Price, active/archive flags.
- [Product API](https://docs.stripe.com/api/products/create): description and up to 8 public image
  URLs. Existing UploadThing can provide them within its quotas. No Stripe image-file storage assumed.
- [Prices](https://docs.stripe.com/products-prices/manage-prices): new Price for amount changes,
  choose active/default Price for new purchases.
- [Checkout](https://docs.stripe.com/api/checkout/sessions/create): persisted price references,
  supported payment methods, order correlation, address collection where shipping applies.
- [Shipping](https://docs.stripe.com/payments/during-payment/charge-shipping): configure pickup vs
  shipping and rate options after Rob decides fulfillment policy.
- [Discounts](https://docs.stripe.com/payments/checkout/discounts): optional coupons / promo codes
  after pricing policy is set.
- [Fulfillment](https://docs.stripe.com/checkout/fulfillment?ui=full-page): signed webhook
  verification, idempotent processing, delayed or failed payment events and order reconciliation.
- [API keys](https://docs.stripe.com/keys): restricted test key, separate webhook signing secret,
  least privilege. No live key at this stage.
- [Pricing](https://stripe.com/payments/pricing): standard payments include Checkout; transaction
  fees apply. Stripe Tax and other optional products may incur additional fees, so leave them off
  until sales-tax requirements and costs are confirmed. US domestic cards on standard pricing cost 2.9% + $0.30 per successful transaction.
  [Vercel Hobby terms](https://vercel.com/legal/terms) limit use to personal or non-commercial
  projects. Confirm existing commercial coverage before launch. [Pro](https://vercel.com/pricing)
  starts at $20/month. Verify existing quotas for database, cache and uploads before launch.

## Before production

Add a specific merchandise-management permission (without broad admin or DNS access), manager
routes under the existing IBC member shell, image upload validation, inventory and order migrations
on a separate Neon branch, and production policy decisions with Rob. Hide the Shop link and payment
path until separately approved. Checkout policy, shipping/pickup, sales taxes, refunds,
account ownership and real payment processing must be decided before launch.

The Vercel temporary demo is a separate static, sample-only project. It uses browser-local storage
with simulated checkout and is not connected to the Stripe-backed SvelteKit prototype.
