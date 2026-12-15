const { body } = require('express-validator');
const Asset = require('../models/assetModel');
const { TRANSITIONS, FLOORS, todayStr } = require('../config/constants');

const validateHolderFormatAndResolve = async (v, req, depId) => {
  const raw = String(v || '').trim();
  if (!raw) {
    req.body.user_id = null;
    return true;
  }
  if (!/^[A-Za-z0-9_]+\s*[-–]\s*\S+/.test(raw)) {
    throw new Error('Nhập đúng định dạng: Mã nhân viên - Họ tên (VD: NV005 - Trương Bảo Ngân)');
  }
  const userId = await Asset.resolveOrCreateHolder(raw, depId);
  if (!userId) throw new Error('Không thể xác định hoặc tạo mới người sử dụng');
  req.body.user_id = userId;
  return true;
};

const shared = [
  body('image').custom((v, { req }) => {
    if (req.uploadError) throw new Error(req.uploadError);
    return true;
  }),

  body('name').trim()
    .notEmpty().withMessage('Tên tài sản không được để trống hoặc chỉ gồm khoảng trắng')
    .isLength({ max: 150 }).withMessage('Tên tối đa 150 ký tự'),

  body('purchase_date')
    .isISO8601({ strict: true, strictSeparator: true }).withMessage('Ngày mua không hợp lệ')
    .bail().custom((v) => {
      if (v > todayStr()) throw new Error('Ngày mua không được là ngày tương lai');
      return true;
    }),

  body('price').custom((v) => /^\d{1,12}$/.test(String(v).trim()) && Number(v) > 0)
    .withMessage('Giá phải là số nguyên lớn hơn 0'),

  body('warranty_expiry').optional({ values: 'falsy' })
    .isISO8601({ strict: true, strictSeparator: true }).withMessage('Ngày bảo hành không hợp lệ')
    .bail().custom((v, { req }) => {
      if (v <= req.body.purchase_date) throw new Error('Ngày bảo hành phải sau ngày mua');
      return true;
    })
];

exports.createRules = [
  body('serial').trim()
    .notEmpty().withMessage('Serial không được để trống')
    .bail().isLength({ max: 100 }).withMessage('Serial tối đa 100 ký tự')
    .bail().custom(async (v) => {
      if (await Asset.exists('serial', v)) throw new Error('Serial đã tồn tại');
    }),

  body('category_id').isInt({ min: 1 }).withMessage('Vui lòng chọn loại tài sản')
    .bail().custom(async (v, { req }) => {
      const cat = await Asset.getCategory(v);
      if (!cat) throw new Error('Loại tài sản không hợp lệ');
      req._selectedCat = cat;
      return true;
    }),

  // Phòng ban + tầng: phòng ban thường chỉ ở đúng tầng của nó; IT (thiết bị mạng) đặt được ở mọi tầng
  body('department_id').isInt({ min: 1 }).withMessage('Vui lòng chọn phòng ban')
    .bail().custom(async (v, { req }) => {
      const dep = await Asset.getDepartment(v);
      if (!dep) throw new Error('Phòng ban không hợp lệ');
      req._dept = dep;
      return true;
    }),

  body('floor').custom(async (v, { req }) => {
    const f = Number(v);
    if (!Number.isInteger(f) || f < 1 || f > FLOORS.length) throw new Error('Vui lòng chọn tầng');
    const dep = req._dept;
    const cat = req._selectedCat || (await Asset.getCategory(req.body.category_id));
    if (dep && cat && !(dep.code === 'IT' && cat.code === 'NW') && f !== dep.floor) {
      throw new Error(`Phòng ${dep.name} ở tầng ${dep.floor}`);
    }
    return true;
  }),

  body('holder').trim().custom(async (v, { req }) => {
    const cat = req._selectedCat || (await Asset.getCategory(req.body.category_id));
    // Chỉ PC mới gắn nhân viên; PR/NW/SW dùng chung theo phòng/phòng ban nên user_id = null
    if (!cat || cat.code !== 'PC') {
      req.body.user_id = null;
      return true;
    }
    return validateHolderFormatAndResolve(v, req, req.body.department_id);
  }),

  ...shared
];

exports.updateRules = [
  body('status').custom(async (v, { req }) => {
    const existing = await Asset.findById(req.params.id);
    if (!existing) throw new Error('Tài sản không tồn tại');
    const allowed = [existing.status, ...(TRANSITIONS[existing.status] || [])];
    if (!allowed.includes(v)) {
      throw new Error('Không thể chuyển sang trạng thái này');
    }
    req._existingAsset = existing;
    return true;
  }),

  body('holder').trim().custom(async (v, { req }) => {
    const existing = req._existingAsset || (await Asset.findById(req.params.id));
    if (!existing) return true;

    // PR, NW, SW luôn dùng chung theo phòng/phòng ban (user_id = null)
    if (existing.category_code !== 'PC') {
      req.body.user_id = null;
      return true;
    }

    const status = req.body.status;
    if (status === 'in_stock') {
      req.body.user_id = null;
      return true;
    }
    if (status === 'in_use' && !v) {
      throw new Error('Vui lòng chọn hoặc nhập người sử dụng khi chuyển sang Đang sử dụng');
    }
    const dep = await Asset.getDepartmentByName(existing.department);
    return validateHolderFormatAndResolve(v, req, dep && dep.id);
  }),

  ...shared
];