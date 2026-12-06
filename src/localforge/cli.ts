/**
 * LocalForge Command Line Interface & Interactive Workspace
 */

import * as readline from 'node:readline';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatBanner } from './banner.ts';
import {
  checkOllamaDiscovery,
  generateLocalForgeConfig,
  PREFERRED_DEFAULT_MODEL,
} from './ollama-discovery.ts';
import { runLocalForgeAgent, type AgentProgressEvent } from './agent-engine.ts';
import { startWebWorkspace } from './web-server.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CliOptions {
  task?: string;
  projectDir?: string;
  model?: string;
  listModels?: boolean;
  resumeSessionId?: string;
  interactive?: boolean;
  web?: boolean;
  harnessRoot?: string;
}

export function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {};
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else if (arg === '--models') {
      options.listModels = true;
    } else if (arg === '--web') {
      options.web = true;
    } else if (arg === '--interactive' || arg === '-i') {
      options.interactive = true;
    } else if (arg === '--project' || arg === '-p') {
      options.projectDir = args[++i];
    } else if (arg === '--model' || arg === '-m') {
      options.model = args[++i];
    } else if (arg === '--resume' || arg === '--session') {
      options.resumeSessionId = args[++i];
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  if (positional.length > 0) {
    options.task = positional.join(' ');
  }

  return options;
}

export function printHelp(): void {
  console.log(`
LocalForge - Local-Only AI Coding Agent Harness (Ollama-Powered)

USAGE:
  localforge [options] [task...]
  node bin/localforge.js [options] [task...]

OPTIONS:
  -p, --project <dir>      Target project directory (default: current directory)
  -m, --model <name>       Select an installed Ollama model (default: qwen2.5:7b)
  --models                 List all locally installed Ollama models and exit
  --resume <sessionId>     Resume an existing coding session
  -i, --interactive        Start persistent interactive terminal workspace
  --web                    Launch LocalForge browser-based Web interface
  -h, --help               Display this help message

EXAMPLES:
  # Launch persistent interactive workspace
  localforge

  # Run a one-shot coding task on a project
  localforge -p ./my-app "Add a multiply method to calculator and run the tests"

  # Run task using a specific installed model
  localforge -m llama3.2:latest "Refactor auth middleware for security"

  # List installed Ollama models
  localforge --models

  # Launch Web UI workspace
  localforge --web
`);
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv);
  const harnessRoot = options.harnessRoot || path.resolve(__dirname, '../../');
  const projectDir = path.resolve(options.projectDir || process.cwd());

  const ollama = await checkOllamaDiscovery();

  if (options.listModels) {
    console.log(`\nLocalForge - Installed Ollama Models (${ollama.endpoint}):`);
    if (!ollama.online) {
      console.error(`❌ Error: Ollama is offline at ${ollama.endpoint}: ${ollama.error}`);
      process.exit(1);
    }
    if (ollama.models.length === 0) {
      console.log('  No models currently installed.');
    } else {
      ollama.modelsDetailed.forEach((m) => {
        const sizeGb = (m.size / 1e9).toFixed(2);
        const marker = m.name === PREFERRED_DEFAULT_MODEL ? ' (Default)' : '';
        console.log(`  - ${m.name} [${sizeGb} GB]${marker}`);
      });
    }
    process.exit(0);
  }

  if (!ollama.online) {
    console.error(`
❌ LocalForge Error: Cannot connect to Ollama at ${ollama.endpoint}
   Reason: ${ollama.error}

LocalForge operates strictly with local inference. Please verify that:
  1. Ollama is installed.
  2. Ollama is running ('ollama serve' or tray app).
  3. At least one coding model (e.g., qwen2.5:7b) is installed ('ollama list').
`);
    process.exit(1);
  }

  let selectedModel = options.model || ollama.preferredModel;
  if (!ollama.models.includes(selectedModel)) {
    console.warn(`⚠️ Warning: Model '${selectedModel}' is not installed in Ollama.`);
    console.warn(`   Available models: ${ollama.models.join(', ')}`);
    console.warn(`   Falling back to preferred installed model: '${ollama.preferredModel}'\n`);
    selectedModel = ollama.preferredModel;
  }

  const configPath = path.join(harnessRoot, '.localforge/runtime.config.json');
  generateLocalForgeConfig({
    selectedModel,
    availableModels: ollama.models,
    endpoint: ollama.endpoint,
    outputPath: configPath,
  });

  if (options.web) {
    console.log(
      formatBanner({
        ollamaStatus: 'online',
        ollamaUrl: ollama.endpoint,
        installedModels: ollama.models,
        selectedModel,
        projectDir,
      }),
    );
    await startWebWorkspace({
      harnessRoot,
      projectDir,
      selectedModel,
    });
    return;
  }

  if (options.task) {
    console.log(
      formatBanner({
        ollamaStatus: 'online',
        ollamaUrl: ollama.endpoint,
        installedModels: ollama.models,
        selectedModel,
        projectDir,
      }),
    );

    console.log(`\n🎯 Task: "${options.task}"`);
    console.log(`📁 Project Directory: ${projectDir}`);
    console.log(`🤖 Model: ${selectedModel}\n`);

    const result = await runLocalForgeAgent({
      task: options.task,
      projectDir,
      model: selectedModel,
      endpoint: ollama.endpoint,
      sessionId: options.resumeSessionId,
      harnessRoot,
      onProgress: handleConsoleProgress,
    });

    console.log(`\n` + '─'.repeat(80));
    if (result.success) {
      console.log(`✅ LocalForge Task Completed Successfully.`);
      if (result.filesModified.length > 0) {
        console.log(`📝 Files Modified (${result.filesModified.length}):`);
        result.filesModified.forEach((f) => console.log(`   - ${f}`));
      }
      if (result.terminalCommands.length > 0) {
        console.log(`💻 Terminal Commands Run (${result.terminalCommands.length}):`);
        result.terminalCommands.forEach((c) => console.log(`   - ${c}`));
      }
      if (result.sessionId) {
        console.log(`💾 Session ID: ${result.sessionId} (Resume with: localforge --resume ${result.sessionId})`);
      }
    } else {
      console.error(`❌ Task execution failed with exit code ${result.exitCode}.`);
      if (result.error) console.error(`   Error: ${result.error}`);
    }
    console.log('─'.repeat(80) + '\n');
    return;
  }

  await runInteractiveWorkspace({
    harnessRoot,
    initialProjectDir: projectDir,
    initialModel: selectedModel,
    ollama,
    configPath,
  });
}

