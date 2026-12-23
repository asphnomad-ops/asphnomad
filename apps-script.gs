/**
 * 창달판 — 실시간 양방향 연동용 Google Apps Script (웹앱)
 * ================================================================
 * 내 구글 스프레드시트와 「창달판」 앱(PWA)을 연결하는 범용 스크립트입니다.
 * 이 파일에는 특정 시트 ID·이름이나 개인 기록이 들어 있지 않습니다.
 *
 * 시트 구조 (수식 없음, 로우 데이터만)
 *   · 성과기록  A:날짜(YYYY-MM-DD) B:플랫폼 C:기본매출 D:프로모션 E:건수 F:메모
 *   · 운행기록  A:날짜(YYYY-MM-DD) B:운행시간 C:시작km D:종료km E:운행거리(= 종료km - 시작km)
 *   → 두 시트가 없으면 스크립트가 처음 호출될 때 머리글과 함께 자동으로 만들어 줍니다.
 *
 * 설치 방법 (약 3분)
 *   1. 연동에 쓸 본인 구글 스프레드시트를 새로 만든다. (빈 시트여도 됨)
 *   2. 메뉴 [확장 프로그램] → [Apps Script] 를 연다.
 *   3. 편집기 왼쪽의 기본 Code.gs 내용을 지우고 이 파일 전체를 붙여넣는다.
 *   4. 저장(Ctrl/Cmd+S) → 프로젝트 이름을 "창달판 연동" 등으로 바꾼다.
 *   5. 오른쪽 위 [배포] → [새 배포]
 *        유형: 웹앱
 *        설명: 창달판 실시간 연동
 *        실행 계정: "나"
 *        액세스 권한: "모든 사용자" (또는 "링크가 있는 모든 사용자")
 *      → [배포] → 권한 승인(내 계정 허용) → 웹앱 URL(…/exec) 복사.
 *   6. 앱의 [설정] → [구글 스프레드시트 실시간 연동]에 복사한 …/exec 주소를 붙여넣고 [연동 저장].
 *      (앱에 입력한 주소는 각자 폰에만 저장됩니다.)
 *   7. (선택) 보안이 필요하면 아래 SHARED_TOKEN 에 비밀 문자열을 넣고
 *      앱의 "공유 토큰" 칸에 같은 값을 입력한다. 비워 두면 검사하지 않는다.
 *   8. 코드를 수정한 뒤에는 [배포] → [배포 관리] → 수정(연필) → 새 버전으로 다시 배포해야
 *      웹앱 URL에 반영된다. (매번 URL이 같음)
 *
 * ────────────────────────────────────────────────────────────────
 * API 정리 (응답은 모두 JSON. 오류 시 { ok:false, error:"…" })
 *
 * ■ GET  (웹앱 URL)
 *   ?action=ping                    → { ok:true, action:"ping", time:… }
 *   (기본)                          → 두 탭 전체
 *        { ok:true, spreadsheet:"<시트 이름>", generatedAt:"2026-…Z",
 *          counts:{ entries:…, rides:… },
 *          entries:[ { date:"2026-12-22", platform:"플랫폼A", gross:51640, promo:11000, count:13, memo:"" }, … ],
 *          rides:  [ { date:"2026-12-22", hours:3.5, startKm:356, endKm:401, distance:45 }, … ] }
 *   ?since=2026-01-01               → 그 날짜 이상만
 *   ?tab=entries  |  ?tab=rides     → 한 탭만
 *   ?callback=함수명                → JSONP (HTML <script> 로 부를 때)
 *   ※ rides 의 빈 값은 null 로 나온다.
 *
 * ■ POST  (본문은 JSON 문자열.  Content-Type: text/plain 으로 보내면 CORS 사전요청이 없어 편하다)
 *   { "action": "upsert_entry", "date":"2026-12-23", "platform":"플랫폼A",
 *     "gross":120000, "promo":10000, "count":25, "memo":"메모" }
 *       · (날짜, 플랫폼) 이 이미 있으면 수정, 없으면 추가 후 날짜순/PLATFORM_ORDER 순 자동 정렬.
 *       · gross·promo·count 가 모두 0 이고 memo 도 비면 그 행을 삭제(앱에서 0으로 비운 것과 동일).
 *
 *   { "action": "delete_entry", "date":"2026-12-23", "platform":"플랫폼A" }
 *       · 해당 (날짜, 플랫폼) 행 삭제. 없으면 { ok:true, deleted:0 }.
 *
 *   { "action": "upsert_ride", "date":"2026-12-23",
 *     "hours":9.5, "startKm":401, "endKm":512 }
 *       · 종료km - 시작km 로 운행거리를 자동 계산해 저장.
 *       · 시작/종료km 대신 "distance" 만 보내면 그 값을 운행거리로 저장.
 *       · hours·startKm·endKm·distance 가 모두 비면 그 날짜 행을 삭제.
 *
 *   { "action": "bulk_sync",
 *     "mode": "merge" | "replace",   // 기본 merge
 *     "entries": [ { date, platform, gross, promo, count, memo }, … ],   // 선택
 *     "rides":   [ { date, hours, startKm, endKm, distance }, … ] }       // 선택
 *       · merge  : 보내온 항목만 기존 데이터에 덧씌움(upsert). 0/빈 항목은 삭제로 처리.
 *       · replace: 보낸 배열로 해당 탭을 통째로 교체(배열을 안 보낸 탭은 손대지 않음).
 *       · 응답: { ok:true, action:"bulk_sync", mode, entries:<성과기록 총 행 수>, rides:<운행기록 총 행 수> }
 *
 *   · 앱(창달판)의 저장 필드명(gross, promo, count, memo / hours, startKm, endKm)과
 *     같은 이름을 쓰므로 그대로 보내면 된다. promos 배열만 있으면 합계를 promo 로 쓴다.
 *   · 한국어 키(날짜, 플랫폼, 기본매출 …)도 함께 받아 준다.
 *
 * ■ 호출 예 (웹앱 URL = WEB_APP_URL)
 *   fetch(WEB_APP_URL + '?since=2026-01-01').then(r => r.json())
 *   fetch(WEB_APP_URL, { method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
 *     body: JSON.stringify({ action:'upsert_entry', date:'2026-12-23', platform:'플랫폼A',
 *                            gross:120000, promo:10000, count:25, memo:'' }) }).then(r => r.json())
 *   → 응답 헤더는 Apps Script가 리다이렉트(script.googleusercontent.com)로 처리하므로
 *     POST 후 응답은 r.json() 으로 그대로 읽으면 된다. (preflight 를 피하려면 text/plain 사용)
 */

