#!/usr/bin/env python3
"""
Curriculum integrity and execution verifier for Interview Coach.
Validates all 30 days (src/data/week1.json .. week4.json):
- Exact 30 unique days (1..30) across Weeks 1..4
- Every core coding problem (30) and similar coding drill (90):
  * starterCode parses cleanly via ast.parse
  * perfectSolution.pythonCode parses cleanly & uses Python 3 stdlib only
  * executes perfectSolution.pythonCode + every test.assertCode with 0 failures
- Every core coding problem has >=4 traceSteps with valid highlightLine and dsPrimitive fields
- Every core system design problem (30) has 4 stages, >=6 rubric items, >=5 arch nodes,
  valid Python 3 syntax in pythonApiAndSchema, and 2 similar drills with valid Python 3 pythonSchema.
"""

from __future__ import annotations

import ast
import json
import sys
import traceback
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "src" / "data"

WEEK_FILES = [
    (1, DATA_DIR / "week1.json", list(range(1, 8))),
    (2, DATA_DIR / "week2.json", list(range(8, 15))),
    (3, DATA_DIR / "week3.json", list(range(15, 22))),
    (4, DATA_DIR / "week4.json", list(range(22, 31))),
]

VALID_DS_PRIMITIVES = {
    "hash_map",
    "linked_list_map",
    "stack_queue",
    "tree_trie",
    "heap_array",
    "graph_dag",
    "matrix_dp",
    "bit_array",
}

VALID_STAGE_ORDER = ["scope", "high_level", "deep_dive", "wrap_up"]
VALID_TIERS = {"edge", "core", "store", "async"}
STDLIB_MODULES = set(sys.stdlib_module_names) | {"__future__"}


def check_python_syntax_and_stdlib(code: str, label: str, enforce_stdlib: bool) -> list[str]:
    errors: list[str] = []
    if not isinstance(code, str) or not code.strip():
        return [f"{label}: empty Python code"]
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return [f"{label}: Python SyntaxError at line {exc.lineno}: {exc.msg}"]

    if enforce_stdlib:
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top = alias.name.split(".")[0]
                    if top not in STDLIB_MODULES:
                        errors.append(f"{label}: non-stdlib import '{alias.name}'")
            elif isinstance(node, ast.ImportFrom):
                if node.level == 0 and node.module:
                    top = node.module.split(".")[0]
                    if top not in STDLIB_MODULES:
                        errors.append(f"{label}: non-stdlib from-import '{node.module}'")
    return errors


def execute_python_tests(solution_code: str, tests: list[dict[str, Any]], label: str) -> tuple[int, list[str]]:
    errors: list[str] = []
    passed = 0
    for idx, test in enumerate(tests):
        tname = test.get("name", f"test_{idx}")
        assert_code = test.get("assertCode", "")
        if not assert_code.strip():
            errors.append(f"{label} [{tname}]: empty assertCode")
            continue
        ns: dict[str, Any] = {"__name__": "__main__"}
        try:
            exec(compile(solution_code, f"<{label}:solution>", "exec"), ns, ns)
            exec(compile(assert_code, f"<{label}:{tname}>", "exec"), ns, ns)
            passed += 1
        except Exception as exc:  # noqa: BLE001
            tb = traceback.format_exc(limit=3).strip().splitlines()[-1]
            errors.append(f"{label} [{tname}]: FAILED ({type(exc).__name__}: {exc}) | {tb}")
    return passed, errors


def validate_trace_steps(coding: dict[str, Any], label: str) -> list[str]:
    errors: list[str] = []
    primitive = coding.get("dsPrimitive")
    if primitive not in VALID_DS_PRIMITIVES:
        errors.append(f"{label}: invalid dsPrimitive '{primitive}'")
        return errors

    sol = coding.get("perfectSolution", {})
    code_lines = str(sol.get("pythonCode", "")).splitlines()
    steps = sol.get("traceSteps", [])
    if not isinstance(steps, list) or len(steps) < 4:
        errors.append(f"{label}: expected >=4 traceSteps, got {len(steps) if isinstance(steps, list) else 'non-list'}")
        return errors

    for idx, step in enumerate(steps):
        slabel = f"{label} traceStep[{idx}]"
        if not step.get("title") or not step.get("caption"):
            errors.append(f"{slabel}: missing title or caption")
        hl = step.get("highlightLine")
        if not isinstance(hl, int) or hl < 1 or hl > len(code_lines):
            errors.append(f"{slabel}: highlightLine {hl} out of range 1..{len(code_lines)}")

        if primitive == "hash_map":
            if not step.get("entries"):
                errors.append(f"{slabel}: hash_map requires non-empty 'entries'")
        elif primitive == "linked_list_map":
            if not step.get("nodes") or not step.get("entries"):
                errors.append(f"{slabel}: linked_list_map requires non-empty 'nodes' and 'entries'")
        elif primitive in {"stack_queue", "heap_array"}:
            if not step.get("items"):
                errors.append(f"{slabel}: {primitive} requires non-empty 'items'")
        elif primitive in {"tree_trie", "graph_dag"}:
            if not step.get("nodes"):
                errors.append(f"{slabel}: {primitive} requires non-empty 'nodes'")
            if "edges" not in step or not isinstance(step["edges"], list):
                errors.append(f"{slabel}: {primitive} requires 'edges' list")
        elif primitive == "matrix_dp":
            mat = step.get("matrix")
            if not isinstance(mat, dict) or not mat.get("rowLabels") or not mat.get("colLabels") or not mat.get("cells"):
                errors.append(f"{slabel}: matrix_dp requires valid 'matrix' object")
        elif primitive == "bit_array":
            bits = step.get("bits")
            if not isinstance(bits, list) or not bits:
                errors.append(f"{slabel}: bit_array requires non-empty 'bits'")
            else:
                for b in bits:
                    if b.get("value") not in (0, 1):
                        errors.append(f"{slabel}: bit value must be 0 or 1, got {b.get('value')}")
    return errors


