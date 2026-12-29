# Agent compatibility matrix

This matrix must be populated from current official documentation and integration tests. Do not assume feature parity.

| Capability | Claude Code | Codex | Cursor |
|---|---|---|---|
| Canonical SKILL.md accepted | Verify | Verify | Verify |
| Project-scoped install | Verify | Verify | Verify |
| User/global install | Verify | Verify | Verify |
| Nested skill discovery | Verify | Verify | Verify |
| Metadata extensions | Verify | Verify | Verify |
| Scripts/references | Verify | Verify | Verify |
| Enable/disable behavior | Verify | Verify | Verify |
| Version pinning by platform | TIC-managed | TIC-managed | TIC-managed |

Each adapter implementation must record:
- documentation URL,
- date verified,
- tested product version,
- tested OS,
- supported capabilities,
- unsupported capabilities,
- known limitations.

If a native skill mechanism is not supported, offer a documented alternative such as task-scoped context injection or controlled file packaging, and label it as an adapter-managed integration rather than native support.
