"""227건 전체를 서비스와 똑같은 diagnose()로 돌려 정답과 비교 (각 시험은 자기 fold 제외 모델)."""
import os, json
from pathlib import Path
import pandas as pd
from aeroscope_engine.io import load_labels
from aeroscope_engine.diagnose import diagnose
from aeroscope_engine.model import Classifier

RAW = Path(os.environ.get('ADAPT_RAW', '../data/dxc13_sample_dxc11_comp_dp1_20110819'))
L = load_labels(RAW / 'DXC11_DP1comp20110819.xls')
clf = Classifier(Path(__file__).parent / 'artifacts' / 'model.joblib')
rows = []
for _, r in L.iterrows():
    dg = diagnose(RAW / f'{r.file}.txt', clf, r.file)
    pred = dg.cause or ([dg.suspect] if dg.suspect else ['NOMINAL'])
    top3 = [c for c, _ in dg.candidates[:3]]
    exp_verdict = {'nominal': 'pass', 'sensor': 'hold'}.get(r.category, 'fail')
    rows.append(dict(file=r.file, comp=r.comp, mode=r['mode'], category=r.category, method=dg.method,
                     pred='|'.join(pred), hit=r.comp in pred, strict=(len(pred) == 1 and pred[0] == r.comp),
                     top3=(r.comp in pred) or (r.comp in top3), verdict=dg.verdict, verdict_ok=dg.verdict == exp_verdict))
R = pd.DataFrame(rows)
nom = R[R.category == 'nominal']
m = dict(n=len(R), top1_group=R.hit.mean(), top1_strict=R.strict.mean(), top3=R.top3.mean(),
         verdict_acc=R.verdict_ok.mean(), nominal_false_fail=(nom.verdict != 'pass').mean(),
         by_category=R.groupby('category').hit.mean().round(3).to_dict(),
         by_method=R.groupby('method').hit.agg(['size', 'mean']).round(3).to_dict('index'))
print(json.dumps(m, ensure_ascii=False, indent=1, default=float))
print(R[~R.hit][['comp', 'mode', 'method', 'pred']].to_string())
R.to_csv(Path(__file__).parent / 'artifacts' / 'eval.csv', index=False)
json.dump(m, open(Path(__file__).parent / 'artifacts' / 'metrics.json', 'w'), ensure_ascii=False, indent=1, default=float)
