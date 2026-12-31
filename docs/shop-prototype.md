# IBC merchandise shop prototype (local only)

This is an isolated local demo of a native IBC shop. It is not enabled in deployed builds.
No migration, live key, member data, payment, or account change is required.

```sh
pnpm install --frozen-lockfile
IBC_SHOP_PROTOTYPE=1 pnpm dev --host 127.0.0.1
# visit http://localhost:5173/shop-prototype
```

Use a clean environment with no real DATABASE_URL or Redis credentials. The existing app's dev hook
can contact any configured database, so never copy in production configuration.

Optional: run a separate local Redis instance; set REDIS_URL to its loopback address, and optionally
set IBC_CACHE_REDIS_PREFIX=ibc-shop-local. The same existing cache wrapper is used with a distinct
namespace, finite TTL, per-boot identifier, versioned keys, and invalidation after inventory saves.
Cache outages fall back to the demo's authoritative local store. Checkout never trusts the cache,
browser-supplied prices, or browser-supplied inventory. The catalog and stock are deliberately
process-local for the demo. They reset on restart; no database is queried by the merch code.

Optional: provide IBC*STRIPE_TEST_SECRET using a test-only key for the club's Stripe sandbox.
The key must begin with sk_test* or rk*test*; no live keys are accepted; checkout requires dev mode,
the explicit flag, and a loopback hostname. Checkout uses server-side validated product info; it redirects to a real test session only when configured. Without a key it validates and
displays a local demo subtotal. No actual checkout-session or webhook integration has been
verified without a scoped Stripe test key. No paid order is recorded from a redirect.

Stripe Product supports a description and up to eight public image URLs
(https://docs.stripe.com/api/products/create); it does **not** replace image hosting or authoritative
inventory. Checkout is included in standard payments pricing (https://stripe.com/payments/pricing).
Existing hosting, Redis, object storage, transaction fees, and optional services can still incur costs.

## Before launch

- Store products, variants, stock reservations and order records in Neon using a limited schema.
- Cache a public product snapshot for a short TTL, invalidate on admin writes, and recheck stock
  in a transaction at checkout. Add a dedicated merchandise-manager permission rather than granting
  an entire admin role. Preserve the existing member app.
- For actual payments, reserve inventory atomically with expiration, sign/verify Stripe webhooks,
  reconcile paid sessions idempotently against authoritative orders, release expired reservations,
  distinguish paid/fulfilled/refunded, and show orders to the manager. A success URL is not proof
  of payment. Configure pickup/shipping, sales taxes, and refunds with Rob.
- Use existing UploadThing for product images (or a verified alternative with no ongoing fee);
  optionally mirror description and image URL into Stripe. Stripe does not hold the image file.
- Keep the production shop hidden until a separate approval; use only isolated test credentials
  in a 1Password development environment. Do not add DNS access or change production settings.
