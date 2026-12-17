import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	GITHUB_REPOSITORY,
	UPDATE_INDEX_URL,
	patchBundledReadme,
	patchPackageManifest,
	patchVsixManifest,
} from '../lib/vsixManifest.mjs';

const manifest = {
	name: 'gitlens',
	publisher: 'eamodio',
	version: '19.8.0',
	homepage: 'https://gitkraken.com/gitlens',
	repository: { type: 'git', url: 'https://github.com/gitkraken/vscode-gitlens.git' },
	bugs: { url: 'https://github.com/gitkraken/vscode-gitlens/issues' },
	contributes: { commands: [] },
};

const vsixXml = `<?xml version="1.0"?>
<PackageManifest>
	<Properties>
		<Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="https://github.com/gitkraken/vscode-gitlens.git" />
		<Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="https://github.com/gitkraken/vscode-gitlens.git" />
		<Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="https://github.com/gitkraken/vscode-gitlens.git" />
		<Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="https://github.com/gitkraken/vscode-gitlens/issues" />
		<Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="https://gitkraken.com/gitlens" />
	</Properties>
</PackageManifest>`;

test('the package manifest points at this repository and publishes the update index', () => {
	const patched = patchPackageManifest(manifest);

	assert.equal(patched.homepage, `https://github.com/${GITHUB_REPOSITORY}`);
	assert.equal(patched.repository.url, `https://github.com/${GITHUB_REPOSITORY}.git`);
	assert.equal(patched.bugs.url, `https://github.com/${GITHUB_REPOSITORY}/issues`);
	assert.equal(patched.rebuildGitlens.updateIndex, UPDATE_INDEX_URL);
	assert.equal(patched.rebuildGitlens.extensionId, 'eamodio.gitlens');
	assert.deepEqual(patched.contributes, manifest.contributes, 'unrelated fields are preserved');
});

test('patching does not mutate the upstream manifest', () => {
	patchPackageManifest(manifest);
	assert.equal(manifest.repository.url, 'https://github.com/gitkraken/vscode-gitlens.git');
});

test('the VSIX manifest links every marketplace URL at this repository', () => {
	const patched = patchVsixManifest(vsixXml);

	assert.equal(patched.includes('gitkraken/vscode-gitlens'), false);
	assert.equal(patched.match(/https:\/\/github\.com\/aliveranme\/Rebuild-gitlens\.git/g).length, 3);
	assert.ok(patched.includes(`Value="https://github.com/${GITHUB_REPOSITORY}/issues"`));
	assert.ok(patched.includes(`Value="https://github.com/${GITHUB_REPOSITORY}"`));
});

test('a missing link property fails instead of shipping an upstream URL', () => {
	assert.throws(
		() => patchVsixManifest(vsixXml.replace('Links.Support', 'Links.Other')),
		/no Microsoft.VisualStudio.Services.Links.Support property/,
	);
});

test('the bundled readme sends issues and links to this repository', () => {
	const patched = patchBundledReadme(
		'See https://github.com/gitkraken/vscode-gitlens and report at https://github.com/gitkraken/vscode-gitlens/issues',
	);

	assert.equal(patched.includes('gitkraken/vscode-gitlens'), false);
	assert.ok(patched.includes(`https://github.com/${GITHUB_REPOSITORY}/issues`));
	assert.ok(patched.includes(`https://github.com/${GITHUB_REPOSITORY}`));
});
