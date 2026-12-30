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

### Ollama trên Docker (tuỳ chọn)

Sau khi chạy `pnpm dev` lần đầu và thấy API sẵn sàng, mở PowerShell thứ hai tại thư mục gốc. Nếu đã có Ollama cài trực tiếp trên máy ở cổng 11434, dùng [hướng dẫn cấu hình thủ công](docs/DEVELOPMENT.md#development-studio) để tránh trùng cổng.

```powershell
pnpm ollama:setup
```

Lệnh này chạy [Ollama trên Docker](https://docs.ollama.com/docker), tải [Qwen 2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) (986 MB) và bật nguồn Ollama trong DB phát triển cục bộ. Chỉ Architect Agent và Code Agent chưa được phân công mới nhận model này. Lệnh không thay model đã gán. `pnpm dev` và seed thông thường không tự bật Ollama.

1. Mở [AI Sources](http://localhost:5273/ai), xem chi tiết Ollama và bấm **Kiểm tra** ở model `qwen2.5:1.5b`. Dùng tài khoản Platform Owner hoặc Agent Admin để đổi phân công.
2. Chọn Architect Agent trong [Development Studio](http://localhost:5273/studio) để hỏi về mã nguồn hoặc khi nhờ AI soạn quy trình trong [Automation Studio](http://localhost:5273/automation). Model nhỏ phù hợp để thử các nhiệm vụ ngắn. Xem lại kết quả trước khi áp dụng.
3. Những lần sau, dùng `pnpm ollama:up` để bật lại và `pnpm ollama:down` để dừng. Model đã tải được giữ trên volume riêng.

Ollama dùng `http://127.0.0.1:11434`, chỉ chạy cục bộ, giới hạn 4 CPU, 2,25 GiB RAM, một model và một yêu cầu xử lý tại một thời điểm. Sau một phút không dùng, Ollama giải phóng model khỏi bộ nhớ. Nếu cần giảm RAM hơn nữa, thử đặt `OLLAMA_CONTEXT=4096` trong `apps/api/.env` rồi khởi động lại API.

### Automation Studio với n8n (tuỳ chọn)

n8n tự động hoá quy trình code: bạn giao việc hoặc commit, AI sửa trên bản sao, test chạy trong container, hỏng thì AI sửa lại, rồi **dừng chờ bạn duyệt**. Trang: [http://localhost:5273/automation](http://localhost:5273/automation). Đã kiểm chứng với **n8n 2.49.9** (`docker.n8n.io/n8nio/n8n:2.49.9`). Không cấu hình phần này thì các phần khác vẫn chạy như cũ, và vẫn soạn được bản nháp.

**Cấu hình một lần**

1. Mở Docker Desktop, chạy `pnpm automation:up`. Lần đầu lệnh này tạo hai khoá mã hoá trong tệp `.env` ở thư mục gốc và không thay khoá đã có.
2. Mở [http://localhost:5678](http://localhost:5678) (n8n thật) và [http://localhost:5679](http://localhost:5679) (n8n thử). Ở mỗi nơi, tạo tài khoản đầu tiên rồi vào Settings, n8n API để tạo một API key.
3. Trong `apps/api/.env`, điền `N8N_API_KEY`, `N8N_PREVIEW_API_KEY` và đặt `AUTOMATION_ENABLED=true`. Khởi động lại `pnpm dev`.
4. Mở Automation Studio bằng tài khoản Platform Owner hoặc Agent Admin, bấm **Kiểm tra môi trường thử**.

Quyền tối thiểu của API key, nếu bản n8n của bạn cho chọn: workflow (create, read, list, update, delete, activate, deactivate), execution (read, list), credential (list; riêng n8n thử thêm create, delete).

**Tự động sửa code và chạy test**

1. Trong Development Studio, kết nối thư mục dự án. Nếu Agent dùng model đám mây, cho phép gửi file của dự án đó.
2. Automation Studio → Tạo quy trình → mẫu **AI sửa code và chạy test**. Chọn dự án, sửa lệnh chuẩn bị và lệnh test, **Lưu**, **Chạy thử**, **Duyệt và bật tự động**.
3. Khởi động bằng một trong ba cách:
   - gõ yêu cầu ở khung **Giao việc**;
   - commit: bấm **Khi có commit, webhook** → **Tạo khoá**, lưu đoạn Git hook thành `.git/hooks/post-commit`. Commit được test trước; đạt thì dừng và không gọi AI;
   - webhook: dùng lệnh PowerShell có sẵn ở cùng chỗ đó.
4. Khi hiện **Chờ bạn duyệt**, bấm **Xem và duyệt thay đổi**, nhận từng file rồi **Ghi vào thư mục**. Quy trình không tự ghi, commit hay push.

Test chạy trong container Docker (Node.js 24, Python 3.13 hoặc .NET 9), không gắn thư mục nào của máy. Lệnh chuẩn bị chạy với code hiện có của bạn và có mạng. Mạng bị ngắt trước khi thay đổi của AI được đưa vào, nên AI thêm thư viện mới thì test sẽ không tìm thấy thư viện đó. File nhị phân, `.env` và file lớn hơn 300 KB không có trong container.

**Hai mẫu báo cáo doanh thu** vẫn dùng được nếu cần:

**Ví dụ 1, webhook, không cần tài khoản ngoài:** Tạo quy trình → mẫu **Tính doanh thu qua webhook** → **Chạy thử** → **Duyệt và bật tự động**. Bấm bước đầu của sơ đồ để chép địa chỉ, rồi gọi:

```powershell
$body = @{ reportDate = '2026-06-14'; orders = @(
  @{ status = 'paid'; amountVnd = 120000; paidAt = '2026-06-14T09:00:00+07:00' },
  @{ status = 'paid'; amountVnd = 230000; paidAt = '2026-06-14T18:30:00+07:00' },
  @{ status = 'cancelled'; amountVnd = 500000; paidAt = $null },
  @{ status = 'paid'; amountVnd = 99000; paidAt = '2026-06-15T00:00:00+07:00' }) } | ConvertTo-Json
Invoke-RestMethod -Method Post -ContentType 'application/json' -Body $body -Uri '<địa chỉ webhook>'
# date 2026-06-14, count 2, totalVnd 350000, currency VND
```

**Ví dụ 2, báo cáo hằng ngày qua Telegram:** trong n8n thật, tạo thông tin xác thực **Telegram API** và **Header Auth** (khoá của API đơn hàng). Tại Automation Studio bấm **Kết nối** để đăng ký nguồn đơn và nhóm nhận tin. Tạo quy trình từ mẫu **Doanh thu hôm qua** hoặc bằng mô tả, chọn hai kết nối, chạy thử rồi duyệt. Chưa có kết nối thì vẫn chạy thử được với dữ liệu mẫu.

**Vận hành**

- `pnpm automation:down` dừng n8n và giữ nguyên dữ liệu. Khi n8n dừng, lịch không chạy và lượt bị lỡ không được chạy bù.
- Sao lưu hai volume `tic-skills_n8n`, `tic-skills_n8n_preview` **cùng với** tệp `.env` ở thư mục gốc. Mất khoá thì không đọc lại được thông tin xác thực.
- Đổi API key: tạo khoá mới trong n8n, thay trong `apps/api/.env`, khởi động lại API, rồi xoá khoá cũ.

**Kiểm thử với n8n thật:** `pnpm test:automation` dựng bộ n8n riêng (cổng 5688 đến 5690, volume mới), chạy xong thì xoá, không đụng n8n của bạn. Mất khoảng năm phút vì phải chờ lịch chạy thật, và cần Internet để tải image cùng một gói npm nhỏ. Lỗi thường gặp và cách xử lý nằm trong [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#automation-studio).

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
| 01 | Core Platform & Skills Registry | Implemented — awaiting acceptance |
| 02 | GitHub Collection Engine | Present in workspace — outside this Phase 1 verification |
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