// ───────────────────────────── 설정 ─────────────────────────────
// 비워 두면 이 스크립트가 연결된(시트의 [확장 프로그램 → Apps Script]로 만든) 스프레드시트를 사용합니다.
// 다른 시트에 연결하고 싶을 때만 시트 ID를 넣으세요. (예: '1AbCdEfGhIjKlMnOpQrStUvWxYz')
var SPREADSHEET_ID = '';
var PERF_SHEET = '성과기록';
var RIDE_SHEET = '운행기록';
// 같은 날짜 안에서의 플랫폼 정렬 순서 (자주 쓰는 플랫폼 이름으로 바꿔도 됩니다)
var PLATFORM_ORDER = ['배민', '쿠팡'];
var SHARED_TOKEN = '';                   // 비워 두면 토큰 검사 없음 (선택)
var TIMEZONE = 'Asia/Seoul';

// ───────────────────────────── 엔트리포인트 ─────────────────────────────
function doGet(e) {
  var p = (e && e.parameter) ? e.parameter : {};
  var callback = safeCallback_(p.callback);
  try {
    if (!checkToken_(p.token)) return jsonOut_({ ok: false, error: 'unauthorized' }, callback);
    if (p.action === 'ping') {
      return jsonOut_({ ok: true, action: 'ping', time: new Date().toISOString() }, callback);
    }

    var ss = getSpreadsheet_();
    var entries = readEntries_();
    var rides = readRides_();

    var since = p.since ? parseDateCell_(p.since) : '';
    if (since) {
      entries = entries.filter(function (x) { return x.date >= since; });
      rides = rides.filter(function (x) { return x.date >= since; });
    }

    var tab = String(p.tab || 'all');
    var res = {
      ok: true,
      spreadsheet: ss.getName(),
      generatedAt: new Date().toISOString(),
      counts: { entries: entries.length, rides: rides.length }
    };
    if (tab !== 'rides') res.entries = entries;
    if (tab !== 'entries') res.rides = rides;
    return jsonOut_(res, callback);
  } catch (err) {
    return jsonOut_({ ok: false, error: String((err && err.message) || err) }, callback);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var body = parseRequestBody_(e);
    var p = (e && e.parameter) ? e.parameter : {};
    var token = body.token || p.token;

    if (!checkToken_(token)) return jsonOut_({ ok: false, error: 'unauthorized' });

    var action = String(body.action || p.action || '').trim();
    var out;
    switch (action) {
      case 'upsert_entry': out = upsertEntry_(body); break;
      case 'delete_entry': out = deleteEntry_(body); break;
      case 'upsert_ride':  out = upsertRide_(body);  break;
      case 'bulk_sync':    out = bulkSync_(body);    break;
      case 'ping':         out = { ok: true, action: 'ping', time: new Date().toISOString() }; break;
      default:
        out = { ok: false, error: 'unknown_action', action: action,
                supported: ['upsert_entry', 'delete_entry', 'upsert_ride', 'bulk_sync', 'ping'] };
    }
    return jsonOut_(out);
  } catch (err) {
    return jsonOut_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (lockErr) { /* ignore */ }
  }
}

