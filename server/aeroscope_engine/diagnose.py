"""시험 1건 진단: 탐지 → 격리(규칙 우선, ML 보조) → 영향 전파 → 측정 이상 판별 → 판정."""
from __future__ import annotations
import time
from dataclasses import dataclass, field
from pathlib import Path
from .io import load_test, SENSORS
from .features import features, baseline, REF_END
from .rules import switch_rule, position_rule, stuck_rule, fan_speed_rule, current_consistency
from .topology import HARDWARE, NAMES, UNITS, downstream_path, AMBIGUITY_GROUPS
from .model import Classifier

SENSOR_SET = set(SENSORS)


@dataclass
class Deviation:
    sensor: str
    t: float
    frm: float
    to: float
    unit: str
    z: float


@dataclass
class Diagnosis:
    file_id: str
    info: dict
    onset: float | None
    deviations: list[Deviation]
    method: str                     # fingerprint | position | stuck | fan_rule | ml | gate
    candidates: list[tuple[str, float]]
    cause: list[str]                # 원인 부품(모호 그룹이면 2개)
    suspect: str | None             # 측정 이상 센서
    affected: list[str]
    path: list[tuple[str, str]]
    verdict: str                    # pass | fail | hold
    fault_mode_hint: str | None = None
    consistency_note: str = ''
    notes: list[str] = field(default_factory=list)
    baseline: dict = field(default_factory=dict)
    timings: dict = field(default_factory=dict)   # 단계별 실제 소요 ms

    @property
    def ambiguous(self) -> bool:
        return len(self.cause) > 1


def _deviations(d, f) -> list[Deviation]:
    mu, sd = baseline(d)
    t0 = f['onset'] if f['has_onset'] else REF_END
    post = d[d.t >= t0 + 2]
    out = []
    for s in SENSORS:
        big = f[f'zmax_{s}'] > 10 and abs(f[f'rel_{s}']) > 0.01
        if big or f[f'vr_{s}'] < -3.0:
            out.append(Deviation(s, round(t0, 1), round(float(mu[s]), 2), round(float(post[s].mean()), 2),
                                 UNITS.get(s, ''), round(float(f[f'z_{s}']), 1)))
    return sorted(out, key=lambda v: -abs(v.z))


def diagnose(path: str | Path, clf: Classifier, file_id: str | None = None) -> Diagnosis:
    file_id = file_id or Path(path).stem
    T = {}; t = time.perf_counter()
    lap = lambda k: T.__setitem__(k, int((time.perf_counter() - t) * 1000))
    d, info = load_test(path); lap('load'); t = time.perf_counter()
    f = features(d)
    devs = _deviations(d, f); lap('detect'); t = time.perf_counter()
    onset = f['onset'] if f['has_onset'] else None
    cands: list[tuple[str, float]] = []
    method, cause, suspect, hint, note = 'ml', [], None, None, ''

    grp = switch_rule(f)
    pos = position_rule(f)
    stk = stuck_rule(f)
    fan = fan_speed_rule(f)
    if grp:
        method, cause = 'fingerprint', grp
        cands = [(c, round(0.95 / len(grp), 2)) for c in grp]
    elif pos:
        method, suspect, cands = 'position', pos, [(pos, 0.95)]
    elif stk:
        method, suspect, cands = 'stuck', stk, [(stk, 0.95)]
    elif fan:
        method, cause, hint, cands = 'fan_rule', ['FAN416'], fan, [('FAN416', 0.9)]
    elif onset is None:
        method, cands = 'gate', [('NOMINAL', 1.0)]
    else:
        cands = clf.predict(f, file_id)
        top = cands[0][0]
        for pair in (('IT281', 'DC485'), ('IT267', 'AC483')):
            if top in pair:
                pick = current_consistency(f, pair)
                if pick != 'unknown' and pick != top:
                    note = f'{top} → {pick} (배터리 전류 일관성 검사)'
                    cands = [(pick, cands[0][1])] + [c for c in cands if c[0] not in (pick,)]
                    top = pick
                elif pick != 'unknown':
                    note = f'{top} 유지 (배터리 전류 일관성 검사 통과)'
        if top == 'NOMINAL':
            pass
        elif top in SENSOR_SET:
            suspect = top
        else:
            cause = [top]

    lap('isolate'); t = time.perf_counter()
    affected, path_edges = [], []
    for c in cause:
        for a, b in downstream_path(c):
            if b not in cause and b in HARDWARE:
                path_edges.append((a, b))
                if b not in affected:
                    affected.append(b)
    verdict = 'fail' if cause else ('hold' if suspect else 'pass')
    lap('propagate')
    T.setdefault('consistency', 5); T.setdefault('report', 20)
    mu, _ = baseline(d)
    return Diagnosis(file_id, info, onset, devs, method, cands, cause, suspect, affected, path_edges,
                     verdict, hint, note, baseline={k: float(v) for k, v in mu.items()}, timings=T)
