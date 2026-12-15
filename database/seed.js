require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../config/db');

// Tài khoản demo (mật khẩu: 123456)
//  - admin: quản trị: thêm/sửa/xoá tài sản, tiếp nhận + phân công sự cố, đóng sự cố, xuất Excel, xoá bản ghi bảo trì
//  - tech : nhân viên IT: xem tài sản, làm bảo trì (xem, ghi nhận, sửa), xem sự cố và HOÀN THÀNH sự cố được phân công cho mình
//  - user : người dùng: báo sự cố, theo dõi yêu cầu và xem máy được giao cho mình
// [họ tên, email, vai trò, phòng ban, mã nhân viên]
const ACCOUNTS = [
  ['Trần Minh Khôi',  'admin@demo.com', 'admin', 'IT',      'NV001'],
  ['Phạm Quốc Bảo',   'tech2@demo.com', 'admin', 'IT',      'NV002'],
  ['Lê Hoàng Nam',    'tech@demo.com',  'tech',  'IT',      'NV003'],
  ['Nguyễn Thị Lan',  'user@demo.com',  'user',  'Kế toán', 'NV004'],
  // Kỹ thuật viên mẫu: tên khớp với các bản ghi bảo trì mẫu, hiện trong ô chọn "Kỹ thuật viên"
  ['Nguyễn Văn A',    'nva@demo.com',   'tech',  'IT',      'NV005'],
  ['Trần Văn B',      'tvb@demo.com',   'tech',  'IT',      'NV006'],
  ['Lê Minh Châu',    'lmc@demo.com',   'tech',  'IT',      'NV007'],
  ['Phạm Quốc Dũng',  'pqd@demo.com',   'tech',  'IT',      'NV008']
];

// Tên để tạo nhân viên mẫu (mỗi máy tính đang sử dụng cần một người sử dụng)
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ'];
const DEM = ['Văn', 'Thị', 'Minh', 'Quốc', 'Thanh', 'Ngọc', 'Hữu', 'Thu', 'Anh', 'Bảo'];
const TEN = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Hiếu', 'Khoa', 'Linh', 'Mai', 'Nam', 'Oanh',
  'Phúc', 'Quân', 'Sơn', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến'];

(async () => {
  const hash = await bcrypt.hash('123456', 10);
  // Chạy lại nhiều lần được: email đã có thì cập nhật tên, phòng ban, vai trò, mã nhân viên
  await db.query(
    `INSERT INTO users (name, email, password, role, department, employee_code) VALUES ?
     ON DUPLICATE KEY UPDATE name = VALUES(name), department = VALUES(department),
       role = VALUES(role), employee_code = VALUES(employee_code)`,
    [ACCOUNTS.map(([name, email, role, dept, code]) => [name, email, hash, role, dept, code])]
  );
  console.log('Đã tạo/cập nhật tài khoản (mật khẩu: 123456):');
  ACCOUNTS.forEach(([name, email, role, dept, code]) =>
    console.log(`  ${email.padEnd(16)} - ${code} ${name} (${role}, ${dept})`));

  // Máy của user@demo.com
  await db.query(
    `UPDATE assets SET user_id = (SELECT id FROM users WHERE email = 'user@demo.com')
     WHERE asset_code = 'PC-KT-201' AND user_id IS NULL`);

  // Giao máy tính đang sử dụng chưa có người cho nhân viên mẫu (cùng phòng ban)
  const [pcs] = await db.query(
    `SELECT a.id, a.department FROM assets a JOIN categories c ON c.id = a.category_id
     WHERE c.code = 'PC' AND a.status = 'in_use' AND a.user_id IS NULL AND a.is_deleted = 0 ORDER BY a.id`);
  let n = 0;
  for (const pc of pcs) {
    const i = n++;
    const code = 'NV' + String(100 + i + 1);
    const name = `${HO[i % HO.length]} ${DEM[(i * 3) % DEM.length]} ${TEN[(i * 7) % TEN.length]}`;
    await db.query(
      `INSERT IGNORE INTO users (name, email, password, role, department, employee_code) VALUES (?,?,?,?,?,?)`,
      [name, `${code.toLowerCase()}@local.com`, hash, 'user', pc.department, code]);
    await db.query(
      'UPDATE assets SET user_id = (SELECT id FROM users WHERE employee_code = ?) WHERE id = ?', [code, pc.id]);
  }
  if (n) console.log(`Đã tạo ${n} nhân viên mẫu (NV101...) và giao cho các máy tính đang sử dụng.`);
  process.exit();
})();
