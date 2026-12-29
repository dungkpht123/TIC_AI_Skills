# Imported skill security policy

## Never do during ingestion
- execute scripts,
- install dependencies,
- follow arbitrary links automatically,
- run shell commands from imported content,
- provide imported content with secrets or privileged system prompts.

## Inspect
- Markdown and frontmatter,
- scripts and executable files,
- dependencies and lockfiles,
- symlinks and path boundaries,
- encoded/obfuscated payloads,
- network calls and filesystem operations,
- credential references,
- instructions that attempt to override platform policies or exfiltrate data.

## Sandbox requirements for later evaluation
- ephemeral isolated environment,
- synthetic fixtures,
- read-only input mount,
- restricted writable output directory,
- no production credentials,
- network disabled by default,
- explicit allowlist if network is essential,
- resource/time limits,
- command allowlist,
- complete logs with secret redaction.

## Block conditions
- confirmed malicious behavior,
- secret exfiltration,
- destructive behavior outside declared scope,
- path escape,
- unresolved critical/high finding,
- mandatory review not completed.
