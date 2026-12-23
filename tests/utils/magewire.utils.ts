// @ts-check

import { expect, type Locator, type Page, type Request } from '@playwright/test';

/**
 * Magewire traffic observed for a single Page.
 *
 * @property inFlight - requests that have started but not yet settled. Keyed on
 *   the Request object rather than the URL: a Magewire cascade can have two
 *   concurrent posts to the same component, and keying on URL collapses them
 *   into one entry so the first response drains the set while the second is
 *   still open.
 * @property lastActivityAt - timestamp of the most recent request or response,
 *   used to measure how long the cascade has been quiet.
 */
type MagewireTraffic = {
	inFlight: Set<Request>;
	lastActivityAt: number;
};

/**
 * A Magewire component root (the element carrying wire:id). Livewire v2 stores
 * its Component instance on that element as `__livewire`. Internal API: only the
 * one method waitForModelSync() needs is typed here.
 */
type MagewireRootElement = HTMLElement & {
	__livewire?: {
		getPropertyValueIncludingDefers(name: string): unknown;
	};
};

/** The parts of a Livewire v2 message this suite reads. */
type MagewirePayload = {
	fingerprint?: { name?: string };
	updates?: {
		type?: string;
		payload?: { name?: string; method?: string; event?: string };
	}[];
};

/**
 * What a Magewire request asks the server to do.
 *
 * @property component - name of the component the request is addressed to.
 * @property updates - its updates as `type:name`, e.g. `syncInput:address.city`,
 *   `callMethod:store` or `fireEvent:shipping_method_selected`.
 */
export type MagewireMessage = {
	component: string;
	updates: string[];
};

/**
 * @property until - matches the request the wait has to see before a short
 *   quiet period counts as settled. For work Magewire starts on a timer.
 */
export type MagewireWaitOptions = {
	until?: (message: MagewireMessage) => boolean;
};

function readMagewireMessage(request: Request): MagewireMessage {
	let payload: MagewirePayload | null = null;
	try {
		payload = request.postDataJSON() as MagewirePayload | null;
	} catch {
		// Not a JSON post: the URL below still identifies the component.
	}

	return {
		component:
			payload?.fingerprint?.name ?? new URL(request.url()).pathname.split('/').pop() ?? '',
		updates: (payload?.updates ?? []).map(({ type, payload: update }) =>
			[type, update?.event ?? update?.method ?? update?.name].filter(Boolean).join(':'),
		),
	};
}

class MagewireUtils {
	/**
	 * Traffic is tracked per Page, not per instance. Every page object extending
	 * MagewireUtils creates its own instance, so instance-local state means each
	 * page object observes nothing but its own listeners - and a page object that
	 * never called startMonitoring() sees an empty set forever, turning
	 * waitForMagewireRequests() into a fixed short sleep.
	 */
	protected static readonly traffic = new WeakMap<Page, MagewireTraffic>();

	protected page: Page;

	constructor(page: Page) {
		this.page = page;
		this.startMonitoring();
	}

	/**
	 * Sets up request/response monitoring for Magewire traffic.
	 *
	 * Called from the constructor, so monitoring is always active before any
	 * Magewire activity this instance could wait on. Idempotent per Page:
	 * listeners are attached once, however many page objects wrap that Page.
	 */
	startMonitoring(): void {
		if (MagewireUtils.traffic.has(this.page)) {
			return;
		}

		const traffic: MagewireTraffic = { inFlight: new Set(), lastActivityAt: 0 };
		MagewireUtils.traffic.set(this.page, traffic);

		this.page.on('request', (request) => {
			if (this.isMagewireRequest(request.url())) {
				traffic.inFlight.add(request);
				traffic.lastActivityAt = Date.now();
			}
		});

		const settle = (request: Request) => {
			if (traffic.inFlight.delete(request)) {
				traffic.lastActivityAt = Date.now();
			}
		};

		this.page.on('response', (response) => settle(response.request()));
		this.page.on('requestfailed', settle);
	}

	protected get traffic(): MagewireTraffic {
		return MagewireUtils.traffic.get(this.page) ?? { inFlight: new Set(), lastActivityAt: 0 };
	}

