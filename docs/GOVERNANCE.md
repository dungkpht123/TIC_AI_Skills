# Governance model

## Mandatory gates

A release is eligible for publication only when:
- provenance is complete,
- license decision permits the intended use,
- security review is pass or approved pass-with-conditions,
- schema and format validation pass,
- evaluation thresholds pass,
- required domain reviewer approves,
- publisher records release.

## Separation of duties

Skill author must not be sole approver. License and security reviewers are distinct roles. High-risk exceptions require two authorized approvers and a documented expiry date.

## Exceptions

Exceptions must specify:
- affected skill/version/digest,
- policy control being waived,
- business justification,
- compensating control,
- approvers,
- expiry date,
- review date.

No exception can authorize unlawful redistribution or execution against unauthorized targets.

## Revocation

Security or legal owner can revoke a version. Revocation:
- blocks new installations,
- marks existing installations for removal/update,
- emits an event to connected projects,
- preserves audit evidence,
- allows rollback to a known-good approved version.
