#!/usr/bin/env node
/**
 * Rewrites the update-facing metadata inside a packaged VSIX.
 *
 * The extension itself is upstream GitLens; only the repository links and the update index are ours.
 * Usage: node scripts/patch-vsix.mjs <input.vsix> [--output <output.vsix>]
 */

import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { patchBundledReadme, patchPackageManifest, patchVsixManifest } from './lib/vsixManifest.mjs';

const PACKAGE_PATH = 'extension/package.json';
const README_PATH = 'extension/readme.md';
const MANIFEST_PATH = 'extension.vsixmanifest';

const USAGE = 'Usage: node scripts/patch-vsix.mjs <input.vsix> [--output <output.vsix>]\n';

function parseArgs(argv) {
	const args = { input: undefined, output: undefined };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--help') {
			console.log(USAGE);
			process.exit(0);
		}
		if (arg === '--output') {
			const value = argv[++i];
			if (value == null || value === '' || value.startsWith('--')) throw new Error('--output requires a value');
			args.output = value;
		} else if (arg.startsWith('--')) {
			throw new Error(`unknown argument: ${arg}\n\n${USAGE}`);
		} else if (args.input == null) {
			args.input = arg;
		} else {
			throw new Error(`unexpected argument: ${arg}\n\n${USAGE}`);
		}
	}
	if (args.input == null) throw new Error(`missing input VSIX\n\n${USAGE}`);

	const matches = globSync(args.input.replaceAll('\\', '/'));
	if (matches.length === 0) throw new Error(`no VSIX matches ${args.input}`);
	if (matches.length > 1) throw new Error(`${args.input} matches more than one VSIX; pass a single file`);
	args.input = resolve(matches[0]);
	args.output = resolve(args.output ?? join(dirname(args.input), basename(args.input)));
	return args;
}

const args = parseArgs(process.argv.slice(2));

const dir = await mkdtemp(join(tmpdir(), 'rebuild-gitlens-vsix-'));
try {
	execFileSync('unzip', ['-q', '-o', args.input, '-d', dir], { stdio: 'inherit' });

	const packagePath = join(dir, PACKAGE_PATH);
	const readmePath = join(dir, README_PATH);
	const manifestPath = join(dir, MANIFEST_PATH);
	writeFileSync(packagePath, `${JSON.stringify(patchPackageManifest(JSON.parse(readFileSync(packagePath, 'utf8'))), null, '\t')}\n`);
	writeFileSync(readmePath, patchBundledReadme(readFileSync(readmePath, 'utf8')));
	writeFileSync(manifestPath, patchVsixManifest(readFileSync(manifestPath, 'utf8')));

	await rm(args.output, { force: true });
	execFileSync('zip', ['-q', '-r', '-X', args.output, '.'], { cwd: dir, stdio: 'inherit' });
	console.log(`patched ${args.input} -> ${args.output}`);
} finally {
	await rm(dir, { recursive: true, force: true });
}
