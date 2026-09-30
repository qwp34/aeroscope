"""원본 .txt 파서와 라벨(xls) 로더. .scn 파일은 정답(faultInjection)이 들어 있어 절대 읽지 않는다."""
from __future__ import annotations
import re
from pathlib import Path
import numpy as np
import pandas as pd

SENSORS = ['E240', 'E242', 'E265', 'E281', 'ESH244A', 'ISH236', 'IT240', 'IT267', 'IT281', 'ST516', 'TE228']
GRID_DT = 0.5          # 2 Hz 공통 격자
DURATION = 240.0


def read_raw(path: str | Path) -> pd.DataFrame:
    """AntagonistData 행만 읽어 (t초 + 센서 11열). 센서별 기록 주기가 달라 NaN이 많다."""
    rows = [l.rstrip('\n').split('\t') for l in open(path, encoding='utf-8', errors='replace')]
    hdr = next(r for r in rows if r[0] == 'SensorData')[2:]
    data = [r[2:] for r in rows if r[0] == 'AntagonistData']
    ts = [re.sub(r' GMT.*', '', r[1]) for r in rows if r[0] == 'AntagonistData']
    df = pd.DataFrame(data, columns=hdr).replace({'true': '1', 'false': '0', '': np.nan})
    df = df.apply(pd.to_numeric, errors='coerce')
    t = pd.to_datetime(ts, format='%Y-%m-%d %H:%M:%S.%f')
    df.insert(0, 't', (t - t[0]).total_seconds())
    return df[['t'] + SENSORS]


def to_grid(raw: pd.DataFrame) -> pd.DataFrame:
    """멀티레이트(10/2/1 Hz) → 0.5 s 격자, 직전 값 유지."""
    g = raw.groupby('t')[SENSORS].last().ffill()
    grid = np.round(np.arange(0, DURATION + 1e-6, GRID_DT), 3)
    out = g.reindex(g.index.union(grid)).ffill().bfill().loc[grid]
    return out.reset_index().rename(columns={'index': 't'})


def load_test(path: str | Path) -> tuple[pd.DataFrame, dict]:
    raw = read_raw(path)
    info = {
        'duration_s': round(float(raw.t.iloc[-1]), 1),
        'channels': len(SENSORS),
        'missing_channels': int(sum(raw[s].notna().sum() == 0 for s in SENSORS)),
        'rows': len(raw),
    }
    return to_grid(raw), info


def load_labels(xls: str | Path) -> pd.DataFrame:
    """정답 시트 → file, comp, mode, t_fault, category, base (학습·평가 전용)."""
    x = pd.read_excel(xls, header=None, skiprows=2)
    x = x.iloc[:, :9]
    x.columns = ['file', 'comp', 'mode', 't_fault', 'm', 'dp', 'mf', 'mn', 'action']
    x = x[x.file.astype(str).str.startswith('Exp_')].copy()
    x['comp'] = x.comp.fillna('NOMINAL')
    x['mode'] = x['mode'].fillna('Nominal')
    sen = x.comp.str.match(r'^(E|IT|ST|TE|ISH|ESH)\d')
    x['category'] = np.select([x.comp == 'NOMINAL', sen, x.comp.isin(['AC483', 'DC485'])],
                              ['nominal', 'sensor', 'load'], default='switch_hw')
    x['base'] = x.file.str.extract(r'(Exp_\d+_\d+)')[0].fillna(x.file.str.extract(r'(Exp_\d+)')[0])
    return x.reset_index(drop=True)
