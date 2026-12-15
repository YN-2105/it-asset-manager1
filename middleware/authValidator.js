const { body } = require('express-validator');
const User = require('../models/userModel');

exports.registerRules = [
  body('name').trim()
    .notEmpty().withMessage('Vui lòng nhập họ và tên')
    .isLength({ min: 2, max: 100 }).withMessage('Họ tên từ 2 đến 100 ký tự'),

  body('employee_code').trim().toUpperCase()
    .optional({ values: 'falsy' })
    .matches(/^[A-Z0-9_]{2,20}$/).withMessage('Mã nhân viên chỉ gồm chữ, số, gạch dưới (2-20 ký tự), ví dụ NV005')
    .bail()
    .custom(async (v) => {
      if (await User.findByEmployeeCode(v)) throw new Error('Mã nhân viên này đã có tài khoản. Liên hệ quản trị viên nếu đây là mã của bạn');
      return true;
    }),

  body('email').trim().toLowerCase()
    .notEmpty().withMessage('Vui lòng nhập email')
    .isEmail().withMessage('Email không hợp lệ')
    .isLength({ max: 100 }).withMessage('Email tối đa 100 ký tự')
    .bail()
    .custom(async (v) => {
      if (await User.findByEmail(v)) throw new Error('Email này đã được đăng ký');
      return true;
    }),

  body('department').trim()
    .notEmpty().withMessage('Vui lòng chọn phòng ban')
    .bail()
    .custom(async (v) => {
      const list = await User.departments();
      if (!list.some((d) => d.name === v)) throw new Error('Phòng ban không hợp lệ');
      return true;
    }),

  body('password')
    .isLength({ min: 6, max: 72 }).withMessage('Mật khẩu từ 6 đến 72 ký tự')
    .matches(/[A-Za-z]/).withMessage('Mật khẩu cần có ít nhất 1 chữ cái')
    .matches(/\d/).withMessage('Mật khẩu cần có ít nhất 1 chữ số'),

  body('confirm_password')
    .custom((v, { req }) => v === req.body.password).withMessage('Mật khẩu nhập lại không khớp')
];
