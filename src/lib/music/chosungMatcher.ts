// 한글 초성 유니코드 분리 및 인기곡 초성 자동완성 매칭 유틸리티

const CHOSUNG_LIST = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
  'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'
];

/**
 * 한글 문자열에서 초성만 추출하는 함수 (예: '뉴진스' ➔ 'ㄴㅈㅅ')
 */
export function extractChosung(str: string): string {
  let chosung = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i) - 44032;
    if (code >= 0 && code <= 11172) {
      const chosungIndex = Math.floor(code / 588);
      chosung += CHOSUNG_LIST[chosungIndex];
    } else {
      chosung += str[i];
    }
  }
  return chosung;
}

/**
 * 입력된 쿼리가 초성(ㄱ-ㅎ)으로만 구성되어 있는지 검사 (예: 'ㄴ', 'ㄴㅈ', 'ㄴㅈㅅ')
 */
export function isChosungQuery(query: string): boolean {
  const chosungRegex = /^[ㄱ-ㅎ\s]+$/;
  return chosungRegex.test(query.trim());
}

/**
 * 초성 키워드 ➔ 인기 가수 및 곡 키워드 맵
 */
export const CHOSUNG_SEARCH_MAP: Record<string, string[]> = {
  // ㄴ 계열
  'ㄴ': ['NewJeans', '뉴진스', '노을', '나얼', '넬', '남진'],
  'ㄴㅈ': ['NewJeans', '뉴진스', '나얼'],
  'ㄴㅈㅅ': ['NewJeans', '뉴진스'],

  // ㅂ 계열
  'ㅂ': ['방탄소년단', 'BTS', 'BLACKPINK', '블랙핑크', 'BIGBANG', '볼빨간사춘기', '백예린', '박효신'],
  'ㅂㅌ': ['방탄소년단', 'BTS'],
  'ㅂㅌㅅㄴㄷ': ['방탄소년단', 'BTS'],
  'ㅂㄹ': ['BLACKPINK', '블랙핑크'],
  'ㅂㄹㅍㅋ': ['BLACKPINK', '블랙핑크'],
  'ㅂㅎㅅ': ['박효신'],

  // ㅇ 계열
  'ㅇ': ['아이유', 'IVE', '아이브', 'aespa', '에스파', 'AKMU', '악뮤', '이무진', '영웅 뮤지컬'],
  'ㅇㅇ': ['아이유', '아이브', '아일릿', '이무진'],
  'ㅇㅇㅂ': ['IVE', '아이브'],
  'ㅇㅅㅍ': ['aespa', '에스파'],
  'ㅇㅁ': ['AKMU', '악뮤'],
  'ㅇㅁㅈ': ['이무진'],

  // ㄷ 계열
  'ㄷ': ['DAY6', '데이식스', '디즈니 OST', '동방신기', '다비치', '딘'],
  'ㄷㅇ': ['DAY6', '데이식스'],
  'ㄷㅇㅅㅅ': ['DAY6', '데이식스'],
  'ㄷㅈㄴ': ['디즈니 OST'],

  // ㄹ 계열
  'ㄹ': ['RIIZE', '라이즈', 'LE SSERAFIM', '르세라핌', '레드벨벳', '로꼬'],
  'ㄹㅇ': ['RIIZE', '라이즈'],
  'ㄹㅇㅈ': ['RIIZE', '라이즈'],
  'ㄹㅅ': ['LE SSERAFIM', '르세라핌'],
  'ㄹㅅㄹㅍ': ['LE SSERAFIM', '르세라핌'],

  // ㅅ 계열
  'ㅅ': ['SEVENTEEN', '세븐틴', '성시경', '십센치', '송가인'],
  'ㅅㅂ': ['SEVENTEEN', '세븐틴'],
  'ㅅㅂㅌ': ['SEVENTEEN', '세븐틴'],
  'ㅅㅅㄱ': ['성시경'],
  'ㅅㅅㅊ': ['10cm', '십센치'],

  // ㅌ 계열
  'ㅌ': ['태연', 'TAEYEON', '투모로우바이투게더', 'TXT', '트와이스'],
  'ㅌㅇ': ['태연', 'TAEYEON', '트와이스'],
  'ㅌㅇㅇ': ['태연', 'TAEYEON'],
  'ㅌㅇㅅ': ['트와이스'],

  // ㅈ 계열
  'ㅈ': ['Zion.T', '자이언티', '잔나비', '지코', '지킬앤하이드', 'G-DRAGON'],
  'ㅈㅇ': ['Zion.T', '자이언티', '장범준'],
  'ㅈㅇㅇㅌ': ['Zion.T', '자이언티'],
  'ㅈㄴㅂ': ['잔나비'],
  'ㅈㅋ': ['지코'],
  'ㅈㄷ': ['G-DRAGON', '지드래곤'],

  // ㄱ 계열
  'ㄱ': ['G-DRAGON', '검정치마', '국카스텐', '김광석'],
  'ㄱㅈㅊㅁ': ['검정치마'],
  'ㄱㄱㅅ': ['김광석'],

  // ㅎ 계열
  'ㅎ': ['헤이즈', 'HYNN', '휘인', '하현상', '혁오'],
  'ㅎㅇ': ['헤이즈', '휘인'],
  'ㅎㅇㅈ': ['헤이즈'],

  // ㅁ 계열
  'ㅁ': ['뮤지컬', '뮤지컬 OST', '멜로망스', '마마무', '몬스타엑스', '미노이'],
  'ㅁㅈㅋ': ['뮤지컬', '뮤지컬 OST'],
  'ㅁㄹㅁㅅ': ['멜로망스'],
  'ㅁㅁㅁ': ['마마무'],

  // ㅊ 계열
  'ㅊ': ['청하', '최유리', '체리필터', '캣츠 뮤지컬'],
  'ㅊㅎ': ['청하'],

  // ㅍ 계열
  'ㅍ': ['폴킴', '박재범', '피키블라인더스'],
  'ㅍㅋ': ['폴킴'],
};

/**
 * 초성 쿼리가 들어왔을 때 매핑된 실시간 검색 키워드 목록을 반환
 */
export function getChosungSearchQueries(chosung: string): string[] {
  const clean = chosung.trim();
  if (CHOSUNG_SEARCH_MAP[clean]) {
    return CHOSUNG_SEARCH_MAP[clean];
  }

  const candidates = [
    { name: 'NewJeans', chosung: 'ㄴㅈㅅ' },
    { name: '방탄소년단', chosung: 'ㅂㅌㅅㄴㄷ' },
    { name: '아이유', chosung: 'ㅇㅇ' },
    { name: 'IVE', chosung: 'ㅇㅇㅂ' },
    { name: 'aespa', chosung: 'ㅇㅅㅍ' },
    { name: 'DAY6', chosung: 'ㄷㅇㅅㅅ' },
    { name: 'RIIZE', chosung: 'ㄹㅇㅈ' },
    { name: 'SEVENTEEN', chosung: 'ㅅㅂㅌ' },
    { name: '태연', chosung: 'ㅌㅇ' },
    { name: 'Zion.T', chosung: 'ㅈㅇㅇㅌ' },
    { name: '뮤지컬', chosung: 'ㅁㅈㅋ' },
  ];

  const matched = candidates.filter((c) => c.chosung.startsWith(clean) || c.name.toLowerCase().includes(clean.toLowerCase()));
  if (matched.length > 0) {
    return matched.map((m) => m.name);
  }

  return ['NewJeans', '아이유', '뮤지컬'];
}
