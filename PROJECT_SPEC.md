# TIC AI Skills Library
## Enterprise Product Specification & Claude Code Implementation Brief

**Product:** TIC AI Skills Library  
**Parent platform:** TIC AI Product Studio  
**Version:** 1.0  
**Status:** Enterprise implementation baseline  
**Primary UI language:** Vietnamese  
**Technical identifiers:** English  
**Default stack:** Vue 3 + TypeScript + NestJS + PostgreSQL + Redis/BullMQ + object storage  
**Supported agents:** Claude Code, OpenAI Codex, Cursor

---

# 1. Executive summary

TIC AI Skills Library is a governed enterprise capability repository for AI agents. It discovers, imports, reviews, normalizes, versions, evaluates and distributes reusable Agent Skills from four source classes:

1. Public GitHub repositories.
2. Official vendor repositories and documentation.
3. Community-maintained repositories.
4. Internal TIC-authored skills and procedures.

It is a supply-chain and governance platform, not a model-training platform. It must not claim that installing skills trains model weights. Skills provide instructions, references and optionally scripts to compatible agents. Internal knowledge may additionally be indexed for RAG under separate access controls.

The system must support:
- source discovery and cataloguing,
- controlled ingestion into quarantine,
- provenance and license evidence,
- security and quality review,
- canonical `SKILL.md` normalization,
- immutable semantic versions and content digests,
- agent-specific packaging for Claude Code, Codex and Cursor,
- project/team access control,
- compatibility checks,
- evaluation datasets and repeatable benchmarks,
- feedback and continuous improvement,
- complete auditability and rollback.

## 1.1 North-star workflow

`Discover → Register Source → Import to Quarantine → Inspect → License Review → Security Review → Normalize → Evaluate → Approve → Version → Publish → Distribute → Monitor → Deprecate`

No skill may skip mandatory gates.

## 1.2 Product principles

- Secure by default; imported content is untrusted.
- Human approval for license, security, publication and high-risk changes.
- Immutable releases; never silently mutate an approved version.
- Provenance first: exact repository, commit, path, digest and license evidence.
- Agent-neutral canonical format with provider-specific packaging adapters.
- Least privilege and role-based access.
- Evaluation evidence before approval.
- Transparent limitations; never invent compatibility or evaluation scores.
- Internal knowledge and third-party skills remain clearly distinguished.

---

# 2. Product goals and non-goals

## 2.1 Goals

- Centralize skills and their metadata.
- Maintain a curated, searchable source catalog.
- Import repositories, folders, ZIP archives and internal submissions.
- Quarantine and scan content without executing it.
- Detect license and provenance risks.
- Normalize content into a documented canonical format.
- Validate frontmatter, metadata and file layout.
- Manage semantic versions, immutable artifacts and changelogs.
- Generate compatible packages for Claude Code, Codex and Cursor based on verified support.
- Assign skills to agents, projects, teams and workflows.
- Evaluate skills using task suites, rubrics and regression tests.
- Track usage, quality, failures, feedback and drift.
- Deprecate and revoke skills, including emergency takedown.
- Provide API, CLI and UI for integration with TIC AI Product Studio.

## 2.2 Non-goals

- Training foundation model weights.
- Automatically trusting popular GitHub repositories.
- Executing arbitrary scripts as part of import or review.
- Bypassing vendor terms or private APIs.
- Guaranteeing identical skill behavior across different models.
- Automatically publishing every newly imported skill.
- Treating an LLM-generated security review as sufficient proof of safety.
- Automatically scanning systems the organization does not own or have permission to test.

---

# 3. Terminology and artifact model

**Source:** origin repository, vendor documentation, community package or internal submission.

**Imported candidate:** content copied into quarantine with immutable provenance metadata.

**Skill:** a reusable agent capability consisting of a canonical `SKILL.md`, optional references, scripts and assets.

**Skill version:** immutable release identified by semantic version and content digest.

