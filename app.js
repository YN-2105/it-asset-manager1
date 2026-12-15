require('dotenv').config();
const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const path = require('path');
const { requireLogin } = require('./middleware/auth');

const app = express();

// Render chạy sau reverse proxy; cần trust proxy để cookie secure hoạt động đúng.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'local-development-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 8,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  } // 8 giờ
}));
app.use(flash());
app.locals.ticketUi = require('./utils/ticketUi'); // nhãn/màu Ticket cho mọi view
const { STATUS, TRANSITIONS } = require('./config/constants');
app.locals.STATUS = STATUS;           // nhãn/màu trạng thái tài sản
app.locals.TRANSITIONS = TRANSITIONS; // luật chuyển trạng thái tài sản
app.locals.fmtDate = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
app.locals.fmtMoney = (n) => Number(n || 0).toLocaleString('vi-VN') + ' ₫';

// Biến dùng chung cho mọi view
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.currentPath = req.path;
  next();
});

// Số ticket chờ xử lý hiện trên navbar (admin và nhân viên IT)
app.use(async (req, res, next) => {
  res.locals.pendingTickets = 0;
  if (req.session.user && ['admin', 'tech'].includes(req.session.user.role)) {
    res.locals.pendingTickets = await require('./models/ticketModel').countPending();
  }
  next();
});

app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.get('/', (req, res) => res.redirect('/dashboard'));
app.use('/', require('./routes/auth'));
app.use('/dashboard', requireLogin, require('./routes/dashboard'));
app.use('/assets', requireLogin, require('./routes/assets'));
app.use('/tickets', requireLogin, require('./routes/tickets'));
app.use('/maintenance', requireLogin, require('./routes/maintenance'));

app.use((req, res) => res.status(404).send('Không tìm thấy trang'));

// Báo lỗi dễ hiểu (đặc biệt lỗi kết nối MySQL) thay vì in nguyên stack trace
app.use((err, req, res, next) => {
  console.error(err);
  const msg = require('./utils/dbHelp').describeDbError(err)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;');
  res.status(500).send(`<pre style="font:14px/1.6 monospace;padding:24px;white-space:pre-wrap">Có lỗi xảy ra.\n\n${msg}</pre>`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`Server chạy tại http://localhost:${PORT}`);
  // Kiểm tra DB ngay khi khởi động để báo lỗi sớm, rõ nguyên nhân
  try {
    const db = require('./config/db');
    await db.query('SELECT 1 FROM users LIMIT 1');
    await db.query('SELECT ticket_code, impact, urgency FROM tickets LIMIT 1');
    await db.query('SELECT asset_id, next_date FROM maintenances LIMIT 1');
    console.log(`Đã kết nối MySQL (${process.env.DB_HOST}:${process.env.DB_PORT || 3306}, database "${process.env.DB_NAME}")`);
  } catch (e) {
    console.error('\n[LỖI DATABASE] ' + require('./utils/dbHelp').describeDbError(e) + '\n');
  }
});