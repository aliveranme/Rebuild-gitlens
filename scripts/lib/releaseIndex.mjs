/**
 * Builds the update index this repository publishes next to its VSIX releases.
 *
 * VS Code has no way to point a sideloaded extension at a GitHub release feed: it looks updates up
 * by extension id in whatever gallery the editor is configured with. This index is therefore the
 * GitHub-side equivalent — a small, stable document consumers can poll without having to know that
 * releases are pages of assets behind an API.
 */

const RELEASE_TAG = /^v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/;
const SCHEMA_URL = 'https://github.com/aliveranme/Rebuild-gitlens/raw/main/update-index.schema.json';

/** Numeric segments of a semver, with a prerelease suffix ordered below the matching release. */
function versionParts(version) {
	const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
	if (match == null) return undefined;

	return {
		major: Number(match[1]),
		minor: Number(match[2]),
		patch: Number(match[3]),
		prerelease: match[4]?.split('.') ?? [],
	};
}

/** Compares two semver strings; returns a negative number when `a` precedes `b`. */
export function compareVersions(a, b) {
	const left = versionParts(a);
	const right = versionParts(b);
	if (left == null || right == null) throw new Error(`not a semver version: ${left == null ? a : b}`);

	for (const key of ['major', 'minor', 'patch']) {
		if (left[key] !== right[key]) return left[key] - right[key];
	}

	// A release sorts after its own prereleases: 19.8.0 > 19.8.0-beta.1.
	if (left.prerelease.length === 0 || right.prerelease.length === 0) {
		return right.prerelease.length - left.prerelease.length;
	}

	const length = Math.max(left.prerelease.length, right.prerelease.length);
	for (let i = 0; i < length; i++) {
		const a = left.prerelease[i];
		const b = right.prerelease[i];
		if (a === b) continue;
		if (a === undefined) return -1;
		if (b === undefined) return 1;

		const aNumeric = /^\d+$/.test(a);
		const bNumeric = /^\d+$/.test(b);
		if (aNumeric && bNumeric) return Number(a) - Number(b);
		if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
		return a < b ? -1 : 1;
	}
	return 0;
}

export function versionFromTag(tag) {
	const match = RELEASE_TAG.exec(tag ?? '');
	return match?.[1];
}

function isHttpUrl(value) {
	if (typeof value !== 'string') return false;

	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:';
	} catch {
		return false;
	}
}

/** The newest release timestamp, used as the document's own timestamp. */
function latestTimestamp(entries) {
	const latest = entries.reduce((max, entry) => (entry.releasedAt > max ? entry.releasedAt : max), '');
	return latest === '' ? new Date(0).toISOString() : latest;
}

/**
 * Converts GitHub's release list into the update index.
 *
 * Drafts and prereleases are ignored: they are not installable by anyone who has not opted in, so
 * publishing them as "latest" would advertise a version the release page does not offer.
 */
export function buildReleaseIndex({ repository, releases, generatedAt }) {
	if (typeof repository !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(repository)) {
		throw new Error('repository must be an "owner/name" pair');
	}
	if (!Array.isArray(releases)) throw new Error('releases must be an array');

	const entries = [];
	for (const release of releases) {
		if (release == null || release.draft === true || release.prerelease === true) continue;

		const version = versionFromTag(release.tag_name);
		if (version == null) continue;

		const assets = Array.isArray(release.assets) ? release.assets : [];
		const vsix = assets.find(asset => asset?.name === `gitlens-${version}.vsix`);
		if (vsix == null || !isHttpUrl(vsix.browser_download_url)) continue;

		const checksum = assets.find(asset => asset?.name === `${vsix.name}.sha256`);
		const entry = {
			version: version,
			tag: release.tag_name,
			releasedAt: release.published_at ?? release.created_at,
			downloadUrl: vsix.browser_download_url,
			pageUrl:
				isHttpUrl(release.html_url) && release.html_url
					? release.html_url
					: `https://github.com/${repository}/releases/tag/${release.tag_name}`,
		};
		if (isHttpUrl(checksum?.browser_download_url)) entry.checksumUrl = checksum.browser_download_url;
		entries.push(entry);
	}

	entries.sort((a, b) => compareVersions(b.version, a.version));

	return {
		$schema: SCHEMA_URL,
		repository: repository,
		generatedAt: generatedAt ?? latestTimestamp(entries),
		releases: entries,
	};
}

export function serializeReleaseIndex(index) {
	return `${JSON.stringify(index, null, '\t')}\n`;
}