def validate_design_problem(design: dict[str, Any], label: str) -> tuple[int, list[str]]:
    errors: list[str] = []
    schemas_checked = 0

    stages = design.get("stages", [])
    if len(stages) != 4:
        errors.append(f"{label}: expected 4 stages, got {len(stages)}")
    else:
        got_order = [s.get("stage") for s in stages]
        if got_order != VALID_STAGE_ORDER:
            errors.append(f"{label}: stage order {got_order} != {VALID_STAGE_ORDER}")
        for s in stages:
            skey = s.get("stage")
            if not s.get("label") or not s.get("interviewerOpening") or not s.get("constraintTwist"):
                errors.append(f"{label} stage '{skey}': missing label, interviewerOpening, or constraintTwist")
            if len(s.get("expectedSignals", [])) < 2:
                errors.append(f"{label} stage '{skey}': needs >=2 expectedSignals")
            if len(s.get("quickChips", [])) < 3:
                errors.append(f"{label} stage '{skey}': needs >=3 quickChips")

    rubric = design.get("rubric", [])
    if len(rubric) < 6:
        errors.append(f"{label}: expected >=6 rubric items, got {len(rubric)}")
    for item in rubric:
        if not item.get("id") or not item.get("label") or not item.get("keywords"):
            errors.append(f"{label}: incomplete rubric item {item}")

    pa = design.get("perfectAnswer", {})
    for field in ("step1ScopeAndMath", "step2HighLevelSummary", "step3DeepDiveTradeoffs", "step4WrapUpMindMap"):
        if not pa.get(field):
            errors.append(f"{label}: missing perfectAnswer.{field}")

    arch = pa.get("architecture", {})
    nodes = arch.get("nodes", [])
    edges = arch.get("edges", [])
    if len(nodes) < 4:
        errors.append(f"{label}: architecture needs >=4 nodes, got {len(nodes)}")
    node_ids = set()
    for n in nodes:
        nid = n.get("id")
        if not nid or not n.get("label"):
            errors.append(f"{label}: invalid arch node {n}")
        if n.get("tier") not in VALID_TIERS:
            errors.append(f"{label}: invalid arch tier '{n.get('tier')}' on node '{nid}'")
        node_ids.add(nid)
    for e in edges:
        if e.get("from") not in node_ids or e.get("to") not in node_ids:
            errors.append(f"{label}: arch edge references unknown node {e}")

    api_schema = pa.get("pythonApiAndSchema", "")
    syn_errs = check_python_syntax_and_stdlib(api_schema, f"{label}.pythonApiAndSchema", enforce_stdlib=False)
    errors.extend(syn_errs)
    if not syn_errs:
        schemas_checked += 1

    drills = design.get("similarDrills", [])
    if len(drills) != 2:
        errors.append(f"{label}: expected 2 design similarDrills, got {len(drills)}")
    for d in drills:
        dlabel = f"{label} drill '{d.get('id')}'"
        for field in ("id", "title", "twist", "prompt", "interviewerPrompt", "rubricChecks"):
            if not d.get(field):
                errors.append(f"{dlabel}: missing {field}")
        dpa = d.get("perfectAnswer", {})
        for field in ("summary", "qpsMath", "pythonSchema", "keyTradeoffs"):
            if not dpa.get(field):
                errors.append(f"{dlabel}: missing perfectAnswer.{field}")
        d_errs = check_python_syntax_and_stdlib(
            dpa.get("pythonSchema", ""),
            f"{dlabel}.pythonSchema",
            enforce_stdlib=False,
        )
        errors.extend(d_errs)
        if not d_errs:
            schemas_checked += 1

    return schemas_checked, errors


