# TIC AI Development Studio

> **Nhiệm vụ cho Claude Code** — Triển khai một IDE trên localhost trong repo TIC AI hiện tại. Người dùng mở dự án, giao việc bằng tiếng Việt, xem nhiều Agent sửa mã, chen ngang, kiểm thử, duyệt thay đổi, tạo commit và triển khai bản đã duyệt.

Đây là đặc tả triển khai mới. Ưu tiên luồng phát triển phần mềm dưới đây. [Tài liệu chạy AI từ ý tưởng hoặc tệp](CLAUDE_CODE_AI_RUN.md) là tài liệu tham khảo về kết nối model. Người dùng có thể hoàn thành công việc trong Studio mà không cần tạo hoặc xuất bản Skill.

**Hãy viết mã và chạy kiểm thử.** Khảo sát repo, lập kế hoạch ngắn, sau đó thực hiện lần lượt các mốc cuối tài liệu. Giữ nguyên thay đổi dở dang của người dùng. Khi thiếu một dịch vụ, tiếp tục những phần độc lập và báo rõ chức năng nào chưa kiểm chứng. Không tự commit, push hoặc triển khai chính repo TIC AI trong quá trình xây dựng tính năng. Thử các thao tác này trên dự án mẫu do test tạo.

## 1. Trải nghiệm cần đạt

Từ menu **Development Studio**, mở `http://localhost:5273/studio`. Sau khi chọn dự án, người dùng làm việc tại `/studio/:projectId`. Toàn bộ giao diện và thông báo lỗi dùng tiếng Việt. Dưới đây là một ca nghiệm thu xuyên suốt.

1. Mở dự án quản lý kho. Studio nhận diện frontend, API, nơi lưu dữ liệu, lệnh kiểm thử và chỉ ra các tệp liên quan đến danh sách sản phẩm.
2. Người dùng gõ **“Thêm tìm kiếm sản phẩm theo tên và mã, có kiểm thử.”** Architect đề xuất các bước, phạm vi sửa và tiêu chí hoàn thành. Người dùng bấm **Bắt đầu**.
3. Code Agent làm API, Design Agent làm giao diện. Mỗi Agent có một dòng trạng thái. Bấm vào một tệp để thấy các dòng thêm, xóa và người đề xuất.
4. Khi Agent đang làm, người dùng gửi **“Giữ nguyên API, chỉ lọc trên giao diện. Không thêm thư viện.”** Studio dừng lượt cũ, chỉ rõ thay đổi API đã đề xuất, phần giao diện còn dùng được và các test cần đổi.
5. Người dùng chọn bỏ phần API, giữ phần giao diện phù hợp rồi bấm **Tiếp tục với kế hoạch mới**. Kết quả đến muộn từ lượt cũ không được sửa bất kỳ tệp nào.
6. Studio tự chạy kiểm thử và kiểm tra an toàn trên đúng phiên bản vừa tạo. Người dùng mở diff cuối, xác nhận API giữ nguyên, duyệt, tạo commit cục bộ và triển khai thử. Nút **Hoàn tác triển khai** đưa ứng dụng về bản tốt trước đó.

### Bố cục IDE

```text
┌ Dự án ▾   Nhánh / phiên bản   Model   Trạng thái       Tạm dừng   Hủy ┐
│ Tệp & tìm kiếm │ Tab mã nguồn  ·  Diff  ·  Kiến trúc │ Chat công việc │
│ src/           │                                     │ Kế hoạch v2    │
│   products.ts  │ Trình soạn thảo có số dòng          │ Agent đang làm │
│   Search.vue M │ So sánh trước / sau                 │ Tiến độ, lý do │
│ tests/       A │ Chấp nhận / Bỏ / Sửa                │ Nhập yêu cầu   │
├────────────────┴─────────────────────────────────────┴────────────────┤
│ Thay đổi  ·  Kiểm thử  ·  Cảnh báo  ·  Nhật ký  ·  Duyệt & triển khai │
└───────────────────────────────────────────────────────────────────────┘
```

