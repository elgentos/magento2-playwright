// @ts-check

import { expect, type Locator, type Page } from '@playwright/test';
import { UIReference, outcomeMarker, slugs } from '@config';
import NotificationValidatorUtils from '@utils/notificationValidator.utils';
import { slugToRegex } from '@utils/url.utils';

// The lightbox opens and closes with an animated transition. WebKit on a loaded CI runner
// can take several seconds to finish it, well past the default 5s expect timeout.
const LIGHTBOX_TRANSITION_TIMEOUT = 30_000;

// Upper bound on the images the lightbox test clicks through, so a product with a large
// gallery does not slow the test down.
const MAX_LIGHTBOX_IMAGES = 3;

export class ProductPage {
	constructor(public readonly page: Page) {}

	// ==============================================
	// Element getters
	// ==============================================

	/**
	 * get productPageTitle method
	 * Returns a function that returns locator for product page title.
	 * Required since the page title depends on the product we're navigating to.
	 * @param product {string} - name of the product
	 */
	protected get productPageTitle() {
		return (product: string) =>
			this.page.getByLabel('Product Info').getByText(product, { exact: true });
	}

	/**
	 * get productInteraction
	 * Returns elements needed to add product to cart, wishlist, or compare
	 */
	get productInteraction() {
		return {
			addToCartButton: this.page.getByRole('button', {
				name: UIReference.text.shared.buttons.addToCart,
				exact: true,
			}),
			addToCompareButton: this.page.getByLabel(
				UIReference.text.frontend.product.addToCompare,
				{ exact: true },
			),
			addToWishlistButton: this.page.getByLabel(
				UIReference.text.shared.buttons.addToWishlist,
				{ exact: true },
			),
			quantityField: this.page.getByRole('spinbutton', {
				name: UIReference.text.shared.forms.quantity,
			}),
		};
	}

	/**
	 * get configurableProductOptions
	 * Returns locator for the product options
	 */
	get configurableProductOptions() {
		const field = this.page.locator(UIReference.selectors.frontend.product.optionForm);
		return {
			options: field.getByRole('radiogroup'),
		};
	}

	/**
	 * get reviewFormFields
	 * Returns the elements of the product review form
	 */
	get reviewFormFields() {
		return {
			stars: this.page.getByRole('radio', { name: '5 stars' }),
			nickname: this.page.getByPlaceholder('Nickname*'),
			summary: this.page.getByPlaceholder('Summary*'),
			review: this.page.getByPlaceholder('Review*'),
			submitButton: this.page.getByRole('button', { name: 'Submit Review' }),
			loader: this.page.getByRole('img', { name: 'loader' }),
		};
	}

	/**
	 * get reviewsPerPage
	 * Returns locator that determines the amount of reviews shown on the page
	 */
	get reviewsPerPageDropdown() {
		return this.page.locator('#limiter');
	}

	/**
	 * get lightboxElements
	 * Returns the various elements related to the lightbox:
	 * a tool to show the product pictures in a larger box.
	 * The lightbox is the gallery dialog with a 'close fullscreen' button; every element
	 * inside it is scoped to that dialog. You move between images by clicking the
	 * thumbnails, and `image` is the main image that is visible at that moment.
	 */
	get lightboxElements() {
		const fullScreenCloseButton = this.page.getByRole('button', {
			name: UIReference.text.frontend.product.fullScreenClose,
			exact: true,
		});
		const lightbox = this.page.getByRole('dialog').filter({ has: fullScreenCloseButton });

		return {
			fullScreenOpener: this.page
				.getByRole('button', { name: UIReference.text.frontend.product.fullScreenOpen })
				.first(),
			lightbox,
			fullScreenCloser: lightbox.getByRole('button', {
				name: UIReference.text.frontend.product.fullScreenClose,
				exact: true,
			}),
			// While images cross-fade, two can be visible at once; `first()` keeps the
			// locator strict, and a retrying assertion waits for the old one to fade out.
			image: lightbox
				.locator(UIReference.selectors.frontend.product.lightboxImage)
				.filter({ visible: true })
				.first(),
			thumbnails: lightbox.getByRole('button', {
				name: UIReference.text.frontend.product.viewLargerImage,
			}),
		};
	}

	// ==============================================
	// Navigation methods
	// ==============================================

	/**
	 * method to navigate to a product page.
	 * @param product {string} - name of the product
	 * @param slug {string} - the slug to navigate to
	 */
	async goToProductPage(product: string, slug: string) {
		await this.page.goto(slug);
		await this.page.waitForLoadState();

		await expect(this.productPageTitle(product)).toBeVisible();
	}

