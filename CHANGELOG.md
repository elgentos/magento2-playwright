# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Breaking

- The suite requires `@playwright/test` 1.66.1 or newer, and existing installs
  must reverse the alias order in their root `tsconfig.json`: `./tests/...`
  before `./base-tests/...`. Playwright 1.66 uses the first existing candidate of
  a `paths` array instead of the last one (microsoft/playwright#44474), so with
  the old order POM, util and fixture overrides in `tests/` are ignored, often
  without an error. `build.js` never overwrites an existing `tsconfig.json`, so
  upgrading the package alone does not fix this. Installs of 8.0.0 that already
  use Playwright 1.66 are affected too. See README → "Upgrading from 8.0.0".

### Added

- `MagewireUtils.waitForModelSync(field)`: waits until Magewire has registered
  the value of a bound input. Livewire v2 picks up a `wire:model.defer` text
  input only after a 150 ms debounce, and an Alpine handler that calls `$wire`
  directly does not wait for it. Relies on Livewire v2 internals; an input that
  is not bound to Magewire passes straight through.
- Config keys `UIReference.selectors.frontend.product.optionLabel`
  (`.product-option-value-label`) and
  `UIReference.text.frontend.checkout.quantityMultiplier` (`x`).

### Changed

- `UIReference.text.frontend.checkout.applyCoupon` is `Apply Discount` instead
  of `Apply Coupon`, matched exactly so it does not also match the
  `Apply Discount Code` toggle. A store on an older Hyvä Checkout overrides it
  in `tests/config/element-identifiers.json`.
- **`ProductPage.lightboxElements` changed shape.** `nextButton` is replaced by
  `thumbnails`: the Hyvä gallery has no 'next image' button anymore, so the
  lightbox test clicks through the thumbnails instead. The opener and close
  button are now found by role, using the existing labels
  `UIReference.text.frontend.product.fullScreenOpen` and `fullScreenClose`.
  The config keys `UIReference.selectors.frontend.product.lightboxOpener`,
  `lightboxCloseButton` and `UIReference.text.frontend.product.nextImage` are
  removed. `lightboxImage` is now `img:not(nav img)`, and
  `UIReference.text.frontend.product.viewLargerImage` (`View larger image`)
  is new.

### Fixed

- The checkout coupon tests (`Add_coupon_code_in_checkout`,
  `Remove_coupon_code_from_checkout`,
  `Invalid_coupon_code_in_checkout_is_rejected`) failed on Hyvä Checkout's
  Magewire coupon form: the code was posted before Magewire had the value, and
  the store answered "No Coupon". `applyDiscountCodeCheckout()` and
  `enterWrongCouponCode()` now call `waitForModelSync()` before applying.
- `addConfigurableProductToCart()` found no product options: the swatches are
  `role="radiogroup"` lists, not fieldsets. It now selects each option by
  clicking its label, since the radio sits behind it. A store with fieldset
  options overrides the method.
- `getCheckoutValues()` no longer looks for the quantity in `.product-price`:
  it reads `<qty> x` from the whole checkout item, wherever the theme puts it.
  It also read only the first digit, so a quantity of 12 became 1.
- `Open_pictures_in_lightbox_and_scroll` could not find the lightbox opener
  (`.group.stack`) after the Hyvä upgrade. The gallery opens with a
  'Click to view image in fullscreen' button and shows a
  'Gallery modal fullscreen' dialog that has no 'next image' button.

## [8.0.0] - 2026-12-01

This release keeps the `base-tests/` + `tests/` layout of 7.x. It is a major
version because existing installs need configuration changes before the suite
runs again. See README → "Migrating from 7.x".

### Breaking

- **One customer account per worker, from new environment variables.** The
  suite is designed for 2 parallel workers. Worker 1 logs in with
  `PLAYWRIGHT_CUSTOMER_EMAIL` / `PLAYWRIGHT_CUSTOMER_PASSWORD`
  (`playwright1@example.com`), worker 2 with `PLAYWRIGHT_CUSTOMER2_EMAIL` /
  `PLAYWRIGHT_CUSTOMER2_PASSWORD` (`playwright2@example.com`). This replaces
  the 13 accounts `playwright+{n}@elgentos.nl` with
  `MAGENTO_EXISTING_ACCOUNT_PASSWORD`. Before logging in, the auth fixture and
  every test that logs in verify that the variables are set and that the
  account exists in Magento. If not, the test fails with
  `Pre-flight check failed`, naming what is missing. Add the variables to
  `.env` and to your CI variables; `install.js` asks for them. Until the review
  environment provisions the accounts, `init.setup.ts` creates any configured
  account that is missing. The old `playwright+{n}` accounts are left in
  Magento, unused.
- **`workers: 2` by default.** `playwright.config.example.ts` sets it, but
  `build.js` never overwrites an existing `playwright.config.ts`: add it
  yourself. Without it, Playwright starts a worker per two CPU cores, and every
  worker beyond the second fails its pre-flight check. To run more workers,
  provision an account per extra worker (`PLAYWRIGHT_CUSTOMER3_*`, …); see
  README → Tips → "Running more than 2 workers".
- **Throwaway accounts use a configurable domain.** The accounts
  `account.spec.ts` creates for credential changes use
  `inputValues.account.emailDomain` (default `example.com`) instead of
  `elgentos.nl`.
- **One coupon code instead of one per browser.** `inputValues.coupon.codes`
  (`CHROMIUM321`, `FIREFOX321`, `WEBKIT321`) is replaced by
  `inputValues.coupon.code` (default `PWE2ETEST`), and the cart price rule is
  now named `coupon for playwright e2e tests`. An override of `coupon.codes`
  in a store's `tests/config/` is ignored; move it to `coupon.code`. The old
  per-browser coupons are not removed from Magento.
- **`setup.spec.ts` and `getCouponCode()` removed.** Setup runs as the `setup`
  project (`init.setup.ts`) since 7.0.0; `setup.spec.ts` was excluded from
  every run. `getCouponCode()` in `@utils/env.utils` and its
  `MAGENTO_COUPON_CODE_PATTERN` variable were only used there.
- **`isLocalhost()` removed** from `@utils/url.utils`. The category filter
  test no longer looks at the hostname to choose between `size=168` and
  `size=M`; it waits for the new slug `slugs.frontend.category.attributeFilter`
  (default `size=M`). An environment without SEO-friendly filter URLs, such as
  a local install, overrides it, e.g. `"attributeFilter": "size=168"`. See
  README → "Before you run".
- **`ProductPage.lightboxElements` changed shape.** `thumbnails` is gone; the
  getter now returns `{ fullScreenOpener, lightbox, fullScreenCloser, image,
  nextButton }`, scoped to the lightbox dialog. The opener and close-button
  selectors moved from the POM to config
  (`UIReference.selectors.frontend.product.lightboxOpener`,
  `lightboxCloseButton`, `lightboxImage`), plus the button label
  `UIReference.text.frontend.product.nextImage`.
- **The `visualRegression` toggle is now off by default.** Set
  `"visualRegression": true` in `tests/config/test-toggles.json` to keep
  running the visual regression tests.

### Added

- Password reset test `Reset_forgotten_password` in `account.spec.ts`
  (`@account-credentials`, `@hot`). It requests a reset, follows the link from
  the delivered mail, sets a new password and verifies the new and old
  password against the customer token API.
  - New POM `PasswordResetPage` (`@poms/frontend/passwordreset.page`).
  - New util `@utils/mail.utils`: a Mailpit client (`MailClient`,
    `createMailClient()`, `extractUrl()`, `parseMailApiUrl()`). The suite
    never deletes mail.
  - New optional environment variable `MAIL_API_URL`. When it is empty, the
    test skips.
  - New toggle `passwordReset`.
  - New config keys `slugs.frontend.account.forgotPassword` and
    `createPassword`, `UIReference.text.frontend.passwordReset.*` and
    `outcomeMarker.passwordReset.*`.
- Cart fixtures `cartWithSimpleProduct` and `cartWithConfigurableProduct` on
  both `test` and `guestTest`. They put a known cart in place over HTTP, in the
  browser's own session, instead of clicking through the product page. They
  clear the cart first, choose a purchasable variant for a configurable product
  and verify the result. The underlying `seedCart()` is exported from
  `@utils/cart.utils`. Quantities come from the new
  `inputValues.product.simpleProductQuantity` and
  `configurableProductQuantity`.
- Pre-flight checks and account helpers in `@utils/preflight.utils`:
  - `getCustomerAccount(parallelIndex)` and `getConfiguredCustomerAccounts()`
    read the per-worker accounts from the environment.
  - `assertCustomerAccountExists(email)` checks an account through the REST
    API; `assertCustomerAccountAvailable(parallelIndex)` combines both and
    returns the account.
  - `assertCouponCodeConfigured()` fails when `inputValues.coupon.code` is
    empty.
  - `assertCouponCodeAccepted()`: when the store rejects the configured
    coupon, the cart and checkout coupon tests fail with a message that points
    at the coupon setup instead of at the shop.
- `parsePrice()` in `@utils/price.utils`: reads a price from storefront text
  independent of currency position and number format (`1,234.56` and
  `1.234,56`), including negative discounts.
- `ApiClient.clearStaleAccounts(email)`: deletes a customer by email address
  when it exists.
- README sections "Debugging a run", "Selecting what runs" (tags and the
  toggle table), "Setting up the mail tests", "Tips" and "Migrating from 7.x",
  and guidance on SEO-friendly URLs and test data in "Before you run".

### Changed

- `checkout.spec.ts`, `minicart.spec.ts` and `shoppingcart.spec.ts` start from
  a seeded cart instead of adding a product through the UI. The add-to-cart
  coverage itself stays in `Add_product_to_cart`, which now lives in its own
  group `Cart filling (guest)` so it still starts from an empty cart.
- `CheckoutPage.getPriceValue()` uses `parsePrice()`; it only understood a `$`
  prefix before. `CartPage.calculateProductPricesAndCompare()` compares
  numbers instead of rebuilt price strings.
- The lightbox test pages through up to three images with the "next image"
  button instead of clicking each thumbnail, and waits up to 30 seconds for
  the open and close transitions.
- Hard waits and `networkidle` waits removed:
  - `AdminLogin`: the 3-second wait after login. Accordions that do not open
    on the first click are clicked once more.
  - `CheckoutPage`: the waits after selecting a country and a state now wait
    for Magewire.
  - `LoginPage.loginExpectError()` no longer waits for `networkidle`.
  - `User_logs_in_with_valid_credentials` polls `mage-cache-storage` for the
    customer section.
- `compare.spec.ts`: the hooks are scoped to the tests that need them, so
  `Add_product_to_wishlist_from_comparison_page` no longer adds two products
  to compare first. Test titles are unchanged.
- Visual regression screenshots are taken with animations disabled.
- `init.setup.ts` finds the admin "incoming message" modal by its dialog role
  instead of a CSS selector.
- `tests/config/index.ts` merges the config layers with `lodash.merge`.
- `Reset_forgotten_password` runs as a guest test, so it no longer logs in a
  worker account it does not use.
- `ApiClient.delete()` throws when the response is not successful, and
  `clearStaleAccounts()` URL-encodes the email address.
- The keys in `test-toggles.json` and the account slugs in `slugs.json` are
  sorted alphabetically.

### Fixed

- `build.js` now copies `playwrightRequestConfig.ts` to the project root on
  install. `base-tests/utils/global-setup.ts` imports it by a relative path, so
  without it every run failed with a module-not-found error. The file is
  overwritten on each install, so it stays in sync with `base-tests/`.
- `init.setup.ts` created the test accounts with `MAGENTO_ADMIN_PASSWORD`
  instead of `MAGENTO_EXISTING_ACCOUNT_PASSWORD`, the password the auth
  fixture logs in with.
- The lightbox test timed out on WebKit: its locators also matched the
  gallery behind the lightbox, and the transition can take several seconds on
  a loaded runner.

### Removed

- Unused config keys `outcomeMarker.productPage.borderClassRegex`,
  `UIReference.text.frontend.product.thumbnail` and
  `UIReference.selectors.admin.common.modalHeader`. An override of them in a
  store's `tests/config/` is harmless; it is simply no longer read.
- `AccountPage.ensureAccount()`, which nothing called; use
  `ApiClient.clearStaleAccounts()` and create the account through the API.

### Dependencies

- `@playwright/test` `^1.57.0` → `^1.65.1`
- `@axe-core/playwright` `^4.12.1` → `^4.14.1`
- `@faker-js/faker` `^10.2.0` → `^10.6.0`
- `@types/node` `^25.5.0` → `^26.6.6`
- `csv-parse` `^6.1.0` → `^7.0.3`
- `typescript-eslint` `^8.66.0` → `^8.74.0`
- New: `lodash.merge` `^4.6.2`, `@types/lodash.merge` `^4.6.9`

### CI

- The debug job checks that the four `PLAYWRIGHT_CUSTOMER*` variables are set.
  They come straight from the project's CI/CD variables and are deliberately
  not mapped in `variables:` (`X: "$X"`): for a variable stored as raw, the job
  would receive the literal text `$X` instead of its value. The test job
  already runs with `--workers=2`.
- The debug job's admin-token probe no longer prints the token. On success it
  logs only the HTTP status and the token's length; on failure it still prints
  Magento's error message. `Set-Cookie` headers are left out as well.

### Development

- ESLint: `playwright/no-networkidle` is an error instead of a warning, and
  `playwright/expect-expect` accepts `assert*()` functions as assertions. The
  `lint:ci` warning baseline dropped from 166 to 122.
- `.gitignore` ignores `/timing-report/` and all of `docs/`.

## [7.1.0] - 2026-10-14

### Added

- `isBasicAuthChallenge(response)` in `@utils/env.utils`: tells whether a
  response is the HTTP Basic Auth challenge (a 401 on a request sent without an
  `Authorization` header) rather than the real answer. A 401 on a request that
  does carry credentials is not treated as a challenge, so wrong credentials stay
  visible.

### Fixed

- `healthcheck.spec.ts` smoke tests (`Homepage_returns_200`, `Plp_returns_200`,
  `Pdp_returns_200`, `Checkout_returns_302_then_redirects`) failed on Firefox
  behind HTTP Basic Auth: Firefox exposes the 401 challenge as a separate
  response, which `page.waitForResponse(url)` resolved on. They now wait through
  a `waitForPageResponse()` helper that matches the absolute URL exactly and
  skips the challenge.
- `package-lock.json` still listed the package as version `6.0.0`.

### Removed

- Files that were published by accident are no longer part of the npm package:
  the `wiki/` folder, the local visual-regression baselines in
  `tests/utils/snapshots/` (~17 MB) and a stale
  `.magento2-playwright.manifest.json`. Nothing in the suite reads them; the
  healthcheck creates `tests/utils/snapshots/` itself when it is missing.

### CI

- `run_testing_suite` runs with 2 workers instead of 1, and records traces and
  video only on the first retry (`--trace=on-first-retry`,
  `PLAYWRIGHT_VIDEO=on-first-retry`) instead of for every test.
- The debug job prints the runner's resources (CPU count, container CPU limit,
  memory, `/dev/shm`).

