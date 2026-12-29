# Verified Source Shortlist — TIC AI Skills Library

**Checked:** 2026-12-29  
**Important:** A repository being official or popular is not equivalent to a security/license approval. The catalog is for discovery and review, not automatic installation.

## Priority A — Start here

| Source | URL | Why it matters | Adoption note |
|---|---|---|---|
| Anthropic Skills | https://github.com/anthropics/skills | Official examples, skill patterns, templates and specification materials. | Review individual skill folders and their notices/licenses. Anthropic states the repo contains example skills and advises testing before relying on them. |
| Vercel Agent Skills | https://github.com/vercel-labs/agent-skills | Frontend/web engineering skills and deployment workflows. | Pin commit; inspect every skill and scripts before import. |
| Vercel Skills CLI | https://github.com/vercel-labs/skills | Discovery/install CLI supporting Claude Code, Codex, Cursor and other agents. | Use as a discovery/adapter reference, not as a replacement for TIC governance. |
| OWASP Secure Agent Playbook | https://github.com/OWASP/secure-agent-playbook | Structured security plays and 18 security skills, including code security and AI agent security topics. | Treat each play/skill as candidate content; run license/security review and validate procedures in TIC's environment. |
| Microsoft Agent Skills documentation/source | https://github.com/microsoft/skills | Open Agent Skills format documentation and specification reference. | Use to validate canonical format and progressive disclosure design. |

## Priority B — Community discovery

| Source | URL | Why it matters | Adoption note |
|---|---|---|---|
| VoltAgent Awesome Agent Skills | https://github.com/VoltAgent/awesome-agent-skills | Curated directory of skills from vendor and community engineering teams. | Discovery index only. The collection itself warns that curated entries are not audited; inspect linked source repositories individually. |
| Thirtysix Awesome Agent Skills | https://github.com/thirtysix/awesome-agent-skills | Security-oriented catalog with static inspection flags and skill inventory. | Use as a security research/discovery source; flags are signals, not verdicts. |
| Seb1n Awesome AI Agent Skills | https://github.com/seb1n/awesome-ai-agent-skills | Collection of complete `SKILL.md` workflows across coding, security, data, DevOps and research. | Community source; verify commit, per-skill license, scripts and quality. |
| GitHub repository search | https://github.com/search?q=agent+skills&type=repositories | Discover new skills by domain. | Search results are untrusted candidates, not endorsements. |

## Priority C — Tooling (not Agent Skills)

These repositories are useful tools that TIC may wrap with internal skills. They are not themselves skills and should not be imported as skill packages:

- Trivy: https://github.com/aquasecurity/trivy
- Gitleaks: https://github.com/gitleaks/gitleaks
- Semgrep rules: https://github.com/semgrep/semgrep-rules
- Playwright: https://github.com/microsoft/playwright
- Lighthouse: https://github.com/GoogleChrome/lighthouse

## Codex repository warning

`https://github.com/openai/skills` is currently marked **deprecated** by its own README. Do not use it as the primary Codex distribution source. Follow current Codex documentation and its current plugin/skill-only plugin guidance; keep the Codex adapter capability-driven and verify the latest supported workflow before implementation.

## Agent Skills format

A skill is a directory centered on `SKILL.md` with YAML frontmatter (`name`, `description`) and optional `scripts/`, `references/`, and `assets/`. Progressive disclosure is important: keep the description concise, load full instructions only when activated, and keep large reference materials in separate files.

## Evidence links

- Anthropic repository description, structure, plugin installation guidance and disclaimer: https://github.com/anthropics/skills
- Vercel skills CLI supported agents and install commands: https://github.com/vercel-labs/skills
- Vercel agent skill structure and discovery index: https://github.com/vercel-labs/agent-skills
- OWASP Secure Agent Playbook describes its 18 skills and standalone plays: https://github.com/OWASP/secure-agent-playbook
- Microsoft Agent Skills docs explain the open format and `SKILL.md` structure: https://github.com/microsoft/skills
- VoltAgent collection explicitly says curated does not mean audited: https://github.com/VoltAgent/awesome-agent-skills
- OpenAI skills repository README marks the repository deprecated: https://github.com/openai/skills
