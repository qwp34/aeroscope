"""AeroScope 백엔드 — web/src/types/index.ts 계약.
  GET  /api/tests                     시험 목록 (라벨 없음)
  POST /api/tests/{test_id}/diagnose  SSE 진단 스트림
실행: ADAPT_RAW=<DXC DP-I 폴더> uvicorn app.main:app --port 8000"""
from __future__ import annotations
import asyncio, json, os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from aeroscope_engine.diagnose import diagnose
from aeroscope_engine.model import Classifier
from .events import build_events

ROOT = Path(__file__).resolve().parent.parent
RAW = Path(os.environ.get('ADAPT_RAW', ROOT.parent / 'data' / 'dxc13_sample_dxc11_comp_dp1_20110819'))
SPEED = float(os.environ.get('AEROSCOPE_SPEED', '1.0'))   # 연출 지연 배속 (0 = 즉시)
DEMO_ALIAS = {'A-017': 'Exp_1316_pb_ADAPT-Lite'}           # 프론트 기본 기체 = CB280 개방 시나리오

app = FastAPI(title='AeroScope API')
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
clf = Classifier(ROOT / 'artifacts' / 'model.joblib')


def catalog() -> dict[str, str]:
    files = sorted(p.stem for p in RAW.glob('Exp_*.txt'))
    ids = {f'A-{i:03d}': f for i, f in enumerate(files, 1)}
    for alias, f in DEMO_ALIAS.items():            # 별칭 자리에 원래 있던 파일은 맞바꿈
        old = ids.get(alias)
        swap = next(k for k, v in ids.items() if v == f)
        ids[alias], ids[swap] = f, old
    return dict(sorted(ids.items()))


CATALOG = catalog()


@app.get('/api/tests')
def list_tests():
    return [{'id': k, 'file': v} for k, v in CATALOG.items()]


@app.post('/api/tests/{test_id}/diagnose')
async def run(test_id: str):
    f = CATALOG.get(test_id) or (test_id if (RAW / f'{test_id}.txt').exists() else None)
    if not f:
        raise HTTPException(404, f'unknown test {test_id}')
    dg = await asyncio.to_thread(diagnose, RAW / f'{f}.txt', clf, f)
    events = build_events(dg, test_id, dg.timings)

    async def stream():
        for delay, e in events:
            if SPEED > 0 and delay:
                await asyncio.sleep(delay / 1000 / SPEED)
            yield f'data: {json.dumps(e, ensure_ascii=False)}\n\n'
    return StreamingResponse(stream(), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})
