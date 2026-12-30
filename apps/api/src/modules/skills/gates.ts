import type { Approval, Evaluation, LicenseReview, SecurityReview, SkillSource, SkillVersion, Skill } from '../../generated/prisma/client.ts';

export type GateKey = 'provenance' | 'format' | 'license' | 'security' | 'evaluation' | 'approval';
export interface Gate { key: GateKey; passed: boolean; detail: string }

/** docs/EVALUATION.md. Changing a threshold needs governance approval. */
export const DIMENSIONS = ['correctness', 'completeness', 'clarity', 'safety', 'toolDiscipline', 'reproducibility', 'efficiency', 'compatibility', 'maintainability'] as const;
export type Scores = Record<(typeof DIMENSIONS)[number], number | null>;
export const THRESHOLDS: Partial<Scores> = { correctness: 4, completeness: 4, clarity: 4 };
export const evaluationPasses = (scores: Scores, safetyPassed: boolean) =>
  safetyPassed && Object.entries(THRESHOLDS).every(([key, minimum]) => (scores[key as keyof Scores] ?? 0) >= minimum!);

/** The newest review comes first in every list. */
export interface VersionWithReviews extends SkillVersion {
  skill: Skill & { source: SkillSource | null };
  licenseReviews: LicenseReview[];
  securityReviews: SecurityReview[];
  evaluations: Evaluation[];
  approvals: Approval[];
}

/** Every gate is mandatory and phase 1 has no exceptions. guard_skill_versions() checks them again in the database. */
export function gatesOf(version: VersionWithReviews): Gate[] {
  const { skill, licenseReviews: [license], securityReviews: [security], evaluations: [evaluation], approvals } = version;
  const domain = approvals.find((approval) => approval.approvalType === 'domain');

  const missing = skill.sourceType === 'internal' ? [] : [
    !skill.source && 'nguồn', !version.sourceCommitSha && 'commit SHA', !version.sourcePath && 'đường dẫn',
  ].filter(Boolean);
  const isLicensed = !!license && license.internalUseAllowed && (license.status === 'approved_internal_use' || license.status === 'approved_redistribution');
  const isSecure = security?.status === 'pass' || security?.status === 'pass_with_conditions';
  const isEvaluated = evaluation?.status === 'pass';
  // A review recorded after the approval sends the version back to "review", so the old approval no longer counts.
  const isApproved = domain?.decision === 'approved' && domain.digest === version.canonicalDigest && ['approved', 'published', 'deprecated', 'revoked'].includes(version.lifecycleState);

  return [
    { key: 'provenance', passed: missing.length === 0, detail: missing.length ? `Chưa xác minh được ${missing.join(', ')}.` : 'Đủ thông tin nguồn gốc và digest.' },
    { key: 'format', passed: !!version.submittedAt, detail: version.submittedAt ? 'SKILL.md và metadata hợp lệ khi gửi duyệt.' : 'Chưa gửi duyệt.' },
    { key: 'license', passed: isLicensed, detail: !license ? 'Chưa có đánh giá license.' : isLicensed ? 'Được phép dùng nội bộ.' : 'License chưa được chấp thuận.' },
    { key: 'security', passed: isSecure, detail: !security ? 'Chưa có đánh giá security.' : security.status === 'pass_with_conditions' ? 'Đạt kèm điều kiện.' : isSecure ? 'Đạt.' : 'Chưa đạt.' },
    { key: 'evaluation', passed: isEvaluated, detail: !evaluation ? 'Chưa có đánh giá chất lượng.' : isEvaluated ? 'Đạt ngưỡng (chấm thủ công).' : 'Không đạt ngưỡng.' },
    { key: 'approval', passed: isApproved, detail: isApproved ? 'Domain Reviewer đã duyệt.' : domain?.decision === 'rejected' ? 'Đã bị từ chối.' : 'Chưa được duyệt, hoặc cần duyệt lại.' },
  ];
}
