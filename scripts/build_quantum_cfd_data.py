"""Build the data of the Quantum CFD project page.

    _data/quantum_cfd.json                    results: tables, charts and the numbers in the text
    assets/data/quantum-cfd/quantum-cfd.json  fields: matrices, spectra and shots the page draws

Reads the committed results of a local qsvt-linear-solvers checkout, replays the saved IBM
counts and runs its solver for the fields. Every number that also stands in the committed
results is compared with them, and a difference stops the build. Run it with the Python of
that checkout (about 30 seconds):

    ../../qsvt-linear-solvers/.venv/bin/python scripts/build_quantum_cfd_data.py ../../qsvt-linear-solvers
"""
import base64
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ.setdefault("VECLIB_MAXIMUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np

REPO = Path(sys.argv[1] if len(sys.argv) > 1 else "../../qsvt-linear-solvers").resolve()
SITE = Path(__file__).resolve().parent.parent
FIELDS, RESULTS = SITE / "assets/data/quantum-cfd/quantum-cfd.json", SITE / "_data/quantum_cfd.json"
IBM_RUN = "hardware/ibm_results/solve_ibm_kingston_20261225T124102Z.json"
sys.path.insert(0, str(REPO))

COVER = (64, 100)      # mesh and SIMPLE iteration of the field on the cover
PIN = (32, 10)         # mesh and iteration of the spectrum
SEEDS, CORRECTIONS, STRENGTH = 20, 8, 1.41
RESAMPLES = 10_000     # redrawn shots of the last IBM correction


def results(name):
    return json.loads((REPO / "docs/results" / f"{name}.json").read_text())


def sig(value, digits=4):
    """Round to significant digits; keeps the file small and readable."""
    return float(f"{value:.{digits}g}")


def pack(values, kind="<f4"):
    return base64.b64encode(np.asarray(values, dtype=kind).tobytes()).decode()


def faces(system):
    """Coefficients of the faces to the right and above, row by row from the bottom."""
    walk, L = system.walk, system.L.tocsr()
    nx, ny = walk.nx, walk.ny
    right = [-L[j * nx + i, j * nx + i + 1] for j in range(ny) for i in range(nx - 1)]
    up = [-L[j * nx + i, (j + 1) * nx + i] for j in range(ny - 1) for i in range(nx)]
    return np.array(right), np.array(up)


def cover():
    """The system behind the cover: the page applies the circuit's polynomial itself."""
    from primitives.inverse_polynomials import ShiftedInverse
    from solvers.pressure_walk import cavity_pressure_system, classical_pressure, solve

    mesh, iteration = COVER
    row = next(r for r in results("pressure_walk")["scaling"]
               if (r["mesh"], r["iteration"]) == COVER)
    system = cavity_pressure_system(mesh, iteration, gap=row["gap"])
    reference = classical_pressure(system)
    calls = row["walk"]["calls"]
    errors = [solve(system, calls=k, method="matvec").error(reference)
              for k in range(0, calls + 1, 2)]
    full = solve(system, 0.01)      # exact statevector of the complete circuit
    assert full.calls == calls and np.isclose(full.error(reference), errors[-1], rtol=1e-6)
    assert np.isclose(errors[-1], row["simulated"]["pressure_error"], rtol=1e-4)
    assert ShiftedInverse.for_accuracy(system.reduced_gap, 0.01).calls == calls
    right, up = faces(system)
    d = np.zeros(mesh * mesh)
    grid = np.arange(mesh * mesh).reshape(mesh, mesh)
    for w, a, b in ((right, grid[:, :-1], grid[:, 1:]), (up, grid[:-1], grid[1:])):
        np.add.at(d, a.ravel(), w)
        np.add.at(d, b.ravel(), w)
    assert np.allclose(d, system.L.diagonal(), rtol=1e-10)
    scale = np.abs(system.b).max()
    return {"mesh": mesh, "iteration": iteration, "qubits": full.qubits, "calls": calls,
            "gap": system.reduced_gap, "success": sig(full.success_probability),
            "right": pack(right), "up": pack(up), "b": pack(system.b / scale),
            "peak": float(np.abs(reference).max() / scale),
            "error": [sig(e) for e in errors]}


def pin():
    """Singular values as the circuit sees them, and the pattern of the isolated one."""
    import scipy.sparse as sp

    from applications.cfd_matrices import load_system, neumann_pressure_system
    from docs.pressure_walk_analysis import banded_norm

    pinned = load_system(*PIN)
    A = sp.csr_matrix(pinned.A)
    M = sp.diags(1 / A.diagonal()) @ A
    _, s, vt = np.linalg.svd(M.toarray())
    L, _ = neumann_pressure_system(pinned)
    root = sp.diags(1 / np.sqrt(L.diagonal()))
    S = root @ L @ root
    e, vectors = np.linalg.eigh(S.toarray())
    wave = root @ vectors[:, 1]                        # slowest pattern without the pin
    e = e[1:]                                          # skip the constant pressure
    with_pin, without = s[::-1] / banded_norm(M), e / banded_norm(S)
    row = next(r for r in results("pressure_walk")["scaling"] if (r["mesh"], r["iteration"]) == PIN)
    for value, route in ((with_pin[0], "pinned_inverse"), (without[0], "pinfree_inverse")):
        assert np.isclose(1 / value, row[route]["kappa_encoded"], rtol=1e-6)
    assert np.isclose(1 / with_pin[1], row["pinned_inverse"]["kappa_rest"], rtol=1e-6)
    mode = vt[-1] * np.sign(vt[-1].sum())
    return {"mesh": PIN[0], "pinned": [sig(v) for v in with_pin], "free": [sig(v) for v in without],
            "mode": pack(np.round(32767 * mode / np.abs(mode).max()), "<i2"),
            "wave": pack(np.round(32767 * wave / np.abs(wave).max()), "<i2")}


def walk():
    from solvers.pressure_walk import cavity_pressure_system

    right, up = faces(cavity_pressure_system(8))
    return {"mesh": 8, "right": [sig(v, 5) for v in right], "up": [sig(v, 5) for v in up]}


def scaling():
    rows = [r for r in results("pressure_walk")["scaling"] if r["iteration"] == 10]
    load = {r["cells"]: r["uncompressed_call_cx"] for r in results("compressed_walk")["scaling"]}
    return [{"cells": r["cells"], "callCx": load[r["cells"]],
             "kappa": [sig(r["pinned_inverse"]["kappa_encoded"], 7), sig(r["pinfree_inverse"]["kappa_encoded"], 7)],
             "pinned": r["pinned_inverse"]["calls"], "around": r["pinned_inverse"]["calls_isolated"],
             "free": r["pinfree_inverse"]["calls"], "walk": r["walk"]["calls"],
             "cg": r["classical_cg_calls"], "qubits": r["simulated"]["qubits"],
             "error": sig(r["simulated"]["pressure_error"]),
             "success": sig(r["simulated"]["success_probability"], 3)} for r in rows]


def emulated_run(seed):
    """One emulated solve of 16 cells: the pressure after each correction."""
    from hardware.noisy_emulator import HELIOS_PROXY
    from hardware.pressure_solve_experiment import replay, run_local
    from solvers.pressure_walk import cavity_pressure_system

    system = cavity_pressure_system(4)
    record, _ = run_local(system, 2, 1000, CORRECTIONS, seed=seed, noise=HELIOS_PROXY.scaled(STRENGTH))
    return [replay({**record, "corrections": record["corrections"][:k]}, system).pressure
            for k in range(1, CORRECTIONS + 1)]


def refinement(pool):
    from solvers.pressure_walk import (
        cavity_pressure_system,
        classical_pressure,
        refinement_without_quantum,
    )

    rows = results("pressure_walk")["refinement"]

    def pick(cells, calls, strength):
        return next(r for r in rows if (r["cells"], r["calls"], r["noise_strength"]) == (cells, calls, strength))

    system = cavity_pressure_system(4)
    exact = classical_pressure(system)
    size = np.linalg.norm(exact)
    runs = np.array(list(pool.map(emulated_run, range(SEEDS))))
    errors = np.linalg.norm(runs - exact, axis=2) / size
    small = pick(16, 2, STRENGTH)
    plain = refinement_without_quantum(system, CORRECTIONS, "residual")
    assert np.allclose(np.linalg.norm(np.array(plain) - exact, axis=1) / size,
                       small["without_quantum_pressure_error"], rtol=1e-6)
    assert np.allclose(np.median(errors, axis=0), small["median_pressure_error"], rtol=1e-6)
    assert np.allclose(errors.max(axis=0), small["worst_pressure_error"], rtol=1e-6)
    large = pick(64, 2, STRENGTH)
    keys = ("median_pressure_error", "worst_pressure_error", "without_quantum_pressure_error",
            "classical_cg_pressure_error")

    def series(r):
        a, b, c, d = ([sig(v, 3) for v in r[k]] for k in keys)
        return {"cells": r["cells"], "cx": r["cx"], "qubits": r["qubits"], "shots": r["shots_per_circuit"],
                "circuits": r["circuits_per_correction"], "seeds": r["seeds"],
                "hqc": round(r["hqc_per_correction_derived"]), "median": a, "worst": b, "plain": c, "cg": d,
                "beatsCg": [round(v * r["seeds"]) for v in r["runs_better_than_cg"]]}

    strengths = [pick(16, 2, s) for s in (1.0, 1.28, 1.41, 2.0, 3.0)]
    return {
        "16": {**series(small), "runs": [[sig(v, 3) for v in run] for run in errors]},
        "64": series(large),
        "strengths": [{"x": r["noise_strength"], "median": sig(r["median_pressure_error"][2], 3),
                       "worst": sig(r["worst_pressure_error"][2], 3),
                       "beatsCg": round(r["runs_better_than_cg"][2] * r["seeds"])} for r in strengths],
    }


def ibm():
    """The 16-cell solve on ibm_kingston, replayed from the saved counts."""
    from hardware.ibm_pressure_solve import control_table, system_from_record
    from solvers.pressure_walk import Refinement, classical_pressure, direction_from_counts

    record, before = json.loads((REPO / IBM_RUN).read_text()), results("ibm_preflight")
    assert record["provenance"] == "hardware-observed" and record["backend"] == "ibm_kingston"
    system = system_from_record(record)
    exact = classical_pressure(system)
    size, peak = np.linalg.norm(exact), np.abs(exact).max()
    state, steps, fields, shots = Refinement(system), [], [], []
    for step, row, predicted in zip(record["corrections"], control_table(record, system),
                                    before["emulation"]["summary"]):
        assert np.isclose(row["residual"], step["residual_after"], rtol=1e-9)
        start = state.x.copy()
        direction, kept = direction_from_counts(step["counts"])
        assert kept == step["accepted_shots"]
        state.apply(direction)
        error = np.linalg.norm(state.pressure - exact) / size
        assert np.isclose(error, row["pressure_error"], rtol=1e-9)
        table = [[int(one.get(f"{i:06b}", 0)) for i in range(64)] for one in step["counts"]]
        assert sum(map(sum, table)) == step["total_shots"]
        steps.append({"error": sig(error), "residual": sig(row["residual"]), "j": sig(row["j_error"]),
                      "kept": kept, "shots": step["total_shots"], "plain": sig(row["plain_residual_error"]),
                      "cg": sig(row["cg_error"]), "predicted": sig(predicted["median_pressure_error"]),
                      "best": sig(predicted["best_pressure_error"]), "worst": sig(predicted["worst_pressure_error"]),
                      "predictedKept": sig(predicted["median_accepted_rate"]), "firstKept": sum(table[0][:8])})
        fields.append([sig(v, 3) for v in state.pressure / peak])
        shots.append(table[0])
    # shot noise of the last correction only: draw its counts again from the measured frequencies
    rng, last, redrawn = np.random.default_rng(1), record["corrections"][-1]["counts"], []
    for _ in range(RESAMPLES):
        counts = []
        for one in last:
            n = np.array(list(one.values()))
            counts.append(dict(zip(one, rng.multinomial(n.sum(), n / n.sum()))))
        again = Refinement(system, x=start.copy())
        again.apply(direction_from_counts(counts)[0])
        redrawn.append(np.linalg.norm(again.pressure - exact) / size)
    low, high = np.quantile(redrawn, [0.025, 0.975])
    layout = record["corrections"][0]["transpilation"]
    summary = {"backend": record["backend"], "date": record["created_utc"][:10],
               "chip": record["calibration_snapshot"]["num_qubits"],
               "used": layout["initial_layout_logical_to_physical"], "edges": layout["t_junction_edges"],
               "cz": layout["circuits"][0]["cz"], "seconds": record["total_qpu_usage_seconds"],
               "circuits": len(last), "shots": record["shots_per_circuit"], "steps": steps,
               "seeds": len(before["emulation"]["seeds"]),
               "redrawn": {"n": RESAMPLES, "low": sig(low, 3), "high": sig(high, 3),
                           "ahead": sig(np.mean(np.array(redrawn) < steps[-1]["plain"]), 3)}}
    return summary, {"exact": [sig(v, 3) for v in exact / peak], "after": fields, "shots": shots}


def compression():
    """Gates of one 64-cell call, and the noisy solve that each encoding gives."""
    r = results("compressed_walk")
    call = {b["variant"]: b["cx_no_opt"] for b in r["compression_benchmarks"] if b["cells"] == 64}
    larger = {b["variant"]: b["cx_no_opt"] for b in r["compression_benchmarks"] if b["cells"] == 256}
    solve_cx = {b["variant"]: b["cx_no_opt"] for b in r["solve_circuits"] if b["cells"] == 64}
    study = r["refinement_64cell"]
    rows = [{"id": v, "call": call[v], "solve": solve_cx.get(v)}
            for v in ("exact", "grp_topo_mult", "bnd_fitted", "wht_0.015", "wht_0.020", "wht_0.030")]
    noise = {}
    for s in study["summaries"]:
        assert s["cx_per_solve"] == solve_cx[s["variant"]] and s["seeds"] == study["seeds"]
        noise.setdefault(s["noise"], {})[s["variant"]] = {
            "median": [sig(v, 3) for v in s["median_pressure_error"]],
            "low": [sig(v, 3) for v in s["min_pressure_error"]],
            "high": [sig(v, 3) for v in s["max_pressure_error"]],
            "ahead": round(s["runs_better_than_residual"][-1] * s["seeds"])}
    faces = next(f for f in r["face_probabilities"] if f["cells"] == 64)
    return {"rows": rows, "noise": noise, "seeds": study["seeds"], "corrections": study["corrections"],
            "circuits": study["circuits_per_correction"], "shots": study["shots_per_circuit"],
            "plain": [sig(v, 3) for v in study["controls"]["residual"]],
            "cg": [sig(v, 3) for v in study["controls"]["cg"]],
            "call256": {"exact": larger["exact"], "bnd_fitted": larger["bnd_fitted"]},
            "spread": sig(faces["interior_mean_dev_from_quarter"], 3)}


def loop():
    """Mass imbalance of the 4 x 4 SIMPLE loop, with and without the quantum solve."""
    r = results("simple_loop")
    names = {"exact": "exact", "helios": "walk-helios", "heron": "walk-heron",
             "plain": "control-residual", "cg": "control-cg"}
    direct = r["re100_sweep"]["1"]["solvers"]["exact"]
    out = {"iterations": r["meta"]["outer_iterations"], "reynolds": r["meta"]["primary_reynolds"], "inner": {}}
    for k, sweep in r["re100_sweep"].items():
        solvers = {"exact": direct, **sweep["solvers"]}
        out["inner"][k] = {"seeds": solvers["walk-helios"]["n_seeds"],
                           **{short: [sig(v, 3) for v in solvers[name]["series"]["mass_residual"]["median"]]
                              for short, name in names.items()}}
    return out


def brackets():
    """Estimates of J = b' A^-1 b with their certified brackets, divided by the exact J."""
    rows = []

    def add(group, j, label):
        rows.append({"group": group, "label": label, "estimate": sig(1 + j["error"], 4),
                     "low": sig(j["low"], 4), "high": sig(j["high"], 4)})

    def four_nodes(arm):
        j = arm["J"]["4"]
        low, high = j["corrected_bracket_over_J"]
        assert low < 1 < high
        return {"error": j["gauss_corrected_relative_error"], "low": low, "high": high}

    first, second = results("qmq_calibration_comparison"), results("qmq_calibration_comparison_earlier_matched")
    fixed = results("qmq_fixed_target")
    arms = [(second["arms"]["matched"], "batch 1, matched twins"),
            (first["arms"]["cell"], "batch 2, cell twins"),
            (first["arms"]["matched"], "batch 3, matched twins")]
    for n, run in enumerate(fixed["runs"], 4):
        arms += [(run["arms"]["cell"], f"batch {n}, cell twins"),
                 (run["arms"]["matched"], f"batch {n}, matched twins")]
    for arm, label in arms:
        add("Version 1 on Helios-2E", four_nodes(arm), label)
    for m in results("pressure_walk")["moments"]:
        if (m["formulation"], m["nodes"]) == ("walk", 3):
            add("Version 3, emulated here", {"error": m["median_error"], "low": m["median_bracket"][0],
                                             "high": m["median_bracket"][1]}, "median of 20 trials")
    return rows


def hardware():
    h = results("readme_results")["hardware"]
    ideal = h["Noiseless circuit ideal"]["postselected_system_probabilities"]["1"]
    out = {"ideal": sig(ideal), "runs": []}
    for name, r in h.items():
        if "postselected_ci95" not in r:
            continue
        out["runs"].append({"name": name, "shots": r["shots"], "p": sig(r["postselected_system_probabilities"]["1"]),
                            "ci": [sig(v) for v in r["postselected_ci95"]["1"]],
                            "sigma": sig(r["vs_ideal"]["n_sigma"], 2),
                            "machine": "emulator" not in r.get("backend_kind", "")})
    return out


def percent(v):
    """Three significant digits at most: 30.3%, 0.784%, 0.0203%."""
    return f"{100 * v:.3g}%" if v else "0%"


def tables(scale, machine, short, test):
    """The same numbers as text, for the tables that Jekyll writes into the page."""
    side = lambda r: f"{round(r['cells'] ** 0.5):,} × {round(r['cells'] ** 0.5):,}"
    return {
        "scaling": {"head": ["Mesh", "Pinned, standard", "Pinned, built around it", "No pin, 1/x", "Walk", "CG",
                             "Gates per call", "Qubits", "Error", "Shots kept"],
                    "rows": [[side(r), *(f"{r[k]:,}" for k in ("pinned", "around", "free", "walk", "cg", "callCx")),
                              str(r["qubits"]), percent(r["error"]), percent(r["success"])] for r in scale]},
        "ibm": {"head": ["Correction", "IBM hardware", "No quantum step", "CG", "Predicted by emulation", "Shots kept"],
                "rows": [[str(i + 1), *(percent(s[k]) for k in ("error", "plain", "cg", "predicted")),
                          f"{s['kept']:,} of {s['shots']:,}"] for i, s in enumerate(machine["steps"])]},
        "compression": {
            "head": ["Loading circuit", "Gates per call", "Quantinuum-like noise", "Harsher noise"],
            "rows": [[name, str(next(r["call"] for r in short["rows"] if r["id"] == v)),
                      *(f"{percent(n['median'][-1])}, {n['ahead']} of {short['seeds']} runs"
                        for n in (short["noise"][k][v] for k in ("helios_1e_fit", "heron_proxy")))]
                     for v, name in (("exact", "Exact probabilities"), ("bnd_fitted", "One set per wall type"),
                                     ("wht_0.030", "Largest Walsh terms"))]
                    + [[name, "–", percent(short[k][-1]), percent(short[k][-1])]
                       for k, name in (("plain", "No quantum step"), ("cg", "CG"))]},
        "test": {"head": ["Backend", "Shots", "Measured", "95% interval"],
                 "rows": [[r["name"] + ("" if r["machine"] else " (emulator)"), f"{r['shots']:,}",
                           f"{100 * r['p']:.1f}%", f"{100 * r['ci'][0]:.1f} to {100 * r['ci'][1]:.1f}%"]
                          for r in test["runs"]]}}


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    # Jekyll reads _data/*.json as YAML 1.1, where 4e-05 is text and 4.0e-05 is a number
    text = re.sub(r"(?<![\w.\"])(-?\d+)e([-+]\d+)", r"\1.0e\2", text)
    path.write_text(text + "\n")
    print(f"wrote {path.relative_to(SITE)}, {path.stat().st_size / 1024:.0f} KB")


def main():
    commit = subprocess.run(["git", "-C", str(REPO), "rev-parse", "--short", "HEAD"],
                            capture_output=True, text=True, check=True).stdout.strip()
    source = {"repository": "MonitSharma/qsvt-linear-solvers", "commit": commit,
              "matrices": "rolls-royce/qc-cfd, 2D-Cavity-Matrices"}
    machine, machine_fields = ibm()
    with ProcessPoolExecutor(min(8, os.cpu_count() or 1)) as pool:
        refine = refinement(pool)
    scale, short, test = scaling(), compression(), hardware()
    write(RESULTS, {"source": source, "scaling": scale, "ibm": machine, "refine": refine,
                    "compression": short, "loop": loop(), "moments": brackets(),
                    "hardware": test, "tables": tables(scale, machine, short, test)})
    write(FIELDS, {"source": source, "cover": cover(), "pin": pin(), "walk": walk(), "ibm": machine_fields})


if __name__ == "__main__":
    main()
