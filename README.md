# LocalForge ⚡

**Local-Only AI Coding Agent Harness (Ollama-Powered)**

LocalForge is a lightweight, standalone autonomous AI coding agent engineered strictly for local inference. It connects exclusively to your local [Ollama](https://ollama.com) instance (`http://127.0.0.1:11434`), dynamically discovers installed models, executes sandboxed file/terminal operations inside your target repository, and requires **zero cloud API keys, zero cloud telemetry, and zero external subscriptions**.

```
════════════════════════════════════════════════════════════════════════════════════
██╗      ██████╗  ██████╗ █████╗ ██╗     ███████╗ ██████╗ ██████╗  ██████╗ ███████╗
 ██║     ██╔═══██╗██╔════╝██╔══██╗██║     ██╔════╝██╔═══██╗██╔══██╗██╔════╝ ██╔════╝
 ██║     ██║   ██║██║     ███████║██║     █████╗  ██║   ██║██████╔╝██║  ███╗█████╗  
 ██║     ██║   ██║██║     ██╔══██║██║     ██╔══╝  ██║   ██║██╔══██╗██║   ██║██╔══╝  
 ███████╗╚██████╔╝╚██████╗██║  ██║███████╗██║     ╚██████╔╝██║  ╚═╝╚██████╔╝███████╗
 ╚══════╝ ╚═════╝  ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝      ╚═════╝ ╚═╝     ╚═════╝ ╚══════╝
                 ⚡ LOCAL AI CODING AGENT HARNESS (OLLAMA-ONLY) ⚡
════════════════════════════════════════════════════════════════════════════════════
  Version:       0.2.2-localforge
  Ollama Engine: ● ONLINE (http://127.0.0.1:11434)
  Active Model:  qwen2.5:7b
  Target Project:./my-project
════════════════════════════════════════════════════════════════════════════════════
```

---

## Key Capabilities

- **100% Local Inference**: Enforces loopback-only endpoints (`127.0.0.1` / `localhost`). Non-local or cloud endpoints are rejected by design.
- **Dynamic Model Discovery**: Automatically queries `/api/tags` to discover all locally installed Ollama models with sizes and metadata.
- **Sandboxed Coding Tools**: Workspace-confined `read`, `write`, `edit`, `glob`, `grep`, and `exec` tools with path-traversal, `.git/`, and `.env*` protection.
- **Persistent Interactive Workspace**: Continuous REPL (`localforge> `) supporting `/model`, `/project`, `/models`, and `/resume`.
- **Session Continuity**: Persists multi-turn sessions locally under `.localforge/sessions/` for `--resume <sessionId>`.
- **Built-In Web Workspace**: Launch a zero-CDN local browser workspace with `--web`.

---

## Quick Start

### Prerequisites
1. [Node.js](https://nodejs.org) >= 20.0.0
2. [pnpm](https://pnpm.io) >= 9.0.0
3. [Ollama](https://ollama.com) running locally with at least one model:
   ```bash
   ollama pull qwen2.5:7b
   ```

### Installation & Launch

```bash
git clone https://github.com/Abhi1366-create/local-coding-harness.git
cd local-coding-harness
pnpm install

# Display help and options
node bin/localforge.js --help

# List installed Ollama models
node bin/localforge.js --models

# Launch persistent interactive terminal workspace
node bin/localforge.js

# Run a one-shot coding task on a project
node bin/localforge.js -p ./test-projects/calculator-app "Add a multiply method and run the tests"

# Launch browser-based Web UI
node bin/localforge.js --web
```

---

## CLI Options

| Flag | Description | Default |
|---|---|---|
| `-p, --project <dir>` | Target project directory to inspect and modify | Current working directory |
| `-m, --model <name>` | Select an installed Ollama model | `qwen2.5:7b` |
| `--models` | List all locally installed Ollama models and exit | — |
| `--resume <sessionId>` | Resume an existing coding session by ID | — |
| `-i, --interactive` | Start persistent interactive terminal workspace | `true` if no task |
| `--web` | Launch LocalForge browser Web interface | — |
| `-h, --help` | Display command-line reference | — |

---

## Verification Test Suite

```bash
pnpm test
```

Verifies Ollama discovery, local-only endpoint invariants, CLI argument parsing, banner formatting, offline resiliency, sandboxed tool boundaries, end-to-end coding agent task execution, and session persistence.

---

## License

MIT License — see [LICENSE](LICENSE).
