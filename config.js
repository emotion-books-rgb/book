// ========================================
// 도서관 시스템 설정
// ========================================

const CONFIG = {
  SHEET_ID: '1TLzXn5xCCWaYQoe7_ylqAULPwzJA6QLVkucQQpZZSR4',
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxof0jR8-tZ0k5X27TsF9gp5V9I6BHBgpmp2U90m-SgwNL9LK6P_27bF6whcO2c3X8I5A/exec',
  // 설교 사이트(sermon.schurch.kr)와 같은 유튜브 키. 이달의 테마의 설교 영상 목록 읽기 전용
  YT_API_KEY: 'AIzaSyAtXb5ByorpX1zB2a1P-yLLDzwI-aszJ9g',
  SHEETS: {
    BOOKS: '도서목록',
    LOANS: '대출관리',
    MEMBERS: '회원목록',
    REVIEWS: '독자후기'
  },
  CATEGORIES: [
    { code: '신', name: '신앙생활' },
    { code: '성', name: '성경공부' },
    { code: '영', name: '영성' },
    { code: '복', name: '복음' },
    { code: '양', name: '교양' },
    { code: '선', name: '선교' },
    { code: '사', name: '교회사' },
    { code: '청', name: '청소년' },
    { code: '가', name: '가정' },
    { code: '교', name: '교리' }
  ]
};
