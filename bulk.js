/* ===== 일괄 등록 · 일괄 분류 변경 (admin.html) =====
 * 순수 함수(파싱·번호 계산)와 화면 처리를 한 파일에 둡니다.
 * 의존: config.js(CONFIG), app.js(adminBooks, fetchSheet, esc, localToday)
 */

// ── 순수 함수 ─────────────────────────────────────────

/** 저자 → 청구기호 끝에 붙는 한 글자. 물음표·괄호 표시는 무시 */
function bulkAuthorCode(author) {
  const a = String(author || '').replace(/[?？()（）\[\]\s]/g, '');
  return a ? a.charAt(0) : '';
}

/** 청구기호 '성/012/김' → { cat, serial(숫자), tail } */
function bulkParseCallNum(callNum) {
  const parts = String(callNum || '').trim().split('/');
  return { cat: parts[0] || '', serial: parseInt(parts[1], 10) || 0, tail: parts.slice(2).join('/') };
}

function bulkMakeCallNum(cat, serial, tail) {
  return `${cat}/${String(serial).padStart(3, '0')}` + (tail ? '/' + tail : '');
}

/** 분류별 사용 중인 가장 큰 일련번호 */
function bulkMaxSerial(books, cat) {
  let max = 0;
  (books || []).forEach(b => {
    const p = bulkParseCallNum(b['청구기호']);
    if (p.cat === cat && p.serial > max) max = p.serial;
  });
  return max;
}

function bulkNormTitle(t) {
  return String(t || '').replace(/[\s\-·:：()（）\[\]'"“”‘’!?.,]/g, '').toLowerCase();
}

/**
 * 붙여넣은 표 → [{title, author, publisher, isbn}]
 * 열 순서: 도서명 · 저자 · 출판사 · ISBN (뒤의 두 열은 생략 가능)
 * 구분: 탭 또는 | (마크다운 표). 머리글·구분선·번호 열은 자동으로 건너뜁니다.
 */
function parseBulkText(text) {
  const rows = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    let s = line.trim();
    if (!s) return;
    if (/^[|:\-\s]+$/.test(s)) return;               // |---|---| 구분선
    let cells = s.indexOf('\t') >= 0 ? s.split('\t') : (s.indexOf('|') >= 0 ? s.split('|') : [s]);
    cells = cells.map(c => c.trim());
    if (cells.length && cells[0] === '') cells.shift();            // 앞뒤 | 로 생긴 빈 칸
    if (cells.length && cells[cells.length - 1] === '') cells.pop();
    if (cells.length > 1 && /^(\d+|#|번호|no\.?)$/i.test(cells[0])) cells.shift(); // 맨 앞 번호 열
    if (!cells.length) return;
    if (cells[0] === '도서명' || cells[0] === '제목') return;       // 머리글
    const [title = '', author = '', publisher = '', isbn = ''] = cells;
    if (!title) return;
    rows.push({
      title, author, publisher,
      isbn: isbn.replace(/[^0-9Xx]/g, '')
    });
  });
  return rows;
}

/**
 * 등록 계획: 각 행에 청구기호를 붙입니다. 분류 하나, 일련번호는 이어서 부여.
 * 반환 행: {title, author, publisher, isbn, callNum, serial, dupTitle}
 */
function planBulkAdd(rows, cat, books) {
  let serial = bulkMaxSerial(books, cat);
  const existing = new Map(), byIsbn = new Map();
  (books || []).forEach(b => {
    existing.set(bulkNormTitle(b['도서명']), b);
    const i = String(b['ISBN'] || '').replace(/[^0-9Xx]/g, '');
    if (i) byIsbn.set(i, b);
  });
  const seen = new Set();
  return rows.map(r => {
    serial += 1;
    const key = bulkNormTitle(r.title);
    const dup = existing.get(key) || (r.isbn ? byIsbn.get(r.isbn) : null) || null;
    const dupInBatch = seen.has(key) || (r.isbn && seen.has('isbn:' + r.isbn));
    seen.add(key);
    if (r.isbn) seen.add('isbn:' + r.isbn);
    return Object.assign({}, r, {
      serial,
      callNum: bulkMakeCallNum(cat, serial, bulkAuthorCode(r.author)),
      dupTitle: dup ? dup['청구기호'] : (dupInBatch ? '(이번 목록 안에서 중복)' : '')
    });
  });
}

/**
 * 분류 변경 계획: 선택한 책들을 새 분류로 옮기며 일련번호를 새 분류 끝에 이어 붙입니다.
 * 반환: [{book, oldCallNum, newCallNum}]
 */
function planBulkRecat(selectedBooks, newCat, books) {
  let serial = bulkMaxSerial(books, newCat);
  return selectedBooks.map(b => {
    const p = bulkParseCallNum(b['청구기호']);
    serial += 1;
    const tail = p.tail || bulkAuthorCode(b['저자']);
    return { book: b, oldCallNum: String(b['청구기호'] || '').trim(), newCallNum: bulkMakeCallNum(newCat, serial, tail) };
  });
}

// ── 화면 처리 ─────────────────────────────────────────

let _bulkPlan = [];
let _recentAdded = [];   // 방금 등록한 책 (구글 시트 내보내기가 늦어도 번호·중복 검사에 반영)
let _bulkBusy = false;
const _bulkSleep = ms => new Promise(r => setTimeout(r, ms));

function bulkFillCats() {
  ['bulkCat', 'recatCat'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel || sel.options.length > 1) return;
    CONFIG.CATEGORIES.forEach(c => {
      const o = document.createElement('option');
      o.value = c.code; o.textContent = `${c.code} — ${c.name}`;
      sel.appendChild(o);
    });
  });
}

