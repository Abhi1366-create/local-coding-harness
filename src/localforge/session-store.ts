/**
 * LocalForge Local Session Store
 *
 * Persists multi-turn coding sessions locally as JSON files so users
 * can inspect or resume prior sessions via --resume <sessionId>.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: Array<{
    function: {
      name: string;
      arguments: Record<string, any>;
    };
  }>;
}

export interface LocalForgeSessionRecord {
  sessionId: string;
  model: string;
  projectDir: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export function createSessionId(): string {
  return `session-${randomUUID().slice(0, 8)}`;
}

export function getSessionsDir(harnessRoot: string): string {
  return path.join(harnessRoot, '.localforge', 'sessions');
}

export function loadSession(harnessRoot: string, sessionId: string): LocalForgeSessionRecord | null {
  const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(getSessionsDir(harnessRoot), `${safeId}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as LocalForgeSessionRecord;
  } catch {
    return null;
  }
}

export function saveSession(harnessRoot: string, record: LocalForgeSessionRecord): string {
  const dir = getSessionsDir(harnessRoot);
  fs.mkdirSync(dir, { recursive: true });
  const safeId = record.sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(dir, `${safeId}.json`);
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf-8');
  return filePath;
}
