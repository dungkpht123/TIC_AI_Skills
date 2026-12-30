# Giao việc cho Claude Code — Chạy AI từ ý tưởng hoặc tệp

> Để triển khai IDE nhiều Agent, hãy dùng [TIC AI Development Studio](CLAUDE_CODE_DEVELOPMENT_STUDIO.md) làm đặc tả chính. Với nhiệm vụ đó, chỉ tham khảo phần kết nối model trong tài liệu này.

Hãy triển khai tính năng này trong TIC AI Skills Library, từ giao diện Vue đến API NestJS và model thật. Đọc mã hiện tại trước khi sửa, giữ nguyên thay đổi đang làm của người khác. Hoàn thành cả mã nguồn, kiểm thử và hướng dẫn chạy trên Windows.

## Kết quả người dùng cần

Tại **Chạy AI**, người dùng chọn Agent, nhập một ý tưởng, chọn một tệp hoặc làm cả hai rồi bấm **Chạy**. Hiển thị model thực sự xử lý yêu cầu và kết quả tiếng Việt ngay trên trang.

| Đầu vào | Chế độ | Kết quả mong đợi |
|---|---|---|
| “Tôi muốn làm ứng dụng quản lý kho cho 3 cửa hàng. Hãy đề xuất MVP.” | Phân tích | Nêu mục tiêu, tính năng ưu tiên, các bước triển khai và câu hỏi còn thiếu. |
| Chỉ chọn `bien-ban.txt` | Phân tích | Tóm tắt tài liệu, liệt kê quyết định và việc cần làm. Đánh dấu thông tin còn thiếu, tránh tự điền. |
| “Tìm các việc của nhóm kho” kèm `bien-ban.txt` | Phân tích | Trả lời đúng yêu cầu dựa trên nội dung tệp. |
| Ý tưởng hoặc quy trình nội bộ trong `kiem-kho.md` | Soạn Skill | Xem trước `SKILL.md`, chuyển sang biểu mẫu tạo Skill để sửa rồi chủ động lưu nháp. |

**Lựa chọn cho phiên bản đầu** — dùng Ollama với model cục bộ. Claude Code là công cụ viết tính năng. Ứng dụng gọi model do quản trị viên phân công trong dự án. Giữ kết nối đám mây, PDF, DOCX, ảnh và OCR cho đợt mở rộng sau. Không chạy mã, cài gói hay thực hiện chỉ thị chứa trong tệp.

## Điểm nối trong repo

Đọc [đặc tả](../PROJECT_SPEC.md), [các quyết định kiến trúc](../DECISIONS.md) nhất là ADR-004, 005, 008, 010, [hướng dẫn phát triển](DEVELOPMENT.md) và [chính sách bảo mật](../policies/SECURITY_POLICY.md). Kiểm tra lại mã đang có vì phần import có thể đã thay đổi.

| Phần đang có | Công việc cần làm |
|---|---|
| [AI Sources & Models](../apps/web/src/pages/AiPage.vue) và [AiController](../apps/api/src/modules/ai.controller.ts) | Tái sử dụng nguồn, model, Agent, nút bật/tắt và phân công. Thêm cách sửa ID model hiện có qua `PATCH /ai/models/:id`. |
| [Schema Prisma](../apps/api/prisma/schema.prisma) và [danh mục ban đầu](../catalog/ai-providers.json) | Dùng `AiAgent.primaryModelId → AiModel.modelIdentifier → AiProvider`. Nguồn mặc định tắt, Agent chưa phân công. Tên hiển thị không đủ để gọi model. |
| [Phân quyền](../apps/api/src/common/access.ts), [audit](../apps/api/src/db/audit.ts) và [AppModule](../apps/api/src/app.module.ts) | Đăng ký controller, service, adapter bằng NestJS. Dùng guard, DTO, lỗi tiếng Việt và audit hiện có. |
| [Router](../apps/web/src/router.ts), [menu](../apps/web/src/App.vue) và [API client](../apps/web/src/lib/api.ts) | Thêm trang `/ai/chay` cạnh `/ai`. Client tự thêm `/api/v1`. Giữ nguyên đăng nhập bằng cookie. |
| [Biểu mẫu Skill](../apps/web/src/pages/SkillFormPage.vue) và [API tạo Skill](../apps/api/src/modules/skills/skills.controller.ts) | Chuyển nội dung xem trước sang `/skills/moi`. Dùng luồng lưu nháp hiện có. |

