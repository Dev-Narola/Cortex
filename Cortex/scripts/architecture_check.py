"""CI gate for the package structure. Exits 1 and names each broken rule.

    python scripts/architecture_check.py

``src/<context>/{domain,application,infrastructure,interface}``:

1. ``domain`` imports no other layer: business rules run without a database.
2. Only ``interface`` imports ``interface``: a service never depends on a route.
3. Contexts do not import each other in a circle.

A service may use its repository class directly. An interface with exactly one
implementation would add a file and no safety; there is one (a ``Protocol``)
where several implementations exist: model providers, rerankers, storage.

``core`` is outside rule 3: ``core/dependencies.py`` wires the contexts together.
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
SHARED = {"core", "shared"}


def imports(source: str) -> set[tuple[str, ...]]:
    """Every ``src.*`` module that is imported, also inside functions."""
    found: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ImportFrom) and node.module and not node.level:
            found |= {node.module, *(f"{node.module}.{alias.name}" for alias in node.names)}
        elif isinstance(node, ast.Import):
            found |= {alias.name for alias in node.names}
    return {tuple(name.split(".")[1:]) for name in found if name.startswith("src.")}


def layer_errors(path: tuple[str, ...], imported: set[tuple[str, ...]]) -> set[str]:
    layer = path[1] if len(path) > 2 else None
    banned = {
        "domain": {"application", "infrastructure", "interface"},
        "application": {"interface"},
        "infrastructure": {"interface"},
    }.get(layer or "", set())
    return {
        f"{'/'.join(path)}: {layer} imports src.{'.'.join(module[:2])}"
        for module in imported
        if len(module) > 1 and module[1] in banned
    }


def find_cycles(edges: dict[str, set[str]]) -> set[str]:
    """Each circle once, starting at its alphabetically first context."""
    cycles: set[str] = set()

    def walk(node: str, trail: list[str]) -> None:
        for target in edges.get(node, set()):
            if target == trail[0]:
                cycles.add(" -> ".join([*trail, target]))
            elif target > trail[0] and target not in trail:
                walk(target, [*trail, target])

    for start in edges:
        walk(start, [start])
    return cycles


def check(src: Path) -> list[str]:
    errors: set[str] = set()
    edges: dict[str, set[str]] = {}
    for file in src.rglob("*.py"):
        path = file.relative_to(src).parts
        imported = imports(file.read_text(encoding="utf-8"))
        errors |= layer_errors(path, imported)
        if len(path) > 1 and path[0] not in SHARED:
            edges.setdefault(path[0], set()).update(
                {module[0] for module in imported if module} - SHARED - {path[0]}
            )
    return sorted(errors) + sorted(f"circle: {cycle}" for cycle in find_cycles(edges))


if __name__ == "__main__":
    problems = check(SRC)
    print("\n".join(problems) or "Architecture OK")
    sys.exit(bool(problems))
