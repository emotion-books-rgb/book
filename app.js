// ===== 유틸리티 =====
function csvToArray(csv) {
  // 따옴표 안의 쉼표·줄바꿈("")까지 처리하는 CSV 파서 (후기에 줄바꿈이 있어도 한 건으로 읽는다)
  const rows = [];
  let row = [], cur = '', inQ = false;
  const text = csv.trim();
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') { inQ = false; }
      else { cur += c; }
    } else if (c === '"') { inQ = true; }
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') { cur += c; }
  }
  row.push(cur); rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).map(vals => {
    const obj = {};
    headers.forEach((h, i) => { obj[h.trim()] = (vals[i] || '').trim(); });
    return obj;
  });
}

function parseCsvLine(line) {
  const result = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { inQ = !inQ; }
    else if (c === ',' && !inQ) { result.push(cur); cur = ''; }
    else { cur += c; }
  }
  result.push(cur);
  return result;
}

function formatDate(str) {
  if (!str) return '-';
  return str.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') || str;
}

function today() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

// 한국 시간 기준 오늘 (yyyy-mm-dd)
function localToday() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function todayFormatted() {
  return new Date().toISOString().slice(0, 10);
}

function daysLeft(dueDateStr) {
  if (!dueDateStr) return null;
  const due = new Date(dueDateStr.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'));
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((due - now) / 86400000);
}

function getCategoryName(code) {
  const cat = CONFIG.CATEGORIES.find(c => c.code === code);
  return cat ? cat.name : code;
}

function showTab(id, btn) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  ['tab-loan', 'tab-add', 'tab-edit', 'tab-status'].forEach(t => {
    const el = document.getElementById(t);
    if (el) el.classList.toggle('hidden', t !== id);
  });
  if (id === 'tab-status') loadStatusTab();
}

