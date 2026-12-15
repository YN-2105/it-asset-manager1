const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');
const User = require('../models/userModel');

// Trang đăng nhập / đăng ký dùng chung 1 view: banner + 2 form dạng cửa sổ nổi (mở khi bấm nút)
const renderAuth = async (res, status, mode, values = {}, errors = {}) =>
  res.status(status).render('auth', {
    title: mode === 'register' ? 'Đăng ký' : 'Đăng nhập',
    mode, values, errors, departments: await User.departments()
  });

exports.showLogin = async (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  await renderAuth(res, 200, 'login');
};

exports.login = async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  const user = await User.findByEmail(email);
  if (!user || !(await bcrypt.compare(String(password || ''), user.password))) {
    req.flash('error', 'Email hoặc mật khẩu không đúng');
    return res.redirect('/login');
  }
  req.session.user = {
    id: user.id, name: user.name, role: user.role, department: user.department
  };
  res.redirect('/dashboard');
};

exports.showRegister = async (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  await renderAuth(res, 200, 'register');
};

exports.register = async (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  const result = validationResult(req);
  if (!result.isEmpty()) {
    // Không gửi lại mật khẩu về form
    const { password, confirm_password, ...values } = req.body;
    return renderAuth(res, 422, 'register', values, result.mapped());
  }
  try {
    await User.create({
      name: req.body.name.replace(/\s+/g, ' '),
      email: req.body.email,
      passwordHash: await bcrypt.hash(req.body.password, 10),
      department: req.body.department,
      employeeCode: req.body.employee_code
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') { // hai người đăng ký trùng email / mã cùng lúc
      const { password, confirm_password, ...values } = req.body;
      return renderAuth(res, 422, 'register', values, { email: { msg: 'Email hoặc mã nhân viên đã được đăng ký' } });
    }
    throw e;
  }
  req.flash('success', 'Đăng ký thành công! Hãy đăng nhập bằng email vừa tạo.');
  res.redirect('/login');
};

exports.logout = (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
};
