const S_ENTRY = '성과기록';
const S_RIDE = '운행기록';
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sh_(n, h) { const s = ss_(); let x = s.getSheetByName(n); if (!x) { x = s.insertSheet(n); x.appendRow(h); } return x; }
function j_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ds_(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd') : String(v || '').trim().slice(0, 10); }
function doGet(e) {
try {
const p = (e && e.parameter) || {};
if (p.action === 'ping') return j_({ ok: true, name: ss_().getName() });
const es = sh_(S_ENTRY, ['날짜','플랫폼','기본매출','프로모션','건수','메모']).getDataRange().getValues();
const rs = sh_(S_RIDE, ['날짜','운행시간','시작km','종료km','운행거리']).getDataRange().getValues();
const entries = [], rides = {};
for (let i = 1; i < es.length; i++) {
const r = es[i], d = ds_(r[0]); if (!d) continue;
const pr = Number(r[3]) || 0;
entries.push({ date: d, platform: String(r[1] || '기타'), gross: Number(r[2]) || 0, amount: Number(r[2]) || 0, promo: pr, count: Number(r[4]) || 0, promos: pr ? [{ name: '프로모션', amount: pr }] : [], memo: String(r[5] || '') });
}
for (let i = 1; i < rs.length; i++) {
const r = rs[i], d = ds_(r[0]); if (!d) continue;
rides[d] = { hours: Number(r[1]) || 0, startKm: r[2] === '' ? '' : Number(r[2]), endKm: r[3] === '' ? '' : Number(r[3]), distance: Number(r[4]) || 0, distKm: Number(r[4]) || 0 };
}
return j_({ ok: true, entries, rides });
} catch (err) { return j_({ ok: false, error: String(err) }); }
}
function upsertE_(eSh, x) {
const ed = ds_(x.date), pl = String(x.platform || '기타');
const gVal = x.gross != null ? Number(x.gross) : (Number(x.amount) || 0);
const pr = x.promo != null ? Number(x.promo) : (x.promos || []).reduce((t, o) => t + (Number(o.amount) || 0), 0);
const row = [ed, pl, Number.isFinite(gVal) ? gVal : 0, Number.isFinite(pr) ? pr : 0, Number(x.count) || 0, String(x.memo || '')];
const vals = eSh.getDataRange().getValues();
for (let i = 1; i < vals.length; i++) if (ds_(vals[i][0]) === ed && String(vals[i][1]) === pl) { eSh.getRange(i + 1, 1, 1, 6).setValues([row]); return; }
eSh.appendRow(row);
}
function upsertR_(rSh, d, b) {
const sk = b.startKm === '' || b.startKm == null ? '' : Number(b.startKm);
const ek = b.endKm === '' || b.endKm == null ? '' : Number(b.endKm);
const dk = b.distance != null && b.distance !== '' ? Number(b.distance) : (b.distKm != null && b.distKm !== '' ? Number(b.distKm) : (sk !== '' && ek !== '' ? Math.round((ek - sk) * 10) / 10 : ''));
const row = [d, Number(b.hours) || '', sk, ek, dk];
const vals = rSh.getDataRange().getValues();
for (let i = 1; i < vals.length; i++) if (ds_(vals[i][0]) === d) { rSh.getRange(i + 1, 1, 1, 5).setValues([row]); return; }
rSh.appendRow(row);
}
function doPost(e) {
try {
const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
const a = b.action, d = ds_(b.date || (b.entry && b.entry.date));
const eSh = sh_(S_ENTRY, ['날짜','플랫폼','기본매출','프로모션','건수','메모']);
const rSh = sh_(S_RIDE, ['날짜','운행시간','시작km','종료km','운행거리']);
if (a === 'upsert_entry' && b.entry) { upsertE_(eSh, b.entry); return j_({ ok: true }); }
if (a === 'delete_entry') {
const pl = String(b.platform || ''), vals = eSh.getDataRange().getValues();
for (let i = vals.length - 1; i >= 1; i--) if (ds_(vals[i][0]) === d && String(vals[i][1]) === pl) eSh.deleteRow(i + 1);
return j_({ ok: true });
}
if (a === 'upsert_ride' && d) { upsertR_(rSh, d, b); return j_({ ok: true }); }
if (a === 'bulk_sync') {
(b.entries || []).forEach((x) => upsertE_(eSh, x));
if (Array.isArray(b.rides)) b.rides.forEach((x) => { const rd = ds_(x && x.date); if (rd) upsertR_(rSh, rd, x); });
else Object.keys(b.rides || {}).forEach((k) => upsertR_(rSh, ds_(k), b.rides[k]));
return j_({ ok: true });
}
return j_({ ok: false, error: 'unknown_action' });
} catch (err) { return j_({ ok: false, error: String(err) }); }
}
