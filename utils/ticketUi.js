// Nhãn, màu và SLA của Ticket - dùng chung cho model và view (app.locals.ticketUi)
const STATUS = {
  pending:    { label: 'Mới',         cls: 'bg-gray-200 text-gray-700' },
  processing: { label: 'Đang xử lý', cls: 'bg-yellow-100 text-yellow-800' },
  resolved:   { label: 'Đã giải quyết', cls: 'bg-green-100 text-green-800' },
  closed:     { label: 'Đã đóng',    cls: 'bg-blue-100 text-blue-800' },
  cancelled:  { label: 'Đã hủy',     cls: 'bg-gray-100 text-gray-400' }
};

// sla = số giờ tối đa để xử lý
const PRIORITY = {
  urgent: { label: 'Khẩn cấp',    cls: 'bg-red-700 text-white',        border: 'border-red-700',    sla: 2 },
  high:   { label: 'Cao',         cls: 'bg-orange-500 text-white',     border: 'border-orange-500', sla: 8 },
  medium: { label: 'Trung bình', cls: 'bg-yellow-300 text-yellow-900', border: 'border-yellow-400', sla: 24 },
  low:    { label: 'Thấp',        cls: 'bg-gray-300 text-gray-700',    border: 'border-gray-400',   sla: 72 }
};

// ---- Tự động xếp mức ưu tiên: Mức ảnh hưởng x Tình trạng công việc ----
const IMPACT = {
  individual: { label: 'Chỉ mình tôi',         hint: 'Chỉ ảnh hưởng đến công việc của riêng bạn', rank: 1 },
  group:      { label: 'Một nhóm / phòng ban', hint: 'Nhiều đồng nghiệp cùng gặp sự cố',           rank: 2 },
  company:    { label: 'Cả công ty',           hint: 'Nhiều phòng ban hoặc hệ thống dùng chung (mạng, máy chủ...)', rank: 3 }
};
const URGENCY = {
  blocked:  { label: 'Không làm việc được',             hint: 'Công việc bị dừng hoàn toàn' },
  degraded: { label: 'Làm chậm hoặc có cách xử lý tạm', hint: 'Vẫn làm được nhưng khó khăn hơn' },
  minor:    { label: 'Không bị cản trở',                hint: 'Chỉ gây bất tiện nhỏ' }
};
const MATRIX = {
  company:    { blocked: 'urgent', degraded: 'high',   minor: 'medium' },
  group:      { blocked: 'high',   degraded: 'medium', minor: 'low' },
  individual: { blocked: 'medium', degraded: 'low',    minor: 'low' }
};

const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
const calcPriority = (impact, urgency) =>
  (has(MATRIX, impact) && has(MATRIX[impact], urgency)) ? MATRIX[impact][urgency] : 'medium';

// Quá hạn SLA thì tăng 1 bậc (không vượt Khẩn cấp)
const ORDER = ['low', 'medium', 'high', 'urgent'];
const escalate = (k) => { const i = ORDER.indexOf(k); return i < 0 ? k : ORDER[Math.min(i + 1, ORDER.length - 1)]; };
const priorityRank = (k) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : ORDER.length - 1 - i; }; // 0 = gấp nhất
const status = (k) => STATUS[k] || { label: k, cls: 'bg-gray-100 text-gray-600' };
const priority = (k) => PRIORITY[k] || PRIORITY.medium;

function fmtDuration(totalMinutes) {
  const m = Math.abs(totalMinutes);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d} ngày ${h}h`;
  if (h > 0) return `${h}h${String(mm).padStart(2, '0')}`;
  return `${mm} phút`;
}

// Đếm ngược SLA. Ticket đã xong/hủy thì không hiện.
function sla(ticket) {
  if (!['pending', 'processing'].includes(ticket.status) || ticket.sla_minutes == null) {
    return { text: '', cls: '' };
  }
  const left = Number(ticket.sla_minutes);
  if (left < 0) return { text: `Quá hạn ${fmtDuration(left)}`, cls: 'text-red-600 font-semibold' };
  if (left <= 60) return { text: `Còn ${fmtDuration(left)}`, cls: 'text-orange-600 font-semibold' };
  return { text: `Còn ${fmtDuration(left)}`, cls: 'text-gray-500' };
}

// Chữ cái đầu của tên (từ cuối - hợp với tên Việt) để làm avatar
const initial = (name) => (String(name || '?').trim().split(/\s+/).pop().charAt(0) || '?').toUpperCase();

module.exports = {
  STATUS, PRIORITY, IMPACT, URGENCY, has, calcPriority, escalate, priorityRank,
  status, priority, sla, initial
};