# Operations runbook

## Import incident
1. Stop the import job.
2. Keep candidate quarantined.
3. Preserve hashes, logs and source commit.
4. Notify security reviewer.
5. Do not execute candidate scripts.
6. Revoke any package already distributed if exposure is suspected.

## License concern
1. Freeze publication and new distribution.
2. Record affected versions/digests.
3. Escalate to legal reviewer.
4. Remove or replace content as directed.
5. Preserve audit evidence.

## Malicious skill
1. Revoke version immediately.
2. Block installation.
3. Notify project owners.
4. Identify installed copies using distribution manifests.
5. Remove or quarantine installed copies.
6. Review agent logs and possible data exposure.
7. Rotate credentials if exposure is plausible.
8. Document incident and corrective actions.

## Source update
Never update a published version in place. Import upstream changes as a new candidate pinned to a new commit, then repeat all review gates.
