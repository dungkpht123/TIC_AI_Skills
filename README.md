# TIC AI Skills Library

<div align="center">

### THE INTELLIGENCE LAYER FOR AI AGENTS

**Discover expertise. Validate capabilities. Empower agents.**

A centralized, governed ecosystem for collecting, evaluating, managing and distributing AI Agent Skills.

<br/>

**CLAUDE CODE · OPENAI CODEX · CURSOR**

<br/>

[Hướng dẫn chạy dự án](#hướng-dẫn-chạy-dự-án) · [Architecture](#architecture) · [Capabilities](#capabilities) · [Lifecycle](#skill-lifecycle) · [Documentation](#documentation)

</div>

---

## Hướng dẫn chạy dự án

Docker Compose chạy PostgreSQL tại `127.0.0.1:5440`. API NestJS và giao diện Vue chạy trực tiếp trên máy bằng `pnpm`.

### 1. Cài đặt lần đầu

Cài Node.js 24 và Docker Desktop, sau đó mở Docker Desktop. Chạy các lệnh dưới đây trong **PowerShell tại thư mục gốc dự án** (nơi có `docker-compose.yml`).

Nếu chưa có pnpm, cài phiên bản mà dự án sử dụng bằng `npm install --global pnpm@11.14.0`.

```powershell
pnpm install
if (-not (Test-Path apps/api/.env)) {
    Copy-Item apps/api/.env.example apps/api/.env
}
```

Mở `apps/api/.env` và đặt `OWNER_PASSWORD` dài ít nhất **12 ký tự** để tạo tài khoản quản trị đầu tiên. Có thể giữ nguyên `OWNER_USERNAME=owner` và hai địa chỉ kết nối cơ sở dữ liệu trong [tệp mẫu](apps/api/.env.example). Không đưa tệp `.env` vào Git.

### 2. Khởi động và đăng nhập

Mỗi lần chạy, mở Docker Desktop rồi dùng lệnh sau ở thư mục gốc.

```powershell
pnpm dev
```

Lệnh này đợi PostgreSQL sẵn sàng, tạo Prisma Client, áp dụng migration, nạp dữ liệu ban đầu rồi khởi động API và giao diện web. Giữ cửa sổ PowerShell mở trong khi sử dụng.

| Mục đích | Địa chỉ mặc định |
|:--|:--|
| Đăng nhập vào ứng dụng | [http://localhost:5273/dang-nhap](http://localhost:5273/dang-nhap) |
| Xem và thử API trên Swagger UI | [http://127.0.0.1:3200/api/docs](http://127.0.0.1:3200/api/docs) |
| Kiểm tra API và kết nối PostgreSQL | [http://127.0.0.1:3200/api/v1/health](http://127.0.0.1:3200/api/v1/health) |

Khi API kết nối được với PostgreSQL, đường dẫn kiểm tra trả về `{"status":"ok"}`. Swagger UI chỉ bật khi `NODE_ENV` khác `production`.

Lần đầu đăng nhập, dùng `OWNER_USERNAME` và `OWNER_PASSWORD` đã đặt trong `.env`, sau đó đổi mật khẩu theo yêu cầu. Tài khoản quản trị chỉ được tạo khi chưa có người dùng nào. Sửa `OWNER_PASSWORD` trong `.env` sẽ không đổi mật khẩu của tài khoản đã tạo.

### Chỉ chạy API và Swagger UI

Sau bước cài đặt, nếu chỉ cần thử API, chạy các lệnh sau thay cho `pnpm dev`.

```powershell
pnpm db:up
pnpm db:migrate
pnpm --filter @tic-skills/api dev
```

### Dừng dự án

Nhấn `Ctrl+C` trong PowerShell để dừng các tiến trình đang chạy. Để dừng cả PostgreSQL và giữ lại dữ liệu, chạy `docker compose stop db`.

---

## The Vision

AI agents are becoming increasingly capable, but their expertise is often fragmented across repositories, tools, instructions and individual projects.

**TIC AI Skills Library** brings these capabilities together into one controlled ecosystem.

It transforms scattered skills and organizational knowledge into reusable, validated and version-controlled capabilities that can be shared across multiple AI agents.

Our objective is simple:

> Build an ecosystem where AI agents do not just execute tasks — they operate with verified expertise, consistent standards and continuously evaluated capabilities.

---

## Architecture

<div align="center">

**THE TIC INTELLIGENCE ECOSYSTEM**

</div>

```mermaid
flowchart TB
    A["SKILL SOURCES"]
    A1["GitHub"]
    A2["Official Vendors"]
    A3["Community"]
    A4["Internal Knowledge"]

    B["COLLECTION ENGINE"]
    C["QUARANTINE & INSPECTION"]
    D["GOVERNANCE & VALIDATION"]
    E["SKILL NORMALIZATION"]
    F["CENTRAL SKILL REGISTRY"]
    G["EVALUATION & VERSIONING"]
    H["DISTRIBUTION HUB"]

    I["Claude Code"]
    J["OpenAI Codex"]
    K["Cursor"]

    A --> A1
    A --> A2
    A --> A3
    A --> A4
    A --> B --> C --> D --> E --> F --> G --> H
    H --> I
    H --> J
    H --> K
```

---

## Capabilities

| Domain | Core Capabilities |
|:--|:--|
| **Skill Discovery** | GitHub, official sources, community and internal skills |
| **Collection Engine** | Repository, directory and ZIP ingestion |
| **Security Intelligence** | Prompt injection, scripts, secrets and dependency inspection |
| **License Governance** | License identification, attribution and redistribution review |
| **Skill Standardization** | Canonical `SKILL.md` and metadata validation |
| **Version Control** | Semantic versioning and immutable releases |
| **Agent Distribution** | Claude Code, Codex and Cursor adapters |
| **Evaluation Lab** | Accuracy, reliability, safety and compatibility benchmarks |
| **Knowledge Integration** | Internal knowledge and access-controlled RAG |
| **Enterprise Governance** | RBAC, approval workflows, audit and revocation |

---

## Skill Ecosystem

Skills are organized into specialized knowledge domains.

| Domain | Expertise |
|:--|:--|
| 🎨 Design & UX | UI/UX, Design Systems, Dashboard Design, Accessibility |
| 📊 Data & Analytics | SQL, Python, Statistics, Data Visualization |
| 💻 Software Engineering | Vue 3, NestJS, TypeScript, API, PostgreSQL |
| 🛡️ Security Engineering | OWASP, Secure Coding, Vulnerability Analysis |
| 🧪 Testing & QA | Unit, Integration, E2E, Performance Testing |
| ☁️ DevOps & Cloud | Docker, AWS, CI/CD, Deployment |
| 🧠 AI Engineering | Agent Orchestration, MCP, Prompt Engineering, Evaluation |
| 📋 Business & Operations | Requirements, Documentation, Process Optimization |

---

## Skill Lifecycle

Every skill follows a governed lifecycle before it becomes available to an AI agent.

```text
DISCOVER
   ↓
COLLECT
   ↓
QUARANTINE
   ↓
INSPECT & VALIDATE
   ↓
NORMALIZE
   ↓
EVALUATE
   ↓
APPROVE
   ↓
VERSION & RELEASE
   ↓
DISTRIBUTE
   ↓
MONITOR & IMPROVE
```

**No unverified skill is automatically trusted or distributed.**

---

## Enterprise Security & Governance

Security and governance are built into the entire skill supply chain.

- **Provenance:** Track original sources, commit references and content hashes.
- **License Compliance:** Validate usage, modification and redistribution permissions.
- **Security Inspection:** Detect suspicious instructions, unsafe scripts and exposed secrets.
- **Human Approval:** Separate license, security and release approval responsibilities.
- **Immutable Releases:** Every published version is traceable and verifiable.
- **Access Control:** Restrict skills by user, team, project and agent.
- **Emergency Revocation:** Block compromised or unauthorized skill versions.

---

## Technology Foundation

| Layer | Technology |
|:--|:--|
| Frontend | Vue 3 · TypeScript · Vite |
| UI System | Tailwind CSS |
| Backend | NestJS |
| Database | PostgreSQL |
| ORM | Prisma |
| Background Jobs | Redis · BullMQ |
| Realtime | WebSocket |
| Packaging | Immutable Skill Artifacts |
| Infrastructure | Docker · Docker Compose |

---

## Development Roadmap

| Phase | Milestone | Status |
|:--:|:--|:--|
| 01 | Core Platform & Skills Registry | Planned |
| 02 | GitHub Collection Engine | Planned |
| 03 | License & Security Governance | Planned |
| 04 | Skill Standardization | Planned |
| 05 | Versioning & Release Management | Planned |
| 06 | Evaluation & Benchmark Lab | Planned |
| 07 | Multi-Agent Distribution | Planned |
| 08 | Enterprise Governance | Planned |
| 09 | Internal Knowledge & RAG | Planned |
| 10 | Continuous Evaluation & Optimization | Planned |

---

## Documentation

| Resource | Description |
|:--|:--|
| [TIC AI Development Studio](docs/CLAUDE_CODE_DEVELOPMENT_STUDIO.md) | Đặc tả cho Claude Code triển khai IDE đa Agent trên localhost |
| [TIC AI Automation Studio](docs/CLAUDE_CODE_N8N_AUTOMATION.md) | Đặc tả cho Claude Code tích hợp n8n, tạo workflow bằng tiếng Việt, chạy thử và duyệt kích hoạt |
| [Project Specification](PROJECT_SPEC.md) | Complete product and technical requirements |
| [Architecture](docs/ARCHITECTURE.md) | System architecture and components |
| [Governance](docs/GOVERNANCE.md) | Approval and governance model |
| [Evaluation](docs/EVALUATION.md) | Skill testing and benchmarking |
| [Source Catalog](docs/SOURCE_CATALOG.md) | Recommended skill repositories |
| [Agent Compatibility](docs/AGENT_COMPATIBILITY.md) | Provider integration matrix |
| [Operations](docs/OPERATIONS.md) | Operational and incident procedures |
| [Policies](policies/) | Security, license and distribution policies |

---

## Important

**Skills are not model training.**

Agent Skills provide reusable instructions, workflows, references and optional scripts. They do not directly modify model weights.

TIC combines governed skills, version-controlled internal knowledge, retrieval, evaluation and feedback to improve the consistency and quality of AI agent execution.

---

<div align="center">

### ONE LIBRARY. MULTIPLE AGENTS. SHARED INTELLIGENCE.

**TIC AI Skills Library**

Part of the TIC AI Product Studio ecosystem.

</div>
