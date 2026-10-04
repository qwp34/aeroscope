"""로컬 HCX 연결 점검: server/.env 의 HCX_API_KEY로 실제 CLOVA Studio를 호출해 본다.
사용: cd server && python scripts/hcx_check.py [시험ID]   (기본 A-017)"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.main import hcx, CATALOG, RAW, clf          # .env 로드 포함
from aeroscope_engine.diagnose import diagnose
from app.agent import run_agent

tid = sys.argv[1] if len(sys.argv) > 1 else 'A-017'
print(f'모델: {hcx.model} · 키 설정: {"예" if hcx.enabled else "아니오 (server/.env 확인)"}')
if not hcx.enabled:
    sys.exit(1)
t = time.time()
print('1) 단순 호출:', hcx.chat([{'role': 'user', 'content': '한 단어로 답해: 연결 확인'}], max_tokens=20).get('content'), f'({time.time()-t:.1f}s)')
f = CATALOG.get(tid, tid)                          # A-017 또는 원본 파일명 둘 다 허용
dg = diagnose(RAW / f'{f}.txt', clf, f)
print(f'2) 에이전트 실행 ({tid}):')
md, note = run_agent(dg, tid, hcx, lambda tool, n: print(f'   HCX → {tool}() {n}'))
print(f'   성적서: {note}  ({time.time()-t:.1f}s)\n')
print(md)
if '실패' in note and getattr(run_agent, 'last_draft', None):
    print('\n----- (참고) 검증에서 거부된 HCX 초안 -----')
    print(run_agent.last_draft)
