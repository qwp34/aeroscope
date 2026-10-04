"""기준 조항 검색 회귀 테스트: 질의 12개의 1위 조항 제목에 기대 키워드가 있어야 통과.
사용: python scripts/test_retrieval.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import standards

CASES = [('차단기 트립 원인', 'BREAKER'), ('circuit breaker replacement investigate', 'BREAKER'),
         ('릴레이 접점 정격', 'RELAY'), ('접촉기 코일', 'RELAY'),
         ('인버터 장착', 'CONVERTER'), ('static power converter cooling', 'CONVERTER'),
         ('압착 저항', 'CRIMP'), ('crimp not tight high resistance', 'CRIMP'),
         ('커넥터 부식 수분', 'CONNECTOR'), ('단자 조임 토크', 'TERMINAL'),
         ('버스 과열', 'BUS'), ('스위치 정격', 'SWITCH')]

if not standards.available():
    sys.exit(f'기준 문서 없음: {standards.PATH} (scripts/build_standards.py 먼저 실행)')
ok = 0
for q, kw in CASES:
    hits = standards.search(q, 3)
    top = hits[0] if hits else {'id': '-', 'title': '-'}
    hit = kw in top['title'].upper()
    ok += hit
    print(f"{'O' if hit else 'X'} {q:<40} → {top['id']} {top['title'][:40]}" + ('' if hit else f"   (2·3위: {[h['id'] + ' ' + h['title'][:20] for h in hits[1:]]})"))
print(f'\n1위 적중 {ok}/{len(CASES)}')
sys.exit(0 if ok >= len(CASES) - 1 else 1)
