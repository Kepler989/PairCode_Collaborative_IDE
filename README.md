# PairCode — Real-Time Collaborative Code Editor with Sandboxed Execution

A production-grade, VS Code Dark Modern collaborative IDE built as a TypeScript monorepo. Multiple engineers can edit code conflict-free in real time using **Yjs CRDTs** over WebSockets with live remote cursors and execute code safely inside **ephemeral, hardened Docker containers** with shared `stdin` and broadcast `stdout`/`stderr`.

---

## Features

- **Room Management & Presence**
  - Create a room with a unique shareable invite link (`?room=<id>`) or join an existing room by ID or full URL.
  - Custom display name and VS Code syntax-inspired cursor color with live preview and mid-session profile editing.
- **Conflict-Free Real-Time Collaboration (Yjs CRDT)**
  - Synchronizes code edits (`Y.Text`), active programming language, shared `stdin`, running status, and execution history (`Y.Array`) across all peers via `y-websocket`.
  - Live remote cursors, text selections, floating peer nametags, and `Ln / Col` presence via Yjs Awareness + `y-monaco`.
  - Automatic debounced snapshot persistence to SQLite (`node:sqlite` WAL mode, with atomic file fallback) so rooms survive brief disconnects and server restarts.
- **Hardened Sandboxed Code Execution**
  - Supports **Python 3** (`python:3.12-alpine`), **JavaScript** (`node:22-alpine`), and **C++20** (`g++` on `alpine:3.20`).
  - Runs each execution inside a fresh ephemeral Docker container (`--rm`) with strict isolation and resource limits, then broadcasts `stdout`, `stderr`, `exitCode`, `executionTimeMs`, and `timedOut` to everyone in the room.
- **VS Code Dark Modern Workbench UI**
  - Authentic `#181818` / `#1F1F1F` / `#141414` dark IDE hierarchy with local bundled Monaco Editor (zero external CDN dependency), Activity Bar (Explorer & Diagnostic Snippets, Collaborators, Sandbox Policy), resizable horizontal/vertical split sash, collapsible synced `stdin`, `Ctrl+Enter` / `Cmd+Enter` run shortcut, `Ctrl+B` / `Cmd+B` sidebar toggle, and Remote-style connection status bar.

---

## Architecture

```mermaid
flowchart LR
  subgraph Clients["Browser Clients (React + Vite + Monaco)"]
    C1["Peer A\nMonaco + y-monaco\nYjs Doc + Awareness"]
    C2["Peer B\nMonaco + y-monaco\nYjs Doc + Awareness"]
  end

  subgraph Server["Fastify + ws Backend (/server)"]
    API["REST API\nPOST /api/rooms\nPOST /api/execute\nGET /api/health"]
    YM["YjsRoomManager\n/ws/:roomId\nCRDT Sync + Awareness"]
    STORE[("Snapshot Store\nSQLite WAL / Disk")]
    RUNNER["SandboxRunner\nConcurrency Gate\n5s Kill Watchdog"]
  end

  subgraph Docker["Docker Daemon (Ephemeral Sibling Containers)"]
    PY["paircode-sandbox-python\n--network none · 128m · 64 PIDs"]
    JS["paircode-sandbox-node\n--network none · 128m · 64 PIDs"]
    CPP["paircode-sandbox-cpp\n--network none · 128m · 64 PIDs"]
  end

  C1 <-->|"WS /ws/:roomId\n(Yjs Sync + Cursors)"| YM
  C2 <-->|"WS /ws/:roomId\n(Yjs Sync + Cursors)"| YM
  C1 -->|"POST /api/execute\n{roomId, lang, code, stdin}"| API
  API --> RUNNER
  RUNNER -->|"docker run --rm -i"| PY
  RUNNER -->|"docker run --rm -i"| JS
  RUNNER -->|"docker run --rm -i"| CPP
  RUNNER -->|"Broadcast result\nvia Y.Array"| YM
  YM <-->|"Debounced Snapshots"| STORE
```

