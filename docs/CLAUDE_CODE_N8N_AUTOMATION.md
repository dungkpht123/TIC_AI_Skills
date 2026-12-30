# TIC AI Automation Studio với n8n trên localhost

> **Giao việc cho Claude Code** — Hãy triển khai tính năng này trong repo TIC AI hiện tại. Người dùng mô tả công việc bằng tiếng Việt, AI tạo workflow n8n, người dùng xem trước, chạy thử, duyệt và bật tự động ngay trong TIC AI. Sau khi bật, n8n tiếp tục chạy theo lịch hoặc sự kiện kể cả khi đã đóng trình duyệt.

Đọc mã hiện tại, [hướng dẫn phát triển](DEVELOPMENT.md) và [quyết định kiến trúc](../DECISIONS.md), đặc biệt ADR-010. Lập kế hoạch ngắn rồi triển khai từ Docker đến giao diện và kiểm thử. Giữ nguyên thay đổi dở dang của người dùng. Đặc tả này bổ sung một module bên cạnh [Development Studio](CLAUDE_CODE_DEVELOPMENT_STUDIO.md). Người dùng có thể tạo automation mà không cần mở dự án code hoặc tạo Skill.

## 1. Ca sử dụng để nghiệm thu

Người dùng mở **Automation Studio** tại `http://localhost:5273/automation` và nhập yêu cầu sau.

> Mỗi ngày lúc 8 giờ sáng theo giờ Việt Nam, lấy đơn đã thanh toán hôm qua, tính tổng doanh thu và gửi báo cáo cho nhóm Kế toán trên Telegram. Nếu không có đơn thì báo doanh thu bằng 0.

1. AI diễn giải lại yêu cầu. Nếu thiếu nguồn đơn hàng, trường trạng thái, đơn vị tiền hoặc đích Telegram, hiển thị ô chọn kết nối và câu hỏi ngắn. Cho dùng dữ liệu mẫu để thử ngay. Không tự đặt URL, token, ID nhóm hoặc gửi dữ liệu đi tìm kết nối.
2. Hiện sơ đồ **08:00 hằng ngày → Lấy đơn → Lọc đã thanh toán → Đếm và tính tổng → Soạn tin → Gửi Telegram**. Bấm từng bước để xem dữ liệu vào, dữ liệu ra và kết nối được dùng. Hiển thị múi giờ `Asia/Ho_Chi_Minh`, khoảng thời gian của ngày hôm qua và lần chạy tiếp theo.
3. Bấm **Chạy thử**. Dùng đồng hồ giả định ngày 15/06/2026 theo giờ Việt Nam. Mẫu ngày 14/06 có hai đơn đã thanh toán trị giá 120.000 và 230.000 VND, một đơn đã hủy 500.000 VND. Thêm một đơn đã thanh toán đúng 00:00 ngày 15/06. Kết quả phải là **2 đơn, 350.000 VND**. Hiện tin nhắn dự kiến và nhãn **Chưa gửi**.
4. Người dùng gõ **“Đổi giờ thành 8 giờ 30, còn lại giữ nguyên.”** Tạo phiên bản mới, tô sáng đúng phần lịch thay đổi. Yêu cầu chạy thử lại. Nếu thiếu kết nối thật thì vẫn xem được bản thử, nút bật giải thích rõ thông tin còn thiếu.
5. Khi đủ điều kiện, hiện bản tóm tắt nguồn, lịch, đích, nội dung gửi, dữ liệu ra ngoài và phiên bản. Người có quyền bấm **Duyệt và bật tự động**. Backend ghi nhận phê duyệt rồi tự công bố đúng phiên bản lên n8n. Không yêu cầu người dùng sao chép JSON hoặc tự bật thêm lần nữa trong n8n.
6. Xem thời gian chạy, trạng thái, lỗi đã lọc và lịch tiếp theo. Cho **Tạm dừng**, **Bật lại**, **Sửa bản nháp** và **Quay lại phiên bản trước**. Phiên bản đang chạy tiếp tục hoạt động trong khi sửa nháp.

