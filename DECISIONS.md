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
**Cập nhật Phase 2:** vẫn chưa cần. Import một skill từ GitHub mất vài giây và có giới hạn thời gian, nên chạy trong request. Gói import có giới hạn riêng: 150 file, 500 KB mỗi file, 4 MB mỗi gói.
**Khi nào thêm:** import nhiều skill một lượt, hoặc cần giữ file nhị phân. Endpoint `POST /imports/:id/cancel` chỉ có nghĩa từ lúc đó.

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

## ADR-010 — AI Sources & Models chỉ là danh mục được phép dùng
**Trạng thái:** Đề xuất
**Bối cảnh:** Người phụ trách yêu cầu thêm màn hình quản lý nhiều nguồn AI theo ảnh mẫu, gồm cả API key, chi phí và độ ổn định.
**Quyết định:** Lưu nguồn, model và phân công Agent trong database; mọi nguồn khởi đầu ở trạng thái tắt, Agent chưa được phân công. Không có chỗ nhập API key. Chi phí và độ ổn định ghi "Chưa có dữ liệu".
**Lý do:** Chưa có thành phần nào gọi nhà cung cấp, nên giữ khoá lúc này chỉ thêm rủi ro, còn mọi con số chi phí sẽ là bịa.
**Cần làm trước khi nối API thật:** kho bí mật (KMS/Vault hoặc mã hoá có quản lý khoá), đo lượng dùng, hạn mức chi phí.
**Lưu ý:** Tên model của các hãng ngoài Anthropic lấy từ ảnh mẫu, chưa đối chiếu tài liệu hãng nên chưa có model ID.

## ADR-011 — Import từ GitHub qua API, không clone và không tải ZIP của repo
**Trạng thái:** Đề xuất
**Quyết định:** Lấy commit SHA và cây thư mục từ `api.github.com`, rồi tải từng file từ `raw.githubusercontent.com` theo đúng SHA. Chỉ hai máy chủ này, không theo chuyển hướng.
- Symlink, submodule và file quá lớn bị loại từ cây thư mục, trước khi tải.
- Mỗi file được đối chiếu với mã blob của git, nên nội dung chắc chắn thuộc commit đó.
- Khi người dùng nhập SHA, commit phải nằm trên nhánh mặc định. GitHub cho xem commit của fork qua địa chỉ repo gốc, nên thiếu bước này thì ai cũng có thể giả một commit "chính thức".
- Repo đổi tên hoặc đổi chủ thì phải đăng ký lại nguồn.

## ADR-012 — ZIP chỉ để xem xét, không phát hành được
**Trạng thái:** Đề xuất
**Lý do:** ZIP không chứng minh được commit gốc, trong khi cổng Provenance yêu cầu commit. Cùng nội dung có thể import lại từ GitHub để đi tiếp.
**Hệ quả:** Ràng buộc trùng nội dung nay gồm cả commit, để bản ZIP không chặn bản GitHub.

## ADR-013 — Gói import giữ nguyên bố cục gốc
**Trạng thái:** Đề xuất
**Bối cảnh:** Skill thật thường có `LICENSE.txt`, `reference/`, `agents/` và file ở gốc, khác bố cục chuẩn trong đặc tả.
**Quyết định:** Bố cục lạ là cảnh báo cho gói import, vẫn là lỗi cho Skill nội bộ. Chuẩn hoá để Phase 4. File nhị phân bị từ chối cả gói, không âm thầm bỏ bớt file.
**Ngoại lệ:** Skill không có license riêng thì lấy LICENSE ở gốc repo cùng commit và ghi chú cho người duyệt.

## ADR-014 — Studio làm việc trên bản sao, trình duyệt ghi vào thư mục
**Trạng thái:** Người phụ trách đã chọn cách ghi thẳng khi bấm nút (30/12/2026)
**Quyết định:** Trình duyệt đọc thư mục người dùng chọn (File System Access API) và gửi bản sao lên API. API không bao giờ mở đường dẫn trên máy người dùng. AI chỉ tạo đề xuất; người dùng duyệt từng file rồi bấm nút thì trình duyệt mới ghi.
- Trước khi ghi, nội dung trên đĩa phải đúng bằng bản đã đọc. Khác thì báo xung đột và không ghi.
- `.env`, khoá, `node_modules`, `.git`, thư mục build, file nhị phân, file trên 300 KB hoặc có token không được nhập, và AI cũng không được ghi vào các đường dẫn đó.
- Chỉ người tạo mở được dự án, kể cả quản trị viên cũng không xem được.
**Khác đặc tả Studio:** `docs/CLAUDE_CODE_DEVELOPMENT_STUDIO.md` chỉ cho xuất ZIP. ZIP vẫn còn, dùng cho trình duyệt không ghi được thư mục.

