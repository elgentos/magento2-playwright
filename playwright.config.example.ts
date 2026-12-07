// @ts-check

import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import fs from 'node:fs';
import { getHttpCredentials, loadEnvironment } from '@utils/env.utils';

// Not dotenv.config(): that leaves an env var exported as an empty string
// (an unresolved CI secret) shadowing the .env value. See loadEnvironment().
loadEnvironment(path.resolve(__dirname, '.env'));

// Files that should never be matched by the regular browser projects.
// setup.spec.ts is excluded because setup now runs as the 'setup' project
// (see init.setup.ts and the project block below). Defensive guard for any
// stray legacy or user copies as well.
const EXCLUDED_SPEC_FILES = new Set(['setup.spec.ts']);

function getTestFiles(baseDir: string, customDir?: string): string[] {
	const baseFiles = new Set(
		fs
			.readdirSync(baseDir)
			.filter((file) => file.endsWith('.spec.ts'))
			.filter((file) => !EXCLUDED_SPEC_FILES.has(file))
			.map((file) => path.join(baseDir, file)),
	);

	if (!customDir || !fs.existsSync(customDir)) {
		return Array.from(baseFiles);
	}

	const customFiles = fs
		.readdirSync(customDir)
		.filter((file) => file.endsWith('.spec.ts'))
		.filter((file) => !EXCLUDED_SPEC_FILES.has(file))
		.map((file) => path.join(customDir, file));

	if (customFiles.length === 0) {
		return Array.from(baseFiles);
	}

	const testFiles = new Set<string>();

	// Get base files that have an override in custom
	for (const file of baseFiles) {
		const baseFilePath = path.join(baseDir, path.basename(file));
		const customFilePath = path.join(customDir, path.basename(file));

		testFiles.add(fs.existsSync(customFilePath) ? customFilePath : baseFilePath);
	}

	// Add custom tests that aren't in base
	for (const file of customFiles) {
		if (!baseFiles.has(path.basename(file))) {
			testFiles.add(file);
		}
	}

	return Array.from(testFiles);
}

function getSetupFiles(baseDir: string, customDir?: string): string[] {
	const baseFiles = new Set(
		fs
			.readdirSync(baseDir)
			.filter((file) => file.endsWith('.setup.ts'))
			.map((file) => path.join(baseDir, file)),
	);

	if (!customDir || !fs.existsSync(customDir)) {
		return Array.from(baseFiles);
	}

	const customFiles = fs
		.readdirSync(customDir)
		.filter((file) => file.endsWith('.setup.ts'))
		.map((file) => path.join(customDir, file));

	if (customFiles.length === 0) {
		return Array.from(baseFiles);
	}

	const setupFiles = new Set<string>();

	for (const file of baseFiles) {
		const baseFilePath = path.join(baseDir, path.basename(file));
		const customFilePath = path.join(customDir, path.basename(file));
		setupFiles.add(fs.existsSync(customFilePath) ? customFilePath : baseFilePath);
	}

	for (const file of customFiles) {
		if (!baseFiles.has(path.basename(file))) {
			setupFiles.add(file);
		}
	}

	return Array.from(setupFiles);
}

const testFiles = getTestFiles(path.join(__dirname, 'base-tests'), path.join(__dirname, 'tests'));

const setupFiles = getSetupFiles(path.join(__dirname, 'base-tests'), path.join(__dirname, 'tests'));

function getArtifactRoot(): string {
	const currentDir = path.resolve(__dirname);
	const parts = currentDir.split(path.sep);
	const appIndex = parts.findIndex(
		(part, index) =>
			part === 'app' &&
			parts[index + 1] === 'design' &&
			parts[index + 2] === 'frontend' &&
			parts[index + 5] === 'web' &&
			parts[index + 6] === 'playwright',
	);

	if (appIndex >= 0) {
		return path.resolve(currentDir, '../../../../../../../');
	}

	return currentDir;
}

const artifactRoot = getArtifactRoot();

/* Reads a timeout in milliseconds from .env, falling back to the suite default.
   0 disables the timeout, as it does in Playwright itself. */
function timeoutFromEnv(name: string, fallback: number): number {
	const raw = process.env[name];
	if (raw === undefined || raw.trim() === '') {
		return fallback;
	}

	const value = Number(raw);
	if (!Number.isInteger(value) || value < 0) {
		throw new Error(`${name} must be a whole number of milliseconds, got "${raw}"`);
	}

	return value;
}

/* Every step timeout stays well below the test timeout, so a stuck test fails on
   the step that hangs instead of with a generic "Test timeout exceeded". The test
   timeout is a safety net; long flows (checkout, order history) call test.slow(). */
