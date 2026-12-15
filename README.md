# IT Asset Manager - Quản lý tài sản CNTT

Node.js (Express) + EJS + MySQL + Tailwind. Gồm: **Tài sản**, **Sự cố (ticket)**, **Bảo trì + xuất Excel**.

## Chạy lần đầu
1. Chép `.env.example` thành `.env`, điền `DB_PASSWORD` (mật khẩu MySQL).
2. Mở terminal trong thư mục project:
   ```
   npm install
   npm run setup -- --reset
   npm run dev
   ```
   `--reset` XÓA database `it_asset` cũ rồi tạo lại (bảng + 70 tài sản mẫu + tài khoản demo). Lần sau chỉ cần `npm run dev`.
3. Mở http://localhost:3000

## Tài khoản demo (mật khẩu 123456)
| Email | Vai trò |
|---|---|
| admin@demo.com | Quản trị viên |
| tech@demo.com | Nhân viên IT (tech) |
| user@demo.com | Người dùng (được giao máy PC-KT-201) |

Kỹ thuật viên mẫu (cùng mật khẩu): nva@, tvb@, lmc@, pqd@demo.com. 49 nhân viên mẫu NV101... (email nv101@local.com...) được giao cho các máy tính.

## Phân quyền
| Chức năng | Người dùng | Nhân viên IT | Quản trị viên |
|---|---|---|---|
| Báo sự cố, theo dõi yêu cầu của mình | ✅ | ✅ | ✅ |
| Xem tài sản | chỉ máy của mình | tất cả (chỉ xem) | tất cả |
| Thêm / sửa / xóa / đổi trạng thái / thanh lý tài sản | ❌ | ❌ | ✅ |
| Xem mọi sự cố | ❌ | ✅ | ✅ |
| Tiếp nhận, phân công, đổi ưu tiên, đóng sự cố | ❌ | ❌ | ✅ |
| Hoàn thành sự cố được phân công cho mình | ❌ | ✅ | ✅ |
| Xem, ghi nhận, sửa bảo trì | ❌ | ✅ | ✅ |
| Xuất Excel bảo trì | ❌ | ❌ | ✅ |
| Xóa bản ghi bảo trì | ❌ | ❌ | ✅ |

## Mã tài sản
`Loại-Phòng ban-Tầng+Số máy`. Ví dụ **PC-KT-202** = máy tính (PC), Kế toán (KT), tầng 2, máy số 02.
Loại: PC máy tính, PR máy in, NW thiết bị mạng, SW phần mềm. Mã tự sinh khi thêm tài sản (tối đa 99 máy mỗi loại/phòng ban/tầng).
Tầng: 1 Hành chính, Kinh doanh | 2 Kế toán, Nhân sự | 3 Kỹ thuật (KTH) | 4 Marketing | 5 IT, Ban giám đốc. Thiết bị mạng (IT) đặt ở mọi tầng.

## Cấu trúc
`routes/` đường dẫn → `controllers/` xử lý → `models/` truy vấn MySQL → `views/` giao diện EJS; `middleware/` đăng nhập, phân quyền, kiểm tra dữ liệu, upload ảnh.
Bộ đếm mã tài sản nằm ở bảng `code_counters`; danh mục phòng ban ở bảng `departments`.

## Hạn chế đã biết
Chưa chống CSRF; chưa gửi email nhắc hạn bảo trì; xóa tài sản là xóa mềm (cột `is_deleted`).

## Triển khai lên Render + TiDB Cloud
1. Đẩy mã nguồn lên GitHub (không đẩy `.env` hoặc `node_modules`).
2. Trên Render chọn **New → Web Service**, kết nối repository.
3. Build Command: `npm install`; Start Command: `npm start`; Runtime: Node.
4. Trong **Environment**, khai báo `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` theo thông tin kết nối TiDB Cloud. Với TiDB Cloud Serverless thường dùng cổng `4000`; hãy ưu tiên đúng thông tin ở trang Connect của cluster.
5. Đặt `DB_SSL=true`, `NODE_ENV=production`; tạo `SESSION_SECRET` dài và ngẫu nhiên. Không dùng `localhost`, `root` hoặc mật khẩu MySQL máy cá nhân trên Render.
6. Tạo cấu trúc database bằng cách chạy `npm run setup` một lần từ môi trường có thể kết nối TiDB. **Không chạy `npm run setup -- --reset` trên dữ liệu thật** vì lệnh này xóa database.
7. Sau khi deploy, mở `/health`; kết quả `{ "status": "ok" }` chỉ xác nhận web server đang chạy. Cần kiểm tra thêm đăng nhập và các chức năng truy vấn để xác nhận DB kết nối thành công.

Lưu ý: Render filesystem dạng ephemeral ở gói thông thường; ảnh tải lên thư mục `uploads` có thể mất khi deploy/restart. Nếu cần lưu ảnh lâu dài, chuyển sang object storage.
