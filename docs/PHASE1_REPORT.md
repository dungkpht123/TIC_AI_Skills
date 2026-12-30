# Báo cáo Phase 1

Ngày 29/12/2026. Trạng thái: **chờ nghiệm thu**. Phase 2 chưa bắt đầu.

## Kết quả kiểm thử

| Lệnh | Kết quả |
|---|---|
| `node --test test/*.test.ts` (trong `apps/api`) | 47 đạt, 0 lỗi, 0 bỏ qua |
| `playwright test` (trong `apps/web`) | 5 đạt, 0 lỗi |
| `vue-tsc --noEmit`, `nest build`, `vite build` | Không lỗi |
| `prisma migrate diff` | Database khớp schema |
| `pnpm audit --prod` | 2 cảnh báo high, xem phần Hạn chế |

Test API chạy qua HTTP với PostgreSQL thật. Nội dung của Mock Import Adapter là dữ liệu tổng hợp theo yêu cầu.

## Đã có

- Skills Registry, Source Registry (13 nguồn seed, chỉ metadata), Catalog, gửi Skill nội bộ, Review Queue, Import Center (mock), Audit Logs, tài khoản và nhóm.
- AI Sources & Models: 9 nguồn, 22 model, 5 Agent. Tất cả tắt và chưa phân công khi khởi tạo.
- Hai migration: `20261229000000_phase1_foundation`, `20261229120000_ai_models`.

## Kiểm soát bảo mật đã có test

- Thiếu một trong các cổng license, security, evaluation, approval thì không phát hành được, kể cả khi ghi thẳng vào database.
- Tác giả không tự duyệt được; một người không giữ cả quyết định license lẫn security.
- Nội dung đã gửi duyệt, các đánh giá và audit log không sửa hay xoá được.
- Đường dẫn nguy hiểm bị từ chối; nội dung skill chỉ hiển thị dạng văn bản. Không có đoạn mã nào chạy script của skill.
- Mật khẩu, nội dung skill và bí mật không lọt vào audit log.

## Hạn chế

1. Chưa tích hợp TIC AI Product Studio vì chưa có repo.
2. Quét tĩnh chỉ dùng regex, có thể bỏ sót. Người duyệt vẫn phải đọc toàn bộ file.
3. Đánh giá chất lượng là chấm tay. Tương thích với Claude Code, Codex, Cursor chưa kiểm thử.
4. Platform Owner vẫn có thể lập tài khoản phụ để lách phân tách trách nhiệm. Audit log ghi lại nhưng không ngăn được.
5. Hai cảnh báo từ `pnpm audit` (`effect`, `mysql2`) đi theo Prisma CLI, dùng khi chạy migration. API không dùng MySQL. Cần cập nhật khi Prisma phát hành bản vá.
6. Thư viện `pg` in cảnh báo deprecation khi chạy. Hiện vô hại, cần xem lại trước khi lên `pg` 9.
7. Chưa có cấu hình triển khai production (HTTPS, sao lưu, mật khẩu database riêng). `docker-compose.yml` chỉ dành cho phát triển.

## Danh sách kiểm tra để nghiệm thu

Chạy `pnpm dev` và `pnpm db:demo`. Mật khẩu chung là `DEMO_PASSWORD` trong `apps/api/.env`. Dùng nhiều cửa sổ ẩn danh cho nhiều vai trò.

- [ ] `author`: gửi một Skill nội bộ, lưu nháp, gửi duyệt. Không thấy nút duyệt trên Skill của mình.
- [ ] `consumer`: chưa thấy Skill đó trong Catalog.
- [ ] `domain`: thử phê duyệt ngay. Bị từ chối, có nêu cổng còn thiếu.
- [ ] `license`, `security`, `evaluator`: mỗi người ghi một đánh giá.
- [ ] `domain` phê duyệt, `publisher` phát hành. `consumer` thấy Skill.
- [ ] `security`: thu hồi. `consumer` không còn thấy Skill.
- [ ] `admin`: import gói mock "prompt injection". Xem cảnh báo, xác nhận cổng Nguồn gốc luôn chưa đạt.
- [ ] `admin`: import gói "đường dẫn thoát thư mục". Bị từ chối, không tạo candidate.
- [ ] `agentadmin`: bật hai nguồn AI, phân công model cho một Agent.
- [ ] `auditor`: thấy đủ các bước trên trong Audit Logs.
- [ ] Trả lời các câu hỏi mở trong `DECISIONS.md`.