- Dùng trình soạn thảo thật hỗ trợ tô màu cú pháp, tìm kiếm, chuyển dòng, mở nhiều tab, chỉnh sửa bằng tay và xem diff theo từng đoạn. Tận dụng component và giao diện sẵn có. Trên màn hình hẹp, thu gọn các khung thành tab.
- Phân biệt rõ **đề xuất của Agent**, **thay đổi đã áp dụng vào bản làm việc**, **đã commit** và **đã triển khai**. Cảnh báo khi rời tab có sửa chưa lưu. Giữ ô chat và nút dừng khả dụng trong lúc chạy.
- Trang đầu hiển thị dự án gần đây, trạng thái môi trường, hướng dẫn cấu hình model và lựa chọn tạo dự án trống từ một ý tưởng. Cho đính kèm tệp văn bản vào nhiệm vụ. Không đưa tệp đính kèm vào mã nguồn nếu người dùng chưa chọn.

## 2. Tích hợp vào TIC AI

Đọc [đặc tả hiện tại](../PROJECT_SPEC.md), [quyết định kiến trúc](../DECISIONS.md), [hướng dẫn phát triển](DEVELOPMENT.md) và [chính sách bảo mật](../policies/SECURITY_POLICY.md). Kiểm tra lại mã tại thời điểm thực hiện. Các đường dẫn mới, tên bảng, ngưỡng và công nghệ bổ sung dưới đây là đề xuất để bắt đầu.

| Thành phần | Cách tích hợp |
|---|---|
| Web | Vue 3, TypeScript, Pinia, Tailwind. Thêm route vào [router.ts](../apps/web/src/router.ts), menu trong [App.vue](../apps/web/src/App.vue), nhóm trang và component riêng cho Studio. Dùng [client API](../apps/web/src/lib/api.ts) với cookie hiện tại. |
| API | NestJS tại `127.0.0.1:3200`. Đăng ký `StudioModule` trong [AppModule](../apps/api/src/app.module.ts). Đặt route dưới `/api/v1/studio`. Dùng lại [guard](../apps/api/src/common/access.ts), [DTO](../apps/api/src/common/dto.ts), [bộ xử lý lỗi](../apps/api/src/common/errors.ts) và [audit](../apps/api/src/db/audit.ts). |
| Dữ liệu | PostgreSQL của [Docker Compose](../docker-compose.yml) tại `127.0.0.1:5440`. Mở rộng [schema Prisma](../apps/api/prisma/schema.prisma) bằng migration mới. Tách bảng Studio khỏi bảng Skill và ImportJob. |
| Model | Tái sử dụng [AiController](../apps/api/src/modules/ai.controller.ts), [trang AI Sources](../apps/web/src/pages/AiPage.vue) và [Agent hiện có](../catalog/ai-providers.json). Kiểm tra xem đã có dịch vụ gọi model thật chưa. Nếu chưa, triển khai adapter dùng chung ở mục 4. |
| Tác vụ dài | Dùng worker có hàng đợi bền vững, đề xuất PostgreSQL cho bản localhost. API ghi yêu cầu và trả ID ngay. Worker nhận việc có thời hạn, báo còn hoạt động và phục hồi sau khi khởi động lại. Tránh giữ transaction mở khi chờ model hoặc test. |
| Mã nguồn | Đặt bản làm việc trong thư mục riêng do Studio quản lý, ngoài repo TIC AI và ngoài thư mục web. DB lưu định danh, phiên bản, trạng thái và vị trí tương đối. Chỉ dịch vụ quản lý workspace được ghi tệp. |

Giữ cách khởi động bằng `pnpm dev`. Nếu thêm tiến trình, nối vào script gốc và hỗ trợ dừng gọn trên Windows. Chỉ lắng nghe loopback. Giữ kiểm tra Host, Origin, phiên đăng nhập và quyền trên cả route thường lẫn luồng sự kiện. Khi Studio tắt hoặc thiếu model, Skills Library vẫn hoạt động.

## 3. Tám chức năng bắt buộc

### 3.1 Import Project — mở dự án