## [7.0.0] - 2026-09-23

### Breaking

- Existing installs upgrading to this version must update their root
  `playwright.config.ts` to mirror `playwright.config.example.ts` (new
  `setup` project + `getSetupFiles()` helper + `dependencies: ['setup']` on
  browser projects). Without this update, setup will not run and downstream
  tests will fail. See README → "Migrating from 6.x".
- Existing installs must also add the `@base/*` alias to their root
  `tsconfig.json`, as the first entry under `paths` (`build.js` never
  overwrites an existing `tsconfig.json`, so upgrading the package alone does
  not add it). Without it, any POM override fails to resolve: `tsc` reports
  `TS2307` and Playwright fails at collection with a module-not-found error.
  See README → "Migrating from 6.x".
- CI pipelines that filter on `@setup` (e.g. `--grep @setup`,
  `--grep-invert @setup`) no longer match anything — replace with the
  appropriate flag-less invocation.
- POM classes no longer carry the `Base` prefix. If you have copied spec files or
  POMs into your own `tests/`, rename the imports:

  ```bash
  find tests -name '*.ts' -exec sed -i -E 's/\bBase(AccountPage|CategoryPage|CheckoutPage|ComparePage|ContactPage|HomePage|LoginPage|MainMenuPage|MiniCartPage|NewsletterSubscriptionPage|OrderHistoryPage|ProductPage|RegisterPage|SearchPage)\b/\1/g; s/\bBaseFooter\b/Footer/g; s/\bBaseCartPage\b/CartPage/g' {} +
  ```

