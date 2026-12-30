export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'plain';
type Labels = Record<string, [string, Tone]>;

export const lifecycle: Labels = {
  draft: ['Bản nháp', 'plain'], quarantined: ['Cách ly', 'warn'], review: ['Đang duyệt', 'info'], approved: ['Đã duyệt', 'info'], published: ['Đã phát hành', 'ok'],
  deprecated: ['Ngừng khuyến nghị', 'warn'], revoked: ['Đã thu hồi', 'bad'], rejected: ['Bị từ chối', 'bad'],
};
export const licenseStatus: Labels = {
  unknown: ['Chưa rõ', 'plain'], detected: ['Đã phát hiện', 'warn'], review_required: ['Cần xem xét', 'warn'], approved_internal_use: ['Dùng nội bộ', 'ok'],
  approved_redistribution: ['Được phân phối lại', 'ok'], restricted: ['Bị hạn chế', 'bad'], rejected: ['Không chấp thuận', 'bad'],
};
export const securityStatus: Labels = {
  not_assessed: ['Chưa đánh giá', 'plain'], needs_manual_review: ['Cần xem thêm', 'warn'], pass: ['Đạt', 'ok'], pass_with_conditions: ['Đạt có điều kiện', 'ok'], fail: ['Không đạt', 'bad'],
};
export const evaluationStatus: Labels = { pass: ['Đạt', 'ok'], fail: ['Không đạt', 'bad'] };
export const verification: Labels = { unverified: ['Chưa xác minh', 'plain'], verified: ['Đã xác minh', 'ok'], stale: ['Cần xác minh lại', 'warn'], blocked: ['Bị chặn', 'bad'] };
export const importStatus: Labels = { completed: ['Đã vào cách ly', 'ok'], rejected: ['Bị từ chối', 'bad'] };
export const runStatus: Labels = { running: ['Đang làm', 'info'], completed: ['Xong', 'ok'], failed: ['Lỗi', 'bad'], cancelled: ['Đã dừng', 'plain'] };
export const automationState: Labels = { off: ['Chưa bật', 'plain'], running: ['Đang chạy', 'ok'], paused: ['Đã tạm dừng', 'warn'], needs_check: ['Cần đối chiếu', 'bad'] };
export const codeStatus: Labels = { running: ['Đang làm', 'info'], review: ['Chờ bạn duyệt', 'warn'], passed: ['Đạt', 'ok'], failed: ['Không xong', 'bad'], cancelled: ['Đã dừng', 'plain'] };
export const codeTrigger: Record<string, string> = { button: 'Giao trực tiếp', webhook: 'Webhook', commit: 'Commit' };
export const checkStatus: Record<string, string> = { running: 'đang chạy', passed: 'đạt', failed: 'hỏng', error: 'không chạy được' };
export const operationState: Labels = { publish: ['Đang công bố', 'info'], pause: ['Đang tạm dừng', 'info'], resume: ['Đang bật lại', 'info'], design: ['AI đang soạn', 'info'] };
export const revisionStatus: Labels = {
  incomplete: ['Nháp, còn thiếu', 'warn'], valid: ['Hợp lệ, chưa thử', 'plain'], testing: ['Đang chạy thử', 'info'], failed: ['Thử lỗi', 'bad'], passed: ['Thử đạt', 'ok'], stale: ['Cần thử lại', 'warn'], approved: ['Đã duyệt', 'ok'],
};
export const executionStatus: Labels = { new: ['Đang chờ', 'plain'], waiting: ['Đang chờ', 'plain'], running: ['Đang chạy', 'info'], success: ['Thành công', 'ok'], error: ['Lỗi', 'bad'], crashed: ['Lỗi', 'bad'], canceled: ['Đã huỷ', 'plain'] };
export const revisionOrigin: Record<string, string> = { template: 'Từ mẫu', form: 'Sửa bằng biểu mẫu', ai: 'AI soạn', rollback: 'Quay lại bản cũ' };
export const risk: Labels = { low: ['Thấp', 'ok'], medium: ['Trung bình', 'info'], high: ['Cao', 'warn'], critical: ['Nghiêm trọng', 'bad'] };
export const sourceType: Labels = { github: ['GitHub', 'plain'], official: ['Chính thức', 'info'], community: ['Cộng đồng', 'plain'], internal: ['Nội bộ', 'ok'] };
export const trustClass: Labels = { official: ['Chính thức', 'info'], curated: ['Tuyển chọn', 'info'], community: ['Cộng đồng', 'plain'], internal: ['Nội bộ', 'ok'] };
export const visibility: Labels = { organization: ['Toàn tổ chức', 'plain'], team: ['Trong nhóm', 'plain'] };
export const roles: Record<string, string> = {
  platform_owner: 'Platform Owner', library_admin: 'Library Admin', skill_author: 'Skill Author', license_reviewer: 'License Reviewer', security_reviewer: 'Security Reviewer',
  domain_reviewer: 'Domain Reviewer', evaluator: 'Evaluator', publisher: 'Publisher', agent_admin: 'Agent/Project Admin', consumer: 'Consumer', auditor: 'Auditor',
};
export const gates: Record<string, string> = { provenance: 'Nguồn gốc', format: 'Định dạng', license: 'License', security: 'Security', evaluation: 'Chất lượng', approval: 'Phê duyệt' };
export const dimensions: Record<string, string> = {
  correctness: 'Đúng', completeness: 'Đầy đủ', clarity: 'Rõ ràng', safety: 'An toàn', toolDiscipline: 'Dùng công cụ đúng mực', reproducibility: 'Lặp lại được',
  efficiency: 'Hiệu quả', compatibility: 'Tương thích', maintainability: 'Dễ bảo trì',
};
export const actions: Record<string, string> = {
  'auth.login': 'Đăng nhập', 'auth.logout': 'Đăng xuất', 'auth.login_failed': 'Đăng nhập thất bại', 'auth.password_changed': 'Đổi mật khẩu', 'access.denied': 'Bị từ chối quyền',
  'user.created': 'Tạo tài khoản', 'user.updated': 'Sửa tài khoản', 'team.created': 'Tạo nhóm', 'source.created': 'Thêm nguồn', 'source.updated': 'Sửa nguồn', 'source.verified': 'Ghi nhận xác minh nguồn',
  'import.quarantined': 'Import vào cách ly', 'import.rejected': 'Import bị từ chối', 'skill.created': 'Tạo skill', 'skill.updated': 'Sửa thông tin skill', 'skill_version.created': 'Tạo version',
  'skill_version.draft_saved': 'Lưu bản nháp', 'skill_version.submitted': 'Gửi duyệt', 'review.license': 'Đánh giá license', 'review.security': 'Đánh giá security', 'review.evaluation': 'Đánh giá chất lượng',
  'skill_version.approved': 'Phê duyệt', 'skill_version.rejected': 'Từ chối', 'skill_version.published': 'Phát hành', 'skill_version.revoked': 'Thu hồi',
  'ai_provider.created': 'Thêm nguồn AI', 'ai_provider.updated': 'Bật/tắt nguồn AI', 'ai_model.created': 'Thêm model', 'ai_model.updated': 'Sửa model', 'ai_agent.assigned': 'Phân công model',
  'studio_project.created': 'Kết nối thư mục', 'studio_project.synced': 'Đọc lại thư mục', 'studio_project.written': 'Ghi vào thư mục', 'studio_project.deleted': 'Xoá dự án Studio', 'studio_project.consent_changed': 'Đổi quyền gửi file ra ngoài',
  'studio_run.started': 'Giao việc cho Agent', 'studio_run.completed': 'Agent làm xong', 'studio_run.failed': 'Agent gặp lỗi', 'studio_run.cancelled': 'Dừng Agent', 'studio_change.accepted': 'Chấp nhận thay đổi', 'studio_change.rejected': 'Bỏ thay đổi',
  'automation_workflow.created': 'Tạo quy trình', 'automation_workflow.consent_changed': 'Đổi quyền gửi mô tả ra ngoài', 'automation_workflow.state_changed': 'Trạng thái quy trình đổi trong n8n',
  'automation_revision.created': 'Tạo phiên bản quy trình', 'automation_revision.approved': 'Duyệt quy trình', 'automation_review.requested': 'Gửi yêu cầu duyệt quy trình',
  'automation_design.started': 'Nhờ AI soạn quy trình', 'automation_design.done': 'AI soạn xong quy trình', 'automation_design.failed': 'AI soạn quy trình bị lỗi',
  'automation_test.started': 'Chạy thử quy trình', 'automation_test.passed': 'Thử quy trình đạt', 'automation_test.failed': 'Thử quy trình lỗi',
  'automation_publish.done': 'Bật quy trình', 'automation_publish.failed': 'Bật quy trình lỗi', 'automation_publish.needs_check': 'Chờ đối chiếu khi bật quy trình',
  'automation_pause.done': 'Tạm dừng quy trình', 'automation_pause.failed': 'Tạm dừng quy trình lỗi', 'automation_pause.needs_check': 'Chờ đối chiếu khi tạm dừng quy trình',
  'automation_resume.done': 'Bật lại quy trình', 'automation_resume.failed': 'Bật lại quy trình lỗi', 'automation_resume.needs_check': 'Chờ đối chiếu khi bật lại quy trình',
  'automation_workflow.key_made': 'Tạo khoá khởi động quy trình', 'automation_job.started': 'Bắt đầu việc tự động', 'automation_job.review': 'Việc tự động chờ duyệt', 'automation_job.passed': 'Commit đạt test',
  'automation_job.failed': 'Việc tự động không xong', 'automation_job.cancelled': 'Dừng việc tự động',
  'automation_connection.created': 'Thêm kết nối quy trình', 'automation_connection.updated': 'Sửa kết nối quy trình',
};
export const time = (value: string | null | undefined) => (value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : 'Chưa có');
