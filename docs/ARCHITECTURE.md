# Architecture

## Bounded contexts

1. Source Management — source registry, verification and connector policy.
2. Ingestion — import jobs, quarantine, immutable file inventory and digests.
3. Governance — license, security, quality reviews and approvals.
4. Skill Core — canonical skill, metadata, normalization and validation.
5. Release Management — SemVer, immutable artifacts, deprecation and revocation.
6. Evaluation — suites, fixtures, rubrics, runs and reports.
7. Distribution — provider capability adapters, packaging and installation.
8. Knowledge — access-controlled internal references and optional RAG.
9. Audit — immutable event trail and export.

## Key architecture rule

The canonical skill representation is independent of provider-specific packaging. Provider adapters translate only features they have verified. The platform stores the original imported artifact, normalized artifact and each adapter package separately, all with hashes.

## Data flow

Discover -> Register -> Import -> Quarantine -> Inspect -> Review -> Normalize -> Evaluate -> Approve -> Release -> Distribute -> Observe.

## Trust boundaries

- Browser to API.
- API to source connector.
- Quarantine storage to review service.
- Review service to evaluation sandbox.
- Platform to external agent provider.
- Platform to project/team consumer.

Treat content crossing into quarantine as untrusted. Evaluation execution occurs only in a dedicated sandbox with synthetic data and restricted network access.
