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

## Làm một mình

Đặt `SOLO_ADMIN=true` trong `apps/api/.env` rồi khởi động lại API: tài khoản `admin` làm được mọi bước, kể cả duyệt skill do mình import (ADR-022). Chỉ cần Gửi duyệt, Phê duyệt, Phát hành: đánh giá nào chưa có thì phê duyệt của admin thay thế, và được ghi rõ là duyệt thẳng. Không dùng được ở production.

## Kiểm thử

```bash
pnpm test       # API: PostgreSQL thật, mỗi file test một database riêng
pnpm test:e2e   # trình duyệt, chạy trên bản build và database tic_skills_e2e
pnpm test:automation   # n8n thật trong container riêng, khoảng năm phút; cần cổng 5688 đến 5691 trống
```

Test dùng bản build riêng `apps/api/dist-test`, nên có thể để `pnpm dev` chạy cùng lúc.

Hai bộ test gọi GitHub thật nên cần mạng. Không có token, GitHub cho 60 lượt gọi mỗi giờ; đặt `GITHUB_TOKEN` (chỉ quyền đọc) trong `apps/api/.env` nếu chạy nhiều lần. Đừng chạy hai bộ cùng lúc trên máy yếu.

Lần đầu trên máy mới, cài trình duyệt cho E2E: `pnpm --filter @tic-skills/web exec playwright install chromium`.

## Nơi cần sửa

| Muốn đổi | File |
|---|---|
| Vai trò nào làm được gì | `apps/api/src/common/access.ts` |
| Cổng phát hành và ngưỡng điểm | `apps/api/src/modules/skills/gates.ts`, và trigger `guard_skill_versions()` trong migration |
| Quy tắc quét tĩnh | `apps/api/src/modules/skills/inspector.ts` |
| Giới hạn và cấu trúc gói | `apps/api/src/modules/skills/content.ts` |
| Các bước của Automation, bản dịch sang n8n, dữ liệu mẫu | `plan.ts`, `compiler.ts`, `samples.ts` trong `apps/api/src/modules/automation/`. Đổi bản dịch thì tăng `COMPILER` |
| Import từ GitHub, từ ZIP | `github.adapter.ts` và `zip.ts` trong `apps/api/src/modules/imports/` |

Migration đã chạy thì không sửa nữa; mọi thay đổi database là một migration mới.

## Development Studio

