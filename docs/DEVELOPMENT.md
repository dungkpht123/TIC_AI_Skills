# Chạy và phát triển

Cần Node.js 24, pnpm 11 và Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # rồi điền OWNER_PASSWORD và DEMO_PASSWORD
pnpm dev                                 # database, migration, seed, API và web
pnpm db:demo                             # tuỳ chọn: tạo một tài khoản cho mỗi vai trò
```

| Địa chỉ | Dịch vụ |
|---|---|
| http://localhost:5273 | Giao diện |
| http://127.0.0.1:3200/api/docs | Tài liệu API (chỉ ngoài production) |
| 127.0.0.1:5440 | PostgreSQL |

## Kiểm thử

```bash
pnpm test       # API: PostgreSQL thật, mỗi file test một database riêng
pnpm test:e2e   # trình duyệt, chạy trên bản build và database tic_skills_e2e
```

Hai bộ test gọi GitHub thật nên cần mạng. Không có token, GitHub cho 60 lượt gọi mỗi giờ; đặt `GITHUB_TOKEN` (chỉ quyền đọc) trong `apps/api/.env` nếu chạy nhiều lần. Đừng chạy hai bộ cùng lúc trên máy yếu.

Lần đầu trên máy mới, cài trình duyệt cho E2E: `pnpm --filter @tic-skills/web exec playwright install chromium`.

## Nơi cần sửa

| Muốn đổi | File |
|---|---|
| Vai trò nào làm được gì | `apps/api/src/common/access.ts` |
| Cổng phát hành và ngưỡng điểm | `apps/api/src/modules/skills/gates.ts`, và trigger `guard_skill_versions()` trong migration |
| Quy tắc quét tĩnh | `apps/api/src/modules/skills/inspector.ts` |
| Giới hạn và cấu trúc gói | `apps/api/src/modules/skills/content.ts` |
| Import từ GitHub, từ ZIP | `github.adapter.ts` và `zip.ts` trong `apps/api/src/modules/imports/` |

Migration đã chạy thì không sửa nữa; mọi thay đổi database là một migration mới.

## Development Studio

1. Chọn ít nhất một model:
   - **Claude:** đặt `ANTHROPIC_API_KEY` trong `apps/api/.env` rồi khởi động lại API.
   - **Ollama:** cài Ollama, chạy `ollama pull <model>` với model có hỗ trợ gọi công cụ (tools). Ở trang AI Sources, mở Ollama, thêm model với đúng ID mà `ollama list` hiển thị.
2. Đăng nhập bằng `owner` hoặc `agentadmin`, mở AI Sources: bật nguồn, bấm **Kiểm tra** ở model, rồi phân công model chính cho Agent.
3. Đăng nhập bằng tài khoản có vai trò Skill Author, Agent Admin hoặc Platform Owner, mở Development Studio bằng Chrome hoặc Edge và bấm **Kết nối thư mục**.

Test không gọi model trả phí: `test/model-server.ts` trả lời theo đúng giao thức của Claude và Ollama bằng kịch bản định sẵn.
