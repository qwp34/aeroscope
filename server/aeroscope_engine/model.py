"""ML 분류기 (ExtraTrees). 규칙에 안 걸리는 미세 고장(드리프트·간헐·저항 변화)을 판단한다.
데모 정직성: 학습에 쓴 시험을 그대로 맞히지 않도록, 원본 실험(base) 단위 5-fold로 나눠
각 시험은 '자기 fold를 뺀 모델'로 판정한다."""
from __future__ import annotations
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.model_selection import StratifiedGroupKFold
from .features import feature_names

N_FOLDS = 5


def _fit(X, y, seed=0):
    return ExtraTreesClassifier(n_estimators=400, random_state=seed, class_weight='balanced', n_jobs=-1).fit(X, y)


def train(F: pd.DataFrame, labels: pd.DataFrame, out: str | Path) -> dict:
    """F: file + feature columns. labels: io.load_labels 결과."""
    X = F.merge(labels[['file', 'comp', 'base']], on='file')
    cols = feature_names()
    Xm, y, g = X[cols].fillna(0).values, X.comp.values, X.base.values
    fold_of, models = {}, []
    for k, (tr, te) in enumerate(StratifiedGroupKFold(N_FOLDS, shuffle=True, random_state=0).split(Xm, y, g)):
        models.append(_fit(Xm[tr], y[tr]))
        for i in te:
            fold_of[X.file.iloc[i]] = k
    bundle = {'cols': cols, 'folds': models, 'fold_of': fold_of, 'full': _fit(Xm, y)}
    joblib.dump(bundle, out, compress=3)
    return bundle


class Classifier:
    def __init__(self, path: str | Path):
        self.b = joblib.load(path)

    def predict(self, feats: dict, file_id: str | None = None) -> list[tuple[str, float]]:
        k = self.b['fold_of'].get(file_id) if file_id else None
        m = self.b['folds'][k] if k is not None else self.b['full']
        x = np.array([[feats.get(c, 0) or 0 for c in self.b['cols']]], dtype=float)
        p = m.predict_proba(x)[0]
        order = np.argsort(-p)
        return [(m.classes_[i], float(p[i])) for i in order[:5]]