- `AdminLogin` changed from a default to a named export:

  ```diff
  -import AdminLogin from '@poms/admin/adminlogin.page';
  +import { AdminLogin } from '@poms/admin/adminlogin.page';
  ```

### Fixtures

- `@utils/fixtures.utils` now exports `guestTest` alongside `test`. Both carry the
  cookie-consent decision captured by `globalSetup`, which was previously written
  to `consentCookies.json` and never read. Specs that dropped authentication with
  `test.use({ storageState: { cookies: [], origins: [] } })` must switch to
  `guestTest` — the old form also drops the consent cookies.
- Worker auth state moved from `test-results/.auth/{parallelIndex}.json` to
  `.auth/{projectName}/worker_{parallelIndex}.json`: it survives Playwright
  clearing `test-results/`, and chromium/firefox/webkit no longer share one
  state file per index. They do still share the Magento account at a given
  index, which is safe because no spec mutates the shared login.
- The consent seed moved with it, from `tests/utils/.auth/consentCookies.json`
  to `.auth/consentCookies.json` at the project root, so a store that overrides
  only one of `global-setup.ts` / `fixtures.utils.ts` cannot end up with the
  writer and the reader pointing at different directories.
- New `@fixtures/*` layer (`tests/fixtures/storage-state.ts`) owns those paths and
  the consent-seed reader.
