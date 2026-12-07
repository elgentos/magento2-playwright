// @ts-check

import { expect, type Locator, type Page, test } from '@playwright/test';
import { UIReference, slugs } from '@config';
import { slugToRegex } from '@utils/url.utils';

export class CategoryPage {
	constructor(public readonly page: Page) {}

	// ==============================================
	// Element getters
	// ==============================================

	/**
	 * get categoryPageTitle
	 * Returns locator for category page title.
	 */
	protected get categoryPageTitle(): Locator {
		return this.page.getByRole('heading', { name: UIReference.text.frontend.category.title });
	}

	/**
	 * get categoryFilterItems
	 * Returns category filter locators.
	 */
	get categoryFilterItems() {
		const filterRegion = this.page.getByRole('region', {
			name: UIReference.text.frontend.category.filterRegion,
		});
		return {
			filterRegion,
			attributeFilterButton: filterRegion.getByRole('button', {
				name: UIReference.text.frontend.category.sizeFilter,
			}),
			attributeOption: filterRegion.getByRole('link', {
				name: UIReference.text.frontend.category.sizeM,
			}),
			activeFilteringHeading: filterRegion.getByRole('heading', {
				name: UIReference.text.frontend.category.activeFilter,
				level: 3,
			}),
		};
	}

	get moreProductItems() {
		return {
			itemsPerPageButton: this.page.getByLabel(UIReference.text.frontend.common.itemsPerPage),
			productGrid: this.page.locator(UIReference.selectors.frontend.category.productGrid),
		};
	}

	/**
	 * get sortButton
	 * Returns locator for category sort button.
	 */
	get sortButton() {
		return this.page.getByLabel(UIReference.text.frontend.category.sortBy);
	}

	get viewSwitcher() {
		return this.page
			.getByLabel(UIReference.text.frontend.category.viewSwitch, { exact: true })
			.locator(UIReference.selectors.frontend.category.activeView);
	}

	// ==============================================
	// Navigation methods
	// ==============================================

	/**
	 * Method to navigate to category page
	 */
	async goToCategoryPage() {
		await this.page.goto(slugs.frontend.category.index);
		await this.page.waitForLoadState();

		await expect(this.categoryPageTitle).toBeVisible();
	}

	// ==============================================
	// Page-interaction methods
	// ==============================================

	/**
	 * Method to filter category on an attribute.
	 * Default attribute is size,
	 * but locators can be updated to filter on different attribute.
	 */
	async filterOnAttribute() {
		// declare 'this.categoryFilterItems' once to avoid having to use it everywhere.
		const { attributeFilterButton, attributeOption, activeFilteringHeading } =
			this.categoryFilterItems;

		// Scroll to the attribute filter to trigger Alpine.js deferred initialization
		await attributeFilterButton.scrollIntoViewIfNeeded();

		// Check if the size filter is already opened, if not open it
		// Retry loop: a short attempt lets toPass() click again; both scale with the test timeout.
		await expect(async () => {
			const isExpanded = await attributeFilterButton.getAttribute('aria-expanded');

			if (isExpanded !== 'true') {
				await attributeFilterButton.click();
			}

			await expect(attributeOption).toBeVisible({ timeout: test.info().timeout / 20 });
		}).toPass({ timeout: test.info().timeout / 4 });

		await attributeOption.click();
		await this.page.waitForURL(slugToRegex(slugs.frontend.category.attributeFilter));

		// Verify the active filtering section and selected option are exposed accessibly.
		await expect(
			activeFilteringHeading,
			'Active filtering heading should be visible',
		).toBeVisible();
		await expect(
			attributeOption,
			'Selected size filter should be visible',
		).toHaveAccessibleName(
			new RegExp(
				`${UIReference.text.frontend.category.sizeM}.*${UIReference.text.frontend.category.filterSelected}`,
				'i',
			),
		);
	}

	/**
	 * Method to sort products on category price by attribute.
	 * default attribute given in test is price.
	 */
	async sortProducts(attribute: string) {
		const sortRegex = new RegExp(`[?&]product_list_order=${attribute}`);

		await this.sortButton.selectOption(attribute);
		await this.page.waitForURL(sortRegex);

		const selectedValue = await this.page.$eval(
			UIReference.selectors.frontend.category.sortBy,
			(sel) => (sel as HTMLSelectElement).value,
		);

		// Verification:
		// Sort button should show selected attribute, and url should have ordering appended
		expect(selectedValue, `Sort button should now display ${attribute}`).toEqual(attribute);
		expect(this.page.url(), `URL should contain ?product_list_order=${attribute}`).toContain(
			`product_list_order=${attribute}`,
		);
	}

	/**
	 * Method for the test "Change_amount_of_products_shown"
	 * Selects a higher 'items per page button' than currently shown,
	 * then confirms these changes have taken effect.
	 */
	async showMoreProducts() {
		const { itemsPerPageButton, productGrid } = this.moreProductItems;

		await itemsPerPageButton.selectOption('36');
		const itemsRegex = /[?&]product_list_limit=36/;
		// Only wait for the navigation to commit: in WebKit, parsing the 36-product page can
		// delay even DOMContentLoaded past the navigation timeout. Waiting for the commit also
		// matters below: until then the locators still resolve on the old page, whose limiter
		// already shows the value just selected.
		await this.page.waitForURL(itemsRegex, { waitUntil: 'commit' });

		// The limiter sits below the product grid, so it only exists once every product card
		// above it has been parsed. On the 36-product page (~1.2 MB of HTML) that takes WebKit
		// longer than the navigation timeout, so this wait gets half the test's budget, which
		// test.slow() raises.
		await expect(
			itemsPerPageButton,
			'Product list should be fully loaded, showing 36 items per page',
		).toHaveValue('36', { timeout: test.info().timeout / 2 });

		await expect(
			productGrid.locator('li'),
			'Amount of items on the page should be 36',
		).toHaveCount(36);
	}

	/**
	 * Method to update the view begin used.
	 * Retrieves current view (grid or list) and switches to the other.
	 */
	async switchView() {
		const activeView = await this.viewSwitcher.getAttribute('title');
		const viewRegex = /[?&]product_list_mode=list/;

		if (activeView == 'Grid') {
			await this.page.getByLabel(UIReference.text.frontend.category.viewList).click();
		} else {
			await this.page.getByLabel(UIReference.text.frontend.category.viewGrid).click();
		}

		await this.page.waitForURL(viewRegex);

		const newActiveView = await this.viewSwitcher.getAttribute('title');
		expect(
			newActiveView,
			`View (now ${newActiveView}) should be switched (old: ${activeView})`,
		).not.toEqual(activeView);
		expect(
			this.page.url(),
			`URL should contain ?product_list_mode=${newActiveView?.toLowerCase()}`,
		).toContain(`?product_list_mode=${newActiveView?.toLowerCase()}`);
	}
}