const testTimeout = timeoutFromEnv('PLAYWRIGHT_TEST_TIMEOUT', 45_000);
const expectTimeout = timeoutFromEnv('PLAYWRIGHT_EXPECT_TIMEOUT', 10_000);
const actionTimeout = timeoutFromEnv('PLAYWRIGHT_ACTION_TIMEOUT', 10_000);
const navigationTimeout = timeoutFromEnv('PLAYWRIGHT_NAVIGATION_TIMEOUT', 20_000);

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
	/* Directory containing the test files */
	testDir: '.',
	/* Capture the CMP "Reject all" cookies once, before any project runs. A store
	   that overrides tests/utils/global-setup.ts wins; otherwise the packaged
	   base-tests copy runs. */
	globalSetup: fs.existsSync(path.join(__dirname, 'tests/utils/global-setup.ts'))
		? './tests/utils/global-setup.ts'
		: './base-tests/utils/global-setup.ts',
	/* Set an output directory */
	outputDir: path.join(artifactRoot, 'test-results'),
	/* Run tests in files in parallel */
	fullyParallel: true,
	/* Fail the build on CI if you accidentally left test.only in the source code. */
	forbidOnly: !!process.env.CI,
	/* Retry on CI only */
	retries: process.env.CI ? 2 : 0,
	/* The suite is designed for 2 workers: each worker logs in with its own
	   customer account (PLAYWRIGHT_CUSTOMER_* and PLAYWRIGHT_CUSTOMER2_*).
	   See README → Tips → "Running more than 2 workers" before raising this. */
	workers: 2,
	/* Timeouts: see the constants above timeoutFromEnv() */
	timeout: testTimeout,
	expect: {
		timeout: expectTimeout,
		/* toPass() defaults to no timeout at all, so a failing block would only
		   stop at the test timeout */
		toPass: { timeout: expectTimeout },
	},
	/* Reporter to use. See https://playwright.dev/docs/test-reporters */
	reporter: [['html', { outputFolder: path.join(artifactRoot, 'playwright-report') }]],
	/* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
	use: {
		baseURL: process.env.PLAYWRIGHT_BASE_URL || 'https://hyva-demo.elgentos.io/',

		// Record video based on PLAYWRIGHT_VIDEO environment variable
		// See https://playwright.dev/docs/api/class-testoptions#test-options-video
		video:
			(process.env.PLAYWRIGHT_VIDEO as
				'on' | 'off' | 'retain-on-failure' | 'on-first-retry') || 'retain-on-failure',

		// Create a screenshot at the end of a test if the test fails.
		// See https://playwright.dev/docs/api/class-testoptions#test-options-screenshot
		screenshot:
			(process.env.PLAYWRIGHT_SCREENSHOT as
				'on' | 'off' | 'only-on-failure' | 'on-first-failure') || 'only-on-failure',

		// Collect trace when retrying a failed test. See https://playwright.dev/docs/trace-viewer
		trace: 'retain-on-failure',

		/* Ignore https errors if they apply (should only happen on local) */
		ignoreHTTPSErrors: true,

		/* HTTP Basic Auth for environments behind HTTP authentication (e.g. review sites) */
		httpCredentials: getHttpCredentials(),

		actionTimeout,
		navigationTimeout,
	},

	/* Configure projects for major browsers */
	projects: [
		{
			name: 'setup',
			testMatch: setupFiles,
			use: {
				...devices['Desktop Chrome'],
				userAgent: 'Playwright',
				trace: 'on',
			},
		},

		{
			name: 'chromium',
			testMatch: testFiles,
			dependencies: ['setup'],
			use: {
				...devices['Desktop Chrome'],
				userAgent: 'Playwright',
				// Chromium is the only engine that implements the View Transitions API.
				// The theme opts into cross-document transitions via `@view-transition { navigation: auto }`;
				// the resulting ::view-transition overlay leaves elements non-"stable", so Playwright
				// actionability waits (check/click/scrollIntoView) time out. Firefox and WebKit
				// have no View Transitions and pass, so we disable the feature to match them.
				launchOptions: {
					args: ['--disable-features=ViewTransition,ViewTransitionOnNavigation'],
				},
			},
		},

		{
			name: 'firefox',
			testMatch: testFiles,
			dependencies: ['setup'],
			use: {
				...devices['Desktop Firefox'],
				userAgent: 'Playwright',
			},
		},

		{
			name: 'webkit',
			testMatch: testFiles,
			dependencies: ['setup'],
			use: {
				...devices['Desktop Safari'],
				userAgent: 'Playwright',
			},
		},

		/* Test against mobile viewports. */
		// {
		//   name: 'Mobile Chrome',
		//   use: { ...devices['Pixel 5'] },
		// },
		// {
		//   name: 'Mobile Safari',
		//   use: { ...devices['iPhone 12'] },
		// },

		/* Test against branded browsers. */
		// {
		//   name: 'Microsoft Edge',
		//   use: { ...devices['Desktop Edge'], channel: 'msedge' },
		// },
		// {
		//   name: 'Google Chrome',
		//   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
		// },
	],

	/* Run your local dev server before starting the tests */
	// webServer: {
	//   command: 'npm run start',
	//   url: 'http://127.0.0.1:3000',
	//   reuseExistingServer: !process.env.CI,
	// },
});
