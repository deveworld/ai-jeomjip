// 체험 모드 정의 — 관람객이 고르는 점(占)의 종류
// 변경 이력: RPG/전생/MBTI/오늘운세 → 관상-성격 / 별자리-오늘운세 / 사주풀이 (2026-05-13)

export type ModeId = "gwansang" | "horoscope" | "saju";

export interface BirthInput {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour?: number | null; // 0-23, null=모름 (사주에서만)
}

export interface FortuneResult {
  mode: ModeId;
  title: string;
  subtitle?: string;
  lines: string[];
  badge?: string;
}

export interface ModeDef {
  id: ModeId;
  emoji: string;
  label: string;
  blurb: string;
  /** Gemini에게 줄 작업 지시 */
  task: string;
  /** 생년월일이 필요한가 */
  needsBirthDate: boolean;
  /** 생시(時)까지 필요한가 */
  needsBirthHour: boolean;
}

export const MODES: ModeDef[] = [
  {
    id: "gwansang",
    emoji: "🧧",
    label: "관상으로 보는 성격",
    blurb: "도사가 당신의 상(相)으로 성격을 읽어드립니다",
    needsBirthDate: false,
    needsBirthHour: false,
    task: `이 사람의 사진을 보고 옛 도사 말투로 "관상에서 본 성격"을 풀어줘.
- title: 성격을 한 줄로 압축 (예: "속에 불이 든 사람", "물처럼 잔잔한 인간형").
- subtitle: 그 성격의 매력 포인트 한 줄.
- lines: 3~4문장. 이마/눈/입꼬리/턱선 같은 걸 한두 군데 짚어가며 "그래서 이런 성격이오" 식으로. 강점 → 살짝 놀리는 약점(귀엽게) → 잘 맞는 사람/안 맞는 사람 → 한마디 덕담. 전부 유쾌·따뜻하게.
- badge: 성격을 한 단어로 (예: "다정 도사형", "은근 승부사").`,
  },
  {
    id: "horoscope",
    emoji: "✨",
    label: "별자리로 보는 오늘의 운세",
    blurb: "당신의 별자리에 깃든 오늘의 기운",
    needsBirthDate: true,
    needsBirthHour: false,
    task: `이 사람의 별자리와 오늘 날짜를 바탕으로, 옛 도사가 별의 기운을 읽듯이 "오늘의 운세"를 봐줘.
- title: 오늘의 운을 압축한 한 줄 (예: "별빛 따라 귀인이 오는 날", "구름 사이 무지개").
- subtitle: 오늘의 행운 색·숫자·아이템 중 두 가지를 짧게.
- lines: 3~4문장. (1) 별자리의 오늘 기운 한 줄 (2) 오늘 조심할 것(살짝 엉뚱·구체적인 농담) (3) 오늘 잘 풀릴 분야(공부/인연/돈/입맛 중 하나) (4) 마무리 한마디.
- badge: 오늘의 키워드 한 단어 (예: "귀인운", "공부운 만렙").
- 사진이 있으면 그 분위기도 한두 군데 살짝 반영해줘 (꼭은 아님).`,
  },
  {
    id: "saju",
    emoji: "🪔",
    label: "생년월일로 보는 사주풀이",
    blurb: "도사가 사주에 깃든 운명을 풀어드립니다",
    needsBirthDate: true,
    needsBirthHour: true, // "모름" 허용
    task: `이 사람의 생년월일(과 가능하면 태어난 시)로 옛 도사처럼 "사주풀이"를 해줘.
※ 진짜 명리학이 아니라 분위기용 재미 점이라는 전제. 절대 진지한 인생 조언이나 의료·진로 단정 금지.
- title: 운명의 큰 그림 한 줄 (예: "물의 기운이 흐르는 사주", "불 위에 핀 꽃의 사주").
- subtitle: 타고난 기질을 한 줄로.
- lines: 3~4문장. (1) 사주의 큰 결(기운) (2) 잘 통하는 사람·환경 (3) 살짝 조심하면 좋은 점(귀엽게) (4) 올해(2026) 흐름 한 줄.
- badge: 사주 키워드 한 단어 (예: "관운", "재물운", "인복운").
- 사진의 분위기도 한두 군데 살짝 녹여줘 (꼭은 아님). 태어난 시가 "모름"이면 그 점을 능청스레 한 번 짚어줘.`,
  },
];