| Nguồn | Hành vi cần triển khai |
|---|---|
| ZIP | Chọn hoặc kéo thả, xem trước cây tệp, chọn thư mục gốc, báo dung lượng và tệp bị bỏ qua. Hỗ trợ dự án bình thường không có `SKILL.md`. |
| Thư mục | Dùng [bộ chọn thư mục của trình duyệt](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory) và đường dẫn tương đối. Nhập bản sao của các tệp đã chọn. Nêu rõ thư mục gốc trên máy chưa bị sửa. Cung cấp tải ZIP kết quả và xuất patch để mang về dự án gốc. |
| Git | Cho nhập URL HTTPS của host được phép, chọn branch, tag hoặc commit. Lấy mã ở commit đã xác định, lưu nguồn và SHA, tạo nhánh làm việc riêng. Tối thiểu chạy thật với GitHub công khai. Với repo riêng, dùng cấu hình xác thực phía máy chủ có phạm vi phù hợp, không nhận token trong URL. |

- [Bộ đọc ZIP](../apps/api/src/modules/imports/zip.ts) và [GitHub adapter](../apps/api/src/modules/imports/github.adapter.ts) đang dành cho gói Skill. Tách tiện ích chung phù hợp. Giữ nguyên giới hạn, kiểm tra và hành vi của Import Center.
- Tạo đường tải riêng cho Studio. [API hiện tại](../apps/api/src/app.ts) giới hạn JSON 3 MB và ZIP 5 MB. Dùng tải theo luồng hoặc theo phần với hạn mức cấu hình được, kiểm tra số tệp, kích thước từng tệp, tổng byte thực sau giải nén và dung lượng đĩa. Không tăng giới hạn toàn hệ thống.
- Kiểm tra đường dẫn ở máy chủ cho mọi thao tác đọc, ghi, đổi tên, xóa và xuất. Chặn đường dẫn tuyệt đối, thoát thư mục, liên kết, junction, tên thiết bị Windows và tên trùng sau chuẩn hóa. Loại trừ bí mật, `.git` từ tệp tải lên, cache, `node_modules` và đầu ra build. Không chạy hook, script cài đặt, bộ lọc Git hay submodule khi nhập.
- Phân biệt tệp văn bản, tài sản nhị phân và tệp bị loại. Giữ nguyên byte tài sản hợp lệ khi xuất. Lập danh sách tệp đã nhập, lý do bỏ qua và phiên bản gốc bất biến. Với ZIP hoặc thư mục, tạo kho Git nội bộ có mốc gốc riêng để so sánh. Dọn dữ liệu tạm khi hủy hoặc lỗi.

### 3.2 Analyze Project — hiểu dự án

1. Duyệt toàn bộ cây hợp lệ, lập chỉ mục theo đường dẫn, loại tệp và dấu vân tay nội dung. Nhận diện monorepo, ngôn ngữ, framework, phụ thuộc, entry point, route, API, schema, test và cấu hình build. Không chạy mã dự án trong bước phân tích.
2. Tạo sơ đồ module và phụ thuộc, tóm tắt từng phần rồi tổng hợp kiến trúc. Chia nội dung theo ngân sách ngữ cảnh, truy xuất thêm đoạn liên quan theo nhiệm vụ. Cập nhật phần thay đổi và module bị ảnh hưởng khi sửa mã.
3. Mỗi kết luận quan trọng có liên kết mở đúng tệp, dòng và phiên bản. Báo rõ số tệp đã lập chỉ mục, số đã phân tích, phần bị bỏ qua và nhận định cần xác minh. Nếu thiếu model, vẫn hiện kết quả phân tích tĩnh và trạng thái AI chưa sẵn sàng.

### 3.3 Task Chat — giao việc

- Lưu hội thoại theo dự án và nhiệm vụ. Cho tham chiếu `@đường/dẫn`, vùng mã đang chọn, lỗi test hoặc tệp đính kèm. Có hai chế độ **Hỏi đáp** chỉ đọc và **Thực hiện** có thể đề xuất sửa.
- Từ yêu cầu tự nhiên, tạo kế hoạch có mục tiêu, ràng buộc, tệp dự kiến, Agent, quan hệ phụ thuộc và tiêu chí kiểm chứng. Khi thiếu quyết định có ảnh hưởng lớn, hỏi ngay trong chat. Cho sửa kế hoạch trước khi chạy.
- Trong lúc chạy, phân biệt **Hỏi tiến độ** với **Thay đổi yêu cầu**. Câu hỏi tiến độ không hủy công việc. Mỗi tin có ID để gửi lại do lỗi mạng không tạo thêm lượt chạy.

### 3.4 Multi-Agent Coding — điều phối nhiều AI

