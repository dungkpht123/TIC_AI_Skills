#!/usr/bin/env python3
"""Safe structural validator for a TIC skill directory. Does not execute skill scripts."""
from pathlib import Path
import json, re, sys

def main():
    if len(sys.argv) != 2:
        print("Usage: python validate_skill.py <skill-directory>")
        return 2
    root = Path(sys.argv[1]).resolve()
    if not root.is_dir():
        print("ERROR: directory not found")
        return 2
    skill_md = root / "SKILL.md"
    metadata = root / "metadata.json"
    errors = []
    if not skill_md.is_file():
        errors.append("Missing SKILL.md")
    if not metadata.is_file():
        errors.append("Missing metadata.json")
    if metadata.is_file():
        try:
            data = json.loads(metadata.read_text(encoding="utf-8"))
            required = ["schemaVersion", "skillId", "displayName", "description", "domain", "source", "license", "lifecycle"]
            for key in required:
                if key not in data:
                    errors.append(f"metadata.json missing required key: {key}")
            if "skillId" in data and not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", data["skillId"]):
                errors.append("skillId must be lowercase kebab-case")
        except Exception as exc:
            errors.append(f"Invalid metadata.json: {exc}")
    if skill_md.is_file():
        text = skill_md.read_text(encoding="utf-8")
        if not text.startswith("---\n"):
            errors.append("SKILL.md must start with YAML frontmatter")
        elif text.count("---") < 2:
            errors.append("SKILL.md frontmatter closing delimiter missing")
        if len(text) > 100_000:
            errors.append("SKILL.md exceeds starter size limit (100 KB)")
    # Reject symlinks and path escapes in the skill tree.
    for p in root.rglob("*"):
        if p.is_symlink():
            errors.append(f"Symlink not permitted in starter validator: {p.relative_to(root)}")
        try:
            p.resolve().relative_to(root)
        except ValueError:
            errors.append(f"Path escapes skill root: {p}")
    if errors:
        print("VALIDATION FAILED")
        for error in errors:
            print(f"- {error}")
        return 1
    print("STRUCTURE OK (license/security/evaluation approval still required)")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