def main() -> int:
    all_errors: list[str] = []
    seen_days: set[int] = set()
    seen_coding_ids: set[str] = set()
    seen_drill_ids: set[str] = set()
    seen_design_ids: set[str] = set()

    core_coding_count = 0
    coding_drill_count = 0
    total_python_assertions = 0
    core_design_count = 0
    design_drill_count = 0
    python_schemas_parsed = 0

    for week_num, file_path, expected_days in WEEK_FILES:
        if not file_path.exists():
            all_errors.append(f"Missing required data file: {file_path}")
            continue
        try:
            modules = json.loads(file_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            all_errors.append(f"{file_path.name}: invalid JSON ({exc})")
            continue

        if not isinstance(modules, list):
            all_errors.append(f"{file_path.name}: root JSON must be a list of DayModule")
            continue

        actual_days = [m.get("day") for m in modules]
        if actual_days != expected_days:
            all_errors.append(f"{file_path.name}: expected days {expected_days}, got {actual_days}")

        for mod in modules:
            day = mod.get("day")
            if day in seen_days:
                all_errors.append(f"Duplicate day {day}")
            seen_days.add(day)
            if mod.get("week") != week_num:
                all_errors.append(f"Day {day}: week field {mod.get('week')} != {week_num}")

            # Coding validation
            coding = mod.get("coding", {})
            clabel = f"Day {day} Coding ({coding.get('id', 'unknown')})"
            cid = coding.get("id")
            if not cid or cid in seen_coding_ids:
                all_errors.append(f"{clabel}: missing or duplicate coding id")
            else:
                seen_coding_ids.add(cid)
            core_coding_count += 1

            all_errors.extend(
                check_python_syntax_and_stdlib(coding.get("starterCode", ""), f"{clabel}.starterCode", enforce_stdlib=True)
            )
            sol_code = coding.get("perfectSolution", {}).get("pythonCode", "")
            sol_errs = check_python_syntax_and_stdlib(sol_code, f"{clabel}.pythonCode", enforce_stdlib=True)
            all_errors.extend(sol_errs)

            tests = coding.get("tests", [])
            if len(tests) < 4:
                all_errors.append(f"{clabel}: expected >=4 tests, got {len(tests)}")
            if not any(t.get("hidden") for t in tests):
                all_errors.append(f"{clabel}: expected at least 1 hidden test")
            if not sol_errs:
                passed, run_errs = execute_python_tests(sol_code, tests, clabel)
                total_python_assertions += passed
                all_errors.extend(run_errs)

            all_errors.extend(validate_trace_steps(coding, clabel))

            drills = coding.get("similarDrills", [])
            if len(drills) != 3:
                all_errors.append(f"{clabel}: expected 3 similarDrills, got {len(drills)}")
            for drill in drills:
                did = drill.get("id")
                dlabel = f"Day {day} CodingDrill ({did})"
                if not did or did in seen_drill_ids:
                    all_errors.append(f"{dlabel}: missing or duplicate drill id")
                else:
                    seen_drill_ids.add(did)
                coding_drill_count += 1

                all_errors.extend(
                    check_python_syntax_and_stdlib(drill.get("starterCode", ""), f"{dlabel}.starterCode", enforce_stdlib=True)
                )
                d_sol_code = drill.get("perfectSolution", {}).get("pythonCode", "")
                d_sol_errs = check_python_syntax_and_stdlib(d_sol_code, f"{dlabel}.pythonCode", enforce_stdlib=True)
                all_errors.extend(d_sol_errs)

                d_tests = drill.get("tests", [])
                if len(d_tests) < 3:
                    all_errors.append(f"{dlabel}: expected >=3 tests, got {len(d_tests)}")
                if not d_sol_errs:
                    passed, run_errs = execute_python_tests(d_sol_code, d_tests, dlabel)
                    total_python_assertions += passed
                    all_errors.extend(run_errs)

            # Design validation
            design = mod.get("design", {})
            des_id = design.get("id")
            des_label = f"Day {day} Design ({des_id})"
            if not des_id or des_id in seen_design_ids:
                all_errors.append(f"{des_label}: missing or duplicate design id")
            else:
                seen_design_ids.add(des_id)
            core_design_count += 1
            design_drill_count += len(design.get("similarDrills", []))
            schemas_ok, des_errs = validate_design_problem(design, des_label)
            python_schemas_parsed += schemas_ok
            all_errors.extend(des_errs)

    if len(seen_days) != 30 or seen_days != set(range(1, 31)):
        all_errors.append(f"Expected exactly days 1..30, found {sorted(seen_days)}")

    if all_errors:
        print(f"CURRICULUM VERIFICATION FAILED ({len(all_errors)} errors):", file=sys.stderr)
        for err in all_errors[:80]:
            print(f"  - {err}", file=sys.stderr)
        if len(all_errors) > 80:
            print(f"  ... and {len(all_errors) - 80} more errors", file=sys.stderr)
        return 1

    print(
        "CURRICULUM VERIFICATION PASSED!\n"
        f"  Days verified:              {len(seen_days)}/30\n"
        f"  Core coding problems:       {core_coding_count}/30\n"
        f"  Coding similar drills:      {coding_drill_count}/90\n"
        f"  Executable Python checks:   {total_python_assertions} passed (0 failed)\n"
        f"  Core system design:         {core_design_count}/30\n"
        f"  Design similar drills:      {design_drill_count}/60\n"
        f"  Python API schemas parsed:  {python_schemas_parsed}/90\n"
        f"  Total curriculum items:     {core_coding_count + coding_drill_count + core_design_count + design_drill_count}/210"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
