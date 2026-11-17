// @ts-check

/**
 * Copyright elgentos. All rights reserved.
 * https://elgentos.nl/
 *
 * @fileOverview Pre-flight checks for test data the suite does not create itself.
 *
 * Accounts and coupon codes are provisioned outside the suite (by the review
 * environment), so a test that depends on them has to verify they are there
 * before it starts. Each check fails the test with a message that names the
 * missing piece, so a red test points at the setup instead of at the shop.
 *
 * Call these at the start of a test (after any toggle-based skip) or at the
 * start of a fixture that needs the data.
 */

import { expect, type Page } from '@playwright/test';
import { UIReference, inputValues } from '@config';

/**
 * Environment variables holding the credentials of the pre-provisioned
 * customer accounts. All of them must be set and non-empty.
 */
export const REQUIRED_CUSTOMER_ENV_VARS = [
	'PLAYWRIGHT_CUSTOMER_EMAIL',
	'PLAYWRIGHT_CUSTOMER_PASSWORD',
	'PLAYWRIGHT_CUSTOMER2_EMAIL',
	'PLAYWRIGHT_CUSTOMER2_PASSWORD',
] as const;

/**
 * Fails when any of the customer-account environment variables is missing or
 * empty. Lists every missing variable at once, so one run is enough to see
 * everything that has to be configured.
 */
export function assertCustomerAccountsConfigured(): void {
	const missing = REQUIRED_CUSTOMER_ENV_VARS.filter((name) => !process.env[name]?.trim());

	if (missing.length > 0) {
		throw new Error(
			`Pre-flight check failed: the customer account(s) this test needs are not configured. ` +
				`Missing or empty environment variable(s): ${missing.join(', ')}. ` +
				`Set them in .env or as CI variables.`,
		);
	}
}

/**
 * The one coupon code the suite uses. The review environment provisions it, so
 * the configured value has to match it exactly.
 */
export const EXPECTED_COUPON_CODE = 'PWE2ETEST';

/**
 * Returns inputValues.coupon.code, and fails when it is not the coupon code the
 * review environment provisions (EXPECTED_COUPON_CODE).
 */
export function assertCouponCodeConfigured(): string {
	const code: unknown = inputValues.coupon?.code;

	if (code !== EXPECTED_COUPON_CODE) {
		throw new Error(
			`Pre-flight check failed: inputValues.coupon.code is ${JSON.stringify(code)}, ` +
				`but the suite only uses coupon code "${EXPECTED_COUPON_CODE}". ` +
				`Set inputValues.coupon.code to "${EXPECTED_COUPON_CODE}" in tests/config/input-values.json.`,
		);
	}

	return code;
}

/**
 * Waits for the store's answer to an applied coupon code and fails with a
 * setup-oriented message when the store rejected it. A rejection of a code
 * the suite was told is valid almost always means the coupon is missing,
 * inactive or not assigned to this website — not that the shop is broken.
 *
 * Only inspects which message appeared; the caller keeps its own assertions
 * for the success path.
 *
 * @param page - the page the coupon was applied on.
 * @param code - the coupon code that was applied.
 * @param markers - text of the success notification and of the rejection notification.
 */
export async function assertCouponCodeAccepted(
	page: Page,
	code: string,
	markers: { accepted: string; rejected: string },
): Promise<void> {
	const notifications = page
		.locator(UIReference.selectors.shared.notification)
		.filter({ visible: true });
	const accepted = notifications.filter({ hasText: markers.accepted });
	const rejected = notifications.filter({ hasText: markers.rejected });

	await expect(
		accepted.or(rejected).last(),
		`The store should answer coupon code "${code}" with a notification`,
	).toBeVisible({ timeout: 30_000 });

	if (await rejected.count()) {
		const message = (await rejected.last().textContent())?.trim();
		throw new Error(
			`Coupon code "${code}" was rejected by the store: "${message}". ` +
				`The coupon code is possibly configured incorrectly: check that it exists in Magento ` +
				`as an active cart price rule for this website, and that it matches ` +
				`inputValues.coupon.code in tests/config/input-values.json.`,
		);
	}
}