| Agent hiện có | Trách nhiệm | Đầu ra kiểm chứng được |
|---|---|---|
| `architect` | Hiểu yêu cầu, chia việc, điều chỉnh kế hoạch | Kế hoạch có phiên bản, thứ tự phụ thuộc, phạm vi từng việc |
| `code` | Triển khai logic, API và test | Bản sửa theo tệp, test liên quan |
| `design` | Giao diện và tương tác | Bản sửa UI, các trạng thái và test giao diện |
| `data` | Mô hình dữ liệu và truy vấn | Thay đổi schema, migration đề xuất và test trên DB thử nghiệm |
| `review` | Đọc diff, đối chiếu yêu cầu và kết quả kiểm tra | Nhận xét có tệp, dòng, mức độ và cách kiểm chứng |

Điều phối viên là dịch vụ trong NestJS. Mỗi công việc có Agent, model, đầu vào, phạm vi tệp, trạng thái và kết quả riêng. Có thể gán nhiều model khác nhau. Khi dùng chung model, vẫn tách ngữ cảnh và lượt gọi. Chỉ gọi Agent cần thiết. Chạy song song việc độc lập theo giới hạn máy, xếp hàng phần phụ thuộc và hiện lý do chờ.

Mỗi Agent sửa trên bản riêng từ cùng mốc, dùng [Git worktree](https://git-scm.com/docs/git-worktree) do dịch vụ quản lý hoặc bản sao cách ly. Agent gửi đề xuất có cấu trúc. Dịch vụ xác thực trước khi hợp nhất. Hai Agent hoặc người dùng cùng sửa một vùng thì hiện xung đột ba phía, cho chọn hoặc sửa thủ công. Không để kết quả tới sau ghi đè thay đổi trước.

### 3.5 Live Code Changes — theo dõi mã thay đổi

- Hiện cây tệp cập nhật theo sự kiện, trạng thái thêm, sửa, xóa, đổi tên, số dòng tăng giảm, Agent và công việc liên quan. Bấm tệp mở diff cạnh nhau hoặc theo dòng. So sánh được với mốc gốc và mốc gần nhất.
- Cho chấp nhận hoặc bỏ theo đoạn, theo tệp hoặc cả nhóm. Cho sửa tay và hoàn tác từng quyết định. Sau mỗi thay đổi, tính lại phiên bản, đánh dấu kết quả kiểm thử và phê duyệt cũ đã hết hiệu lực. Tạo điểm khôi phục trước lúc hợp nhất.
- Truyền sự kiện qua [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events). Đặt ID tăng dần trong từng lượt chạy, hỗ trợ nối lại từ `Last-Event-ID` và tải trạng thái hiện tại nếu lịch sử không còn đủ. Giao diện bỏ trùng, tải lại diff khi cần. Đóng tab không tự hủy tác vụ.
- Phát tiến độ từ thao tác thực, gồm Agent bắt đầu, phát sinh bản sửa, gặp xung đột, chạy test và chuyển trạng thái. Không phát nội dung suy luận riêng, khóa hoặc toàn bộ tệp vào dòng nhật ký.

### 3.6 Interrupt & Re-plan — chen ngang và đổi kế hoạch

| Thao tác | Cam kết của hệ thống |
|---|---|
| Tạm dừng | Ngừng giao việc mới, thu hồi quyền ghi của lượt đang xử lý, yêu cầu dừng model và runner. Chỉ hiện “Đã tạm dừng” sau khi xác nhận không còn việc nào được phép ghi. Giữ tiến độ đã hoàn thành. |
| Thay đổi yêu cầu | Lưu yêu cầu mới, đóng lượt cũ, chụp mốc hiện tại, phân loại việc giữ, bỏ và làm lại. Hiển thị thay đổi giữa hai kế hoạch và các tệp bị ảnh hưởng. |
| Tiếp tục | Tạo lượt mới từ mốc người dùng chọn, cấp quyền ghi mới, chỉ chạy phần còn cần thiết. Giữ các ràng buộc mới trong mọi việc con. |
| Hủy | Dừng việc còn chờ, hủy yêu cầu đang chạy và giải phóng tài nguyên. Cho giữ bản làm việc hoặc khôi phục mốc trước lượt chạy. Luôn bảo toàn sửa tay chưa được người dùng đồng ý bỏ. |

Điểm bắt buộc là **ngăn ghi muộn ở máy chủ**. Mỗi kết quả mang `runId`, `planVersion`, `generation` và `baseRevision`. Khi ngắt, tăng `generation` trong DB trước khi gửi tín hiệu hủy. Mọi đường ghi phải đi qua cùng khóa của workspace và kiểm tra lại quyền, trạng thái, thế hệ và phiên bản ngay trước khi công bố thay đổi. Kết quả cũ bị loại. Nếu chỉ khác bản gốc do sửa song song, thử hợp nhất ba phía rồi kiểm tra lại. Không làm mất chỉnh sửa của người dùng.

Với commit hoặc deploy đã bắt đầu, ghi trạng thái thực tế, kiểm tra kết quả và cung cấp hành động khôi phục phù hợp. Không báo đã hoàn tác chỉ vì client ngắt kết nối.

### 3.7 Testing & Security — kiểm tra tự động

- Sau khi áp dụng thay đổi, tự chạy bộ kiểm tra đã cấu hình cho loại dự án. Bản đầu cần chạy được dự án TypeScript có frontend và API. Hỗ trợ lint, typecheck, unit, integration, build và E2E khi dự án có cấu hình. Hiển thị lệnh, lý do chạy, mã thoát, thời lượng, kết quả từng bước và liên kết đến dòng lỗi.
- Kiểm tra bí mật trong diff, phụ thuộc theo lockfile, quy tắc phân tích tĩnh và thay đổi cấu hình nhạy cảm. Báo riêng lỗi có sẵn ở bản gốc nếu có dữ liệu đối chiếu. Trạng thái gồm đạt, lỗi, đã bỏ qua, bị chặn và chưa chạy. Thiếu công cụ hoặc dữ liệu kiểm tra phải được thể hiện rõ.
- Chỉ chạy mã nhập vào trong runner cách ly, theo bộ lệnh đã được cho phép. Dùng môi trường tạm với user thường, giới hạn CPU, RAM, số tiến trình, thời gian và dung lượng. Không cấp Docker socket, đặc quyền, thư mục cá nhân, DB của TIC AI hay khóa thật cho mã dự án. Tắt mạng mặc định. Nếu cần tải phụ thuộc, tách bước chuẩn bị với nguồn cho phép và cache theo lockfile. Tham khảo [quyền chạy container](https://docs.docker.com/engine/containers/run/) và [quyền điều khiển Docker](https://docs.docker.com/engine/security/).
- Khi runner chưa sẵn sàng, giữ trạng thái bị chặn và hướng dẫn khắc phục. Không tự chạy script trên máy chủ. Agent có thể đề xuất sửa lỗi rồi chạy lại trong ngân sách đã đặt. Không tự xóa test, hạ ngưỡng hay sửa cấu hình kiểm tra để báo đạt.

### 3.8 Review & Deploy — duyệt, commit và triển khai

1. **Duyệt** — tổng hợp yêu cầu mới nhất, diff đã chọn, tệp bị loại, xung đột, nhận xét, kiểm thử và cảnh báo còn tồn tại. Chặn duyệt nếu còn xung đột, kiểm tra bắt buộc chưa đạt hoặc cảnh báo nghiêm trọng chưa xử lý. Người dùng duyệt đúng phiên bản mã và kế hoạch.
2. **Commit** — hiện nhánh, tệp, nội dung commit và tác giả. Khi người dùng bấm xác nhận, tạo commit thật trên nhánh nội bộ chỉ chứa phần được duyệt. Kiểm tra cây Git trùng với bản đã kiểm thử, lưu SHA. Cho tải patch hoặc ZIP. Push lên remote là thao tác riêng có xác nhận đích, không tự push hoặc force-push.
3. **Triển khai** — mặc định triển khai thật trên localhost từ bản build đã kiểm tra của commit đó. Hiện đích, cổng, phiên bản, cấu hình và thay đổi dữ liệu dự kiến. Cần một xác nhận riêng của người có quyền. Tạo bản chạy cách ly, chỉ mở cổng loopback còn trống, kiểm tra sức khỏe rồi mới chuyển sang bản mới. Hiện URL truy cập, trạng thái và cách dừng.
4. **Khôi phục** — giữ bản tốt trước đó. Nếu bản mới không sẵn sàng, tiếp tục phục vụ bản cũ. Nút rollback phải khởi chạy lại đúng bản trước và kiểm tra sức khỏe. Nêu rõ giới hạn nếu có migration dữ liệu. Không tự đảo migration có thể làm mất dữ liệu.
5. **Mở rộng đích triển khai** — thiết kế adapter theo môi trường để có thể nối staging hoặc production khi có cấu hình. Giữ đích từ xa tắt mặc định. Tách quyền và bí mật triển khai khỏi Agent. Duyệt mã, commit, push và triển khai là các quyết định riêng.

## 4. Hợp đồng kỹ thuật

### Kết nối AI thực

- Dùng `AiAgent` → model được phân công → `AiProvider` và `modelIdentifier`. Đọc lại cấu hình khi bắt đầu mỗi việc. Model bị tắt, thiếu ID, chưa cài hoặc chưa có adapter phải có lý do và đường dẫn đến `/ai`. Cho sửa ID và kiểm tra kết nối tại đó. Giữ mặc định seed tắt nguồn.
- Ưu tiên Ollama cục bộ cho lần chạy đầu. Triển khai [liệt kê model](https://docs.ollama.com/api/tags), [gọi model](https://docs.ollama.com/api/chat) và [đầu ra có cấu trúc](https://docs.ollama.com/capabilities/structured-outputs). Dùng model đã cài, xác minh chạy tại máy theo [hướng dẫn chế độ cục bộ](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Có timeout, hủy, giới hạn số lượt, token và mức song song. Không tự chuyển mã nguồn sang nhà cung cấp khác.
- Adapter giả chỉ dùng trong test. Cho phép gán từng Agent vào model khác nhau qua cấu hình đã có. Nếu kết nối cloud, áp dụng ADR-010, cho người dùng biết đích, dữ liệu gửi đi và ngân sách, yêu cầu cho phép theo dự án trước khi truyền mã ra ngoài.
- Agent chỉ được đọc phần dự án người dùng có quyền xem và đề xuất thao tác có cấu trúc như đọc tệp, tìm kiếm, tạo patch hoặc yêu cầu chạy một bộ test có ID. Dịch vụ kiểm tra phạm vi và quyền trước khi thực hiện. Xem mã, tài liệu, bình luận và đầu ra model là dữ liệu chưa tin cậy. Không trao cho model shell tùy ý, quyền Git, quyền triển khai hoặc bí mật của máy chủ.
- Khi gắn Skill từ thư viện, chỉ dùng phiên bản đã phát hành mà người dùng được phép đọc. Ghi ID phiên bản và kiểm tra lại khi bị thu hồi. Không chạy script của Skill. Studio phải làm việc được khi thư viện còn trống.

### Dữ liệu, quyền và khôi phục

- Nhóm dữ liệu đề xuất gồm `StudioProject`, `StudioMember`, `WorkspaceRevision`, `ProjectAnalysis`, `Task`, `Message`, `PlanVersion`, `Run`, `AgentJob`, `RunEvent`, `ChangeSet`, `CheckRun`, `Approval`, `ProjectCommit`, `Deployment`. Có thể gộp khi phù hợp. Mỗi bản sửa truy ngược được tác giả, Agent, lượt chạy, tệp và mốc gốc.
- Thêm quyền tạo Studio vào [bảng phân quyền](../apps/api/src/common/access.ts). Đề xuất ban đầu cho `platform_owner`, `agent_admin` và `skill_author` tạo dự án riêng. Người tạo có đủ quyền trên dự án của mình để thử luồng một người. Chia sẻ theo thành viên với quyền xem, sửa và chạy, duyệt, commit, triển khai. Kiểm tra quyền dự án ở server cho mọi ID con, tệp, sự kiện, tải về và thao tác ghi. Quản trị model không mặc nhiên được đọc mã dự án khác.
- Lưu nội dung chat, patch và kết quả trong phạm vi dự án. Có thao tác xóa dự án kèm xác nhận và quy tắc dọn bản tạm. Audit chỉ ghi định danh, trạng thái, thời lượng và mã lỗi đã lọc. Không đưa mã, prompt, thông tin đăng nhập hoặc lỗi thô lên log. Không hiển thị HTML chưa xử lý từ tệp, model hay test.
- Với mỗi phiên bản, lưu dấu vân tay nội dung, mốc cha và danh sách thay đổi. Mọi lần chỉnh mã làm mất hiệu lực các xác nhận và kết quả kiểm tra phụ thuộc phiên bản trước. Chạy lại đúng bộ kiểm tra trên tập thay đổi cuối, kể cả khi người dùng chỉ duyệt một phần.
- Sau khi worker mất kết nối, thu hồi quyền ghi cũ. Chỉ đưa việc có thể lặp an toàn trở lại hàng đợi. Với commit hoặc deploy, đối chiếu Git và bản đang chạy theo ID thao tác trước khi thử tiếp. Khởi động lại API hoặc tải lại trang không được tạo việc trùng.

### API tối thiểu đề xuất

Các route dưới đây dùng tiền tố `/api/v1/studio`. Dùng `202` và ID cho công việc dài. Lệnh tạo công việc, commit, push, triển khai và rollback cần khóa chống gửi trùng theo người dùng, dự án và nội dung yêu cầu. Từ chối thao tác trên phiên bản cũ bằng `409` kèm phiên bản hiện tại.

| Route | Kết quả |
|---|---|
| `GET /projects`, `POST /projects`, `GET /projects/:id` | Danh sách được phép truy cập, tạo dự án hoặc xem trạng thái |
| `POST /projects/:id/imports`, `POST /projects/:id/analyses` | Nhận nguồn ZIP, thư mục hoặc Git, lập chỉ mục và phân tích |
| `GET /projects/:id/tree`, `GET /projects/:id/files/:fileId`, `PUT /projects/:id/files/:fileId` | Duyệt, đọc, lưu sửa tay có kiểm tra phiên bản |
| `POST /projects/:id/tasks`, `POST /tasks/:id/messages`, `GET /tasks/:id` | Giao việc, trao đổi, lấy lại lịch sử và kế hoạch |
| `POST /tasks/:id/runs`, `GET /runs/:id`, `GET /runs/:id/events` | Khởi chạy theo kế hoạch, lấy trạng thái, mở luồng SSE |
| `POST /runs/:id/interrupt`, `POST /runs/:id/resume`, `POST /runs/:id/cancel` | Dừng, thay đổi yêu cầu, tiếp tục từ mốc đã chọn hoặc hủy |
| `GET /runs/:id/changes`, `POST /changes/:id/decisions` | Xem diff và áp dụng, bỏ hoặc hoàn tác theo tệp hay đoạn |
| `POST /projects/:id/checks`, `GET /checks/:id`, `POST /projects/:id/approvals` | Chạy lại, xem kết quả và duyệt đúng phiên bản |
| `POST /projects/:id/commits`, `POST /projects/:id/exports`, `POST /projects/:id/pushes` | Tạo commit, xuất kết quả, đẩy nhánh khi có đích và quyền |
| `POST /projects/:id/deployments`, `GET /deployments/:id`, `POST /deployments/:id/rollback`, `POST /deployments/:id/stop` | Triển khai, theo dõi, quay lại bản trước hoặc dừng |

Ví dụ người dùng thay đổi yêu cầu qua `POST /runs/:id/interrupt`. Chọn `pause` khi chỉ muốn tạm dừng và `replan` khi cần kế hoạch mới.

```json
{
  "action": "replan",
  "expectedPlanVersion": 1,
  "message": "Giữ nguyên API, chỉ lọc trên giao diện. Không thêm thư viện."
}
```

Server trả ID thao tác và phát các sự kiện theo thứ tự. Ví dụ sau biểu diễn thời điểm kế hoạch mới đã sẵn sàng để xem. Giao diện tải chi tiết thay đổi theo ID với quyền của người đang đăng nhập.

```text
id: 84
event: plan.ready
data: {"runId":"run-17","planVersion":2,"generation":2,"state":"awaiting_confirmation"}

```

## 5. Thứ tự triển khai cho Claude Code

Mỗi mốc cần có đường đi từ giao diện xuống API, dữ liệu thực và test. Hoàn thành các mốc theo thứ tự, tiếp tục đến hết tám chức năng. Nếu đã có một phần tương đương, kiểm tra và mở rộng phần đó.

| Mốc | Sản phẩm chạy được | Điều kiện qua mốc |
|---|---|---|
| 1. Mở và hiểu dự án | Workspace, editor, ba cách import, phân tích tĩnh và AI, chat hỏi đáp | Mở repo mẫu không có Skill, bấm được liên kết từ phân tích tới mã nguồn, dự án gốc còn nguyên |
| 2. Giao việc và sửa mã | Lập kế hoạch, điều phối nhiều Agent, stream, diff, sửa tay | Hai việc độc lập tạo hai bản sửa riêng, có thể xem và xử lý xung đột |
| 3. Đổi yêu cầu | Tạm dừng, đổi kế hoạch, tiếp tục, hủy, khôi phục sau lỗi | Ca đổi yêu cầu ở mục 1 chạy được, kết quả cũ bị chặn ngay cả sau khi tải lại trang |
| 4. Kiểm thử và phát hành | Runner, báo cáo an toàn, duyệt theo phiên bản, commit, xuất, triển khai local và rollback | Chạy được bản đã duyệt ở URL local, chứng minh lỗi triển khai không làm mất bản tốt |

### Kiểm thử bắt buộc

Tạo fixture quản lý kho nhỏ có frontend, API, test và dữ liệu mẫu. Dùng cùng nội dung cho ZIP, thư mục và Git. Test tự động có adapter model xác định được kết quả và mô phỏng được phản hồi tới muộn. Chạy riêng một lượt tích hợp với model thật. Không dùng dữ liệu riêng tư của người dùng làm fixture.

- [ ] Import ba nguồn, tệp bị loại, đường dẫn sai, archive quá hạn mức, hủy giữa chừng. Đối chiếu bản gốc trước và sau.
- [ ] Phân tích có dẫn chứng. Hỏi đáp không ghi tệp. Project A không đọc, sửa, tải hoặc nhận sự kiện của project B khi chưa được chia sẻ. Cập nhật [test ma trận quyền](../apps/api/test/access.test.ts).
- [ ] Hai Agent độc lập chạy song song, việc phụ thuộc phải đợi. Tạo xung đột với sửa tay. Mất kết nối SSE rồi nối lại không nhân đôi diff.
- [ ] Cố tình cho kết quả kế hoạch v1 đến sau khi v2 đã chạy. Kiểm tra nội dung API, Git diff, hàng đợi và sự kiện. Không có thay đổi v1 lọt vào v2. Kiểm tra thêm tình huống dừng khi đang chạy test và khởi động lại worker.
- [ ] Runner thiếu, test hỏng, phát hiện bí mật, từ chối duyệt, sửa sau duyệt, bỏ một phần diff, bấm commit hai lần và tài khoản thiếu quyền deploy. Không có thao tác vượt quyền hay commit trùng.
- [ ] Triển khai bản A, thử bản B lỗi kiểm tra sức khỏe, xác nhận A còn phục vụ. Sau đó triển khai B hợp lệ, rollback về A và xác nhận nội dung qua HTTP. Dừng và dọn tài nguyên thử nghiệm.

Chạy từ thư mục gốc trên Windows theo [hướng dẫn phát triển](DEVELOPMENT.md). Nếu thêm script kiểm thử riêng cho worker hoặc runner, đưa vào quy trình kiểm thử chung và ghi lại lệnh.

```powershell
pnpm build
pnpm test
pnpm test:e2e
```

### Bàn giao

- Cập nhật [README](../README.md), [cấu hình mẫu](../apps/api/.env.example), hướng dẫn Windows và ADR cho worker, lưu trữ workspace, model và runner. Ghi cách khởi động, chọn model, chạy dự án mẫu, xử lý thiếu dịch vụ, dừng và dọn tài nguyên.
- Báo cáo theo tám chức năng ở mục 3 với trạng thái **đã kiểm chứng**, **chỉ thử bằng mô phỏng**, **bị chặn** hoặc **chưa làm**. Kèm tệp đã sửa, migration, lệnh và kết quả thực tế. Tách rõ model thật, Git thật, runner thật và triển khai localhost.
- Tiêu chí hoàn thành là người dùng thực hiện được toàn bộ ca ở mục 1 trên localhost, kiểm tra lại mã cuối cùng, commit và quay về bản tốt trước đó. Một giao diện minh họa hoặc log mô phỏng chưa đáp ứng tiêu chí này.