**Ca cục bộ không cần tài khoản ngoài** — triển khai thêm mẫu “Khi nhận danh sách đơn qua webhook, trả JSON gồm số đơn đã thanh toán và tổng doanh thu”. Dùng chính dữ liệu mẫu ở trên với ngày báo cáo được truyền vào. Sau khi duyệt, gọi webhook thật của n8n trên máy và kiểm tra kết quả. Đây là đường nghiệm thu đầy đủ khi chưa có Telegram hoặc API đơn hàng.

## 2. Kiến trúc và điểm nối

```text
Trình duyệt → TIC AI Vue :5273 → NestJS :3200 → PostgreSQL :5440
                                      │
                                      ├── ModelsService → Ollama hoặc Claude
                                      ├── Bộ kiểm tra và tạo workflow n8n
                                      ├── n8n-preview :5679 → dữ liệu giả, chặn kết nối ra ngoài
                                      └── n8n :5678 → workflow đã duyệt, lịch và kết nối thật
```

| Phần hiện có | Cách mở rộng |
|---|---|
| [Docker Compose](../docker-compose.yml) và [script gốc](../package.json) | Giữ PostgreSQL và `pnpm dev` hoạt động như cũ. Thêm profile Compose `automation` để bật riêng hai dịch vụ n8n. |
| [AppModule](../apps/api/src/app.module.ts), [config](../apps/api/src/config.ts) | Thêm module trong `apps/api/src/modules/automation/`. Tách phần sinh kế hoạch, kiểm tra, chuyển đổi sang n8n, chạy thử, công bố và đồng bộ lịch sử. |
| [ModelsService](../apps/api/src/modules/ai/models.service.ts) và [ModelAdapter](../apps/api/src/modules/ai/model-adapter.ts) | Dùng Agent được chọn trong AI Sources, kiểm tra nguồn, model và ID. Với `run()`, không cấp công cụ sửa tệp hoặc quyền gọi n8n. Xác thực phản hồi của model ở server. |
| [Phân quyền](../apps/api/src/common/access.ts), [audit](../apps/api/src/db/audit.ts) và [Prisma](../apps/api/prisma/schema.prisma) | Dùng phiên đăng nhập sẵn có. Tách bảng automation khỏi bảng lượt chạy code. Tạo migration mới và giữ nguyên migration đã áp dụng. |
| [Menu](../apps/web/src/App.vue), [router](../apps/web/src/router.ts) và [API client](../apps/web/src/lib/api.ts) | Thêm `/automation`, `/automation/new` và `/automation/:id`. Dùng giao diện Vue 3 hiện tại. Người dùng quản lý quy trình trực tiếp trong TIC AI. |

### Docker trên Windows

