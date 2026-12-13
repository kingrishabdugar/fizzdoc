"""Fizzdoc's file tools from Python. Every call runs the bundled fizzdoc program on your own
computer: files are read from disk and new files are written next to them. Nothing is uploaded.

    import fizzdoc
    fizzdoc.merge("a.pdf", "b.pdf", output="both.pdf")
    fizzdoc.split("big.pdf", every=10)
    fizzdoc.unlock("locked.pdf", password="secret")
    fizzdoc.trim("song.mp3", start="0:30", end="1:45")
    fizzdoc.to_text("report.pdf", format="md")

Any command from `fizzdoc --help` works: dashes become underscores (page-numbers -> page_numbers),
options become keyword arguments. Each call returns the result as a dict ("written", "summary", "notes").
"""
import json
import os
import subprocess
import sys

_BIN = os.path.join(os.path.dirname(__file__), "bin", "fizzdoc.exe" if os.name == "nt" else "fizzdoc")


class FizzdocError(Exception):
    """The tool could not finish: a wrong password, a bad page range, a missing file."""


def run(command, *files, **options):
    """Runs one fizzdoc command and returns its JSON result."""
    args = [_BIN, command, *map(str, files), "--json"]
    for key, value in options.items():
        if value is not None and value is not False:
            args.append("--" + key.replace("_", "-"))
            if value is not True:
                args.append(",".join(map(str, value)) if isinstance(value, (list, tuple)) else str(value))
    done = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        raise FizzdocError((done.stderr or done.stdout).strip())
    return json.loads(done.stdout)


def __getattr__(name):
    if name.startswith("_"):
        raise AttributeError(name)
    return lambda *files, **options: run(name.replace("_", "-"), *files, **options)


def main():
    sys.exit(subprocess.call([_BIN, *sys.argv[1:]]))


def mcp():
    """Runs the MCP server (stdio) for AI agents: the fizzdoc-mcp command."""
    sys.exit(subprocess.call([_BIN, "mcp", *sys.argv[1:]]))