function handleConsoleProgress(event: AgentProgressEvent): void {
  switch (event.type) {
    case 'start':
      console.log(`[LocalForge] Agent session initialized${event.sessionId ? ` (${event.sessionId})` : ''}...`);
      break;
    case 'turn_start':
      console.log(`\n--- Turn ${event.turn} ---`);
      break;
    case 'tool_call': {
      const tool = event.tool;
      const input = event.input || {};
      if (tool === 'read') {
        console.log(`  📖 [Tool: Read] ${input.file_path || input.path || ''}`);
      } else if (tool === 'edit') {
        console.log(`  ✏️ [Tool: Edit] ${input.file_path || input.path || ''}`);
      } else if (tool === 'write') {
        console.log(`  📝 [Tool: Write] ${input.file_path || input.path || ''}`);
      } else if (tool === 'glob' || tool === 'grep') {
        console.log(`  🔍 [Tool: Search] ${tool}: ${input.pattern || ''}`);
      } else if (tool === 'exec' || tool === 'execute' || tool === 'pwsh' || tool === 'bash') {
        console.log(`  💻 [Tool: Exec] ${input.command || ''}`);
      } else {
        console.log(`  ⚙️ [Tool: ${tool}]`);
      }
      break;
    }
    case 'tool_result':
      if (event.status === 'error') {
        console.log(`    ❌ Result Error: ${event.result.slice(0, 150)}`);
      } else {
        const preview = event.result.trim().slice(0, 100).replace(/\n/g, ' ');
        console.log(`    ✅ Success: ${preview ? `"${preview}..."` : 'Done'}`);
      }
      break;
    case 'text':
      process.stdout.write(event.text);
      break;
    case 'error':
      console.error(`[LocalForge Error] ${event.message}`);
      break;
  }
}

interface InteractiveContext {
  harnessRoot: string;
  initialProjectDir: string;
  initialModel: string;
  ollama: any;
  configPath: string;
}

