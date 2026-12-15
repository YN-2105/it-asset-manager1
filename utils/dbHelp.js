// Giải thích lỗi MySQL bằng tiếng Việt, kèm cách sửa
exports.describeDbError = (e) => {
  const where = `${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 3306}, user "${process.env.DB_USER}"`;
  switch (e.code) {
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL từ chối đăng nhập (${where}).\n` +
        '  -> DB_PASSWORD trong file .env chưa khớp mật khẩu thật của tài khoản này trong MySQL.\n' +
        '  -> Cách sửa: mở MySQL Workbench, chạy:\n' +
        "       ALTER USER 'root'@'localhost' IDENTIFIED BY 'MẬT_KHẨU_MỚI'; FLUSH PRIVILEGES;\n" +
        '     rồi ghi đúng MẬT_KHẨU_MỚI vào DB_PASSWORD trong .env và chạy lại.';
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
      return `Không kết nối được tới MySQL (${where}).\n` +
        '  -> Kiểm tra MySQL đã chạy chưa, và DB_PORT trong .env có đúng cổng MySQL không (Workbench hiện cổng ở góc trên).';
    case 'ENOTFOUND':
      return `Không tìm thấy máy chủ MySQL "${process.env.DB_HOST}". Kiểm tra DB_HOST trong .env (thường là localhost).`;
    case 'ER_BAD_DB_ERROR':
      return `Chưa có database "${process.env.DB_NAME}". Chạy:  npm run setup`;
    case 'ER_NO_SUCH_TABLE':
      return 'Database chưa có bảng. Chạy:  npm run setup';
    case 'ER_BAD_FIELD_ERROR':
      return 'Database đang dùng cấu trúc cũ (thiếu cột của module Sự cố hoặc Bảo trì).\n' +
        '  -> Chạy:  npm run setup -- --reset   (XÓA và tạo lại toàn bộ dữ liệu)';
    default:
      return `${e.code || 'Lỗi'}: ${e.message}`;
  }
};
