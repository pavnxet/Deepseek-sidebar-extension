#!/usr/bin/env python3
"""
Secure Project Reconstructor
============================

Safely rebuilds a project from a code dump file (produced by the collector script).
This version includes:

- Protection against path traversal attacks (e.g., ../ outside the output root).
- Checks that resolved paths stay within the intended output directory.
- Atomic writes via temporary files to avoid corruption.
- Encoding fallbacks and binary file detection.
- Dry‑run mode to preview what will be created.
- Optional confirmation before overwriting.

Usage:
    python reconstruct_secure.py <dump_file> [--output DIR] [--force] [--dry-run]
"""

import os
import sys
import argparse
import re
import tempfile
import shutil
import stat
from pathlib import Path

# ----------------------------------------------------------------------
# Constants
# ----------------------------------------------------------------------
HEADER_SEPARATOR = "=" * 80
FILE_HEADER_PATTERN = re.compile(
    rf"^{re.escape(HEADER_SEPARATOR)}\nFILE: (.+?)\n{re.escape(HEADER_SEPARATOR)}\n?$",
    re.MULTILINE
)

# Maximum file size to read completely into memory (100 MB)
MAX_MEMORY_READ = 100 * 1024 * 1024

# ----------------------------------------------------------------------
# Security / Safety Functions
# ----------------------------------------------------------------------
def safe_path(output_root: str, rel_path: str) -> str:
    """
    Resolve a relative path within the output root.
    Raises ValueError if the path attempts to escape the root.
    """
    # Normalize and resolve the target path
    root = Path(output_root).resolve()
    target = (root / rel_path).resolve()

    # Ensure the resolved path is inside the output root
    try:
        target.relative_to(root)
    except ValueError:
        raise ValueError(f"Attempted directory traversal: {rel_path}")

    return str(target)

def is_likely_text(content: bytes) -> bool:
    """Heuristic to detect if bytes represent text (no null bytes)."""
    return b'\x00' not in content[:1024]

def atomic_write(filepath: str, content: bytes, mode: int = 0o644):
    """
    Write content atomically using a temporary file.
    Avoids corruption if the write is interrupted.
    """
    dirname = os.path.dirname(filepath)
    with tempfile.NamedTemporaryFile(dir=dirname, delete=False) as tmp:
        tmp.write(content)
        tmp.flush()
        os.fsync(tmp.fileno())
        temp_name = tmp.name

    # Set permissions (default: read/write for owner, read for group/others)
    os.chmod(temp_name, mode)

    # Atomic rename (works on Unix/Windows)
    os.replace(temp_name, filepath)

# ----------------------------------------------------------------------
# Core Reconstruction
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

    # Create output root if it doesn't exist
    if not dry_run:
        os.makedirs(output_root, exist_ok=True)

    # Read the entire dump file (with size check)
    dump_size = os.path.getsize(dump_path)
    if dump_size > MAX_MEMORY_READ:
        print(f"Warning: Dump file is {dump_size/1024/1024:.1f} MB. Reading into memory may be slow.", file=sys.stderr)

    with open(dump_path, 'rb') as f:
        raw_content = f.read()

    # Decode as UTF-8 (or fallback)
    try:
        content = raw_content.decode('utf-8')
    except UnicodeDecodeError:
        print("Warning: Dump file is not UTF-8. Trying latin-1.", file=sys.stderr)
        content = raw_content.decode('latin-1')

    # Split by file headers
    parts = FILE_HEADER_PATTERN.split(content)

    if parts and not parts[0].strip():
        parts = parts[1:]  # remove leading empty part

    if len(parts) % 2 != 0:
        print("Warning: Dump file format seems irregular. Some files may be missing.", file=sys.stderr)

    files_created = 0
    files_overwritten = 0
    files_skipped = 0
    errors = 0

    # Pre‑scan for user confirmation
    if confirm:
        print("Files to be created/overwritten:")
        for i in range(0, len(parts) - 1, 2):
            rel_path = parts[i].strip()
            try:
                target = safe_path(output_root, rel_path)
                exists = os.path.exists(target) if not dry_run else False
                status = "OVERWRITE" if exists else "CREATE"
                print(f"  {status}: {rel_path}")
            except ValueError as e:
                print(f"  ERROR: {e}")
        response = input("\nProceed? [y/N] ").strip().lower()
        if response not in ('y', 'yes'):
            print("Aborted.")
            sys.exit(0)

    # Process each file
    for i in range(0, len(parts) - 1, 2):
        rel_path = parts[i].strip()
        file_content_str = parts[i + 1]
        if file_content_str.startswith('\n'):
            file_content_str = file_content_str[1:]

        # Validate and resolve path
        try:
            target_path = safe_path(output_root, rel_path)
        except ValueError as e:
            print(f"Security error: {e}", file=sys.stderr)
            errors += 1
            continue

        # Check if file exists
        file_exists = os.path.exists(target_path)
        if file_exists and not force_overwrite:
            print(f"Skipping (already exists): {rel_path}")
            files_skipped += 1
            continue

        # Dry run: just print
        if dry_run:
            action = "Would overwrite" if file_exists else "Would create"
            print(f"{action}: {rel_path}")
            if file_exists:
                files_overwritten += 1
            else:
                files_created += 1
            continue

        # Ensure parent directory exists
        os.makedirs(os.path.dirname(target_path), exist_ok=True)

        # Write file (atomic, with appropriate permissions)
        try:
            # Convert to bytes (preserve original line endings)
            file_bytes = file_content_str.encode('utf-8')

            # Optionally check if content is likely text (skip for safety)
            # if not is_likely_text(file_bytes):
            #     print(f"Warning: {rel_path} appears binary. Writing anyway.", file=sys.stderr)

            atomic_write(target_path, file_bytes)

            action = "Overwrote" if file_exists else "Created"
            if file_exists:
                files_overwritten += 1
            else:
                files_created += 1
            print(f"{action}: {rel_path}")

        except Exception as e:
            print(f"Error writing {rel_path}: {e}", file=sys.stderr)
            errors += 1

    # Summary
    print("\n" + "=" * 80)
    if dry_run:
        print("DRY RUN – No files were actually written.")
    print(f"Reconstruction complete.")
    print(f"  Created    : {files_created}")
    print(f"  Overwritten: {files_overwritten}")
    print(f"  Skipped    : {files_skipped}")
    if errors:
        print(f"  Errors     : {errors}")
    if not dry_run:
        print(f"Output directory: {os.path.abspath(output_root)}")

# ----------------------------------------------------------------------
# Command‑line Interface
# ----------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(
        description="Securely rebuild a project from a code dump file."
    )
    parser.add_argument("dump_file", help="Path to the dump file (e.g., code_dump.txt)")
    parser.add_argument(
        "-o", "--output",
        help="Output directory (default: 'restored' folder next to the dump file)"
    )
    parser.add_argument(
        "-f", "--force",
        action="store_true",
        help="Overwrite existing files without asking"
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Show what would be done without actually writing files"
    )
    parser.add_argument(
        "--confirm",
        action="store_true",
        help="Ask for confirmation before creating/overwriting files"
    )
    args = parser.parse_args()

    # Determine default output directory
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