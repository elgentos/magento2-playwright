// @ts-check

/**
 * Copyright Elgentos. All rights reserved.
 * https://elgentos.nl/
 *
 * @fileoverview various tests to ensure authentication is possible on the webshop.
 */

import { guestTest as test, expect } from '@utils/fixtures.utils';

import { LoginPage } from '@poms/frontend/login.page';
import { requireEnv } from '@utils/env.utils';
import { assertCustomerAccountsConfigured } from '@utils/preflight.utils';

import { outcomeMarker, inputValues } from '@config';

/**
 * Test: a guest logs in using correct credentials.
 * @assume the necessary account(s) have been created through the setup project (init.setup.ts)
 * @param page - Playwright page instance used for interacting with the website.
 */
test('User_logs_in_with_valid_credentials', { tag: '@hot' }, async ({ page }) => {
	assertCustomerAccountsConfigured();

	const id = test.info().parallelIndex;
	const user = `playwright+${id}@${inputValues.account.emailDomain}`;
	const password = requireEnv(`MAGENTO_EXISTING_ACCOUNT_PASSWORD`);

	const loginPage = new LoginPage(page);
	await loginPage.goToLoginPage();
	await loginPage.login(user, password);

	// read customer Cache
	const readCustomerCache = () =>
		page.evaluate(() => {
			const data = localStorage.getItem('mage-cache-storage');
			return data ? JSON.parse(data) : null;
		});

	// assertion to check userdata is present in cache
	await expect
		.poll(async () => (await readCustomerCache())?.customer?.fullname, {
			message: 'Customer section should be written to mage-cache-storage',
		})
		.toBeTruthy();

	// // Wait for network idle to ensure cache storage is updated.
	// await page.waitForLoadState('networkidle');

	const customerData = await page.evaluate(() => {
		const data = localStorage.getItem('mage-cache-storage');
		return data ? JSON.parse(data) : null;
	});

	// Confirm user is logged in
	expect(customerData, `Customer data should exist in localStorage`).toBeTruthy();
	expect(customerData, `Customer data should contain customer information`).toHaveProperty(
		'customer',
	);

	// Soft expects below (not required to pass)
	expect
		.soft(customerData.customer.fullname, `Customer firstname should match`)
		.toContain(inputValues.account.firstName);
	expect
		.soft(customerData.customer.fullname, `Customer lastname should match`)
		.toContain(inputValues.account.lastName);
});

/**
 * Test: a guest can't log in with invalid credentials
 * @param page - Playwright page instance used for interacting with the website.
 */
test('Invalid_credentials_are_rejected', async ({ page }) => {
	const loginPage = new LoginPage(page);
	await loginPage.loginExpectError(
		'invalid@example.com',
		'wrongpassword',
		outcomeMarker.login.invalidCredentialsMessage,
	);
});

/**
 * Test: a login attempt fails if the guest does not provide a password
 * @param page - Playwright page instance used for interacting with the website.
 */
test('Login_fails_with_missing_password', async ({ page }) => {
	const loginPage = new LoginPage(page);
	await loginPage.loginExpectError('invalid@example.com', '', '');
});
