// ========================================================
// 서대문교회 도서관 관리 - Google Apps Script
// ========================================================

const SPREADSHEET_ID = '1TLzXn5xCCWaYQoe7_ylqAULPwzJA6QLVkucQQpZZSR4';
const KAKAO_API_KEY = 'c4acb4d498e86b6889f6d770bfe35d70';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    if (action === 'addBook') return addBook(data);
    if (action === 'loan') return requestLoan(data);
    if (action === 'approveLoan') return approveLoan(data);
    if (action === 'rejectLoan') return rejectLoan(data);
    if (action === 'returnBook') return returnBook(data);
    if (action === 'updateBook') return updateBook(data);
    if (action === 'addReview') return addReview(data);
    if (action === 'setThemeBooks') return setThemeBooks(data);
    return ok('unknown action');
  } catch (err) {
    return error(err.toString());
  }
}

// ── GET: 카카오 책 검색 프록시 ──
function doGet(e) {
  const params = e.parameter;
  if (params.action === 'kakaoBook') {
    try {
      let url;
      if (params.isbn) {
        url = `https://dapi.kakao.com/v3/search/book?target=isbn&query=${encodeURIComponent(params.isbn)}`;
      } else if (params.query) {
        url = `https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(params.query)}&size=1`;
      } else {
        return jsonOut({ status: 'error', message: 'isbn 또는 query 필요' });
      }
      const res = UrlFetchApp.fetch(url, {
        headers: { Authorization: `KakaoAK ${KAKAO_API_KEY}` }
      });
      const data = JSON.parse(res.getContentText());
      return jsonOut({ status: 'ok', data: data });
    } catch (err) {
      return jsonOut({ status: 'error', message: err.toString() });
    }
  }
  return jsonOut({ status: 'ok', message: '도서관 API 정상' });
}

// ── 도서 등록 ──
function addBook(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = getOrCreateSheet(ss, '도서목록', [
    '청구기호','분류코드','도서명','저자','출판사','출판연도','ISBN','구입일','메모','상태','등록일'
  ]);
  // 같은 청구기호가 이미 있으면 등록하지 않음 (이중 입력 방지)
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const keys = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
    const want = String(data.청구기호).trim();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]).trim() === want) return error('이미 있는 청구기호: ' + want);
    }
  sh.appendRow([
    data.청구기호, data.분류코드, data.도서명, data.저자,
    data.출판사||'', data.출판연도||'', data.ISBN||'',
    data.구입일||'', data.메모||'', '대출가능', data.등록일 || today()
  ]);
  } finally { lock.releaseLock(); }
  return ok('도서 등록 완료');
}

// ── 도서 정보 변경 ──
function updateBook(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = ss.getSheetByName('도서목록');
  if (!sh) return error('도서목록 시트 없음');
  const rows = sh.getDataRange().getValues();
  const headers = rows[0];
  const colIdx = (name) => headers.indexOf(name);
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(data.청구기호).trim()) {
      const fields = {
        '도서명': data.도서명, '저자': data.저자, '출판사': data.출판사,
        '출판연도': data.출판연도, 'ISBN': data.ISBN,
        '분류코드': data.분류코드, '상태': data.상태, '메모': data.메모
      };
      for (const [field, value] of Object.entries(fields)) {
        const col = colIdx(field);
        if (col >= 0 && value !== undefined && value !== null) {
          sh.getRange(i + 1, col + 1).setValue(value);
        }
      }
      if (data.새청구기호 && data.새청구기호.trim() !== String(data.청구기호).trim()) {
        sh.getRange(i + 1, 1).setValue(data.새청구기호.trim());
      }
      return ok('도서 정보 변경 완료');
    }
  }
  return error('해당 청구기호를 찾을 수 없습니다: ' + data.청구기호);
}