## ADR-015 — Studio gọi được Claude và Ollama
**Trạng thái:** Người phụ trách đã chọn cả hai (30/12/2026). Thay phần "chưa gọi nhà cung cấp" của ADR-010.
**Quyết định:** Khoá Claude chỉ nằm trong `ANTHROPIC_API_KEY` của máy chủ API, không có chỗ nhập trên web và không vào database. Mỗi dự án phải bấm đồng ý thì file mới được gửi ra ngoài. Ollama chỉ được ở địa chỉ loopback và model đám mây của Ollama bị từ chối. Không tự chuyển sang nhà cung cấp khác hay model dự phòng.
**Ngoại lệ:** khi bộ lọc an toàn của Claude từ chối, API của Anthropic có thể chạy lại yêu cầu trên một model Claude khác (`fallbacks: default`).
**Giới hạn một lượt:** 40 lần gọi, 3 triệu token, 20 phút, 60 file thay đổi. Chưa có hạn mức chi phí theo tháng; hãy đặt hạn mức chi tiêu ở trang quản lý của Anthropic.

## ADR-016 — Agent chạy trong tiến trình API
**Trạng thái:** Đề xuất
**Quyết định:** Chưa có worker hay hàng đợi. Trang web hỏi tiến độ mỗi giây. API khởi động lại thì lượt đang chạy được ghi là lỗi. Khi dừng, trạng thái đổi trong database trước, nên kết quả đến muộn bị bỏ.
**Khi nào thay:** cần nhiều Agent chạy song song hoặc nhiều người dùng cùng lúc.

## ADR-017 — AI chỉ điền kế hoạch, máy chủ viết workflow n8n
**Trạng thái:** Theo đặc tả `docs/CLAUDE_CODE_N8N_AUTOMATION.md` (30/12/2026)
**Quyết định:** Model có đúng hai công cụ: đề xuất kế hoạch và đặt câu hỏi. Kế hoạch chỉ gồm tám kiểu bước trong danh mục. Mỗi kiểu có một bản dịch cố định sang node n8n 2.49.9; mọi biểu thức do máy chủ viết.
- Model chỉ thấy bí danh và tên kết nối. Địa chỉ, ID nhóm, khoá và đơn hàng không được gửi. Model đám mây cần đồng ý riêng cho từng quy trình.
- Kết nối mà người dùng đã bỏ bằng tay thì AI không tự chọn lại được.
- Nguồn đơn lỗi, thiếu trường hoặc trả quá 10.000 đơn thì dừng, không báo doanh thu bằng 0.

## ADR-018 — Hai n8n tách biệt, bản thử không có đường ra ngoài
**Trạng thái:** Theo đặc tả
**Quyết định:** `n8n-preview` nằm trong mạng Docker `internal` và chỉ nạp năm loại node không gọi mạng. Docker không mở cổng cho mạng loại này, nên có thêm `n8n-preview-gate` chỉ chuyển kết nối đi vào.
- Trước mỗi lượt thử, máy chủ kiểm chứng rằng n8n thử từ chối node gọi mạng. Không từ chối thì không chạy thử.
- Mỗi lượt thử có webhook và khoá riêng, chạy ba trường hợp (có đơn, không có đơn, dữ liệu hỏng), đối chiếu từng bước với kết quả tính độc lập, rồi xoá sạch. Phần sót lại được dọn khi API khởi động và theo chu kỳ.