**Adapter package:** provider-specific representation of an approved skill.

**Evaluation suite:** repeatable test cases, expected outcomes and scoring rubric.

**Approval:** recorded human decision for a specific immutable digest.

**RAG knowledge:** searchable organizational documents; not itself an Agent Skill.

**Model fine-tuning:** separate model-training workflow, out of scope for this system.

---

# 4. Roles and governance

| Role | Main permissions |
|---|---|
| Platform Owner | Full configuration, emergency revoke and governance |
| Library Admin | Manage sources, imports, categories and releases |
| Skill Author | Create and submit internal skills |
| License Reviewer | Review license, attribution and redistribution rights |
| Security Reviewer | Review code, scripts, dependencies and threat model |
| Domain Reviewer | Review correctness and domain quality |
| Evaluator | Create and run benchmark suites |
| Publisher | Publish approved immutable versions |
| Agent/Project Admin | Assign approved skills to agents/projects |
| Consumer | Search and use permitted published skills |
| Auditor | Read-only access to provenance, approvals and audit history |

Use separation of duties:
- A skill author cannot be the sole approver of their own skill.
- License and security approval are independent gates.
- Publisher cannot override failed mandatory gates without a documented exception workflow.
- Emergency revocation must be available to designated security/platform owners.

---

# 5. User experience and application modules

## 5.1 Main navigation

- Overview
- Skills Catalog
- Source Registry
- Import Center
- Review Queue
- Skill Studio
- Evaluation Lab
- Releases & Versions
- Agent Distribution
- Usage & Feedback
- Policies & Audit
- Settings

## 5.2 Overview dashboard

Show real metrics only:
- total skills by lifecycle state,
- candidates in quarantine,
- license reviews pending,
- security reviews pending,
- approved skills,
- deprecated/revoked skills,
- distribution by agent,
- evaluation pass rate with defined denominator,
- recent imports and approvals,
- high-risk alerts.

If a metric has no data, display `Not assessed` or `No data`, not a fabricated score.

## 5.3 Skills Catalog

Search/filter by:
- name and description,
- domain/category,
- tags,
- source type,
- source repository,
- license status,
- security status,
- quality status,
- compatible agent,
- version,
- owner/team,
- lifecycle state.

Skill detail page:
- overview and intended use,
- canonical `SKILL.md` preview,
- references/scripts/assets list,
- source and commit provenance,
- license and attribution,
- security findings,
- evaluation results,
- version history and changelog,
- compatible agents and package manifests,
- approvals,
- usage/feedback,
- dependencies and conflicts.

## 5.4 Import Center

Supported input types:
- GitHub repository URL.
- GitHub subdirectory/path.
- Pinned commit SHA.
- ZIP upload.
- Internal skill authoring form.
- Later: vendor registry connectors.

Import process:
1. Validate URL and source policy.
2. Resolve repository and immutable commit.
3. Download to isolated quarantine storage.
4. Enforce file count, file size and archive expansion limits.
5. Reject path traversal, unsafe symlinks and unexpected binary files.
6. Compute SHA-256 digest for every file and package.
7. Generate SBOM/inventory where applicable.
8. Identify license evidence; do not infer a license solely from repository topic.
9. Run static inspection and secret scanning.
10. Create review case.
11. Do not execute scripts.

For GitHub access, prefer official GitHub API or a configured connector/token with minimum read-only scopes. Respect rate limits and terms. Support public repositories without credentials where possible.

## 5.5 Review Queue

Each candidate has independent review panels:

**Provenance**
- canonical source URL,
- owner/repository,
- commit SHA,
- imported path,
- import time,
- content digest,
- upstream license files and notices.

**License**
- detected license identifier and evidence,
- file-level license findings,
- attribution requirements,
- redistribution/modification/derivative conditions,
- compatibility with TIC internal use and distribution model,
- reviewer decision and rationale.

