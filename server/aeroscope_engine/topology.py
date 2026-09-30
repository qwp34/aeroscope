"""ADAPT-Lite 전력 계통 — NASA 논문 Fig.3(ADAPT EPS Schematic)과 데이터 고장 지문으로 교차 확인."""
from __future__ import annotations

EDGES: list[tuple[str, str]] = [
    ('BAT2', 'CB236'), ('CB236', 'EY244'), ('EY244', 'EY260'),
    ('EY260', 'CB262'), ('CB262', 'INV2'), ('INV2', 'CB266'),
    ('CB266', 'EY272'), ('EY272', 'AC483'), ('CB266', 'EY275'), ('EY275', 'FAN416'),
    ('EY260', 'CB280'), ('CB280', 'EY284'), ('EY284', 'DC485'),
]
HARDWARE = ['BAT2', 'CB236', 'EY244', 'EY260', 'CB262', 'INV2', 'CB266', 'EY272', 'AC483',
            'EY275', 'FAN416', 'CB280', 'EY284', 'DC485']

NAMES = {
    'BAT2': '배터리', 'CB236': '배터리 차단기', 'EY244': '배터리 릴레이', 'EY260': '부하 버스 릴레이',
    'CB262': '인버터 입력 차단기', 'INV2': '인버터', 'CB266': 'AC 부하 차단기', 'EY272': 'AC 부하 릴레이',
    'AC483': 'AC 부하', 'EY275': '냉각 송풍기 릴레이', 'FAN416': '냉각 송풍기', 'CB280': '필수 DC 버스 차단기',
    'EY284': 'DC 부하 릴레이', 'DC485': 'DC 부하',
    'IT240': '배터리 총 전류', 'TE228': '배터리 온도', 'ISH236': 'CB236 위치', 'E240': '배터리 버스 전압',
    'ESH244A': 'EY244 위치', 'E242': '부하 버스 전압', 'E265': '인버터 AC 출력 전압', 'IT267': 'AC 계통 총 전류',
    'ST516': '송풍기 회전수', 'E281': 'DC 부하 버스 전압', 'IT281': 'DC 부하 전류',
}
UNITS = {'E240': 'V', 'E242': 'V', 'E265': 'V', 'E281': 'V', 'IT240': 'A', 'IT267': 'A', 'IT281': 'A',
         'ST516': 'rpm', 'TE228': '°F', 'ESH244A': '', 'ISH236': ''}

# 센서로 구분할 수 없는 부품 묶음 (물리적으로 같은 현상)
AMBIGUITY_GROUPS = [('CB262', 'INV2'), ('EY275', 'FAN416'), ('EY272', 'AC483'), ('EY284', 'DC485')]


def children(n: str) -> list[str]:
    return [b for a, b in EDGES if a == n]


def downstream_path(n: str) -> list[tuple[str, str]]:
    """원인 부품에서 하류로 퍼지는 배선 (BFS 순서)."""
    out, q = [], [n]
    while q:
        cur = q.pop(0)
        for c in children(cur):
            out.append((cur, c))
            q.append(c)
    return out


def upstream(n: str) -> str | None:
    return next((a for a, b in EDGES if b == n), None)
