"""Ensure the Worker proxy has no stale names, parameters, or defaults."""
import ast
import json
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]


def test_codemode_definitions_match_python_tools():
    if shutil.which("node") is None:
        pytest.skip("Node.js required to verify Code Mode tool contract")
    # Use Node to read JavaScript module data without installing the Worker runtime.
    source = 'import {TOOL_DEFINITIONS as d} from "./src/definitions.js"; console.log(JSON.stringify(d));'
    output = subprocess.check_output(
        ["node", "--input-type=module", "-e", source],
        cwd=ROOT / "codemode-worker", text=True,
    )
    definitions = json.loads(output)
    actual = {}
    for file in (ROOT / "src" / "ecommerce_mcp" / "tools").glob("*.py"):
        tree = ast.parse(file.read_text())
        for func in ast.walk(tree):
            if not isinstance(func, ast.AsyncFunctionDef):
                continue
            if not any(isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute)
                       and dec.func.attr == "tool" for dec in func.decorator_list):
                continue
            args = func.args.args
            defaults = func.args.defaults
            defaults_by_name = {
                arg.arg: ast.literal_eval(default)
                for arg, default in zip(args[-len(defaults):], defaults)
            } if defaults else {}
            actual[func.name] = {a.arg: defaults_by_name.get(a.arg, None) for a in args}
    assert set(definitions) == set(actual)
    for name, spec in definitions.items():
        assert set(spec["args"]) == set(actual[name]), name
        for param, definition in spec["args"].items():
            if "default" in definition:
                assert definition["default"] == actual[name][param], f"{name}.{param}"
            else:
                assert actual[name][param] is None, f"{name}.{param} should be required"