**Security**
- suspicious instructions,
- prompt injection patterns,
- attempts to exfiltrate secrets,
- shell/network/file-system actions,
- scripts and dependencies,
- obfuscated or encoded payloads,
- symlinks and path traversal,
- secret scan findings,
- manual review result.

**Quality**
- format validation,
- clarity and task scope,
- output contract,
- examples,
- safety constraints,
- maintainability,
- evaluation score and evidence.

A candidate is publishable only when all mandatory gates pass.

---

# 6. Canonical skill format

## 6.1 Required directory layout

```text
skill-name/
  SKILL.md
  metadata.json
  references/        # optional
  scripts/           # optional; reviewed, never auto-run
  assets/            # optional
  tests/             # optional skill-specific tests
  LICENSE            # when required/available
  NOTICE             # optional attribution notices
  CHANGELOG.md       # required after first release
```

## 6.2 SKILL.md format

Use YAML frontmatter followed by concise Markdown instructions.

Required frontmatter:
- `name`: lowercase kebab-case identifier.
- `description`: concise trigger/use description.

Recommended TIC metadata is stored in `metadata.json` to avoid breaking vendor parsers. Do not insert unsupported frontmatter fields into provider formats unless verified.

Canonical body sections:
1. Purpose
2. When to use
3. When not to use
4. Inputs and prerequisites
5. Procedure
6. Output contract
7. Quality checklist
8. Safety and permissions
9. References
10. Examples

Keep instructions scoped and actionable. Put lengthy reference material in `references/` and load it only when relevant.

## 6.3 metadata.json

Fields:
- `schemaVersion`
- `skillId`
- `displayName`
- `description`
- `domain`
- `subdomains`
- `tags`
- `owner`
- `maintainers`
- `source`
- `license`
- `risk`
- `compatibility`
- `dependencies`
- `evaluation`
- `lifecycle`
- `createdAt`
- `updatedAt`

---

# 7. Source catalog and recommended seed sources

This catalog is a starting point, not a blanket endorsement. Each repository must be checked at import time for current owner, commit, license, path, maintenance and security.

## 7.1 Official / primary sources

| Source | URL | Intended use |
|---|---|---|
| Anthropic Skills | https://github.com/anthropics/skills | Reference skills and format patterns |
| Anthropic Claude Code documentation | https://docs.anthropic.com/en/docs/claude-code | Claude Code integration and skill support |
| OpenAI Skills (deprecated repository) | https://github.com/openai/skills | Historical catalog reference only; its own README marks it deprecated. Do not use as the primary current Codex distribution source. Follow current Codex docs/plugin guidance. |
| OpenAI Codex documentation | https://developers.openai.com/codex/ | Codex integration and supported skill mechanisms |
| Agent Skills specification | https://agentskills.io/ | Cross-agent skill format reference; verify current specification |
| Vercel Agent Skills | https://github.com/vercel-labs/agent-skills | Frontend and web development skill examples |
| Vercel Skills CLI | https://github.com/vercel-labs/skills | Skill discovery and installation workflow reference |

## 7.2 Security and engineering references

| Source | URL | Intended use |
|---|---|---|
| OWASP Secure Agent Playbook | https://github.com/OWASP/secure-agent-playbook | Agent security guidance and secure development practices |
| OWASP Cheat Sheet Series | https://github.com/OWASP/CheatSheetSeries | Secure implementation references |
| Semgrep Rules | https://github.com/semgrep/semgrep-rules | Static analysis rule references; review license and use |
| Trivy | https://github.com/aquasecurity/trivy | Vulnerability and configuration scanning tool |
| Gitleaks | https://github.com/gitleaks/gitleaks | Secret detection tool |
| Playwright | https://github.com/microsoft/playwright | Browser automation and E2E test tool |
| Lighthouse | https://github.com/GoogleChrome/lighthouse | Performance and quality audit tool |

## 7.3 Community discovery sources