// 편집기에서 [실행]으로 상태 확인용
function status() {
  var ss = getSpreadsheet_();
  var entries = readEntries_();
  var rides = readRides_();
  var out = {
    ok: true,
    spreadsheet: ss.getName(),
    spreadsheetId: ss.getId(),
    entries: entries.length,
    rides: rides.length,
    firstEntry: entries.length ? entries[0].date : null,
    lastEntry: entries.length ? entries[entries.length - 1].date : null,
    firstRide: rides.length ? rides[0].date : null,
    lastRide: rides.length ? rides[rides.length - 1].date : null
  };
  Logger.log(JSON.stringify(out));
  return out;
}

// ───────────────────────────── 액션 ─────────────────────────────
function upsertEntry_(body) {
  var row = normalizeEntry_(body);
  var key = row[0] + '|' + row[1];
  var rows = readEntryRows_();

  var found = -1;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] + '|' + rows[i][1] === key) { found = i; break; }
  }

  var isEmpty = (row[2] === 0 && row[3] === 0 && row[4] === 0 && !row[5]);
  var result;
  if (isEmpty) {
    if (found >= 0) { rows.splice(found, 1); result = 'deleted'; }
    else { return { ok: true, action: 'upsert_entry', result: 'noop', date: row[0], platform: row[1], totalRows: rows.length }; }
  } else if (found >= 0) {
    rows[found] = row; result = 'updated';
  } else {
    rows.push(row); result = 'inserted';
  }

  sortEntryRows_(rows);
  writeEntryRows_(rows);
  return {
    ok: true, action: 'upsert_entry', result: result,
    date: row[0], platform: row[1], gross: row[2], promo: row[3], count: row[4], memo: row[5],
    totalRows: rows.length
  };
}

function deleteEntry_(body) {
  var d = (body && body.entry) ? body.entry : (body || {});
  var date = parseDateCell_(pick_(d, ['date', '날짜']));
  var platform = String(pick_(d, ['platform', '플랫폼'])).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date는 YYYY-MM-DD 형식이어야 합니다.');
  if (!platform) throw new Error('platform은 비울 수 없습니다.');

  var key = date + '|' + platform;
  var rows = readEntryRows_();
  var kept = [];
  var deleted = 0;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] + '|' + rows[i][1] === key) deleted++;
    else kept.push(rows[i]);
  }
  if (deleted > 0) writeEntryRows_(kept);
  return { ok: true, action: 'delete_entry', date: date, platform: platform, deleted: deleted, totalRows: kept.length };
}

