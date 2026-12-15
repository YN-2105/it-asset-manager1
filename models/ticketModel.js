const db = require('../config/db');
const ui = require('../utils/ticketUi');

const OK = { ok: true };
const fail = (error) => ({ ok: false, error });

const BASE_SELECT = `
  SELECT t.*,
         a.asset_code, a.name AS asset_name, a.department AS asset_department, a.location AS asset_location,
         h.name AS holder_name,
         r.name AS reporter_name, r.department AS reporter_department,
         s.name AS assignee_name,
         TIMESTAMPDIFF(MINUTE, NOW(), t.sla_deadline) AS sla_minutes
  FROM tickets t
  LEFT JOIN assets a ON a.id = t.asset_id
  LEFT JOIN users  h ON h.id = a.user_id
  JOIN      users  r ON r.id = t.reporter_id
  LEFT JOIN users  s ON s.id = t.assigned_to`;

// ---------- Đọc dữ liệu ----------


const impactRank = (k) => (ui.has(ui.IMPACT, k) ? ui.IMPACT[k].rank : 0);

// Mức ưu tiên hiển thị = mức đã lưu, tự tăng 1 bậc nếu đang mở mà quá hạn SLA
function decorate(t) {
  const open = ['pending', 'processing'].includes(t.status);
  const overdue = open && t.sla_minutes != null && Number(t.sla_minutes) < 0;
  const up = ui.escalate(t.priority);
  t.escalated = overdue && up !== t.priority;
  t.priority_eff = t.escalated ? up : t.priority;
  return t;
}

// Thứ tự xếp hàng cho kỹ thuật viên:
// 1) ưu tiên cao hơn  2) hạn SLA sớm hơn  3) ảnh hưởng nhiều người hơn  4) tạo trước
function queueOrder(a, b) {
  return ui.priorityRank(a.priority_eff) - ui.priorityRank(b.priority_eff)
    || (a.sla_minutes == null ? Infinity : Number(a.sla_minutes)) - (b.sla_minutes == null ? Infinity : Number(b.sla_minutes))
    || impactRank(b.impact) - impactRank(a.impact)
    || a.id - b.id;
}

exports.list = async ({ reporterId, assignedTo, assigneeName, status, priority, board } = {}) => {
  const where = [], params = [];
  const rid = Number(reporterId);
  if (rid) { where.push('t.reporter_id = ?'); params.push(rid); }
  if (assignedTo === 'none') where.push('t.assigned_to IS NULL');
  else if (Number(assignedTo)) { where.push('t.assigned_to = ?'); params.push(Number(assignedTo)); }
    // Gõ tên (hoặc một phần tên) người phụ trách
  if (assigneeName) { where.push('s.name LIKE ?'); params.push('%' + String(assigneeName).replace(/[\\%_]/g, '\\$&') + '%'); }
  if (status && ui.has(ui.STATUS, status)) { where.push('t.status = ?'); params.push(status); }
  if (board) where.push("t.status IN ('pending','processing','resolved')");
  const sql = `${BASE_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY t.created_at ASC`;
  const [rows] = await db.query(sql, params);
  let result = rows.map(decorate);
  // Lọc theo mức hiển thị (đã tính cả tăng bậc do quá hạn)
  if (priority && ui.has(ui.PRIORITY, priority)) result = result.filter((t) => t.priority_eff === priority);
  return result.sort(queueOrder);
};

exports.findById = async (id) => {
  const [rows] = await db.query(`${BASE_SELECT} WHERE t.id = ?`, [Number(id)]);
  return rows[0] ? decorate(rows[0]) : undefined;
};

