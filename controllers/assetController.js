const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { validationResult } = require('express-validator');
const Asset = require('../models/assetModel');
const { STATUS, TRANSITIONS, FLOORS, todayStr } = require('../config/constants');

const PER_PAGE = 10;
const isAdmin = (req) => req.session.user.role === 'admin';
// Admin và nhân viên IT xem được toàn bộ tài sản; người dùng thường chỉ xem máy được giao cho mình
const isStaff = (req) => ['admin', 'tech'].includes(req.session.user.role);

const formLists = async () => ({
  categories: await Asset.categories(),
  departments: await Asset.departments(),
  users: await Asset.users(),
  floors: FLOORS
});
const removeFile = (name) => {
  if (name) fs.unlink(path.join(__dirname, '..', 'uploads', name), () => {});
};
const dropUpload = (req) => req.file && removeFile(req.file.filename);

exports.index = async (req, res) => {
  const { q = '', status = '', category = '', department = '' } = req.query;
  const filters = { q: q.trim(), status, category, department };
  const userId = isStaff(req) ? null : req.session.user.id;

  const total = await Asset.count({ ...filters, userId });
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), totalPages);
  const assets = await Asset.list({ ...filters, userId, limit: PER_PAGE, offset: (page - 1) * PER_PAGE });

  const active = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const pageUrl = (p) => '/assets?' + new URLSearchParams({ ...active, page: p });

  res.render('assets/index', {
    title: 'Tài sản', assets, total, page, totalPages, perPage: PER_PAGE, pageUrl, filters,
    categories: await Asset.categories(), departments: await Asset.departments()
  });
};

exports.show = async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) return res.status(404).send('Không tìm thấy tài sản');
  if (!isStaff(req) && asset.user_id !== req.session.user.id)
    return res.status(403).send('Bạn chỉ được xem tài sản của mình');

  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const [qr, maintenances, tickets] = await Promise.all([
    QRCode.toDataURL(`${base}/assets/${asset.id}`, { width: 220, margin: 1 }),
    Asset.maintenanceHistory(asset.id),
    Asset.ticketHistory(asset.id)
  ]);
  res.render('assets/show', { title: asset.asset_code, asset, qr, maintenances, tickets });
};

exports.newForm = async (req, res) => {
  res.render('assets/form', {
    title: 'Thêm tài sản mới', mode: 'new', values: {}, errors: {},
    today: todayStr(), ...(await formLists())
  });
};

exports.create = async (req, res) => {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    dropUpload(req);
    return res.status(422).render('assets/form', {
      title: 'Thêm tài sản mới', mode: 'new', values: req.body, errors: result.mapped(),
      today: todayStr(), ...(await formLists())
    });
  }
  try {
    const { id, code } = await Asset.create({ ...req.body, floor: Number(req.body.floor),
      image: req.file ? req.file.filename : null });
    req.flash('success', `Đã thêm tài sản ${code}`);
    res.redirect(`/assets/${id}`);
  } catch (e) {
    dropUpload(req);
    if (e.code === 'ER_DUP_ENTRY') {
      req.flash('error', 'Serial đã tồn tại (có thể bạn đã bấm Lưu hai lần)');
      return res.redirect('/assets/new');
    }
    if (e.code === 'CODE_FULL') {
      req.flash('error', 'Phòng ban này đã đủ 99 thiết bị cùng loại trên tầng này, không thể sinh thêm mã');
      return res.redirect('/assets/new');
    }
    throw e;
  }
};

exports.editForm = async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) return res.status(404).send('Không tìm thấy tài sản');
  if (asset.status === 'disposed') {
    req.flash('error', 'Tài sản đã thanh lý, không thể chỉnh sửa');
    return res.redirect(`/assets/${asset.id}`);
  }
  res.render('assets/form', {
    title: `Sửa ${asset.asset_code}`, mode: 'edit', asset, values: asset, errors: {},
    today: todayStr(), ...(await formLists())
  });
};

exports.update = async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) { dropUpload(req); return res.status(404).send('Không tìm thấy tài sản'); }
  if (asset.status === 'disposed') { dropUpload(req); return res.redirect(`/assets/${asset.id}`); }

  const result = validationResult(req);
  if (!result.isEmpty()) {
    dropUpload(req);
    return res.status(422).render('assets/form', {
      title: `Sửa ${asset.asset_code}`, mode: 'edit', asset,
      values: { ...asset, ...req.body }, errors: result.mapped(),
      today: todayStr(), ...(await formLists())
    });
  }
  await Asset.update(asset.id, { ...req.body, image: req.file ? req.file.filename : null });
  if (req.file) removeFile(asset.image);
  req.flash('success', `Đã cập nhật ${asset.asset_code}`);
  res.redirect(`/assets/${asset.id}`);
};

exports.changeStatus = async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) return res.status(404).send('Không tìm thấy tài sản');

  const next = req.body.status;
  if (!(TRANSITIONS[asset.status] || []).includes(next)) {
    req.flash('error', `Không thể chuyển từ "${STATUS[asset.status].label}" sang trạng thái này`);
  } else {
    await Asset.updateStatus(asset.id, next);
    req.flash('success', `${asset.asset_code}: ${STATUS[asset.status].label} → ${STATUS[next].label}`);
  }
  res.redirect(req.get('referer') || '/assets');
};

exports.remove = async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) return res.status(404).send('Không tìm thấy tài sản');
  await Asset.softDelete(asset.id);
  req.flash('success', `Đã xóa ${asset.asset_code} (xóa mềm, dữ liệu vẫn còn trong database)`);
  res.redirect('/assets');
};

// Form gọi để xem trước mã (cần Loại + Phòng ban + Tầng)
exports.nextCode = async (req, res) => {
  const { category_id, department_id, floor } = req.query;
  res.json({ code: await Asset.previewCode({ category_id, department_id, floor }) });
};

// Form gọi để báo trùng Serial ngay khi rời ô nhập
exports.checkUnique = async (req, res) => {
  const { field, value } = req.query;
  if (field !== 'serial') return res.status(400).json({ error: 'bad field' });
  res.json({ exists: await Asset.exists('serial', String(value || '').trim()) });
};
