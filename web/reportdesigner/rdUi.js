/* Report Designer - UI strings (Persian) and small DOM helpers.
   Everything that comes from the user is put into the page with textContent /
   value only, never innerHTML. */
(function (root) {
  'use strict';

  var STR = {
    newName: 'گزارش جدید', newTitle: 'عنوان گزارش', colA: 'ستون ۱', colB: 'ستون ۲',
    tool: { label: 'برچسب', field: 'فیلد', line: 'خط', rect: 'کادر',
      pageNumber: 'شماره صفحه', printDate: 'تاریخ چاپ', currentUser: 'کاربر' },
    band: { reportHeader: 'سرصفحه گزارش', pageHeader: 'سرصفحه', detail: 'جزئیات',
      pageFooter: 'پاصفحه', reportFooter: 'پایان گزارش' },
    sample: { pageNumber: 'صفحه ۱ از ۱', printDate: '۱۴۰۵/۰۹/۰۷', currentUser: '[کاربر]', emptyField: '{فیلد}' },
    bar: { nw: 'جدید', open: 'باز کردن', save: 'ذخیره', saveAs: 'ذخیره به‌عنوان', undo: 'واگرد', redo: 'ازنو',
      dup: 'تکثیر', del: 'حذف', addBand: 'افزودن باند…', grid: 'شبکه', zoom: 'بزرگنمایی', fit: 'تطبیق عرض',
      tools: 'ابزار', none: 'بدون' },
    p: {
      report: 'مشخصات گزارش', name: 'نام', category: 'دسته (مسیر منو)', description: 'توضیحات',
      kind: 'نوع', kindTable: 'جدولی',
      page: 'صفحه', size: 'اندازه', orientation: 'جهت صفحه', portrait: 'عمودی', landscape: 'افقی',
      width: 'عرض (mm)', height: 'ارتفاع (mm)', margins: 'حاشیه‌ها (mm)',
      top: 'بالا', right: 'راست', bottom: 'پایین', left: 'چپ',
      direction: 'جهت متن', rtl: 'راست به چپ', ltr: 'چپ به راست', auto: 'خودکار',
      band: 'باند', bandType: 'نوع باند', bandDel: 'حذف باند',
      elem: 'المان', elemType: 'نوع', x: 'X (mm)', y: 'Y (mm)',
      text: 'متن', binding: 'فیلد یا عبارت',
      fontSize: 'اندازه قلم (pt)', bold: 'پررنگ', italic: 'مورب', align: 'تراز',
      alignStart: 'ابتدا', alignCenter: 'وسط', alignEnd: 'انتها',
      color: 'رنگ متن', fill: 'رنگ پس‌زمینه', borderMm: 'ضخامت خط (mm)', borderColor: 'رنگ خط',
      frame: 'قاب باند',
      lineLength: 'طول (mm)', lineDir: 'جهت خط', lineH: 'افقی', lineV: 'عمودی',
      bgImage: 'تصویر پس‌زمینه صفحه', bgPick: 'انتخاب تصویر…', bgRemove: 'حذف تصویر',
      bgMode: 'نحوه نمایش', bgStretch: 'کشیده', bgCenter: 'وسط‌چین', bgSize: 'حجم تقریبی',
      bgTooBig: 'تصویر بزرگ‌تر از حد مجاز است', bgBad: 'فایل تصویر نیست',
      pickField: 'انتخاب از فیلدها', noField: '— انتخاب —'
    },
    d: {
      tabProps: 'مشخصات', tabData: 'داده‌ها', title: 'منابع داده', add: 'افزودن منبع داده…',
      qBuilder: 'سازنده پرس‌وجو…', qExpert: 'SQL خبره…',
      none: 'هنوز منبع داده‌ای اضافه نشده است. یک جدول، نما، رویه ذخیره‌شده یا تابع اضافه کنید تا فیلدهای آن در دسترس باشد.',
      pickTitle: 'انتخاب منبع داده', search: 'جستجوی نام…', kindAll: 'همه', addBtn: 'افزودن',
      searching: 'در حال جستجو…', noResult: 'موردی یافت نشد.',
      truncated: 'فقط بخشی از نتایج نمایش داده شد؛ جستجو را دقیق‌تر کنید.',
      limit: 'به سقف تعداد منابع داده رسیده‌اید', params: 'پارامترها',
      paramsHint: 'پارامترها در مرحله «شرایط گزارش» به شرط تبدیل می‌شوند (هنوز ساخته نشده است).',
      noCols: 'ستون‌های این منبع به‌طور خودکار پیدا نشد (مثلاً رویه با SQL پویا)؛ ستون‌ها را دستی اضافه کنید.',
      whyNot: 'دلیل:',
      addAllCols: 'افزودن همه ستون‌ها به گزارش', refresh: 'به‌روزرسانی ستون‌ها', addField: 'افزودن فیلد به باند جزئیات',
      colName: 'نام ستون', colType: 'نوع', manualAdd: 'افزودن ستون', dupCol: 'نام ستون تکراری است',
      loaded: 'منبع داده افزوده شد', refreshed: 'ستون‌ها به‌روز شد', fieldAdded: 'فیلد افزوده شد',
      colsAdded: 'ستون اضافه شد', of: 'از', primary: 'منبع اصلی', rmCol: 'حذف ستون',
      confirmRemove: 'این منبع داده حذف شود؟ فیلدهایی که در گزارش از آن استفاده می‌کنند می‌مانند ولی منبعی ندارند.',
      kind: { table: 'جدول', view: 'نما', procedure: 'رویه', 'function': 'تابع' }
    },
    q: {
      builder: 'سازنده پرس‌وجو…', expert: 'SQL خبره…',
      title: 'سازنده پرس‌وجو', rootPick: 'جدول یا نمای پایه را انتخاب کنید',
      search: 'جستجوی نام…', kindAll: 'همه', pick: 'انتخاب',
      rels: 'ارتباط‌ها', addRel: 'افزودن', cols: 'ستون‌ها',
      aggNone: 'بدون تابع', aggSum: 'جمع', aggAvg: 'میانگین', aggCount: 'تعداد', aggMin: 'کمینه', aggMax: 'بیشینه',
      sqlPreview: 'پیش‌نمایش SQL (میزمان متن نهایی را می‌سازد و مقادیر فیلتر پارامتر می‌شوند)',
      addReport: 'ایجاد منبع داده و افزودن به گزارش',
      noRoot: 'ابتدا جدول پایه را انتخاب کنید.', noCols: 'حداقل یک ستون را انتخاب کنید.',
      already: 'این جدول قبلاً به پرس‌وجو اضافه شده است.', tooMany: 'حداکثر ۱۰ جدول.',
      dirOut: 'خروجی', dirIn: 'ورودی', added: 'منبع پرس‌وجو ساخته شد',
      filterHint: 'برای فیلتر، پس از افزودن، در تب «شرایط» روی ستون‌های این منبع شرط اضافه کنید؛ مقادیر پارامتری ارسال می‌شوند.',
      expTitle: 'SQL خبره (فقط-خواندنی)', expHint: 'یک دستور SELECT یا WITH بچسبانید. دستورهای نوشتن یا تغییر داده، EXEC و چند دستوری رد می‌شوند؛ متن پیش از اجرا در میزبان بازبینی می‌شود.',
      expOk: 'ایجاد منبع داده', expEmpty: 'متن خالی است.', expAdded: 'منبع SQL ساخته شد',
      expBadHead: 'باید با SELECT شروع شود.', expBadSemi: 'فقط یک دستور مجاز است.'
    },
    m: {
      saved: 'ذخیره شد', loaded: 'گزارش باز شد', offline: 'خارج از برنامه تس: ذخیره و باز کردن در دسترس نیست.',
      discard: 'تغییرات ذخیره‌نشده از بین می‌رود. ادامه می‌دهید؟', yes: 'بله', no: 'خیر', cancel: 'انصراف', close: 'بستن',
      openTitle: 'گزارش‌های ذخیره‌شده', noDrafts: 'هنوز گزارشی ذخیره نشده است.',
      noFolder: 'پوشه گزارش‌ها هنوز وجود ندارد؛ با اولین ذخیره ساخته می‌شود.',
      cName: 'نام', cCat: 'دسته', cVer: 'نسخه', cMod: 'آخرین تغییر', open: 'باز کردن',
      placeHint: 'روی یک باند کلیک کنید تا المان قرار گیرد (Esc = لغو)',
      overflow: 'مجموع ارتفاع باندها از ارتفاع قابل چاپ صفحه بیشتر است',
      unsaved: 'تغییرات ذخیره‌نشده', loading: 'در حال بارگذاری…', copySuffix: ' (کپی)',
      folderAt: 'پوشه گزارش‌ها:',
      v_nameEmpty: 'نام گزارش خالی است', v_bandOrder: 'ترتیب باندها درست نیست',
      v_dupId: 'شناسه تکراری', v_elemType: 'نوع المان نامعتبر است', v_tooMany: 'تعداد المان‌ها بیش از حد است',
      limitReached: 'به سقف تعداد المان یا باند رسیده‌اید'
    }
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    return n;
  }

  /* Modal box. spec = {title, body: Node, buttons: [{text, cls, onClick}], onClose}.
     Returns {close}. A button handler may return false to keep the box open.
     onClose (optional) runs whenever the box is closed (button, backdrop). */
  function modal(spec) {
    var ov = el('div', 'dz-ov'), box = el('div', 'dz-modal'), bar = el('div', 'dz-mbar');
    var h = el('div', 'dz-mtitle', spec.title || '');
    var done = false;
    function close() {
      if (done) { return; }
      done = true;
      if (ov.parentNode) { ov.parentNode.removeChild(ov); }
      if (spec.onClose) { try { spec.onClose(); } catch (e) {} }
    }
    box.appendChild(h);
    if (spec.body) { box.appendChild(spec.body); }
    (spec.buttons || []).forEach(function (b) {
      var btn = el('button', b.cls || 'act', b.text);
      btn.type = 'button';
      btn.onclick = function () { if (!b.onClick || b.onClick() !== false) { close(); } };
      bar.appendChild(btn);
    });
    box.appendChild(bar);
    ov.appendChild(box);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) { close(); } });
    document.body.appendChild(ov);
    return { close: close };
  }

  function confirmBox(message, onYes) {
    var p = el('p', 'dz-mmsg', message);
    modal({ title: '', body: p, buttons: [
      { text: STR.m.yes, onClick: function () { onYes(); } },
      { text: STR.m.no, cls: 'del' }
    ] });
  }

  root.RdUi = { STR: STR, el: el, modal: modal, confirmBox: confirmBox };
}(window));
