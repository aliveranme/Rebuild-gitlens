import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { patchPackageManifest } from '../lib/vsixManifest.mjs';

const SCRIPT = fileURLToPath(new URL('../patch-vsix.mjs', import.meta.url));

const hasZipTools = ['zip', 'unzip'].every(command => spawnSync(command, ['-v'], { stdio: 'ignore' }).status === 0);

function makeVsix(dir) {
	const extension = join(dir, 'extension');
	mkdirSync(extension, { recursive: true });
	writeFileSync(
		join(extension, 'package.json'),
		JSON.stringify(
			{
				name: 'gitlens',
				publisher: 'eamodio',
				version: '19.8.0',
				homepage: 'https://gitkraken.com/gitlens',
				repository: { type: 'git', url: 'https://github.com/gitkraken/vscode-gitlens.git' },
				bugs: { url: 'https://github.com/gitkraken/vscode-gitlens/issues' },
			},
			null,
			'\t',
		),
	);
	writeFileSync(
		join(extension, 'readme.md'),
		'See https://github.com/gitkraken/vscode-gitlens and https://github.com/gitkraken/vscode-gitlens/issues',
	);
	writeFileSync(
		join(dir, 'extension.vsixmanifest'),
		'<PackageManifest><Properties>' +
			'<Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="https://github.com/gitkraken/vscode-gitlens.git" />' +
			'<Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="https://github.com/gitkraken/vscode-gitlens.git" />' +
			'<Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="https://github.com/gitkraken/vscode-gitlens.git" />' +
			'<Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="https://github.com/gitkraken/vscode-gitlens/issues" />' +
			'<Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="https://gitkraken.com/gitlens" />' +
			'</Properties></PackageManifest>',
	);
	writeFileSync(join(dir, 'extension/keep.txt'), 'unrelated file');

	const vsix = join(dir, 'gitlens-19.8.0.vsix');
	execFileSync('zip', ['-q', '-r', '-X', vsix, '.'], { cwd: dir, stdio: 'inherit' });
	return vsix;
}

test('patching a VSIX rewrites metadata in place and preserves unrelated files', { skip: !hasZipTools }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'rebuild-gitlens-vsix-test-'));
	try {
		const vsix = makeVsix(dir);
		execFileSync(process.execPath, [SCRIPT, vsix], { stdio: 'inherit' });

		const manifest = JSON.parse(execFileSync('unzip', ['-p', vsix, 'extension/package.json'], { encoding: 'utf8' }));
		assert.match(manifest.homepage, /aliveranme\/Rebuild-gitlens$/);
		assert.match(manifest.repository.url, /aliveranme\/Rebuild-gitlens\.git$/);
		assert.match(manifest.rebuildGitlens.updateIndex, /update-index\.json$/);

		const xml = execFileSync('unzip', ['-p', vsix, 'extension.vsixmanifest'], { encoding: 'utf8' });
		assert.equal(xml.includes('gitkraken/vscode-gitlens'), false);

		const readme = execFileSync('unzip', ['-p', vsix, 'extension/readme.md'], { encoding: 'utf8' });
		assert.equal(readme.includes('gitkraken/vscode-gitlens'), false);
		assert.equal(readme.includes('aliveranme/Rebuild-gitlens'), true);

		assert.equal(execFileSync('unzip', ['-p', vsix, 'extension/keep.txt'], { encoding: 'utf8' }), 'unrelated file');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('patchPackageManifest keeps the upstream extension identity', () => {
	const patched = patchPackageManifest({
		name: 'gitlens',
		publisher: 'eamodio',
		version: '19.8.0',
		repository: { type: 'git', url: 'https://github.com/gitkraken/vscode-gitlens.git' },
	});

	assert.equal(`${patched.publisher}.${patched.name}`, 'eamodio.gitlens');
});
