/**
 * LocalForge Standalone Web Workspace Server
 *
 * Self-contained Node HTTP server + zero-dependency browser UI for local
 * Ollama coding sessions (zero external CDNs, zero cloud telemetry).
 */

import * as http from 'node:http';
import { checkOllamaDiscovery } from './ollama-discovery.ts';
import { runLocalForgeAgent } from './agent-engine.ts';

export interface WebWorkspaceOptions {
  harnessRoot: string;
  projectDir: string;
  selectedModel: string;
  port?: number;
}

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LocalForge - Local AI Coding Harness</title>
  <style>
    :root { color-scheme: dark; --bg: #0d1117; --card: #161b22; --border: #30363d; --accent: #58a6ff; --text: #e6edf3; --muted: #8b949e; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); display: flex; flex-direction: column; min-height: 100vh; }
    header { padding: 16px 24px; border-bottom: 1px solid var(--border); background: var(--card); display: flex; justify-content: space-between; align-items: center; }
    main { max-width: 960px; width: 100%; margin: 24px auto; padding: 0 16px; flex: 1; display: flex; flex-direction: column; gap: 16px; }
    .panel { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
    textarea, select, input { width: 100%; box-sizing: border-box; background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 10px; font-family: inherit; }
    button { background: var(--accent); color: #0d1117; border: 0; border-radius: 6px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: wait; }
    pre { background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 12px; white-space: pre-wrap; overflow-x: auto; max-height: 420px; }
    .row { display: grid; grid-template-columns: 1fr 220px; gap: 12px; margin-bottom: 12px; }
  </style>
</head>
<body>
  <header>
    <strong>⚡ LocalForge — Local Ollama Coding Workspace</strong>
    <span id="status" style="color: var(--muted)">Checking Ollama...</span>
  </header>
  <main>
    <div class="panel">
      <div class="row">
        <input id="project" readonly />
        <select id="model"></select>
      </div>
      <textarea id="task" rows="4" placeholder="Describe a coding task inside the target project..."></textarea>
      <div style="margin-top: 12px; display: flex; justify-content: flex-end;">
        <button id="runBtn">Run LocalForge Task</button>
      </div>
    </div>
    <div class="panel">
      <strong style="display:block; margin-bottom: 8px;">Execution Output</strong>
      <pre id="output">Ready.</pre>
    </div>
  </main>
  <script>
    const statusEl = document.getElementById('status');
    const projectEl = document.getElementById('project');
    const modelEl = document.getElementById('model');
    const taskEl = document.getElementById('task');
    const runBtn = document.getElementById('runBtn');
    const outputEl = document.getElementById('output');

    fetch('/api/status').then(r => r.json()).then(data => {
      projectEl.value = data.projectDir;
      statusEl.textContent = data.online ? '● Ollama Online (' + data.models.length + ' models)' : '○ Ollama Offline';
      data.models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        if (m === data.selectedModel) opt.selected = true;
        modelEl.appendChild(opt);
      });
    });

    runBtn.addEventListener('click', async () => {
      const task = taskEl.value.trim();
      if (!task) return;
      runBtn.disabled = true;
      outputEl.textContent = 'Running task with ' + modelEl.value + '...\\n';
      try {
        const res = await fetch('/api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ task, model: modelEl.value })
        });
        const data = await res.json();
        outputEl.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        outputEl.textContent = 'Error: ' + err.message;
      } finally {
        runBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`;

export async function startWebWorkspace(options: WebWorkspaceOptions): Promise<http.Server> {
  const port = options.port ?? 4173;

  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(INDEX_HTML);
      return;
    }

    if (req.method === 'GET' && req.url === '/api/status') {
      const discovery = await checkOllamaDiscovery();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          online: discovery.online,
          models: discovery.models,
          selectedModel: options.selectedModel,
          projectDir: options.projectDir,
        }),
      );
      return;
    }

    if (req.method === 'POST' && req.url === '/api/run') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk.toString('utf-8');
        if (body.length > 65536) req.destroy();
      });
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const result = await runLocalForgeAgent({
            task: String(parsed.task || ''),
            model: String(parsed.model || options.selectedModel),
            projectDir: options.projectDir,
            harnessRoot: options.harnessRoot,
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
        } catch (err: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: String(err?.message || err) }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      console.log(`🌐 LocalForge Web Workspace running at http://127.0.0.1:${port}`);
      resolve();
    });
  });

  return server;
}