	/**
	 * Waits until all Magewire network requests are completed.
	 *
	 * The triggering action (e.g. a radio check) typically returns before the
	 * Magewire POST fires, because Alpine.js debounces input/change events.
	 * Without a wait for the request to *start*, the active-set check below
	 * trivially passes and we move on while a request is still queued.
	 *
	 * Selecting a shipping or payment method also starts a *cascade*: only once
	 * that syncInput response lands does the client fire follow-up requests
	 * (shipping_method_selected, payment_method_selected, ...) at the other
	 * checkout components. Between those, nothing is in flight for up to 67 ms
	 * (measured for #616), so "no requests right now" does not mean settled -
	 * hence the quiet period.
	 *
	 * Hyvä Checkout also saves the guest address on a timer, 3 s after the last
	 * change. No quiet period can tell that apart from being settled, so pass
	 * `until` to name the request that has to come first. If it never comes (a
	 * store without that timer), the wait ends once the timer must have expired.
	 */
	async waitForMagewireRequests({ until }: MagewireWaitOptions = {}): Promise<void> {
		const debounceWindow = 600; // covers typical Alpine.js @input.debounce delays
		const quietPeriod = 500; // must exceed the gaps between cascaded requests
		const timerPeriod = 3500; // must exceed Hyvä Checkout's 3 s save timer
		const maxWaitTime = 30000;
		const checkInterval = 50;

		const traffic = this.traffic;
		const calledAt = Date.now();
		let awaitingRequest = until !== undefined;

		const watch = (request: Request) => {
			if (this.isMagewireRequest(request.url()) && until?.(readMagewireMessage(request))) {
				awaitingRequest = false;
			}
		};
		this.page.on('request', watch);

		try {
			// If nothing is in flight yet, give a pending request a chance to fire.
			if (traffic.inFlight.size === 0) {
				await this.page
					.waitForRequest(/\/magewire\//, { timeout: debounceWindow })
					.catch(() => null);
			}

			const start = Date.now();

			while (Date.now() - start <= maxWaitTime) {
				const quietSince = awaitingRequest
					? Math.max(traffic.lastActivityAt, calledAt)
					: traffic.lastActivityAt;
				const quiet =
					traffic.inFlight.size === 0 &&
					Date.now() - quietSince >= (awaitingRequest ? timerPeriod : quietPeriod);

				if (quiet) {
					await this.waitForMagewireDomIdle();

					// The DOM-idle wait is itself a window in which the cascade can resume.
					if (traffic.inFlight.size === 0) {
						return;
					}
				}

				await this.page.waitForTimeout(checkInterval);
			}

			throw new Error('[Magewire] Timeout: Still pending requests after wait');
		} finally {
			this.page.off('request', watch);
		}
	}

	/**
	 * Waits until Magewire has registered the value of a bound input.
	 *
	 * A text input bound with wire:model.defer only hands its value to the
	 * component after a 150 ms debounce. A wire:click flushes that debounce
	 * before it sends its action, but an Alpine handler calling $wire directly
	 * does not - Hyvä Checkout's coupon form (x-on:click="apply", which runs
	 * wire.trigger('apply')) then posts without the value, and the store answers
	 * as if the field were empty. Playwright fills and clicks well inside those
	 * 150 ms, so call this between fill() and the click.
	 *
	 * Relies on Livewire v2 internals (`__livewire` on the component root and
	 * getPropertyValueIncludingDefers()). An input that is not bound to Magewire
	 * passes straight through.
	 */
	async waitForModelSync(field: Locator): Promise<void> {
		await expect
			.poll(
				() =>
					field.evaluate((el: HTMLInputElement) => {
						const root = el.closest<MagewireRootElement>('[wire\\:id]');
						const component = root?.__livewire;
						const binding = el
							.getAttributeNames()
							.find((name) => name.startsWith('wire:model'));

						if (!component || !binding) {
							return true;
						}

						const model = el.getAttribute(binding) ?? '';
						return component.getPropertyValueIncludingDefers(model) === el.value;
					}),
				{
					message: 'Magewire should register the value of the field',
					intervals: [50],
				},
			)
			.toBe(true);
	}

	protected async waitForMagewireDomIdle(): Promise<void> {
		// 1. Check if there is no processing ongoing
		await this.page.waitForFunction(
			() => {
				return !(window.magewire && (window.magewire as any).processing);
			},
			{ timeout: 30000 },
		);

		// 2. Wait for all loader elements to disappear from the DOM
		const loader = this.page.locator('.magewire.notification.message.relative.sync-input');
		await expect(loader).toHaveCount(0, { timeout: 30000 });
	}

	protected isMagewireRequest(url: string): boolean {
		// Magewire posts go to /magewire/post/livewire/message/...
		return url.includes('/magewire/');
	}
}

export default MagewireUtils;
