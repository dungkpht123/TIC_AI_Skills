# Quyết định kiến trúc (ADR)

Trạng thái "Đề xuất" nghĩa là đã triển khai trong Phase 1 và chờ người phụ trách chấp thuận.

## ADR-001 — Dựng độc lập trong thư mục này
**Trạng thái:** Đề xuất
**Bối cảnh:** Đặc tả yêu cầu tích hợp vào TIC AI Product Studio, nhưng repo đó không có trên máy phát triển.
**Quyết định:** Monorepo pnpm riêng: `apps/api` (NestJS, Prisma, PostgreSQL) và `apps/web` (Vue 3). Cổng 5440/3200/5273 và Docker Compose project riêng, không đụng dịch vụ khác.
**Hệ quả:** Khi có repo Studio, chuyển hai thư mục `apps/` vào và thay phần đăng nhập (ADR-003). Chưa tạo các gói `packages/*` trong đặc tả vì Phase 1 chưa có nơi thứ hai dùng chung.

## ADR-002 — Chưa dùng Redis/BullMQ và object storage
**Trạng thái:** Đề xuất
**Quyết định:** Mock import chạy ngay trong request. File văn bản lưu trong PostgreSQL, giới hạn 50 file, 100 KB mỗi file, 1 MB mỗi version.
**Lý do:** Không có tác vụ dài hay file nhị phân trong Phase 1. Lưu cùng database giúp digest, file và trạng thái luôn nằm trong một transaction.
**Hệ quả:** Phase 2 thêm hàng đợi và storage. Endpoint `POST /imports/:id/cancel` cũng lùi sang Phase 2 vì chưa có gì để huỷ.

## ADR-003 — Phiên đăng nhập lưu ở server
**Trạng thái:** Đề xuất
**Quyết định:** Mật khẩu băm Argon2id. Token phiên ngẫu nhiên nằm trong cookie `HttpOnly; SameSite=Strict`; database chỉ giữ SHA-256 của token.
**Lý do:** Khoá tài khoản hoặc đổi vai trò có hiệu lực ngay ở request kế tiếp, điều JWT không làm được nếu không có danh sách thu hồi.
**Điểm nối với Studio/SSO:** chỉ `AuthGuard` biết phiên được tạo thế nào; phần còn lại chỉ dùng `{ id, roles, teamId }`.

## ADR-004 — Từ chối mặc định, phân tách trách nhiệm ở server
**Trạng thái:** Đề xuất
**Quyết định:**
- Route không khai báo quyền thì bị từ chối.
- Người tạo hoặc import một version không được review, duyệt, từ chối hay phát hành chính version đó, dù có đủ vai trò.
- Một người không thể vừa quyết định license vừa quyết định security cho cùng version.
- Platform Owner không tự động có quyền review hay phát hành, và không tự đổi vai trò của mình.
- Tài khoản mới phải đổi mật khẩu tạm trước khi làm việc khác.
**Rủi ro còn lại:** Platform Owner vẫn có thể lập tài khoản phụ. Audit log ghi lại việc này; SSO ở Phase 8 mới ngăn được.

## ADR-005 — Cổng phát hành được kiểm tra hai lần
**Trạng thái:** Đề xuất
**Quyết định:** API kiểm tra mọi cổng khi duyệt và khi phát hành, có khoá dòng. PostgreSQL trigger kiểm tra lại license, security, evaluation, approval khi version chuyển sang `published`. Trigger cũng chặn sửa nội dung sau khi gửi duyệt, và chặn sửa/xoá review cùng audit log. API kết nối bằng tài khoản không sở hữu bảng nên không tắt được trigger.
**Hệ quả:** Có review mới sau khi đã duyệt thì version quay về `review` và phải duyệt lại.

