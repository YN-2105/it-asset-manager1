// Tạo database + bảng + tài khoản demo bằng 1 lệnh:   npm run setup
// Tạo lại từ đầu (XÓA dữ liệu cũ):                   npm run setup -- --reset
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const { describeDbError } = require('../utils/dbHelp');

const DB = process.env.DB_NAME || 'it_asset';
const reset = process.argv.includes('--reset');

(async () => {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: String(process.env.DB_SSL || '').toLowerCase() === 'true'
        ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
      multipleStatements: true
    });
  } catch (e) {
    console.error('\n[LỖI] ' + describeDbError(e) + '\n');
    process.exit(1);
  }

  try {
    console.log(`Đã kết nối MySQL ${process.env.DB_HOST}:${process.env.DB_PORT || 3306}`);

    if (reset) {
      await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
      console.log(`Đã xóa database "${DB}" cũ.`);
    }

    const [tables] = await conn.query(
      'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ?', [DB]);
    const has = (n) => tables.some((t) => String(t.name).toLowerCase() === n);

    if (!has('users')) {
      const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8').replace(/\bit_asset\b/g, DB);
      await conn.query(sql);
      console.log(`Đã tạo database "${DB}" và các bảng.`);
    } else {
      const [cols] = await conn.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = ? AND table_name = 'tickets' AND column_name IN ('ticket_code', 'impact', 'urgency')", [DB]);
      if (cols.length < 3 || !has('ticket_history') || !has('maintenances') || !has('departments') || !has('code_counters')) {
        console.error('\n[LỖI] ' + describeDbError({ code: 'ER_BAD_FIELD_ERROR' }) + '\n');
        process.exit(1);
      }
      console.log(`Database "${DB}" đã có sẵn bảng, giữ nguyên dữ liệu.`);
    }
  } catch (e) {
    console.error('\n[LỖI] ' + describeDbError(e) + '\n');
    process.exit(1);
  } finally {
    await conn.end();
  }

  // Tạo 2 tài khoản demo (INSERT IGNORE nên chạy lại không bị trùng)
  execFileSync(process.execPath, [path.join(__dirname, 'seed.js')], { stdio: 'inherit' });
  console.log('\nXong. Chạy server bằng:  npm run dev');
})();
