const ExcelJS = require('exceljs');
const M = require('../models/maintenanceModel');

/* ---------- Hàm tiện ích ---------- */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const isDate = (s) => DATE_RE.test(s) && !isNaN(new Date(s + 'T00:00:00Z'));
const pad = (n) => String(n).padStart(2, '0');

// Cộng n ngày vào chuỗi 'YYYY-MM-DD' (tính theo UTC để không lệch múi giờ)
const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// Ngày hôm nay theo giờ máy (không phải UTC)
const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const fmtDate   = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtMoney  = (n) => Number(n || 0).toLocaleString('vi-VN');
// Chi phí 0 đồng hiển thị là "Không phát sinh" cho đỡ thô
const fmtCost   = (n) => (Number(n) > 0 ? fmtMoney(n) : 'Không phát sinh');
const monthLabel = (ym) => `${ym.slice(5)}/${ym.slice(0, 4)}`;   // '2026-12' -> '12/2026'
const toDate    = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00Z') : null);
const helpers   = { fmtDate, fmtMoney, fmtCost, monthLabel };

const ASSET_STATUS_LABEL = { in_stock: 'Lưu kho', in_use: 'Đang dùng', repairing: 'Đang sửa', broken: 'Hỏng', disposed: 'Thanh lý' };
const SETTABLE_STATUS = ['in_use', 'repairing', 'broken'];

