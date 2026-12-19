"""The backend's own requirements file, which a host installs to run the API."""

import ast
import re
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent


def packages(path: Path) -> set[str]:
    """The package names in a requirements file, without extras, versions or options."""
    lines = (line.strip() for line in path.read_text().splitlines())
    return {
        re.split(r"[^\w.-]", line)[0].lower()
        for line in lines
        if line and line[0] not in "#-"
    }


def test_runtime_requirements_cover_every_import():
    imported = set()
    for source in (BACKEND / "app").rglob("*.py"):
        for node in ast.walk(ast.parse(source.read_text())):
            if isinstance(node, ast.Import):
                imported |= {alias.name.split(".")[0] for alias in node.names}
            elif isinstance(node, ast.ImportFrom) and node.level == 0:
                imported.add(node.module.split(".")[0])
    third_party = imported - sys.stdlib_module_names
    assert "fastapi" in third_party
    assert third_party <= packages(BACKEND / "requirements.txt")


def test_runtime_requirements_include_the_server_but_no_development_tools():
    runtime = packages(BACKEND / "requirements.txt")
    assert "uvicorn" in runtime
    assert runtime.isdisjoint({"pytest", "httpx", "ruff", "soundfile"})


def test_development_requirements_build_on_the_runtime_ones():
    root = ROOT / "requirements.txt"
    assert "-r backend/requirements.txt" in root.read_text().splitlines()
    assert packages(root).isdisjoint(packages(BACKEND / "requirements.txt"))


@pytest.mark.parametrize("name", ["requirements.txt", "backend/requirements.txt"])
def test_every_requirement_is_pinned_to_an_exact_version(name):
    lines = [line.strip() for line in (ROOT / name).read_text().splitlines()]
    requirements = [line for line in lines if line and line[0] not in "#-"]
    assert requirements
    for line in requirements:
        assert re.fullmatch(r"[\w.-]+(\[[\w,-]+\])?==\d+(\.\d+)+", line), line