function bulkMergeRecent() {
  const have = new Set(adminBooks.map(b => String(b['청구기호']).trim()));
  _recentAdded.forEach(b => { if (!have.has(String(b['청구기호']).trim())) adminBooks.push(b); });
}

async function bulkEnsureBooks() {
  if (!adminBooks.length) adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS);
}

async function bulkPreview() {
  const msg = document.getElementById('bulkMsg');
  const cat = document.getElementById('bulkCat').value;
  const rows = parseBulkText(document.getElementById('bulkText').value);
  if (!cat) { msg.innerHTML = '<div class="msg msg-error">분류를 먼저 선택해주세요.</div>'; return; }
  if (!rows.length) { msg.innerHTML = '<div class="msg msg-error">등록할 책이 없습니다. 도서명 · 저자 · 출판사 · ISBN 순으로 한 줄에 한 권씩 붙여넣어 주세요.</div>'; return; }
  msg.innerHTML = '<div class="msg msg-info">🔍 기존 도서 확인 중...</div>';
  try { adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS); } catch (e) { await bulkEnsureBooks().catch(() => {}); }
  bulkMergeRecent();
  _bulkPlan = planBulkAdd(rows, cat, adminBooks);
  renderBulkPreview();
  msg.innerHTML = '';
}

function renderBulkPreview() {
  const box = document.getElementById('bulkPreview');
  if (!_bulkPlan.length) { box.innerHTML = ''; return; }
  const dups = _bulkPlan.filter(r => r.dupTitle).length;
  box.innerHTML =
    (dups ? `<div class="msg msg-error" style="margin-bottom:10px;">⚠️ 이미 있는 책과 이름이 같은 줄이 ${dups}권 있습니다. 체크를 풀면 등록하지 않습니다.</div>` : '') +
    `<div class="table-wrap"><table><thead><tr>
      <th style="width:36px;">등록</th><th>청구기호</th><th>도서명</th><th>저자</th><th>출판사</th><th>ISBN</th></tr></thead><tbody>` +
    _bulkPlan.map((r, i) => `<tr>
      <td><input type="checkbox" id="bulkOn${i}" ${r.dupTitle ? '' : 'checked'}></td>
      <td style="white-space:nowrap;"><strong>${esc(r.callNum)}</strong>${r.dupTitle ? `<div style="color:#c0392b;font-size:.72rem;">중복? ${esc(r.dupTitle)}</div>` : ''}</td>
      <td><input type="text" value="${esc(r.title)}" oninput="_bulkPlan[${i}].title=this.value" style="width:100%;min-width:140px;"></td>
      <td><input type="text" value="${esc(r.author)}" oninput="bulkEditAuthor(${i},this.value)" style="width:100%;min-width:90px;"></td>
      <td><input type="text" value="${esc(r.publisher)}" oninput="_bulkPlan[${i}].publisher=this.value" style="width:100%;min-width:90px;"></td>
      <td><input type="text" value="${esc(r.isbn)}" oninput="_bulkPlan[${i}].isbn=this.value" style="width:100%;min-width:110px;"></td>
    </tr>`).join('') +
    `</tbody></table></div>
    <div class="btn-row" style="margin-top:12px;">
      <button class="btn btn-primary" id="bulkRunBtn" onclick="bulkRun()">📥 선택한 책 일괄 등록</button>
    </div>`;
}