function upsertRide_(body) {
  var row = normalizeRide_(body);
  var date = row[0];
  var rows = readRideRows_();

  var found = -1;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] === date) { found = i; break; }
  }

  var isEmpty = (row[1] === '' && row[2] === '' && row[3] === '' && row[4] === '');
  var result;
  if (isEmpty) {
    if (found >= 0) { rows.splice(found, 1); result = 'deleted'; }
    else { return { ok: true, action: 'upsert_ride', result: 'noop', date: date, totalRows: rows.length }; }
  } else if (found >= 0) {
    rows[found] = row; result = 'updated';
  } else {
    rows.push(row); result = 'inserted';
  }

  sortRideRows_(rows);
  writeRideRows_(rows);
  return {
    ok: true, action: 'upsert_ride', result: result, date: date,
    hours: row[1] === '' ? null : row[1],
    startKm: row[2] === '' ? null : row[2],
    endKm: row[3] === '' ? null : row[3],
    distance: row[4] === '' ? null : row[4],
    totalRows: rows.length
  };
}

function bulkSync_(body) {
  var mode = String(body.mode || 'merge').toLowerCase();
  if (mode !== 'merge' && mode !== 'replace') throw new Error("mode는 'merge' 또는 'replace' 여야 합니다.");

  var src = (body.data && typeof body.data === 'object') ? body.data : body;
  var hasEntries = Array.isArray(src.entries);
  var hasRides = Array.isArray(src.rides);
  if (!hasEntries && !hasRides) throw new Error('entries 또는 rides 배열이 필요합니다.');

  var out = { ok: true, action: 'bulk_sync', mode: mode };

  if (hasEntries) {
    var incoming = [];
    for (var i = 0; i < src.entries.length; i++) {
      incoming.push(normalizeEntry_({ entry: src.entries[i] }));
    }
    var entryRows;
    if (mode === 'replace') {
      entryRows = incoming.filter(function (r) {
        return !(r[2] === 0 && r[3] === 0 && r[4] === 0 && !r[5]);
      });
    } else {
      entryRows = readEntryRows_();
      mergeEntryRows_(entryRows, incoming);
    }
    sortEntryRows_(entryRows);
    writeEntryRows_(entryRows);
    out.entries = entryRows.length;
  }

  if (hasRides) {
    var incomingR = [];
    for (var j = 0; j < src.rides.length; j++) {
      incomingR.push(normalizeRide_({ ride: src.rides[j] }));
    }
    var rideRows;
    if (mode === 'replace') {
      rideRows = incomingR.filter(function (r) {
        return !(r[1] === '' && r[2] === '' && r[3] === '' && r[4] === '');
      });
    } else {
      rideRows = readRideRows_();
      mergeRideRows_(rideRows, incomingR);
    }
    sortRideRows_(rideRows);
    writeRideRows_(rideRows);
    out.rides = rideRows.length;
  }

  return out;
}

function mergeEntryRows_(target, incoming) {
  var indexByKey = {};
  var i;
  for (i = 0; i < target.length; i++) indexByKey[target[i][0] + '|' + target[i][1]] = i;
  var removed = {};
  for (i = 0; i < incoming.length; i++) {
    var r = incoming[i];
    var k = r[0] + '|' + r[1];
    var isEmpty = (r[2] === 0 && r[3] === 0 && r[4] === 0 && !r[5]);
    if (isEmpty) {
      if (indexByKey[k] !== undefined) removed[indexByKey[k]] = true;
      continue;
    }
    if (indexByKey[k] !== undefined) {
      target[indexByKey[k]] = r;
    } else {
      indexByKey[k] = target.length;
      target.push(r);
    }
  }
  // 삭제 표시된 행 제거 (뒤에서부터)
  var idxList = Object.keys(removed).map(Number).sort(function (a, b) { return b - a; });
  for (i = 0; i < idxList.length; i++) target.splice(idxList[i], 1);
}

function mergeRideRows_(target, incoming) {
  var indexByDate = {};
  var i;
  for (i = 0; i < target.length; i++) indexByDate[target[i][0]] = i;
  var removed = {};
  for (i = 0; i < incoming.length; i++) {
    var r = incoming[i];
    var k = r[0];
    var isEmpty = (r[1] === '' && r[2] === '' && r[3] === '' && r[4] === '');
    if (isEmpty) {
      if (indexByDate[k] !== undefined) removed[indexByDate[k]] = true;
      continue;
    }
    if (indexByDate[k] !== undefined) {
      target[indexByDate[k]] = r;
    } else {
      indexByDate[k] = target.length;
      target.push(r);
    }
  }
  var idxList = Object.keys(removed).map(Number).sort(function (a, b) { return b - a; });
  for (i = 0; i < idxList.length; i++) target.splice(idxList[i], 1);
}

