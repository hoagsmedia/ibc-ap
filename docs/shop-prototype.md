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

The shop answers only on localhost. To also open it at one private address, such as a Tailscale name,
set `IBC_SHOP_PROTOTYPE_HOST` to that exact hostname, without a scheme or port. In sample mode everyone
who can reach that address is a manager. Leave it unset otherwise, and never use a public hostname.

Run from a clean dev checkout with no production `DATABASE_URL` or Redis credentials. The existing
IBC dev hook can access the configured database. Never copy production .env files into the prototype.
Use a separate local Redis if available and set `REDIS_URL` and an isolated `IBC_CACHE_REDIS_PREFIX`.

### Mac mini unattended sandbox

Run `./scripts/ibc-sandbox.mjs --check` to confirm the Keychain-backed service account
and exact IBC sandbox identity without creating a payment. Run `./scripts/ibc-sandbox.mjs`
to start the local shop at http://127.0.0.1:5198/shop-prototype and forward signed events.
The launcher uses Homebrew Node 22, PostgreSQL 16, Stripe CLI and the existing pnpm install.
The first launch initializes a private PostgreSQL 16 cluster outside the repository at
`/Volumes/PRO-G40/MacMini/Development/Library/ibc-shop-sandbox-pg16`. Subsequent launches
check the sandbox marker and PostgreSQL version, reuse the cluster and apply sandbox.sql
in one transaction. Stock, reservations, order snapshots, fulfillment and refund state
survive restarts. Products and Prices still come from the verified Stripe sandbox.
The launcher does not import orders from Stripe or recreate earlier disposable ledgers.

Stop with Ctrl-C before disconnecting PRO-G40. The launcher stops Postgres and removes
only temporary runtime files. Restart with the same command after login or reboot.
There is no automatic startup or backup. If the drive is absent, reconnect it. If a
cluster check fails, inspect the existing directory and running processes before retrying.
Never delete the ledger or its lock file to force a restart.

The persistent database accepts connections only through a private Unix socket in the
launcher's temporary directory. The disposable TCP tests below use a separate cluster.
Do not set IBC_SHOP_SOCKET_DIR manually or reuse the saved directory as test PGDATA.
This launcher does not provision a manager or load an app authentication database.

Use the Mac's existing `~/.local/bin/opsa` helper for this shop's `Stripe | API` item in
`Agent`. The service account can read other items in that vault. The launcher requests
only the Stripe item and rejects mismatched accounts. It does not grant new permissions,
export the service account token to the shop, or fall back to interactive authentication.
The login Keychain must be available. Keep credential values out of logs and source files.

### Stripe sandbox setup

- Select or create a dedicated **IBC sandbox** in Stripe; don't use the live account or an unrelated
  business sandbox. Save an account-scoped restricted test server key in the existing Agent vault.
  It needs Products/Prices, Checkout Sessions (including list and expire) and Refunds read/write permissions.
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
- Without a key, the local prototype retains the sample catalog and simulated subtotal.
  Automated tests use synthetic Stripe responses. See the sandbox results below for hosted Checkout.

## IBC Payments plan and sandbox review

Use hosted Checkout for one-time USD merchandise purchases. Keep SKU prices in Stripe and
reservations, order snapshots and fulfillment in PostgreSQL. Revalidate the bag on the server,
reserve all lines together, then create one Session per attempt. With the pinned API version,
send `allowed_payment_method_types[0]=card` on creation. Check the returned
`payment_method_types` during reconciliation. Keep delayed payment methods disabled until
their success and failure events are handled.

### Sandbox evidence

On the Mac, the catalog adapter saved a synthetic $12 Navy tote in the dedicated IBC sandbox.
The local checkout action redirected to Stripe, and retrying the same attempt reused the
Session with one unit held. Expiring the Session in Stripe delivered a signed
`checkout.session.expired` through the CLI. The local endpoint returned 204 and the ledger
changed from one held and zero available to zero held and one available.