/* ---------- Tháng / Tuần (tuần tính từ Thứ 2 đến Chủ nhật) ---------- */
// Ngày đầu và cuối của một tháng 'YYYY-MM'
function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  return { start: `${y}-${pad(m)}-01`, end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

// Các tuần (Thứ 2 -> Chủ nhật) có ngày nằm trong tháng đó
function weeksOfMonth(ym) {
  const { start, end } = monthRange(ym);
  const cur = new Date(start + 'T00:00:00Z');
  cur.setUTCDate(cur.getUTCDate() - ((cur.getUTCDay() + 6) % 7)); // lùi về Thứ 2
  const weeks = [];
  while (cur.toISOString().slice(0, 10) <= end) {
    const s = cur.toISOString().slice(0, 10);
    weeks.push({ start: s, end: addDays(s, 6) });
    cur.setUTCDate(cur.getUTCDate() + 7);
  }
  return weeks;
}

// Danh sách tháng cho bộ lọc: từ tháng có bản ghi đầu tiên đến tháng hiện tại (mới nhất lên đầu)
function monthOptions(range, selected) {
  const now = today().slice(0, 7);
  const lo = range && range.first_date ? String(range.first_date).slice(0, 7) : now;
  let hi = range && range.last_date ? String(range.last_date).slice(0, 7) : now;
  if (hi < now) hi = now;
  let [y, m] = (lo < now ? lo : now).split('-').map(Number);
  const set = new Set();
  let ym = `${y}-${pad(m)}`;
  while (ym <= hi) {
    set.add(ym);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    ym = `${y}-${pad(m)}`;
  }
  if (selected) set.add(selected);
  return [...set].sort().reverse();
}

// Đọc bộ lọc từ query string, bỏ qua giá trị không hợp lệ.
// month = 'YYYY-MM'; week = ngày Thứ 2 của tuần ('YYYY-MM-DD') và phải thuộc tháng đã chọn.
function readFilters(q) {
  const assetId = /^\d+$/.test(q.asset_id || '') ? Number(q.asset_id) : null;
  const month = MONTH_RE.test(q.month || '') ? q.month : '';
  let week = '';
  if (month && isDate(q.week || '') && weeksOfMonth(month).some((w) => w.start === q.week)) week = q.week;

  let from = '';
  let to = '';
  if (week) { from = week; to = addDays(week, 6); }
  else if (month) { ({ start: from, end: to } = monthRange(month)); }
  return { assetId, month, week, from, to };
}

const scopeLabel = (f) =>
  f.week ? `Tuần ${fmtDate(f.week)} – ${fmtDate(addDays(f.week, 6))}`
  : f.month ? `Tháng ${monthLabel(f.month)}`
  : 'Toàn bộ thời gian';

// Kiểm tra dữ liệu form. Trả về { errors, data, newStatus }
async function parseForm(body, currentTech = null) {
  const errors = [];

  const asset_id = parseInt(body.asset_id, 10);
  const asset = asset_id ? await M.getAsset(asset_id) : null;
  if (!asset) errors.push('Vui lòng chọn thiết bị hợp lệ');

  const maintenance_date = (body.maintenance_date || '').trim();
  if (!isDate(maintenance_date)) errors.push('Ngày bảo trì không hợp lệ');

  let next_date = (body.next_date || '').trim() || null;
  if (next_date && !isDate(next_date)) {
    errors.push('Hạn bảo trì tiếp theo không hợp lệ');
  } else if (next_date && isDate(maintenance_date) && next_date < maintenance_date) {
    errors.push('Hạn bảo trì tiếp theo phải sau ngày bảo trì');
  }

  // Chi phí: chấp nhận "150.000" hoặc "150,000"; để trống = không phát sinh (0)
  const rawCost = String(body.cost ?? '').replace(/[.,\s]/g, '');
  const cost = rawCost === '' ? 0 : Number(rawCost);
  if (!Number.isInteger(cost) || cost < 0 || cost > 999999999999) {
    errors.push('Chi phí phải là số nguyên không âm');
  }

  // Kỹ thuật viên phải chọn từ danh sách (hoặc giữ nguyên tên cũ khi sửa bản ghi cũ)
  const technician = (body.technician || '').trim().slice(0, 100) || null;
  if (technician && technician !== currentTech && !(await M.technicians()).some((t) => t.name === technician)) {
    errors.push('Vui lòng chọn kỹ thuật viên trong danh sách');
  }
  const note = (body.note || '').trim() || null;

  // Để trống hạn tiếp theo -> tự tính theo chu kỳ bảo trì của thiết bị
  if (!next_date && asset && asset.maintenance_interval_days && isDate(maintenance_date)) {
    next_date = addDays(maintenance_date, asset.maintenance_interval_days);
  }

  const newStatus = SETTABLE_STATUS.includes(body.set_status) ? body.set_status : null;

  return {
    errors,
    newStatus,
    data: { asset_id, maintenance_date, next_date, technician, cost, note }
  };
}

// Dữ liệu cho form: danh sách thiết bị (gom theo Tầng — Phòng ban) và danh sách kỹ thuật viên
function groupAssets(assets) {
  const map = new Map();
  assets.forEach((a) => {
    const label = [a.location, a.department].filter(Boolean).join(' — ') || 'Khác';
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(a);
  });
  return [...map.entries()].map(([label, items]) => ({ label, items }));
}
async function formLists() {
  const [assets, technicians] = await Promise.all([M.assetsForSelect(), M.technicians()]);
  return { assets, assetGroups: groupAssets(assets), technicians };
}

/* ---------- Các trang ---------- */
exports.index = async (req, res) => {
  const filters = readFilters(req.query);
  const [history, schedule, assets, range] = await Promise.all([
    M.history(filters),
    M.schedule(30),
    M.assetsForSelect(),
    M.dateRange()
  ]);
  const totalCost = history.reduce((s, r) => s + Number(r.cost || 0), 0);

  // Danh sách tháng + các tuần của từng tháng (để trình duyệt đổi ô "Tuần" khi đổi "Tháng")
  const months = monthOptions(range, filters.month);
  const weeksByMonth = {};
  months.forEach((ym) => {
    weeksByMonth[ym] = weeksOfMonth(ym).map((w) => ({
      value: w.start,
      label: `${fmtDate(w.start)} - ${fmtDate(w.end)}`
    }));
  });

  // Giữ nguyên bộ lọc khi bấm "Xuất Excel"
  const qs = new URLSearchParams();
  if (filters.assetId) qs.set('asset_id', filters.assetId);
  if (filters.month)   qs.set('month', filters.month);
  if (filters.week)    qs.set('week', filters.week);

  res.render('maintenance/index', {
    title: 'Bảo trì thiết bị',
    history, schedule, assets, assetGroups: groupAssets(assets), filters, totalCost, months, weeksByMonth,
    scopeText: scopeLabel(filters),
    exportQuery: qs.toString(),
    ...helpers
  });
};

exports.showCreate = async (req, res) => {
  res.render('maintenance/form', {
    title: 'Ghi nhận bảo trì',
    mode: 'create',
    action: '/maintenance',
    ...(await formLists()),
    values: {
      asset_id: req.query.asset_id || '',
      maintenance_date: today(),
      next_date: '',
      technician: req.session.user.name,
      cost: '',
      note: ''
    },
    formErrors: [],
    statusLabel: ASSET_STATUS_LABEL
  });
};

exports.create = async (req, res) => {
  const { errors, data, newStatus } = await parseForm(req.body);
  if (errors.length) {
    return res.status(400).render('maintenance/form', {
      title: 'Ghi nhận bảo trì', mode: 'create', action: '/maintenance',
      ...(await formLists()), values: req.body, formErrors: errors,
      statusLabel: ASSET_STATUS_LABEL
    });
  }
  await M.create(data, newStatus);
  req.flash('success', 'Đã ghi nhận bảo trì');
  res.redirect('/maintenance');
};

exports.showEdit = async (req, res) => {
  const row = await M.findById(req.params.id);
  if (!row) {
    req.flash('error', 'Không tìm thấy bản ghi bảo trì');
    return res.redirect('/maintenance');
  }
  res.render('maintenance/form', {
    title: 'Sửa bản ghi bảo trì',
    mode: 'edit',
    action: `/maintenance/${row.id}?_method=PUT`,
    ...(await formLists()),
    values: {
      asset_id: row.asset_id,
      maintenance_date: String(row.maintenance_date).slice(0, 10),
      next_date: row.next_date ? String(row.next_date).slice(0, 10) : '',
      technician: row.technician || '',
      cost: Number(row.cost) > 0 ? row.cost : '',   // chi phí 0 -> để trống ô nhập
      note: row.note || ''
    },
    formErrors: [],
    statusLabel: ASSET_STATUS_LABEL
  });
};

exports.update = async (req, res) => {
  const row = await M.findById(req.params.id);
  if (!row) {
    req.flash('error', 'Không tìm thấy bản ghi bảo trì');
    return res.redirect('/maintenance');
  }
  const { errors, data } = await parseForm(req.body, row.technician);
  if (errors.length) {
    return res.status(400).render('maintenance/form', {
      title: 'Sửa bản ghi bảo trì', mode: 'edit',
      action: `/maintenance/${row.id}?_method=PUT`,
      ...(await formLists()), values: req.body, formErrors: errors,
      statusLabel: ASSET_STATUS_LABEL
    });
  }
  await M.update(row.id, data);
  req.flash('success', 'Đã cập nhật bản ghi bảo trì');
  res.redirect('/maintenance');
};

exports.destroy = async (req, res) => {
  await M.remove(req.params.id);
  req.flash('success', 'Đã xoá bản ghi bảo trì');
  res.redirect('/maintenance');
};

/* ---------- Xuất Excel ---------- */
const BRAND = 'FF1E40AF';
const thin = { style: 'thin', color: { argb: 'FFBBBBBB' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const FILL = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
// Định dạng 3 phần: số dương | số âm | số 0 -> hiện chữ "Không phát sinh" (giá trị vẫn là số 0 nên SUM đúng)
const COST_FMT = '#,##0;-#,##0;"Không phát sinh"';

function styleHeader(row) {
  row.height = 24;
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = FILL(BRAND);
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = BORDER;
  });
}

function addTitle(ws, text, subtitle, lastCol) {
  ws.mergeCells(1, 1, 1, lastCol);
  ws.getCell('A1').value = text;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: BRAND } };
  ws.getCell('A1').alignment = { vertical: 'middle' };
  ws.getRow(1).height = 26;
  ws.mergeCells(2, 1, 2, lastCol);
  ws.getCell('A2').value = subtitle;
  ws.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
}