1. Chọn ít nhất một model:
   - **Claude:** đặt `ANTHROPIC_API_KEY` trong `apps/api/.env` rồi khởi động lại API.
   - **Ollama qua Docker** — chạy `pnpm ollama:setup` sau khi khởi tạo DB. Xem [hướng dẫn Ollama](../README.md#ollama-trên-docker-tuỳ-chọn).
   - **Ollama cài trực tiếp** — chạy `ollama pull <model>` với model có hỗ trợ gọi công cụ (tools). Ở trang AI Sources, mở Ollama, thêm model với đúng ID mà `ollama list` hiển thị.
2. Đăng nhập bằng `owner` hoặc `agentadmin`, mở AI Sources: bật nguồn, mở chi tiết nhà cung cấp, bấm **Sửa ID** để điền hoặc cập nhật ID của model đã có; ID Ollama phải khớp với `ollama list`. Bấm **Kiểm tra** ở model được hỗ trợ, rồi phân công model chính cho Agent.
3. Đăng nhập bằng tài khoản có vai trò Skill Author, Agent Admin hoặc Platform Owner, mở Development Studio bằng Chrome hoặc Edge và bấm **Kết nối thư mục**.

Công tắc **Tự động duyệt** nằm trên ô nhập yêu cầu. Khi bật, từng file AI sinh ra được nhận ngay trong lúc chạy và ghi vào thư mục nếu trang đang mở và trình duyệt đã được phép ghi; tắt thì duyệt từng file như cũ. Với `SOLO_ADMIN=true`, công tắc bật sẵn cho admin (ADR-025).

Development Studio hiện gọi được Claude và Ollama. OpenAI/GPT-5 có thể lưu model ID trong danh mục, nhưng chưa thể chạy trong Studio cho đến khi có adapter OpenAI.

Test không gọi model trả phí: `test/model-server.ts` trả lời theo đúng giao thức của Claude và Ollama bằng kịch bản định sẵn.

## Automation Studio

Cấu hình lần đầu và hai ví dụ nằm trong [README](../README.md). Mã nguồn ở `apps/api/src/modules/automation/`:

| File | Việc |
|---|---|
| `plan.ts` | Danh mục bước, kiểm tra kế hoạch, lịch chạy tiếp theo |
| `compiler.ts` | Dịch kế hoạch sang n8n (bản thật, bản thử, bản tải về) và tính dấu vân tay |
| `n8n.client.ts` | Public API của n8n 2.49.9. Phân biệt "không kết nối được" với "đã gửi nhưng chưa rõ kết quả" |
| `designer.service.ts` | Nhờ model soạn kế hoạch |
| `tester.service.ts` | Chạy thử trên n8n-preview và dọn dẹp |
| `code-compiler.ts` | Dịch quy trình code: vòng lặp sửa và test |
| `code-runs.service.ts` | Làm từng bước khi n8n yêu cầu, kiểm tra lại thứ tự và giới hạn |
| `checks.service.ts` | Container chạy test |
| `publisher.service.ts` | Nơi duy nhất ghi vào n8n thật: duyệt, tạm dừng, bật lại, đối chiếu, đồng bộ lịch sử |

Hành vi của n8n 2.49.9 mà mã dựa vào, đã thử trên bản thật. Kiểm tra lại khi nâng phiên bản:

- `PUT` lên workflow đang bật sẽ công bố ngay.
- `publish` và `unpublish` trả lời trước khi webhook thật sự mở hoặc đóng. `DELETE` trả 409 trong lúc đó.
- Gọi `GET` vào webhook chỉ nhận `POST` cho biết webhook đã đăng ký hay chưa mà không chạy gì.
- Lúc khởi động, `/healthz` đã đạt nhưng API còn trả trang "n8n is starting up" với mã 200, rồi trang 404 dạng HTML.
- n8n thay tên thông tin xác thực bằng tên của nó, và tự thêm `webhookId` cho node Telegram nếu thiếu.

| Triệu chứng | Cách xử lý |
|---|---|
| Container n8n dừng ngay, log ghi `Run: pnpm automation:init` | Thiếu khoá mã hoá trong `.env` ở thư mục gốc. Chạy lệnh đó. Nếu volume đã có dữ liệu, dùng lại khoá cũ |
| "API key sai, hết hạn hoặc thiếu quyền" | Tạo khoá mới. Hai n8n cần hai khoá khác nhau |
| "n8n-preview cho phép gọi mạng" | `N8N_PREVIEW_BASE_URL` đang trỏ nhầm sang n8n thật, hoặc Compose đã bị sửa |
| "Quy trình đã bị sửa trực tiếp trong n8n" | Khôi phục nội dung trong n8n, hoặc xoá workflow đó trong n8n rồi duyệt lại |
| "n8n không làm tiếp" | n8n không gọi được API. API phải chạy trên máy này; đổi địa chỉ bằng `AUTOMATION_API_URL` nếu không dùng Docker Desktop |
| "Không tạo được container để chạy test" | Mở Docker Desktop. Lần đầu cần mạng để tải image |
| "Cần đối chiếu" | Mở lại n8n. TIC AI tự đối chiếu theo chu kỳ 30 giây (`AUTOMATION_SYNC_SECONDS`) |

Lịch sử trong TIC AI giữ 30 ngày. n8n giữ dữ liệu lượt chạy 7 ngày, n8n thử giữ 1 ngày (`EXECUTIONS_DATA_MAX_AGE` trong `docker-compose.yml`).