Stripe MCP's implementation planner selected one-time hosted web Checkout for this shop.
On a fresh disposable ledger, the $12 guest [test card](https://docs.stripe.com/testing)
payment returned to the shop. The signed `checkout.session.completed` received 204 and
the ledger showed one paid order, zero available and zero held. Replaying the same signed
request returned 204 with one paid order and zero stock. Appending a space to the original
body without changing the signature returned 400. These were sandbox checks through the
local webhook route. The automated replay tests still use signed fixtures.

### Refunds and abandoned checkouts

In **Orders**, expand a sandbox order. Only the configured manager can use these actions.

- **Check Stripe** looks up an unpaid Session and reconciles its state. If the ID was lost,
  recovery looks for one matching attempt in Stripe using both metadata and client reference.
  No match, multiple matches or incomplete results leave the stock held for review.
- **Expire checkout** requires confirmation. If the customer paid first, the order becomes
  paid. Only verified expiry of an unpaid Session releases the reservation. A definitive
  first-request parameter rejection also releases stock if no other request started.
  Timeouts and ambiguous retries keep the hold.
- **Refund** shows the full USD order total and requires confirmation. The server derives
  the amount and PaymentIntent from the verified order. Packing and handoff stop while a
  refund is outstanding. A successful refund returns new or packed items to available stock
  once. For packed orders, put the items back on the shelf. Fulfilled orders need a separate
  physical return and manual stock adjustment. Failed refunds require review in Stripe.
  **Check refund** retrieves the known refund or retries the same request with its original
  idempotency key when no refund ID was saved.

Each shop load checks up to five overdue holds or pending refunds with known refund IDs,
at most once per minute per order. This runs on traffic, including staff refreshes. With
the app idle, signed webhooks are the only automatic updates. The prototype supports full
refunds initiated here. Partial refunds and refunds initiated separately in the Dashboard
are outside this workflow.

**IBC sandbox verification.** A deliberately dropped expiry webhook returned 503. After
aging the local hold to 61 minutes, loading the shop restored one unit from verified Stripe
expiry. For another Session, clearing the local binding and running Check Stripe recovered
the ID and retained the open hold. Manager expiry and the signed expiry event released it
once. A new $12 hosted test payment was fully refunded to the original PaymentIntent.
The signed refund.created event and its replay returned 204, a second manager refund returned
409, and one unit was available. The test invoked the server actions with a synthetic
manager identity and used the HTTP webhook route. UI confirmation is tested separately.

### Priorities before wider testing

1. Add scheduled reconciliation for periods without traffic and staff review for ambiguous holds.
2. Limit repeated Session creation by shopper and prevent duplicate holds across reloads.
   Persist the attempt for an unchanged bag and show verified server-side order status on return.
3. Protect staff edits against stale stock counts. Decide pickup versus shipping, taxes,
   cancellations and refunds before adding charges or enabling further payment methods.

See Stripe's [Session creation guidance](https://docs.stripe.com/api/checkout/sessions/create)
and [fulfillment checklist](https://docs.stripe.com/checkout/fulfillment?ui=full-page).

## Division of responsibility for production

| Service                    | Role                                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe Products and Prices | Canonical catalog, per-SKU name, description, public images (up to 8 URLs), metadata, active status and immutable Price IDs                                                         |
| Stripe Checkout            | Hosted card/wallet payment flow, optional promo codes and shipping rates, payment status, receipts and refunds                                                                      |
| UploadThing                | Existing photo hosting; Stripe stores image URLs, not image bytes                                                                                                                   |
| Redis                      | Short-lived public catalog and safe stock-availability snapshot; invalidate after local edits and verified Stripe product/price events                                              |
| Neon                       | Small authoritative stock and reservation table, order and fulfillment state, permission audit and webhook event deduplication; no duplicate product descriptions, prices or images |

## Test the checkout ledger locally

For automated tests use Node 22 and a **disposable local PostgreSQL cluster**. Tests use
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

PostgreSQL tests skip without the explicit port. They use synthetic responses and
signed fixtures. Seed mode still works without a database. For a later authorized IBC sandbox
run, start the same database, set the port, and inject the approved test key and a separate
IBC_STRIPE_TEST_WEBHOOK_SECRET server-side. Use the Stripe CLI authenticated to that sandbox only
to forward `checkout.session.completed`, `checkout.session.expired`, `refund.created`,
`refund.updated` and `refund.failed` to
http://127.0.0.1:5173/shop-prototype/webhook. Keep the CLI running. Use a fresh local cluster
per sandbox. The Stripe inventory save action requires the existing signed-in user to match
IBC_SHOP_MANAGER_ID. Use a synthetic account with isolated local app auth data. No one has been
assigned. The staff tabs appear for that manager in Stripe mode. In seed mode they use sample data.
The Mac launcher applies sandbox.sql automatically. Manual test clusters need the SQL step above.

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
Neither a browser return nor a local timer releases inventory. See the recovery steps above
for missed events and ambiguous Session creation. Cache revision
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
