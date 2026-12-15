const router = require('express').Router();
const ctrl = require('../controllers/maintenanceController');
const { requireRole } = require('../middleware/auth');

// Quản trị viên + Nhân viên IT được xem/ghi nhận/sửa
const staff = requireRole('admin', 'tech');

// Lưu ý thứ tự: các đường dẫn cố định (/new, /export) phải đứng TRƯỚC /:id
router.get('/',            staff, ctrl.index);
router.get('/export',      requireRole('admin'), ctrl.exportExcel); // chỉ Quản trị viên được xuất Excel
router.get('/new',         staff, ctrl.showCreate);
router.post('/',           staff, ctrl.create);
router.get('/:id/edit',    staff, ctrl.showEdit);
router.put('/:id',         staff, ctrl.update);
router.delete('/:id',      requireRole('admin'), ctrl.destroy); // chỉ Quản trị viên được xoá

module.exports = router;
