/**
 * LocalForge Ollama Discovery & Local-Only Configuration
 *
 * Dynamically queries local Ollama at http://127.0.0.1:11434,
 * selects a local coding model (qwen2.5:7b by default), and enforces
 * strict local-only inference with zero cloud providers or telemetry.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export const OLLAMA_DEFAULT_URL = 'http://127.0.0.1:11434';
export const PREFERRED_DEFAULT_MODEL = 'qwen2.5:7b';

export interface OllamaModelInfo {
  name: string;
  size: number;
  digest: string;
  modified_at: string;
}

export interface OllamaStatusResult {
  online: boolean;
  endpoint: string;
  models: string[];
  modelsDetailed: OllamaModelInfo[];
  preferredModel: string;
  error?: string;
}

export interface LocalForgeRuntimeConfig {
  version: string;
  provider: 'ollama';
  endpoint: string;
  v1Endpoint: string;
  selectedModel: string;
  availableModels: string[];
  cloudInferenceEnabled: false;
  telemetryEnabled: false;
  enabledTools: string[];
}

export function isLocalEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function assertLocalEndpoint(endpoint: string): void {
  if (!isLocalEndpoint(endpoint)) {
    throw new Error(
      `LocalForge strictly enforces local-only inference. Non-local endpoint rejected: "${endpoint}".`,
    );
  }
}

export async function checkOllamaDiscovery(endpoint: string = OLLAMA_DEFAULT_URL): Promise<OllamaStatusResult> {
  try {
    assertLocalEndpoint(endpoint);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${endpoint.replace(/\/+$/, '')}/api/tags`, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        online: false,
        endpoint,
        models: [],
        modelsDetailed: [],
        preferredModel: PREFERRED_DEFAULT_MODEL,
        error: `HTTP error ${res.status}: ${res.statusText}`,
      };
    }

    const data = (await res.json()) as { models?: OllamaModelInfo[] };
    const modelsDetailed = data.models || [];
    const models = modelsDetailed.map((m) => m.name);

    let preferredModel = PREFERRED_DEFAULT_MODEL;
    if (!models.includes(preferredModel)) {
      preferredModel =
        models.find((m) => m.startsWith('qwen2.5')) ||
        models.find((m) => m.startsWith('llama3.2')) ||
        models[0] ||
        PREFERRED_DEFAULT_MODEL;
    }

    return {
      online: true,
      endpoint,
      models,
      modelsDetailed,
      preferredModel,
    };
  } catch (err: any) {
    return {
      online: false,
      endpoint,
      models: [],
      modelsDetailed: [],
      preferredModel: PREFERRED_DEFAULT_MODEL,
      error: err?.name === 'AbortError' ? 'Connection timed out after 3000ms' : String(err?.message || err),
    };
  }
}

export interface ConfigGeneratorOptions {
  selectedModel: string;
  availableModels: string[];
  endpoint?: string;
  outputPath?: string;
}

/**
 * Generates and validates a strictly local-only LocalForge runtime configuration.
 */
export function generateLocalForgeConfig(options: ConfigGeneratorOptions): LocalForgeRuntimeConfig {
  const endpoint = (options.endpoint || OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
  assertLocalEndpoint(endpoint);

  const config: LocalForgeRuntimeConfig = {
    version: '0.2.2-localforge',
    provider: 'ollama',
    endpoint,
    v1Endpoint: `${endpoint}/v1`,
    selectedModel: options.selectedModel,
    availableModels: [...options.availableModels],
    cloudInferenceEnabled: false,
    telemetryEnabled: false,
    enabledTools: ['read', 'write', 'edit', 'glob', 'grep', 'exec'],
  };

  if (options.outputPath) {
    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, JSON.stringify(config, null, 2), 'utf-8');
  }

  return config;
}