exports.latest = async (limit, reporterId) => {
  const [rows] = await db.query(
    `${BASE_SELECT} ${reporterId ? 'WHERE t.reporter_id = ?' : ''}
     ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
    reporterId ? [reporterId, limit] : [limit]);
  return rows.map(decorate);
};
// Danh sách yêu cầu đang chờ tiếp nhận (dùng cho Bảng điều khiển)
exports.pendingList = async (limit, reporterId) => {
  const [rows] = await db.query(
    `${BASE_SELECT} WHERE t.status = 'pending'${reporterId ? ' AND t.reporter_id = ?' : ''}
     ORDER BY t.created_at DESC, t.id DESC LIMIT ?`,
    reporterId ? [reporterId, limit] : [limit]);
  return rows.map(decorate);
};
exports.countPending = async () => {
  const [[row]] = await db.query("SELECT COUNT(*) AS n FROM tickets WHERE status = 'pending'");
  return row.n;
};

exports.comments = async (ticketId) => {
  const [rows] = await db.query(
    `SELECT c.*, u.name, u.role FROM ticket_comments c
     JOIN users u ON u.id = c.user_id WHERE c.ticket_id = ? ORDER BY c.id`, [ticketId]);
  return rows;
};

exports.history = async (ticketId) => {
  const [rows] = await db.query(
    `SELECT h.*, u.name FROM ticket_history h
     JOIN users u ON u.id = h.user_id WHERE h.ticket_id = ? ORDER BY h.id`, [ticketId]);
  return rows;
};

exports.assetOptions = async () => {
  const [rows] = await db.query(
    `SELECT a.id, a.asset_code, a.name, a.department, a.location, u.name AS holder_name
     FROM assets a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.status <> 'disposed' AND a.is_deleted = 0 ORDER BY a.asset_code`);
  return rows;
};

exports.assetExists = async (id) => {
  const [rows] = await db.query("SELECT id FROM assets WHERE id = ? AND status <> 'disposed' AND is_deleted = 0", [id]);
  return rows.length > 0;
};

// Chỉ những người đã từng tạo yêu cầu (để bộ lọc "Người yêu cầu" không liệt kê cả tài khoản IT)
exports.reporters = async () => {
  const [rows] = await db.query(
    `SELECT DISTINCT u.id, u.name FROM users u JOIN tickets t ON t.reporter_id = u.id ORDER BY u.name`);
  return rows;
};

exports.admins = async () => {
  const [rows] = await db.query("SELECT id, name FROM users WHERE role IN ('admin', 'tech') ORDER BY name");
  return rows;
};

// ---------- Ghi dữ liệu (mọi thay đổi trạng thái đều qua transaction + ghi lịch sử) ----------
async function withTx(fn) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    if (result && result.ok === false) await conn.rollback(); else await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

const log = (c, ticketId, userId, action) =>
  c.query('INSERT INTO ticket_history (ticket_id, user_id, action) VALUES (?,?,?)', [ticketId, userId, action]);

// Khóa dòng yêu cầu để 2 admin bấm "Nhận" cùng lúc thì chỉ 1 người thắng
async function lock(c, id) {
  const [rows] = await c.query(
    'SELECT id, status, priority, assigned_to, reporter_id FROM tickets WHERE id = ? FOR UPDATE', [id]);
  return rows[0];
}

// User tạo yêu cầu: trạng thái luôn là pending, ưu tiên mặc định medium (IT sẽ chỉnh sau)
// Hệ thống tự xếp ưu tiên từ 2 câu trả lời (ảnh hưởng, tình trạng công việc); user không chọn nhãn ưu tiên
exports.create = ({ title, description, assetId, reporterId, impact, urgency }) => withTx(async (c) => {
  const priority = ui.calcPriority(impact, urgency);
  const [r] = await c.query(
    `INSERT INTO tickets (title, description, asset_id, reporter_id, status, priority, impact, urgency, sla_deadline)
     VALUES (?,?,?,?, 'pending', ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))`,
    [title, description, assetId, reporterId, priority, impact, urgency, ui.PRIORITY[priority].sla]);
  const code = 'TK-' + String(r.insertId).padStart(3, '0');
  await c.query('UPDATE tickets SET ticket_code = ? WHERE id = ?', [code, r.insertId]);
  await log(c, r.insertId, reporterId,
    `Đã tạo - hệ thống xếp ưu tiên ${ui.priority(priority).label} (${ui.IMPACT[impact].label} / ${ui.URGENCY[urgency].label})`);
  return { ok: true, id: r.insertId, code };
});

// pending -> processing, tự gán cho người bấm
exports.accept = (id, adminId) => withTx(async (c) => {
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (t.status !== 'pending') return fail('Yêu cầu này không còn ở trạng thái Mới (có thể đã được người khác tiếp nhận).');
  await c.query("UPDATE tickets SET assigned_to = ?, status = 'processing' WHERE id = ?", [adminId, id]);
  await log(c, id, adminId, 'Đã tiếp nhận');
  return OK;
});

// Gán cho IT khác (yêu cầu chưa gán mà được gán thì chuyển sang Đang xử lý)
exports.assign = (id, adminId, targetId) => withTx(async (c) => {
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (!['pending', 'processing'].includes(t.status)) return fail('Chỉ phân công được yêu cầu ở trạng thái Mới hoặc Đang xử lý.');
  const [[target]] = await c.query("SELECT id, name FROM users WHERE id = ? AND role IN ('admin', 'tech')", [targetId]);
  if (!target) return fail('Người được phân công phải là nhân viên IT hoặc Admin.');
  await c.query("UPDATE tickets SET assigned_to = ?, status = 'processing' WHERE id = ?", [target.id, id]);
  await log(c, id, adminId, `Đã phân công cho ${target.name}`);
  return OK;
});

// processing -> resolved: bắt buộc có giải pháp, và chỉ người đang xử lý mới được hoàn thành
exports.resolve = (id, adminId, resolution) => withTx(async (c) => {
  const text = String(resolution || '').trim();
  if (text.length < 5) return fail('Bắt buộc nhập Giải pháp xử lý (ít nhất 5 ký tự) mới giải quyết được yêu cầu.');
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (t.status !== 'processing') return fail('Chỉ yêu cầu đang xử lý mới giải quyết được (không được nhảy cóc trạng thái).');
  if (t.assigned_to !== adminId) return fail('Chỉ người phụ trách yêu cầu này mới giải quyết được.');
  await c.query("UPDATE tickets SET status = 'resolved', resolution = ?, resolved_at = NOW() WHERE id = ?", [text, id]);
  await log(c, id, adminId, 'Đã giải quyết');
  return OK;
});

// resolved -> closed
exports.close = (id, adminId) => withTx(async (c) => {
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (t.status !== 'resolved') return fail('Chỉ đóng được yêu cầu đã giải quyết.');
  await c.query("UPDATE tickets SET status = 'closed' WHERE id = ?", [id]);
  await log(c, id, adminId, 'Đã đóng');
  return OK;
});

// User hủy: chỉ yêu cầu của mình, còn ở trạng thái Mới và chưa ai tiếp nhận. Không có xóa cứng - yêu cầu là lịch sử.
exports.cancel = (id, userId) => withTx(async (c) => {
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (t.reporter_id !== userId) return fail('Bạn chỉ được hủy yêu cầu do mình tạo.');
  if (t.status !== 'pending' || t.assigned_to) return fail('Chỉ hủy được yêu cầu ở trạng thái Mới và chưa ai tiếp nhận.');
  await c.query("UPDATE tickets SET status = 'cancelled' WHERE id = ?", [id]);
  await log(c, id, userId, 'Đã hủy');
  return OK;
});

// Đổi ưu tiên + tính lại hạn SLA từ lúc tạo yêu cầu
exports.setPriority = (id, adminId, priority) => withTx(async (c) => {
  if (!ui.PRIORITY[priority]) return fail('Mức ưu tiên không hợp lệ.');
  const t = await lock(c, id);
  if (!t) return fail('Không tìm thấy yêu cầu');
  if (!['pending', 'processing'].includes(t.status)) return fail('Chỉ đổi được mức ưu tiên của yêu cầu chưa giải quyết.');
  if (t.priority === priority) return OK;
  await c.query(
    'UPDATE tickets SET priority = ?, sla_deadline = DATE_ADD(created_at, INTERVAL ? HOUR) WHERE id = ?',
    [priority, ui.PRIORITY[priority].sla, id]);
  await log(c, id, adminId, `Đã đổi ưu tiên: ${ui.priority(t.priority).label} → ${ui.priority(priority).label}`);
  return OK;
});

exports.addComment = async (ticketId, userId, comment) => {
  await db.query('INSERT INTO ticket_comments (ticket_id, user_id, comment) VALUES (?,?,?)',
    [ticketId, userId, comment]);
};