- `globalSetup` caps consent capture at 30s and can no longer abort the run.
- `globalSetup` now detects a CMP-less environment in ~5s instead of spending the
  full 30s retry budget, then continues immediately with an empty seed.
- New optional `.env` variable `COOKIE_CONSENT_CMP_HOST`.

### Added

- `@base/*` path alias, so a POM override in `tests/` can extend its packaged
  parent without a relative `../../base-tests/` path.
- `bin/verify-override-seam.js` (`npm run verify:seam`), which verifies the override mechanism against a throwaway consumer-shaped fixture. It is a local pre-merge check for contributors, deliberately not wired into CI.
- CLI tool `magento2-playwright` (registered under `bin` in `package.json`) with two commands: `setup` (interactive wizard that configures `.env` with base URL and admin credentials) and `create-coupons` (creates coupon codes in Magento per browser engine via the admin API). New `bin/cli.js`, `bin/commands/`, and `bin/helpers/` files.
- Visual regression tests in `healthcheck.spec.ts` (ticket 164): a new "Visual Regression Tests" group that captures a fresh production baseline per page/browser, then compares the base URL against it with `toHaveScreenshot` (using per-page mask selectors). Viewport and device scale factor are pinned so screenshots are byte-comparable across browsers. Tagged `@smoke @visual @cold`.
- Consent-cookie global setup `tests/utils/global-setup.ts` (ticket 480): captures the consentmanager.net "Reject all" cookies once and persists them as a storageState file (`.auth/consentCookies.json`) so tests skip the consent modal.
- `playwrightRequestConfig.ts` with `getPlaywrightRequestConfig()` / `getPlaywrightApiRequestConfig()` helpers that split HTTP Basic Auth credentials out of the base URL.
- `_authGuard` auto-fixture in `fixtures.utils.ts` that verifies a worker's stored auth is still valid and re-authenticates inline when needed; auth state is now scoped per `(project, parallelIndex)`.
- `optionalEnv()` and `getCouponCode()` helpers in `env.utils.ts`. Coupon codes follow a `{browser}321` pattern, overridable via the `MAGENTO_COUPON_CODE_PATTERN` env variable.
- Test accounts are now created with a default address during setup (ticket 401); added `firstCountryId` (`NL`) to `input-values.json`.
- README sections: "Running the suite", "Migrating from 6.x", and troubleshooting guidance for translations and module imports.

