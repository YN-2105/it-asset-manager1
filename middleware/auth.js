function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  if (req.session.user.role !== 'admin') {
    return res.status(403).send('Bạn không có quyền truy cập trang này');
  }
  next();
}

// Cho phép nhiều vai trò, ví dụ: requireRole('admin', 'tech')
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.redirect('/login');
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).send('Bạn không có quyền truy cập trang này');
    }
    next();
  };
}

module.exports = { requireLogin, requireAdmin, requireRole };
