# getmygit — AI-Powered Automated Code Reviewer & Visual Architecture Explorer

`getmygit` combines interactive GitHub repository architecture flowcharts with a multi-pass, schema-validated AI Code Review & Security Analyzer built on Next.js, TypeScript, Prisma, Tailwind CSS, and React Flow.

## Architecture

```mermaid
flowchart TD
    UI["Next.js App Router UI (/review, /history, /owner/repo)"] --> API["API Routes (/api/review, /api/analyze-pr, /api/github)"]
    API --> RL["Sliding-Window Rate Limiter"]
    API --> GH["GitHub Fetcher (Octokit PRs & Repo Tree)"]
    API --> ENG["AI Review Engine (src/lib/review/)"]
    ENG --> SEC["Pre-flight Secret Scanner (Redact / Block)"]
    ENG --> CACHE["Content-Hash Cache Lookup (Prisma SQLite)"]
    ENG --> CHUNK["Diff Parser, Context Enricher & Chunker"]
    CHUNK --> PASSES["Multi-Pass Prompts (Security, Performance/Bugs, Maintainability)"]
    PASSES --> PROV["Swappable Provider Layer (Gemini Flash + OpenAI/Claude/Ollama Stubs)"]
    PROV --> ZOD["Zod Validation + Single Malformed-JSON Retry"]
    ZOD --> DB["Prisma Models (Review, Issue, ReviewRun)"]
    DB --> OVERLAY["Flowchart Risk Overlay & History Trend Chart"]
    DB --> EXPORT["Markdown & SARIF v2.1.0 Exporters"]
```

## Key Features

- **Interactive Architecture Flowchart (`/[owner]/[repo]`)**: Dagre-powered React Flow blueprint, 3D Galaxy view, code viewer, and **AI Risk Overlay** that colors nodes by issue severity (`critical`, `warning`, `info`) and shows node-level findings on click.
- **Multi-Pass AI Code Reviewer (`/review`)**:
  - Supports **Pasted Diffs**, **GitHub Pull Request URLs**, and **GitHub Repository URLs**.
  - Runs three focused passes (**Security**, **Correctness & Performance**, **Maintainability & Testing**) with prompt-injection delimiters, surrounding import/function context enrichment, and token-aware chunking.
  - Pre-flight **Secret Scanner** blocks or redacts exposed credentials before code leaves the server.
  - Validates structured responses with **Zod** (`CodeIssue`, `RefactorSuggestion`, `ReviewReport`) and retries once on malformed JSON.
  - **Side-by-Side Diff Viewer** with inline issue annotations, **Copy Fix**, and live **Apply Patch** preview.
  - Exports reports as **Markdown** and **SARIF 2.1.0**.
- **Review History & Score Trends (`/history`)**: Tracks health score progression, severity counts, model telemetry, duration, token usage, and DB cache hits.

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Fill in `GEMINI_API_KEY` (required for live AI reviews) and optionally `GITHUB_TOKEN` (to raise GitHub API rate limits).

3. **Run database migrations & seed demo users**:
   ```bash
   npx prisma migrate dev
   node prisma/seed.js
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

See [`.env.example`](.env.example):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | `file:./dev.db` | Prisma SQLite connection URL |
| `GEMINI_API_KEY` | For AI review | `""` | Server-only Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model identifier |
| `GITHUB_TOKEN` | No | `""` | GitHub PAT for higher API limits & private repos |
| `JWT_SECRET` | Prod | fallback dev secret | Secret for auth JWT signing |
| `OPENAI_API_KEY` | No | `""` | Reserved for OpenAI provider stub |
| `ANTHROPIC_API_KEY` | No | `""` | Reserved for Claude provider stub |
| `OLLAMA_BASE_URL` | No | `http://localhost:11434` | Reserved for Ollama provider stub |

## Verification Commands

```bash
npm test
npm run lint
npm run build
```

## Screenshots

- **Visual Architecture Dashboard**: ![Architecture Dashboard](public/hero-dashboard.png)
- **AI Review Workspace (`/review`)**: Input tabs (Paste Diff / PR URL / Repo URL), live streaming progress bar, health score gauge, and side-by-side diff viewer with inline annotations.
- **Flowchart Risk Overlay (`/[owner]/[repo]`)**: Color-coded repository nodes by highest severity with click-to-inspect findings drawer.
- **Review History (`/history`)**: Chronological health score trend chart and downloadable Markdown / SARIF reports.