### Changed

- `CheckoutPage.submitOrder` and the `MagewireUtils` internals are `protected`
  instead of `private`, so stores can override them.
- `AdminLogin` locators are getters instead of constructor-assigned properties.
- Setup is now a Playwright **project dependency**, not a tagged spec. `npx playwright test` runs `init.setup.ts` (the `setup` project) once automatically before any browser test. The separate `npx playwright test --grep "@setup"` step is no longer required.
- Coupon codes moved from per-browser env vars (`MAGENTO_COUPON_CODE_*`) to a `coupon.codes` map in `input-values.json` (keyed by uppercase browser name). Adding a new browser is now a one-line config change.
- CI pipelines (both `.gitlab-ci.yml` and `.github/workflows/main.yml`) collapsed from two stages to one — Playwright's project dependency handles ordering.
- Playwright reports and test artifacts are written to the Magento root when the suite is installed inside a theme's `web/playwright` directory (ticket 475), via `outputDir` and the HTML reporter's `outputFolder`.
- Test-account email addresses reworked to a `playwright+<id>@elgentos.nl` form for easy auto-archiving of the resulting emails (ticket 499).
- `adminlogin.page.ts`: admin store-settings navigation now retries on failure (ticket 487), and a legend/heading locator was added so setup succeeds when the admin environment is set to Dutch (ticket 476).
- Corrected the `firstAddress` province in `input-values.json` from `Idaho` to `Noord-Holland`.
- Bumped dependencies: `@types/node` `^22` → `^25`, `@faker-js/faker` `10.2.0` → `10.4.0`, `dotenv` `17.2.3` → `17.3.1`; refreshed `package-lock.json` to latest versions (ticket 520).
- Expanded `.gitignore` to cover IDE/editor folders, `.auth/`, generated config from `*.example.*` templates, Playwright artifacts, and visual-regression snapshots.

