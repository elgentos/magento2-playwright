# elgentos Magento 2 Playwright E2E Testing Suite

This package/repo contains an end-to-end (E2E) testing suite for Magento 2, powered by [Playwright](https://playwright.dev/). It enables you to quickly set up, run, and extend automated browser tests for your Magento 2 store. Installation is simple via npm, allowing you to seamlessly integrate robust testing into your development workflow. The suite is designed to run with **2 parallel workers**, each logging in with its own customer account; see [Tips](#-tips) to run more.

This README will describe how to set up the suite for you. More information can always be found in the wiki.

> ### ⚠️ NOTE: this suite is *not* production-friendly.
> If you are unsure of what exactly the testing suite does, **do not run in it on your production site**. Some tests will create entries in the database, muddying your data. Additionally, `init.setup.ts` will disable various CAPTCHA's on your webshop.


---
## Table of Contents

**Getting started**
- [Prerequisites](#prerequisites)
- [Installing the suite](#-installing-the-suite)
- [Before you run](#-before-you-run)
- [Running tests](#-running-tests)
- [Selecting what runs](#-selecting-what-runs)
- [Setting up the mail tests](#-setting-up-the-mail-tests)
- [Tips](#-tips)
- [Upgrading from 8.0.0](#-upgrading-from-800)
- [Migrating from 7.x](#-migrating-from-7x)
- [Migrating from 6.x](#-migrating-from-6x)


---
## Prerequisites
* **Node.js** (20.19+) — required by Playwright and Faker. Check the [Playwright docs](https://playwright.dev/docs/intro#system-requirements) and [Faker docs](https://fakerjs.dev/guide/) for more specific information.
* **A reachable Magento 2 instance** — to run the tests against. Elgentos sponsors a [Hyvä demo website](https://hyva-demo.elgentos.io/) for this project.
* **A Magento 2 admin user** — whose credentials work with API calls (to `/rest/V1/integration/admin/token`), with rights over customers, coupons, and store config.


While the suite is designed for websites utilizing the Hyvä theme and checkout, it may work for your website out-of-the-box as well — thanks to Playwright's "user-facing" locators.


---
## 🧪 Installing the suite

1. **Create a playwright/ directory inside your theme’s** `/web` **folder**.

Navigate to the `web` folder of your theme. This is usually located in `app/design/frontend/{vendor}/{theme}/web`. Within this folder, create a `playwright` folder, then navigate to it:

```bash
cd app/design/frontend/demo-store/demo-theme/web
mkdir playwright
cd playwright
```

2. **Initialize an npm project.**

```bash
npm init -y
```

3. **Install the test suite package.**

Lastly, simply run the command to install the elgentos Magento2 Playwright package, and the installation script will set things up for you!

```bash
npm install @elgentos/magento2-playwright
```

This will produce the following:
* a `base-tests` folder (containing various files and folders - see the wiki).
* an empty `tests` folder (can be used for your custom files).
* `playwright.config.ts`, `tsconfig.json`, and an `.env` file.

**Notes about this step**
- `build.js` creates the `base-tests` folder. This assumes the package sits at `<root>/node_modules/@elgentos/magento2-playwright`.
- The installation wizard will also ask you if you want to add rules to `.gitignore`, and will try to write to the `.gitignore` file in the root of your Magento 2 instances.
- After running `npm install`, the interactive wizard cannot run (npm gives lifecycle scripts no TTY), so your .env is an unconfigured copy of `.env.example` and the suite will not start. Run the command below and answer `y` to the first question. **Warning**: this rewrites .env in full — back up any custom variables first. (fix to come in the future).

```bash
node node_modules/@elgentos/magento2-playwright/install.js
```

4. **(only required in bare Linux/CI hosts): Install Playwright dependencies.**
To install dependencies, simply run:

```bash
npx playwright install-deps
```


---
## ⏸️ Before you run
After the installation, a variety of folders will have been created. Most notable in these are `base-tests`, which contain the tests without alteration, and `tests`. **You should never make changes directly to the base-tests folder, as these changes can easily be silently overwritten and may break functionalities.** Since `base-tests` can be updated when you upgrade the package, it's best to review changes after an update. We're working on implementing a report to summarize changes for you; you can also always look at the CHANGELOG.

### Decide whether to run SEO-friendly URLs locally

Several slugs in `slugs.json` are the URLs your store serves *with* its SEO modules active — modules that rewrite URLs into readable ones. On a local install those modules are often not running, so the store serves different URLs and the tests that wait for them fail. Make this choice before your first run:

- **Run the SEO rewrites locally (recommended).** Your local URLs then match the acceptance and production environments, and the default slugs work without overrides.
- **Run without them.** Override every slug that differs in `tests/config/slugs.json`. The layered-navigation filter is the known case: with SEO rewrites a size filter reads `size=M`, without them Magento uses the option ID, e.g. `size=168`:

```json
{
	"frontend": {
		"category": {
			"attributeFilter": "size=168"
		}
	}
}
```

The option ID differs per environment: click the filter once in your browser and copy the parameter from the URL.

### Test data: customer accounts and coupon code

The review environment provisions the customer accounts and the coupon code the suite uses. Until it does, the setup project (`init.setup.ts`) creates whatever is missing. Pre-flight checks verify the data is there before a test starts, so a missing piece fails with a message that names it instead of a timeout somewhere in the shop:

| What | Where | Checked by |
|---|---|---|
| Customer accounts, one per worker | `PLAYWRIGHT_CUSTOMER_EMAIL` / `PLAYWRIGHT_CUSTOMER_PASSWORD` (worker 1, default `playwright1@example.com`) and `PLAYWRIGHT_CUSTOMER2_EMAIL` / `PLAYWRIGHT_CUSTOMER2_PASSWORD` (worker 2, default `playwright2@example.com`), in `.env` or as CI variables | The auth fixture and every test that logs in: the variables must be set, and the account must exist in Magento (checked through the REST API) |
| Coupon code | `inputValues.coupon.code` in `input-values.json` (default `PWE2ETEST`) | The cart and checkout coupon tests: the code must be set, and the store must accept it |

Each worker has its own account because a customer's cart is stored in Magento: two workers sharing an account would empty and fill each other's cart.

Tests that change account credentials (`account.spec.ts`) create their own throwaway accounts; their domain comes from `inputValues.account.emailDomain`.


---
## 🤖 Running tests
The suite runs every test against Chromium, Firefox and WebKit. By default (as defined in `playwright.config.ts`), Playwright will run `global-setup.ts` first to ensure the tests can properly run. Playwright always pulls in the `setup` project first — it is wired as a project dependency, so it runs no matter how you invoke the suite. See the wiki for more information. These two files perform the following actions:

1. `utils/global-setup.ts` will attempt to reject all cookies and have that persist through a Playwright storageState seed.
2. `init.setup.ts` will disable the login CAPTCHA, enable multiple logins for admin, create the configured customer accounts that do not exist yet, and set up the coupon code. You can skip the coupon code step by adjusting the toggle in `tests/config/test-toggles.json`.

To run the tests, `npx playwright test` is all you need:

```bash
npx playwright test
```

This runs every spec in `base-tests`, substituting your own version of a file whenever one exists in `tests`. To run only a subset of tests, you can add a filename, use `--grep` to only run tests with specific tags, or `--project` to only run tests in a specific browser instance:

```bash
npx playwright test login.spec.ts
npx playwright test --grep "@hot"
npx playwright test --project=chromium
```

### Debugging a run

[UI mode](https://playwright.dev/docs/running-tests#debug-tests-in-ui-mode) is the default way to develop and debug tests — it shows you what the browser is doing step by step:

```bash
npx playwright test --ui
```

When you would rather run headless and inspect afterwards, collect a trace instead:

```bash
npx playwright test --trace on
```

### Timeouts

Every step timeout is well below the test timeout. A test that gets stuck therefore fails on the step that hangs — `locator.click: Timeout 10000ms exceeded` — instead of with a generic `Test timeout of 45000ms exceeded`. The test timeout is only a safety net.

| Timeout | Default | Variable in `.env` |
|---|---|---|
| Test (`timeout`) | 45 s | `PLAYWRIGHT_TEST_TIMEOUT` |
| Assertions (`expect.timeout`, also used for `toPass()`) | 10 s | `PLAYWRIGHT_EXPECT_TIMEOUT` |
| Actions such as click and fill (`use.actionTimeout`) | 10 s | `PLAYWRIGHT_ACTION_TIMEOUT` |
| Navigation (`use.navigationTimeout`) | 20 s | `PLAYWRIGHT_NAVIGATION_TIMEOUT` |

Values are in milliseconds; `0` disables a timeout. Leave a variable empty to keep the default. The defaults are based on measured runs against a Hyvä store: the slowest single navigation (placing an order) took ~12 s, the slowest action and assertion ~5.5 s, and 95% of tests finished within ~22 s on WebKit, the slowest engine.

Raise a value for a slow environment rather than editing `playwright.config.ts`, and keep the step timeouts below the test timeout. Tests that are long by design — placing an order, for example — call `test.slow()`, which triples the test timeout for that test only. Do the same in your own long tests instead of raising the global value.

---

## 🎯 Selecting what runs

There are two mechanisms, and they solve different problems. Use **tags** for a one-off selection on the command line; use **toggles** to permanently switch off a capability your store does not have.

### Tags — one-off selection

Most tests carry a tag, so you can run or skip a group. Coupon code tests, for example, are tagged `@coupon-code`:

```bash
npx playwright test --grep @coupon-code              # only these
npx playwright test --grep "@coupon-code|@cart"      # either tag
npx playwright test --grep-invert @coupon-code       # everything except these
```

See [Playwright: Tag Annotations](https://playwright.dev/docs/test-annotations#tag-tests) for the full syntax.

Setup tests never need to be skipped — they run as a project dependency rather than as part of the regular suite.

### Toggles — permanently disable a capability

Use `tests/config/test-toggles.json` to switch off tests for features your store does not provide. Every capability is enabled by default, except `visualRegression`: set it to `true` to run the visual regression tests.

Your configuration is deep-merged with the defaults, so list only what differs:

```json
{
	"compare": false,
	"wishlist": false,
	"couponCodes": false
}
```

| Toggle | Tests affected |
|---|---|
| `compare` | Product comparison and comparison-page tests |
| `wishlist` | Product, account-menu, and comparison-page wishlist tests; comparison-page coverage also requires `compare` |
| `couponCodes` | Cart and checkout coupon tests, including coupon setup |
| `newsletter` | Account and footer newsletter tests |
| `passwordReset` | Password reset test and the setup steps that relax reset throttling; also needs `MAIL_API_URL` (see [Setting up the mail tests](#-setting-up-the-mail-tests)) |
| `reviews` | Product review tests |
| `contactForm` | Contact form test |
| `categoryFilters` | Layered-navigation attribute filter test |
| `fixedRateShipping` | Price calculation and order flows that require fixed-rate shipping |
| `checkMoneyOrder` | Payment and order flows that require check/money-order |
| `visualRegression` | Visual regression tests; regular smoke tests remain enabled |

Only the boolean `false` disables a capability. Disabled tests still appear in Playwright reports as skipped, with a reason, and keep their names and tags — so toggles combine freely with `--grep` and `--grep-invert`.

---

## 📬 Setting up the mail tests

Some flows can only be verified by reading the mail the store sends. Currently that is the password reset test (`Reset_forgotten_password` in `account.spec.ts`), which follows the reset link out of the delivered message rather than reconstructing it.

These tests need a **mail sink** — a fake SMTP server that accepts mail and exposes it over HTTP instead of delivering it. Without one they skip; they never fail for a missing sink.

### 1. Point the suite at the sink

```
MAIL_API_URL=http://localhost:8025
```

Leave it empty and the mail tests skip, naming the variable in the skip reason. The `passwordReset` toggle in `tests/config/test-toggles.json` switches them off independently of the environment — useful when a store has a sink but you do not want the coverage.

### 2. Make the store deliver there

**On MageBox**, this is already done. Mailpit runs as a global, always-on service, and MageBox writes a `sendmail_path` into each project's PHP-FPM pool that routes `mail()` into it. Confirm with:

```bash
magebox mailpit status
# Enabled: yes (always on)   Status: running
# Web UI:  http://localhost:8025    SMTP: localhost:1025

magebox mailpit open   # opens the inbox in a browser
```

**On any other environment**, point PHP's `sendmail_path` (or Magento's SMTP settings, if you use an SMTP module) at your sink, then set `MAIL_API_URL` to its HTTP API.

> **Caveat — CLI and cron mail may not arrive.** The MageBox `sendmail_path` above is set on the FPM pool, so it only covers mail sent during a web request. Mail sent from `bin/magento` or from cron uses the CLI `php.ini`, which may point somewhere else entirely. This does not affect the password reset test — Magento sends that mail synchronously inside the storefront request — but it is worth knowing before concluding that a sink is broken.

### 3. Check Magento is not suppressing mail

The most common silent failure is Magento swallowing the message before sendmail is ever reached, which makes a perfectly good sink look broken. Make sure **Disable Email Communications** is `No`:

_Stores → Configuration → Advanced → System → Mail Sending Settings_ (`system/smtp/disable` must be `0`).

### 4. Check the base URL

The test follows the link exactly as Magento wrote it into the mail, which means it points at the store's configured `web/secure/base_url`. On a review environment that can differ from `PLAYWRIGHT_BASE_URL`, in which case the test navigates off the environment under test. Align the two, or expect the flow to leave the site you meant to test.

### Config values you may need to override

| Key | Default | Override when |
|---|---|---|
| `outcomeMarker.passwordReset.mailSubjectFragment` | `password` | Your storefront is localised, or its reset subject does not contain the word |
| `UIReference.text.frontend.passwordReset.submitNewFormLabel` | `Save Address` | You are on Luma, on a Hyvä version that fixed the label, or localised |
| `slugs.frontend.account.createPassword` | `/customer/account/createpassword/` | Your store does not redirect the mailed URL to lowercase |

Two of those defaults look wrong and are not:

- **`mailSubjectFragment` is a fragment, not a subject.** Provisioning a test customer triggers a Welcome mail into the same mailbox moments before the reset mail, so the wait needs to tell them apart. `password` matches Magento's `Reset your <Store> password` but not `Welcome to <Store>`. Keeping it a fragment lets it survive store-name differences.
- **`submitNewFormLabel` really is `Save Address`.** Hyvä's `initResetPasswordForm().updateSubmitBtnText()` pulls the address-book translation key onto the create-password form, so that is the label the button actually renders. Magento's stock label is `Set a New Password`. If you override this, check `submitForgottenFormLabel` at the same time.

### Debugging by hand

The same API the suite uses:

```bash
# Every message in the sink
curl -s 'http://localhost:8025/api/v1/messages?limit=10'

# Messages to one recipient
curl -s --get --data-urlencode 'query=to:playwright_resettest_0@example.com' \
  http://localhost:8025/api/v1/search

# One message, with decoded Text and HTML bodies
curl -s http://localhost:8025/api/v1/message/{ID}

# Has anything been delivered at all?
curl -s http://localhost:8025/api/v1/info
```

That last one is the quickest way to separate "the sink is not receiving" from "the suite is not finding": if `RuntimeStats.SMTPAccepted` is `0`, nothing ever reached Mailpit and the problem is upstream in step 2 or 3.

### The suite never deletes mail

Reads only, deliberately. A bulk delete empties the entire inbox, and the three browser projects run against one shared sink, so a purge by one worker would delete the mail another is waiting for. Isolation comes from a per-test, per-worker recipient address plus a timestamp captured before the mail is triggered — not from clearing state.

One consequence: messages accumulate. On MageBox the Mailpit database lives in `/tmp` and is cleared when the service restarts, so this is rarely worth thinking about.

### Using a different sink

Only Mailpit is implemented, because that is what MageBox runs. To support another (MailHog, Mailtrap, an IMAP mailbox), copy `tests/utils/mail.utils.ts` into your own `tests/utils/` and reimplement it, keeping the same exports — `MailClient`, `createMailClient()`, `extractUrl()`, `parseMailApiUrl()`. The [file override mechanism](#overriding-a-pom-for-your-store) means no spec changes.

Only `MailClient.waitForLatest()` and `fetchMessage()` are sink-specific; `extractUrl()` parses a message body and is provider-agnostic.

---

## 💡 Tips

### Running more than 2 workers

The suite is designed for 2 workers, because every worker needs its own customer account. A third worker without an account fails its pre-flight check and names the variables it is missing. To run more workers:

1. **Provision an account per extra worker** in Magento — in the review environment, or let the setup project create it (it creates every configured account that is missing).
2. **Add its credentials to `.env` and your CI variables.** The first worker reads `PLAYWRIGHT_CUSTOMER_*` (no number); worker *n* after it reads `PLAYWRIGHT_CUSTOMER{n}_EMAIL` and `PLAYWRIGHT_CUSTOMER{n}_PASSWORD`. A third worker therefore needs:

```
PLAYWRIGHT_CUSTOMER3_EMAIL=playwright3@example.com
PLAYWRIGHT_CUSTOMER3_PASSWORD=
```

   Number them without gaps: the setup project stops at the first missing number.
3. **Raise the worker count** in `playwright.config.ts` (`workers: 3`) or on the command line (`npx playwright test --workers=3`). In GitLab CI, also change `--workers=2` in `.gitlab-ci.yml`.

Playwright's `parallelIndex` stays below the worker count, even when a worker restarts after a failure, so a run never needs more accounts than workers.

---

## 🔁 Upgrading from 8.0.0
**Reverse the alias order in the `tsconfig.json` in your project root.** Playwright 1.66 uses the first existing path of an alias, where older versions used the last one. With the old order, your POM, util and fixture overrides in `tests/` are ignored, often without an error. `build.js` never overwrites an existing `tsconfig.json`, so you need to change it yourself:

```jsonc
"paths": {
	"@base/*": ["./base-tests/*"], // unchanged
	"@config": ["./tests/config", "./base-tests/config"],
	"@utils/*": ["./tests/utils/*", "./base-tests/utils/*"],
	"@poms/*": ["./tests/poms/*", "./base-tests/poms/*"],
	"@types/*": ["./tests/types/*", "./base-tests/types/*"],
	"@fixtures/*": ["./tests/fixtures/*", "./base-tests/fixtures/*"]
}
```

Version 8.0.0 of the suite also accepts Playwright 1.66, so you may need this change before you upgrade the suite. Check your version with `npm ls @playwright/test`.

### Workaround for Playwright 1.65
Playwright 1.65 and older need `tests/` last. If your project has to work with both 1.65 and 1.66, for example while you stay on version 8.0.0 of the suite, list `tests/` on both sides:

```jsonc
"paths": {
	"@base/*": ["./base-tests/*"], // unchanged
	"@config": ["./tests/config", "./base-tests/config", "./tests/config"],
	"@utils/*": ["./tests/utils/*", "./base-tests/utils/*", "./tests/utils/*"],
	"@poms/*": ["./tests/poms/*", "./base-tests/poms/*", "./tests/poms/*"],
	"@types/*": ["./tests/types/*", "./base-tests/types/*", "./tests/types/*"],
	"@fixtures/*": ["./tests/fixtures/*", "./base-tests/fixtures/*", "./tests/fixtures/*"]
}
```

Once you no longer use 1.65, switch to the order above.

---

## 🔁 Migrating from 7.x
Version 8.0.0 keeps the `base-tests/` + `tests/` layout of 7.x, but an existing install needs configuration changes before the suite runs again. See the CHANGELOG for the full list of changes. Also follow [Upgrading from 8.0.0](#-upgrading-from-800).

> ### **⚠️ Warning:**
> Create a back-up of the current state of your testing suite before upgrading to version 8.X.X. The table below shows changes that **will break your implementation** if you do not act on them.

| Change | What to do |
| ----------- | ----------- |
| The suite logs in with one account per worker from `PLAYWRIGHT_CUSTOMER_EMAIL` / `_PASSWORD` and `PLAYWRIGHT_CUSTOMER2_EMAIL` / `_PASSWORD`, instead of `playwright+{n}@…` with `MAGENTO_EXISTING_ACCOUNT_PASSWORD` | Add the four variables to `.env` and to your CI variables. Without them every authenticated test fails its pre-flight check. Setup creates the accounts when they do not exist yet. |
| The suite is designed for 2 workers | Add `workers: 2` to your `playwright.config.ts` (`build.js` never overwrites it), or follow [Running more than 2 workers](#running-more-than-2-workers). Without it, Playwright starts a worker per two CPU cores, and every worker beyond the second fails its pre-flight check. |
| Throwaway accounts in `account.spec.ts` use `inputValues.account.emailDomain` (default `example.com`) instead of `elgentos.nl` | Nothing, unless your mail setup depends on the domain: then set `"account": { "emailDomain": "…" }` in `tests/config/input-values.json`. |
| `inputValues.coupon.codes` (one per browser) replaced by `inputValues.coupon.code` (`PWE2ETEST`) | Move a `coupon.codes` override in `tests/config/input-values.json` to `coupon.code`. |
| `setup.spec.ts` and `getCouponCode()` (with `MAGENTO_COUPON_CODE_PATTERN`) removed | Remove imports of `getCouponCode` from your overrides. Setup runs as the `setup` project since 7.0.0. |
| `isLocalhost()` removed from `@utils/url.utils`; the category filter waits for `slugs.frontend.category.attributeFilter` | Remove the import from your overrides. Without SEO-friendly URLs, override `attributeFilter` — see [Before you run](#-before-you-run). |
| `ProductPage.lightboxElements` no longer has `thumbnails`; the lightbox selectors moved to `UIReference.selectors.frontend.product` | Update POM overrides that use `thumbnails`, and move custom lightbox selectors to `tests/config/element-identifiers.json`. |
| `visualRegression` toggle is off by default | Set `"visualRegression": true` in `tests/config/test-toggles.json` to keep running the visual regression tests. |

---

## 🔁 Migrating from 6.x
Version 7.0.0 brings major breaking changes to the testing suite compared to version 6.x.

> ### **⚠️ Warning:**
> Create a back-up of the current state of your testing suite before upgrading to version 7.X.X. The table below shows changes that have been made that **will break your implementation**.

| Change      | Impact |
| ----------- | ----------- |
| Setup is now a project dependency (init.setup.ts + setup project + dependencies: ['setup']) instead of a `@setup`-tagged spec (`setup.spec.ts`). | Your `playwright.config.ts` must mirror `playwright.config.example.ts`, or setup never runs. |
| `@base/*` alias added, must be first under `paths` in root `tsconfig.json`   | Without it every POM override fails to resolve (TS2307 / collection error). |
| `@setup` tag removed | `--grep @setup` / `--grep-invert @setup` in CI match nothing |
| POM classes dropped the `Base` prefix (`BaseLoginPage` → `LoginPage`) | Copied specs/POMs need import renames |
| `AdminLogin` changed from default → named export | `import { AdminLogin } from ...` |
| Coupon codes moved from `MAGENTO_COUPON_CODE_*` `env` vars → `coupon.codes` map in `input-values.json` | These three `.env` vars are no longer in the suite.
| `tests/config/index.ts` deep-merge bug fixed (both layer paths derived from `__dirname`, collapsing to one dir) | Stores that copied this file silently lost every base default — effective config values change on upgrade. |
