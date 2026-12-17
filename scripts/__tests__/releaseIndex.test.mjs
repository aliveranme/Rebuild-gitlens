import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReleaseIndex, compareVersions, serializeReleaseIndex, versionFromTag } from '../lib/releaseIndex.mjs';

const release = (tag, assets, extra = {}) => ({
	tag_name: tag,
	published_at: '2026-12-16T10:34:58Z',
	html_url: `https://github.com/aliveranme/Rebuild-gitlens/releases/tag/${tag}`,
	assets: assets.map(name => ({
		name,
		browser_download_url: `https://github.com/aliveranme/Rebuild-gitlens/releases/download/${tag}/${name}`,
	})),
	...extra,
});

test('the index publishes the newest installable release first', () => {
	const index = buildReleaseIndex({
		repository: 'aliveranme/Rebuild-gitlens',
		releases: [release('v19.7.0', ['gitlens-19.7.0.vsix']), release('v19.8.0', ['gitlens-19.8.0.vsix'])],
	});

	assert.deepEqual(
		index.releases.map(entry => entry.version),
		['19.8.0', '19.7.0'],
	);
});

test('entries point at the GitHub release asset, not the release page', () => {
	const index = buildReleaseIndex({
		repository: 'aliveranme/Rebuild-gitlens',
		releases: [release('v19.8.0', ['gitlens-19.8.0.vsix', 'gitlens-19.8.0.vsix.sha256'])],
	});

	assert.equal(
		index.releases[0].downloadUrl,
		'https://github.com/aliveranme/Rebuild-gitlens/releases/download/v19.8.0/gitlens-19.8.0.vsix',
	);
	assert.equal(
		index.releases[0].checksumUrl,
		'https://github.com/aliveranme/Rebuild-gitlens/releases/download/v19.8.0/gitlens-19.8.0.vsix.sha256',
	);
	assert.equal(index.releases[0].pageUrl, 'https://github.com/aliveranme/Rebuild-gitlens/releases/tag/v19.8.0');
});

test('drafts, prereleases and releases without a VSIX are not advertised', () => {
	const index = buildReleaseIndex({
		repository: 'aliveranme/Rebuild-gitlens',
		releases: [
			release('v19.8.0', ['gitlens-19.8.0.vsix']),
			release('v19.9.0', ['gitlens-19.9.0.vsix'], { draft: true }),
			release('v19.10.0', ['gitlens-19.10.0.vsix'], { prerelease: true }),
			release('v19.11.0', []),
			release('not-a-version', ['gitlens-not-a-version.vsix']),
		],
	});

	assert.deepEqual(
		index.releases.map(entry => entry.version),
		['19.8.0'],
	);
});

test('a missing checksum is omitted instead of serialized as null', () => {
	const index = buildReleaseIndex({
		repository: 'aliveranme/Rebuild-gitlens',
		releases: [release('v19.8.0', ['gitlens-19.8.0.vsix'])],
	});

	assert.equal('checksumUrl' in index.releases[0], false);
});

test('version ordering follows semver and keeps prereleases below their release', () => {
	assert.ok(compareVersions('19.10.0', '19.9.0') > 0);
	assert.ok(compareVersions('19.8.0', '19.8.0-beta.1') > 0);
	assert.ok(compareVersions('19.8.0-beta.2', '19.8.0-beta.10') < 0);
	assert.equal(compareVersions('19.8.0', '19.8.0'), 0);
	assert.equal(versionFromTag('v19.8.0'), '19.8.0');
	assert.equal(versionFromTag('19.8.0'), '19.8.0');
	assert.equal(versionFromTag('not-a-version'), undefined);
});

test('an invalid repository name fails loudly', () => {
	assert.throws(() => buildReleaseIndex({ repository: 'not a repo', releases: [] }), /owner\/name/);
});

test('serialization is stable and ends with a newline', () => {
	const index = buildReleaseIndex({
		repository: 'aliveranme/Rebuild-gitlens',
		releases: [release('v19.8.0', ['gitlens-19.8.0.vsix'])],
	});
	index.generatedAt = '2026-12-16T10:34:58Z';
	const first = serializeReleaseIndex(index);
	const second = serializeReleaseIndex(index);

	assert.equal(first, second);
	assert.ok(first.endsWith('\n'));
	assert.ok(first.includes('"version": "19.8.0"'));
});