---

## Repository Structure

```text
/
├── client/                  # Vite + React 19 + TypeScript + Tailwind + Monaco + Yjs
│   ├── src/
│   │   ├── components/      # TopBar, ActivityBar, CollaborativeEditor, ExecutionPanel, StatusBar, LobbyModal
│   │   ├── hooks/           # useCollaboration (Yjs Doc, Awareness, reconnect status)
│   │   ├── monacoSetup.ts   # Local Monaco workers & loader configuration
│   │   ├── api.ts           # Typed REST & WebSocket URL helpers
│   │   └── constants.ts     # Languages, cursor colors, diagnostic snippets
│   ├── Dockerfile           # Multi-stage Vite build -> Nginx runtime
│   └── nginx.conf
├── server/                  # Fastify 5 + TypeScript + ws + y-protocols + Docker runner
│   ├── src/
│   │   ├── server.ts        # REST routes & WebSocket upgrade routing
│   │   ├── yjsServer.ts     # YjsRoomManager, Awareness broadcast, heartbeat, idle unload
│   │   ├── sandboxRunner.ts # Ephemeral Docker CLI runner + 5s watchdog + health checks
│   │   ├── persistence.ts   # SQLite WAL snapshot store with atomic file fallback
│   │   └── server.test.ts   # Vitest suite (Docker flags, CRDT convergence, broadcast)
│   └── Dockerfile
├── sandboxes/               # Minimal hardened Dockerfiles for each runtime
│   ├── python/Dockerfile
│   ├── node/Dockerfile
│   ├── cpp/Dockerfile
│   └── build.sh             # Builds all 3 local sandbox images
├── docker-compose.yml       # Local full-stack + sandbox orchestration
└── README.md
```

---

## Quick Start

### Prerequisites

- **Node.js 22+** and **npm 10+**
- **Docker** (Docker Desktop or Docker Engine) running locally for sandboxed code execution

### 1. Install Dependencies

```bash
npm install
```

> **Note on npm `allow-scripts` warnings:** Modern npm versions may print `npm warn allow-scripts` for packages like `esbuild`, `fsevents`, or `leveldown`. Because `esbuild` ships prebuilt platform binaries via optional dependencies (`@esbuild/*`), `npm run build`, `npm run dev`, and `npm test` work out of the box without needing to approve `leveldown`. If you want to silence the warning for `esbuild`, run `npm approve-scripts esbuild`.

### 2. Build the Sandbox Runtime Images

```bash
npm run build:sandboxes
# or: ./sandboxes/build.sh
```

This builds three minimal non-root Alpine images:
- `paircode-sandbox-python:latest`
- `paircode-sandbox-node:latest`
- `paircode-sandbox-cpp:latest`

### 3. Run in Development Mode

Run backend and frontend in separate terminals (or together via `npm run dev`):

```bash
# Terminal 1 — Fastify + WebSocket server (http://localhost:4000)
npm run dev:server

# Terminal 2 — Vite React IDE (http://localhost:5173)
npm run dev:client
```

Open `http://localhost:5173` in two browser windows, create a room in one, click **Copy Invite Link**, and open it in the second window to see live cursors, synced language switching, and real-time broadcast execution output.

### 4. Run with Docker Compose

```bash
# Build the three sandbox images first
docker compose --profile sandboxes build

# Start the server (port 4000) and client (port 5173)
docker compose up --build
```

### 5. Build & Run Tests

```bash
npm run build
npm test
```

---

## Security Model

Every execution sent to `POST /api/execute` runs inside a **fresh ephemeral container** that is destroyed immediately on completion or timeout:

