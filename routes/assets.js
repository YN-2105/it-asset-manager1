const router = require('express').Router();
const c = require('../controllers/assetController');
const v = require('../middleware/assetValidator');
const upload = require('../middleware/upload');
const { requireAdmin } = require('../middleware/auth');

// Đăng nhập rồi ai cũng vào được danh sách/chi tiết (controller giới hạn: người dùng chỉ thấy máy của mình,
// admin và nhân viên IT thấy tất cả). Thêm/sửa/xoá/đổi trạng thái: chỉ admin.
router.get('/', c.index);
router.get('/new', requireAdmin, c.newForm);
router.get('/check-unique', requireAdmin, c.checkUnique);
router.get('/next-code', requireAdmin, c.nextCode);
router.post('/', requireAdmin, upload, v.createRules, c.create);

router.get('/:id', c.show);
router.get('/:id/edit', requireAdmin, c.editForm);
router.post('/:id/edit', requireAdmin, upload, v.updateRules, c.update);
router.post('/:id/status', requireAdmin, c.changeStatus);
router.post('/:id/delete', requireAdmin, c.remove);

module.exports = router;