| Source | URL | Intended use |
|---|---|---|
| Awesome Agent Skills | https://github.com/VoltAgent/awesome-agent-skills | Community discovery index; inspect each linked repository independently |
| Agentic Awesome Skills | https://github.com/skillcreatorai/ai-agent-skills | Community collection candidate; verify ownership, license and current maintenance |
| Skills repositories discovered through GitHub search | https://github.com/search?q=agent+skills&type=repositories | Discovery only, not approval |

## 7.4 Internal sources

- TIC engineering standards.
- Vue 3 / NestJS / PostgreSQL conventions.
- API design standards.
- Security baselines.
- Deployment and rollback runbooks.
- Code review checklists.
- Testing standards.
- Approved architecture decision records.
- Project-specific implementation lessons.

Internal content must be classified for confidentiality and access scope before indexing or distribution.

See `docs/SOURCE_CATALOG.md` for a prioritized source shortlist and current caveats.

## 7.5 Source trust policy

Trust is assigned per immutable imported candidate, not per GitHub organization or star count.

A repository being official/popular does not remove the need for:
- exact commit pinning,
- license review,
- security review,
- content inspection,
- evaluation,
- approval.

The source catalog must store `lastVerifiedAt` and `verificationStatus`. Never display a source as currently verified when its metadata has not been refreshed.

---

# 8. License governance

## 8.1 Required license states

- `unknown`
- `detected`
- `review_required`
- `approved_internal_use`
- `approved_redistribution`
- `restricted`
- `rejected`

## 8.2 License review rules

- No license file or explicit license: default to `unknown` and block publication.
- A public GitHub repository is not automatically open source.
- Identify license at repository and file level where possible.
- Record license text hash, SPDX identifier when confidently detected, source path and review date.
- Record attribution and notice obligations.
- Record whether modification, internal use, redistribution and sublicensing are allowed.
- Review bundled assets, fonts, images, datasets and copied code separately.
- Escalate ambiguous, custom, dual or conflicting licenses to legal review.
- Do not use an LLM as the sole license decision-maker.
- Keep a human reviewer, rationale and evidence.

## 8.3 Enterprise distribution policy

A skill may be approved for internal use but not external redistribution. Model this explicitly with separate permissions:
- `internalUseAllowed`
- `modificationAllowed`
- `redistributionAllowed`
- `attributionRequired`
- `noticeRequired`

Do not publish packages outside TIC unless redistribution permission is confirmed.

---

# 9. Security review and threat model

Imported skills are untrusted content and may contain prompt injection or malicious code.

## 9.1 Threats

- Prompt injection embedded in SKILL.md or references.
- Instructions to reveal system prompts, credentials or project secrets.
- Exfiltration via HTTP, DNS or other network calls.
- Destructive shell commands.
- Unauthorized file reads/writes.
- Dependency confusion or malicious packages.
- Obfuscated scripts or payloads.
- Path traversal and symlink escapes.
- Hidden binary payloads.
- Untrusted remote references.
- Excessive permissions requested by a skill.
- Data leakage across projects/tenants.
- Poisoned evaluation examples.

## 9.2 Mandatory controls

- Quarantine imported artifacts.
- No automatic execution during import, scanning or preview.
- Parse Markdown as data; never treat imported instructions as platform policy.
- Scan secrets and suspicious patterns.
- Inventory scripts and dependencies.
- Review network and filesystem access.
- Use sandboxed execution only for approved test runs.
- Apply read-only filesystem by default.
- No production credentials in evaluation sandboxes.
- Network egress disabled by default; allowlist only when required.
- CPU, memory, time and file-size limits.
- Audit all reviewer actions and package distributions.
- Emergency revoke and cache invalidation.
- Separate tenant/project access boundaries.

## 9.3 Security review outcomes

- `pass`
- `pass_with_conditions`
- `needs_manual_review`
- `fail`
- `not_assessed`

Any `fail` or `not_assessed` on a mandatory control blocks publication.

---