## ADR-006 — Giữ cổng Evaluation, thực hiện thủ công
**Trạng thái:** Đề xuất, **cần xác nhận**
**Bối cảnh:** Yêu cầu giao việc nêu ba cổng: license, security, approval. `docs/GOVERNANCE.md` còn bắt buộc điểm đánh giá đạt ngưỡng, trong khi Evaluation Lab thuộc Phase 6.
**Quyết định:** Không nới policy. Evaluator chấm tay 9 tiêu chí (0–5), xác nhận các ca an toàn bắt buộc và ghi bằng chứng. Bản ghi luôn mang nhãn `manual`.
**Phương án khác:** Bỏ cổng này đến Phase 6. Dễ hơn, nhưng sẽ có skill được phát hành trái với governance đã viết.

## ADR-007 — Kết quả mock không bao giờ phát hành được
**Trạng thái:** Đề xuất
**Quyết định:** Mock adapter trả về nội dung tổng hợp có ghi rõ là mock, và `commitSha = null`. Nó không bịa SHA, kể cả khi người dùng nhập ref dạng SHA. Vì vậy cổng Provenance luôn chưa đạt.
**Hệ quả:** Có thể tập dượt review với candidate mock, nhưng không thể duyệt hay phát hành.

## ADR-008 — Quét tĩnh chỉ là tín hiệu
**Trạng thái:** Đề xuất
**Quyết định:** Bộ quy tắc regex nhỏ tìm prompt injection, lệnh phá huỷ, tải-rồi-chạy, bí mật, payload mã hoá, ký tự ẩn. Kết quả không tự cho qua hay đánh trượt. Người duyệt phải giải trình từng cảnh báo high/critical mới chọn được kết quả đạt.
**Giới hạn:** Không thay thế Gitleaks, Semgrep hay người đọc. "Không có cảnh báo" không có nghĩa là an toàn.

## ADR-009 — Mô hình dữ liệu khác đặc tả ở đâu
**Trạng thái:** Đề xuất
- `lifecycle_state` nằm ở `skill_versions`, không ở `skills`, vì một skill có thể vừa có bản đã phát hành vừa có bản đang duyệt. `skills.current_version_id` trỏ tới bản đại diện: bản phát hành mới nhất, nếu không có thì bản mới nhất.
- `skill_files.content` lưu văn bản (ADR-002).
- Chưa tạo `distributions` và `skill_feedback` vì chưa có tính năng nào ghi vào.
- Version dùng dạng `MAJOR.MINOR.PATCH`, chưa hỗ trợ hậu tố pre-release.
- `canonical_digest` là SHA-256 của danh sách đường dẫn, kích thước và SHA-256 từng file. Metadata tại thời điểm gửi duyệt được lưu riêng trong `metadata_json` và cũng bất biến.

## Điểm không khớp trong bộ đặc tả (chưa sửa file gốc)

1. `templates/skill-template/metadata.json` và `examples/sample-skill/metadata.json` để `null` ở `source.url`, `repository`, `path`, `commitSha`, `digest`, trong khi `schemas/skill-metadata.schema.json` chỉ nhận chuỗi. `scripts/validate_skill.py` không phát hiện vì chỉ kiểm tra khoá bắt buộc. Hệ thống bỏ trường trống thay vì ghi `null`.
2. `catalog/seed-sources.json` có trường `notes`, còn `schemas/source.schema.json` cấm trường lạ. Seed chấp nhận `notes`.
3. `docs/SOURCE_CATALOG.md` liệt kê ba nguồn không có trong file seed: `microsoft/skills`, `thirtysix/awesome-agent-skills`, `seb1n/awesome-ai-agent-skills`. Chưa tự thêm.
4. Thang điểm khác nhau: `PROJECT_SPEC.md` dùng 0–100, `docs/EVALUATION.md` dùng 0–5. Phase 1 dùng 0–5 vì tài liệu này có đủ rubric và ngưỡng.

## Câu hỏi mở

1. Repo TIC AI Product Studio nằm ở đâu, dùng cơ chế đăng nhập nào?
2. Có giữ cổng Evaluation thủ công (ADR-006) không?
3. Ai giữ vai trò License Reviewer và Security Reviewer? Cần ít nhất hai người khác nhau, và khác tác giả.
4. Giấy phép nội bộ chuẩn của TIC cho skill tự viết là gì, để License Reviewer có căn cứ trích dẫn?