	// ==============================================
	// Cart-related methods
	// ==============================================

	/**
	 * Method to add a simple product to the user's/guest's cart.
	 * @param product {string} - name of the product
	 * @param slug {slug} - slug where the product is located
	 * @param quantity {string} - optional: if provided,
	 * the amount of the product to add to the cart.
	 */
	async addSimpleProductToCart(product: string, slug: string, quantity?: string) {
		await this.goToProductPage(product, slug);

		if (quantity) {
			await this.productInteraction.quantityField.fill(quantity);
		}
		await this.productInteraction.addToCartButton.click();

		await new NotificationValidatorUtils(this.page).validate(
			`${outcomeMarker.productPage.simpleProductAddedNotification} ${product} ${outcomeMarker.productPage.productAddedNotificationSuffix}`,
		);
	}

	/**
	 * Method to add a configurable product to the user's/guest's cart.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 * @param quantity {string} - optional: if provided,
	 * the amount of the product to add to the cart.
	 */
	async addConfigurableProductToCart(product: string, url: string, quantity?: string) {
		await this.page.goto(url);
		await expect(this.productPageTitle(product), `Checkpoint: title is visible`).toBeVisible();

		const productAddedNotification = `${outcomeMarker.productPage.simpleProductAddedNotification} ${product} ${outcomeMarker.productPage.productAddedNotificationSuffix}`;
		const { optionValue, optionLabel } = UIReference.selectors.frontend.product;

		// each product option (size, color) is a swatch list with role="radiogroup"
		const productOptionGroups = this.configurableProductOptions.options;

		// wait for the color and size selectors are actually visible
		await expect(
			productOptionGroups.first(),
			`Checkpoint: first product option is visible`,
		).toBeVisible();
		await expect(
			productOptionGroups.last(),
			`Checkpoint: last product option is visible`,
		).toBeVisible();

		// loop through each product option within the form
		for (const option of await productOptionGroups.all()) {
			// The radio sits behind its own label (z-index:-1), so click the label rather
			// than checking the radio. Pick a label whose radio is enabled: values that do
			// not exist for the current selection can stay in the DOM, disabled.
			const optionValueLabel = option
				.locator(optionLabel)
				.filter({ has: this.page.locator(`${optionValue}:enabled`) })
				.first();
			await optionValueLabel.click();
			await expect(
				optionValueLabel.locator(optionValue),
				`Checkpoint: product option is selected`,
			).toBeChecked();
		}

		if (quantity) {
			// set quantity
			await this.page.getByLabel(UIReference.text.shared.forms.quantity).fill(quantity);
		}

		await this.productInteraction.addToCartButton.click();
		await new NotificationValidatorUtils(this.page).validate(productAddedNotification);
	}

	// ==============================================
	// Product list-related methods
	// ==============================================

	/**
	 * Method to add a product to the comparison list.
	 * Adds product, then confirms product is present in list.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 */
	async addProductToCompare(product: string, slug: string) {
		await this.goToProductPage(product, slug);

		await this.productInteraction.addToCompareButton.click();

		await new NotificationValidatorUtils(this.page).validate(
			`${outcomeMarker.comparePage.productAddedNotificationTextOne} ${product} ${outcomeMarker.comparePage.productAddedNotificationTextTwo}`,
		);

		await this.page.goto(slugs.frontend.product.comparison);

		// Final assertions: page should load and title should be visible.
		// Additionally, name of the product we added should in the list.
		await expect(
			this.page.getByRole('heading', { name: UIReference.text.frontend.compare.title }),
			`Checkpoint: comparison page title is visible`,
		).toBeVisible();
		await expect(
			this.page.getByRole('cell', { name: product }).getByText(product, { exact: true }),
		).toBeVisible();
	}

	/**
	 * NOTE: THE TEST 'ADD_PRODUCT_TO_WISHLIST' IS CURRENTLY SET TO FIXME.
	 * Method to add a product to the wishlist.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 */
	async addProductToWishlist(product: string, slug: string) {
		await this.goToProductPage(product, slug);

		await this.productInteraction.addToWishlistButton.click();
		await this.page.waitForURL(slugToRegex(slugs.frontend.wishlist.index));

		await new NotificationValidatorUtils(this.page).validate(
			`${product} ${outcomeMarker.wishListPage.wishListAddedNotification}`,
		);

		await expect(
			this.page
				.locator(UIReference.selectors.frontend.wishlist.itemGrid)
				.getByText(product, { exact: true }),
			`Product name is shown in wishlist item overview`,
		).toBeVisible();
	}