### Fixed

- Corrected the `HTTP_AUTH_USERNAME` / `HTTP_AUTH_PASSWORD` env variable names and removed unused environment variables and references (ticket 419).
- `Footer_switch_currency` marked `test.fixme` due to caching issues on the demo site that caused the whole suite to fail.
- `tests/config/index.ts`: both config layer paths were derived from `__dirname`, which collapsed onto the same directory once Playwright resolved `@config` to `tests/config` — so `base-tests/config` defaults were never merged in a real install. A store that copied `tests/config/index.ts` into `tests/config/` and overrode a couple of keys silently lost every other default. This changes effective config values on upgrade for any store that had copied this file.

### Removed

- `MAGENTO_COUPON_CODE_CHROMIUM`, `MAGENTO_COUPON_CODE_FIREFOX`, `MAGENTO_COUPON_CODE_WEBKIT` env vars.
- `@setup` tag (no longer needed; setup is gated by project dependency, not by tag filtering).
- Unused env variables from `.env.example`: `PLAYWRIGHT_REVIEW_URL`, `MAGENTO_THEME_LOCALE`, `MAGENTO_NEW_ACCOUNT_PASSWORD`, and the per-browser `MAGENTO_EXISTING_ACCOUNT_EMAIL_*` variables (emails are now generated).
- ARIA regression tests and an unused `@faker-js/faker` import.

## [6.0.0] - 2026-04-20

### Added
- StorageState/fixture-based authentication (`fixtures.utils.ts`) for reusing login sessions across tests, improving speed and stability of `mainmenu`, `account`, and `checkout` specs.
- HTTP Basic Authentication support for environments behind HTTP auth (e.g. review sites). New `HTTP_AUTH_USERNAME` / `HTTP_AUTH_PASSWORD` `.env` variables, wired into `playwright.config`, `apiClient.utils.ts`, and fixtures via a new `getHttpCredentials()` helper in `env.utils.ts`.
- `url.utils.ts` with `slugToRegex()` helper to standardize `page.waitForURL()` calls using `slugs.json` entries instead of hard-coded regex strings.
- `admin` slug group in `slugs.json` (`customerIndexSlug`, `customerNewSlug`, `customerEditSlug`, `orderIndexSlug`).
- `outputDir` in `playwright.config.example.ts` so test artifacts land in a predictable location.
- Locator handlers for admin pop-ups (Adobe data collection, Elasticsuite newsletter/telemetry, incoming-message modals) to improve admin login stability.
- `install.js` now auto-derives vendor/theme from the directory structure (falls back to prompting).

### Changed
- Rewrote `AGENTS.md`.
- Moved many hard-coded locators and strings into `element-identifiers.json` (category size filter, discount box, admin pop-up labels, reCAPTCHA options, storefront labels).
- Renamed `changedPasswordNotificationText` → `changedCredentialsInformation` in `outcome-markers.json`.
- `account.spec.ts`: moved soft expectations for `addNewAddress` / `editExistingAddress` into the spec to enforce correct assertion order; relocated address notification check to match the actual UI timing.
- `adminlogin.page.ts`: fixed race conditions and added `dispatchEvent` fallbacks to reliably close pop-ups.
- `magewire.utils.ts`: simplified idle-wait — removed fixed `waitForTimeout(500)` in favor of a loader element count check.
- `setup.spec.ts`: multiple stability fixes; added locator handlers for pop-ups.
- `tsconfig.example.json`: removed `baseUrl`; path aliases now use explicit `./` prefix.
- Suppressed noisy `console.log` calls in `fixtures.utils.ts`; `dotenv.config` now uses `quiet: true`.

### Fixed
- Checkout tests stabilized by ensuring the address is filled in and by updating a changed checkout locator.
- Fixed API call for coupon codes and several related vulnerabilities.
- Standardized use of `slugToRegex` across `waitForURL` calls; fixed error in `account.page.ts`.
- `category.spec.ts` `filter_on_size` test fixed; subcategory test skipped on Firefox due to a known issue.
- Marked `Guest_can_select_payment_methods` as a hot test; `search.spec` and `mainmenu.spec` search tests marked `fixme` (see ticket 414).