// ===== 구글 시트 CSV 읽기 =====
async function fetchSheet(sheetName) {
  const url = `https://docs.google.com/spreadsheets/d/${CONFIG.SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('시트 로드 실패');
  const text = await res.text();
  return csvToArray(text);
}

// ===== 후기 공통 도우미 =====
// 후기는 누구나 쓸 수 있으므로 화면에 넣기 전에 반드시 이스케이프한다.
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// 시트 '독자후기' 탭의 '숨김' 칸에 Y(또는 예/숨김/true)를 적으면 화면에서 감춘다.
function isHiddenReview(r) {
  const v = String(r['숨김'] || '').trim().toLowerCase();
  return v === 'y' || v === 'yes' || v === 'true' || v === '예' || v === '숨김' || v === '✓';
}

// ===== 도서 목록 (index.html) =====
let allBooks = [];

async function loadBooks() {
  const container = document.getElementById('booksContainer');
  try {
    allBooks = await fetchSheet(CONFIG.SHEETS.BOOKS);
    renderStats(allBooks);
    buildCategoryFilter(allBooks);
    renderBooks(allBooks);
  } catch (e) {
    if (container) container.innerHTML = '<div class="empty">도서 목록을 불러올 수 없습니다.<br>잠시 후 다시 시도해주세요.</div>';
  }
}

function renderStats(books) {
  const total = document.getElementById('totalBooks');
  const avail = document.getElementById('availableBooks');
  const loaned = document.getElementById('loanedBooks');
  if (!total) return;
  const available = books.filter(b => b['상태'] === '대출가능').length;
  total.textContent = books.length;
  avail.textContent = available;
  loaned.textContent = books.length - available;
}

function buildCategoryFilter(books) {
  const bar = document.getElementById('categoryFilter');
  if (!bar) return;
  const codes = [...new Set(books.map(b => b['분류코드']).filter(Boolean))];
  codes.sort().forEach(code => {
    const btn = document.createElement('button');
    btn.className = 'filter-btn';
    btn.textContent = `${code} ${getCategoryName(code)}`;
    btn.onclick = function() { filterCategory(code, this); };
    bar.appendChild(btn);
  });
}

function filterCategory(code, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const keyword = document.getElementById('searchInput')?.value?.trim() || '';
  let filtered = allBooks;
  if (code !== 'all') filtered = filtered.filter(b => b['분류코드'] === code);
  if (keyword) filtered = filtered.filter(b =>
    (b['도서명'] || '').includes(keyword) ||
    (b['저자'] || '').includes(keyword) ||
    (b['출판사'] || '').includes(keyword)
  );
  renderBooks(filtered);
}

function searchBooks() {
  const keyword = document.getElementById('searchInput')?.value?.trim() || '';
  const activeBtn = document.querySelector('.filter-btn.active');
  const code = activeBtn?.onclick?.toString().includes("'all'") ? 'all'
    : activeBtn?.textContent?.split(' ')[0] || 'all';
  let filtered = allBooks;
  if (code !== 'all') filtered = filtered.filter(b => b['분류코드'] === code);
  if (keyword) filtered = filtered.filter(b =>
    (b['도서명'] || '').includes(keyword) ||
    (b['저자'] || '').includes(keyword) ||
    (b['출판사'] || '').includes(keyword)
  );
  renderBooks(filtered);
}

function renderBooks(books) {
  const container = document.getElementById('booksContainer');
  if (!container) return;
  if (!books.length) {
    container.innerHTML = '<div class="empty">검색 결과가 없습니다.</div>';
    return;
  }
  container.innerHTML = `<div class="books-grid">${books.map(b => bookCard(b)).join('')}</div>`;
}

function bookCard(b) {
  const avail = b['상태'] === '대출가능';
  const badgeClass = avail ? 'badge-available' : 'badge-loaned';
  const badgeText = avail ? '대출 가능' : '대출 중';
  return `<div class="book-card" onclick="openLoanModal(${JSON.stringify(b).replace(/"/g, '&quot;')})">
    <div class="book-call">${b['청구기호'] || ''}</div>
    <div class="book-title">${b['도서명'] || ''}</div>
    <div class="book-author">${b['저자'] || ''} ${b['출판사'] ? '· ' + b['출판사'] : ''}</div>
    <div class="book-meta">
      <span class="book-category">${getCategoryName(b['분류코드'])}</span>
      <span class="status-badge ${badgeClass}">${badgeText}</span>
    </div>
  </div>`;
}

// ===== 신간 소개 =====
async function loadNewBooks() {
  try {
    const books = allBooks.length ? allBooks : await fetchSheet(CONFIG.SHEETS.BOOKS);
    // 신간 컬럼이 'Y' 또는 '신간'인 도서 필터
    const newBooks = books.filter(b => {
      const v = (b['신간'] || '').trim().toLowerCase();
      return v === 'y' || v === 'yes' || v === '신간' || v === 'true' || v === '✓' || v === '예';
    });
    const section = document.getElementById('newBooksSection');
    const list = document.getElementById('newBooksList');
    if (!section || !list) return;
    if (!newBooks.length) {
      section.style.display = 'none';
      return;
    }
    section.style.display = 'block';
    const displayBooks = newBooks.slice(0, 4);
    list.innerHTML = `<div class="new-books-grid">${displayBooks.map(b => newBookCard(b)).join('')}</div>`;
  } catch (e) {
    console.error('신간 로드 오류', e);
  }
}

function newBookCard(b) {
  const avail = b['상태'] === '대출가능';
  return `<div class="new-book-card" onclick="openLoanModal(${JSON.stringify(b).replace(/"/g, '&quot;')})">
    <div class="new-book-badge">NEW</div>
    <div class="new-book-title">${b['도서명'] || ''}</div>
    <div class="new-book-author">${b['저자'] || ''}</div>
    ${b['출판사'] ? `<div class="new-book-publisher">${b['출판사']}</div>` : ''}
    <div class="new-book-meta">
      <span class="book-category">${getCategoryName(b['분류코드'])}</span>
      <span class="status-badge ${avail ? 'badge-available' : 'badge-loaned'}">${avail ? '대출 가능' : '대출 중'}</span>
    </div>
  </div>`;
}

// ===== 대출 신청 모달 =====
let currentBook = null;

function openLoanModal(book) {
  // 청구기호(string)로 호출된 경우 allBooks에서 찾기
  if (typeof book === 'string') {
    book = allBooks.find(b => (b['청구기호'] || '').trim() === book.trim()) || { '도서명': book, '상태': '' };
  }
  currentBook = book;
  const modal = document.getElementById('loanModal');
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  document.getElementById('modalBookInfo').innerHTML =
    `<strong>${book['도서명']}</strong><br>저자: ${book['저자'] || '-'} | 청구기호: ${book['청구기호'] || '-'}<br>상태: <span class="status-badge ${book['상태'] === '대출가능' ? 'badge-available' : 'badge-loaned'}">${book['상태'] || '-'}</span>`;
  document.getElementById('loanMsg').innerHTML = '';
  if (book['상태'] !== '대출가능') {
    document.getElementById('loanMsg').innerHTML = '<div class="msg-error">현재 대출 중인 도서입니다.</div>';
    document.getElementById('loanSubmitBtn').disabled = true;
  } else {
    document.getElementById('loanSubmitBtn').disabled = false;
  }
}

function closeModal() {
  const modal = document.getElementById('loanModal');
  if (modal) modal.classList.remove('open');
  document.body.style.overflow = '';
  currentBook = null;
}

// Raw 버전: 콜백으로 데이터 넘김 (index.html 커스텀 렌더러용)
async function loadNewBooksRaw(cb) {
  try {
    const books = allBooks.length ? allBooks : await fetchSheet(CONFIG.SHEETS.BOOKS);
    const newBooks = books.filter(b => {
      const v = (b['신간'] || '').trim().toLowerCase();
      return v === 'y' || v === 'yes' || v === '신간' || v === 'true' || v === '✓' || v === '예';
    });
    // 랜덤 셔플 후 최대 6권
    for (let i = newBooks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newBooks[i], newBooks[j]] = [newBooks[j], newBooks[i]];
    }
    cb(newBooks.slice(0, 6));
  } catch (e) { cb([]); }
}

async function loadReviewsRaw(limit, cb) {
  try {
    const data = await fetchSheet(CONFIG.SHEETS.REVIEWS);
    const reviews = [...data].filter(r => !isHiddenReview(r)).reverse().slice(0, limit).map(r => ({
      '도서명': r['도서명'] || '',
      '이름': r['이름'] || r['작성자'] || '익명',
      '별점': r['별점'] || 5,
      '날짜': r['작성일'] || '',
      '후기내용': (r['후기'] || '').replace(/\n/g, ' '),
    }));
    cb(reviews);
  } catch (e) { cb([]); }
}

async function submitLoan() {
  const name = document.getElementById('loanName').value.trim();
  const phone = document.getElementById('loanPhone').value.trim();
  const dept = document.getElementById('loanDept').value;
  if (!name || !phone) {
    document.getElementById('loanMsg').innerHTML = '<div class="msg-error">이름과 연락처를 입력해주세요.</div>';
    return;
  }
  const btn = document.getElementById('loanSubmitBtn');
  btn.disabled = true;
  btn.textContent = '처리 중...';
  const data = {
    action: 'loan',
    청구기호: currentBook['청구기호'],
    도서명: currentBook['도서명'],
    이름: name,
    연락처: phone,
    부서: dept,
    대출일: today(),
    반납예정일: (() => {
      const d = new Date(); d.setDate(d.getDate() + 14);
      return d.toISOString().slice(0,10).replace(/-/g,'');
    })()
  };
  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    document.getElementById('loanMsg').innerHTML = '<div class="msg-success">대출 신청이 완료되었습니다! 담당자 확인 후 처리됩니다.</div>';
    btn.textContent = '완료';
  } catch (e) {
    document.getElementById('loanMsg').innerHTML = '<div class="msg-error">오류가 발생했습니다. 다시 시도해주세요.</div>';
    btn.disabled = false;
    btn.textContent = '대출 신청';
  }
}

// ===== 도서대출현황 (mybooks.html) =====
async function searchMyBooks() {
  const phone = document.getElementById('searchPhone').value.trim();
  if (!phone) return alert('연락처를 입력해주세요.');
  document.getElementById('resultArea')?.classList.add('hidden');
  document.getElementById('notFoundMsg')?.classList.add('hidden');
  try {
    const loans = await fetchSheet(CONFIG.SHEETS.LOANS);
    const mine = loans.filter(r => (r['연락처'] || '').replace(/-/g,'') === phone.replace(/-/g,''));
    if (!mine.length) {
      document.getElementById('notFoundMsg')?.classList.remove('hidden');
      return;
    }
    const active = mine.filter(r => r['상태'] === '대출중' || r['상태'] === '대출신청');
    const history = mine.filter(r => r['상태'] === '반납완료');
    const overdue = active.filter(r => r['상태'] === '대출중' && daysLeft(r['반납예정일']) < 0);

    document.getElementById('myLoanCount').textContent = active.length;
    document.getElementById('myOverdueCount').textContent = overdue.length;
    document.getElementById('myHistoryCount').textContent = history.length;

    // 대출 중
    const activeBody = document.getElementById('activeLoansBody');
    if (activeBody) {
      activeBody.innerHTML = active.length ? active.map(r => {
        const days = daysLeft(r['반납예정일']);
        const overdueCls = r['상태'] !== '대출신청' && days !== null && days < 0 ? 'color:#e74c3c;font-weight:600' : '';
        const requested = r['상태'] === '대출신청';   // 아직 책을 받기 전
        const dueText = requested ? '신청 접수 (수령 전)' : (days !== null ? (days < 0 ? `${Math.abs(days)}일 연체` : `${days}일 남음`) : '-');
        return `<tr>
          <td>${r['도서명'] || '-'}</td>
          <td style="font-family:monospace">${r['청구기호'] || '-'}</td>
          <td>${formatDate(r['대출일'])}</td>
          <td>${formatDate(r['반납예정일'])}</td>
          <td style="${overdueCls}">${dueText}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="5" class="empty">대출 중인 도서가 없습니다.</td></tr>';
    }

    // 이력
    const histBody = document.getElementById('historyBody');
    if (histBody) {
      histBody.innerHTML = history.length ? history.map(r => `<tr>
        <td>${r['도서명'] || '-'}</td>
        <td>${formatDate(r['대출일'])}</td>
        <td>${formatDate(r['반납일'])}</td>
      </tr>`).join('') : '<tr><td colspan="3" class="empty">대출 이력이 없습니다.</td></tr>';
    }

    document.getElementById('resultArea')?.classList.remove('hidden');
  } catch (e) {
    alert('조회 중 오류가 발생했습니다.');
  }
}