// Tô viền + (tuỳ chọn) in đậm, tô nền cho cả hàng
function styleWholeRow(row, colCount, argb) {
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.border = BORDER;
    cell.font = { bold: true };
    cell.fill = FILL(argb);
  }
}

// Thêm 1 dòng dữ liệu bảo trì
function addDataRow(ws, stt, r) {
  const row = ws.addRow({
    stt, code: r.asset_code, name: r.asset_name, dept: r.department || '',
    date: toDate(r.maintenance_date), tech: r.technician || '',
    cost: Number(r.cost || 0), next: toDate(r.next_date), note: r.note || ''
  });
  row.eachCell((c) => { c.border = BORDER; c.alignment = { vertical: 'top', wrapText: true }; });
  row.getCell('date').numFmt = 'dd/mm/yyyy';
  row.getCell('next').numFmt = 'dd/mm/yyyy';
  row.getCell('cost').numFmt = COST_FMT;
  ['stt', 'code', 'date', 'next'].forEach((k) => (row.getCell(k).alignment = { vertical: 'top', horizontal: 'center' }));
  return row;
}

const sumCost = (rows) => rows.reduce((s, r) => s + Number(r.cost || 0), 0);

exports.exportExcel = async (req, res) => {
  const filters = readFilters(req.query);
  const [history, schedule, asset] = await Promise.all([
    M.history(filters),
    M.schedule(30),
    filters.assetId ? M.getAsset(filters.assetId) : null
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = req.session.user.name;
  wb.created = new Date();

  /* ----- Sheet 1: Lịch sử bảo trì ----- */
  const ws = wb.addWorksheet('Lịch sử bảo trì');
  const cols = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'Mã tài sản', key: 'code', width: 14 },
    { header: 'Tên thiết bị', key: 'name', width: 30 },
    { header: 'Phòng ban', key: 'dept', width: 16 },
    { header: 'Ngày bảo trì', key: 'date', width: 14 },
    { header: 'Kỹ thuật viên', key: 'tech', width: 18 },
    { header: 'Chi phí (VNĐ)', key: 'cost', width: 18 },
    { header: 'Hạn bảo trì tiếp theo', key: 'next', width: 18 },
    { header: 'Ghi chú', key: 'note', width: 40 }
  ];
  ws.columns = cols.map(({ key, width }) => ({ key, width }));

  const devicePart = asset ? ` • Thiết bị: ${asset.asset_code} — ${asset.name}` : '';
  addTitle(ws, 'BÁO CÁO LỊCH SỬ BẢO TRÌ THIẾT BỊ CNTT',
    `Phạm vi: ${scopeLabel(filters)}${devicePart} • Xuất ngày ${fmtDate(today())} bởi ${req.session.user.name}`,
    cols.length);

  const HEADER_ROW = 4;
  ws.getRow(HEADER_ROW).values = cols.map((c) => c.header);
  styleHeader(ws.getRow(HEADER_ROW));

  const grouped = Boolean(filters.month) && !filters.week; // xuất cả tháng -> nhóm theo tuần

  if (!grouped) {
    // Xuất tất cả hoặc xuất 1 tuần: danh sách phẳng + 1 dòng tổng
    history.forEach((r, i) => addDataRow(ws, i + 1, r));
    const first = HEADER_ROW + 1;
    const last = HEADER_ROW + history.length;
    const total = ws.addRow({ name: 'TỔNG CỘNG' });
    total.getCell('cost').value = history.length
      ? { formula: `SUM(G${first}:G${last})`, result: sumCost(history) }
      : 0;
    total.getCell('cost').numFmt = COST_FMT;
    styleWholeRow(total, cols.length, 'FFDBEAFE');
    if (history.length) {
      ws.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: last, column: cols.length } };
    }
  } else {
    // Xuất cả tháng: mỗi tuần 1 nhóm, có dòng tổng tuần; cuối cùng là tổng cả tháng
    const { start: mStart, end: mEnd } = monthRange(filters.month);
    const weekTotalCells = [];
    let stt = 0;

    weeksOfMonth(filters.month).forEach((w) => {
      // Tuần nằm giữa 2 tháng chỉ tính phần thuộc tháng đang xuất (để tổng tháng không bị tính trùng)
      const from = w.start < mStart ? mStart : w.start;
      const to = w.end > mEnd ? mEnd : w.end;
      const rows = history.filter((r) => {
        const d = String(r.maintenance_date).slice(0, 10);
        return d >= from && d <= to;
      });
      // Trong mỗi tuần xếp theo ngày tăng dần (cũ -> mới) cho dễ đọc
      rows.sort((a, b) =>
        String(a.maintenance_date).localeCompare(String(b.maintenance_date)) || a.id - b.id);
      const clipped = from !== w.start || to !== w.end;
      const title = `Tuần ${fmtDate(w.start)} – ${fmtDate(w.end)}`
        + (clipped ? ` (chỉ tính phần thuộc tháng ${monthLabel(filters.month)}: ${fmtDate(from)} – ${fmtDate(to)})` : '');

      const head = ws.addRow([title]);
      ws.mergeCells(head.number, 1, head.number, cols.length);
      const hc = ws.getCell(head.number, 1);
      hc.font = { bold: true, color: { argb: BRAND } };
      hc.fill = FILL('FFEFF6FF');
      hc.alignment = { vertical: 'middle' };
      head.height = 20;

      let firstData = null;
      let lastData = null;
      rows.forEach((r) => {
        const row = addDataRow(ws, ++stt, r);
        if (firstData === null) firstData = row.number;
        lastData = row.number;
      });

      const sub = ws.addRow({ name: `Tổng tuần (${rows.length} lần bảo trì)` });
      sub.getCell('cost').value = rows.length
        ? { formula: `SUM(G${firstData}:G${lastData})`, result: sumCost(rows) }
        : 0;
      sub.getCell('cost').numFmt = COST_FMT;
      styleWholeRow(sub, cols.length, 'FFDBEAFE');
      weekTotalCells.push(`G${sub.number}`);
    });

    const grand = ws.addRow({ name: `TỔNG CẢ THÁNG (${history.length} lần bảo trì)` });
    grand.getCell('cost').value = { formula: `SUM(${weekTotalCells.join(',')})`, result: sumCost(history) };
    grand.getCell('cost').numFmt = COST_FMT;
    styleWholeRow(grand, cols.length, 'FFBFDBFE');
  }

  ws.views = [{ state: 'frozen', ySplit: HEADER_ROW }];
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  /* ----- Sheet 2: Lịch bảo trì sắp tới / quá hạn (giữ nguyên) ----- */
  const ws2 = wb.addWorksheet('Cần bảo trì (30 ngày)');
  const cols2 = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'Mã tài sản', key: 'code', width: 14 },
    { header: 'Tên thiết bị', key: 'name', width: 30 },
    { header: 'Phòng ban', key: 'dept', width: 16 },
    { header: 'Vị trí', key: 'loc', width: 16 },
    { header: 'Bảo trì lần cuối', key: 'last', width: 16 },
    { header: 'Hạn bảo trì', key: 'next', width: 14 },
    { header: 'Số ngày còn lại', key: 'left', width: 14 },
    { header: 'Tình trạng', key: 'state', width: 16 }
  ];
  ws2.columns = cols2.map(({ key, width }) => ({ key, width }));
  addTitle(ws2, 'THIẾT BỊ QUÁ HẠN / SẮP ĐẾN HẠN BẢO TRÌ (TRONG 30 NGÀY)',
    `Tính đến ngày ${fmtDate(today())}`, cols2.length);
  ws2.getRow(4).values = cols2.map((c) => c.header);
  styleHeader(ws2.getRow(4));

  schedule.forEach((s, i) => {
    const left = Number(s.days_left);
    const state = left < 0 ? 'Quá hạn' : left === 0 ? 'Đến hạn hôm nay' : 'Sắp đến hạn';
    const row = ws2.addRow({
      stt: i + 1, code: s.asset_code, name: s.asset_name, dept: s.department || '',
      loc: s.location || '', last: toDate(s.last_date), next: toDate(s.next_date),
      left, state
    });
    row.getCell('last').numFmt = 'dd/mm/yyyy';
    row.getCell('next').numFmt = 'dd/mm/yyyy';
    const fill = left < 0 ? 'FFFECACA' : left <= 7 ? 'FFFEF08A' : null;
    row.eachCell((c) => {
      c.border = BORDER;
      if (fill) c.fill = FILL(fill);
    });
  });
  ws2.views = [{ state: 'frozen', ySplit: 4 }];

  /* ----- Gửi file về trình duyệt ----- */
  const fileTag = filters.week
    ? `tuan-${fmtDate(filters.week).replace(/\//g, '-')}`
    : filters.month
      ? `thang-${filters.month.slice(5)}-${filters.month.slice(0, 4)}`
      : `tat-ca-${today().replace(/-/g, '')}`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="bao-tri-${fileTag}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
};