### Removed
- `bypass-captcha.config.example.ts` and all `CAPTCHA_BYPASS` CI/config references (replaced with proper test accounts).
- `auth.setup.ts` (superseded by fixtures).
- `tests/config/test-toggles.json` (unused).
- Regex slug entries (`accountOverviewRegex`, `loginSlugRegex`, `wishListRegex`) in favor of `slugToRegex()`.


## [5.0.0] - 2026-02-24

### Changed
- Updated `@faker-js/faker`, `csv-parse`, and `dotenv` to their next major versions.
- `apiClient.utils.ts` no longer requires specific `.env` credentials, instead uses the provided admin credentials.
- `setup.spec.ts` now uses the API-driven approach for account creation and coupon code setup.
- `outcome-markers.json` changed `cart.priceReducedSymbols` from `"- $"` to `"$"` for more flexible discount assertions (for example: spacing is not consistent between projects).
- `mainmenu.page.ts` reworked navigation: uses product page instead of base URL to prevent menu login-state issues.
- `checkout.page.ts` adds payment method check assertion before placing order, reworked discount verification to check for "Cancel Coupon" button, and adds a wait after
country selection for region dropdown update to allow UI changes to take effect.

### Fixed
- `search.spec.ts` URL assertion changed from exact match to `stringContaining` to prevent false negatives.
- `checkout.spec.ts` marks `Guest_can_select_payment_methods` as `test.slow()` to prevent timeouts.
- `mainmenu.spec.ts` adds localhost workaround for menu login-state recognition after login.

### Deprecated
- Previous versions of `setup.spec.ts` used Playwright functionality to log in to the admin environment and update the necessary settings. This is now mostly replaced with API calls. The old functionality is currently commented out, meaning you can still use it - but this will be removed in future versions.
- We are currently working on overhauling various JSON files within `config`. Several variables are already under a deprecation notice, and the next update to this npm will continue to rework these.


## [4.0.0] - 2026-01-21

### Added
- We've added `fixtures.utils.ts`. More on this in a future update!

