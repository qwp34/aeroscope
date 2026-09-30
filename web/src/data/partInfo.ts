import type { PartKind, ViewState } from '../types';

/* 상세보기 팝업에 쓰는 부품 설명 (화면 문구)
   형상은 대표 형상이야. 실제 KF-21 부품·배치 아님 → 팝업에도 표시함 */

export const STATE_LABEL: Record<ViewState, string> = {
  pending: '미점검', cause: '원인', affect: '영향', suspect: '측정 이상', ok: '정상', off: '미연동',
};

/** 상태 기호: 색을 구분하기 어려운 환경에서도 알아볼 수 있게 색과 함께 씀 */
export const STATE_ICON: Record<ViewState, string> = {
  pending: '…', cause: '✕', affect: '!', suspect: '?', ok: '✓', off: '–',
};

/** 범례 순서 */
export const LEGEND: ViewState[] = ['pending', 'cause', 'affect', 'suspect', 'ok', 'off'];

export const KIND_INFO: Record<PartKind, { label: string; role: string; checks: string[] }> = {
  battery: {
    label: '배터리',
    role: '계통 전원입니다. 차단기와 릴레이를 거쳐 버스에 전력을 공급합니다.',
    checks: ['단자 체결 토크', '무부하 출력 전압', '케이스 온도'],
  },
  breaker: {
    label: '회로차단기',
    role: '과전류가 흐르면 회로를 끊어(트립) 하류 계통을 보호합니다. 푸시-풀 버튼으로 리셋합니다.',
    checks: ['트립 버튼 상태 (눌림/튀어나옴)', '단자 체결 토크', '접점 도통'],
  },
  relay: {
    label: '릴레이',
    role: '제어 신호로 전력 경로를 열고 닫는 스위치입니다.',
    checks: ['코일 구동 전압', '접점 저항', '커넥터 결합'],
  },
  inverter: {
    label: '인버터',
    role: 'DC 버스 전력을 AC로 변환해 AC 부하에 공급합니다.',
    checks: ['입력 DC / 출력 AC 전압', '방열판 체결', '커넥터 결합'],
  },
  fan: {
    label: '송풍기',
    role: '장비 냉각용 송풍기입니다. AC 계통에서 전력을 받습니다.',
    checks: ['전원 인가 여부', '회전 방해물', '커넥터 결합'],
  },
  load: {
    label: '부하',
    role: '전력을 소비하는 장비입니다. 통합시험에서는 부하 전류로 계통 동작을 확인합니다.',
    checks: ['전원 인가 여부', '소모 전류', '배선 도통'],
  },
  sensor: {
    label: '센서',
    role: '시험 중 전압·전류·온도·개폐 위치·회전수를 측정해 Agent에 전달합니다.',
    checks: ['커넥터 결합', '신호선 도통', '교정 상태'],
  },
};

/** 센서 ID 앞글자 → 측정 항목 (ADAPT 명명 규칙) */
export function sensorMeasure(id: string): { what: string; unit: string } {
  if (id.startsWith('ESH') || id.startsWith('ISH')) return { what: '개폐 위치', unit: '열림/닫힘' };
  if (id.startsWith('IT')) return { what: '전류', unit: 'A' };
  if (id.startsWith('TE')) return { what: '온도', unit: '°F' };   // ADAPT 원본이 화씨 (74 °F ≈ 23 °C)
  if (id.startsWith('ST')) return { what: '회전수', unit: 'RPM' };
  if (id.startsWith('E')) return { what: '전압', unit: 'V' };
  return { what: '측정값', unit: '' };
}

/** 판정 상태별 권장 조치 */
export const ACTION: Record<ViewState, { title: string; text: string }> = {
  pending: { title: '미점검', text: '아직 점검 전입니다. 진단을 실행하면 점검 결과가 표시됩니다.' },
  cause: {
    title: '부적합 · 조치 필요',
    text: '아래 점검 항목을 확인하고 재장착 또는 교체한 뒤 통합시험을 다시 수행하십시오.',
  },
  affect: {
    title: '재시험 대상',
    text: '부품 자체 결함은 아닙니다. 원인 부품을 조치한 뒤 재시험으로 정상 동작을 확인하십시오.',
  },
  suspect: {
    title: '판정 보류 · 측정 확인',
    text: '센서 값만 변했고 주변 계통은 정상입니다. 센서 배선·커넥터·교정 상태를 먼저 확인하고 재측정하십시오. 제품 판정은 보류합니다.',
  },
  ok: { title: '정상', text: '조치가 필요하지 않습니다.' },
  off: { title: '미연동', text: '이번 시험 대상 계통에 연결되지 않은 부품입니다.' },
};