async function runInteractiveWorkspace(ctx: InteractiveContext): Promise<void> {
  let projectDir = ctx.initialProjectDir;
  let selectedModel = ctx.initialModel;
  let currentSessionId: string | undefined;

  console.log(
    formatBanner({
      ollamaStatus: 'online',
      ollamaUrl: ctx.ollama.endpoint,
      installedModels: ctx.ollama.models,
      selectedModel,
      projectDir,
    }),
  );

  console.log(`
COMMANDS:
  <task description>     Ask LocalForge coding agent to inspect, write code, and run tests
  /project <path>        Change the target project directory
  /model <name>          Switch the active Ollama model
  /models                List installed Ollama models
  /resume <id>           Resume a previous coding session
  /help                  Display command reference
  /exit or /quit         Exit LocalForge
`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'localforge> ',
  });

  rl.prompt();

  for await (const rawLine of rl) {
    const line = rawLine.trim();

    if (!line) {
      rl.prompt();
      continue;
    }

    if (line === '/exit' || line === '/quit') {
      console.log('Goodbye! LocalForge session ended. ⚡');
      break;
    }

    if (line === '/help') {
      printHelp();
      rl.prompt();
      continue;
    }

    if (line === '/models') {
      console.log(`\nInstalled Models: ${ctx.ollama.models.join(', ')}`);
      console.log(`Active Model:     ${selectedModel}\n`);
      rl.prompt();
      continue;
    }

    if (line.startsWith('/model')) {
      const parts = line.split(/\s+/);
      if (parts.length < 2) {
        console.log(`Active Model: ${selectedModel}. Usage: /model <model_name>`);
      } else {
        const targetModel = parts[1];
        if (ctx.ollama.models.includes(targetModel)) {
          selectedModel = targetModel;
          generateLocalForgeConfig({
            selectedModel,
            availableModels: ctx.ollama.models,
            endpoint: ctx.ollama.endpoint,
            outputPath: ctx.configPath,
          });
          console.log(`✅ Switched active model to: ${selectedModel}`);
        } else {
          console.log(`❌ Model '${targetModel}' not installed. Installed: ${ctx.ollama.models.join(', ')}`);
        }
      }
      rl.prompt();
      continue;
    }

    if (line.startsWith('/project')) {
      const parts = line.split(/\s+/);
      if (parts.length < 2) {
        console.log(`Current Project: ${projectDir}. Usage: /project <dir_path>`);
      } else {
        const targetDir = path.resolve(parts.slice(1).join(' '));
        if (fs.existsSync(targetDir)) {
          projectDir = targetDir;
          console.log(`✅ Switched target project to: ${projectDir}`);
        } else {
          console.log(`❌ Directory not found: ${targetDir}`);
        }
      }
      rl.prompt();
      continue;
    }

    if (line.startsWith('/resume')) {
      const parts = line.split(/\s+/);
      if (parts.length < 2) {
        console.log(`Usage: /resume <sessionId>`);
      } else {
        currentSessionId = parts[1];
        console.log(`✅ Next tasks will resume session: ${currentSessionId}`);
      }
      rl.prompt();
      continue;
    }

    console.log(`\n🚀 Executing task on [${projectDir}] with [${selectedModel}]...`);

    const result = await runLocalForgeAgent({
      task: line,
      projectDir,
      model: selectedModel,
      endpoint: ctx.ollama.endpoint,
      sessionId: currentSessionId,
      harnessRoot: ctx.harnessRoot,
      onProgress: handleConsoleProgress,
    });

    if (result.sessionId) {
      currentSessionId = result.sessionId;
    }

    console.log(`\n` + '─'.repeat(80));
    if (result.success) {
      console.log(`✅ LocalForge Task Completed.`);
      if (result.filesModified.length > 0) {
        console.log(`📝 Modified Files: ${result.filesModified.join(', ')}`);
      }
      if (result.terminalCommands.length > 0) {
        console.log(`💻 Commands Run: ${result.terminalCommands.join(' | ')}`);
      }
    } else {
      console.log(`❌ Task did not complete cleanly (Exit Code: ${result.exitCode}).`);
      if (result.error) console.log(`   Error: ${result.error}`);
    }
    console.log('─'.repeat(80) + '\n');

    rl.prompt();
  }

  rl.close();
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('cli.ts') || process.argv[1]?.endsWith('localforge.js')) {
  main().catch((err) => {
    console.error('Fatal LocalForge Error:', err);
    process.exit(1);
  });
}
