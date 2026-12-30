export interface Step { id: string; kind: string; input?: string; source?: string | null; target?: string | null; field?: string; operator?: string; value?: number; title?: string; project?: string | null; agent?: string; environment?: string; setup?: string | null; test?: string | null; maxFixes?: number }
export interface Plan { schemaVersion: 1; name: string; timezone: string; trigger: { kind: 'daily'; time: string } | { kind: 'webhook' } | { kind: 'code' }; steps: Step[] }

export const stepLabels: Record<string, string> = {
  readOrders: 'Lấy đơn hôm qua', requestOrders: 'Nhận danh sách đơn', filterPaid: 'Lọc đã thanh toán', countAndSumVnd: 'Đếm và tính tổng',
  onlyIf: 'Chỉ tiếp tục nếu', formatSalesReport: 'Soạn tin', telegramSend: 'Gửi Telegram', respondJson: 'Trả kết quả JSON',
  agentTask: 'AI sửa code', runChecks: 'Chạy test', awaitReview: 'Chờ bạn duyệt',
};
export const about: Record<string, string> = {
  readOrders: 'Đọc đơn từ nguồn đã đăng ký. Nếu nguồn lỗi hoặc thiếu dữ liệu, quy trình dừng và báo lỗi, không báo doanh thu bằng 0.',
  requestOrders: 'Nhận danh sách đơn và ngày báo cáo trong yêu cầu gửi tới webhook. Dữ liệu hỏng bị từ chối.',
  filterPaid: 'Giữ đơn đã thanh toán trong khoảng thời gian báo cáo. Đơn trả đúng 00:00 ngày kế tiếp không được tính.',
  countAndSumVnd: 'Đếm đơn và cộng số tiền nguyên VND. Không có đơn thì kết quả là 0.', onlyIf: 'Dừng quy trình khi điều kiện không đúng.',
  formatSalesReport: 'Soạn nội dung báo cáo.', telegramSend: 'Gửi tin tới nhóm Telegram đã đăng ký.', respondJson: 'Trả số đơn và tổng doanh thu cho nơi gọi webhook.',
  agentTask: 'AI làm trên bản sao của dự án trong Development Studio, không đụng tới thư mục trên máy bạn.',
  runChecks: 'Chạy trong container riêng, không thấy máy bạn. Lệnh chuẩn bị chạy với code hiện có của bạn và có mạng; sau đó mạng bị ngắt rồi thay đổi của AI mới được đưa vào và chạy test. Test hỏng thì AI nhận kết quả để sửa lại.',
  awaitReview: 'Dự án bật “Tự động duyệt” thì thay đổi đạt test được nhận luôn; test hỏng vẫn chờ bạn xem. Dự án tắt mục này thì bạn xem từng thay đổi trong Development Studio. Quy trình không tự ghi vào thư mục, commit hay push.',
};
export const triggerText = (plan: Plan) => (plan.trigger.kind === 'daily' ? `${plan.trigger.time} hằng ngày` : plan.trigger.kind === 'code' ? 'Khi giao việc hoặc có commit' : 'Khi nhận webhook');
export const agentNames: Record<string, string> = { code: 'Code Agent', design: 'Design Agent', data: 'Data Agent' };
export const environments: Record<string, string> = { node: 'Node.js 24', python: 'Python 3.13', dotnet: '.NET 9' };
export const money = (value: number) => `${value.toLocaleString('vi-VN')} VND`;
export const zoned = (value: string | null | undefined, timeZone: string) => (value ? new Date(value).toLocaleString('vi-VN', { timeZone, dateStyle: 'short', timeStyle: 'short' }) : 'Chưa có');

const fields: Record<string, string> = { source: 'nguồn đơn', target: 'nhóm nhận', title: 'tiêu đề tin', field: 'giá trị so sánh', operator: 'phép so sánh', value: 'mức',
  project: 'dự án', agent: 'Agent', environment: 'môi trường', setup: 'lệnh chuẩn bị', test: 'lệnh test', maxFixes: 'số lần AI sửa lại' };
const shown = (value: unknown) => (value === null || value === undefined ? 'chưa chọn' : String({ atLeast: 'ít nhất', atMost: 'nhiều nhất', count: 'số đơn', totalVnd: 'tổng doanh thu' }[String(value)] ?? value));
export interface Change { stepId: string | null; label: string; before: string; after: string }
/** What a person would call different. `stepId` is null for the schedule, and "" for the workflow as a whole. */
export function changesBetween(before: Plan, after: Plan): Change[] {
  const changes: Change[] = [];
  const add = (stepId: string | null, label: string, from: unknown, to: unknown) => { if (shown(from) !== shown(to)) changes.push({ stepId, label, before: shown(from), after: shown(to) }); };
  add('', 'Tên', before.name, after.name);
  add(null, 'Lịch', triggerText(before), triggerText(after));
  add(null, 'Múi giờ', before.timezone, after.timezone);
  const old = new Map(before.steps.map((step) => [step.id, step]));
  for (const step of after.steps) {
    const from = old.get(step.id);
    old.delete(step.id);
    if (from?.kind !== step.kind) add(step.id, 'Bước', from ? stepLabels[from.kind] : 'không có', `${stepLabels[step.kind]}${from ? '' : ' (mới)'}`);
    else for (const [key, label] of Object.entries(fields)) add(step.id, `${stepLabels[step.kind]}, ${label}`, from[key as keyof Step], step[key as keyof Step]);
  }
  for (const step of old.values()) add('', 'Bước', stepLabels[step.kind], 'đã bỏ');
  return changes;
}
