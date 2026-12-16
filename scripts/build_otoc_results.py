#!/usr/bin/env python3
"""Build assets/data/otoc/otoc-results.json for the OTOC project page.

Reads raw results from the OTOC research repository (results/, data/) and Google's reference values
(data/willow_raw/, Zenodo 15640503, CC-BY-4.0). Run with that repository's environment:
  <otoc-repo>/.venv/bin/python scripts/build_otoc_results.py <otoc-repo> > assets/data/otoc/otoc-results.json
"""
import json, os, sys
import numpy as np

repo = os.path.abspath(sys.argv[1])
sys.path.insert(0, os.path.join(repo, 'src'))
from willow_io import reference
from compare import exact, load
from synth import fsim_grid
from ccs import moving_frame, influence


def rows(path):
    return [json.loads(l) for l in open(os.path.join(repo, 'results', path))]


def willow(name, tag):
    return {r['i']: r['value'] for r in rows(f'willow/{name}__{tag}.jsonl')}


def stats(pred, ref):
    pred, ref = np.asarray(pred), np.asarray(ref)
    r = np.corrcoef(pred, ref)[0, 1]
    return dict(n=len(pred), snr=round(float(1 / np.sqrt(2 * (1 - r))), 2), corr2=round(float(r * r), 4),
                rmse=float(f'{np.sqrt(np.mean((pred - ref) ** 2)):.3g}'), slope=round(float(np.polyfit(ref, pred, 1)[0]), 3))


def series(pred, ref):
    ids = sorted(pred)
    return dict(points=[[i, round(float(ref[i]), 7), round(float(pred[i]), 7) if i in pred else None] for i in range(len(ref))],
                **stats([pred[i] for i in ids], [ref[i] for i in ids]))


# 40-qubit Willow circuits: [circuit, reference, prediction]
R1, R2 = np.asarray(reference('40q_otoc1')), np.asarray(reference('40q_otoc2'))
full, diag = willow('40q_otoc2', 'ccs_otoc2_q28_H4'), willow('40q_otoc2', 'diag_D16384_k4_p16384_s2')
out = {'willow': {'first': series(willow('40q_otoc1', 'ccs_otoc1_q29_H4'), R1),
                  'second': series({i: v - diag[i] for i, v in full.items() if i in diag}, R2)}}

# The two core-selection rules on the same circuits: [circuit, exact, prediction]
old, new = willow('40q_otoc1', 'ccs_otoc1_q28_H4_imax'), willow('40q_otoc1', 'ccs_otoc1_q28_H4')
both = sorted(set(old) & set(new))
out['core_rule'] = {k: dict(points=[[i, round(float(R1[i]), 7), round(d[i], 7)] for i in both],
                            **stats([d[i] for i in both], R1[both])) for k, d in (('max', old), ('sum', new))}

# 30-qubit grid (P4): which 20 qubits each rule keeps, per probe. core = [probe, butterfly, ...]
ex = exact('P4')
out['cores'] = {}
for key, tag in (('influence', 'ccs_q20_H8'), ('distance', 'ccs_q20_H8_distance'), ('random', 'ccs_q20_H8_random')):
    recs = sorted(rows(f'P4__{tag}.jsonl'), key=lambda r: r['q'])
    out['cores'][key] = dict(circuits=[dict(q=r['q'], core=r['core'], v=round(r['value'], 5)) for r in recs],
                             **stats([r['value'] for r in recs], [ex[r['q']] for r in recs]))
out['p4_exact'] = [round(float(ex[q]), 5) for q in range(30)]
ops, loc = moving_frame(fsim_grid(5, 6, 10, seed=1))
out['on_path'] = [int((influence(ops, 30, p, loc[14]) > 0).sum()) for p in range(30)]

# Methods on circuits with known answers: [probe, exact, estimate]
PP5 = 'gpu_1e-5_2e-5_3e-5_5e-5_1e-4'
out['calibration'] = []
for C, label, tag, kind, method in (
        ('P4', '30-qubit fSim grid', 'ccs_q24_H8', 'ccs', 'Coherent core, 24 qubits'),
        ('P4', '30-qubit fSim grid', 'ccs_q20_H8', 'ccs', 'Coherent core, 20 qubits'),
        ('P4', '30-qubit fSim grid', PP5, 'pp', 'Pauli-path, GPU'),
        ('Y4', '25-qubit fSim grid', 'ccs_q20_H8', 'ccs', 'Coherent core, 20 qubits'),
        ('Y4', '25-qubit fSim grid', 'gpu_1e-5_2e-5_3e-5', 'pp', 'Pauli-path, GPU'),
        ('P3', '30-qubit Clifford + Rz grid', PP5, 'pp', 'Pauli-path, GPU'),
        ('P3', '30-qubit Clifford + Rz grid', 'mps.cpu_dimension128', 'mps', 'Matrix product state, χ = 128')):
    e, d = exact(C), load(C, tag)
    ks = sorted(k for k in d if k in e and d[k] is not None)
    out['calibration'].append(dict(grid=C, circuit=label, kind=kind, method=method,
                                   points=[[k, round(float(e[k]), 5), round(float(d[k]), 5)] for k in ks],
                                   **stats([d[k] for k in ks], [e[k] for k in ks])))
json.dump(out, sys.stdout, separators=(',', ':'), ensure_ascii=False)