- Dùng cùng một phiên bản image chính thức `docker.n8n.io/n8nio/n8n` đã xác minh cho cả hai dịch vụ. Ghim phiên bản cụ thể khi triển khai, ghi phiên bản và kết quả kiểm thử vào README. Đối chiếu [hướng dẫn Docker Compose](https://docs.n8n.io/deploy/host-n8n/install-options/install-using-docker-compose.md).
- Ánh xạ `127.0.0.1:5678:5678` cho n8n thật và `127.0.0.1:5679:5678` cho bản thử. Mỗi dịch vụ có volume riêng tại `/home/node/.n8n`, DB SQLite riêng, [khóa mã hóa](https://docs.n8n.io/hosting/configuration/configuration-examples/encryption-key/) riêng và tài khoản riêng. Đặt `TZ` và [`GENERIC_TIMEZONE`](https://docs.n8n.io/hosting/configuration/configuration-examples/time-zone/) nhất quán. Cho chỉnh múi giờ từng workflow.
- Tách mạng thử khỏi dịch vụ thật và DB TIC AI. Chặn truy cập Internet, mạng nội bộ và dịch vụ máy chủ từ workflow thử, kiểm chứng trên Docker Desktop. Không mount thư mục dự án, Docker socket hoặc cấp đặc quyền. Kiểm tra sức khỏe bằng `/healthz` và kiểm tra quyền API riêng. Nếu không bảo đảm cách ly, báo bị chặn và không chạy thử các bước có tác dụng bên ngoài.
- NestJS đang [lắng nghe trên loopback](../apps/api/src/main.ts). Để NestJS chủ động gọi n8n và đồng bộ trạng thái. Tránh để container gọi ngược `127.0.0.1:3200`. Bản đầu không cần mở cổng TIC AI ra LAN, Internet hay dựng tunnel. Webhook localhost chỉ dành cho máy có thể tiếp cận địa chỉ đó.
- Dữ liệu và khóa mã hóa phải còn dùng được sau khi khởi động lại. Dừng profile không xóa volume. Không dùng lệnh xóa toàn bộ dữ liệu Compose khi gỡ một workflow.

### Cấu hình một lần

Tạo mẫu cấu hình Compose ở gốc cho khóa mã hóa và múi giờ, tách khỏi [mẫu biến môi trường NestJS](../apps/api/.env.example). Kiểm tra `.gitignore`. Chỉ thêm tên và giá trị mẫu, không ghi đè `.env` có sẵn. Tránh để biến của profile tùy chọn làm hỏng `pnpm db:up` khi chưa cấu hình n8n.

```dotenv
# apps/api/.env.example
AUTOMATION_ENABLED=false
N8N_BASE_URL=http://127.0.0.1:5678
N8N_API_KEY=
N8N_PREVIEW_BASE_URL=http://127.0.0.1:5679
N8N_PREVIEW_API_KEY=
AUTOMATION_TIMEZONE=Asia/Ho_Chi_Minh
```

Hướng dẫn khởi động dự kiến sau khi triển khai, chạy từ thư mục gốc bằng PowerShell.

```powershell
docker compose --profile automation up -d --wait n8n n8n-preview
docker compose --profile automation ps
```

1. Mở Docker Desktop trước khi chạy lệnh. Người quản trị mở từng giao diện n8n tại `http://localhost:5678` và `http://localhost:5679`, hoàn tất tạo tài khoản ban đầu và tạo [API key](https://docs.n8n.io/api/authentication/) riêng cho mỗi môi trường. Dùng quyền tối thiểu theo phiên bản cài đặt.
2. Điền hai khóa vào cấu hình NestJS, bật `AUTOMATION_ENABLED=true`, chạy `pnpm dev`. Tại Automation Studio, kiểm tra lần lượt kết nối API thật, API thử, model và cấu hình xác thực webhook thử. Hướng dẫn sửa lỗi bằng tiếng Việt. Không trả khóa về trình duyệt.
3. Tạo thông tin xác thực của dịch vụ đích trong n8n thật. TIC AI chỉ giữ bí danh, loại kết nối và tham chiếu đã cấp quyền. Môi trường thử chỉ được có thông tin xác thực nội bộ phục vụ kiểm thử, không sao chép token Telegram hoặc khóa nghiệp vụ. Nêu rõ cách sao lưu volume cùng khóa mã hóa và cách đổi API key.

## 3. AI tạo workflow có thể kiểm tra

**Phân tách trách nhiệm.** AI lập kế hoạch có cấu trúc. Backend chuyển kế hoạch thành các node n8n hợp lệ theo phiên bản đã ghim. Chỉ dịch vụ công bố được phép bật workflow thật.

1. Dùng [cơ chế chọn model hiện tại](../apps/api/src/modules/ai/models.service.ts) và tham khảo [kiểm tra đầu vào của Studio](../apps/api/src/modules/studio/runs.service.ts). Hỗ trợ Ollama và Claude khi đã cấu hình. Ưu tiên model cục bộ nếu người dùng chọn chạy nội bộ. Xin phép theo automation trước khi gửi mô tả ra cloud. Không gửi thông tin xác thực, dữ liệu đơn thật hoặc nội dung dự án khác cho model.
2. Yêu cầu đầu ra JSON theo schema có phiên bản. Thiếu dữ kiện thì trả `questions` và các trường cần chọn. Chỉ cho phép kiểu bước, tên trường, phép toán và đích có trong danh mục của server. Dùng Ajv kiểm tra dữ liệu, từ chối trường lạ và hiển thị lỗi có thể sửa.
3. Hỗ trợ tối thiểu [Schedule Trigger](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger/), [Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/), đọc đơn qua [HTTP Request](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/) với kết nối đã đăng ký, lọc, rẽ nhánh, [tổng hợp](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.summarize/), định dạng, [trả JSON](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.respondtowebhook/) và [gửi tin Telegram](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/). Chức năng ngoài danh mục phải báo chưa hỗ trợ.
4. Mỗi kiểu bước có trình chuyển đổi cố định và mẫu test cho `typeVersion`, tham số và kết nối. Từ chối node chạy mã, lệnh hệ thống, đọc ghi file, node cộng đồng, workflow con tùy ý, biểu thức tùy ý, URL động và header do AI cung cấp. Với HTTP, khóa host, phương thức, đường dẫn và quyền theo kết nối đã duyệt. Kiểm tra lại đích, cấm chuyển hướng ra ngoài phạm vi.
5. Kiểm tra đồ thị có đúng một điểm bắt đầu, ID duy nhất, không có vòng lặp hoặc bước rời, đủ kết nối và giới hạn số bước, tần suất, thời gian chạy. Tính doanh thu bằng phép toán xác định với số nguyên VND. Dùng khoảng ngày từ đầu ngày hôm qua đến trước đầu ngày hôm nay theo múi giờ đã chọn. Xử lý riêng khi không có đơn, lỗi nguồn và dữ liệu thiếu. Không biến lỗi tải đơn thành báo cáo doanh thu bằng 0.

Ví dụ kế hoạch nội bộ cho yêu cầu ở mục 1. Đây là dữ liệu trung gian trước khi chuyển sang định dạng n8n. Các bí danh phải được kiểm tra với lựa chọn của người dùng.

```json
{
  "schemaVersion": 1,
  "name": "Doanh thu hôm qua",
  "timezone": "Asia/Ho_Chi_Minh",
  "trigger": { "kind": "daily", "time": "08:00" },
  "steps": [
    { "id": "orders", "kind": "readOrders", "source": "orders_read", "period": "yesterday" },
    { "id": "paid", "kind": "filterPaid", "input": "orders" },
    { "id": "sum", "kind": "countAndSumVnd", "input": "paid", "empty": "zero" },
    { "id": "message", "kind": "formatSalesReport", "input": "sum" },
    { "id": "send", "kind": "telegramSend", "input": "message", "target": "accounting" }
  ]
}
```

## 4. Xem trước và chạy thử

### Giao diện

- Trang danh sách hiển thị tên, trạng thái bản đang chạy, nháp mới nhất, lần chạy gần nhất, lần tiếp theo và cảnh báo. Có bộ lọc, nút tạo mới và mẫu dùng thử.
- Trang chi tiết có ô chat tiếng Việt, sơ đồ các bước, khung cấu hình bước đang chọn và các tab **Chạy thử**, **Phiên bản**, **Lịch sử**. Cho sửa bằng chat hoặc biểu mẫu. Mỗi lần sửa tạo phiên bản mới, hiển thị khác biệt trước khi thay bản cũ.
- Dùng trạng thái riêng cho bản nháp và bản đang vận hành. Ví dụ, người dùng có thể thấy đồng thời **v2 đang chạy** và **v3 chưa thử**. Nút duyệt luôn ghi rõ phiên bản. Không nhúng trình quản trị n8n vào giao diện người dùng.
- Cho tải JSON đã lọc nếu cần. Loại hết khóa, header, ID xác thực, URL webhook bí mật, dữ liệu mẫu nhạy cảm và thông tin cá nhân. Báo rõ bước nào cần liên kết lại sau khi nhập.

### Cách chạy thử thật trên n8n

1. Server biên dịch cùng một kế hoạch thành bản thật và bản thử. Giữ nguyên logic biến đổi. Ở bản thử, thay lịch bằng webhook nội bộ, thay nguồn ngoài bằng dữ liệu mẫu, thay mọi bước gửi hoặc ghi bằng bước trả về **hành động dự kiến**. Ghi rõ các bước đã thay thế. Không có kết nối thật nào được phép xuất hiện trong bản thử.
2. Kiểm tra lại JSON cuối cùng theo danh sách node an toàn cho môi trường thử. Tạo bản tạm **chỉ trên n8n-preview** với đường dẫn duy nhất, xác thực Header Auth riêng, thời hạn ngắn và giới hạn payload. Bật bản tạm rồi gọi webhook của bản đó từ NestJS. Không dùng khóa quản trị làm khóa webhook.
3. Dùng [Respond to Webhook](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.respondtowebhook/) để trả về kết quả, ID lượt thử và các giá trị trung gian cần đối chiếu. Kiểm tra schema, trạng thái thực thi và kết quả mong đợi. HTTP 200 một mình chưa đủ. Phân biệt **logic đã chạy trên n8n** với **đích gửi đã mô phỏng**.
4. Trong cả trường hợp thành công, hủy, lỗi hoặc timeout, tắt và dọn bản tạm. Có tác vụ dọn lại bản thử hết hạn khi API khởi động lại. Không tác động vào workflow ngoài phạm vi TIC AI quản lý.
5. Nếu môi trường thử chưa sẵn sàng, vẫn cho lưu và xem nháp. Không ghi nhận chạy thử thành công bằng dữ liệu giả do giao diện tự tạo. Không dùng endpoint nội bộ của editor hoặc giả định có API `/workflows/:id/run`.

## 5. Duyệt, kích hoạt và theo dõi

### Quy tắc chuyển trạng thái

| Đối tượng | Trạng thái chính |
|---|---|
| Phiên bản | Nháp → Hợp lệ → Thử đạt → Đã duyệt. Lỗi thử hoặc thiếu thông tin phải có lý do và cách sửa. |
| Vận hành | Chưa bật → Đang công bố → Đang chạy → Đang tạm dừng → Đã dừng. Có thêm trạng thái chờ đối chiếu khi mất kết nối. |
| Lượt chạy | Đang chờ, đang chạy, thành công, lỗi, đã hủy. Luôn phân biệt dữ liệu thử và thật. |

- Gắn lần thử và phê duyệt với phiên bản bất biến cùng dấu vân tay của kế hoạch, JSON đã chuẩn hóa, phiên bản bộ chuyển đổi, lịch, múi giờ và tham chiếu kết nối. Mọi thay đổi ảnh hưởng thực thi đều cần thử và duyệt lại. Nếu mới liên kết nguồn hoặc đích thật sau khi chạy mẫu, yêu cầu thử lại trước khi duyệt.
- Bấm **Duyệt và bật tự động** gửi ID phiên bản và ID lần thử. Backend đọc lại quyền, bản hiện tại, kết nối, phạm vi gửi và kết quả thử. Lưu quyết định người duyệt và yêu cầu công bố trong cùng transaction, sau đó xử lý qua tác vụ có trạng thái bền vững. Nút bấm lại hoặc gửi lại request không được tạo workflow trùng.
- Đối chiếu bản n8n hiện có trước khi cập nhật, phát hiện người dùng sửa trực tiếp trong n8n. Nếu lệch, báo xung đột và dừng ghi đè. Chỉ công bố đúng phiên bản đã so sánh. Xác minh lại phiên bản đang chạy và trạng thái từ n8n rồi mới hiển thị thành công. Khi timeout, đối chiếu trước khi thử lại. Không để hai lịch cùng hoạt động cho một automation.
- **Tạm dừng** ngăn lượt mới, không tuyên bố đã hủy lượt đang chạy. **Bật lại** cần quyền vận hành và phiên bản còn đúng với bản được duyệt. **Quay lại** tạo nháp từ phiên bản cũ và thực hiện lại thao tác thử, duyệt, công bố. Việc tắt hoặc quay lại không thu hồi tin nhắn đã gửi.
- Đồng bộ lịch sử theo ID workflow và ID execution. Phân trang, chống trùng, giới hạn thời gian lưu và chỉ lấy dữ liệu chi tiết khi cần. Nếu n8n mất kết nối, hiển thị thời điểm đồng bộ cuối. Khi lỗi gửi tin không rõ kết quả, tránh tự gửi lại gây trùng.

### Giao tiếp với n8n

NestJS gọi Public API dưới `/api/v1` của đúng instance bằng header `X-N8N-API-KEY`. Dùng hai client tách biệt, địa chỉ cố định từ cấu hình, không cho nhận URL hay ID n8n tùy ý từ trình duyệt. Đối chiếu [API workflow](https://docs.n8n.io/connect/n8n-api/build-and-run/workflows), [API execution](https://docs.n8n.io/connect/n8n-api/build-and-run/executions) và [cách công bố phiên bản](https://docs.n8n.io/workflows/publish/) với phiên bản image đã chọn.

| Thao tác | API n8n cần kiểm chứng khi tích hợp |
|---|---|
| Tạo và đọc lại | `POST /workflows`, `GET /workflows/{id}` |
| Cập nhật nội dung | `PUT /workflows/{id}` với các trường được phiên bản đó cho phép |
| Công bố và dừng | Ưu tiên `POST /workflows/{id}/publish` và `POST /workflows/{id}/unpublish` nếu được hỗ trợ. Với phiên bản dùng `activate` và `deactivate`, ánh xạ trong adapter và kiểm thử riêng. |
| Lịch sử | `GET /executions` lọc theo workflow, `GET /executions/{id}` khi cần |
| Dọn bản thử | Gỡ công bố rồi `DELETE /workflows/{id}` trên instance thử, sau khi kiểm tra quyền sở hữu |

Chọn hợp đồng API đã kiểm chứng cho phiên bản ghim. Không thử tuần tự nhiều API ghi khi một yêu cầu đã gửi nhưng chưa rõ kết quả. Không trông chờ việc gán trường `active` trong JSON sẽ kích hoạt workflow.

## 6. API TIC AI, dữ liệu và quyền

Các route dưới đây là đề xuất cho NestJS, cùng tiền tố `/api/v1/automation`. Tác vụ lâu trả `202` và ID để giao diện theo dõi. Kiểm tra dữ liệu bằng DTO, bật bảo vệ chống gửi trùng và trả `409` nếu người dùng đang xem phiên bản cũ.

| Route tương đối | Mục đích |
|---|---|
| `GET /status`, `GET /connections` | Trạng thái dịch vụ và bí danh kết nối mà người dùng được phép chọn |
| `GET /workflows`, `POST /workflows`, `GET /workflows/:id` | Danh sách, tạo từ mô tả tiếng Việt, xem chi tiết |
| `POST /workflows/:id/revisions` | Chỉnh bằng chat, biểu mẫu hoặc tạo nháp từ phiên bản trước |
| `POST /revisions/:id/tests`, `GET /tests/:id` | Chạy thử và lấy kết quả đã lọc |
| `POST /revisions/:id/approve-and-enable` | Duyệt và đưa đúng phiên bản vào hoạt động |
| `POST /workflows/:id/pause`, `POST /workflows/:id/resume` | Dừng và bật lại bản đã duyệt |
| `GET /workflows/:id/executions`, `GET /operations/:id` | Xem lịch sử thực thi và theo dõi tác vụ |

- Dữ liệu đề xuất gồm `AutomationWorkflow` có chủ sở hữu và ID bản đang chạy, `AutomationRevision`, `AutomationTest`, `AutomationApproval`, `AutomationOperation`, `AutomationExecution` và bảng ánh xạ kết nối. Ràng buộc duy nhất cho số phiên bản, khóa chống trùng và cặp instance với ID execution. Lưu thời gian UTC, hiển thị theo múi giờ workflow.
- Đề xuất `automation.use` cho `platform_owner`, `agent_admin`, `skill_author` tạo và thử workflow của mình. Quyền `automation.publish` dành cho `platform_owner` và `agent_admin` trên workflow họ sở hữu hoặc được giao duyệt rõ ràng. Cho chủ máy tự duyệt workflow của mình trong mô hình localhost một người. Với tác giả thiếu quyền, cho gửi yêu cầu đến người duyệt được chỉ định, kèm quyền xem đúng bản cần duyệt. Chỉ người được phép mới cấu hình kết nối.
- Không cấp quyền chỉ dựa vào việc biết ID. Kiểm tra chủ sở hữu, quyền được giao, phiên bản và kết nối ở mọi route. Ghi audit khi tạo, sửa, thử, duyệt, bật, dừng, lỗi và khôi phục. Chỉ ghi định danh, trạng thái, thời lượng và mã lỗi đã lọc. Loại bỏ bí mật, prompt, payload, thông tin người nhận và nội dung đơn khỏi log. Cấu hình thời hạn lưu cả ở n8n.
- Không để AI tự xác nhận, tự cấp quyền, bật quy trình hoặc tự chọn lại đích đã bị từ chối. Tách việc dùng AI để **thiết kế** khỏi việc gọi model khi workflow chạy. Hai mẫu ở mục 1 không cần gọi model mỗi lần chạy.

## 7. Mốc triển khai và kiểm thử

1. **Kết nối** — cấu hình Compose, kiểm tra sức khỏe và API key, migration, quyền, hai client n8n. Xác nhận `pnpm dev` vẫn chạy khi chưa bật automation.
2. **Tạo và xem trước** — chat tiếng Việt, schema, bộ chuyển đổi, sơ đồ, phiên bản và mẫu webhook. Test với model giả và ít nhất một model thật khi có sẵn.
3. **Thử và bật** — chạy trên n8n-preview thật, đối chiếu kết quả, duyệt, công bố webhook cục bộ và xem lịch sử. Sau đó hoàn thiện lịch, nguồn HTTP và đích Telegram.
4. **Vận hành** — kiểm thử phân quyền, lỗi kết nối, gửi trùng, tạm dừng, khôi phục, cập nhật README và hướng dẫn cấu hình Windows. Thực hiện đến hết các mốc. Khi thiếu khóa thật, tiếp tục với fixture và ghi rõ phần chưa thể xác minh.

### Danh sách nghiệm thu

- [ ] Chạy [ma trận quyền API](../apps/api/test/access.test.ts) đã cập nhật. Kiểm tra người chưa đăng nhập, quyền chéo tài khoản, duyệt sai phiên bản và chọn kết nối của người khác.
- [ ] Kiểm tra yêu cầu tiếng Việt thiếu dữ kiện, model bị tắt, JSON không hợp lệ, node không hỗ trợ, giờ không hợp lệ, URL ngoài danh mục, biểu thức nguy hiểm và bí mật trong đầu vào.
- [ ] Kiểm tra tổng tiền mẫu 350.000 VND, ngày không có đơn, ranh giới nửa đêm và lỗi tải nguồn. Xác nhận môi trường thử không gọi dịch vụ thật, không có workflow tạm bị bỏ quên sau timeout.
- [ ] Chưa duyệt thì n8n thật chưa có lịch hoặc webhook mới đang bật. Sau khi duyệt, gọi webhook localhost nhận đúng JSON. Gửi duyệt hai lần chỉ tạo một quy trình hoạt động. Sửa giờ, đích hoặc kết nối làm mất hiệu lực lần thử cũ.
- [ ] Trên instance dành cho nghiệm thu, dùng lịch ngắn và đích giả chỉ nhận trong mạng kiểm thử. Đóng trình duyệt, quan sát n8n tự chạy, mở lại xem lịch sử, tạm dừng và xác nhận không có lượt mới. Không gửi Telegram thật, không xuất bản quy trình của người dùng khi chạy test.
- [ ] Mô phỏng mất kết nối sau khi gửi yêu cầu công bố, sửa trực tiếp trên n8n và khởi động lại TIC AI. Không ghi đè hoặc tạo hai lịch. Kiểm tra khóa, dữ liệu và workflow còn dùng được sau khi khởi động lại Docker.

Chạy kiểm tra từ thư mục gốc. Tách kiểm thử n8n thật khỏi bộ test thường để không đụng môi trường người dùng. Bổ sung và ghi rõ lệnh chạy bộ tích hợp riêng trong README.

```powershell
docker compose --profile automation config --quiet
pnpm build
pnpm test
pnpm test:e2e
```

**Bàn giao** — liệt kê tệp đã sửa, migration, phiên bản n8n đã kiểm chứng, cấu hình lần đầu, cách chạy hai ví dụ, lệnh test và kết quả thực tế. Tách rõ phần chạy với model thật, n8n thật, dữ liệu mẫu và dịch vụ bên ngoài. Ghi giới hạn và lý do nếu chưa có bằng chứng kiểm chứng.
