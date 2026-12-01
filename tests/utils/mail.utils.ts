// @ts-check

/**
 * Copyright Elgentos. All rights reserved.
 * https://elgentos.nl/
 *
 * @fileoverview Reads mail delivered by the store under test, for tests that
 *               verify an emailed flow — currently the password reset test.
 *
 *               Mailpit is the implementation, because that is what the Magebox
 *               local environments run. A store on another sink (MailHog,
 *               Mailtrap, an IMAP mailbox) overrides this file in tests/utils/
 *               and keeps the same exports, which is how every other util in
 *               this suite is customized. That file-level substitution is why
 *               there is no MailClient interface and no MAIL_PROVIDER switch
 *               here: with one implementation both would only add indirection.
 */

import { request, type APIRequestContext } from '@playwright/test';
import { requireEnv } from '@utils/env.utils';

export type MailMessage = {
	id: string;
	to: string;
	subject: string;
	text: string;
	html: string;
	receivedAt: Date;
};

export type WaitForLatestOptions = {
	after: Date; // to ignore messages delivered before the test
	subject?: string; // optional subject substring, if the mailbox has >1 mail type.
	timeout?: number; // time to wait for delivery. Defaults to 30_000 (30 seconds)
	pollInterval?: number; // Defaults to 1_000 (1 second)
};

const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_POLL_INTERVAL = 1_000;
const SEARCH_LIMIT = 50;

/** Mailpit renders every address as an object, never a bare string. */
type MailpitAddress = {
	Name?: string;
	Address?: string;
};

/** A search hit. Carries no body — that needs a second request by ID. */
type MailpitListItem = {
	ID?: string;
	Created?: string;
	Subject?: string;
	To?: MailpitAddress[];
};

/**
 * GET api/v1/search. Note the casing split: the envelope is lowercase and the
 * records inside it are PascalCase.
 */
type MailpitSearchResponse = {
	messages?: MailpitListItem[];
};

/** GET api/v1/message/{ID} — Text and HTML arrive already decoded. */
type MailpitMessageResponse = {
	ID?: string;
	Subject?: string;
	Text?: string;
	HTML?: string;
	To?: MailpitAddress[];
};

/**
 * Validate and normalise a MAIL_API_URL into a base URL for the mail sink API.
 *
 * @param raw {string} - the MAIL_API_URL value, e.g. http://localhost:8025.
 * @returns the base URL with any trailing slash removed.
 * @throws when the value is not an absolute http(s) URL.
 */
export function parseMailApiUrl(raw: string): string {
	let url: URL;

	try {
		url = new URL(raw);
	} catch {
		throw new Error(
			`MAIL_API_URL must be an absolute URL such as http://localhost:8025, got "${raw}".`,
		);
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new Error(`MAIL_API_URL must use http or https, got "${raw}".`);
	}

	return raw.replace(/\/+$/, '');
}

/** The five entities Magento's mail templates can put inside an href. */
const HTML_ENTITIES: Record<string, string> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&#039;': "'",
};

