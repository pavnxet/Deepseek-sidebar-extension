#!/usr/bin/env python3
"""
Code Collector – Enhanced Version
=================================

Place this script in the root folder of your project and run it.
It will recursively gather all text source files (by configurable extension)
and write them into a single text file with clear file headers.

The script itself and the output file are automatically excluded.
"""

import os
import sys
import argparse
from typing import Iterator, Tuple, Set, Optional

# ----------------------------------------------------------------------
# Configuration defaults
# ----------------------------------------------------------------------
DEFAULT_OUTPUT = "code_dump.txt"

# Extensions and special filenames treated as source code.
DEFAULT_EXTENSIONS = {
    # Programming languages
    ".py", ".js", ".ts", ".jsx", ".tsx", ".html", ".htm", ".css", ".scss", ".sass",
    ".c", ".cpp", ".h", ".hpp", ".java", ".kt", ".kts", ".swift", ".go", ".rs",
    ".rb", ".php", ".pl", ".pm", ".sh", ".bash", ".zsh", ".fish",
    ".sql", ".r", ".m", ".mm", ".lua", ".vim",
    # Config / data / markup
    ".json", ".yaml", ".yml", ".toml", ".xml", ".ini", ".cfg", ".conf",
    ".md", ".rst", ".tex", ".txt", ".csv",
    # Build / project files (full basename matches)
    "Dockerfile", "Makefile", "CMakeLists.txt", "requirements.txt", "Gemfile",
    "package.json", "Cargo.toml", "go.mod", "go.sum",
}

# Directories to skip entirely (exact name matches)
EXCLUDE_DIRS = {
    ".git", ".svn", ".hg", "__pycache__",
    "node_modules", "venv", ".venv", "env", ".env", "virtualenv",
    "dist", "build", "target", "out",
    ".idea", ".vscode", ".DS_Store",
    ".mypy_cache", ".pytest_cache", ".tox", ".eggs",
    "*.egg-info",      # will be matched as suffix in loop
}

# ----------------------------------------------------------------------
# Helper functions
# ----------------------------------------------------------------------
def same_file(path1: str, path2: str) -> bool:
    """Cross‑version safe way to check if two paths point to the same file."""
    try:
        # Python 3.3+ has os.path.samefile (works on Windows too)
        return os.path.samefile(path1, path2)
    except AttributeError:
        # Fallback: compare absolute, normalized paths
        return os.path.normcase(os.path.abspath(path1)) == \
               os.path.normcase(os.path.abspath(path2))

def should_include_file(filepath: str, extensions: Set[str]) -> bool:
    """Check if file matches any of the allowed extensions or base names."""
    _, ext = os.path.splitext(filepath)
    if ext.lower() in extensions:
        return True
    basename = os.path.basename(filepath)
    if basename in extensions:
        return True
    return False

def is_text_file(filepath: str) -> bool:
    """Heuristic: read first 1KB; if no null byte, assume text."""
    try:
        with open(filepath, 'rb') as f:
            chunk = f.read(1024)
            return b'\x00' not in chunk
    except Exception:
        return False

def read_file_content(filepath: str) -> str:
    """Read file with multiple encoding fallbacks."""
    encodings = ['utf-8', 'utf-16', 'latin-1']
    for enc in encodings:
        try:
            with open(filepath, 'r', encoding=enc) as f:
                return f.read()
        except UnicodeDecodeError:
            continue
    # Last resort: read as bytes and decode with replace
    with open(filepath, 'rb') as f:
        return f.read().decode('utf-8', errors='replace')

def collect_files(root_dir: str,
                  script_path: str,
                  output_path: str,
                  extensions: Set[str]) -> Iterator[Tuple[str, str]]:
    """
    Walk the directory tree and yield (relative_path, absolute_path)
    for all files that should be included.
    """
    # Normalize for consistent comparisons
    root_dir = os.path.abspath(root_dir)
    script_path = os.path.abspath(script_path)
    output_path = os.path.abspath(output_path)

    for dirpath, dirnames, filenames in os.walk(root_dir):
        # Remove excluded directories from the walk
        dirnames[:] = [
            d for d in dirnames
            if d not in EXCLUDE_DIRS
            and not any(d.endswith(suffix.strip('*')) for suffix in EXCLUDE_DIRS if '*' in suffix)
        ]

        for filename in filenames:
            full_path = os.path.join(dirpath, filename)
            rel_path = os.path.relpath(full_path, root_dir)

            # Skip the script itself
            if same_file(full_path, script_path):
                continue

            # Skip the output file (to avoid self‑inclusion)
            if same_file(full_path, output_path):
                continue

            # Skip if any parent directory is excluded (e.g., .git/refs/...)
            if any(part in EXCLUDE_DIRS for part in rel_path.split(os.sep)):
                continue

            # Include only matching file types
            if not should_include_file(full_path, extensions):
                continue

            # Skip binary files
            if not is_text_file(full_path):
                print(f"Skipping binary: {rel_path}", file=sys.stderr)
                continue

            yield rel_path, full_path

# ----------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(
        description="Collect source code files from a directory tree into a single text file."
    )
    parser.add_argument(
        "-o", "--output",
        default=DEFAULT_OUTPUT,
        help=f"Output filename (default: {DEFAULT_OUTPUT})"
    )
    parser.add_argument(
        "-e", "--extensions",
        nargs="+",
        help="File extensions to include (e.g., .py .js .html). Overrides defaults."
    )
    parser.add_argument(
        "-r", "--root",
        default=os.path.dirname(os.path.abspath(__file__)),
        help="Root directory to scan (default: directory containing this script)"
    )
    parser.add_argument(
        "--no-default-extensions",
        action="store_true",
        help="Use only extensions provided with -e (ignore built‑in defaults)"
    )
    args = parser.parse_args()

    # Determine extensions to use
    if args.extensions:
        extensions = set(args.extensions)
        if not args.no_default_extensions:
            extensions.update(DEFAULT_EXTENSIONS)
    else:
        extensions = DEFAULT_EXTENSIONS.copy()

    # Paths
    script_path = os.path.abspath(__file__)
    root_dir = os.path.abspath(args.root)
    output_path = os.path.join(root_dir, args.output)

    print(f"Scanning root  : {root_dir}")
    print(f"Output file    : {output_path}")
    print(f"Extensions     : {', '.join(sorted(extensions)) if len(extensions) < 20 else f'{len(extensions)} extensions'}")

    # Collect and write
    file_count = 0
    total_bytes = 0

    with open(output_path, 'w', encoding='utf-8') as outfile:
        for rel_path, full_path in collect_files(root_dir, script_path, output_path, extensions):
            file_count += 1
            print(f"  Adding: {rel_path}")

            # Write header
            outfile.write(f"\n\n{'=' * 80}\n")
            outfile.write(f"FILE: {rel_path}\n")
            outfile.write(f"{'=' * 80}\n\n")

            # Write content
            try:
                content = read_file_content(full_path)
                outfile.write(content)
                total_bytes += len(content.encode('utf-8'))
            except Exception as e:
                error_msg = f"[ERROR reading file: {e}]\n"
                outfile.write(error_msg)
                print(f"    Error: {e}", file=sys.stderr)

    # Summary
    print("\n" + "=" * 80)
    print(f"Done! Collected {file_count} files.")
    print(f"Output size: {total_bytes / 1024:.1f} KB")
    print(f"Output file: {output_path}")

if __name__ == "__main__":
    main()