## ADR-019 — Dấu vân tay quyết định được bật hay không
**Trạng thái:** Theo đặc tả
**Quyết định:** Lượt thử và phê duyệt gắn với mã băm của đúng nội dung sẽ chạy, gồm lịch, múi giờ, cấu hình kết nối và ID thông tin xác thực. Đổi một trong số đó thì phải thử và duyệt lại.
- Luôn đọc n8n trước khi ghi. Nội dung khác mọi bản đã duyệt là đã bị sửa trực tiếp: báo xung đột, không ghi đè.
- Tên trong n8n có `[tic:<id>]`, nên mất câu trả lời khi tạo thì lần sau tìm lại được thay vì tạo bản thứ hai.
- `PUT` của n8n 2.49.9 lên workflow đang bật sẽ công bố ngay. Vì vậy bản nháp chỉ nằm trong TIC AI và n8n chỉ nhận bản đã duyệt.
**Khác đặc tả:** chủ quy trình được tạm dừng dù không có quyền công bố, vì dừng luôn an toàn. Bật lại vẫn cần quyền.

## ADR-020 — n8n điều phối quy trình code, TIC AI làm từng bước
**Trạng thái:** Người dùng chọn ngày 30/12/2026: giao việc → AI sửa → test; khởi động bằng nút, commit, webhook; dừng chờ duyệt
**Quyết định:** n8n quyết định bước kế tiếp (sửa, test, sửa lại, dừng). Mỗi việc có một khoá riêng, hết hiệu lực khi việc kết thúc. n8n không giữ yêu cầu, code, lệnh hay kết quả test.
- API kiểm tra lại thứ tự bước, số lần sửa và mã băm của kế hoạch đã duyệt, nên workflow bị sửa trong n8n không làm được nhiều hơn mức đã duyệt.
- Thay đổi của các lần sửa được gộp thành một đề xuất trong Development Studio. Không có bước tự ghi vào thư mục, commit hay push.
- Commit được Git hook gửi bằng `git archive`. Máy chủ vẫn không mở đường dẫn nào trên máy người dùng (ADR-014 giữ nguyên).
- Hai mẫu doanh thu được giữ lại, xếp sau mẫu code.

## ADR-021 — Code AI viết chỉ chạy trong container không có mạng
**Trạng thái:** Theo ADR-020
**Quyết định:** Mỗi việc có một container riêng, bỏ hết capability, giới hạn 2 GB RAM, 2 CPU, 512 tiến trình, không gắn thư mục hay Docker socket. Lệnh chuẩn bị chạy với code của chủ dự án và có mạng; mạng bị ngắt trước khi đưa thay đổi của AI vào.
**Đánh đổi:** AI không thêm được thư viện mới trong lượt chạy. Lệnh chuẩn bị có mạng nên cũng thấy các dịch vụ trên máy, giống như khi bạn tự chạy `npm install`.

## ADR-022 — Một người vận hành: Library Admin làm trọn quy trình
**Trạng thái:** Đã duyệt, theo yêu cầu của người dùng ngày 30/12/2026
**Quyết định:**
- `SOLO_ADMIN=true` trong `apps/api/.env` cho mọi Library Admin có tất cả quyền, và được review, duyệt, phát hành cả version do chính mình tạo hoặc import. Đây là ngoại lệ của ADR-004 và mục 4 của `PROJECT_SPEC.md`.
- Mặc định tắt. API không khởi động nếu bật cùng `NODE_ENV=production`.
- Khi admin này phê duyệt, đánh giá license, security, chất lượng nào chưa có thì được thay bằng chính phê duyệt đó. Bản ghi nêu rõ "Admin duyệt thẳng, không đánh giá riêng", không có điểm số, security ở mức đạt kèm điều kiện, và audit log liệt kê phần đã bỏ qua.
- Admin này không phải nhập lý do khi đánh giá license, security, phê duyệt, từ chối, phát hành hay thu hồi. Bản ghi khi đó là "Không ghi lý do."
- Đánh giá đã có kết luận không đạt vẫn chặn. Gói không rõ commit gốc vẫn không phát hành được. Trigger của database giữ nguyên.
- Các vai trò khác không có thêm quyền nào.
**Rủi ro còn lại:** không còn người thứ hai phát hiện sai sót, và skill có thể được phát hành khi chưa ai đọc license hay cảnh báo quét tĩnh. Khi có nhiều người dùng, đặt lại `false`.