// ===== 관리자 (admin.html) =====
let adminBooks = [];
let adminLoans = [];

async function loadAdminData() {
  try {
    [adminBooks, adminLoans] = await Promise.all([
      fetchSheet(CONFIG.SHEETS.BOOKS),
      fetchSheet(CONFIG.SHEETS.LOANS)
    ]);
    // 대시보드 통계 갱신
    const avail = adminBooks.filter(b => b['상태'] === '대출가능').length;
    const loaned = adminBooks.filter(b => b['상태'] === '대출중').length;
    const overdue = adminLoans.filter(r => r['상태'] === '대출중' && daysLeft(r['반납예정일']) < 0).length;
    const dTotal = document.getElementById('dTotal');
    const dAvail = document.getElementById('dAvail');
    const dLoaned = document.getElementById('dLoaned');
    const dOverdue = document.getElementById('dOverdue');
    if (dTotal) dTotal.textContent = adminBooks.length;
    if (dAvail) dAvail.textContent = avail;
    if (dLoaned) dLoaned.textContent = loaned;
    if (dOverdue) dOverdue.textContent = overdue;
    renderPendingLoans();
    renderActiveLoansAdmin();
  } catch (e) {
    console.error('관리자 데이터 로드 오류', e);
  }
}

function renderPendingLoans() {
  const el = document.getElementById('pendingLoans');
  if (!el) return;
  const pending = adminLoans.filter(r => r['상태'] === '대출신청');
  if (!pending.length) { el.innerHTML = '<div class="empty">처리 대기 중인 신청이 없습니다.</div>'; return; }
  el.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>신청일</th><th>도서명</th><th>청구기호</th><th>신청자</th><th>연락처</th><th>처리</th></tr></thead>
    <tbody>${pending.map((r, i) => `<tr>
      <td>${formatDate(r['대출일'])}</td>
      <td>${r['도서명']}</td>
      <td style="font-family:monospace">${r['청구기호'] || '-'}</td>
      <td>${r['이름']}</td>
      <td>${r['연락처']}</td>
      <td>
        <button class="btn btn-primary btn-sm" onclick="approveLoan('${r['번호']}')">승인</button>
        <button class="btn btn-danger btn-sm" onclick="rejectLoan('${r['번호']}')">반려</button>
      </td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

function renderActiveLoansAdmin() {
  const tbody = document.getElementById('activeLoansAdmin');
  if (!tbody) return;
  const active = adminLoans.filter(r => r['상태'] === '대출중');
  if (!active.length) { tbody.innerHTML = '<tr><td colspan="8" class="empty-row">대출 중인 도서가 없습니다.</td></tr>'; return; }
  tbody.innerHTML = active.map(r => {
    const days = daysLeft(r['반납예정일']);
    const isOverdue = days !== null && days < 0;
    const book = adminBooks.find(b => (b['청구기호']||'').trim() === (r['청구기호']||'').trim());
    const loc = book ? (book['진열위치'] || '-') : '-';
    return `<tr class="${isOverdue ? 'overdue' : ''}">
      <td style="font-family:monospace;font-weight:600">${r['청구기호'] || '-'}</td>
      <td>${r['도서명']}</td>
      <td><span class="loc-badge">${loc}</span></td>
      <td>${r['이름']}</td>
      <td>${r['연락처']}</td>
      <td>${formatDate(r['대출일'])}</td>
      <td style="${isOverdue ? 'color:#c0392b;font-weight:700' : ''}">${formatDate(r['반납예정일'])}${isOverdue ? ' <span style="font-size:.75rem;">연체</span>' : ''}</td>
      <td><button class="btn btn-success btn-sm" onclick="returnBook('${r['번호']}')">반납처리</button></td>
    </tr>`;
  }).join('');
}

async function approveLoan(loanId) {
  if (!confirm('대출을 승인하시겠습니까?')) return;
  await adminPost({ action: 'approveLoan', 번호: loanId, 처리일: today() });
}

async function rejectLoan(loanId) {
  if (!confirm('대출 신청을 반려하시겠습니까?')) return;
  await adminPost({ action: 'rejectLoan', 번호: loanId, 처리일: today() });
}

async function returnBook(loanId) {
  if (!confirm('반납 처리하시겠습니까?')) return;
  await adminPost({ action: 'returnBook', 번호: loanId, 반납일: today() });
}

async function adminPost(data) {
  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    alert('처리되었습니다. 잠시 후 새로고침하면 반영됩니다.');
    setTimeout(() => location.reload(), 1500);
  } catch (e) {
    alert('오류가 발생했습니다.');
  }
}

// ===== 도서 등록 (admin.html) =====
function onCatChange() {
  // 분류 바뀌면 일련번호 초기화 후 자동추천
  const serialEl = document.getElementById('bookSerial');
  if (serialEl) serialEl.value = '';
  const callNumEl = document.getElementById('bookCallNum');
  if (callNumEl) callNumEl.value = '';
  document.getElementById('addBookMsg').innerHTML = '';
  const cat = document.getElementById('bookCat')?.value || '';
  if (cat) suggestNextSerial(cat);
}

function updateCallNum() {
  const cat = document.getElementById('bookCat')?.value || '';
  const author = document.getElementById('bookAuthorCode')?.value || '';
  const serial = String(document.getElementById('bookSerial')?.value || '').trim();
  const serialPadded = serial ? String(parseInt(serial) || 1).padStart(3, '0') : '';
  const preview = document.getElementById('bookCallNumPreview');
  const callNum = document.getElementById('bookCallNum');
  const val = cat && serialPadded ? `${cat}/${serialPadded}${author ? '/' + author : ''}` : '';
  if (preview) preview.textContent = val || '-';
  if (callNum) callNum.value = val;

  // 분류/일련번호 중복 실시간 체크
  const warnEl = document.getElementById('callNumDupWarn');
  if (warnEl) {
    if (cat && serialPadded && adminBooks.length) {
      const prefix = `${cat}/${serialPadded}`;
      const dup = adminBooks.find(b => (b['청구기호'] || '').startsWith(prefix + '/') || (b['청구기호'] || '') === prefix);
      warnEl.innerHTML = dup
        ? `<span style="color:#c0392b;font-size:.82rem;">⚠️ ${cat}/${serialPadded} 이미 사용 중 — ${dup['도서명']}</span>`
        : '';
    } else {
      warnEl.innerHTML = '';
    }
  }
}

async function suggestNextSerial(cat) {
  try {
    // adminBooks가 없으면 직접 로드
    if (!adminBooks.length) adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS);
    const prefix = `${cat}/`;
    const nums = adminBooks
      .map(b => (b['청구기호'] || '').trim())
      .filter(c => c.startsWith(prefix))
      .map(c => {
        // 형식: 분류/001/성 — 항상 두 번째 파트(parts[1])가 일련번호
        const parts = c.split('/');
        return parseInt(parts[1]) || 0;
      })
      .filter(n => n > 0);
    const next = nums.length ? Math.max(...nums) + 1 : 1;
    const serialEl = document.getElementById('bookSerial');
    if (serialEl) {
      serialEl.value = String(next).padStart(3, '0');
      updateCallNum(); // 미리보기도 즉시 갱신
    }
  } catch (e) { console.error('일련번호 추천 오류', e); }
}

async function addBook() {
  const title = document.getElementById('bookTitle').value.trim();
  const author = document.getElementById('bookAuthor').value.trim();
  const callNum = document.getElementById('bookCallNum').value.trim();
  const cat = document.getElementById('bookCat').value;
  if (!title || !author || !callNum) {
    document.getElementById('addBookMsg').innerHTML = '<div class="msg-error">분류, 저자 첫 성, 일련번호, 도서명, 저자를 입력해주세요.</div>';
    return;
  }

  // 중복 체크
  document.getElementById('addBookMsg').innerHTML = '<div style="padding:8px 12px;background:#fff3cd;border-radius:6px;font-size:0.85rem;">🔍 중복 확인 중...</div>';
  try {
    const books = await fetchSheet(CONFIG.SHEETS.BOOKS);
    const dup = books.find(b => (b['청구기호'] || '').trim() === callNum);
    if (dup) {
      document.getElementById('addBookMsg').innerHTML =
        `<div class="msg-error">⚠️ 청구기호 <strong>${callNum}</strong> 가 이미 존재합니다.<br>도서명: ${dup['도서명']} / 저자: ${dup['저자']}</div>`;
      return;
    }
    // 같은 책(ISBN 또는 도서명)이 이미 있으면 확인
    const norm = t => String(t || '').replace(/[\s\-·:：()（）\[\]'"“”‘’!?.,]/g, '').toLowerCase();
    const isbn = document.getElementById('bookIsbn').value.replace(/[^0-9Xx]/g, '');
    const same = books.find(b => (isbn && String(b['ISBN'] || '').replace(/[^0-9Xx]/g, '') === isbn) || norm(b['도서명']) === norm(title));
    if (same && !confirm(`같은 책이 이미 있습니다.\n\n${same['청구기호']} · ${same['도서명']} · ${same['저자'] || ''}\n\n한 권 더 들어온 것이라면 '취소'하고 그 책의 부수를 늘려 주세요.\n그래도 새로 등록할까요?`)) {
      document.getElementById('addBookMsg').innerHTML = '';
      return;
    }
  } catch (e) { /* 중복체크 실패시 그냥 진행 */ }

  const btn = document.getElementById('addBookBtn');
  btn.disabled = true; btn.textContent = '등록 중...';
  const data = {
    action: 'addBook',
    청구기호: callNum,
    분류코드: cat,
    도서명: title,
    저자: author,
    출판사: document.getElementById('bookPublisher').value.trim(),
    출판연도: document.getElementById('bookYear').value.trim(),
    ISBN: document.getElementById('bookIsbn').value.trim(),
    메모: document.getElementById('bookMemo').value.trim(),
    진열위치: document.getElementById('bookLocation').value.trim(),
    부수: document.getElementById('bookCopies').value.trim() || '1',
    상태: '대출가능',
    등록일: (document.getElementById('bookBuyDate').value || localToday()).replace(/-/g,'')
  };
  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    document.getElementById('addBookMsg').innerHTML = '<div class="msg-success">✅ 도서가 등록되었습니다!</div>';
    ['bookTitle','bookAuthor','bookPublisher','bookYear','bookIsbn','bookMemo',
     'bookAuthorCode','bookSerial','bookLocation'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const copiesEl = document.getElementById('bookCopies');
    if (copiesEl) copiesEl.value = '1';
    document.getElementById('bookCat').value = '';
    document.getElementById('bookCallNum').value = '';
    document.getElementById('bookCallNumPreview').textContent = '-';
    btn.disabled = false; btn.textContent = '📗 도서 등록';
  } catch (e) {
    document.getElementById('addBookMsg').innerHTML = '<div class="msg-error">오류가 발생했습니다.</div>';
    btn.disabled = false; btn.textContent = '📗 도서 등록';
  }
}

// ===== 청구기호 중복 체크 (수정 폼 / 슬라이드 패널 공용) =====
function checkEditCallNumDup(inputId, warnId) {
  const warnEl = document.getElementById(warnId);
  if (!warnEl) return;
  const val = (document.getElementById(inputId)?.value || '').trim();
  // 현재 편집 중인 도서의 원래 청구기호
  const originalCallNum = (editTargetBook?.['청구기호'] || _panelTargetBook?.['청구기호'] || '');
  if (!val || val === originalCallNum) { warnEl.innerHTML = ''; return; }

  // 분류/일련번호 파트 추출 (예: 섬/001/장 → 섬/001)
  const parts = val.split('/');
  const prefix = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : '';
  if (!prefix) { warnEl.innerHTML = ''; return; }

  const dup = adminBooks.find(b => {
    const c = (b['청구기호'] || '').trim();
    return c !== originalCallNum && (c === prefix || c.startsWith(prefix + '/'));
  });

  if (dup) {
    // 다음 번호 계산
    const cat = parts[0];
    const nums = adminBooks
      .map(b => (b['청구기호'] || '').trim())
      .filter(c => c.startsWith(cat + '/'))
      .map(c => parseInt(c.split('/')[1]) || 0)
      .filter(n => n > 0);
    const next = String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
    const suggested = parts.length >= 3 ? `${cat}/${next}/${parts[2]}` : `${cat}/${next}`;
    warnEl.innerHTML = `<span style="color:#c0392b;font-size:.82rem;">
      ⚠️ <strong>${prefix}</strong> 이미 사용 중 — ${dup['도서명']}
      &nbsp;<button type="button" onclick="applyNextSerial('${inputId}','${warnId}','${suggested}')"
        style="font-size:.78rem;padding:1px 8px;border:1px solid #c0392b;border-radius:4px;background:#fff;color:#c0392b;cursor:pointer;">
        → ${next} 으로 변경
      </button>
    </span>`;
  } else {
    warnEl.innerHTML = '';
  }
}

function applyNextSerial(inputId, warnId, suggested) {
  const el = document.getElementById(inputId);
  if (el) { el.value = suggested; checkEditCallNumDup(inputId, warnId); }
}

// ===== 도서 변경 탭 =====
let editTargetBook = null; // 현재 선택된 수정 대상 도서

function searchEditBook() {
  const q = document.getElementById('editSearch').value.trim().toLowerCase();
  const resultEl = document.getElementById('editSearchResult');
  const formEl = document.getElementById('editForm');
  if (!q) { resultEl.innerHTML = ''; formEl.style.display = 'none'; return; }

  const matched = adminBooks.filter(b =>
    (b['청구기호'] || '').toLowerCase().includes(q) ||
    (b['도서명'] || '').toLowerCase().includes(q)
  );

  if (!matched.length) {
    resultEl.innerHTML = '<div class="msg-error">검색 결과가 없습니다. 도서 목록을 먼저 불러와 주세요.</div>';
    formEl.style.display = 'none';
    return;
  }

  resultEl.innerHTML = matched.slice(0, 10).map(b =>
    `<div style="padding:8px 12px;border:1px solid #ddd;border-radius:6px;margin:4px 0;cursor:pointer;background:#fff;"
         onclick="selectEditBook('${(b['청구기호']||'').replace(/'/g,"\\'")}')">
      <strong>${b['청구기호']}</strong> — ${b['도서명']} <span style="color:#888;font-size:0.85rem;">(${b['저자']||''})</span>
    </div>`
  ).join('');
}

function selectEditBook(callNum) {
  const book = adminBooks.find(b => (b['청구기호']||'').trim() === callNum.trim());
  if (!book) return;
  editTargetBook = book;

  document.getElementById('editSelectedCallNum').textContent = book['청구기호'];
  document.getElementById('editSelectedTitle').textContent = book['도서명'];
  document.getElementById('editCallNum').value = book['청구기호'] || '';
  document.getElementById('editTitle').value = book['도서명'] || '';
  document.getElementById('editAuthor').value = book['저자'] || '';
  document.getElementById('editPublisher').value = book['출판사'] || '';
  document.getElementById('editYear').value = book['출판연도'] || '';
  document.getElementById('editIsbn').value = book['ISBN'] || '';
  document.getElementById('editMemo').value = book['메모'] || '';

  // 분류 선택
  const catSel = document.getElementById('editCat');
  catSel.innerHTML = '<option value="">선택</option>';
  CONFIG.CATEGORIES.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.code; opt.textContent = `${c.code} ${c.name}`;
    if (c.code === book['분류코드']) opt.selected = true;
    catSel.appendChild(opt);
  });

  // 상태 선택
  const statusSel = document.getElementById('editStatus');
  for (const opt of statusSel.options) {
    opt.selected = opt.value === book['상태'];
  }

  // 진열위치 / 부수
  const editLocEl = document.getElementById('editLocation');
  if (editLocEl) editLocEl.value = book['진열위치'] || '';
  const editCopiesEl = document.getElementById('editCopies');
  if (editCopiesEl) editCopiesEl.value = book['부수'] || '1';

  document.getElementById('editSearchResult').innerHTML = '';
  document.getElementById('editSearch').value = '';
  document.getElementById('editForm').style.display = 'block';
  document.getElementById('editBookMsg').innerHTML = '';
}

async function updateBook() {
  if (!editTargetBook) return;
  const btn = document.getElementById('editBookBtn');
  const msgEl = document.getElementById('editBookMsg');

  const newCallNum = document.getElementById('editCallNum').value.trim();
  // 청구기호가 바뀐 경우에만 중복 체크
  if (newCallNum && newCallNum !== editTargetBook['청구기호']) {
    const dup = adminBooks.find(b => (b['청구기호'] || '').trim() === newCallNum);
    if (dup) {
      msgEl.innerHTML = `<div class="msg-error">⚠️ 청구기호 <strong>${newCallNum}</strong> 이(가) 이미 존재합니다.<br>도서명: ${dup['도서명']} / 저자: ${dup['저자'] || ''}</div>`;
      return;
    }
  }

  btn.disabled = true; btn.textContent = '저장 중...';
  const data = {
    action: 'updateBook',
    청구기호: editTargetBook['청구기호'],
    새청구기호: newCallNum,
    도서명: document.getElementById('editTitle').value.trim(),
    저자: document.getElementById('editAuthor').value.trim(),
    출판사: document.getElementById('editPublisher').value.trim(),
    출판연도: document.getElementById('editYear').value.trim(),
    ISBN: document.getElementById('editIsbn').value.trim(),
    분류코드: document.getElementById('editCat').value,
    상태: document.getElementById('editStatus').value,
    메모: document.getElementById('editMemo').value.trim(),
    진열위치: document.getElementById('editLocation').value.trim(),
    부수: document.getElementById('editCopies').value.trim() || '1'
  };

  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    document.getElementById('editBookMsg').innerHTML = '<div class="msg-success">✅ 도서 정보가 변경되었습니다!</div>';
    // adminBooks 캐시 업데이트
    const idx = adminBooks.findIndex(b => b['청구기호'] === editTargetBook['청구기호']);
    if (idx >= 0) {
      adminBooks[idx] = { ...adminBooks[idx], ...data, 청구기호: newCallNum || editTargetBook['청구기호'] };
    }
    editTargetBook = null;
    document.getElementById('editForm').style.display = 'none';
  } catch (e) {
    document.getElementById('editBookMsg').innerHTML = '<div class="msg-error">오류가 발생했습니다.</div>';
  }
  btn.disabled = false; btn.textContent = '변경 저장';
}

// ===== 전체 목록 탭 =====
let _listAllBooks = []; // filterList 용 원본 보관

async function loadListTab() {
  try {
    if (!adminBooks.length) adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS);
    _listAllBooks = adminBooks;
    renderListTable(adminBooks);
  } catch (e) {
    console.error('전체 목록 로드 오류', e);
  }
}

function renderListTable(books) {
  const tbody = document.getElementById('allBooksAdmin');
  if (!tbody) return;
  if (!books.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">등록된 도서가 없습니다.</td></tr>';
    return;
  }
  tbody.innerHTML = books.map(b => {
    const statusClass = b['상태'] === '대출가능' ? 'badge-available' :
                        b['상태'] === '대출중'   ? 'badge-loaned' :
                        b['상태'] === '분실'     ? 'badge-lost' : 'badge-loaned';
    const loc = b['진열위치'] ? `<span class="loc-badge">${b['진열위치']}</span>` : '-';
    const copies = b['부수'] ? `<span class="copies-num">${b['부수']}</span>` : '1';
    const callEsc = (b['청구기호'] || '').replace(/'/g, "\\'");
    return `<tr onclick="openBookPanel('${callEsc}')">
      <td style="font-family:monospace;font-weight:600">${b['청구기호']}</td>
      <td>${b['도서명']}</td>
      <td>${b['저자'] || '-'}</td>
      <td>${loc}</td>
      <td style="text-align:center">${copies}</td>
      <td>${getCategoryName(b['분류코드'])}</td>
      <td><span class="badge ${statusClass}">${b['상태'] || '-'}</span></td>
      <td>${formatDate(b['등록일'])}</td>
    </tr>`;
  }).join('');
}

function filterList() {
  const q = (document.getElementById('listSearch')?.value || '').trim().toLowerCase();
  if (!q) { renderListTable(_listAllBooks); return; }
  const filtered = _listAllBooks.filter(b =>
    (b['도서명'] || '').toLowerCase().includes(q) ||
    (b['저자'] || '').toLowerCase().includes(q) ||
    (b['진열위치'] || '').toLowerCase().includes(q) ||
    (b['청구기호'] || '').toLowerCase().includes(q)
  );
  renderListTable(filtered);
}

// ===== 도서 상세/수정 슬라이드 패널 =====
let _panelTargetBook = null;

function openBookPanel(callNum) {
  const book = adminBooks.find(b => (b['청구기호'] || '').trim() === callNum.trim());
  if (!book) return;
  _panelTargetBook = book;

  document.getElementById('panelCallNum').textContent = book['청구기호'] || '-';
  document.getElementById('panelTitle').textContent = book['도서명'] || '-';
  document.getElementById('panelEditCallNum').value = book['청구기호'] || '';
  document.getElementById('panelEditTitle').value = book['도서명'] || '';
  document.getElementById('panelEditAuthor').value = book['저자'] || '';
  document.getElementById('panelEditPublisher').value = book['출판사'] || '';
  document.getElementById('panelEditYear').value = book['출판연도'] || '';
  document.getElementById('panelEditLocation').value = book['진열위치'] || '';
  document.getElementById('panelEditCopies').value = book['부수'] || '1';
  document.getElementById('panelEditMemo').value = book['메모'] || '';
  document.getElementById('panelRegDate').value = formatDate(book['등록일']);

  // 분류
  const catSel = document.getElementById('panelEditCat');
  for (const opt of catSel.options) opt.selected = opt.value === book['분류코드'];

  // 상태
  const statusSel = document.getElementById('panelEditStatus');
  for (const opt of statusSel.options) opt.selected = opt.value === book['상태'];

  document.getElementById('panelMsg').innerHTML = '';
  document.getElementById('panelSaveBtn').disabled = false;
  document.getElementById('panelSaveBtn').textContent = '💾 저장';

  document.getElementById('bookDetailOverlay').classList.add('open');
  document.getElementById('bookDetailPanel').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeBookPanel() {
  document.getElementById('bookDetailOverlay').classList.remove('open');
  document.getElementById('bookDetailPanel').classList.remove('open');
  document.body.style.overflow = '';
  _panelTargetBook = null;
}

async function savePanelBook() {
  if (!_panelTargetBook) return;
  const btn = document.getElementById('panelSaveBtn');
  const panelMsg = document.getElementById('panelMsg');

  const newCallNum = document.getElementById('panelEditCallNum').value.trim();
  // 청구기호가 바뀐 경우에만 중복 체크
  if (newCallNum && newCallNum !== _panelTargetBook['청구기호']) {
    const dup = adminBooks.find(b => (b['청구기호'] || '').trim() === newCallNum);
    if (dup) {
      panelMsg.innerHTML = `<div class="msg-error" style="margin:0;">⚠️ 청구기호 <strong>${newCallNum}</strong> 이(가) 이미 존재합니다.<br>도서명: ${dup['도서명']} / 저자: ${dup['저자'] || ''}</div>`;
      return;
    }
  }

  btn.disabled = true; btn.textContent = '저장 중...';
  const data = {
    action: 'updateBook',
    청구기호: _panelTargetBook['청구기호'],
    새청구기호: newCallNum,
    도서명: document.getElementById('panelEditTitle').value.trim(),
    저자: document.getElementById('panelEditAuthor').value.trim(),
    출판사: document.getElementById('panelEditPublisher').value.trim(),
    출판연도: document.getElementById('panelEditYear').value.trim(),
    ISBN: _panelTargetBook['ISBN'] || '',
    분류코드: document.getElementById('panelEditCat').value,
    상태: document.getElementById('panelEditStatus').value,
    메모: document.getElementById('panelEditMemo').value.trim(),
    진열위치: document.getElementById('panelEditLocation').value.trim(),
    부수: document.getElementById('panelEditCopies').value.trim() || '1'
  };

  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    // 캐시 업데이트
    const idx = adminBooks.findIndex(b => b['청구기호'] === _panelTargetBook['청구기호']);
    if (idx >= 0) {
      adminBooks[idx] = { ...adminBooks[idx], ...data, 청구기호: newCallNum || _panelTargetBook['청구기호'] };
      _listAllBooks = adminBooks;
    }
    document.getElementById('panelMsg').innerHTML = '<div class="msg-success" style="margin:0;">✅ 저장되었습니다!</div>';
    // 헤더도 갱신
    document.getElementById('panelCallNum').textContent = newCallNum || _panelTargetBook['청구기호'];
    document.getElementById('panelTitle').textContent = document.getElementById('panelEditTitle').value.trim();
    // 목록 테이블 갱신
    const q = (document.getElementById('listSearch')?.value || '').trim().toLowerCase();
    renderListTable(q ? _listAllBooks.filter(b =>
      (b['도서명']||'').toLowerCase().includes(q) || (b['저자']||'').toLowerCase().includes(q) ||
      (b['진열위치']||'').toLowerCase().includes(q) || (b['청구기호']||'').toLowerCase().includes(q)
    ) : _listAllBooks);
    btn.disabled = false; btn.textContent = '💾 저장';
    _panelTargetBook = adminBooks[idx] || null;
  } catch (e) {
    document.getElementById('panelMsg').innerHTML = '<div class="msg-error" style="margin:0;">오류가 발생했습니다.</div>';
    btn.disabled = false; btn.textContent = '💾 저장';
  }
}

// 하위 호환
async function loadStatusTab() { await loadListTab(); }

// ===== 독자후기 =====
let reviewRating = 0;

function toggleReviewForm() {
  const form = document.getElementById('reviewForm');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
  if (form.style.display === 'block') {
    fillReviewBookList();
    document.getElementById('reviewName').value = '';
    document.getElementById('reviewBook').value = '';
    document.getElementById('reviewText').value = '';
    document.getElementById('reviewMsg').innerHTML = '';
    reviewRating = 0;
    updateStars();
  }
}

// 도서명 입력칸 자동완성(datalist): 오타 없이 소장 도서 제목을 고르도록 돕는다.
let _reviewBookListLoaded = false;
async function fillReviewBookList() {
  const dl = document.getElementById('reviewBookList');
  if (!dl || _reviewBookListLoaded) return;
  try {
    const books = await fetchSheet(CONFIG.SHEETS.BOOKS);
    const titles = [...new Set(books.map(b => (b['도서명'] || '').trim()).filter(Boolean))];
    dl.innerHTML = titles.map(t => `<option value="${esc(t)}"></option>`).join('');
    _reviewBookListLoaded = true;
  } catch (e) { /* 자동완성만 못 쓸 뿐, 직접 입력은 가능 */ }
}

function setRating(n) {
  reviewRating = n;
  updateStars();
}

function updateStars() {
  document.querySelectorAll('#starRating span').forEach((s, i) => {
    s.classList.toggle('active', i < reviewRating);
  });
}

async function loadReviews(limit = 20) {
  try {
    const data = await fetchSheet(CONFIG.SHEETS.REVIEWS);
    const el = document.getElementById('reviewList');
    if (!el) return;
    if (!data.length) {
      el.innerHTML = '<div class="review-empty">아직 후기가 없습니다. 첫 번째 후기를 남겨보세요! 📖</div>';
      return;
    }
    const visible = [...data].filter(r => !isHiddenReview(r));
    if (!visible.length) {
      el.innerHTML = '<div class="review-empty">아직 후기가 없습니다. 첫 번째 후기를 남겨보세요! 📖</div>';
      return;
    }
    el.innerHTML = visible.reverse().slice(0, limit).map(r => `
      <div class="review-card">
        <div class="review-card-top">
          <span class="review-book">『${esc(r['도서명'])}』</span>
          <span class="review-date">${esc((r['작성일'] || '').slice(0, 10))}</span>
        </div>
        <div class="review-stars">${'★'.repeat(parseInt(r['별점']) || 0)}${'☆'.repeat(5 - (parseInt(r['별점']) || 0))}</div>
        <div class="review-text">${esc(r['후기']).replace(/\n/g, '<br>')}</div>
      </div>
    `).join('');
  } catch (e) {
    document.getElementById('reviewList').innerHTML = '<div class="review-empty">후기를 불러올 수 없습니다.</div>';
  }
}

async function submitReview() {
  const name = document.getElementById('reviewName').value.trim();
  const book = document.getElementById('reviewBook').value.trim();
  const text = document.getElementById('reviewText').value.trim();
  if (!name || !book || !text) {
    document.getElementById('reviewMsg').innerHTML = '<div class="msg-error">이름, 도서명, 후기를 입력해주세요.</div>';
    return;
  }
  const btn = document.getElementById('reviewSubmitBtn');
  btn.disabled = true; btn.textContent = '등록 중...';
  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'addReview', 이름: name, 도서명: book, 별점: reviewRating, 후기: text, 작성일: new Date().toISOString().slice(0,10) })
    });
    document.getElementById('reviewMsg').innerHTML = '<div class="msg-success">✅ 후기가 등록되었습니다!</div>';
    setTimeout(() => { toggleReviewForm(); loadReviews(); }, 1200);
  } catch (e) {
    document.getElementById('reviewMsg').innerHTML = '<div class="msg-error">오류가 발생했습니다.</div>';
  }
  btn.disabled = false; btn.textContent = '등록';
}