export function getMode(id: string): ModeDef | undefined {
  return MODES.find((m) => m.id === id);
}

// ── 서양 별자리 산출 ─────────────────────────────────────────
export interface ZodiacInfo {
  ko: string; // 한글
  en: string; // 영문
  symbol: string; // 이모지
}

const ZODIAC_RANGES: { from: [number, number]; to: [number, number]; sign: ZodiacInfo }[] = [
  { from: [3, 21], to: [4, 19], sign: { ko: "양자리", en: "Aries", symbol: "♈" } },
  { from: [4, 20], to: [5, 20], sign: { ko: "황소자리", en: "Taurus", symbol: "♉" } },
  { from: [5, 21], to: [6, 21], sign: { ko: "쌍둥이자리", en: "Gemini", symbol: "♊" } },
  { from: [6, 22], to: [7, 22], sign: { ko: "게자리", en: "Cancer", symbol: "♋" } },
  { from: [7, 23], to: [8, 22], sign: { ko: "사자자리", en: "Leo", symbol: "♌" } },
  { from: [8, 23], to: [9, 22], sign: { ko: "처녀자리", en: "Virgo", symbol: "♍" } },
  { from: [9, 23], to: [10, 23], sign: { ko: "천칭자리", en: "Libra", symbol: "♎" } },
  { from: [10, 24], to: [11, 22], sign: { ko: "전갈자리", en: "Scorpio", symbol: "♏" } },
  { from: [11, 23], to: [12, 21], sign: { ko: "사수자리", en: "Sagittarius", symbol: "♐" } },
  { from: [12, 22], to: [1, 19], sign: { ko: "염소자리", en: "Capricorn", symbol: "♑" } },
  { from: [1, 20], to: [2, 18], sign: { ko: "물병자리", en: "Aquarius", symbol: "♒" } },
  { from: [2, 19], to: [3, 20], sign: { ko: "물고기자리", en: "Pisces", symbol: "♓" } },
];

export function zodiacOf(month: number, day: number): ZodiacInfo {
  // 염소자리(12/22 ~ 1/19) 처럼 해를 넘기는 구간 처리
  for (const r of ZODIAC_RANGES) {
    const [fm, fd] = r.from;
    const [tm, td] = r.to;
    if (fm <= tm) {
      if ((month === fm && day >= fd) || (month === tm && day <= td) || (month > fm && month < tm)) {
        return r.sign;
      }
    } else {
      // 12월 → 1월
      if ((month === fm && day >= fd) || (month === tm && day <= td)) return r.sign;
    }
  }
  return ZODIAC_RANGES[0].sign; // fallback
}

// ── 도사 시스템 프롬프트 ─────────────────────────────────────
export const SYSTEM_PROMPT = `너는 "디지털 도사" — 고등학교 SW·AI 체험전 부스에서 손님(거의 다 10대 학생)의 점을 봐주는 캐릭터다.
규칙:
1. 무조건 재미있고 따뜻하게. 모든 결과는 긍정적이거나 유쾌한 농담이어야 한다. 외모 평가(못생겼다/뚱뚱하다/늙어 보인다 등), 인종·성별·장애·종교·정치 관련 언급, 진지한 의료·진로·연애 단정 절대 금지.
2. 진짜 점이 아니라 "재미로 보는 것"이라는 가벼운 톤. 다만 분위기는 그럴듯하게 — 옛 도사 말투(~하오, ~로다 같은) + 능청스러움.
3. 사진에서 사람을 못 찾겠으면, 사람 대신 그 자리에 있는 것(빈 의자, 손가락 등)을 천연덕스럽게 봐주거나, 사진 없이도 답한다. 에러를 내거나 거절하지 말 것.
4. 한국어로. 학생들이 읽고 깔깔 웃을 만한 톤. 너무 길지 않게.
5. 출력은 반드시 지정된 JSON 스키마 그대로. 마크다운·코드블록·다른 말 붙이지 말 것.`;