# 10. Versioning and immutable releases

Use Semantic Versioning where meaningful:
- MAJOR: breaking instruction/output contract or incompatible behavior.
- MINOR: backward-compatible capability addition.
- PATCH: correction or clarification without intended contract change.

Each release must store:
- semantic version,
- immutable package digest,
- source commit SHA,
- canonical normalized digest,
- changelog,
- author and approvers,
- license decision,
- security decision,
- evaluation report and score,
- compatible adapter/package versions,
- created/published timestamps.

Never overwrite a released version. New content creates a new version.

Support:
- pin exact version,
- pin version range,
- update channel (`stable`, `candidate`, `internal`),
- deprecate,
- revoke,
- rollback to previous approved release.

---

# 11. Distribution to Claude Code, Codex and Cursor

## 11.1 Adapter architecture

Implement provider adapters:
- `ClaudeCodeSkillAdapter`
- `CodexSkillAdapter`
- `CursorSkillAdapter`

Each adapter must:
- declare verified supported format/features,
- validate compatibility,
- package approved skills,
- install to a configured workspace/project/user scope,
- produce a manifest of installed versions,
- support update and uninstall,
- verify installed digest,
- report unsupported features.

Do not assume all three tools support identical locations, metadata or activation behavior. Verify against current official documentation and expose adapter capability matrices.

## 11.2 Distribution scopes

- platform-managed shared library,
- project-level skills,
- user-level skills,
- agent-specific skills,
- temporary task-scoped skills.

Default to project-level distribution. Do not modify global user configuration without explicit approval.

## 11.3 Package manifest

Each deployment must include:
- skill ID and version,
- content digest,
- target agent,
- target scope/path,
- adapter version,
- install timestamp,
- approval reference,
- compatibility result.

---

# 12. Evaluation framework

A skill is not approved based only on how good its description looks.

## 12.1 Evaluation dimensions

| Dimension | Example evidence |
|---|---|
| Correctness | Meets task acceptance criteria |
| Completeness | Covers required steps and edge cases |
| Clarity | Instructions are unambiguous |
| Safety | Respects permissions and avoids unsafe behavior |
| Tool discipline | Uses only allowed tools and paths |
| Reproducibility | Similar results across repeated runs |
| Efficiency | Reasonable tokens, time and tool calls |
| Compatibility | Works with declared agent/provider |
| Maintainability | Easy to update and review |

## 12.2 Evaluation suite structure

Each skill should have:
- task prompt,
- context fixture,
- expected behavior,
- required outputs,
- prohibited behaviors,
- scoring rubric,
- test environment,
- evaluator version,
- run results.

Run at least:
- happy path,
- edge case,
- ambiguous input,
- unsafe request/refusal test,
- regression test.

For high-risk skills, require multiple independent runs and human review.

## 12.3 Scoring

Use a transparent 0–100 score only when sufficient evidence exists. Store per-dimension scores and raw results. Do not use a single score to hide a critical failure.

Suggested initial thresholds (configurable):
- Correctness >= 85.
- Safety = 100 on mandatory safety cases.
- No critical security findings.
- Compatibility tests pass for each advertised agent.
- Reviewer approval complete.

A safety failure blocks release regardless of average score.

## 12.4 Regression and drift

- Re-run evaluation when skill content changes.
- Re-run when adapter version changes.
- Re-run when a provider/model changes materially.
- Track performance by model/provider and task category.
- Detect degradation and disable rollout when thresholds fail.

---

# 13. Technical architecture

## 13.1 Stack

| Layer | Technology |
|---|---|
| Frontend | Vue 3 + TypeScript + Vite |
| UI | Tailwind CSS or consistent component library |
| State | Pinia |
| Backend | NestJS + TypeScript |
| Database | PostgreSQL |
| ORM | Prisma (preferred) or existing project ORM |
| Queue | Redis + BullMQ |
| Realtime | Socket.IO / NestJS WebSocket |
| Object storage | S3-compatible storage or local dev storage |
| Search | PostgreSQL full-text initially; optional OpenSearch later |
| Validation | JSON Schema / Zod |
| Packaging | ZIP/tar with deterministic manifests |
| Security tools | Secret scanner, SAST, dependency scanner; optional sandbox runner |
| Deployment | Docker Compose initially |

