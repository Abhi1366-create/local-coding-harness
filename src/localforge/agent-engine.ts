/**
 * LocalForge Standalone Coding Agent Engine
 *
 * Autonomous multi-turn coding agent powered directly by local Ollama (/api/chat)
 * with sandboxed file and terminal tools and zero cloud dependencies.
 */

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalEndpoint, OLLAMA_DEFAULT_URL } from './ollama-discovery.ts';
import { LOCALFORGE_TOOLS, executeTool } from './tools.ts';
import {
  createSessionId,
  loadSession,
  saveSession,
  type ChatMessage,
} from './session-store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AgentRunOptions {
  task: string;
  projectDir: string;
  model: string;
  endpoint?: string;
  sessionId?: string;
  maxTurns?: number;
  onProgress?: (event: AgentProgressEvent) => void;
  harnessRoot?: string;
}

export type AgentProgressEvent =
  | { type: 'start'; sessionId?: string }
  | { type: 'turn_start'; turn: number }
  | { type: 'tool_call'; tool: string; input: any }
  | { type: 'tool_result'; tool: string; status: 'success' | 'error'; result: string }
  | { type: 'text'; text: string }
  | { type: 'step_end'; turn: number; step: number; tokens?: number }
  | { type: 'error'; message: string }
  | { type: 'done'; answer: string; sessionId?: string; exitCode: number };

export interface AgentRunResult {
  success: boolean;
  sessionId?: string;
  finalAnswer: string;
  toolsUsed: { tool: string; count: number }[];
  filesModified: string[];
  terminalCommands: string[];
  exitCode: number;
  rawOutput: string;
  error?: string;
}

const SYSTEM_PROMPT = `You are LocalForge, an autonomous precision local AI coding agent powered by Ollama.
When assigned a coding task inside the target project directory, complete it end-to-end autonomously:
1. Inspect existing files using glob and read before making edits.
2. Preserve all existing functions and exports when modifying code.
3. Use edit or write to implement the requested changes.
4. Run test commands using exec to verify your changes actually pass.
5. Keep responses concise and report exact verified results.`;

function extractFallbackToolCalls(content: string): Array<{ name: string; arguments: Record<string, any> }> {
  const calls: Array<{ name: string; arguments: Record<string, any> }> = [];
  const jsonBlocks = content.match(/```json\s*([\s\S]*?)```/gi) || [];
  for (const block of jsonBlocks) {
    const inner = block.replace(/```json|```/gi, '').trim();
    try {
      const parsed = JSON.parse(inner);
      if (parsed?.name && typeof parsed.arguments === 'object') {
        calls.push({ name: String(parsed.name), arguments: parsed.arguments });
      }
    } catch {
      // Ignore non-tool JSON blocks
    }
  }
  return calls;
}

export async function runLocalForgeAgent(options: AgentRunOptions): Promise<AgentRunResult> {
  const harnessRoot = options.harnessRoot || path.resolve(__dirname, '../../');
  const endpoint = (options.endpoint || OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
  assertLocalEndpoint(endpoint);

  const sessionId = options.sessionId || createSessionId();
  const maxTurns = options.maxTurns ?? 12;
  const toolsMap = new Map<string, number>();
  const filesModified = new Set<string>();
  const terminalCommands: string[] = [];
  let finalAnswer = '';
  let rawOutput = '';

  const existingSession = options.sessionId ? loadSession(harnessRoot, options.sessionId) : null;
  const messages: ChatMessage[] = existingSession
    ? [...existingSession.messages, { role: 'user', content: options.task }]
    : [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: options.task },
      ];

  options.onProgress?.({ type: 'start', sessionId });

  try {
    for (let turn = 1; turn <= maxTurns; turn++) {
      options.onProgress?.({ type: 'turn_start', turn });

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);

      let data: any;
      try {
        const res = await fetch(`${endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: options.model,
            messages,
            tools: LOCALFORGE_TOOLS,
            stream: false,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          throw new Error(`Ollama API error ${res.status}: ${errBody.slice(0, 300)}`);
        }
        data = await res.json();
      } finally {
        clearTimeout(timeout);
      }

      const msg = data?.message ?? {};
      const assistantContent = String(msg.content ?? '');
      rawOutput += assistantContent + '\n';

      const nativeCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      const parsedCalls =
        nativeCalls.length > 0
          ? nativeCalls.map((c: any) => ({
              name: String(c?.function?.name ?? ''),
              arguments:
                typeof c?.function?.arguments === 'string'
                  ? JSON.parse(c.function.arguments || '{}')
                  : (c?.function?.arguments ?? {}),
            }))
          : extractFallbackToolCalls(assistantContent);

      messages.push({
        role: 'assistant',
        content: assistantContent,
        ...(nativeCalls.length > 0 ? { tool_calls: nativeCalls } : {}),
      });

      if (parsedCalls.length === 0) {
        finalAnswer = assistantContent.trim();
        if (finalAnswer) {
          options.onProgress?.({ type: 'text', text: finalAnswer + '\n' });
        }
        options.onProgress?.({
          type: 'step_end',
          turn,
          step: turn,
          tokens: typeof data?.eval_count === 'number' ? data.eval_count : undefined,
        });
        break;
      }

      for (const call of parsedCalls) {
        const toolName = call.name;
        const input = call.arguments || {};
        toolsMap.set(toolName, (toolsMap.get(toolName) || 0) + 1);
        options.onProgress?.({ type: 'tool_call', tool: toolName, input });

        const toolRes = await executeTool(options.projectDir, toolName, input);
        if (toolRes.modifiedFile) filesModified.add(toolRes.modifiedFile);
        if (toolRes.executedCommand) terminalCommands.push(toolRes.executedCommand);

        options.onProgress?.({
          type: 'tool_result',
          tool: toolName,
          status: toolRes.status,
          result: toolRes.output,
        });

        messages.push({
          role: 'tool',
          content: toolRes.output,
        });
      }

      options.onProgress?.({
        type: 'step_end',
        turn,
        step: turn,
        tokens: typeof data?.eval_count === 'number' ? data.eval_count : undefined,
      });
    }

    saveSession(harnessRoot, {
      sessionId,
      model: options.model,
      projectDir: options.projectDir,
      updatedAt: new Date().toISOString(),
      messages,
    });

    options.onProgress?.({ type: 'done', answer: finalAnswer, sessionId, exitCode: 0 });
    return {
      success: true,
      sessionId,
      finalAnswer,
      toolsUsed: Array.from(toolsMap.entries()).map(([tool, count]) => ({ tool, count })),
      filesModified: Array.from(filesModified),
      terminalCommands,
      exitCode: 0,
      rawOutput,
    };
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    options.onProgress?.({ type: 'error', message: errMsg });
    options.onProgress?.({ type: 'done', answer: '', sessionId, exitCode: 1 });
    return {
      success: false,
      sessionId,
      finalAnswer,
      toolsUsed: Array.from(toolsMap.entries()).map(([tool, count]) => ({ tool, count })),
      filesModified: Array.from(filesModified),
      terminalCommands,
      exitCode: 1,
      rawOutput,
      error: errMsg,
    };
  }
}
