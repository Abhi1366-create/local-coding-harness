#!/usr/bin/env node

/**
 * LocalForge CLI Launcher
 * Automatically resolves tsx loader and invokes LocalForge CLI
 */

import { spawn } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const cliPath = path.resolve(__dirname, '../src/localforge/cli.ts');

const require = createRequire(import.meta.url);
const tsxEntry = require.resolve('tsx');
const loaderUrl = pathToFileURL(tsxEntry).href;

const child = spawn(process.execPath, ['--import', loaderUrl, cliPath, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
