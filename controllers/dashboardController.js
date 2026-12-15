const db = require('../config/db');
const Ticket = require('../models/ticketModel');
const Maintenance = require('../models/maintenanceModel');

const LIMIT = 10; // số dòng tối đa mỗi danh sách trên Bảng điều khiển

exports.index = async (req, res) => {
  const me = req.session.user;
  const isStaff = ['admin', 'tech'].includes(me.role); // admin và nhân viên IT thấy toàn bộ
  // Người dùng thường chỉ thấy máy / yêu cầu của mình (giống trang Tài sản)
  const own = isStaff ? '' : ' AND a.user_id = ?';
  const ownP = isStaff ? [] : [me.id];

  const ASSET_SELECT = `SELECT a.id, a.asset_code, a.name, a.status, a.department, a.location,
      c.name AS category_name, u.name AS holder_name
    FROM assets a
    JOIN categories c ON c.id = a.category_id
    LEFT JOIN users u ON u.id = a.user_id`;

  const [[total]]  = await db.query(`SELECT COUNT(*) AS n FROM assets a WHERE a.is_deleted = 0${own}`, ownP);
  const [[broken]] = await db.query(
    `SELECT COUNT(*) AS n FROM assets a WHERE a.status = 'broken' AND a.is_deleted = 0${own}`, ownP);

  // Tổng tài sản: số lượng theo loại / trạng thái + danh sách tài sản
  const [byCategory] = await db.query(
    `SELECT c.id, c.name, COUNT(a.id) AS total
     FROM categories c LEFT JOIN assets a ON a.category_id = c.id AND a.is_deleted = 0${own}
     GROUP BY c.id, c.name ORDER BY c.id`, ownP);
  const [byStatus] = await db.query(
    `SELECT a.status, COUNT(*) AS total FROM assets a WHERE a.is_deleted = 0${own} GROUP BY a.status`, ownP);
  const [assets] = await db.query(
    `${ASSET_SELECT} WHERE a.is_deleted = 0${own} ORDER BY a.asset_code ASC LIMIT ?`, [...ownP, LIMIT]);

  // Đang hỏng
  const [brokenAssets] = await db.query(
    `${ASSET_SELECT} WHERE a.status = 'broken' AND a.is_deleted = 0${own} ORDER BY a.asset_code ASC LIMIT ?`,
    [...ownP, LIMIT]);

  // Sắp bảo trì (7 ngày tới) - module Bảo trì chỉ dành cho admin / nhân viên IT
  let dueSoon = [];
  let dueSoonCount = 0;
  if (isStaff) {
    dueSoon = (await Maintenance.schedule(7)).filter((r) => r.days_left >= 0);
    dueSoonCount = await Maintenance.countDueSoon(7);
  }

  // Yêu cầu chờ tiếp nhận
  const [[pending]] = await db.query(
    `SELECT COUNT(*) AS n FROM tickets WHERE status = 'pending'${isStaff ? '' : ' AND reporter_id = ?'}`,
    isStaff ? [] : [me.id]);
  const pendingTickets = await Ticket.pendingList(LIMIT, isStaff ? null : me.id);
  const latestTickets = await Ticket.latest(5, isStaff ? null : me.id);

  res.render('dashboard', {
    title: 'Bảng điều khiển',
    stats: { total: total.n, broken: broken.n, soon: dueSoonCount, pending: pending.n },
    byCategory, byStatus, assets, brokenAssets,
    dueSoon: dueSoon.slice(0, LIMIT), pendingTickets, latestTickets, isStaff, limit: LIMIT
  });
};