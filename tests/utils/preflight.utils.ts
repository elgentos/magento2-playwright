// @ts-check

/**
 * Copyright elgentos. All rights reserved.
 * https://elgentos.nl/
 *
 * @fileOverview Pre-flight checks for test data a test depends on.
 *
 * Accounts and coupon codes are provisioned by the review environment, so a
 * test that depends on them has to verify they are there before it starts.
 * Each check fails the test with a message that names the missing piece, so a
 * red test points at the setup instead of at the shop.
 *
 * Call these at the start of a test (after any toggle-based skip) or at the
 * start of a fixture that needs the data.
 */

import { expect, type Page } from '@playwright/test';
import { UIReference, inputValues } from '@config';
import ApiClient from '@utils/apiClient.utils';

/**
 * A customer account the suite logs in with.
 */
export type CustomerAccount = {
	email: string;
	password: string;
};

/**
 * The suite is designed for this many parallel workers: one pre-provisioned
 * customer account each. Running more workers needs more accounts — see
 * README → Tips → "Running more than 2 workers".
 */
export const DESIGNED_WORKER_COUNT = 2;

/**
 * Environment-variable prefix of the account for a parallel worker. Worker 0
 * uses PLAYWRIGHT_CUSTOMER_*, worker n uses PLAYWRIGHT_CUSTOMER{n + 1}_*, so
 * PLAYWRIGHT_CUSTOMER2_* is worker 1, PLAYWRIGHT_CUSTOMER3_* worker 2, etc.
 *
 * @param parallelIndex - the worker's `test.info().parallelIndex`.
 */
export function customerAccountEnvPrefix(parallelIndex: number): string {
	return parallelIndex === 0 ? 'PLAYWRIGHT_CUSTOMER' : `PLAYWRIGHT_CUSTOMER${parallelIndex + 1}`;
}

/**
 * Returns the customer account for a parallel worker, read from its
 * `{prefix}_EMAIL` and `{prefix}_PASSWORD` environment variables.
 *
 * Every worker logs in with its own account: a customer's quote is persistent
 * in Magento, so two workers sharing one account would clear and fill each
 * other's cart. At any moment, a parallel index belongs to exactly one worker.
 *
 * @param parallelIndex - the worker's `test.info().parallelIndex`.
 * @throws when either variable is missing or empty, naming both.
 */
export function getCustomerAccount(parallelIndex: number): CustomerAccount {
	const prefix = customerAccountEnvPrefix(parallelIndex);
	const emailVar = `${prefix}_EMAIL`;
	const passwordVar = `${prefix}_PASSWORD`;
	const email = process.env[emailVar]?.trim();
	const password = process.env[passwordVar];

	if (!email || !password?.trim()) {
		const missing = [emailVar, passwordVar].filter((name) => !process.env[name]?.trim());
		const workerHint =
			parallelIndex >= DESIGNED_WORKER_COUNT
				? ` The suite is designed for ${DESIGNED_WORKER_COUNT} workers; this is worker ` +
					`${parallelIndex + 1}. Run with --workers=${DESIGNED_WORKER_COUNT}, or provision an ` +
					`account per extra worker (README → Tips → "Running more than 2 workers").`
				: '';

		throw new Error(
			`Pre-flight check failed: no customer account configured for worker ${parallelIndex}. ` +
				`Missing or empty environment variable(s): ${missing.join(', ')}. ` +
				`Set them in .env or as CI variables.${workerHint}`,
		);
	}

	return { email, password };
}

/**
 * Returns every configured customer account, starting at worker 0 and
 * stopping at the first worker without an email address.
 */
export function getConfiguredCustomerAccounts(): CustomerAccount[] {
	const accounts: CustomerAccount[] = [];

	for (
		let parallelIndex = 0;
		process.env[`${customerAccountEnvPrefix(parallelIndex)}_EMAIL`]?.trim();
		parallelIndex++
	) {
		accounts.push(getCustomerAccount(parallelIndex));
	}

	return accounts;
}

/**
 * Fails when a customer account does not exist in Magento. Without this, a
 * missing account surfaces on the login form as "The account sign-in was
 * incorrect", which reads like a shop bug rather than a setup problem.
 *
 * @param email - the email address of the account a test is about to log in with.
 */
export async function assertCustomerAccountExists(email: string): Promise<void> {
	const apiClient = await new ApiClient().create();

	try {
		const response = await apiClient.get(
			`/rest/V1/customers/search` +
				`?searchCriteria[filterGroups][0][filters][0][field]=email` +
				`&searchCriteria[filterGroups][0][filters][0][value]=${encodeURIComponent(email)}` +
				`&searchCriteria[filterGroups][0][filters][0][conditionType]=eq`,
		);

		if (!response.items?.length) {
			throw new Error(
				`Pre-flight check failed: customer account ${email} does not exist in Magento. ` +
					`The review environment provisions it; until it does, the setup project ` +
					`creates it (init.setup.ts → Create_test_accounts). Check that setup ran ` +
					`against this environment, and that the PLAYWRIGHT_CUSTOMER*_EMAIL ` +
					`variables match the provisioned accounts.`,
			);
		}
	} finally {
		await apiClient.dispose();
	}
}

/**
 * Returns the customer account for a parallel worker after verifying that its
 * environment variables are set and that the account exists in Magento.
 *
 * @param parallelIndex - the worker's `test.info().parallelIndex`.
 */
export async function assertCustomerAccountAvailable(
	parallelIndex: number,
): Promise<CustomerAccount> {
	const account = getCustomerAccount(parallelIndex);
	await assertCustomerAccountExists(account.email);
	return account;
}

/**
 * Returns inputValues.coupon.code, and fails when it is missing or empty.
 * Whether the store accepts the code is checked when it is applied, by
 * assertCouponCodeAccepted().
 */
export function assertCouponCodeConfigured(): string {
	const code: unknown = inputValues.coupon?.code;

	if (typeof code !== 'string' || !code.trim()) {
		throw new Error(
			`Pre-flight check failed: inputValues.coupon.code is ${JSON.stringify(code)}. ` +
				`Set it in tests/config/input-values.json to a coupon code that exists in Magento.`,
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
