"""원본 데이터로 피처를 만들고 분류기를 학습해 artifacts/model.joblib 저장.
사용: ADAPT_RAW=<dxc13_sample_dxc11_comp_dp1_20110819 폴더> python build_model.py"""
import os
from pathlib import Path
import pandas as pd
from aeroscope_engine.io import load_labels, load_test
from aeroscope_engine.features import features
from aeroscope_engine.model import train

RAW = Path(os.environ.get('ADAPT_RAW', '../data/dxc13_sample_dxc11_comp_dp1_20110819'))
OUT = Path(__file__).parent / 'artifacts'
OUT.mkdir(exist_ok=True)
L = load_labels(RAW / 'DXC11_DP1comp20110819.xls')
rows = []
for f in L.file:
    d, _ = load_test(RAW / f'{f}.txt')
    rows.append({'file': f, **features(d)})
F = pd.DataFrame(rows)
F.to_csv(OUT / 'features.csv', index=False)
train(F, L, OUT / 'model.joblib')
print('saved', OUT / 'model.joblib', F.shape)
