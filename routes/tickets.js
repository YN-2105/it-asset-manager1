const router = require('express').Router();
const { requireAdmin, requireRole } = require('../middleware/auth');
const c = require('../controllers/ticketController');

// Đã có requireLogin ở app.js. Cố tình KHÔNG có route DELETE: ticket là lịch sử, chỉ được hủy.
router.get('/', c.index);
router.get('/new', c.newForm);
router.post('/', c.create);
router.get('/:id', c.show);

router.post('/:id/comments', c.comment);
router.post('/:id/cancel', c.cancel);

// Admin: tiếp nhận, phân công, đổi ưu tiên, đóng. Nhân viên IT (tech): hoàn thành việc được phân công cho mình.
router.post('/:id/accept', requireAdmin, c.accept);
router.post('/:id/assign', requireAdmin, c.assign);
router.post('/:id/priority', requireAdmin, c.setPriority);
router.post('/:id/resolve', requireRole('admin', 'tech'), c.resolve);
router.post('/:id/close', requireAdmin, c.close);
router.post('/:id/move', requireRole('admin', 'tech'), c.move);

module.exports = router;
