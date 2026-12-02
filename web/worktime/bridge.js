'use strict';
/* bridge.js — جایگزین mock در نمونه‌ی اولیه. قبل از اسکریپت اصلی لود شود.
   API همان نام‌های mock را حفظ می‌کند؛ فقط چند تفاوت (در PROTOCOL.md). */

const HAS_WV = !!(window.chrome && window.chrome.webview);
const _pend = new Map();
let _rid = 0;

if (HAS_WV) {
  chrome.webview.addEventListener('message', e => {
    const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    const p = _pend.get(m.id);
    if (!p) return;
    _pend.delete(m.id); clearTimeout(p.t);
    m.ok ? p.res(m.data) : p.rej(new Error(m.error || 'خطای ناشناخته'));
  });
}

/** ارسال درخواست به Delphi. مهلت پیش‌فرض ۶۰۰ ثانیه (عملیات گروهی طولانی) */
function host(action, payload, timeoutMs = 600000) {
  return new Promise((res, rej) => {
    const id = ++_rid;
    const t = setTimeout(() => { _pend.delete(id); rej(new Error('پاسخی از برنامه دریافت نشد (Timeout)')); }, timeoutMs);
    _pend.set(id, { res, rej, t });
    chrome.webview.postMessage({ id, action, payload: payload || {} });
  });
}

/* ---------- نگاشت‌ها ---------- */
const DATES = new Map();                    // key شمسی → ردیف تاریخ (شامل SiGenDates)
const toRec = r => ({
  id: r.Id, sg: r.SiGenDates, gid: r.Gid, key: r.DateKey, state: r.State,
  start: r.StartT, len: r.LenT,
  rx: [{ s: r.Rx1S, l: r.Rx1L }, { s: r.Rx2S, l: r.Rx2L }, { s: r.Rx3S, l: r.Rx3L }],
  spec: { s: r.SpecS, e: r.SpecE },
  ts: r.Ts
});
const rxPayload = rx => ({
  Rx1S: rx[0].s, Rx1L: rx[0].l, Rx2S: rx[1].s, Rx2L: rx[1].l, Rx3S: rx[2].s, Rx3L: rx[2].l
});
const weekJson = week => JSON.stringify(week.map((w, i) => ({ day: i, on: !!w.on, start: w.start, len: w.len })));
const sumRow = r => ({ ins: r.Ins, upd: r.Upd, skip: r.Skip, batchId: r.BatchId });

/* ---------- API واقعی ---------- */
const REAL = {
  async init() {                            // {readOnly, userId, info{...}, groups[]}
    const d = await host('init');
    d.groups = d.groups.map(g => ({ id: g.Id, code: g.Code, name: g.Name }));
    d.info = d.info[0] || {};
    return d;
  },
  async getDates({ from, to }) {            // ساختار ماه از دیتابیس (بدون Intl)
    const rows = await host('getDates', { From: from, To: to });
    rows.forEach(r => DATES.set(r.DateKey, r));
    return rows.map(r => ({ key: r.DateKey, sg: r.SiGenDates, dow: r.DayNo, hol: r.IsHoliday ? (r.HolidayTitle || 'تعطیل رسمی') : null, miladi: r.MiladiKey }));
  },
  async getRecords({ from, to }) {
    return (await host('getRecords', { From: from, To: to })).map(toRec);
  },
  async save({ rec }) {
    const d = DATES.get(rec.key);
    if (!d) throw new Error('تاریخ در تقویم یافت نشد');
    await host('save', {
      FlgInsUpdDel: rec.id ? 1 : 0, SiEmpWorkTime: rec.id || 0, Ts: rec.ts || null,
      SiGenDates: d.SiGenDates, SiEmpWorkGroups: rec.gid, StaWorkDayState: rec.state,
      StartT: rec.start, LenT: rec.len, ...rxPayload(rec.rx),
      SpecS: rec.spec ? rec.spec.s : 0, SpecE: rec.spec ? rec.spec.e : 0
    });
    return true;
  },
  async removeOne({ gid, key }) {           // → {count, batchId}
    return REAL.deleteKeys({ gids: [gid], keys: [key] });
  },
  async previewPattern(p) {
    return sumRow((await host('previewPattern', patternPayload(p)))[0]);
  },
  async applyPattern(p) {
    return sumRow((await host('applyPattern', patternPayload(p)))[0]);
  },
  async previewCopy(p) {
    return sumRow((await host('previewCopy', copyPayload(p)))[0]);
  },
  async applyCopy(p) {
    return sumRow((await host('applyCopy', copyPayload(p)))[0]);
  },
  async previewDelete({ gids, keys }) {
    const r = (await host('previewDelete', delPayload(gids, keys)))[0];
    return { count: r.Cnt };
  },
  async deleteKeys({ gids, keys }) {
    const r = (await host('applyDelete', delPayload(gids, keys)))[0];
    return { count: r.Cnt, batchId: r.BatchId };
  },
  async undo({ batchId }) {
    return (await host('undo', { BatchId: batchId }))[0];
  }
};

const patternPayload = p => ({
  SiWorkGroup: p.gid, StartDate: p.from, EndDate: p.to, WeekJson: weekJson(p.week),
  ...rxPayload(p.rx), SpecS: 0, SpecE: 0, Overwrite: p.overwrite ? 1 : 0
});
const copyPayload = p => ({
  SrcGroup: p.src, FromDate: p.from, ToDate: p.to, DstGroup: p.dst, DestStart: p.dest,
  Times: p.times, Overwrite: 1
});
const delPayload = (gids, keys) => ({ GroupsJson: JSON.stringify(gids), KeysJson: JSON.stringify(keys) });

/* ---------- نقطه‌ی ورود: در Delphi واقعی، در مرورگر عادی Mock ---------- */
function call(action, payload) {
  if (HAS_WV) return REAL[action](payload);
  return new Promise((res, rej) => { try { res(mock[action](payload)); } catch (e) { rej(e); } });
}
