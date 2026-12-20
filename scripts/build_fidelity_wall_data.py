"""Build assets/data/fidelity-wall/fidelity-wall.json for the fidelity-wall project page.

Reads the archived reviewer artifacts of the QST benchmark paper, and the pilot
results in ai_pilot/results, from a local checkout of
SMU-Quantum/quantum-optimization-benchmarks, and the follow-up results (formulation
search, IBM run, other problems, fault-tolerant estimates) from a fidelity-wall checkout:

    python3 scripts/build_fidelity_wall_data.py ../../optim/quantum-optimization-benchmarks ../../optim/fidelity-wall
"""
import csv
import json
import math
import sys
from pathlib import Path

repo = Path(sys.argv[1] if len(sys.argv) > 1 else "../../optim/quantum-optimization-benchmarks")
follow = Path(sys.argv[2] if len(sys.argv) > 2 else "../../optim/fidelity-wall")
extra = repo / "additional_experiment"
pilot_dir = repo / "ai_pilot/results"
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

# Pilot: two-qubit gates after recompiling, and after changing the formulation at the same depth.
pilot = []
for r in csv.DictReader(open(pilot_dir / "pilot_summary.csv")):
    name, method = r["target"].split(" · ")
    problem, instance = name.split()
    pilot.append({
        "p": problem, "i": instance, "m": method.split()[0], "q": int(r["logical_qubits"]),
        "paper": int(r["paper_2q"]), "preset": int(r["baseline_2q"]), "sabre": int(r["sabre_search_2q"]), "ai": int(r["ai_transpiler_2q"]),
        "design": int(r["best_design_2q"]) if r["best_design_2q"] else None,
        "slackfree": r["best_design"].startswith("unbalanced_no_slack"),
    })

# Blind penalty tuning on the real instances: qubits with and without slack, gap of the best of 5 frozen settings.
blind = [
    {"i": r["instance"], "n": int(r["no_slack_qubits"]), "slack": int(r["slack_qubo_qubits"]),
     "one": float(r["frozen_gap_pct"]), "five": float(r["portfolio5_gap_pct"])}
    for r in csv.DictReader(open(pilot_dir / "blind_tuning/blind_tuning_results.csv")) if r["split"] == "real"
]

# Samplers on the 23 held-out instances: mean over instances of the mean expected gap, by starting point.
LABELS = {"product20": "indep", "product40_mix": "indep2", "markov_cry": "markov1", "markov_cond": "markov2", "cz_chain40": "cz"}
cells = {}
for f in ("heldout_runs.csv", "markov_runs.csv"):
    for r in csv.DictReader(open(pilot_dir / "entanglement" / f)):
        cells.setdefault((LABELS[r["circuit"]], r["start"]), {}).setdefault(r["instance"], []).append(float(r["exp_best_gap"]))
mean = lambda v: sum(v) / len(v)
samplers = [{"k": k, **{s: round(mean([mean(v) for v in cells[k, s].values()]), 2) for s in ("random", "superpos")}} for k in LABELS.values()]
uniform = round(mean([float(r["uniform"]) for r in csv.DictReader(open(pilot_dir / "entanglement/heldout_summary.csv"))]), 2)

# Share of probability on feasible answers after training pb5 (10 seeds each).
train = {}
for r in csv.DictReader(open(pilot_dir / "vqe_sim/controls_runs.csv")):
    train.setdefault((r["circuit"], r["optimizer"]), []).append(float(r["p_feasible"]))
training = {f"{c}_{o}": round(mean(v), 3) for (c, o), v in train.items()}

# Formulation search: mean best-of-5 gap (infeasible = 100%) and infeasible count per split, and on the tight 10-constraint group.
rows = list(csv.DictReader(open(follow / "search/results/final_test.csv")))
METHODS = {"retuned": "incumbent_5", "greedy": "greedy", "evolved": "control_5", "agent": "agent_5"}
def score(sel):
    return {"n": len(sel), **{k: {"gap": round(mean([float(r[c]) for r in sel]), 2), "bad": sum(float(r[c]) >= 100 for r in sel)} for k, c in METHODS.items()}}
test = [r for r in rows if r["split"] == "test"]
search = {"test": score(test), "tight": score([r for r in test if r["m"] == "10" and r["tight"] == "0.25"]), "real": score([r for r in rows if r["split"] == "real"])}

# IBM run: mirror-test returns, and the gap of trained circuits on hardware (mean over the 5 training seeds).
hw = json.load(open(follow / "hardware/results/analysis.json"))
by = lambda a, b: [r for r in hw if r["label"].split("|")[:2] == [a, b]]
hardware = {
    "shots": 2000,
    "mirror": {c: {"circuit": by("mirror", c)[0]["zeros"], "readout": by("zeros", c)[0]["zeros"], "flip": round(by("mirror", c)[0]["mean_bit_flip"], 3)} for c in ("slack116", "noslack20")},
    "samplers": {i: {"uniform": round(by(i, "su2_budget")[0]["best_gap_uniform"], 2),
                     **{k: round(mean([r["best_gap_hw"] for r in by(i, c)]), 2) for k, c in (("g57", "su2_budget"), ("g19", "cz_budget"), ("g0", "prod_budget"))}} for i in ("pb5", "pet4")},
}

# Assignment with every shot decoded to a permutation: gap of the best of 1,000 final shots, mean over runs, per instance.
qap = {}
for r in csv.DictReader(open(follow / "problems/results/test_runs.csv")):
    if r["enc"] == "lehmer_s":
        q = qap.setdefault(r["instance"], {"uniform": []})
        q.setdefault(r["circuit"], []).append(float(r["final_best"]))
        q["uniform"].append(float(r["ctrl_best_1000"]))
assignment = [{"i": i, "cz": round(mean(q["cz"]), 1), "product": round(mean(q["product"]), 1), "uniform": round(mean(q["uniform"]), 1)} for i, q in qap.items()]

# Error-corrected cost of 3-layer QAOA, with and without slack qubits, at two physical error rates.
ft = {}
for r in csv.DictReader(open(follow / "fault_tolerant/results/estimates.csv")):
    if r["instance"] in {b["i"] for b in blind} and r["layers"] == "3":
        ft.setdefault(r["instance"], {})["slack" if r["formulation"].startswith("slack") else "none"] = {
            "t": int(r["t_gates"]), "e3": [int(r["physical_qubits_1e-3"]), float(r["seconds_per_shot_1e-3"])], "e4": [int(r["physical_qubits_1e-4"]), float(r["seconds_per_shot_1e-4"])]}

data = {
    "source": "SMU-Quantum/quantum-optimization-benchmarks, additional_experiment (figure 4 data and QAOA compilation counterfactuals)",
    "wall": {"gates": WALL_GATES, "fidelity": 0.1},
    "eps": {b: round(e, 6) for b, e in eps.items()},
    "runs": runs,
    "counterfactual": counter,
    "anatomy": list(anatomy.values()),
    "pilot": pilot,
    "blind": blind,
    "samplers": {"uniform": uniform, "rows": samplers},
    "training": training,
    "search": search,
    "hardware": hardware,
    "assignment": assignment,
    "ft": [{"i": i, **v} for i, v in ft.items()],
}
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
print(f"{len(runs)} runs, {len(counter)} counterfactual rows, {len(pilot)} pilot circuits -> {out}")
print("implied two-qubit error by backend:", data["eps"])
print("inside the wall (F >= 0.1):", sum(r["f"] >= 0.1 for r in runs))
