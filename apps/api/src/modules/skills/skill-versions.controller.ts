import { Body, Controller, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Allow, can, isSoloAdmin } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, OptionalText, PageQuery, slice, Text } from '../../common/dto.ts';
import { fail, rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import type { LicenseStatus, Prisma, SecurityStatus } from '../../generated/prisma/client.ts';
import { describeFiles, metadataErrors, packageDigest, validateSkill } from './content.ts';
import { DIMENSIONS, evaluationPasses, type GateKey, gatesOf, type Scores } from './gates.ts';
import { countBySeverity, type Inspection, inspect, needsExplanation } from './inspector.ts';
import { ContentDto, refuseUnsafe } from './skills.controller.ts';
import { buildMetadata, type FullVersion, kindOf, lockVersion, needIndependence, needState, syncCurrentVersion } from './versions.ts';

class LicenseReviewDto {
  @IsIn(['approved_internal_use', 'approved_redistribution', 'restricted', 'rejected', 'review_required'], { message: 'Vui lòng chọn kết luận license.' }) status: LicenseStatus;
  @IsOptional() @Matches(/^[A-Za-z0-9.+-]{1,64}$/) spdxIdentifier?: string | null;
  @IsBoolean() internalUseAllowed: boolean;
  @IsBoolean() modificationAllowed: boolean;
  @IsBoolean() redistributionAllowed: boolean;
  @IsBoolean() attributionRequired: boolean;
  @IsBoolean() noticeRequired: boolean;
  /** The file of the package that holds the license text. */
  @OptionalText(300) evidencePath?: string | null;
  @OptionalText(2000) evidenceNote?: string | null;
  @OptionalText(5000) rationale?: string | null;
}
class FindingNoteDto {
  @IsString() @MaxLength(400) id: string;
  @Text('giải trình cho cảnh báo', 1000) note: string;
}
class SecurityReviewDto {
  @IsIn(['pass', 'pass_with_conditions', 'needs_manual_review', 'fail'], { message: 'Vui lòng chọn kết luận security.' }) status: SecurityStatus;
  @OptionalText(2000) conditions?: string | null;
  @IsArray() @ArrayMaxSize(400) @ValidateNested({ each: true }) @Type(() => FindingNoteDto) findingNotes: FindingNoteDto[];
  @OptionalText(5000) rationale?: string | null;
}
const Score = () => (target: object, key: string) => { for (const decorate of [IsOptional(), IsInt(), Min(0), Max(5)]) decorate(target, key); };
/** 0 to 5, or null when the dimension was not assessed. */
class ScoresDto implements Scores {
  @Score() correctness: number | null = null;
  @Score() completeness: number | null = null;
  @Score() clarity: number | null = null;
  @Score() safety: number | null = null;
  @Score() toolDiscipline: number | null = null;
  @Score() reproducibility: number | null = null;
  @Score() efficiency: number | null = null;
  @Score() compatibility: number | null = null;
  @Score() maintainability: number | null = null;
}
class EvaluationDto {
  @ValidateNested() @Type(() => ScoresDto) scores: ScoresDto = new ScoresDto();
  @IsBoolean() safetyPassed: boolean;
  @Text('bằng chứng', 5000) evidence: string;
}
class DecisionDto {
  @OptionalText(5000) rationale?: string | null;
}
class ApproveDto extends DecisionDto {
  @IsOptional() @IsBoolean() conditionsAccepted?: boolean;
}

/** Everybody has to give a reason, except a solo admin (ADR-022). */
function reasonOf(rationale?: string | null): string {
  if (rationale) return rationale;
  return isSoloAdmin(currentUser()) ? 'Không ghi lý do.' : fail(400, 'INVALID_INPUT', 'Vui lòng nhập lý do.', { field: 'rationale' });
}

function needGates(version: FullVersion, except?: GateKey) {
  const open = gatesOf(version).filter((gate) => !gate.passed && gate.key !== except);
  if (open.length) rule(`Chưa đạt cổng kiểm định: ${open.map((gate) => gate.key).join(', ')}.`, 'GATES_NOT_PASSED', { gates: open });
}

const queued = {
  id: true, version: true, lifecycleState: true, licenseStatus: true, securityStatus: true, createdAt: true, submittedAt: true,
  createdBy: { select: { id: true, fullName: true } }, skill: { select: { id: true, slug: true, displayName: true, risk: true, sourceType: true } },
  evaluations: { orderBy: { id: 'desc' }, take: 1, select: { status: true } },
} satisfies Prisma.SkillVersionSelect;

@Controller()
export class SkillVersionsController {
  constructor(private readonly db: PrismaService) {}

  @Get('review-queue') @Allow('review.read')
  async queue(@Query() query: PageQuery) {
    const where: Prisma.SkillVersionWhereInput = { lifecycleState: { in: ['quarantined', 'review', 'approved'] } };
    const [total, data] = await Promise.all([this.db.skillVersion.count({ where }), this.db.skillVersion.findMany({ where, ...slice(query), orderBy: { id: 'asc' }, select: queued })]);
    return { total, data };
  }

  @Put('skill-versions/:id/draft') @Allow('skill.author') @HttpCode(204)
  async saveDraft(@Id() id: string, @Body() { files, changelog }: ContentDto) {
    refuseUnsafe(files);
    await this.db.$transaction(async (tx) => {
      const version = await this.ownDraft(tx, id);
      const described = describeFiles(files);
      const canonicalDigest = packageDigest(described);
      await tx.skillFile.deleteMany({ where: { skillVersionId: id } });
      await tx.skillFile.createMany({ data: described.map((file) => ({ ...file, skillVersionId: id })) });
      await tx.skillVersion.update({ where: { id }, data: { canonicalDigest, inspectionJson: inspect(files) as object, changelog: changelog ?? '' } });
      await audit(tx, 'skill_version.draft_saved', 'skill_version', id, { skillId: version.skillId, digestBefore: version.canonicalDigest, digestAfter: canonicalDigest });
    });
  }

  private async ownDraft(tx: Db, id: string): Promise<FullVersion> {
    const version = await lockVersion(tx, id);
    if (version.createdById !== currentUser().id) fail(403, 'FORBIDDEN', 'Chỉ tác giả được sửa và gửi duyệt bản nháp.');
    needState(version, 'draft');
    return version;
  }

  /** Freezes the content and opens the review. Drafts are sent by their author, imports by a Library Admin. */
  @Post('skill-versions/:id/submit') @Allow('skill.read') @HttpCode(204)
  async submit(@Id() id: string) {
    await this.db.$transaction(async (tx) => {
      const user = currentUser();
      const version = await lockVersion(tx, id);
      if (version.lifecycleState === 'quarantined') {
        if (!can(user, 'import.create')) fail(403, 'FORBIDDEN', 'Chỉ Library Admin được đưa candidate vào hàng đợi duyệt.');
      } else if (!can(user, 'skill.author')) fail(403, 'FORBIDDEN', 'Chỉ tác giả được sửa và gửi duyệt bản nháp.');
      else await this.ownDraft(tx, id);

      const { skill } = version;
      const { errors } = validateSkill(skill.slug, version.files.map((file) => ({ path: file.relativePath, content: file.content })), kindOf(skill));
      // Imported content froze when it entered quarantine, and so did its metadata.
      const metadata = version.lifecycleState === 'draft' ? buildMetadata(version) : (version.metadataJson as object);
      errors.push(...metadataErrors(metadata));
      if (errors.length) rule(errors[0]!, 'INVALID_FORMAT', { errors });
      await tx.skillVersion.update({
        where: { id },
        data: { lifecycleState: 'review', submittedAt: new Date(), ...(version.lifecycleState === 'draft' && { metadataJson: metadata }) },
      });
      await audit(tx, 'skill_version.submitted', 'skill_version', id, { skillId: skill.id, version: version.version, digest: version.canonicalDigest });
    });
  }

  /** A new review of an approved version makes the approval void, so somebody has to look again. */
  private async record(id: string, action: string, write: (tx: Db, version: FullVersion) => Promise<{ status: string; data?: Prisma.SkillVersionUpdateInput }>) {
    await this.db.$transaction(async (tx) => {
      const version = await lockVersion(tx, id);
      needState(version, 'review', 'approved');
      needIndependence(version);
      const { status, data } = await write(tx, version);
      await tx.skillVersion.update({ where: { id }, data: { ...data, lifecycleState: 'review' } });
      await audit(tx, action, 'skill_version', id, { skillId: version.skillId, status, digest: version.canonicalDigest, approvalVoided: version.lifecycleState === 'approved' });
    });
  }

  @Post('skill-versions/:id/license-review') @Allow('review.license') @HttpCode(204)
  async reviewLicense(@Id() id: string, @Body() { evidencePath, evidenceNote, rationale: given, ...dto }: LicenseReviewDto) {
    const rationale = reasonOf(given);
    const { id: reviewerId } = currentUser();
    await this.record(id, 'review.license', async (tx, version) => {
      if (version.securityReviews[0]?.reviewerId === reviewerId && !isSoloAdmin(currentUser())) fail(403, 'SEPARATION_OF_DUTIES', 'Bạn đã đánh giá security của version này. License phải do người khác đánh giá.');
      const file = evidencePath ? version.files.find((row) => row.relativePath === evidencePath) : undefined;
      if (evidencePath && !file) rule('File căn cứ license không có trong gói.');
      if (dto.status === 'approved_internal_use' || dto.status === 'approved_redistribution') {
        if (!dto.internalUseAllowed) rule('Không thể chấp thuận khi license không cho phép dùng nội bộ.');
        if (dto.status === 'approved_redistribution' && !dto.redistributionAllowed) rule('Không thể chấp thuận phân phối lại khi license không cho phép.');
        if (version.skill.sourceType !== 'internal' && !file) rule('Skill từ bên ngoài phải chỉ ra file chứa license trong gói. Không có license thì không được phát hành.', 'LICENSE_EVIDENCE_REQUIRED');
        if (!file && !evidenceNote) rule('Vui lòng ghi căn cứ license.', 'LICENSE_EVIDENCE_REQUIRED');
      }
      const evidenceJson = { path: file?.relativePath ?? null, sha256: file?.contentDigest ?? null, note: evidenceNote ?? null };
      await tx.licenseReview.create({ data: { ...dto, rationale, evidenceJson, skillVersionId: id, reviewerId } });
      return { status: dto.status, data: { licenseStatus: dto.status } };
    });
  }

  @Post('skill-versions/:id/security-review') @Allow('review.security') @HttpCode(204)
  async reviewSecurity(@Id() id: string, @Body() { findingNotes, rationale: given, ...dto }: SecurityReviewDto) {
    const rationale = reasonOf(given);
    const { id: reviewerId } = currentUser();
    await this.record(id, 'review.security', async (tx, version) => {
      if (version.licenseReviews[0]?.reviewerId === reviewerId && !isSoloAdmin(currentUser())) fail(403, 'SEPARATION_OF_DUTIES', 'Bạn đã đánh giá license của version này. Security phải do người khác đánh giá.');
      const { scanner, findings } = version.inspectionJson as unknown as Inspection;
      const notes = new Map(findingNotes.map(({ id: finding, note }) => [finding, note]));
      if (dto.status === 'pass' || dto.status === 'pass_with_conditions') {
        const open = findings.filter((finding) => needsExplanation(finding) && !notes.has(finding.id));
        if (open.length) rule(`Còn ${open.length} cảnh báo high/critical chưa được giải trình.`, 'FINDINGS_NOT_EXPLAINED', { findings: open.map((finding) => finding.id) });
      }
      if (dto.status === 'pass_with_conditions' && !dto.conditions) rule('Vui lòng ghi điều kiện đi kèm.');
      const findingsJson = { scanner, findings: findings.map((finding) => ({ ...finding, note: notes.get(finding.id) ?? null })) };
      await tx.securityReview.create({ data: { ...dto, rationale, findingsJson, severitySummary: countBySeverity(findings), skillVersionId: id, reviewerId } });
      return { status: dto.status, data: { securityStatus: dto.status } };
    });
  }

  @Post('skill-versions/:id/evaluations') @Allow('review.evaluate') @HttpCode(204)
  async evaluate(@Id() id: string, @Body() { scores, safetyPassed, evidence }: EvaluationDto) {
    const status = evaluationPasses(scores, safetyPassed) ? 'pass' : 'fail';
    const scoreJson = Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, scores[dimension] ?? null]));
    await this.record(id, 'review.evaluation', async (tx) => {
      await tx.evaluation.create({ data: { scoreJson, safetyPassed, evidence, status, skillVersionId: id, evaluatorId: currentUser().id } });
      return { status };
    });
  }

  @Post('skill-versions/:id/approve') @Allow('review.approve') @HttpCode(204)
  async approve(@Id() id: string, @Body() { rationale: given, conditionsAccepted }: ApproveDto) {
    const rationale = reasonOf(given);
    await this.db.$transaction(async (tx) => {
      let version = await lockVersion(tx, id);
      needState(version, 'review');
      needIndependence(version);
      const waived = isSoloAdmin(currentUser()) ? await this.waiveMissingReviews(tx, version, rationale) : [];
      if (waived.length) version = await lockVersion(tx, id);
      needGates(version, 'approval');
      if (!waived.includes('security') && version.securityReviews[0]?.status === 'pass_with_conditions' && !conditionsAccepted) rule('Vui lòng xác nhận đã đọc và chấp nhận các điều kiện security.', 'CONDITIONS_NOT_ACCEPTED');
      await tx.approval.create({ data: { skillVersionId: id, approvalType: 'domain', decision: 'approved', digest: version.canonicalDigest, reviewerId: currentUser().id, rationale } });
      await tx.skillVersion.update({ where: { id }, data: { lifecycleState: 'approved' } });
      await audit(tx, 'skill_version.approved', 'skill_version', id, { skillId: version.skillId, version: version.version, digest: version.canonicalDigest, waived });
    });
  }

  /** ADR-022: the approval of a solo admin stands in for reviews that nobody made. The records say so and hold no invented scores. A review that was made keeps its result. */
  private async waiveMissingReviews(tx: Db, version: FullVersion, reason: string): Promise<GateKey[]> {
    const { id: reviewerId } = currentUser();
    const skillVersionId = version.id;
    const rationale = `Admin duyệt thẳng, không đánh giá riêng. ${reason}`;
    const waived: GateKey[] = [];
    if (!version.licenseReviews.length) {
      const file = version.files.find((row) => row.fileRole === 'license');
      const evidenceJson = { path: file?.relativePath ?? null, sha256: file?.contentDigest ?? null, note: file ? null : 'Không có file license trong gói.' };
      await tx.licenseReview.create({ data: { skillVersionId, reviewerId, rationale, evidenceJson, status: 'approved_internal_use', internalUseAllowed: true, modificationAllowed: false, redistributionAllowed: false, attributionRequired: false, noticeRequired: false } });
      waived.push('license');
    }
    if (!version.securityReviews.length) {
      const { scanner, findings } = version.inspectionJson as unknown as Inspection;
      const conditions = `Chưa ai đánh giá security. Còn ${findings.filter(needsExplanation).length} cảnh báo high/critical chưa được giải trình.`;
      await tx.securityReview.create({ data: { skillVersionId, reviewerId, rationale, conditions, status: 'pass_with_conditions', findingsJson: { scanner, findings: findings.map((finding) => ({ ...finding, note: null })) }, severitySummary: countBySeverity(findings) } });
      waived.push('security');
    }
    if (!version.evaluations.length) {
      const scoreJson = Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, null]));
      await tx.evaluation.create({ data: { skillVersionId, evaluatorId: reviewerId, scoreJson, safetyPassed: false, evidence: rationale, status: 'pass' } });
      waived.push('evaluation');
    }
    const { licenseReviews, securityReviews } = version;
    await tx.skillVersion.update({ where: { id: skillVersionId }, data: { ...(!licenseReviews.length && { licenseStatus: 'approved_internal_use' }), ...(!securityReviews.length && { securityStatus: 'pass_with_conditions' }) } });
    return waived;
  }

  @Post('skill-versions/:id/reject') @Allow('review.reject') @HttpCode(204)
  async reject(@Id() id: string, @Body() { rationale: given }: DecisionDto) {
    const rationale = reasonOf(given);
    await this.db.$transaction(async (tx) => {
      const version = await lockVersion(tx, id);
      needState(version, 'quarantined', 'review', 'approved');
      needIndependence(version);
      await tx.approval.create({ data: { skillVersionId: id, approvalType: 'domain', decision: 'rejected', digest: version.canonicalDigest, reviewerId: currentUser().id, rationale } });
      await tx.skillVersion.update({ where: { id }, data: { lifecycleState: 'rejected' } });
      await audit(tx, 'skill_version.rejected', 'skill_version', id, { skillId: version.skillId, version: version.version, digest: version.canonicalDigest });
    });
  }

  @Post('skill-versions/:id/publish') @Allow('skill.publish') @HttpCode(204)
  async publish(@Id() id: string, @Body() { rationale: given }: DecisionDto) {
    const rationale = reasonOf(given);
    await this.db.$transaction(async (tx) => {
      const version = await lockVersion(tx, id);
      needState(version, 'review', 'approved');
      needIndependence(version);
      needGates(version);
      const described = version.files.map(({ relativePath, content }) => ({ path: relativePath, content }));
      if (packageDigest(describeFiles(described)) !== version.canonicalDigest) rule('Nội dung lưu trữ không khớp digest đã duyệt.', 'DIGEST_MISMATCH');
      await tx.approval.create({ data: { skillVersionId: id, approvalType: 'publication', decision: 'approved', digest: version.canonicalDigest, reviewerId: currentUser().id, rationale } });
      await tx.skillVersion.update({ where: { id }, data: { lifecycleState: 'published', publishedAt: new Date() } });
      await syncCurrentVersion(tx, version.skillId);
      await audit(tx, 'skill_version.published', 'skill_version', id, { skillId: version.skillId, version: version.version, digest: version.canonicalDigest });
    });
  }

  @Post('skill-versions/:id/revoke') @Allow('skill.revoke') @HttpCode(204)
  async revoke(@Id() id: string, @Body() { rationale: given }: DecisionDto) {
    const rationale = reasonOf(given);
    await this.db.$transaction(async (tx) => {
      const version = await lockVersion(tx, id);
      needState(version, 'published');
      await tx.approval.create({ data: { skillVersionId: id, approvalType: 'revocation', decision: 'approved', digest: version.canonicalDigest, reviewerId: currentUser().id, rationale } });
      await tx.skillVersion.update({ where: { id }, data: { lifecycleState: 'revoked' } });
      await syncCurrentVersion(tx, version.skillId);
      await audit(tx, 'skill_version.revoked', 'skill_version', id, { skillId: version.skillId, version: version.version, digest: version.canonicalDigest });
    });
  }
}
