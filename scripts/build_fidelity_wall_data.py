"""Build assets/data/fidelity-wall/fidelity-wall.json for the fidelity-wall project page.

Reads the archived reviewer artifacts of the QST benchmark paper from a local
checkout of SMU-Quantum/quantum-optimization-benchmarks:

    python3 scripts/build_fidelity_wall_data.py ../../optim/quantum-optimization-benchmarks
"""
import csv
import json
import math
import sys
from pathlib import Path

repo = Path(sys.argv[1] if len(sys.argv) > 1 else "../../optim/quantum-optimization-benchmarks")
extra = repo / "additional_experiment"
out = Path(__file__).resolve().parent.parent / "assets/data/fidelity-wall/fidelity-wall.json"

WALL_GATES = 770  # paper: F_est = 0.1 at the median Heron r2 CZ error

runs = []
for r in csv.DictReader(open(extra / "reviewer_issue_p2_2_figure4_feasibility/figure4_complexity_feasibility_data.csv")):
    if r["backend"].startswith("aer"):
        continue  # one MPS simulator row, not a hardware run
    gap = r["hardware_optimality_gap_percent"]
    runs.append({
        "p": r["problem"],
        "i": r["instance"],
        "m": r["method"],
        "b": r["backend"].replace("ibm_", ""),
        "g": int(r["transpiled_two_qubit_gates"]),
        "f": float(r["reference_fidelity_proxy"]),
        "ok": r["hardware_feasible"] == "true",
        "gap": float(gap) if gap not in ("", "not_available") else None,
    })

# Implied two-qubit error of the proxy, F = (1 - e)^n, per backend (median).
eps = {}
for r in runs:
    if 0 < r["f"] < 1:
        eps.setdefault(r["b"], []).append(1 - r["f"] ** (1 / r["g"]))
eps = {b: sorted(v)[len(v) // 2] for b, v in eps.items()}

counter = []
for r in csv.DictReader(open(extra / "reviewer_issue_p1_2_qaoa_counterfactuals/qaoa_compilation_counterfactual_summary.csv")):
    counter.append({
        "p": r["problem"],
        "m": r["method"],
        "hist": int(float(r["historical_median_two_qubit_gates"])),
        "swap": int(float(r["swap_aware_heron_median_two_qubit_gates"])),
        "frac": int(float(r["fractional_gate_heron_median_two_qubit_gates"])),
        "nh": int(float(r["swap_aware_nighthawk_median_two_qubit_gates"])),
    })

# Where the gates go: for each recompiled QAOA circuit, transpiled two-qubit gates =
# k * logical interactions (k = 2 CZ per RZZ, 1 with fractional gates) + 3 * routing SWAPs.
anatomy = {}
for r in csv.DictReader(open(extra / "reviewer_issue_p1_2_qaoa_counterfactuals/qaoa_compilation_counterfactuals.csv")):
    if r["method"] != "QAOA":
        continue
    a = anatomy.setdefault(r["problem"], {"p": r["problem"], "i": r["instance"], "q": int(r["logical_qubits"]),
                                          "depth": int(r["qaoa_depth"]), "logical": int(r["logical_two_qubit_gates"]), "c": {}})
    key = {"historical_baseline": "hist", "swap_aware_heron": "swap", "fractional_gate_heron": "frac", "swap_aware_nighthawk": "nh"}[r["compilation_condition"]]
    g, sw = int(r["transpiled_two_qubit_gates"]), int(r["swap_count"])
    k = 1 if key == "frac" else 2
    assert abs(g - (k * a["logical"] + 3 * sw)) <= 2, (r["problem"], key, g, a["logical"], sw)
    a["c"][key] = {"g": g, "swaps": sw, "k": k}

# Pilot targets: MDKP and MIS circuits just past the wall (770 < n < 1,500).
targets = sorted(
    (r for r in runs if r["p"] in ("MDKP", "MIS") and WALL_GATES < r["g"] < 1500),
    key=lambda r: r["g"],
)
for t in targets:
    t["cut"] = round(100 * (1 - WALL_GATES / t["g"]), 1)

data = {
    "source": "SMU-Quantum/quantum-optimization-benchmarks, additional_experiment (figure 4 data and QAOA compilation counterfactuals)",
    "wall": {"gates": WALL_GATES, "fidelity": 0.1},
    "eps": {b: round(e, 6) for b, e in eps.items()},
    "runs": runs,
    "counterfactual": counter,
    "anatomy": list(anatomy.values()),
    "targets": [{k: t[k] for k in ("p", "i", "m", "b", "g", "f", "ok", "gap", "cut")} for t in targets],
    "pilot": [],  # filled in as pilot results arrive: {p, i, m, method, before, after, f_after, note}
}
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
print(f"{len(runs)} runs, {len(counter)} counterfactual rows, {len(targets)} targets -> {out}")
print("implied two-qubit error by backend:", data["eps"])
print("inside the wall (F >= 0.1):", sum(r["f"] >= 0.1 for r in runs))
