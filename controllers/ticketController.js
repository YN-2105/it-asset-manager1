const Ticket = require('../models/ticketModel');
const ui = require('../utils/ticketUi');

const isAdmin = (req) => req.session.user.role === 'admin';
// Nhân viên IT (tech) cũng xem được mọi yêu cầu và hoàn thành việc được phân công
const isStaff = (req) => ['admin', 'tech'].includes(req.session.user.role);
const body = (req) => req.body || {};

// Lấy yêu cầu + kiểm tra quyền xem: user chỉ xem yêu cầu của mình, admin và nhân viên IT xem tất cả
async function loadAllowed(req, res) {
  const t = await Ticket.findById(req.params.id);
  if (!t) { res.status(404).send('Không tìm thấy yêu cầu'); return null; }
  if (!isStaff(req) && t.reporter_id !== req.session.user.id) {
    res.status(403).send('Bạn không có quyền xem yêu cầu này');
    return null;
  }
  return t;
}

function done(req, res, id, result, okMsg) {
  req.flash(result.ok ? 'success' : 'error', result.ok ? okMsg : result.error);
  res.redirect('/tickets/' + id);
}

// ---------- Danh sách ----------
exports.index = async (req, res) => {
  const me = req.session.user;
  const q = req.query;

  if (!isStaff(req)) {
    const tickets = await Ticket.list({ reporterId: me.id, status: q.status });
    return res.render('tickets/my', { title: 'Yêu cầu của tôi', tickets, filters: { status: q.status || '' } });
  }

  const view = q.view === 'list' ? 'list' : 'board';
  const filters = { status: q.status || '', priority: q.priority || '', assignee: q.assignee || '' };
  // Phụ trách: chỉ lọc theo tên người (chọn từ gợi ý hoặc tự gõ một phần tên)
  filters.assignee = filters.assignee.trim();
  const assigneeName = filters.assignee;
  const tickets = await Ticket.list({
    // Bảng công việc lọc theo ưu tiên + phụ trách; Danh sách lọc thêm cả trạng thái
    assigneeName,
    priority: filters.priority,
    status: view === 'list' ? filters.status : '',
    board: view === 'board'
  });
  const technicians = await Ticket.admins();
  res.render('tickets/board', { title: 'Quản lý sự cố', tickets, view, filters, technicians });
};

// ---------- Tạo yêu cầu ----------
exports.newForm = async (req, res) => {
  res.render('tickets/new', {
    title: 'Tạo yêu cầu', assets: await Ticket.assetOptions(), form: { asset_id: req.query.asset_id || '' }
  });
};

exports.create = async (req, res) => {
  const b = body(req);
  // Cố tình KHÔNG đọc status / priority / assigned_to từ form: user không được chọn
  const form = {
    title: (b.title || '').trim(), description: (b.description || '').trim(), asset_id: b.asset_id,
    impact: b.impact, urgency: b.urgency
  };
  const assetId = Number(form.asset_id);

  let error = null;
  if (!form.title || form.title.length > 200) error = 'Tiêu đề bắt buộc, tối đa 200 ký tự.';
  else if (!assetId || !(await Ticket.assetExists(assetId))) error = 'Hãy chọn tài sản liên quan.';
  else if (!ui.has(ui.IMPACT, form.impact) || !ui.has(ui.URGENCY, form.urgency)) error = 'Hãy chọn mức ảnh hưởng và tình trạng công việc.';

  if (error) {
    return res.status(400).render('tickets/new', {
      title: 'Tạo yêu cầu', assets: await Ticket.assetOptions(), form, error: [error]
    });
  }
  const r = await Ticket.create({
    title: form.title, description: form.description, assetId, reporterId: req.session.user.id,
    impact: form.impact, urgency: form.urgency
  });
  req.flash('success', `Đã tạo yêu cầu ${r.code}. Bộ phận IT sẽ sớm tiếp nhận.`);
  res.redirect('/tickets/' + r.id);
};

// ---------- Chi tiết ----------
exports.show = async (req, res) => {
  const t = await loadAllowed(req, res);
  if (!t) return;
  const me = req.session.user;
  const admin = isAdmin(req);
  const staff = isStaff(req);
  const open = ['pending', 'processing'].includes(t.status);

  res.render('tickets/show', {
    title: t.ticket_code || 'Sự cố',
    t,
    comments: await Ticket.comments(t.id),
    history: await Ticket.history(t.id),
    admins: admin ? await Ticket.admins() : [],
    isStaff: staff,
    can: {
      accept: admin && t.status === 'pending',
      assign: admin && open,
      priority: admin && open,
      resolve: staff && t.status === 'processing' && t.assigned_to === me.id,
      close: admin && t.status === 'resolved',
      cancel: t.reporter_id === me.id && t.status === 'pending' && !t.assigned_to,
      comment: !['closed', 'cancelled'].includes(t.status)
    }
  });
};

// ---------- Hành động (route admin đã chặn bằng requireAdmin) ----------
exports.accept = async (req, res) =>
  done(req, res, req.params.id, await Ticket.accept(Number(req.params.id), req.session.user.id), 'Đã tiếp nhận ticket.');

exports.assign = async (req, res) =>
  done(req, res, req.params.id,
    await Ticket.assign(Number(req.params.id), req.session.user.id, Number(body(req).assigned_to)), 'Đã phân công ticket.');

exports.setPriority = async (req, res) =>
  done(req, res, req.params.id,
    await Ticket.setPriority(Number(req.params.id), req.session.user.id, body(req).priority), 'Đã đổi mức ưu tiên.');

exports.resolve = async (req, res) =>
  done(req, res, req.params.id,
    await Ticket.resolve(Number(req.params.id), req.session.user.id, body(req).resolution), 'Đã giải quyết ticket.');

exports.close = async (req, res) =>
  done(req, res, req.params.id, await Ticket.close(Number(req.params.id), req.session.user.id), 'Đã đóng ticket.');

// Kéo thả trên Kanban: chỉ cho pending -> processing và processing -> resolved,
// dùng đúng các hàm nghiệp vụ ở trên nên không thể lách luật bằng cách gọi thẳng API.
exports.move = async (req, res) => {
  const id = Number(req.params.id), b = body(req), me = req.session.user;
  let result;
  if (b.to === 'processing') {
    result = isAdmin(req) ? await Ticket.accept(id, me.id)
      : { ok: false, error: 'Chỉ quản trị viên mới tiếp nhận / phân công yêu cầu.' };
  }
  else if (b.to === 'resolved') result = await Ticket.resolve(id, me.id, b.resolution);
  else result = { ok: false, error: 'Không thể chuyển yêu cầu sang trạng thái này.' };
  res.status(result.ok ? 200 : 400).json(result);
};

// ---------- Hành động của người báo ----------
exports.cancel = async (req, res) => {
  const t = await loadAllowed(req, res);
  if (!t) return;
  done(req, res, t.id, await Ticket.cancel(t.id, req.session.user.id), 'Đã hủy ticket.');
};

exports.comment = async (req, res) => {
  const t = await loadAllowed(req, res);
  if (!t) return;
  const text = (body(req).comment || '').trim();
  if (['closed', 'cancelled'].includes(t.status)) {
    req.flash('error', 'Yêu cầu đã đóng, không thể bình luận thêm.');
  } else if (!text) {
    req.flash('error', 'Nội dung bình luận không được để trống.');
  } else {
    await Ticket.addComment(t.id, req.session.user.id, text);
  }
  res.redirect('/tickets/' + t.id + '#comments');
};
