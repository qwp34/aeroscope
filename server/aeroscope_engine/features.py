"""시험 초반 25 s를 자기 기준으로 삼아 변화 시점과 센서별 변화 피처를 뽑는다 (라벨 미사용).
근거: 시험마다 배터리 상태가 달라 공통 기준보다 자기 기준이 정확하고, 이 데이터의 고장은 모두 30 s 이후 발생."""
from __future__ import annotations
import numpy as np
import pandas as pd
from .io import SENSORS

POSITION = ['ESH244A', 'ISH236']
ANALOG = [s for s in SENSORS if s not in POSITION]
REF_END = 25.0


def baseline(d: pd.DataFrame) -> tuple[pd.Series, pd.Series]:
    pre = d[d.t < REF_END]
    mu = pre[SENSORS].mean()
    sd = pre[SENSORS].std().clip(lower=mu.abs() * 0.002 + 1e-3)
    return mu, sd


def onset(d: pd.DataFrame) -> float | None:
    """처음으로 어떤 센서든 자기 기준 대비 8σ(4샘플 중앙값)를 넘거나 스위치 위치가 바뀐 시각."""
    pre = d[d.t < REF_END]
    mu = pre[ANALOG].mean()
    sd = pre[ANALOG].std().clip(lower=mu.abs() * 0.004 + 2e-3)
    z = ((d[ANALOG] - mu) / sd).abs().rolling(4).median()
    hit = (z > 8).any(axis=1) | (d[POSITION] != pre[POSITION].iloc[0]).any(axis=1)
    idx = np.where(hit.values & (d.t.values >= REF_END))[0]
    return float(d.t.values[idx[0]]) if len(idx) else None


def features(d: pd.DataFrame) -> dict:
    t0 = onset(d)
    pre = d[d.t < REF_END]
    post = d[d.t >= (t0 if t0 is not None else REF_END)]
    mu, sd = baseline(d)
    f: dict = {'onset': t0 if t0 is not None else -1, 'has_onset': int(t0 is not None)}
    for s in SENSORS:
        dev = (post[s] - mu[s]) / sd[s]
        f[f'z_{s}'] = dev.mean()
        f[f'zmax_{s}'] = dev.abs().max()
        f[f'rel_{s}'] = (post[s].mean() - mu[s]) / max(abs(mu[s]), 1e-3)
        r1 = pre[s].rolling(20).std().median()
        r2 = post[s].rolling(20).std().median() if len(post) > 25 else r1
        f[f'vr_{s}'] = np.log((r2 + 1e-6) / (r1 + 1e-6))
        f[f'frac_{s}'] = (dev.abs() > 6).mean()
        f[f'slope_{s}'] = np.polyfit(post.t, post[s], 1)[0] / max(abs(mu[s]), 1e-3) if len(post) > 10 else 0.0
    return f


def feature_names() -> list[str]:
    names = ['onset', 'has_onset']
    for s in SENSORS:
        names += [f'{k}_{s}' for k in ('z', 'zmax', 'rel', 'vr', 'frac', 'slope')]
    return names