function bulkEditAuthor(i, v) {
  const r = _bulkPlan[i];
  r.author = v;
  r.callNum = bulkMakeCallNum(document.getElementById('bulkCat').value, r.serial, bulkAuthorCode(v));
  // 청구기호 칸만 갱신 (입력 중인 칸은 그대로 두기 위해 표 전체를 다시 그리지 않음)
  const strong = document.querySelectorAll('#bulkPreview tbody tr')[i]?.querySelector('strong');
  if (strong) strong.textContent = r.callNum;
}

async function bulkRun() {
  if (_bulkBusy) return;
  const msg = document.getElementById('bulkMsg');
  const cat = document.getElementById('bulkCat').value;
  const picks = _bulkPlan.filter((r, i) => document.getElementById('bulkOn' + i)?.checked);
  if (!picks.length) { msg.innerHTML = '<div class="msg msg-error">등록할 책을 체크해주세요.</div>'; return; }
  if (!confirm(`${picks.length}권을 「${cat} ${getCategoryName(cat)}」 분류로 등록합니다. 문제가 있는 책은 건너뛰고 나머지만 등록합니다. 계속할까요?`)) return;
  // 보내기 직전에 최신 목록으로 한 번 더 검사: 문제 있는 책만 건너뛰고 나머지는 그대로 등록
  try { adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS); } catch (e) { /* 캐시 사용 */ }
  bulkMergeRecent();
  const taken = new Set(adminBooks.map(b => String(b['청구기호']).trim()));
  const titles = new Map(), isbns = new Map();
  adminBooks.forEach(b => {
    titles.set(bulkNormTitle(b['도서명']), b['청구기호']);
    const i = String(b['ISBN'] || '').replace(/[^0-9Xx]/g, '');
    if (i) isbns.set(i, b['청구기호']);
  });
  const skipped = [], okList = [], usedCall = new Set();
  picks.forEach(r => {
    let why = '';
    if (!r.title.trim()) why = '도서명 없음';
    else if (!r.author.trim()) why = '저자 없음';
    else if (taken.has(r.callNum) || usedCall.has(r.callNum)) why = '청구기호 이미 사용 중 (미리보기를 다시 눌러 번호를 새로 받으세요)';
    else if (!r.dupTitle && (titles.has(bulkNormTitle(r.title)) || (r.isbn && isbns.has(r.isbn)))) why = '그 사이 같은 책이 등록됨';
    if (why) skipped.push({ r, why }); else { okList.push(r); usedCall.add(r.callNum); }
  });
  if (!okList.length) {
    msg.innerHTML = '<div class="msg msg-error">등록할 수 있는 책이 없습니다.<br>' +
      skipped.map(x => `· ${esc(x.r.title || '(제목 없음)')} — ${esc(x.why)}`).join('<br>') + '</div>';
    return;
  }
  _bulkBusy = true;
  const btn = document.getElementById('bulkRunBtn'); if (btn) btn.disabled = true;
  const loc = document.getElementById('bulkLocation').value.trim();
  const today = localToday().replace(/-/g, '');
  let done = 0, failed = [];
  for (const r of okList) {
    msg.innerHTML = `<div class="msg msg-info">등록 중... ${done}/${okList.length}</div>`;
    const data = {
      action: 'addBook',
      청구기호: r.callNum, 분류코드: cat,
      도서명: r.title.trim(), 저자: r.author.trim(),
      출판사: r.publisher.trim(), 출판연도: '', ISBN: r.isbn.trim(),
      메모: '', 진열위치: loc, 부수: '1',
      상태: '대출가능', 등록일: today
    };
    try {
      await fetch(CONFIG.APPS_SCRIPT_URL, {
        method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const added = { '청구기호': r.callNum, '분류코드': cat, '도서명': r.title.trim(), '저자': r.author.trim(),
        '출판사': r.publisher.trim(), 'ISBN': r.isbn.trim(), '상태': '대출가능', '진열위치': loc, '부수': '1', '등록일': today };
      adminBooks.push(added); _recentAdded.push(added);
      done++;
    } catch (e) { failed.push(r); }
    await _bulkSleep(500); // 시트에 한 줄씩 차례로 기록되도록 간격을 둡니다
  }
  _bulkBusy = false;
  const skipHtml = skipped.length
    ? `<div class="msg msg-error">건너뛴 책 ${skipped.length}권:<br>` + skipped.map(x => `· ${esc(x.r.title || '(제목 없음)')} — ${esc(x.why)}`).join('<br>') + '</div>' : '';
  msg.innerHTML = (failed.length
    ? `<div class="msg msg-error">${done}권 등록, ${failed.length}권 전송 실패: ${failed.map(r => esc(r.title)).join(', ')}</div>`
    : `<div class="msg msg-success">✅ ${done}권을 등록했습니다. 잠시 뒤 전체 목록에서 확인하세요. (분류는 아래 '일괄 분류 변경'에서 바꿀 수 있습니다)</div>`) + skipHtml;
  document.getElementById('bulkPreview').innerHTML = '';
  document.getElementById('bulkText').value = '';
  _bulkPlan = [];
  renderRecatList();
}

// ── 일괄 분류 변경 ──

function renderRecatList() {
  const box = document.getElementById('recatList');
  if (!box) return;
  const q = (document.getElementById('recatSearch')?.value || '').trim().toLowerCase();
  const list = adminBooks.filter(b => {
    if (!q) return true;
    return [b['청구기호'], b['도서명'], b['저자']].join(' ').toLowerCase().includes(q);
  });
  if (!adminBooks.length) { box.innerHTML = '<div style="padding:12px;color:#888;">불러오는 중...</div>'; return; }
  box.innerHTML = `<div class="table-wrap" style="max-height:360px;overflow:auto;"><table><thead><tr>
    <th style="width:36px;"></th><th>청구기호</th><th>도서명</th><th>저자</th><th>상태</th></tr></thead><tbody>` +
    list.map(b => {
      const on = (b['상태'] || '') === '대출중';
      const key = esc(b['청구기호']);
      return `<tr><td><input type="checkbox" class="recat-chk" value="${key}" ${on ? 'disabled title="대출 중인 책은 반납 후 변경하세요"' : ''}></td>
        <td style="white-space:nowrap;">${key}</td><td>${esc(b['도서명'])}</td><td>${esc(b['저자'])}</td>
        <td>${esc(b['상태'])}</td></tr>`;
    }).join('') + '</tbody></table></div>';
}

async function recatRun() {
  if (_bulkBusy) return;
  const msg = document.getElementById('recatMsg');
  const newCat = document.getElementById('recatCat').value;
  const keys = [...document.querySelectorAll('.recat-chk:checked')].map(c => c.value);
  if (!newCat) { msg.innerHTML = '<div class="msg msg-error">바꿀 분류를 선택해주세요.</div>'; return; }
  if (!keys.length) { msg.innerHTML = '<div class="msg msg-error">분류를 바꿀 책을 체크해주세요.</div>'; return; }
  msg.innerHTML = '<div class="msg msg-info">🔍 최신 목록 확인 중...</div>';
  try { adminBooks = await fetchSheet(CONFIG.SHEETS.BOOKS); } catch (e) { /* 기존 캐시 사용 */ }
  const picked = keys.map(k => adminBooks.find(b => String(b['청구기호']).trim() === k)).filter(Boolean)
    .filter(b => (b['상태'] || '') !== '대출중' && bulkParseCallNum(b['청구기호']).cat !== newCat);
  if (!picked.length) { msg.innerHTML = '<div class="msg msg-error">바꿀 책이 없습니다. (이미 같은 분류이거나 대출 중입니다)</div>'; return; }
  const plan = planBulkRecat(picked, newCat, adminBooks);
  const preview = plan.map(p => `${p.oldCallNum} → ${p.newCallNum}`).join('\n');
  if (!confirm(`${plan.length}권을 「${newCat} ${getCategoryName(newCat)}」 분류로 옮깁니다.\n청구기호가 바뀌므로 책등 라벨도 새로 붙여야 합니다.\n\n${preview}\n\n계속할까요?`)) { msg.innerHTML = ''; return; }
  _bulkBusy = true;
  const btn = document.getElementById('recatBtn'); if (btn) btn.disabled = true;
  let done = 0, failed = [];
  for (const p of plan) {
    msg.innerHTML = `<div class="msg msg-info">변경 중... ${done}/${plan.length}</div>`;
    const b = p.book;
    const data = {
      action: 'updateBook',
      청구기호: p.oldCallNum, 새청구기호: p.newCallNum, 분류코드: newCat,
      도서명: b['도서명'] || '', 저자: b['저자'] || '', 출판사: b['출판사'] || '',
      출판연도: b['출판연도'] || '', ISBN: b['ISBN'] || '',
      상태: b['상태'] || '대출가능', 메모: b['메모'] || '',
      진열위치: b['진열위치'] || '', 부수: b['부수'] || '1'
    };
    try {
      await fetch(CONFIG.APPS_SCRIPT_URL, {
        method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      b['청구기호'] = p.newCallNum; b['분류코드'] = newCat;
      done++;
    } catch (e) { failed.push(p); }
    await _bulkSleep(500);
  }
  _bulkBusy = false;
  if (btn) btn.disabled = false;
  const table = plan.filter(p => !failed.includes(p)).map(p => `${esc(p.oldCallNum)} → <strong>${esc(p.newCallNum)}</strong>`).join('<br>');
  msg.innerHTML = (failed.length ? `<div class="msg msg-error">${failed.length}권 실패: ${failed.map(p => esc(p.book['도서명'])).join(', ')}</div>` : '') +
    `<div class="msg msg-success">✅ ${done}권 분류를 바꿨습니다. 책등 라벨을 새 청구기호로 바꿔 주세요.<br><div style="margin-top:6px;font-size:.82rem;">${table}</div></div>`;
  renderRecatList();
}

// ── 이달의 테마 도서 지정 ──
let _themeOrig = {};   // 청구기호 → 처음 상태(체크 여부), 저장 시 변경분만 보냅니다

function themeHas(b, month) {
  return String(b['테마'] || '').split(',').map(x => x.trim()).includes(month);
}

function renderThemeList() {
  const box = document.getElementById('themeList');
  const monthEl = document.getElementById('themeMonth');
  if (!box || !monthEl) return;
  if (!monthEl.value) {
    const d = new Date();
    monthEl.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  const month = monthEl.value;
  const q = (document.getElementById('themeSearch')?.value || '').trim().toLowerCase();
  if (!adminBooks.length) { box.innerHTML = '<div style="padding:12px;color:#888;">불러오는 중...</div>'; return; }
  // 화면에 이미 체크해 둔 상태는 검색을 바꿔도 유지
  const prevMonth = box.dataset.month;
  const keep = {};
  document.querySelectorAll('.theme-chk').forEach(c => { keep[c.value] = c.checked; });
  _themeOrig = {};
  adminBooks.forEach(b => { _themeOrig[String(b['청구기호']).trim()] = themeHas(b, month); });
  const list = adminBooks.filter(b => !q || [b['도서명'], b['저자'], b['청구기호']].join(' ').toLowerCase().includes(q));
  box.innerHTML = `<div class="table-wrap" style="max-height:360px;overflow:auto;"><table><thead><tr>
    <th style="width:36px;"></th><th>청구기호</th><th>도서명</th><th>저자</th></tr></thead><tbody>` +
    list.map(b => {
      const k = String(b['청구기호']).trim();
      const on = (k in keep && prevMonth === month) ? keep[k] : _themeOrig[k];
      return `<tr><td><input type="checkbox" class="theme-chk" value="${esc(k)}" ${on ? 'checked' : ''}></td>
        <td style="white-space:nowrap;">${esc(k)}</td><td>${esc(b['도서명'])}</td><td>${esc(b['저자'])}</td></tr>`;
    }).join('') + '</tbody></table></div>';
  box.dataset.month = month;
}

async function themeSave() {
  if (_bulkBusy) return;
  const msg = document.getElementById('themeMsg');
  const month = document.getElementById('themeMonth').value;
  if (!month) { msg.innerHTML = '<div class="msg msg-error">테마 월을 선택해주세요.</div>'; return; }
  const add = [], del = [];
  document.querySelectorAll('.theme-chk').forEach(c => {
    const was = !!_themeOrig[c.value];
    if (c.checked && !was) add.push(c.value);
    if (!c.checked && was) del.push(c.value);
  });
  if (!add.length && !del.length) { msg.innerHTML = '<div class="msg msg-info">바뀐 내용이 없습니다.</div>'; return; }
  _bulkBusy = true;
  const btn = document.getElementById('themeSaveBtn'); if (btn) btn.disabled = true;
  try {
    await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'setThemeBooks', 월: month, 추가: add, 제거: del })
    });
    adminBooks.forEach(b => {
      const k = String(b['청구기호']).trim();
      if (add.includes(k) || del.includes(k)) {
        const cur = String(b['테마'] || '').split(',').map(x => x.trim()).filter(Boolean);
        b['테마'] = (add.includes(k) ? cur.concat(cur.includes(month) ? [] : [month]) : cur.filter(x => x !== month)).join(',');
      }
    });
    msg.innerHTML = `<div class="msg msg-success">✅ ${month} 테마: ${add.length}권 추가, ${del.length}권 제거했습니다. 테마 페이지에는 몇 분 뒤 반영됩니다.</div>`;
    renderThemeList();
  } catch (e) {
    msg.innerHTML = '<div class="msg msg-error">저장 중 오류가 발생했습니다.</div>';
  }
  _bulkBusy = false;
  if (btn) btn.disabled = false;
}

function bulkInit() {
  bulkFillCats();
  bulkEnsureBooks().then(() => { renderRecatList(); renderThemeList(); }).catch(() => {});
}
