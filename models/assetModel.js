const bcrypt = require('bcryptjs');
const db = require('../config/db');

// Phòng ban và tầng lưu dạng chữ trong assets.department / assets.location ("Tầng 2")
// để module Bảo trì và Sự cố đọc trực tiếp; bảng departments dùng làm danh mục + viết tắt.
const BASE = `
  SELECT a.*, c.name AS category_name, c.code AS category_code,
         d.code AS department_code,
         u.name AS holder_name, u.employee_code AS holder_code
  FROM assets a
  JOIN categories c ON c.id = a.category_id
  LEFT JOIN departments d ON d.name = a.department
  LEFT JOIN users u ON u.id = a.user_id`;

const removeDiacritics = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D');
const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');
const pad2 = (n) => String(n).padStart(2, '0');

// Mã tài sản = Loại-Phòng ban-Tầng+Số máy (2 chữ số). VD: PC-KT-202 = máy tính, Kế toán, tầng 2, máy 02
const prefixOf = (catCode, deptCode, floor) => `${catCode}-${deptCode}-${floor}`;
const buildAssetCode = (prefix, seq) => `${prefix}${pad2(seq)}`;
const MAX_PER_PREFIX = 99;

function buildWhere({ q, status, category, department, userId }) {
  let sql = ' WHERE a.is_deleted = 0';
  const params = [];
  if (q) {
    // Tìm theo mã, serial hoặc loại tài sản (collation utf8mb4_unicode_ci không phân biệt dấu: gõ "may tinh" vẫn ra "Máy tính")
    const like = `%${escapeLike(q)}%`;
    const plain = `%${escapeLike(removeDiacritics(q))}%`;
    sql += ` AND (a.asset_code LIKE ? OR a.serial LIKE ? OR c.name LIKE ? OR c.name LIKE ?)`;
    params.push(like, like, like, plain);
  }
  if (status)     { sql += ' AND a.status = ?';      params.push(status); }
  if (category)   { sql += ' AND a.category_id = ?'; params.push(category); }
  if (department) { sql += ' AND a.department = ?';  params.push(department); }
  if (userId)     { sql += ' AND a.user_id = ?';     params.push(userId); }
  return { sql, params };
}

