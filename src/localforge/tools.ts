/**
 * LocalForge Sandboxed Coding Tools
 *
 * Provides safe, workspace-confined file inspection, modification, search,
 * and terminal execution tools exposed via OpenAI/Ollama tool schemas.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.localforge', 'coverage']);

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const LOCALFORGE_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'read',
      description: 'Read the contents of a file inside the target project.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Relative path to the file inside the project.' },
          start_line: { type: 'number', description: 'Optional 1-based starting line.' },
          end_line: { type: 'number', description: 'Optional 1-based ending line.' },
        },
        required: ['file_path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write',
      description: 'Create or overwrite a file inside the target project.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Relative path to write.' },
          content: { type: 'string', description: 'Full file content.' },
        },
        required: ['file_path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit',
      description: 'Replace an exact text match inside an existing project file.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Relative path to the file.' },
          old_text: { type: 'string', description: 'Exact existing text to replace.' },
          new_text: { type: 'string', description: 'Replacement text.' },
        },
        required: ['file_path', 'old_text', 'new_text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'glob',
      description: 'List files in the target project matching a substring or extension pattern.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Filename or extension pattern (e.g. ".js" or "src/").' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'grep',
      description: 'Search for a text or regex pattern across files in the target project.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Text or regex pattern to search for.' },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'exec',
      description: 'Execute a shell command inside the target project directory (e.g. run tests).',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Command to run.' },
        },
        required: ['command'],
      },
    },
  },
];

export function resolveProjectPath(projectDir: string, targetPath: string): string {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    throw new Error(`Invalid file path: "${targetPath}"`);
  }

  const resolvedRoot = path.resolve(projectDir);
  const resolvedTarget = path.resolve(resolvedRoot, targetPath);
  const rel = path.relative(resolvedRoot, resolvedTarget);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Security violation: "${targetPath}" escapes project directory "${resolvedRoot}".`);
  }

  const normalizedRel = rel.replace(/\\/g, '/').toLowerCase();
  if (normalizedRel === '.git' || normalizedRel.startsWith('.git/') || path.basename(normalizedRel).startsWith('.env')) {
    throw new Error(`Security violation: access to protected path "${targetPath}" is blocked.`);
  }

  return resolvedTarget;
}

function listFilesRecursive(rootDir: string, currentDir = '', out: string[] = [], limit = 250): string[] {
  if (out.length >= limit) return out;
  const full = currentDir ? path.join(rootDir, currentDir) : rootDir;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(full, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (out.length >= limit) break;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const rel = currentDir ? path.join(currentDir, entry.name) : entry.name;
    if (entry.isDirectory()) {
      listFilesRecursive(rootDir, rel, out, limit);
    } else if (entry.isFile()) {
      out.push(rel.replace(/\\/g, '/'));
    }
  }
  return out;
}

export interface ToolExecutionResult {
  status: 'success' | 'error';
  output: string;
  modifiedFile?: string;
  executedCommand?: string;
}

export async function executeTool(
  projectDir: string,
  rawToolName: string,
  input: Record<string, any>,
): Promise<ToolExecutionResult> {
  const toolName = rawToolName.toLowerCase();

  try {
    if (toolName === 'read') {
      const target = String(input.file_path ?? input.path ?? '');
      const fullPath = resolveProjectPath(projectDir, target);
      if (!fs.existsSync(fullPath)) {
        return { status: 'error', output: `File not found: ${target}` };
      }
      const raw = fs.readFileSync(fullPath, 'utf-8');
      const lines = raw.split('\n');
      const start = Math.max(1, Number(input.start_line ?? 1));
      const end = Math.min(lines.length, Number(input.end_line ?? Math.min(lines.length, start + 299)));
      const slice = lines.slice(start - 1, end).map((l, idx) => `${start + idx}: ${l}`).join('\n');
      return { status: 'success', output: slice || '(empty file)' };
    }

    if (toolName === 'write') {
      const target = String(input.file_path ?? input.path ?? '');
      const fullPath = resolveProjectPath(projectDir, target);
      const content = String(input.content ?? '');
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, 'utf-8');
      return {
        status: 'success',
        output: `Wrote ${content.length} bytes to ${target}`,
        modifiedFile: target,
      };
    }

    if (toolName === 'edit') {
      const target = String(input.file_path ?? input.path ?? '');
      const fullPath = resolveProjectPath(projectDir, target);
      if (!fs.existsSync(fullPath)) {
        return { status: 'error', output: `File not found: ${target}` };
      }
      const oldText = String(input.old_text ?? input.target ?? '');
      const newText = String(input.new_text ?? input.replacement ?? '');
      if (!oldText) {
        return { status: 'error', output: 'edit requires non-empty old_text.' };
      }
      const original = fs.readFileSync(fullPath, 'utf-8');
      if (!original.includes(oldText)) {
        return { status: 'error', output: `old_text not found in ${target}. Inspect the file with read first.` };
      }
      const updated = original.replace(oldText, newText);
      fs.writeFileSync(fullPath, updated, 'utf-8');
      return {
        status: 'success',
        output: `Updated ${target}`,
        modifiedFile: target,
      };
    }

    if (toolName === 'glob') {
      const pattern = String(input.pattern ?? '').toLowerCase().replace(/^\*\*\/|\*/g, '');
      const files = listFilesRecursive(projectDir);
      const matched = pattern
        ? files.filter((f) => f.toLowerCase().includes(pattern))
        : files;
      return {
        status: 'success',
        output: matched.length > 0 ? matched.join('\n') : 'No matching files found.',
      };
    }

    if (toolName === 'grep') {
      const pattern = String(input.pattern ?? '');
      if (!pattern) return { status: 'error', output: 'grep requires a non-empty pattern.' };
      const regex = new RegExp(pattern, 'i');
      const files = listFilesRecursive(projectDir);
      const hits: string[] = [];
      for (const rel of files) {
        if (hits.length >= 60) break;
        try {
          const content = fs.readFileSync(path.join(projectDir, rel), 'utf-8');
          const lines = content.split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (regex.test(lines[i])) {
              hits.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
              if (hits.length >= 60) break;
            }
          }
        } catch {
          // Skip binary/unreadable files
        }
      }
      return {
        status: 'success',
        output: hits.length > 0 ? hits.join('\n') : 'No matches found.',
      };
    }

    if (toolName === 'exec' || toolName === 'pwsh' || toolName === 'bash' || toolName === 'execute') {
      const command = String(input.command ?? '');
      if (!command.trim()) {
        return { status: 'error', output: 'Command cannot be empty.' };
      }
      try {
        const { stdout, stderr } = await execAsync(command, {
          cwd: projectDir,
          timeout: 30_000,
          maxBuffer: 1024 * 1024,
        });
        const combined = [stdout, stderr].filter(Boolean).join('\n').trim();
        return {
          status: 'success',
          output: combined.slice(0, 4000) || '(Command exited with code 0)',
          executedCommand: command,
        };
      } catch (err: any) {
        const combined = [err?.stdout, err?.stderr, err?.message].filter(Boolean).join('\n').trim();
        return {
          status: 'error',
          output: `Exit code ${err?.code ?? 1}: ${combined.slice(0, 4000)}`,
          executedCommand: command,
        };
      }
    }

    return { status: 'error', output: `Unknown tool: ${rawToolName}` };
  } catch (err: any) {
    return { status: 'error', output: String(err?.message || err) };
  }
}