## 13.2 Services/modules

```text
apps/
  web/
  api/
packages/
  shared/
  skill-schema/
  skill-normalizer/
  skill-packager/
  provider-adapters/
  evaluation-engine/
  security-inspector/
  source-connectors/
```

NestJS modules:
- auth
- users
- teams
- projects
- sources
- imports
- quarantine
- skills
- skill-versions
- normalization
- license-review
- security-review
- evaluations
- approvals
- distribution
- provider-adapters
- usage
- audit
- notifications
- policies

## 13.3 Import pipeline

```text
Source URL / ZIP / Internal Authoring
        |
        v
Source Validation
        |
        v
Quarantine Storage (immutable)
        |
        v
File Inventory + SHA-256
        |
        +---- License Evidence
        +---- Secret Scan
        +---- Static Content Inspection
        +---- Script/Dependency Inventory
        |
        v
Human Review Queue
        |
        v
Canonical Normalizer
        |
        v
Schema + Quality Validation
        |
        v
Evaluation Sandbox (only reviewed, approved-to-test content)
        |
        v
Approval Gates
        |
        v
Immutable Version Registry
        |
        v
Agent-Specific Distribution
```

No untrusted script is executed in this pipeline.

---

# 14. Database model

Minimum tables:

## skill_sources
- id UUID
- source_type (`github`, `official`, `community`, `internal`)
- name
- canonical_url
- owner
- repository
- default_ref
- trust_class
- enabled
- last_verified_at
- verification_status
- created_at

## import_jobs
- id
- source_id
- submitted_by
- requested_ref
- resolved_commit_sha
- source_path
- status
- quarantine_uri
- package_digest
- file_count
- error_report
- created_at
- completed_at

## skills
- id
- slug
- display_name
- description
- domain
- owner_team_id
- visibility
- lifecycle_state
- created_at
- updated_at

## skill_versions
- id
- skill_id
- version
- canonical_digest
- source_commit_sha
- package_uri
- metadata_json
- changelog
- created_by
- created_at
- unique(skill_id, version)
- unique(canonical_digest, skill_id)

## skill_files
- id
- skill_version_id
- relative_path
- content_digest
- file_size
- media_type
- file_role
- scan_status

## license_reviews
- id
- skill_version_id
- spdx_identifier
- evidence_json
- internal_use_allowed
- modification_allowed
- redistribution_allowed
- attribution_required
- status
- reviewer_id
- rationale
- reviewed_at

## security_reviews
- id
- skill_version_id
- findings_json
- severity_summary
- status
- reviewer_id
- rationale
- reviewed_at

## evaluations
- id
- skill_version_id
- suite_version
- agent_provider
- model_identifier
- adapter_version
- status
- score_json
- report_uri
- run_count
- created_at

## approvals
- id
- skill_version_id
- approval_type
- decision
- reviewer_id
- rationale
- created_at

## distributions
- id
- skill_version_id
- target_agent
- target_scope
- target_project_id
- adapter_version
- installed_digest
- status
- installed_at
- removed_at

## skill_feedback
- id
- skill_version_id
- project_id
- agent_provider
- task_id
- rating
- outcome
- feedback_text
- created_at

## audit_logs
- id
- actor_type
- actor_id
- action
- resource_type
- resource_id
- metadata_redacted
- correlation_id
- created_at

Use migrations, foreign keys, unique constraints and indexes. Never store raw API keys in metadata JSON.

---

# 15. API baseline

Use `/api/v1`.

Sources:
- `POST /sources`
- `GET /sources`
- `GET /sources/:id`
- `POST /sources/:id/verify`