// ───────────────────────────── 시트 읽기/쓰기 ─────────────────────────────
function getSpreadsheet_() {
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (ss) return ss;
  if (SPREADSHEET_ID) return SpreadsheetApp.openById(SPREADSHEET_ID);
  throw new Error('스프레드시트를 찾을 수 없어요. 본인 시트에서 [확장 프로그램 → Apps Script]로 이 스크립트를 만들었는지 확인해 주세요.');
}

function getSheet_(name) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (sh.getLastRow() === 0) {
    var header = name === PERF_SHEET
      ? ['날짜', '플랫폼', '기본매출', '프로모션', '건수', '메모']
      : ['날짜', '운행시간', '시작km', '종료km', '운행거리'];
    sh.getRange(1, 1, 1, header.length).setValues([header]);
  }
  return sh;
}

function readEntryRows_() {
  var sh = getSheet_(PERF_SHEET);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, 6).getValues();
  var rows = [];
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i];
    var date = parseDateCell_(r[0]);
    var platform = String(r[1] === null || r[1] === undefined ? '' : r[1]).trim();
    if (!date && !platform) continue;
    rows.push([
      date,
      platform,
      toNumber_(r[2], 0),
      toNumber_(r[3], 0),
      toNumber_(r[4], 0),
      String(r[5] === null || r[5] === undefined ? '' : r[5])
    ]);
  }
  return rows;
}

function readRideRows_() {
  var sh = getSheet_(RIDE_SHEET);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, 5).getValues();
  var rows = [];
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i];
    var date = parseDateCell_(r[0]);
    if (!date) continue;
    rows.push([
      date,
      toNumOrBlank_(r[1]),
      toNumOrBlank_(r[2]),
      toNumOrBlank_(r[3]),
      toNumOrBlank_(r[4])
    ]);
  }
  return rows;
}

function readEntries_() {
  var rows = readEntryRows_();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    out.push({
      date: rows[i][0], platform: rows[i][1],
      gross: rows[i][2], promo: rows[i][3], count: rows[i][4], memo: rows[i][5]
    });
  }
  return out;
}

function readRides_() {
  var rows = readRideRows_();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    out.push({
      date: rows[i][0],
      hours: rows[i][1] === '' ? null : rows[i][1],
      startKm: rows[i][2] === '' ? null : rows[i][2],
      endKm: rows[i][3] === '' ? null : rows[i][3],
      distance: rows[i][4] === '' ? null : rows[i][4]
    });
  }
  return out;
}

function writeEntryRows_(rows) {
  writeSheetRows_(PERF_SHEET, rows, 6);
}

function writeRideRows_(rows) {
  writeSheetRows_(RIDE_SHEET, rows, 5);
}

function writeSheetRows_(sheetName, rows, colCount) {
  var sh = getSheet_(sheetName);
  var oldCount = Math.max(0, sh.getLastRow() - 1);
  if (rows.length > 0) {
    ensureRows_(sh, rows.length + 1);
    // 빈 값은 '' 로, 날짜는 문자열로 들어가도록 그대로 setValues
    sh.getRange(2, 1, rows.length, colCount).setValues(rows);
  }
  if (oldCount > rows.length) {
    sh.getRange(rows.length + 2, 1, oldCount - rows.length, colCount).clearContent();
  }
}

function ensureRows_(sh, neededRows) {
  var maxRows = sh.getMaxRows();
  if (neededRows > maxRows) sh.insertRowsAfter(maxRows, neededRows - maxRows);
}

// ───────────────────────────── 정규화/정렬 ─────────────────────────────
function normalizeEntry_(body) {
  var d = (body && body.entry) ? body.entry : (body || {});
  var date = parseDateCell_(pick_(d, ['date', '날짜']));
  var platform = String(pick_(d, ['platform', '플랫폼'])).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date는 YYYY-MM-DD 형식이어야 합니다.');
  if (!platform) throw new Error('platform은 비울 수 없습니다.');

  var gross = toNumber_(pick_(d, ['gross', 'base', '기본매출']), 0);
  var promoRaw = pick_(d, ['promo', 'promotion', '프로모션']);
  var promo;
  if (promoRaw === '') {
    promo = 0;
    if (Array.isArray(d.promos)) {
      for (var i = 0; i < d.promos.length; i++) {
        promo += toNumber_(d.promos[i] && d.promos[i].amount, 0);
      }
    }
  } else {
    promo = toNumber_(promoRaw, 0);
  }
  var count = toNumber_(pick_(d, ['count', '건수']), 0);
  var memo = String(pick_(d, ['memo', '메모']) || '').trim();
  return [date, platform, gross, promo, count, memo];
}

