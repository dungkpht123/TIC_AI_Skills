# Kế hoạch triển khai — TIC AI Skills Library

Trạng thái ngày 30/12/2026: Phase 1 và Phase 2 đã triển khai, chờ nghiệm thu. Phase 1 gồm cả cổng kiểm định (license, security, evaluation, approval) theo yêu cầu "hoàn thành Registry và cơ chế kiểm định trước, thu thập sau". Các quyết định được giải thích trong [DECISIONS.md](DECISIONS.md).

## 1. Kết quả khảo sát (Phase 0)

| Hạng mục | Thực tế |
|---|---|
| Repo TIC AI Product Studio | **Không tìm thấy** trên máy phát triển. Thư mục này chỉ có 23 file đặc tả, không có mã ứng dụng. |
| Kiến trúc, auth, dữ liệu sẵn có để tái sử dụng | Không có. Phase 1 dựng độc lập và ghi rõ điểm sẽ nối vào Studio (ADR-001, ADR-003). |
| File đặc tả gốc | Không sửa. `README.md` được người phụ trách viết lại trong lúc triển khai và giữ nguyên bản đó. |
| Định dạng chính thức và khả năng của Claude Code, Codex, Cursor | **Chưa xác minh.** Chỉ cần khi viết adapter (Phase 7). Hệ thống không tuyên bố tương thích với agent nào. |

## 2. Phạm vi Phase 1

| # | Hạng mục | Tiêu chí nghiệm thu |
|---|---|---|
| 1 | Cơ sở dữ liệu | Migration chạy từ database trống; seed chạy lại không tạo trùng, không ghi đè sửa đổi |
| 2 | Đăng nhập và RBAC | API từ chối mặc định; mọi route có kiểm tra quyền ở server |
| 3 | Source Registry | Thêm, sửa, tìm, lọc, ghi nhận xác minh; seed từ `catalog/seed-sources.json`, chỉ metadata |
| 4 | Skills Registry | Skill, version, file, digest; nội dung bất biến sau khi gửi duyệt |
| 5 | Catalog UI | Tìm và lọc; trang chi tiết; file hiển thị dạng văn bản trơ |
| 6 | Gửi Skill nội bộ | Soạn nháp, kiểm tra định dạng, gửi duyệt, tạo version mới |
| 7 | Mock Import Adapter | Chạy đủ luồng cách ly mà không dùng mạng; không thể phát hành kết quả mock |
| 8 | Hàng đợi duyệt và cổng phát hành | Thiếu bất kỳ cổng nào thì không phát hành được, kể cả khi ghi thẳng vào database |
| 9 | Audit log | Chỉ ghi thêm; không chứa nội dung skill hay bí mật |
| 10 | AI Sources & Models (bổ sung theo yêu cầu 29/12/2026) | Bật/tắt nguồn và model, phân công cho Agent; không hiển thị số liệu chưa đo được |
| 11 | Test | Tích hợp qua HTTP với PostgreSQL thật, và E2E trên trình duyệt |

## 3. Vòng đời version

```text
Nội bộ:  draft ───────┐
                      ├─ submit ─> review ── approve ─> approved ── publish ─> published ── revoke ─> revoked
Import:  quarantined ─┘              │  ▲                  │
                                     │  └─ có review mới ──┤
                                     └──── reject ─────────┴─> rejected
```

Cổng phát hành (tất cả đều bắt buộc, không có cơ chế ngoại lệ trong Phase 1):

| Cổng | Đạt khi | Vai trò |
|---|---|---|
| Provenance | Nội bộ: có tác giả và digest. Bên thứ ba: URL, commit SHA 40 ký tự, đường dẫn, digest | Hệ thống |
| Format | `SKILL.md` và metadata hợp lệ | Hệ thống |
| License | Được phép dùng nội bộ, có căn cứ và lý do | License Reviewer |
| Security | `pass` hoặc `pass_with_conditions`; mọi cảnh báo high/critical đã được giải trình | Security Reviewer |
| Evaluation | Đạt ngưỡng trong `docs/EVALUATION.md`, có bằng chứng | Evaluator |
| Approval | Được duyệt sau review gần nhất | Domain Reviewer |

## 4. Ngoài phạm vi (chưa làm)

- Hàng đợi Redis/BullMQ và object storage: lùi lại, xem ADR-002.
- Phase 3: phát hiện SPDX tự động, secret scanner chuyên dụng (Gitleaks), quy trình ngoại lệ hai người duyệt.
- Phase 4: chuẩn hoá tự động và so sánh khác biệt.
- Phase 5: đóng gói, deprecate, rollback, kênh cập nhật.
- Phase 6–7: chạy đánh giá trong sandbox; adapter cho Claude Code, Codex, Cursor.
- Phase 8–10: SSO, thông báo, RAG, phân tích sử dụng. CLI.

## 5. Phase 2 — Import vào vùng cách ly