| Control | Enforced Flag / Setting | Protection Against |
| --- | --- | --- |
| **Network Isolation** | `--network none` | Data exfiltration, SSRF, LAN probing, outbound C2 |
| **Memory Cap** | `--memory 128m --memory-swap 128m` | OOM host exhaustion & swap thrashing |
| **CPU Quota** | `--cpus 0.5` | CPU starvation across concurrent rooms |
| **Process Limit** | `--pids-limit 64` | Fork bombs (`:(){ :\|:& };:`) |
| **Read-Only Root FS** | `--read-only` | Persistent container tampering & system file writes |
| **Bounded Scratch Space** | `--tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m` (`exec` only for C++ binary execution) | Disk-fill attacks and unauthorized binary execution |
| **Privilege Drop** | `--cap-drop ALL --security-opt no-new-privileges:true` + `USER runner` | Container escape & privilege escalation |
| **Hard Wall-Clock Kill** | `5000 ms` watchdog -> `SIGKILL` + `docker rm -f <name>` | Infinite loops & hanging syscalls |
| **Payload & Output Caps** | `64 KB` max code, `64 KB` max `stdin`, `64 KB` truncated `stdout`/`stderr`, max 8 concurrent containers | Memory DoS on the API/WebSocket server |

You can verify these controls directly inside the IDE using the **Explorer → Isolation Audit** and **Explorer → Timeout Probe (5s Kill)** snippets.

---

## Deployment (Vercel Frontend + External Backend)

Because Vercel serves static SPAs and serverless functions (and does not support persistent WebSocket servers or Docker-in-Docker), deploy PairCode in two parts:

### 1. Deploy the Backend (`/server`)

**For full sandboxed Docker execution + WebSockets (recommended):** Deploy on any Docker-capable Linux VPS (DigitalOcean Droplet, Hetzner, AWS EC2, or Oracle Cloud VM) behind HTTPS (Caddy or Nginx + Let's Encrypt):

```bash
git clone <your-repo-url>
cd collaborative_env
./sandboxes/build.sh
CORS_ORIGIN="https://your-app.vercel.app,https://*.vercel.app" docker compose up -d --build server
```

**For quick PaaS hosting (Render / Railway):** You can deploy `/server` directly using `server/Dockerfile` with `CORS_ORIGIN=https://your-app.vercel.app,https://*.vercel.app`. Real-time CRDT editing, cursors, and room sync work immediately over `wss://`, though Docker sandbox execution requires a Docker-capable host with `/var/run/docker.sock`.

### 2. Deploy the Frontend (`/client`) on Vercel

1. Push your repo to GitHub and import it in [Vercel](https://vercel.com/new).
2. When Vercel shows **"Multiple applications detected"** (`client` and `server`), click **`Import single project →`** next to **`client`** (this sets **Root Directory** to `client` and uses `client/vercel.json`, leaving `server` on Render/VPS).
3. Add the environment variables in **Vercel Project Settings → Environment Variables**:
   - `VITE_API_URL` = `https://your-backend-domain.com` (no trailing slash)
   - `VITE_WS_URL` = `wss://your-backend-domain.com` (optional — automatically derived from `VITE_API_URL` if omitted)
4. Click **Deploy**, then update `CORS_ORIGIN` on your backend to include your Vercel production URL (e.g. `https://your-project.vercel.app`).

---

## Environment Variables (`server`)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | HTTP & WebSocket listen port |
| `HOST` | `0.0.0.0` | Bind address |
| `CORS_ORIGIN` | `*` | Allowed origins (comma-separated or `*`) |
| `SNAPSHOT_DIR` | `./data` | Directory for SQLite WAL / file room snapshots |
| `EXECUTION_TIMEOUT_MS` | `5000` | Hard per-run timeout in milliseconds |
| `MAX_CONCURRENT_EXECUTIONS` | `8` | Maximum simultaneous sandbox containers |
| `SANDBOX_PYTHON_IMAGE` | `paircode-sandbox-python:latest` | Python sandbox Docker image |
| `SANDBOX_NODE_IMAGE` | `paircode-sandbox-node:latest` | Node.js sandbox Docker image |
| `SANDBOX_CPP_IMAGE` | `paircode-sandbox-cpp:latest` | C++ sandbox Docker image |