Giữ luồng nhập gói từ ZIP/GitHub độc lập. Người dùng chọn tệp để hỏi AI không phải đăng ký nguồn, tạo import job hay có quyền `import.create`.

## 1. Kết nối model

- Tạo giao diện adapter nhỏ cho thao tác kiểm tra model và sinh kết quả. Viết adapter giả phục vụ test trước, sau đó triển khai adapter Ollama thật. Chỉ cho phép dùng bản giả trong test. Khi kết nối lỗi, hiển thị lỗi và cách khắc phục.
- Bổ sung biến đề xuất `AI_RUN_ENABLED=false` vào [tệp cấu hình mẫu](../apps/api/.env.example) và đọc qua [config.ts](../apps/api/src/config.ts). Khi tắt, ứng dụng cũ vẫn khởi động, không cần cài Ollama. Không sửa `.env` của người dùng hay tự bật nguồn khi seed.
- Với bản chạy trên máy, chỉ gọi `http://127.0.0.1:11434` từ NestJS, từ chối chuyển hướng. Hướng dẫn đặt `OLLAMA_NO_CLOUD=1` cho **tiến trình Ollama** rồi khởi động lại theo [tài liệu Ollama](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Không dựa riêng vào nhãn “Nội bộ” trên giao diện để kết luận dữ liệu ở lại máy.
- Tại trang quản trị, cho phép `ai.manage` kiểm tra kết nối và chọn ID từ [GET /api/tags](https://docs.ollama.com/api/tags) qua API nội bộ. Chỉ dùng model đã cài và được xác nhận chạy cục bộ. Từ chối model cloud hoặc remote, không tự tải model.
- Trước **mỗi** lượt chạy, đọc lại Agent và model chính từ DB. Kiểm tra cờ tính năng, nguồn `ollama`, hosting `local`, trạng thái bật của nguồn và model, ID hợp lệ và có trên máy. Báo rõ nếu chưa phân công, thiếu ID, chưa cài model hay nguồn chưa được hỗ trợ. Không tự chuyển sang model dự phòng hoặc nhà cung cấp khác.
- Gọi [POST /api/chat](https://docs.ollama.com/api/chat) với `model` là ID đã kiểm tra, `messages` và `stream: false`. Tách chỉ dẫn hệ thống, yêu cầu người dùng và dữ liệu tệp. Không cấp công cụ, quyền đọc ổ đĩa, truy cập URL hay shell. Lấy kết quả từ `message.content`. Không trả phần suy luận nội bộ.
- Đặt hạn thời gian đề xuất 120 giây, giới hạn đầu ra và số lượt trên mỗi tài khoản. Hủy yêu cầu khi người dùng bấm Dừng hoặc mất kết nối. Không giữ transaction DB trong khi đợi model. Nếu vượt cửa sổ ngữ cảnh, báo người dùng rút gọn đầu vào. Tránh cắt tài liệu âm thầm.

## 2. API và giao diện

Thêm `ai.run` cho `platform_owner`, `agent_admin` và `skill_author` trong phiên bản đầu. Kiểm tra quyền ở server và ẩn thao tác tương ứng trên web. Giữ `ai.manage` cho cấu hình. Chế độ soạn Skill cần thêm `skill.author`, kể cả khi gọi API trực tiếp. Không cấp quyền tác giả tự động cho quản trị viên.

Đề xuất `POST /api/v1/ai/runs` trả kết quả trực tiếp trong cùng request. Ví dụ với cả hai đầu vào, thay `agentId` bằng ID lấy từ `GET /api/v1/ai/agents`.

```json
{
  "agentId": "00000000-0000-7000-8000-000000000001",
  "mode": "analyze",
  "idea": "Liệt kê việc của nhóm kho và thời hạn.",
  "file": {
    "name": "bien-ban.txt",
    "content": "Nhóm kho đối chiếu tồn trước thứ Sáu. Nhóm bán hàng cập nhật giá."
  }
}
```

- `mode` nhận `analyze` hoặc `skill_draft`. Cả `idea` và `file` đều có thể bỏ riêng. Bắt buộc có ít nhất một đầu vào chứa văn bản. Khi chỉ có tệp, dùng yêu cầu mặc định tương ứng với chế độ. Nếu có cả hai, ưu tiên yêu cầu người dùng và dùng tệp làm dữ liệu tham khảo.
- Trình duyệt cho chọn **một** tệp UTF-8 `.txt`, `.md`, `.csv` hoặc `.json`. Đọc bằng `TextDecoder` với `fatal: true`, hiển thị tên, kích thước, xem trước và nút bỏ tệp. Chỉ gửi JSON sau khi bấm **Chạy**. Không gửi đường dẫn máy, không dùng API import ZIP.
- Đề xuất giới hạn ý tưởng 4.000 ký tự, tệp 100.000 byte và tên tệp 200 ký tự. Kiểm tra ở cả hai phía, tính byte UTF-8 ở server. Từ chối tệp rỗng, ký tự NUL, dữ liệu nhị phân, tên có đường dẫn, định dạng khác và trường lạ. Dùng DTO lồng nhau theo [validation hiện tại](../apps/api/src/common/dto.ts). Không nhận URL, khóa, prompt hệ thống hoặc ID model tùy ý từ client.
- Trước khi gọi model, kiểm tra dấu hiệu bí mật ở cả hai đầu vào, tận dụng quy tắc trong [inspector.ts](../apps/api/src/modules/skills/inspector.ts). Chặn nếu phát hiện khóa hoặc token, yêu cầu xóa dữ liệu nhạy cảm. Tránh trích lại giá trị. Xem cả dữ liệu tệp và kết quả AI là nội dung chưa tin cậy.
- Phản hồi thành công có `mode`, `modelIdentifier`, `durationMs`, `usage` và một trong hai trường `answer` hoặc `draft`. Dùng số token do model báo, để `null` nếu thiếu. Hiển thị dưới dạng văn bản an toàn, cho sao chép. Không dùng `v-html`. Thay câu “chưa kết nối API” trên trang quản trị bằng trạng thái thực tế.
- Hiển thị đang chạy, dừng, thử lại, xóa dữ liệu và chặn bấm lặp. Phân biệt dữ liệu sai, thiếu quyền, model chưa sẵn sàng, quá hạn mức, timeout và phản hồi sai cấu trúc. Giữ đầu vào khi lỗi. Kiểm tra quyền trước khi gọi model, trả mã lỗi ổn định theo [ErrorFilter](../apps/api/src/common/errors.ts).
- Ghi audit cho lượt chạy thành công, thất bại và bị hủy. Chỉ ghi ID, chế độ, trạng thái, thời gian, số byte, số token và mã lỗi đã lọc. Không lưu ý tưởng, tên hay nội dung tệp, câu trả lời hoặc lỗi thô vào log, database, URL hay localStorage. Xóa dữ liệu tạm khi đăng xuất. Chỉ lưu nội dung Skill khi tác giả chủ động lưu.

## 3. Từ kết quả sang bản nháp Skill

1. Với `skill_draft`, yêu cầu [đầu ra theo JSON Schema](https://docs.ollama.com/capabilities/structured-outputs) gồm `slug`, `displayName`, `description`, `domain`, `tags` và `body`. Dùng lĩnh vực trong [catalog](../catalog/domains.json) và các tiêu đề của [mẫu SKILL.md](../templates/skill-template/SKILL.md). Server kiểm tra schema và tự tạo frontmatter YAML với `name` khớp slug và `description` đã kiểm tra.
2. Chỉ tạo một tệp xem trước `SKILL.md`. Gọi `validateSkill` trong [content.ts](../apps/api/src/modules/skills/content.ts) và `inspect`. Báo lỗi nếu cấu trúc sai, hiển thị cảnh báo để tác giả xem xét. Không tự đính kèm tệp đầu vào, sinh script, bịa nguồn hay cấp giấy phép.
3. Khi tác giả bấm **Mở trong biểu mẫu**, truyền bản xem trước qua bộ nhớ tạm của ứng dụng. Điền form sau khi tải xong template để tránh ghi đè. Người dùng tự chọn mức rủi ro và phạm vi hiển thị, sửa nội dung rồi bấm **Lưu bản nháp**. Chỉ lúc đó gọi `POST /api/v1/skills`. Không thay đổi luồng tạo thủ công, sửa nháp hoặc tạo version.
4. Model không tự gửi duyệt, phê duyệt hay phát hành. Giữ nguyên kiểm tra nguồn gốc, định dạng, license, security, evaluation và approval. Tài liệu bên thứ ba cần đi qua quy trình import phù hợp, không chuyển thành Skill nội bộ để bỏ qua kiểm định.

## 4. Kiểm thử và bàn giao

- [ ] Cập nhật [ma trận quyền API](../apps/api/test/access.test.ts) và thêm test cho các route mới. Kiểm tra 401, 403, quyền tạo nháp, cấu hình tắt, model bị tắt sau khi phân công, ID trống hoặc sai, model cloud và nguồn chưa hỗ trợ. Các yêu cầu bị chặn không được gửi nội dung sang model.
- [ ] Test server với adapter giả và HTTP giả lập Ollama. Bao phủ ba tổ hợp đầu vào, UTF-8 tiếng Việt, giới hạn byte, prompt injection trong tệp, dữ liệu nhạy cảm, timeout, hủy lệnh, JSON sai và kết quả rỗng. Xác nhận không rò nội dung vào audit hoặc log.
- [ ] Playwright kiểm tra chọn tệp thật từ fixture, chỉ chạy khi bấm nút, hiển thị kết quả, xử lý lỗi và chuyển sang biểu mẫu. Xác nhận xem trước chưa tạo bản ghi, lưu một lần chỉ tạo một bản nháp và không tự gửi duyệt.
- [ ] Chạy các lệnh sau ở thư mục gốc và ghi kết quả thực tế. Test tự động chạy độc lập với việc máy có cài Ollama hay không.

```powershell
pnpm build
pnpm test
pnpm test:e2e
```

**Thử với model thật** sau khi triển khai trên môi trường phát triển có Ollama và model cục bộ.

1. Bật chế độ cục bộ cho Ollama, kiểm tra ID bằng `ollama list`. Đặt `AI_RUN_ENABLED=true` trong môi trường của API, mở Docker Desktop và chạy `pnpm dev`.
2. Tại [AI Sources](http://localhost:5273/ai), dùng tài khoản có `ai.manage` để bật Ollama, nhập hoặc chọn ID khớp máy, bật model và gán làm model chính cho Architect Agent.
3. Mở [Chạy AI](http://localhost:5273/ai/chay). Thử ý tưởng quản lý kho, sau đó chỉ tải `bien-ban.txt` với nội dung trong ví dụ. Cuối cùng dùng cả hai đầu vào như JSON mẫu. Kết quả lần cuối phải nêu việc đối chiếu tồn trước thứ Sáu, loại việc cập nhật giá.
4. Dùng tài khoản `skill_author` thử soạn Skill từ quy trình nội bộ, sửa và lưu nháp. Kiểm tra version vẫn ở trạng thái `draft`.
5. Nếu thiếu Ollama hoặc model, ghi **chưa kiểm chứng với model thật** kèm nguyên nhân. Báo riêng kết quả test mô phỏng. Không tự tải model lớn hay gửi tài liệu thật ra ngoài.

Cập nhật [hướng dẫn phát triển](DEVELOPMENT.md) và bổ sung quyết định mới cho ADR-010. Nếu cần thay đổi DB, tạo migration mới. Khi bàn giao, liệt kê tệp đã sửa, biến môi trường, cách chạy, kết quả test và giới hạn còn lại. Để tích hợp nhà cung cấp đám mây về sau, cần giải quyết quản lý khóa, đồng ý gửi dữ liệu, đo mức sử dụng và ngân sách theo ADR-010.
