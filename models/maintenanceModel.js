const db = require('../config/db');

// Điều kiện JOIN để chỉ lấy bản ghi bảo trì MỚI NHẤT của mỗi thiết bị.
// Cần vì mỗi lần bảo trì tạo 1 dòng mới; "hạn bảo trì tiếp theo" hiện tại
// của thiết bị chính là next_date của dòng mới nhất.
const LATEST_OF_ASSET = `m.id = (
  SELECT id FROM maintenances
  WHERE asset_id = a.id
  ORDER BY maintenance_date DESC, id DESC
  LIMIT 1)`;

// Lịch sử bảo trì (có lọc theo thiết bị / khoảng ngày)
exports.history = async ({ assetId, from, to } = {}) => {
  const where = [];
  const params = [];
  if (assetId) { where.push('m.asset_id = ?');          params.push(assetId); }
  if (from)    { where.push('m.maintenance_date >= ?'); params.push(from); }
  if (to)      { where.push('m.maintenance_date <= ?'); params.push(to); }

  const [rows] = await db.query(
    `SELECT m.*, a.asset_code, a.name AS asset_name, a.department
     FROM maintenances m
     JOIN assets a ON a.id = m.asset_id AND a.is_deleted = 0
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY m.maintenance_date DESC, m.id DESC`,
    params
  );
  return rows;
};

// Thiết bị đã quá hạn hoặc sắp đến hạn trong `days` ngày tới
exports.schedule = async (days = 30) => {
  const [rows] = await db.query(
    `SELECT a.id AS asset_id, a.asset_code, a.name AS asset_name,
            a.department, a.location,
            m.maintenance_date AS last_date, m.next_date,
            DATEDIFF(m.next_date, CURDATE()) AS days_left
     FROM assets a
     JOIN maintenances m ON ${LATEST_OF_ASSET}
     WHERE m.next_date IS NOT NULL
       AND a.status <> 'disposed' AND a.is_deleted = 0
       AND m.next_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
     ORDER BY m.next_date ASC`,
    [days]
  );
  return rows;
};

// Đếm thiết bị sắp đến hạn (dùng cho thẻ trên dashboard)
exports.countDueSoon = async (days = 7) => {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS n
     FROM assets a
     JOIN maintenances m ON ${LATEST_OF_ASSET}
     WHERE m.next_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
       AND a.status <> 'disposed' AND a.is_deleted = 0`,
    [days]
  );
  return row.n;
};

exports.findById = async (id) => {
  const [rows] = await db.query('SELECT * FROM maintenances WHERE id = ?', [id]);
  return rows[0];
};

exports.getAsset = async (id) => {
  const [rows] = await db.query(
    'SELECT id, asset_code, name, status, maintenance_interval_days FROM assets WHERE id = ? AND is_deleted = 0', [id]);
  return rows[0];
};

exports.assetsForSelect = async () => {
  const [rows] = await db.query(
    `SELECT id, asset_code, name, status, department, location, maintenance_interval_days
     FROM assets WHERE is_deleted = 0 ORDER BY location, department, asset_code`);
  return rows;
};

// Danh sách kỹ thuật viên cho ô chọn: các tài khoản Nhân viên IT (tech) và Quản trị viên (admin)
exports.technicians = async () => {
  const [rows] = await db.query(
    "SELECT id, name FROM users WHERE role IN ('admin', 'tech') ORDER BY name");
  return rows;
};

// Ngày bảo trì sớm nhất / muộn nhất (để dựng danh sách tháng trong bộ lọc)
exports.dateRange = async () => {
  const [[row]] = await db.query(
    'SELECT MIN(maintenance_date) AS first_date, MAX(maintenance_date) AS last_date FROM maintenances');
  return row;
};

// Thêm bản ghi bảo trì; nếu có newAssetStatus thì cập nhật luôn trạng thái thiết bị
// (dùng transaction để 2 thao tác cùng thành công hoặc cùng huỷ)
exports.create = async (d, newAssetStatus) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query(
      `INSERT INTO maintenances
         (asset_id, maintenance_date, next_date, technician, cost, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [d.asset_id, d.maintenance_date, d.next_date, d.technician, d.cost, d.note]
    );
    if (newAssetStatus) {
      await conn.query('UPDATE assets SET status = ? WHERE id = ?', [newAssetStatus, d.asset_id]);
    }
    await conn.commit();
    return r.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

exports.update = async (id, d) => {
  await db.query(
    `UPDATE maintenances
     SET asset_id = ?, maintenance_date = ?, next_date = ?,
         technician = ?, cost = ?, note = ?
     WHERE id = ?`,
    [d.asset_id, d.maintenance_date, d.next_date, d.technician, d.cost, d.note, id]
  );
};

exports.remove = async (id) => {
  await db.query('DELETE FROM maintenances WHERE id = ?', [id]);
};
