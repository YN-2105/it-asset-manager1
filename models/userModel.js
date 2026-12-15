const db = require('../config/db');

exports.findByEmail = async (email) => {
  const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0];
};

exports.findByEmployeeCode = async (code) => {
  const [rows] = await db.query('SELECT id FROM users WHERE employee_code = ? LIMIT 1', [code]);
  return rows[0];
};

// Danh sách phòng ban cho ô chọn ở form đăng ký
exports.departments = async () =>
  (await db.query('SELECT name FROM departments ORDER BY name'))[0];

// Tài khoản tự đăng ký luôn là người dùng thường (role = 'user')
exports.create = async ({ name, email, passwordHash, department, employeeCode }) => {
  const [r] = await db.query(
    `INSERT INTO users (employee_code, name, email, password, role, department)
     VALUES (?, ?, ?, ?, 'user', ?)`,
    [employeeCode || null, name, email, passwordHash, department]);
  return r.insertId;
};