function normalizeRide_(body) {
  var d = (body && body.ride) ? body.ride : (body || {});
  var date = parseDateCell_(pick_(d, ['date', '날짜']));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date는 YYYY-MM-DD 형식이어야 합니다.');

  var hours = toNumOrBlank_(pick_(d, ['hours', '운행시간']));
  var startKm = toNumOrBlank_(pick_(d, ['startKm', '시작km', '시작Km']));
  var endKm = toNumOrBlank_(pick_(d, ['endKm', '종료km']));
  var givenDist = toNumOrBlank_(pick_(d, ['distance', '운행거리']));

  var distance = '';
  if (startKm !== '' && endKm !== '') {
    distance = round3_(endKm - startKm);
  } else if (givenDist !== '') {
    distance = round3_(givenDist);
  }
  return [date, hours, startKm, endKm, distance];
}

function platformRank_(p) {
  for (var i = 0; i < PLATFORM_ORDER.length; i++) {
    if (PLATFORM_ORDER[i] === p) return i;
  }
  return PLATFORM_ORDER.length;
}

function sortEntryRows_(rows) {
  rows.sort(function (a, b) {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    var pa = platformRank_(a[1]);
    var pb = platformRank_(b[1]);
    if (pa !== pb) return pa - pb;
    if (a[1] < b[1]) return -1;
    if (a[1] > b[1]) return 1;
    return 0;
  });
  return rows;
}

function sortRideRows_(rows) {
  rows.sort(function (a, b) {
    if (a[0] < b[0]) return -1;
    if (a[0] > b[0]) return 1;
    return 0;
  });
  return rows;
}

// ───────────────────────────── 유틸 ─────────────────────────────
function parseRequestBody_(e) {
  var body = null;
  if (e && e.postData && e.postData.contents) {
    var raw = e.postData.contents;
    try {
      body = JSON.parse(raw);
    } catch (err) {
      // JSON 이 아니면 form 인코딩(a=1&b=2)으로 한 번 더 시도
      body = null;
      var params = (e && e.parameter) ? e.parameter : {};
      if (params.action) body = params;
    }
  }
  if (!body) body = (e && e.parameter) ? e.parameter : {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (err2) { body = {}; }
  }
  return body || {};
}

function jsonOut_(obj, callback) {
  var text = JSON.stringify(obj);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + text + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

function safeCallback_(cb) {
  if (!cb) return '';
  var s = String(cb);
  return /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(s) ? s : '';
}

function checkToken_(token) {
  if (!SHARED_TOKEN) return true;
  return String(token || '') === SHARED_TOKEN;
}

function pick_(obj, keys) {
  for (var i = 0; i < keys.length; i++) {
    var v = obj ? obj[keys[i]] : undefined;
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return '';
}

function pad2_(n) {
  var s = String(n);
  return s.length < 2 ? '0' + s : s;
}

function parseDateCell_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  var m = s.match(/^(\d{4})[.\-\/]\s*(\d{1,2})[.\-\/]\s*(\d{1,2})/);
  if (m) return m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]);
  return s;
}

function parseNumLoose_(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).replace(/[₩원\s]/g, '');
  if (s === '') return null;
  // "10,5" 처럼 소수점 대신 쉼표를 쓴 경우(한글 엑셀 붙여넣기) 보정
  var parts = s.split(',');
  if (s.indexOf('.') < 0 && parts.length === 2 && parts[1].length <= 2) {
    s = parts[0] + '.' + parts[1];
  } else {
    s = s.replace(/,/g, '');
  }
  var n = Number(s);
  return isFinite(n) ? n : null;
}

function toNumber_(v, fallback) {
  var n = parseNumLoose_(v);
  return n === null ? fallback : n;
}

function toNumOrBlank_(v) {
  var n = parseNumLoose_(v);
  return n === null ? '' : n;
}

function round3_(n) {
  return Math.round(n * 1000) / 1000;
}
