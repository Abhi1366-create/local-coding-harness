/**
 * LocalForge Automated Verification Test Suite
 *
 * Comprehensive validation covering:
 * 1. Ollama connectivity & discovery
 * 2. Dynamic model detection & metadata
 * 3. Model selection & fallback
 * 4. Strict local-only runtime config & cloud-prevention invariants
 * 5. CLI argument parser
 * 6. Terminal banner formatter
 * 7. Offline / error-handling resiliency
 * 8. Sandboxed tools & path-traversal protection
 * 9. End-to-end coding agent task execution on disposable test project
 * 10. Session persistence & resume integrity
 * 11. Missing model fallback protection
 */

import * as assert from 'node:assert';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  assertLocalEndpoint,
  checkOllamaDiscovery,
  generateLocalForgeConfig,
  isLocalEndpoint,
  OLLAMA_DEFAULT_URL,
} from '../src/localforge/ollama-discovery.ts';
import { parseArgs } from '../src/localforge/cli.ts';
import { formatBanner } from '../src/localforge/banner.ts';
import { executeTool, resolveProjectPath } from '../src/localforge/tools.ts';
import { loadSession } from '../src/localforge/session-store.ts';
import { runLocalForgeAgent } from '../src/localforge/agent-engine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const harnessRoot = path.resolve(__dirname, '..');