## ADR-023 — Agent đọc skill đã phát hành
**Trạng thái:** Đã duyệt, theo yêu cầu của người dùng ngày 30/12/2026
**Quyết định:**
- Agent trong Development Studio và quy trình code thấy danh sách skill đã phát hành mà người giao việc được dùng, và đọc nội dung qua công cụ `read_skill`. Skill chưa phát hành không xuất hiện.
- Chỉ đọc văn bản. Không có script nào của skill được chạy, và skill không mở thêm quyền cho Agent.
- Skill nội bộ không được đưa cho model chạy ngoài máy.
- `SOLO_ADMIN` có thêm nút "Duyệt và phát hành tất cả" ở Review Queue. Nút này gọi đúng ba bước như trang chi tiết.
**Rủi ro còn lại:** skill được duyệt thẳng mà chưa ai đọc vẫn ảnh hưởng tới cách Agent làm việc. Chủ dự án vẫn xem và nhận từng thay đổi.

## ADR-024 — Giao diện theo skill `frontend-design`
**Trạng thái:** Đã duyệt, theo yêu cầu của người dùng ngày 30/12/2026
**Quyết định:**
- Điểm nhấn duy nhất là dây chuyền kiểm định (lớp `.line` trong `style.css`), dùng cho Skills Catalog, cổng kiểm định và sơ đồ Automation. Dây chỉ chuyển động khi có việc thật: skill vừa sang trạm mới, hoặc quy trình đang chạy thử.
- Trang dự án của Development Studio theo bản mẫu IDE người dùng chọn (`apps/web/studio-ide`): cây file, thẻ file, khung xem trước, trợ lý AI. Bảng màu của bản mẫu dùng cho cả hệ thống. Terminal, nhánh Git và lịch sử chat trong bản mẫu không được đưa vào vì chưa có chức năng tương ứng.
- Khung xem trước dựng trang HTML của dự án, gồm cả thay đổi chờ duyệt, trong `iframe` cách ly (`sandbox="allow-scripts"`, CSP `default-src 'none'`). Trang đó không đọc được phiên đăng nhập và không tải thư viện từ mạng. Import module tương đối và ảnh trong dự án chưa được hỗ trợ, giao diện liệt kê phần thiếu.
- Màu là tín hiệu: tím bấm được, xanh lá đạt, vàng đang chờ, đỏ bị chặn. Không dùng dải màu trang trí.
- Phông Be Vietnam Pro đi kèm qua `@fontsource/be-vietnam-pro`, không tải từ mạng ngoài.

## ADR-025 — Tự động duyệt, chỉ hỏi khi cần, và sơ đồ ô nối nhau
**Trạng thái:** Đã duyệt, theo yêu cầu của người dùng ngày 30/12/2026. Thay phần "dừng chờ duyệt" của ADR-020 khi mục này bật
**Quyết định:**
- Mỗi dự án có công tắc "Tự động duyệt" (`studio_projects.auto_accept`). Để trống nghĩa là: bật với admin duy nhất (ADR-022), tắt với mọi người khác.
- Khi bật, máy chủ nhận từng file ngay khi Agent ghi xong file đó, và trình duyệt ghi luôn vào thư mục, không đợi hết lượt chạy. Lượt bị dừng, lỗi hoặc quá giờ vẫn giữ các file đã sinh; Hoàn tác được từng file sau khi lượt chạy kết thúc. Máy chủ dùng cùng cách kiểm tra xung đột như khi bấm tay. File đã bị sửa trong lúc Agent làm thì vẫn chờ chủ dự án. Audit log ghi `automatic: true`.
- Trình duyệt tự ghi vào thư mục chỉ khi người dùng đã cho phép ghi. Trình duyệt hỏi quyền này lúc giao việc. File vừa đổi trên máy không bị ghi đè. Nút Hoàn tác trả lại cả file trên máy.
- Quy trình code trong Automation chỉ tự nhận khi test đạt. Test hỏng luôn chờ người xem. Quy trình vẫn không ghi vào thư mục, commit hay push.
- Agent hỏi qua công cụ `ask_owner`, câu trả lời là yêu cầu kế tiếp. Việc tự động không có công cụ này vì không có ai chờ để trả lời.
- Quyền gửi file ra model đám mây và việc bật quy trình vẫn do người dùng tự bấm.
- Sơ đồ ô nối nhau (`FlowCanvas.vue`, dữ liệu từ `lib/flow.ts`) thay dây chuyền ở Studio và Automation. Model và mỗi skill Agent đã đọc là một ô riêng. Trạng thái ô lấy từ lượt chạy thật.
**Rủi ro còn lại:** không ai đọc thay đổi trước khi nó vào thư mục. Nên dùng Git trong thư mục dự án để có đường lui ngoài nút Hoàn tác.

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
