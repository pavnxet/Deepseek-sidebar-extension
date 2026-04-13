#!/usr/bin/env python3
"""
Secure Project Reconstructor (Fixed Header Parsing)
===================================================

Safely rebuilds a project from a code dump file produced by the collector.
This version uses line‑by‑line parsing to avoid regex mismatches and includes:

- Protection against path traversal attacks.
- Atomic writes via temporary files.
- Dry‑run mode and confirmation prompt.
- Proper handling of various line endings and blank lines.
"""

import os
import sys
import argparse
import tempfile
import shutil
from pathlib import Path

HEADER_SEP = "=" * 80   # Exactly 80 equal signs

# ----------------------------------------------------------------------
# Security / Safety
# ----------------------------------------------------------------------
def safe_path(output_root: str, rel_path: str) -> str:
    """
    Resolve a relative path within the output root.
    Raises ValueError if the path attempts to escape the root.
    """
    root = Path(output_root).resolve()
    target = (root / rel_path).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        raise ValueError(f"Attempted directory traversal: {rel_path}")
    return str(target)

def atomic_write(filepath: str, content: bytes, mode: int = 0o644):
    """Write content atomically using a temporary file."""
    dirname = os.path.dirname(filepath)
    with tempfile.NamedTemporaryFile(dir=dirname, delete=False) as tmp:
        tmp.write(content)
        tmp.flush()
        os.fsync(tmp.fileno())
        temp_name = tmp.name
    os.chmod(temp_name, mode)
    os.replace(temp_name, filepath)

# ----------------------------------------------------------------------
# Robust line‑by‑line parser
# ----------------------------------------------------------------------
def parse_dump_file(dump_path: str):
    """
    Yield (rel_path, content_str) pairs from the dump file.
    Uses a state machine to detect headers reliably.
    """
    with open(dump_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()

    i = 0
    while i < len(lines):
        # Skip leading empty lines
        while i < len(lines) and lines[i].strip() == "":
            i += 1

        if i >= len(lines):
            break

        # Look for header start: exactly 80 '=' chars (allow trailing whitespace)
        line = lines[i].rstrip('\n')
        if line.strip() != HEADER_SEP:
            # Not a header line – skip or error? We'll just move on.
            i += 1
            continue

        # Next line should contain "FILE: "
        i += 1
        if i >= len(lines):
            break
        file_line = lines[i].strip()
        if not file_line.startswith("FILE: "):
            # Malformed header – skip
            i += 1
            continue
        rel_path = file_line[6:].strip()   # remove "FILE: "

        # Next line should be the closing separator
        i += 1
        if i >= len(lines):
            break
        close_line = lines[i].rstrip('\n')
        if close_line.strip() != HEADER_SEP:
            # Header not properly closed – treat as content?
            # For safety, we'll skip this file.
            i += 1
            continue

        # Header found, now collect content until next header or EOF
        i += 1
        content_lines = []
        while i < len(lines):
            # Peek at next line: does it look like a new header?
            if lines[i].rstrip('\n').strip() == HEADER_SEP:
                # Check if the following line starts with "FILE: "
                if i + 1 < len(lines) and lines[i+1].strip().startswith("FILE: "):
                    # It's a new header – stop collecting
                    break
            content_lines.append(lines[i])
            i += 1

        # Join content and strip trailing whitespace but preserve internal newlines
        content = "".join(content_lines).rstrip('\n')
        yield rel_path, content

# ----------------------------------------------------------------------
# Main reconstruction
# ----------------------------------------------------------------------
def reconstruct_from_dump(
    dump_path: str,
    output_root: str,
    force_overwrite: bool = False,
    dry_run: bool = False,
    confirm: bool = False
):
    if not os.path.isfile(dump_path):
        print(f"Error: Dump file not found: {dump_path}", file=sys.stderr)
        sys.exit(1)

    if not dry_run:
        os.makedirs(output_root, exist_ok=True)

    # Pre‑scan for confirmation
    files_to_create = []
    for rel_path, _ in parse_dump_file(dump_path):
        try:
            target = safe_path(output_root, rel_path)
            exists = os.path.exists(target) if not dry_run else False
            files_to_create.append((rel_path, target, exists))
        except ValueError as e:
            print(f"Security error: {e}", file=sys.stderr)

    if confirm:
        print("Files to be created/overwritten:")
        for rel_path, _, exists in files_to_create:
            status = "OVERWRITE" if exists else "CREATE"
            print(f"  {status}: {rel_path}")
        response = input("\nProceed? [y/N] ").strip().lower()
        if response not in ('y', 'yes'):
            print("Aborted.")
            sys.exit(0)

    created = overwritten = skipped = errors = 0

    for rel_path, content in parse_dump_file(dump_path):
        try:
            target_path = safe_path(output_root, rel_path)
        except ValueError as e:
            print(f"Security error: {e}", file=sys.stderr)
            errors += 1
            continue

        file_exists = os.path.exists(target_path)
        if file_exists and not force_overwrite:
            print(f"Skipping (already exists): {rel_path}")
            skipped += 1
            continue

        if dry_run:
            action = "Would overwrite" if file_exists else "Would create"
            print(f"{action}: {rel_path}")
            if file_exists:
                overwritten += 1
            else:
                created += 1
            continue

        # Ensure parent directory exists
        os.makedirs(os.path.dirname(target_path), exist_ok=True)

        try:
            file_bytes = content.encode('utf-8')
            atomic_write(target_path, file_bytes)

            action = "Overwrote" if file_exists else "Created"
            if file_exists:
                overwritten += 1
            else:
                created += 1
            print(f"{action}: {rel_path}")

        except Exception as e:
            print(f"Error writing {rel_path}: {e}", file=sys.stderr)
            errors += 1

    print("\n" + "=" * 80)
    if dry_run:
        print("DRY RUN – No files were actually written.")
    print(f"Reconstruction complete.")
    print(f"  Created    : {created}")
    print(f"  Overwritten: {overwritten}")
    print(f"  Skipped    : {skipped}")
    if errors:
        print(f"  Errors     : {errors}")
    if not dry_run:
        print(f"Output directory: {os.path.abspath(output_root)}")

# ----------------------------------------------------------------------
# CLI
# ----------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(
        description="Securely rebuild a project from a code dump file."
    )
    parser.add_argument("dump_file", help="Path to the dump file")
    parser.add_argument(
        "-o", "--output",
        help="Output directory (default: 'restored' next to dump file)"
    )
    parser.add_argument(
        "-f", "--force",
        action="store_true",
        help="Overwrite existing files"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview without writing files"
    )
    parser.add_argument(
        "--confirm",
        action="store_true",
        help="Ask for confirmation before writing"
    )
    args = parser.parse_args()

    if args.output is None:
        dump_dir = os.path.dirname(os.path.abspath(args.dump_file))
        output_root = os.path.join(dump_dir, "restored")
    else:
        output_root = args.output

    reconstruct_from_dump(
        dump_path=args.dump_file,
        output_root=output_root,
        force_overwrite=args.force,
        dry_run=args.dry_run,
        confirm=args.confirm
    )

if __name__ == "__main__":
    main()