| Tiêu chí trong đặc tả | Trạng thái |
|---|---|
| Candidate vào vùng cách ly | Đạt, từ GitHub và ZIP |
| Lưu đúng nguồn gốc và digest | Đạt với GitHub. ZIP không có commit nên không phát hành được |
| Từ chối gói không an toàn | Đạt |
| Xem file dạng văn bản trơ | Đạt |

Chi tiết và danh sách kiểm tra: [docs/PHASE2_REPORT.md](docs/PHASE2_REPORT.md).

## 6. Trước khi thu thập hàng loạt

1. Người thật duyệt trọn vẹn 3 đến 5 skill để đo thời gian và chỉnh quy tắc quét.
2. Phân công người cho từng vai trò duyệt.
3. Làm Phase 3 (Gitleaks, phát hiện SPDX) để giảm việc tay cho người duyệt.
4. Khi đó mới thêm hàng đợi và import nhiều skill một lượt.

## 7. Development Studio, phần đầu

Đối chiếu với tám chức năng trong [đặc tả Studio](docs/CLAUDE_CODE_DEVELOPMENT_STUDIO.md):

| Chức năng | Trạng thái |
|---|---|
| 3.1 Mở dự án | Thư mục trên máy: xong. ZIP và Git: chưa làm |
| 3.2 Phân tích dự án | Hỏi Architect Agent. Chưa có sơ đồ hay chỉ mục |
| 3.3 Giao việc | Xong phần giao việc và nhớ 5 yêu cầu trước. Chưa đính kèm file |
| 3.4 Nhiều Agent | Năm Agent, mỗi lượt một Agent. Chưa chạy song song |
| 3.5 Theo dõi thay đổi | Tiến độ, diff, duyệt và hoàn tác theo file. Chưa duyệt theo đoạn, chưa sửa tay |
| 3.6 Chen ngang | Dừng và chặn kết quả muộn. Chưa có đổi kế hoạch giữa chừng |
| 3.7 Chạy kiểm thử | Chưa làm. AI không chạy được lệnh nào |
| 3.8 Commit và triển khai | Chưa làm. Ghi về thư mục rồi dùng Git như bình thường |

Chưa kiểm chứng với model thật: máy phát triển chưa có khoá Claude và chưa cài Ollama.

## 8. Automation Studio với n8n

Theo [đặc tả Automation](docs/CLAUDE_CODE_N8N_AUTOMATION.md), quyết định ở ADR-017 đến ADR-019. Migration: `20261230150000_automation`, chỉ thêm bảng mới.

| Mốc | Trạng thái |
|---|---|
| 1. Kết nối | Xong. `pnpm dev` vẫn chạy khi chưa bật automation |
| 2. Tạo và xem trước | Xong với mẫu, biểu mẫu và model giả. **Chưa chạy với model thật** |
| 3. Thử và bật | Xong trên n8n 2.49.9 thật: webhook, lịch, nguồn HTTP và đích Telegram đều dùng máy nhận giả trong mạng kiểm thử |
| 4. Vận hành | Xong: phân quyền, mất kết nối, gửi trùng, tạm dừng, khởi động lại, tài liệu |

| Mục nghiệm thu | Bằng chứng (trong `apps/api/test/`) |
|---|---|
| Ma trận quyền, chéo tài khoản, sai phiên bản | `access.test.ts`, `automation.test.ts` |
| Đầu vào thiếu hoặc nguy hiểm, model tắt | `automation-plan.test.ts`, `automation.test.ts` |
| Tổng 350.000 VND, ngày trống, nửa đêm, nguồn lỗi, không sót bản thử | `automation/webhook.test.ts`, `automation/schedule.test.ts` |
| Chưa duyệt thì chưa có gì, bấm hai lần chỉ có một quy trình | `automation/webhook.test.ts` |
| Tự chạy theo lịch khi không có trình duyệt, tạm dừng thì không chạy nữa | `automation/schedule.test.ts` |
| Mất câu trả lời, sửa trực tiếp trong n8n, khởi động lại API và Docker | `automation/faults.test.ts`, `automation/restart.test.ts` |

**Quy trình code (ADR-020, ADR-021), hướng chính theo yêu cầu ngày 30/12/2026:** giao việc bằng nút, webhook hoặc commit → AI sửa → test trong container → sửa lại có giới hạn → chờ duyệt. Bằng chứng: `automation/code.test.ts` và `apps/web/e2e/automation.spec.ts`. Migration: `20261230170000_code_workflows`. Chưa làm: xếp hàng nhiều việc trên một dự án (việc đến khi dự án đang bận bị từ chối kèm lý do), môi trường ngoài Node.js, Python và .NET.

Chưa kiểm chứng: model thật (chưa có khoá Claude, chưa cài Ollama), Telegram thật, API đơn hàng thật, lệnh `pnpm automation:up` trên dự án đang dùng.