exports.list = async ({ limit = 10, offset = 0, ...filters }) => {
  const { sql, params } = buildWhere(filters);
  const [rows] = await db.query(
    `${BASE}${sql} ORDER BY a.asset_code ASC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  return rows;
};

exports.count = async (filters) => {
  const { sql, params } = buildWhere(filters);
  const [[r]] = await db.query(`SELECT COUNT(*) AS n FROM assets a JOIN categories c ON c.id = a.category_id${sql}`, params);
  return r.n;
};

exports.findById = async (id) => {
  const [rows] = await db.query(`${BASE} WHERE a.is_deleted = 0 AND a.id = ?`, [id]);
  return rows[0];
};

exports.exists = async (field, value, excludeId = 0) => {
  const [rows] = await db.query(
    'SELECT id FROM assets WHERE serial = ? AND id <> ? LIMIT 1', [value, excludeId]);
  return rows.length > 0;
};

exports.getCategory = async (id) =>
  (await db.query('SELECT * FROM categories WHERE id = ?', [id]))[0][0];
exports.getDepartment = async (id) =>
  (await db.query('SELECT * FROM departments WHERE id = ?', [id]))[0][0];

exports.getDepartmentByName = async (name) =>
  (await db.query('SELECT * FROM departments WHERE name = ?', [name]))[0][0];

exports.categories = async () => (await db.query('SELECT * FROM categories ORDER BY id'))[0];
exports.departments = async () => (await db.query('SELECT * FROM departments ORDER BY name'))[0];
exports.users = async () =>
  (await db.query('SELECT id, employee_code, name, department FROM users ORDER BY employee_code, name'))[0];

// Tìm hoặc tự động tạo mới người sử dụng từ chuỗi "NV005 - Trương Bảo Ngân"
exports.resolveOrCreateHolder = async (holderInput, departmentId) => {
  const raw = String(holderInput || '').trim();
  const match = raw.match(/^([A-Za-z0-9_]+)\s*[-–]\s*(.+)$/);
  if (!match) return null;

  const empCode = match[1].trim().toUpperCase();
  const empName = match[2].trim();

  const [existing] = await db.query('SELECT id FROM users WHERE employee_code = ? LIMIT 1', [empCode]);
  if (existing.length) return existing[0].id;

  let deptName = null;
  if (departmentId) {
    const dep = await exports.getDepartment(departmentId);
    if (dep) deptName = dep.name;
  }

  const email = `${empCode.toLowerCase()}@local.com`;
  const [byEmail] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (byEmail.length) return byEmail[0].id;

  const hash = await bcrypt.hash('123456', 10);
  const [ins] = await db.query(
    `INSERT INTO users (employee_code, name, email, password, role, department)
     VALUES (?, ?, ?, ?, 'user', ?)`,
    [empCode, empName, email, hash, deptName]);
  return ins.insertId;
};

exports.maintenanceHistory = async (assetId) =>
  (await db.query(
    'SELECT * FROM maintenances WHERE asset_id = ? ORDER BY maintenance_date DESC, id DESC', [assetId]))[0];

exports.ticketHistory = async (assetId) =>
  (await db.query(
    `SELECT t.id, t.ticket_code, t.title, t.description, t.status, t.created_at, r.name AS reporter_name
     FROM tickets t JOIN users r ON r.id = t.reporter_id
     WHERE t.asset_id = ? ORDER BY t.created_at DESC, t.id DESC`, [assetId]))[0];

// Mã dự kiến để hiện trên form (cần Loại + Phòng ban + Tầng)
exports.previewCode = async ({ category_id, department_id, floor }) => {
  const [cat, dep] = await Promise.all([exports.getCategory(category_id), exports.getDepartment(department_id)]);
  const f = Number(floor);
  if (!cat || !dep || !(f >= 1 && f <= 9)) return null;
  const prefix = prefixOf(cat.code, dep.code, f);
  const [rows] = await db.query('SELECT last_no FROM code_counters WHERE prefix = ?', [prefix]);
  const next = (rows[0] ? rows[0].last_no : 0) + 1;
  return next > MAX_PER_PREFIX ? null : buildAssetCode(prefix, next);
};

// Tạo tài sản + sinh mã tự động trong CÙNG một giao dịch (2 người thêm cùng lúc không trùng mã)
exports.create = async (d) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [[cat]] = await conn.query('SELECT code, default_interval_days FROM categories WHERE id = ?', [d.category_id]);
    const [[dep]] = await conn.query('SELECT code, name FROM departments WHERE id = ?', [d.department_id]);
    const prefix = prefixOf(cat.code, dep.code, d.floor);

    await conn.query(
      `INSERT INTO code_counters (prefix, last_no) VALUES (?, LAST_INSERT_ID(1))
       ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`, [prefix]);
    const [[{ n }]] = await conn.query('SELECT LAST_INSERT_ID() AS n');
    if (n > MAX_PER_PREFIX) throw Object.assign(new Error('FULL'), { code: 'CODE_FULL' });
    const code = buildAssetCode(prefix, n);

    const [r] = await conn.query(
      `INSERT INTO assets (asset_code, name, category_id, serial, purchase_date, warranty_expiry,
         price, department, location, user_id, image, status, maintenance_interval_days)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, 'in_stock', ?)`,
      [code, d.name, d.category_id, d.serial, d.purchase_date, d.warranty_expiry || null,
       d.price, dep.name, `Tầng ${d.floor}`, d.user_id || null, d.image || null,
       cat.default_interval_days || null]);

    await conn.commit();
    return { id: r.insertId, code };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
};

exports.update = (id, d) => db.query(
  `UPDATE assets SET name=?, purchase_date=?, warranty_expiry=?, price=?, status=?, user_id=?,
     image=COALESCE(?, image)
   WHERE id=? AND is_deleted=0`,
  [d.name, d.purchase_date, d.warranty_expiry || null, d.price, d.status, d.user_id || null,
   d.image || null, id]);

exports.updateStatus = (id, status) => db.query(
  `UPDATE assets SET status = ?, user_id = IF(? = 'in_stock', NULL, user_id) WHERE id = ? AND is_deleted = 0`,
  [status, status, id]);

exports.softDelete = (id) => db.query('UPDATE assets SET is_deleted = 1 WHERE id = ?', [id]);