	// ==============================================
	// Review-related methods
	// ==============================================

	/**
	 * NOTE: THE TEST 'LEAVE_A_PRODUCT_REVIEW' IS CURRENTLY SET TO FIXME.
	 * Method to leave a review for a product.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 */
	async leaveProductReview(product: string, slug: string) {
		await this.goToProductPage(product, slug);

		await this.reviewFormFields.stars.scrollIntoViewIfNeeded();

		await this.reviewFormFields.stars.click();
		await this.reviewFormFields.nickname.fill('John');
		await this.reviewFormFields.summary.fill('Summary of my review');
		await this.reviewFormFields.review.fill(
			'A longer paragraph containing details of my opinions of the product',
		);
		await this.reviewFormFields.submitButton.click();

		await this.reviewFormFields.loader.waitFor({ state: 'hidden' });

		// We don't use the notificationvalidator here,
		// since this noitification is appended to the review form rather than up top -
		// meaning the notificationvalidator won't find this.
		await expect(
			this.page.getByText(outcomeMarker.productPage.reviewSubmittedNotification),
			`Notification that review has been submitted for moderation is visible`,
		).toBeVisible();
	}

	/**
	 * Method to update the amount of reviews shown on the product page.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 */
	async changeReviewCountAndVerify(product: string, slug: string) {
		await this.goToProductPage(product, slug);

		await this.reviewsPerPageDropdown.scrollIntoViewIfNeeded();
		// get the actual number shown on 'Show' dropdown on the page
		const initialReviewAmount = await this.reviewsPerPageDropdown.evaluate(
			(el: HTMLSelectElement) => el.selectedOptions[0].textContent?.trim(),
		);

		// Select a new amount of reviews that's different from the current amount.
		let newValue;
		initialReviewAmount == '20' ? (newValue = '50') : (newValue = '20');
		await this.reviewsPerPageDropdown.selectOption({ label: newValue });
		newValue == '20'
			? await this.page.waitForURL(/[?&]limit=20/)
			: await this.page.waitForURL(/[?&]limit=50/);

		// Retrieve new value shown on page
		await this.reviewsPerPageDropdown.scrollIntoViewIfNeeded();
		const newReviewAmount = await this.reviewsPerPageDropdown.evaluate(
			(el: HTMLSelectElement) => el.selectedOptions[0].textContent?.trim(),
		);

		// Final assertions: confirm the reviewAmount on the page is updated
		expect(
			initialReviewAmount,
			`initial amount of reviews (${initialReviewAmount}) does not equal new amount (${newReviewAmount})`,
		).not.toEqual(newReviewAmount);
	}

	// ==============================================
	// Media gallery-related methods
	// ==============================================

	/**
	 * Method to open the lightbox (product picture views) and scroll through images.
	 * Used in the test 'Open_pictures_in_lightbox_and_scroll'.
	 * @param product {string} - name of the product
	 * @param slug {string} - slug where the product is located
	 */
	async openLightboxAndScrollThrough(product: string, slug: string) {
		await this.goToProductPage(product, slug);

		const { fullScreenOpener, lightbox, fullScreenCloser, image, thumbnails } =
			this.lightboxElements;

		await fullScreenOpener.click();
		await expect(lightbox, `lightbox should be open`).toBeVisible();
		// The lightbox fades in; interacting with it mid-transition makes clicks unreliable.
		await expect(lightbox, `lightbox should be fully faded in`).toHaveCSS('opacity', '1', {
			timeout: LIGHTBOX_TRANSITION_TIMEOUT,
		});

		// The first thumbnail is the image the lightbox opens on; click the ones after it.
		const imageCount = Math.min(await thumbnails.count(), MAX_LIGHTBOX_IMAGES);
		let imagesShown = 1;
		while (imagesShown < imageCount) {
			const previousSrc = (await image.getAttribute('src')) ?? '';
			await thumbnails.nth(imagesShown).click();
			await expect(image, `lightbox should show the next image`).not.toHaveAttribute(
				'src',
				previousSrc,
			);
			imagesShown++;
		}
		expect(imagesShown, `lightbox should scroll through more than one image`).toBeGreaterThan(
			1,
		);

		// wait for the 'close lightbox' button to be visible.
		await expect(async () => {
			await expect(fullScreenCloser).toBeVisible();
		}).toPass();

		await fullScreenCloser.click();

		await expect(lightbox, `lightbox should be closed`).toBeHidden({
			timeout: LIGHTBOX_TRANSITION_TIMEOUT,
		});
	}
}
