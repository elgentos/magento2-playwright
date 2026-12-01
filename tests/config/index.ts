// @ts-check

import fs from 'fs';
import merge from 'lodash.merge';
import path from 'path';

/**
 * Both config layers sit exactly two levels below the project root:
 *   <root>/base-tests/config  - defaults, regenerated from the package on install
 *   <root>/tests/config       - store overrides
 * Deriving the root from __dirname keeps the layers fixed no matter which of the
 * two the @config alias resolved this module from, so the fallback merge holds
 * whether or not a store keeps its own copy of this file.
 */
const projectRoot = path.resolve(__dirname, '../..');
const fallbackDir = path.join(projectRoot, 'base-tests', 'config');
const overrideDir = path.join(projectRoot, 'tests', 'config');

function readConfigFile(dirPath: string, fileName: string): object {
	const filePath = path.join(dirPath, fileName);
	return fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf-8')) : {};
}

function loadAndMergeConfig(fileName: string): Record<string, any> {
	return merge({}, readConfigFile(fallbackDir, fileName), readConfigFile(overrideDir, fileName));
}

export const UIReference = loadAndMergeConfig('element-identifiers.json');
export const outcomeMarker = loadAndMergeConfig('outcome-markers.json');
export const inputValues = loadAndMergeConfig('input-values.json');
export const slugs = loadAndMergeConfig('slugs.json');
export const toggles = loadAndMergeConfig('test-toggles.json');