// ── 이달의 테마 도서 지정 ──
// data: { 월:'2027-01', 추가:['성/001/김',...], 제거:['신/002/이',...] }
// 도서목록 시트의 '테마' 열(없으면 만듭니다)에 월을 쉼표로 이어 적습니다.
function setThemeBooks(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = ss.getSheetByName('도서목록');
  if (!sh) return error('도서목록 시트 없음');
  const month = String(data.월 || '').trim();
  if (!/^\d{4}-\d{2}$/.test(month)) return error('월 형식 오류: ' + month);
  let col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('테마') + 1;
  if (col === 0) {
    col = sh.getLastColumn() + 1;
    sh.getRange(1, col).setValue('테마');
  }
  const add = (data.추가 || []).map(function (v) { return String(v).trim(); });
  const del = (data.제거 || []).map(function (v) { return String(v).trim(); });
  const rows = sh.getDataRange().getValues();
  let changed = 0;
  for (let i = 1; i < rows.length; i++) {
    const key = String(rows[i][0]).trim();
    const isAdd = add.indexOf(key) >= 0, isDel = del.indexOf(key) >= 0;
    if (!isAdd && !isDel) continue;
    const cur = String(rows[i][col - 1] || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    const has = cur.indexOf(month) >= 0;
    let next = cur;
    if (isAdd && !has) next = cur.concat([month]);
    if (isDel && has) next = cur.filter(function (x) { return x !== month; });
    if (next.length !== cur.length) {
      sh.getRange(i + 1, col).setValue(next.join(','));
      changed++;
    }
  }
  return ok('테마 도서 ' + changed + '권 변경');
}

// ── 대출 신청 ──
function requestLoan(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const loanSh = getOrCreateSheet(ss, '대출관리', [
    '번호','대출일','이름','연락처','부서','청구기호','도서명','반납예정일','상태','반납일','처리일','비고'
  ]);
  const nextNum = getNextNum(loanSh);
  loanSh.appendRow([
    nextNum, data.대출일, data.이름, data.연락처, data.부서||'',
    data.청구기호, data.도서명, data.반납예정일, '대출신청', '', '', ''
  ]);
  return ok('대출 신청 완료');
}

// ── 대출 승인 ──
function approveLoan(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const loanSh = ss.getSheetByName('대출관리');
  const bookSh = ss.getSheetByName('도서목록');
  if (!loanSh) return error('대출관리 시트 없음');
  const loanRows = loanSh.getDataRange().getValues();
  for (let i = 1; i < loanRows.length; i++) {
    if (String(loanRows[i][0]) === String(data.번호)) {
      loanSh.getRange(i + 1, 9).setValue('대출중');
      loanSh.getRange(i + 1, 11).setValue(data.처리일);
      const callNum = loanRows[i][5];
      if (bookSh) {
        const bookRows = bookSh.getDataRange().getValues();
        for (let j = 1; j < bookRows.length; j++) {
          if (bookRows[j][0] === callNum) { bookSh.getRange(j + 1, 9).setValue('대출중'); break; }
        }
      }
      break;
    }
  }
  return ok('대출 승인 완료');
}

// ── 대출 반려 ──
function rejectLoan(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const loanSh = ss.getSheetByName('대출관리');
  if (!loanSh) return error('대출관리 시트 없음');
  const loanRows = loanSh.getDataRange().getValues();
  for (let i = 1; i < loanRows.length; i++) {
    if (String(loanRows[i][0]) === String(data.번호)) {
      loanSh.getRange(i + 1, 9).setValue('반려');
      loanSh.getRange(i + 1, 11).setValue(data.처리일);
      break;
    }
  }
  return ok('반려 처리 완료');
}

// ── 반납 처리 ──
function returnBook(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const loanSh = ss.getSheetByName('대출관리');
  const bookSh = ss.getSheetByName('도서목록');
  if (!loanSh) return error('대출관리 시트 없음');
  const loanRows = loanSh.getDataRange().getValues();
  for (let i = 1; i < loanRows.length; i++) {
    if (String(loanRows[i][0]) === String(data.번호)) {
      loanSh.getRange(i + 1, 9).setValue('반납완료');
      loanSh.getRange(i + 1, 10).setValue(data.반납일);
      const callNum = loanRows[i][5];
      if (bookSh) {
        const bookRows = bookSh.getDataRange().getValues();
        for (let j = 1; j < bookRows.length; j++) {
          if (bookRows[j][0] === callNum) { bookSh.getRange(j + 1, 9).setValue('대출가능'); break; }
        }
      }
      break;
    }
  }
  return ok('반납 처리 완료');
}

// ── 독자 후기 ──
function addReview(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName('독자후기');
  if (!sh) { sh = ss.insertSheet('독자후기'); sh.appendRow(['이름','도서명','별점','후기','작성일']); }
  sh.appendRow([data.이름, data.도서명, data.별점, data.후기, data.작성일]);
  return ok('후기 등록 완료');
}

// ── 헬퍼 ──
function getOrCreateSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#3a5a3a').setFontColor('white');
  }
  return sh;
}
function getNextNum(sh) {
  const rows = sh.getLastRow();
  if (rows <= 1) return 1;
  const vals = sh.getRange(2, 1, rows - 1, 1).getValues();
  const nums = vals.map(r => parseInt(r[0]) || 0).filter(n => n > 0);
  return nums.length ? Math.max(...nums) + 1 : 1;
}
function today() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
}
function ok(msg) {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok', message: msg }))
    .setMimeType(ContentService.MimeType.JSON);
}
function error(msg) {
  return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: msg }))
    .setMimeType(ContentService.MimeType.JSON);
}
function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