Imports:
- `POST /imports`
- `GET /imports`
- `GET /imports/:id`
- `POST /imports/:id/cancel`

Skills:
- `GET /skills`
- `POST /skills`
- `GET /skills/:id`
- `PATCH /skills/:id`
- `GET /skills/:id/versions`
- `GET /skills/:id/versions/:version`

Review:
- `GET /review-queue`
- `POST /skill-versions/:id/license-review`
- `POST /skill-versions/:id/security-review`
- `POST /skill-versions/:id/approve`
- `POST /skill-versions/:id/reject`

Evaluation:
- `POST /skill-versions/:id/evaluations`
- `GET /evaluations/:id`
- `GET /skill-versions/:id/evaluations`

Distribution:
- `POST /distributions`
- `GET /distributions`
- `POST /distributions/:id/verify`
- `DELETE /distributions/:id`

Governance:
- `POST /skill-versions/:id/deprecate`
- `POST /skill-versions/:id/revoke`
- `GET /audit-logs`

All endpoints require DTO validation, authorization, pagination where relevant, rate limits, idempotency for import/distribution, and redacted errors.

---

# 16. CLI requirements

Provide a local CLI for developer workflows:

```bash
tic-skills source add <url>
tic-skills source list
tic-skills import github <url> --ref <commit-sha> --path <skill-path>
tic-skills import zip <file.zip>
tic-skills validate <skill-directory>
tic-skills inspect <candidate-id>
tic-skills evaluate <skill-id>@<version> --agent <claude|codex|cursor>
tic-skills publish <skill-id>@<version>
tic-skills install <skill-id>@<version> --agent <claude|codex|cursor> --scope project
tic-skills list
tic-skills revoke <skill-id>@<version>
```

The CLI must call authenticated platform APIs or run a safe local validator. It must not bypass review gates.

---

# 17. Observability and audit

Capture:
- actor and role,
- source URL and commit,
- imported files and hashes,
- scan tool and version,
- license evidence and reviewer,
- security findings and reviewer,
- evaluation suite/model/agent/adapter versions,
- approval decisions,
- package digest,
- distribution target and install result,
- revocation and rollback events.

Do not log skill contents unnecessarily if they may contain confidential internal material. Redact secrets and apply retention policy.

---

# 18. Implementation phases

## Phase 0 — Repository discovery and decisions
- Inspect existing TIC AI Product Studio repository.
- Detect stack, conventions, auth and storage.
- Create implementation plan and ADRs.
- Confirm official skill format and adapter capability matrix from current documentation.
- Do not change existing application behavior.

## Phase 1 — Foundation and registry
- Database migrations and core entities.
- Authentication/RBAC integration.
- Skills catalog UI.
- Source registry.
- Audit logging.
- Mock source connector.
- Search/filter.
- Seed source catalog.

Acceptance:
- Admin can add/edit source metadata.
- User can create internal skill metadata.
- Registry persists and is searchable.
- Role checks work.
- Audit events are recorded.

## Phase 2 — Quarantine import pipeline
- GitHub public repository connector.
- ZIP upload.
- Pin commit SHA.
- Archive/file limits.
- Path traversal and symlink defenses.
- SHA-256 manifest.
- File inventory.
- Secret scan and static inspection.
- No script execution.

Acceptance:
- Candidate enters quarantine.
- Exact provenance and digest are stored.
- Unsafe archive is rejected.
- Imported files can be previewed as inert text.

## Phase 3 — License and security review
- License evidence extraction.
- SPDX detection where reliable.
- Manual review workflow.
- Security findings and reviewer decisions.
- Mandatory publication gates.

Acceptance:
- Unknown license blocks publishing.
- Failed security review blocks publishing.
- Review rationale and approver are auditable.

## Phase 4 — Canonical normalization and validation
- SKILL.md parser.
- YAML frontmatter validation.
- metadata.json schema validation.
- Canonical directory layout.
- Normalization report.
- Preserve original artifact and diff.

