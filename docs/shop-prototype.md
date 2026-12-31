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
  data persist in Stripe across app restarts. The sandbox's stock numbers reset to zero after restart
  (no Neon writes). Edit stock to enable test checkout.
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

Keep browse pages and product filtering out of Neon; preload/cached snapshots allow it to scale to zero.
For checkout allocate stock in a Neon transaction, create a pending order with an idempotency key,
then create the Checkout Session. Handle crashes and partial failures with a bounded reservation
expiry and a reconciliation/retry job. Confirm paid state only using verified Stripe webhooks and
server-side Session/line-item retrieval; process duplicate and delayed deliveries idempotently.
Release expired reservations and handle refunds/fulfillment separately. Never decrement stock
solely from public browsing or a redirect. The current prototype does **not** implement durable
inventory reservations, order fulfillment, webhook handling or refunds.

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
  until sales-tax requirements and costs are confirmed. Do not assume Vercel Hobby is eligible for
  a commercial live shop or that Redis/object storage quotas will remain free.

## Before production

Add a specific merchandise-management permission (without broad admin or DNS access), manager
routes under the existing IBC member shell, image upload validation, inventory and order migrations
on a separate Neon branch, and production policy decisions with Rob. Hide the Shop link and payment
path until separately approved. Checkout policy, shipping/pickup, sales taxes, refunds,
account ownership and real payment processing must be decided before launch.

The Vercel temporary demo is a separate static, sample-only project. It uses browser-local storage
with simulated checkout and is not connected to the Stripe-backed SvelteKit prototype.