### Changed
- Renamed `adminhtml` folder to `admin`
- Renamed admin `login.page.ts` to `adminlogin.page.ts` to prevent confusion.
- `setup.spec.ts` now utilizes the APIClient.
- Updated `playwright.config.ts
  - Default timeout extended to 150_000
  - Trace is now `retain-on-failure`
  - Video and screenshot collection are now `.env` variables, defaulting to `retain-on-failure`

### Fixed
- Variety of locators and such to comply with changes made by Hyvä and/or Magento.
- Improved stability of tests.
- Small hotfix to accommodate a slight change in language if a field is missing.

## [3.0.1] - 2025-11-04

### Added
- APIClient utility to improve the speed of setting up your testing environment.

### Changed
- Split `magentoAdmin.page.ts` for legibility and to better adhere to the separation of concerns philosophy.

### Fixed
- Moved some hardcoded selectors to `element-identifiers.json`

## [3.0.0] - 2025-10-23

### Added
- Added footer tests for subscribing to the newsletter and currency switcher.
- Added a Notification Utility to validate Magento frontend messages.
- Added a console.log utility tool to prevent having to use `console.log`.

### Changed
- Rewritten `setup.spec.ts` for better legibility. Setup will now also check if elements are present and active (e.g., coupon codes) and no longer writes to `.env`.
- Improved the capability of the Magewire loading utility to better handle various states of the Magewire loading element.
- Improved usage of TypeScript `@` path aliases (e.g., `@utils`, `@poms`, `@config`) for easier customization and maintainability.
- Updated `translate-json.js` and `install.js` to class-based files for consistency.
- Updated README to reflect new updates.
- Updated Magento Admin and frontend specs to fix various race conditions, timeouts and other 'false negatives'.
- Fixed GitHub workflow and installation scripts for reliability.

### Removed
- Removed setup toggles to avoid the use of `.only()` as this can easily lead to mistakes. Use `grep` instead.

### Fixed
- Fixed various ‘false negatives’ where tests would fail due to poor hydration methods, including country selection and state selection fields which change based on the selected country.
- Fixed ‘race condition’ in the `change_quantity_in_cart` test which sometimes caused the quantity to not be properly updated.
- Minor fixes for ‘multimatch’ selector errors.
- Fixed typos and minor issues in multiple files for better stability.

### New Contributors
- [@Vinai](https://github.com/Vinai)

## [2.2.0] - 2025-08-04

### Added
- Added a console.log utility tool to prevent having to use ‘console.log’.


### Changed
- Rewritten setup.spec.ts for better legibility. Setup will also now check if elements are present and active (e.g. coupon codes), and no longer writes to .env.
- Improved the capability of the magewire loading utility to better handle various states of the magewire loading element
- Improved using @ tags for example @utils, @poms and more for ease of customization and maintainability.
- Updated README to reflect new updates.


### Removed
- Removed setup toggles to avoid the use of `.only()` as this can easily lead to mistakes. Use ‘grep’ instead.

### Fixed
- Fixed various ‘false negatives’ where tests would fail due to poor hydration methods. Among these is the country selection and the state selection field, which changes based on the selected country.
- Fixed ‘race condition’ in the `change_quantity_in_cart` test which sometimes caused the quantity to not be properly updated.
- Minor fixes for ‘multimatch’ selector errors

## [2.1.0-alpha] - 2025-07-08

### Added
- Added and configured path aliases in `tsconfig.json` and Playwright setup to support unified imports from both `tests` and `base-tests` directories.
- Introduced centralized index files for configuration and utilities to enable simplified imports.

### Changed
- Improved TypeScript path alias usage across the project for cleaner and more maintainable imports.
- Replaced relative path traversals with specific path aliases (`@utils`, `@poms`, `@config`) to enhance developer experience and reduce errors.
- Updated all affected files to conform with the new import structure.
- Enhanced override mechanisms for better modularity and clarity in the codebase.
- Updated `setup.spec` to ensure compatibility and structure.

### Fixed
- Resolved compatibility issues with IDE tooling and runtime environments to prevent import-related problems.

### Impact
- Cleaner import statements throughout the codebase.
- Improved code maintainability and easier onboarding for new developers.
- Reduced likelihood of import path errors during development and CI runs.

## [2.0.1-alpha] - 2025-07-02

### Fixes
- Fixed error in the order of install script in `package.json` which meant that the setup of `.env` didn't work.
- Fixed trailing comma that can cause unnecessary issues in certain linters.

## [2.0.0-alpha] - 2025-07-02
The initial NPM Package release!

Due to a difference in releases between the GitHub version and the npm package, we've now marked both as version 2.0.0-alpha to signify their merger and to avoid confusion in the future.

### Added

- Build scripts to help set up the testing suite through the npm package!
- Configuration helper files that make customization easier by automatically picking the correct import of JSON files.
- Custom files in 'tests' folder will now automatically be used if corresponding spec file is also placed in test folder.
- Notification Validator: A utility for validating Magento frontend messages during testing (e.g. "Add to Cart" success message).
- Environment Variable Utility: Centralized handling of environment variables for consistent configuration across test environments.
- Magewire Utility: Helper functions to interact with Magewire components in tests.
- New tests:
  - `search.spec.ts`
  - `product.spec.ts`
  - `orderhistory.spec.ts`
  - `healthcheck.spec.ts`
  - `compare.spec.ts`
  - `category.spec.ts`

### Changed

- The elgentos testing suite is now a npm package for maintainability: [link to testing suite npm package](https://www.npmjs.com/package/@elgentos/magento2-playwright).
- Removed test toggles to avoid issues where the suite would fail without giving a helpful message.
- Added 'smoke' tags to healthcheck tests to better adhere to industry standards.
- 'Fixtures' folder is now 'poms'.
- Split the magento admin page files and frontend page files in the renamed 'poms' folder.
- .env attributes renamed, and defaults will be suggested during installation.
- Divided the steps in `setup.spec.ts` to make them easier to read.
- Moved and renamed config files
- Readme files

### Fixes

- Various fixes for stability, better adherence to the DRY-principle and separation of concerns.

### New Contributors
- [@LS-Myron](https://github.com/LS-Myron)

## [1.0.0-alpha] - 2025-01-29
The initial Alpha Release!

### Added

- Setup script to make it easier for users to prepare Magento 2 admin section.
- Test cases for key features such as creating an account, ordering a product,  adding a coupon code, and more.
- Element identifiers, input values, and outcome markers added in JSON files to make customization easier.
- Example GitHub Actions workflow to show how easily our tool can be integrated into the CI/CD pipeline.

### New Contributors
- [@shayfaber](https://github.com/shayfaber)
- [@dheesen](https://github.com/dheesen)
