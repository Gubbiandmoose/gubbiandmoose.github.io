# Checkout Worker

Lets the site keep its own cart on gubbiandmoose.com. The browser sends the cart here, the Worker asks Square for a payment link built from Square's own catalogue prices, and the buyer pays on the Square-hosted page and returns to `/order/thanks.html`.

Until `checkoutEndpoint` in `data/shop.json` is set, the site is unchanged: product pages link to Square as before.

## One-time setup

1. **Square app.** In the Square Developer Dashboard create an application. Note the sandbox and production access tokens and the location id.
2. **Token file.** Save the token to `_private/square.token` (gitignored) for the sync script. Never paste it into chat, a file in git or the site code.
3. **Cloudflare.** Free account, then from this folder:
   ```
   npx wrangler login
   npx wrangler secret put SQUARE_ACCESS_TOKEN     (paste the token when asked)
   ```
   Set `SQUARE_LOCATION_ID` in `wrangler.toml`, then `npx wrangler deploy`. It prints the Worker address.
4. **Link products to Square.** The easy way is the **Sync with Square** button on the repository's Actions tab (needs the `SQUARE_ACCESS_TOKEN` repository secret; preview first, then apply). The command line does the same:
   ```
   node worker/sync-catalog.cjs            dry run, shows matches and anything to review
   node worker/sync-catalog.cjs --write    saves variation ids into data/products/*.json
   ```
   Products match by name. Options (scents) match by variation name. Anything it cannot match is listed, nothing is guessed. Prices are compared, never copied.
5. **Turn it on.** Put the Worker address in `data/shop.json` as `checkoutEndpoint`. A product gets "Add to cart" only once its variation id is filled in.

## Deployed (2026-12-29)

The Worker runs at `https://checkout.gubbiandmoose.com/api/checkout` and refuses every other path (a custom domain on the same Cloudflare account, set in `wrangler.toml`), with `SQUARE_ACCESS_TOKEN` stored as a Cloudflare secret. To change it:

- Code or settings: edit here, then `npx wrangler deploy` (in PowerShell: `npx.cmd wrangler deploy`).
- New token: `npx wrangler secret put SQUARE_ACCESS_TOKEN`.
- Live log while testing: `npx wrangler tail`.
- Reads from Square are retried once, and the discount list is cached for a minute and reused if Square briefly fails.

## Test in the sandbox first

`wrangler.toml` holds the LIVE settings. Local testing uses the sandbox through `worker/.dev.vars` (gitignored), which overrides them: `SQUARE_ACCESS_TOKEN` (sandbox token), `SQUARE_LOCATION_ID` (sandbox location), `SQUARE_API_BASE=https://connect.squareupsandbox.com/v2` and `ALLOWED_ORIGINS=http://localhost:8080`.

```
node worker/seed-sandbox.cjs --write        creates every product in the sandbox catalogue (sandbox only, refuses production)
set -a; . worker/.dev.vars; set +a          (Git Bash) load the token
SQUARE_API_BASE=https://connect.squareupsandbox.com/v2 node worker/sync-catalog.cjs --write
cd worker; npx wrangler dev --port 8787     Worker at http://localhost:8787
```

Set `checkoutEndpoint` to `http://localhost:8787` in `data/shop.json`, serve the site on `http://localhost:8080`, and shop. The sandbox shows Square's "Testing Panel" in place of the real payment page: click Next, then Test Payment, and you are sent to `/order/thanks.html`. `_private/scripts/sandbox-e2e.js` does this whole run in a browser.

**Do not commit the test setup.** The sandbox sync writes sandbox variation ids into `data/products/*.json` and the steps above point `data/shop.json` at localhost. Before committing, re-run the live sync (`node worker/sync-catalog.cjs --write`, no `SQUARE_API_BASE`, token in `_private/square.token`) and set `checkoutEndpoint` back to the live Worker address or empty.

## What the sandbox run showed (2026-12-22)

- The Worker creates real sandbox payment links; Square prices each line from its catalogue (2 x $29 = $58 CAD, option name kept on the line).
- Square accepts a `http://localhost:8080` return address.
- Pickup orders arrive with reference id `PICKUP` and fulfilment type DIGITAL (Square's default when no address is asked). Delivery orders arrive as SHIPMENT. Square does not mark pickup as a PICKUP fulfilment; that needs a recipient name and a change to `index.js`.

## Shipping and country

Delivery adds a flat fee, `SHIPPING_FEE_CENTS` in `wrangler.toml` (1200 = $12.00 CAD; 0 for none). Pickup is free. Square shows it as a "Shipping" line and the address form opens on Canada. Tested in the sandbox: $58 + $12 = $70. If you change the fee, update the note in `data/shop.json` too.

## Discount codes (nothing to maintain here)

A discount in Square is a coupon. The code a buyer types in the cart is the **name** of the discount in the Square Dashboard (Items > Discounts), not case sensitive. The Worker reads your discounts from Square (kept for a minute), so a new code works about a minute after you create it, and deleting the discount stops it.

- **Which products:** the discount's pricing rule decides. A discount limited to certain items or categories applies only to those lines. A discount with no item restriction takes money off the whole cart. A rule's start and end dates are honoured; time-of-day windows are not.
- **Only percentage and fixed-amount discounts** are used. Variable (amount chosen at the till) discounts are ignored.
- **Every discount can be used online by name.** If you have a discount you only want to give at pickup or in person, give it a name customers will not guess.
- **Messages:** an unknown code says "not valid", an expired one "expired", and one that matches nothing in the cart "does not apply to anything in your cart". The cart shows the saving (a preview call to Square), then Square's payment page shows it again.
- Square's own "Add coupon" box is off (`SQUARE_COUPON_BOX = "true"` turns it on, but two boxes confuse buyers).
- **Sandbox test codes** (`node worker/seed-sandbox-discounts.cjs --write`): TEST10 (10% off the two diffusers), TRAY5 ($5 off each tray), GIFT15 (15% off the Gift Box and Peony Bouquet), ALL5 ($5 off any order), OLD5 (expired on purpose).
- Tested end to end in the sandbox: 3 x $29 with TEST10 and delivery = $87 - $8.70 + $12 = $90.30 on Square's order.

## Not yet confirmed with Square (the sandbox cannot show the real buyer page, so confirm with one small live order)

- Discount codes with a live discount: the sandbox proves the code path; confirm one live code with a small real order (and refund it).
- Tax: the sandbox account has no tax set up; confirm live tax is added.
- Stock: sold-out items are not blocked on the site; check what Square does with an out-of-stock line.

## Before switching on for real

- Privacy and terms were updated for the cart (2026-12-29). They describe the cart as live, so publish them together with the cart.
- Add a Cloudflare rate-limiting rule (dashboard > the domain > Security > WAF > Rate limiting rules): when URI Path equals `/api/checkout`, count requests per IP, limit about 20 per 10 seconds, action Block. The free plan allows one rule and a 10 second period. The Worker only answers on that path, so the rule covers every way in.
- Keep `ALLOWED_ORIGINS` limited to the real site and local testing.
- Remove `localhost` and the `github.io` origin from `ALLOWED_ORIGINS` when the domain is final.

## How prices stay honest

The browser never sends a price. Each line is a Square variation id and a quantity (1 to 20, at most 30 lines). Square prices the order. Square's error text goes to the Worker log only.
