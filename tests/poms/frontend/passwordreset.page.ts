// @ts-check

import { expect, type Locator, type Page } from '@playwright/test';
import { UIReference, slugs, outcomeMarker } from '@config';
import { slugToRegex } from '@utils/url.utils';
import NotificationValidatorUtils from '@utils/notificationValidator.utils';

/**
 * The forgotten-password flow: the request form, and the form the mailed reset
 * link opens. Deliberately separate from LoginPage — a store overriding
 * LoginPage for its own markup should not inherit reset logic it did not ask
 * for, and the two flows share no fields.
 */
export class PasswordResetPage {
	constructor(public readonly page: Page) {}

	// ==============================================
	// Element getters
	// ==============================================

	// get forgotPasswordPageTitle: returns the title locator of the request form.
	protected get forgotPasswordPageTitle(): Locator {
		return this.page.getByRole('heading', {
			name: UIReference.text.frontend.passwordReset.forgotPasswordHeading,
			level: 1,
		});
	}

	// get createPasswordPageTitle: returns the title locator of the page the mailed link opens.
	protected get createPasswordPageTitle(): Locator {
		return this.page.getByRole('heading', {
			name: UIReference.text.frontend.passwordReset.createPasswordHeading,
			level: 1,
		});
	}

	// get forgotPasswordFormFields: returns the input and button locators of the request form.
	get forgotPasswordFormFields() {
		return {
			/**
			 * `exact` is required: the footer newsletter form contributes an
			 * "Email Address" textbox, which a non-exact "Email" would also match.
			 */
			emailField: this.page.getByRole('textbox', {
				name: UIReference.text.shared.forms.email,
				exact: true,
			}),
			submitButton: this.page.getByRole('button', {
				name: UIReference.text.frontend.passwordReset.submitForgottenFormLabel,
			}),
		};
	}

	// get createPasswordFormFields: returns the input and button locators of the new-password form.
	get createPasswordFormFields() {
		return {
			/**
			 * `exact` is required here too, for a different reason: "New Password"
			 * is a prefix of "Confirm New Password", so a non-exact match resolves
			 * to both fields and fails Playwright's strict mode.
			 *
			 * Matched by role and accessible name rather than by selector, because
			 * the header login form puts a second `input[name="password"]` on this
			 * same page — a CSS selector is ambiguous, the accessible name is not.
			 */
			newPasswordField: this.page.getByRole('textbox', {
				name: UIReference.text.shared.forms.newPassword,
				exact: true,
			}),
			confirmNewPasswordField: this.page.getByRole('textbox', {
				name: UIReference.text.shared.forms.newPasswordConfirm,
			}),
			/**
			 * Reads "Save Address" on this Hyvä theme, not Magento's stock
			 * "Set a New Password" — the theme's `updateSubmitBtnText()` pulls the
			 * address-book translation key onto this form. The label lives in
			 * `text.frontend.passwordReset.submitNewFormLabel`, so a store on Luma,
			 * on a fixed Hyvä, or on a localised storefront overrides it there.
			 */
			submitButton: this.page.getByRole('button', {
				name: UIReference.text.frontend.passwordReset.submitNewFormLabel,
			}),
		};
	}

	// ==============================================
	// Navigation methods
	// ==============================================

	/**
	 * Method: navigate to the forgot-password page.
	 */
	async goToForgotPasswordPage() {
		await this.page.goto(slugs.frontend.account.forgotPassword);
		await this.page.waitForLoadState();

		await expect(
			this.forgotPasswordPageTitle,
			'Checkpoint: forgot password page title is visible',
		).toBeVisible();
	}

	/**
	 * Method: open a reset link taken from a delivered mail.
	 *
	 * Takes the URL rather than rebuilding it from `slugs`, so the caller stays
	 * indifferent to the token query shape and to the store-code segment Magento
	 * puts in mailed URLs (`/default/…`), which the slugs config knows nothing
	 * about.
	 *
	 * @param url {string} - the absolute createPassword URL read from the message.
	 */
	async openResetLink(url: string) {
		await this.page.goto(url);
		await this.page.waitForLoadState();

		/**
		 * The slug is stored all-lowercase because that is where the browser ends
		 * up, not what the mail contains: Magento redirects the mailed, mixed-case
		 * createPassword URL to an all-lowercase one and strips the query string.
		 * Nothing builds a URL from this slug — openResetLink() is handed the real
		 * one — so the config value only ever has to match the landing URL.
		 *
		 * Worth asserting at all because an expired or already-consumed token
		 * redirects silently back to the forgot-password form, which would
		 * otherwise surface as a confusing failure on the password fields below.
		 */
		await expect(
			this.page,
			'Checkpoint: landed on the create-password page, not redirected back to forgot-password',
		).toHaveURL(slugToRegex(slugs.frontend.account.createPassword));

		await expect(
			this.createPasswordPageTitle,
			'Checkpoint: set a new password page title is visible',
		).toBeVisible();
	}

	// ==============================================
	// Password reset methods
	// ==============================================

	/**
	 * Method: request a reset mail for the given address.
	 *
	 * Magento answers on the login page, not in place, and its confirmation is
	 * deliberately account-agnostic — it says the same thing whether or not an
	 * account exists, to avoid leaking which addresses are registered.
	 *
	 * @param email {string} - the address to request a reset for.
	 */
	async requestReset(email: string) {
		await this.forgotPasswordFormFields.emailField.fill(email);
		// usage of .press("Enter") to prevent webkit issues with button.click();
		await this.forgotPasswordFormFields.submitButton.press('Enter');

		/**
		 * Asserts only the opening of the confirmation, never the address Magento
		 * interpolates into it: the marker is shared by every worker, while the
		 * address varies per parallel index.
		 */
		await new NotificationValidatorUtils(this.page).validate(
			outcomeMarker.passwordReset.requestConfirmedText,
		);
	}

	/**
	 * Method: set a new password on the page the mailed link opened.
	 * @param password {string} - the new password.
	 */
	async setNewPassword(password: string) {
		await this.createPasswordFormFields.newPasswordField.fill(password);
		await this.createPasswordFormFields.confirmNewPasswordField.fill(password);
		// usage of .press("Enter") to prevent webkit issues with button.click();
		await this.createPasswordFormFields.submitButton.press('Enter');

		await new NotificationValidatorUtils(this.page).validate(
			outcomeMarker.passwordReset.resetConfirmedText,
		);
	}
}
