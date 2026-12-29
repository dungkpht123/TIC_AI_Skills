# Kế hoạch triển khai — TIC AI Skills Library

Phạm vi lần bàn giao này: **chỉ Phase 1**, cộng thêm cổng kiểm định (license, security, evaluation, approval) theo yêu cầu "hoàn thành Registry và cơ chế kiểm định trước, thu thập sau". Các quyết định được giải thích trong [DECISIONS.md](DECISIONS.md).

## 1. Kết quả khảo sát (Phase 0)

| Hạng mục | Thực tế |
|---|---|
| Repo TIC AI Product Studio | **Không tìm thấy** trên máy phát triển. Thư mục này chỉ có 23 file đặc tả, không có mã ứng dụng. |
| Kiến trúc, auth, dữ liệu sẵn có để tái sử dụng | Không có. Phase 1 dựng độc lập và ghi rõ điểm sẽ nối vào Studio (ADR-001, ADR-003). |
| File đặc tả gốc | Giữ nguyên nội dung, không sửa. |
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
| 10 | Test | Tích hợp qua HTTP với PostgreSQL thật, và E2E trên trình duyệt |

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

- Phase 2: GitHub connector, ZIP upload, object storage, hàng đợi Redis/BullMQ.
- Phase 3: phát hiện SPDX tự động, secret scanner chuyên dụng (Gitleaks), quy trình ngoại lệ hai người duyệt.
- Phase 4: chuẩn hoá tự động và so sánh khác biệt.
- Phase 5: đóng gói, deprecate, rollback, kênh cập nhật.
- Phase 6–7: chạy đánh giá trong sandbox; adapter cho Claude Code, Codex, Cursor.
- Phase 8–10: SSO, thông báo, RAG, phân tích sử dụng. CLI.

## 5. Điều kiện để sang Phase 2

1. Người phụ trách chạy hết danh sách kiểm tra trong [docs/PHASE1_REPORT.md](docs/PHASE1_REPORT.md) và chấp thuận.
2. Chốt các câu hỏi mở ở cuối `DECISIONS.md`.
3. Phase 2 bắt đầu với **một** nguồn và vài skill, chưa thu thập hàng loạt.