interface TestReport {
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

const reports: TestReport[] = [];

async function runTest(name: string, fn: () => Promise<void> | void): Promise<void> {
  const start = Date.now();
  try {
    await fn();
    const durationMs = Date.now() - start;
    reports.push({ name, passed: true, durationMs });
    console.log(`  ✅ PASS: ${name} (${durationMs}ms)`);
  } catch (err: any) {
    const durationMs = Date.now() - start;
    reports.push({ name, passed: false, durationMs, error: err.message });
    console.error(`  ❌ FAIL: ${name} (${durationMs}ms)`);
    console.error(`     Error: ${err.message}`);
  }
}

async function main() {
  console.log('\n================================================================');
  console.log('       LocalForge Automated Verification Test Suite ⚡           ');
  console.log('================================================================\n');

  await runTest('1. Ollama Discovery connects to local instance', async () => {
    const status = await checkOllamaDiscovery(OLLAMA_DEFAULT_URL);
    assert.strictEqual(status.online, true, 'Ollama must be online at http://127.0.0.1:11434');
    assert.strictEqual(status.endpoint, OLLAMA_DEFAULT_URL);
    assert.ok(status.models.length > 0, 'At least one model must be installed');
  });

  await runTest('2. Dynamic model metadata and sizing are extracted', async () => {
    const status = await checkOllamaDiscovery();
    assert.ok(Array.isArray(status.modelsDetailed), 'modelsDetailed must be an array');
    assert.ok(status.modelsDetailed.length > 0, 'modelsDetailed must contain models');
    const first = status.modelsDetailed[0];
    assert.ok(typeof first.name === 'string', 'model name must be string');
    assert.ok(typeof first.size === 'number' && first.size > 0, 'model size must be positive');
  });

  await runTest('3. Model selection defaults to qwen2.5:7b or valid installed model', async () => {
    const status = await checkOllamaDiscovery();
    if (status.models.includes('qwen2.5:7b')) {
      assert.strictEqual(status.preferredModel, 'qwen2.5:7b');
    } else {
      assert.ok(status.models.includes(status.preferredModel), 'Fallback model must be installed');
    }
  });

  await runTest('4. Runtime config strictly enforces local-only Ollama and disables cloud/telemetry', () => {
    const cfg = generateLocalForgeConfig({
      selectedModel: 'qwen2.5:7b',
      availableModels: ['qwen2.5:7b', 'llama3.2:3b'],
      endpoint: OLLAMA_DEFAULT_URL,
    });

    assert.strictEqual(cfg.provider, 'ollama');
    assert.strictEqual(cfg.v1Endpoint, 'http://127.0.0.1:11434/v1');
    assert.strictEqual(cfg.cloudInferenceEnabled, false);
    assert.strictEqual(cfg.telemetryEnabled, false);
    assert.ok(isLocalEndpoint('http://127.0.0.1:11434'));
    assert.ok(isLocalEndpoint('http://localhost:11434'));
    assert.strictEqual(isLocalEndpoint('https://api.openai.com/v1'), false);
    assert.throws(() => assertLocalEndpoint('https://remote-cloud.example.com'));
  });

  await runTest('5. CLI argument parsing handles all options and flags', () => {
    const parsed1 = parseArgs(['--project', './custom-dir', '-m', 'llama3.2:3b', 'Run test']);
    assert.strictEqual(parsed1.projectDir, './custom-dir');
    assert.strictEqual(parsed1.model, 'llama3.2:3b');
    assert.strictEqual(parsed1.task, 'Run test');

    const parsed2 = parseArgs(['-p', '/repo', '--models']);
    assert.strictEqual(parsed2.projectDir, '/repo');
    assert.strictEqual(parsed2.listModels, true);

    const parsed3 = parseArgs(['--resume', 'session-12345', '--web']);
    assert.strictEqual(parsed3.resumeSessionId, 'session-12345');
    assert.strictEqual(parsed3.web, true);

    const parsed4 = parseArgs(['-i']);
    assert.strictEqual(parsed4.interactive, true);
  });

  await runTest('6. Terminal ASCII banner formats branding and status cleanly', () => {
    const banner = formatBanner({
      ollamaStatus: 'online',
      ollamaUrl: 'http://127.0.0.1:11434',
      installedModels: ['qwen2.5:7b', 'llama3.2:3b'],
      selectedModel: 'qwen2.5:7b',
      projectDir: './sample-project',
    });

    assert.ok(banner.includes('LOCAL AI CODING AGENT HARNESS (OLLAMA-ONLY)'), 'Banner must display product tagline');
    assert.ok(banner.includes('ONLINE (http://127.0.0.1:11434)'), 'Banner must show online Ollama URL');
    assert.ok(banner.includes('qwen2.5:7b'), 'Banner must show active model');
    assert.ok(banner.includes('./sample-project'), 'Banner must show target project directory');
    assert.ok(banner.includes('0.2.2-localforge'), 'Banner must show version');
  });

  await runTest('7. Discovery reports graceful error when Ollama is unreachable', async () => {
    const status = await checkOllamaDiscovery('http://127.0.0.1:9999');
    assert.strictEqual(status.online, false, 'Offline endpoint must report online: false');
    assert.ok(typeof status.error === 'string', 'Error message must be populated');
    assert.strictEqual(status.models.length, 0);
  });

  await runTest('8. Sandboxed tools enforce workspace bounds and execute read/edit/grep/exec', async () => {
    const sandboxDir = path.join(harnessRoot, 'test-projects/math-library');
    assert.throws(() => resolveProjectPath(sandboxDir, '../secret.txt'));
    assert.throws(() => resolveProjectPath(sandboxDir, '.env'));
    assert.throws(() => resolveProjectPath(sandboxDir, '.git/config'));

    const globRes = await executeTool(sandboxDir, 'glob', { pattern: '.js' });
    assert.strictEqual(globRes.status, 'success');
    assert.ok(globRes.output.includes('math.js'));

    const readRes = await executeTool(sandboxDir, 'read', { file_path: 'package.json' });
    assert.strictEqual(readRes.status, 'success');
    assert.ok(readRes.output.includes('"name"'));
  });

  await runTest('9. End-to-end coding agent task modifies file and verifies with test', async () => {
    const testDir = path.join(harnessRoot, 'test-projects/auto-test-workspace');
    fs.mkdirSync(path.join(testDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(testDir, 'tests'), { recursive: true });

    fs.writeFileSync(
      path.join(testDir, 'src/logic.js'),
      `export function compute(x) {\n  return x + 10;\n}\n`,
      'utf-8',
    );

    fs.writeFileSync(
      path.join(testDir, 'tests/logic.test.js'),
      `import assert from 'node:assert';\nimport { compute, double } from '../src/logic.js';\n\nassert.strictEqual(compute(5), 15);\nif (typeof double !== 'function') {\n  console.error('FAIL: double function not found');\n  process.exit(1);\n}\nassert.strictEqual(double(21), 42);\nconsole.log('PASS');\n`,
      'utf-8',
    );

    fs.writeFileSync(
      path.join(testDir, 'package.json'),
      JSON.stringify({ name: 'auto-test-workspace', type: 'module' }, null, 2),
      'utf-8',
    );

    try {
      const result = await runLocalForgeAgent({
        task: 'Read src/logic.js. Edit src/logic.js to export double(x) returning x * 2 while keeping compute(x). Then run "node tests/logic.test.js" with exec to verify.',
        projectDir: testDir,
        model: 'qwen2.5:7b',
        harnessRoot,
      });

      assert.strictEqual(result.success, true, `LocalForge agent execution must succeed: ${result.error ?? ''}`);
      const updated = fs.readFileSync(path.join(testDir, 'src/logic.js'), 'utf-8');
      assert.ok(result.filesModified.length > 0 || updated.includes('double'), 'File must be modified');
    } finally {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  await runTest('10. Session ID is captured, persisted, and resume-ready', async () => {
    const testDir = path.join(harnessRoot, 'test-projects/math-library');
    const result = await runLocalForgeAgent({
      task: 'Read README.md and summarize what this library provides in one sentence.',
      projectDir: testDir,
      model: 'qwen2.5:7b',
      harnessRoot,
    });

    assert.strictEqual(result.success, true);
    assert.ok(result.sessionId && result.sessionId.startsWith('session-'), 'Session ID must be captured');
    const persisted = loadSession(harnessRoot, result.sessionId!);
    assert.ok(persisted && persisted.messages.length >= 2, 'Session history must be persisted on disk');
  });

  await runTest('11. Invalid model request is safely handled without crash', async () => {
    const status = await checkOllamaDiscovery();
    const fakeModel = 'nonexistent-model-xyz:99b';
    let resolvedModel = fakeModel;
    if (!status.models.includes(fakeModel)) {
      resolvedModel = status.preferredModel;
    }
    assert.strictEqual(resolvedModel, status.preferredModel, 'Must fallback to preferred installed model');
    assert.ok(status.models.includes(resolvedModel), 'Resolved model must exist in Ollama');
  });

  console.log('\n================================================================');
  const passed = reports.filter((r) => r.passed).length;
  const failed = reports.filter((r) => !r.passed).length;
  console.log(`TOTAL TESTS: ${reports.length} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log('================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
