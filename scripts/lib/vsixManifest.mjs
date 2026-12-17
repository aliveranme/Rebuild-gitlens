/** Metadata this repository replaces inside an upstream VSIX before publishing it. */

export const GITHUB_REPOSITORY = 'aliveranme/Rebuild-gitlens';
export const UPDATE_INDEX_URL = `https://github.com/${GITHUB_REPOSITORY}/raw/main/update-index.json`;

const GITHUB_URL = `https://github.com/${GITHUB_REPOSITORY}`;

/** Updates the VS Code manifest; unknown upstream fields are left untouched. */
export function patchPackageManifest(manifest) {
	const next = structuredClone(manifest);

	next.homepage = GITHUB_URL;
	next.repository = { type: 'git', url: `${GITHUB_URL}.git` };
	next.bugs = { url: `${GITHUB_URL}/issues` };
	next.rebuildGitlens = {
		updateIndex: UPDATE_INDEX_URL,
		releases: `${GITHUB_URL}/releases`,
		extensionId: `${next.publisher}.${next.name}`,
	};

	return next;
}

export function patchBundledReadme(readme) {
	return readme
		.replaceAll('https://github.com/gitkraken/vscode-gitlens/issues', `${GITHUB_URL}/issues`)
		.replaceAll('https://github.com/gitkraken/vscode-gitlens', GITHUB_URL);
}

function replaceProperty(xml, id, value) {
	const escaped = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
	const pattern = new RegExp(`(<Property Id="${id.replaceAll('.', '\\.')}" Value=")[^"]*(")`);
	if (!pattern.test(xml)) throw new Error(`VSIX manifest has no ${id} property to rewrite`);
	return xml.replace(pattern, `$1${escaped}$2`);
}

/** Rewrites the marketplace links so an installed build reports this repository, not upstream. */
export function patchVsixManifest(xml) {
	let next = xml;
	for (const id of [
		'Microsoft.VisualStudio.Services.Links.Source',
		'Microsoft.VisualStudio.Services.Links.Getstarted',
		'Microsoft.VisualStudio.Services.Links.GitHub',
	]) {
		next = replaceProperty(next, id, `${GITHUB_URL}.git`);
	}
	next = replaceProperty(next, 'Microsoft.VisualStudio.Services.Links.Support', `${GITHUB_URL}/issues`);
	next = replaceProperty(next, 'Microsoft.VisualStudio.Services.Links.Learn', GITHUB_URL);

	return next;
}