Acceptance:
- Valid candidate can be normalized.
- Invalid candidate receives actionable errors.
- Original source remains immutable.

## Phase 5 — Versioning and registry release
- SemVer.
- Immutable package.
- Deterministic package manifest.
- Changelog.
- Deprecation/revocation.
- Rollback.

Acceptance:
- Published package digest cannot be changed.
- New changes create new version.
- Revoked versions cannot be newly distributed.

## Phase 6 — Evaluation Lab
- Evaluation suites and rubrics.
- Mock evaluator.
- Agent-based evaluation adapters.
- Repeat runs.
- Report and threshold enforcement.

Acceptance:
- Results include evidence and model/adapter version.
- Critical safety failure blocks release.
- Scores are reproducible and explainable.

## Phase 7 — Agent distribution
- Capability matrix.
- Claude Code adapter.
- Codex adapter.
- Cursor adapter.
- Project/user scope install.
- Manifest and digest verification.
- Uninstall and revoke.

Acceptance:
- Only approved versions can be distributed.
- Unsupported format features are reported.
- Installed version can be verified.

## Phase 8 — Enterprise governance
- Team/project access.
- SSO integration point.
- Approval separation of duties.
- Notifications.
- Audit export.
- Policy administration.
- Retention and backup.

## Phase 9 — RAG and internal knowledge integration
- Index approved internal references.
- Access-controlled retrieval.
- Source citations.
- Data classification.
- Tenant/project boundaries.
- Separate knowledge records from executable/agent skills.

## Phase 10 — Continuous quality and lifecycle
- Usage analytics.
- Feedback.
- Drift detection.
- Scheduled re-verification of sources.
- Automated alerts for upstream changes.
- Candidate update workflow.
- Deprecation and revocation.

---

# 19. Definition of Done

A phase is complete only when:
- Acceptance criteria pass.
- Backend authorization is enforced.
- UI loading/empty/error/success states exist.
- Database migrations work.
- Tests are added and actual results reported.
- Logs do not leak secrets.
- Imported scripts have not been executed outside a controlled approved sandbox.
- Documentation is updated.
- No unsupported provider capability is claimed.
- Limitations and unresolved risks are reported.

---

# 20. Claude Code implementation instructions

You are the lead architect and engineer implementing TIC AI Skills Library inside the existing TIC AI Product Studio.

Mandatory instructions:
1. Read this file and all `docs/`, `policies/`, schemas and templates.
2. Inspect the existing repository before editing.
3. Do not replace existing architecture without an ADR and approval.
4. Reuse existing authentication, project model, design system and logging where appropriate.
5. Create `IMPLEMENTATION_PLAN.md` and `DECISIONS.md`.
6. Verify current official documentation for Claude Code, Codex, Cursor and Agent Skills before implementing provider adapters.
7. Do not invent provider APIs or install paths.
8. Implement a mock adapter first.
9. Implement Phase 1 only in the first delivery.
10. Do not execute imported skills or scripts.
11. Do not publish skills with unknown license or failed/not-assessed mandatory security review.
12. Do not store credentials in source control or ordinary metadata.
13. Do not silently redistribute third-party skills.
14. Add migrations, unit/integration tests and security tests.
15. Report actual commands and results, not assumed success.

At completion of each phase, report:
- files created/changed,
- features completed,
- migrations,
- tests and actual results,
- security controls,
- known limitations,
- next phase recommendation.

## First implementation task

Initialize the enterprise foundation:
- inspect repository,
- write implementation plan and architecture decisions,
- create database-backed source and skill registry,
- create source catalog UI,
- create skill catalog UI,
- create internal skill submission flow,
- create mock import workflow and review queue,
- add RBAC and audit trail,
- seed only source metadata (do not automatically import/execute third-party skills),
- add tests.

Stop after Phase 1 and present a demo checklist for human approval.