function decodeEntities(value: string): string {
	return value.replace(/&(amp|lt|gt|quot|#039);/g, (entity) => HTML_ENTITIES[entity] ?? entity);
}

// Test a URL against the caller's pattern without depending on regex state.
function matches(url: string, pattern: RegExp): boolean {
	return url.search(pattern) !== -1;
}

/**
 * Pull the first URL matching `pattern` out of a message body.
 *
 *
 * @param message {MailMessage} - the message to search.
 * @param pattern {RegExp} - matched against each candidate URL, e.g. /createPassword/.
 * @returns the matching URL, with HTML entities decoded.
 * @throws when no URL in either body matches.
 */
export function extractUrl(message: MailMessage, pattern: RegExp): string {
	// Stop at characters that cannot appear in a URL, plus the quote and bracket
	// characters that delimit it in html and plain-text bodies respectively.
	const urlPattern = /https?:\/\/[^\s"'<>)\]]+/g;

	for (const body of [message.html, message.text]) {
		if (!body) {
			continue;
		}

		for (const candidate of body.match(urlPattern) ?? []) {
			const decoded = decodeEntities(candidate);
			const url = decoded.replace(/[.,;:!?]+$/, ''); // remove trailing punctuation only
			if (matches(url, pattern)) {
				return url;
			}
		}
	}

	const excerpt = (message.html || message.text).slice(0, 500);
	throw new Error(
		`No URL matching ${pattern} found in message "${message.subject}" (${message.id}).\n` +
			`Body excerpt:\n${excerpt}`,
	);
}

function addresses(to: MailpitAddress[] | undefined): string[] {
	return (to ?? []).map((entry) => entry.Address ?? '').filter(Boolean);
}

/**
 * Reads mail from the sink at `baseUrl`.
 *
 * Disposal contract: the caller owns the request context this class opens
 * lazily on first use, and must call `dispose()` when done — typically in a
 * `finally` block. `waitForLatest()` does not dispose on its own throw paths
 * (timeout, search failure, fetch failure), so a caller that skips
 * `try/finally` leaks the context for the life of the worker process.
 */
export class MailClient {
	protected context: APIRequestContext | undefined;

	constructor(protected readonly baseUrl: string) {}

	/**
	 * The request context is created on first use rather than in the constructor,
	 * so constructing a client never performs I/O — which is what lets a spec
	 * construct one straight after its `test.skip()` guards.
	 *
	 * The base URL is given a trailing slash and every request path below is
	 * relative (no leading slash), so `new URL(path, baseURL)` resolution keeps
	 * a proxied sink's path prefix (`MAIL_API_URL=https://host/mailpit`) instead
	 * of discarding it — a root-absolute path would resolve against the origin
	 * and silently drop everything after the host.
	 */
	protected async api(): Promise<APIRequestContext> {
		if (!this.context) {
			this.context = await request.newContext({ baseURL: `${this.baseUrl}/` });
		}

		return this.context;
	}

	/**
	 * Resolve with the newest message addressed to `to` that arrived after
	 * `options.after`, polling until it appears.
	 *
	 * Deliberately non-destructive: the sink's bulk delete empties the whole
	 * inbox, and the three browser projects run concurrently against one sink,
	 * so a purge by one worker would delete the mail another is waiting for.
	 * Isolation comes from the per-worker recipient address plus the cutoff.
	 *
	 * @param to {string} - the recipient address to wait for.
	 * @param options {WaitForLatestOptions} - cutoff, and optional subject filter and timings.
	 * @returns the newest matching message, bodies included.
	 * @throws when no such message arrives within the timeout, or the sink errors.
	 */
	async waitForLatest(to: string, options: WaitForLatestOptions): Promise<MailMessage> {
		// Guard against a non-finite timeout/pollInterval (e.g. NaN from a bad
		// env var): Date.now() + NaN makes the deadline check always false, so
		// the loop would otherwise poll forever instead of throwing the
		// diagnostic below.
		const timeout = Number.isFinite(options.timeout)
			? (options.timeout as number)
			: DEFAULT_TIMEOUT;
		const pollInterval = Number.isFinite(options.pollInterval)
			? (options.pollInterval as number)
			: DEFAULT_POLL_INTERVAL;
		const deadline = Date.now() + timeout;
		const api = await this.api();
		// The sink's recipient match is case-insensitive; compare the same way so
		// a message the search just found is never dropped by a stricter local
		// filter.
		const toLower = to.toLowerCase();

		for (;;) {
			const response = await api.get('api/v1/search', {
				params: { query: `to:${to}`, limit: SEARCH_LIMIT },
			});

			if (!response.ok()) {
				throw new Error(
					`Mail sink search failed [${response.status()}] at ${this.baseUrl}: ${await response.text()}`,
				);
			}

			const body = (await response.json()) as MailpitSearchResponse;
			const items = body.messages ?? [];

			// The sink's search is token-based, so "to:" can match a longer
			// address (playwright+1 also matching playwright+10). Filter exactly,
			// client-side.
			const candidates = items
				.filter((item) => item.ID && item.Created)
				.filter((item) =>
					addresses(item.To).some((address) => address.toLowerCase() === toLower),
				)
				.filter((item) => new Date(item.Created as string) >= options.after)
				.filter(
					(item) => !options.subject || (item.Subject ?? '').includes(options.subject),
				)
				.sort(
					(a, b) =>
						new Date(b.Created as string).getTime() -
						new Date(a.Created as string).getTime(),
				);

			if (candidates.length > 0) {
				return this.fetchMessage(candidates[0]);
			}

			if (Date.now() >= deadline) {
				throw new Error(
					`No mail for ${to} arrived after ${options.after.toISOString()} within ${timeout}ms ` +
						`(${items.length} message(s) matched the recipient search` +
						`${options.subject ? `, subject filter "${options.subject}"` : ''}). ` +
						`Check that the store under test delivers its mail to ${this.baseUrl}.`,
				);
			}

			await new Promise((resolve) => setTimeout(resolve, pollInterval));
		}
	}

	/**
	 * Fetch one message's bodies. Search results carry only metadata, so the
	 * timestamp comes from the search hit and the bodies from this call.
	 */
	protected async fetchMessage(item: MailpitListItem): Promise<MailMessage> {
		const api = await this.api();
		const response = await api.get(`api/v1/message/${item.ID}`);

		if (!response.ok()) {
			throw new Error(
				`Mail sink message fetch failed [${response.status()}] for ${item.ID}: ${await response.text()}`,
			);
		}

		const message = (await response.json()) as MailpitMessageResponse;

		return {
			id: message.ID ?? (item.ID as string),
			to: addresses(message.To ?? item.To).join(', '),
			subject: message.Subject ?? item.Subject ?? '',
			text: message.Text ?? '',
			html: message.HTML ?? '',
			receivedAt: new Date(item.Created as string),
		};
	}

	/** Release the request context. Safe to call more than once. */
	async dispose(): Promise<void> {
		await this.context?.dispose();
		this.context = undefined;
	}
}

/**
 * Build the mail client for the current environment.
 *
 * Guard on process.env.MAIL_API_URL and skip *before* calling this: it throws
 * when no sink is configured, which is deliberate — a store that has opted into
 * mail-dependent tests should hear about a missing variable, not silently pass.
 *
 * @returns a client pointed at the configured sink.
 * @throws when MAIL_API_URL is unset or is not an absolute http(s) URL.
 */
export function createMailClient(): MailClient {
	return new MailClient(parseMailApiUrl(requireEnv('MAIL_API_URL')));
}
