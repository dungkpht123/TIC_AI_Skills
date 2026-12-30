# Báo cáo Phase 2

Ngày 30/12/2026. Trạng thái: **chờ nghiệm thu**. Phase 3 chưa bắt đầu.

## Kết quả kiểm thử

| Bộ test | Kết quả |
|---|---|
| API (`node --test test/*.test.ts`) | 56 đạt, 0 lỗi |
| Trình duyệt (`playwright test`) | 6 đạt, 0 lỗi khi chạy riêng |

Khi chạy hai bộ cùng lúc, một test trình duyệt từng hết giờ chờ ở bước đăng nhập. Chạy riêng thì đạt.

Test import gọi GitHub thật: lấy `skills/brand-guidelines` từ `anthropics/skills`, ghim commit, đi qua đủ các cổng và phát hành trong database test. File ZIP nguy hiểm được dựng từng byte.

## Đã có

- Tìm skill trong một repo GitHub, xem commit, chọn một skill và import đúng commit đó.
- Import file ZIP, tối đa 5 MB.
- Migration `20261230000000_import_notices`.
- Bộ quét tĩnh nhận thêm khoá của Google, Stripe, GitLab, npm và JWT; script được nhận ra theo phần mở rộng ở mọi thư mục.

## Đã chặn và có test

Đường dẫn thoát thư mục, đường dẫn tuyệt đối, symlink, submodule, file nhị phân, ZIP có mật khẩu, bom nén khai sai dung lượng, quá nhiều file, tên trùng khác hoa thường, commit chỉ có ở fork.

## Hạn chế

1. Chỉ repo GitHub công khai. Mỗi lần một skill.
2. Skill có font, ảnh, PDF hay file nén bị từ chối. Trong `anthropics/skills` có `canvas-design`, `theme-factory` và `web-artifacts-builder`.
3. Commit phải nằm trên nhánh mặc định khi nhập bằng SHA.
4. Quét tĩnh vẫn là regex. Chưa có Gitleaks hay phát hiện SPDX (Phase 3).
5. Chưa tạo SBOM. Lệnh cài gói phụ thuộc chỉ được cảnh báo.
6. Các hạn chế khác trong `PHASE1_REPORT.md` vẫn còn.

## Danh sách kiểm tra để nghiệm thu

- [ ] `admin`: Import Center, chọn Anthropic Skills, tìm skill, import `skills/mcp-builder`. Thấy commit SHA.
- [ ] Import lại đúng skill đó. Bị từ chối vì trùng nội dung.
- [ ] Import `skills/web-artifacts-builder`. Bị từ chối vì có file nhị phân.
- [ ] Import `skills/doc-coauthoring`. Có ghi chú không tìm thấy license; License Reviewer không chấp thuận được.
- [ ] Tải lên một file ZIP. Cổng Nguồn gốc luôn chưa đạt.
- [ ] Duyệt trọn một skill thật và ghi lại thời gian.
