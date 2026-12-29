#!/usr/bin/env python3
"""Create a SHA-256 file manifest for a skill folder. Does not execute files."""
from pathlib import Path
import hashlib, json, sys

def main():
    if len(sys.argv) != 2:
        print("Usage: python hash_manifest.py <skill-directory>")
        return 2
    root = Path(sys.argv[1]).resolve()
    if not root.is_dir():
        print("Directory not found")
        return 2
    records = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise SystemExit(f"Symlink rejected: {path}")
        if path.is_file():
            rel = path.relative_to(root).as_posix()
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            records.append({"path": rel, "sha256": digest, "size": path.stat().st_size})
    print(json.dumps({"algorithm":"sha256","files":records}, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
