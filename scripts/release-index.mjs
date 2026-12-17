#!/usr/bin/env node
/**
 * Generates or verifies the GitHub Release update index.
 *
 * Usage:
 *   node scripts/release-index.mjs [--repo <owner/name>] [--output <file>] [--token <token>]
 *                                  [--include-tag <tag>] [--generated-at <iso>] [--check]
 *                                  [--validate-only]
 *
 * `--check` regenerates in memory and exits non-zero when the release list or the committed file
 * disagree, which keeps the published index from silently going stale.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { buildReleaseIndex, serializeReleaseIndex, versionFromTag } from './lib/releaseIndex.mjs';

const DEFAULT_REPO = 'aliveranme/Rebuild-gitlens';
const REPO = process.env.GITHUB_REPOSITORY ?? DEFAULT_REPO;

const USAGE = `Usage: node scripts/release-index.mjs [--repo <owner/name>] [--output <file>]
                                      [--token <token>] [--include-tag <tag>] [--generated-at <iso>]
                                      [--check] [--validate-only]
`;

function parseArgs(argv) {
	const options = {
		repo: REPO,
		output: undefined,
		token: process.env.GITHUB_TOKEN,
		includeTag: undefined,
		generatedAt: undefined,
		check: false,
		validateOnly: false,
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		switch (arg) {
			case '--repo':
			case '--output':
			case '--token':
			case '--include-tag':
			case '--generated-at': {
				const value = argv[++i];
				if (value == null || value === '' || value.startsWith('--')) throw new Error(`${arg} requires a value`);
				if (arg === '--repo') options.repo = value;
				else if (arg === '--output') options.output = value;
				else if (arg === '--include-tag') options.includeTag = value;
				else if (arg === '--generated-at') options.generatedAt = value;
				else options.token = value;
				break;
			}
			case '--check':
				options.check = true;
				break;
			case '--validate-only':
				options.validateOnly = true;
				break;
			case '--help':
				console.log(USAGE);
				process.exit(0);
				break;
			default:
				throw new Error(`unknown argument: ${arg}\n\n${USAGE}`);
		}
	}
	return options;
}

function releaseForTag(repo, tag) {
	const version = versionFromTag(tag);
	if (version == null) throw new Error(`--include-tag is not a version tag: ${tag}`);

	const base = `https://github.com/${repo}/releases/download/${tag}`;
	return {
		tag_name: tag,
		published_at: process.env.RELEASE_PUBLISHED_AT ?? new Date().toISOString(),
		html_url: `https://github.com/${repo}/releases/tag/${tag}`,
		assets: [
			{
				name: `gitlens-${version}.vsix`,
				browser_download_url: `${base}/gitlens-${version}.vsix`,
			},
			{
				name: `gitlens-${version}.vsix.sha256`,
				browser_download_url: `${base}/gitlens-${version}.vsix.sha256`,
			},
		],
	};
}

async function fetchReleases(repo, token) {
	const releases = [];
	for (let page = 1; ; page++) {
		const url = `https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`;
		const response = await fetch(url, {
			headers: {
				Accept: 'application/vnd.github+json',
				'User-Agent': 'rebuild-gitlens-release-index',
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			},
		});
		if (!response.ok) {
			throw new Error(`GitHub returned ${response.status} for ${url}: ${await response.text()}`);
		}

		const batch = await response.json();
		if (!Array.isArray(batch)) throw new Error(`GitHub returned a non-array release list for ${url}`);
		releases.push(...batch);
		if (batch.length < 100) break;
	}
	return releases;
}

function validateIndex(index, repo) {
	if (index.repository !== repo) throw new Error(`index belongs to ${index.repository}, not ${repo}`);
	if (!Array.isArray(index.releases) || index.releases.length === 0) {
		throw new Error('index has no releases');
	}
	for (const entry of index.releases) {
		for (const key of ['version', 'tag', 'downloadUrl', 'pageUrl']) {
			if (typeof entry[key] !== 'string' || entry[key].length === 0) {
				throw new Error(`release ${entry.version ?? '(unknown)'} is missing ${key}`);
			}
		}
	}
}

const options = parseArgs(process.argv.slice(2));

if (options.validateOnly) {
	if (options.output == null) throw new Error('--validate-only requires --output');
	if (!existsSync(options.output)) throw new Error(`${options.output} does not exist`);
	const index = JSON.parse(readFileSync(options.output, 'utf8'));
	validateIndex(index, options.repo);
	console.log(`${options.output} is valid (${index.releases.length} releases)`);
	process.exit(0);
}

const releases = await fetchReleases(options.repo, options.token);
if (options.includeTag != null && !releases.some(release => release.tag_name === options.includeTag)) {
	releases.push(releaseForTag(options.repo, options.includeTag));
}
const index = buildReleaseIndex({
	repository: options.repo,
	releases,
	generatedAt: options.generatedAt,
});
const text = serializeReleaseIndex(index);

if (options.output != null) {
	if (options.check) {
		if (!existsSync(options.output)) {
			console.error(`::error::${options.output} does not exist; run without --check to generate it`);
			process.exit(1);
		}
		const existing = JSON.parse(readFileSync(options.output, 'utf8'));
		if (
			existing.repository !== index.repository ||
			JSON.stringify(existing.releases) !== JSON.stringify(index.releases) ||
			(options.generatedAt != null && existing.generatedAt !== index.generatedAt)
		) {
			console.error(`::error::${options.output} is stale; regenerate it so the published index matches the releases`);
			process.exit(1);
		}
		console.log(`${options.output} is up to date (${index.releases.length} releases)`);
	} else {
		writeFileSync(options.output, text);
		console.log(`wrote ${options.output} (${index.releases.length} releases)`);
	}
} else {
	process.stdout.write(text);
}
