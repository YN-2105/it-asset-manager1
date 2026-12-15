CREATE DATABASE IF NOT EXISTS it_asset CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE it_asset;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_code VARCHAR(20) NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  role ENUM('admin','tech','user') NOT NULL DEFAULT 'user',
  department VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  code VARCHAR(5) NOT NULL UNIQUE,          -- PC, PR, NW, SW: đứng đầu mã tài sản
  default_interval_days INT NULL            -- chu kỳ bảo trì mặc định (ngày)
);

-- Phòng ban: viết tắt dùng trong mã tài sản; floor = tầng mặc định của phòng ban
CREATE TABLE departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  code VARCHAR(5) NOT NULL UNIQUE,
  floor TINYINT NOT NULL
);

-- Bộ đếm số máy theo (Loại-Phòng ban-Tầng), ví dụ prefix 'PC-KT-2' đã tới máy số 06
CREATE TABLE code_counters (
  prefix VARCHAR(40) PRIMARY KEY,
  last_no INT NOT NULL DEFAULT 0
);

CREATE TABLE assets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  asset_code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  category_id INT NOT NULL,
  serial VARCHAR(100),
  purchase_date DATE,
  warranty_expiry DATE NULL,
  price DECIMAL(12,0) DEFAULT 0,
  status ENUM('in_stock','in_use','repairing','broken','disposed') NOT NULL DEFAULT 'in_use',
  department VARCHAR(100),
  location VARCHAR(100),
  user_id INT NULL,
  image VARCHAR(255),
  maintenance_interval_days INT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,   -- xóa mềm
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_assets_serial (serial),
  FOREIGN KEY (category_id) REFERENCES categories(id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE maintenances (
  id INT AUTO_INCREMENT PRIMARY KEY,
  asset_id INT NOT NULL,
  maintenance_date DATE NOT NULL,
  next_date DATE NULL,
  technician VARCHAR(100),
  cost DECIMAL(12,0) DEFAULT 0,
  note TEXT,
  INDEX idx_maint_asset_date (asset_id, maintenance_date),
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
);

CREATE TABLE tickets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_code VARCHAR(20) NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  asset_id INT NULL,
  reporter_id INT NOT NULL,
  assigned_to INT NULL,
  status ENUM('pending','processing','resolved','closed','cancelled') NOT NULL DEFAULT 'pending',
  priority ENUM('urgent','high','medium','low') NOT NULL DEFAULT 'medium',
  impact ENUM('individual','group','company') NULL,
  urgency ENUM('blocked','degraded','minor') NULL,
  sla_deadline DATETIME NULL,
  resolution TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP NULL,
  INDEX idx_tickets_status (status),
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE SET NULL,
  FOREIGN KEY (reporter_id) REFERENCES users(id),
  FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE ticket_comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  user_id INT NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE ticket_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  user_id INT NOT NULL,
  action VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE software_licenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  software_name VARCHAR(150) NOT NULL,
  license_key VARCHAR(255),
  expiry_date DATE,
  asset_id INT NULL,
  FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE SET NULL
);

INSERT INTO categories (name, code, default_interval_days) VALUES
  ('Máy tính','PC',180), ('Máy in','PR',90), ('Thiết bị mạng','NW',365), ('Phần mềm','SW',NULL);

INSERT INTO departments (name, code, floor) VALUES
  ('Hành chính','HC',1), ('Kinh doanh','KD',1),
  ('Kế toán','KT',2), ('Nhân sự','NS',2),
  ('Kỹ thuật','KTH',3), ('Marketing','MKT',4),
  ('IT','IT',5), ('Ban giám đốc','BGD',5);

-- Tài sản mẫu: toà nhà 5 tầng, 8 phòng ban, mỗi phòng 7 máy tính (56 máy tính) + 8 máy in + 5 switch + Office 365 = 70 tài sản.
-- Mã = Loại-Phòng ban-Tầng+Số máy. Ví dụ PC-KT-202 = máy tính, Kế toán, tầng 2, máy số 02.
INSERT INTO assets (asset_code, name, category_id, serial, purchase_date, price, status, department, location, maintenance_interval_days) VALUES
('PC-HC-101','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-101','2023-01-15',14500000,'in_use','Hành chính','Tầng 1',180),
('PC-HC-102','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-102','2023-02-21',13200000,'in_use','Hành chính','Tầng 1',180),
('PC-HC-103','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-103','2023-03-30',14500000,'in_use','Hành chính','Tầng 1',180),
('PC-HC-104','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-104','2023-05-06',13200000,'repairing','Hành chính','Tầng 1',180),
('PC-HC-105','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-105','2023-06-12',14500000,'in_use','Hành chính','Tầng 1',180),
('PC-HC-106','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-106','2023-07-19',13200000,'in_use','Hành chính','Tầng 1',180),
('PC-HC-107','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-HC-107','2023-08-25',14500000,'in_use','Hành chính','Tầng 1',180),
('PC-KD-101','Lenovo ThinkCentre M70',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-101','2023-10-01',12800000,'repairing','Kinh doanh','Tầng 1',180),
('PC-KD-102','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-102','2023-11-07',13200000,'in_use','Kinh doanh','Tầng 1',180),
('PC-KD-103','Dell Vostro 3888',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-103','2023-12-14',11500000,'in_use','Kinh doanh','Tầng 1',180),
('PC-KD-104','Lenovo ThinkCentre M70',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-104','2024-01-20',12800000,'in_use','Kinh doanh','Tầng 1',180),
('PC-KD-105','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-105','2024-02-26',13200000,'repairing','Kinh doanh','Tầng 1',180),
('PC-KD-106','Dell Vostro 3888',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-106','2024-04-03',11500000,'in_use','Kinh doanh','Tầng 1',180),
('PC-KD-107','Lenovo ThinkCentre M70',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KD-107','2024-05-10',12800000,'in_use','Kinh doanh','Tầng 1',180),
('PC-KT-201','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-201','2024-06-16',14500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-202','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-202','2024-07-23',18500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-203','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-203','2024-08-29',14500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-204','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-204','2024-10-05',18500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-205','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-205','2024-11-11',14500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-206','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-206','2024-12-18',18500000,'in_use','Kế toán','Tầng 2',180),
('PC-KT-207','Dell OptiPlex 3080',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KT-207','2025-01-24',14500000,'in_use','Kế toán','Tầng 2',180),
('PC-NS-201','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-201','2025-03-02',13200000,'broken','Nhân sự','Tầng 2',180),
('PC-NS-202','Dell Vostro 3888',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-202','2025-04-08',11500000,'in_use','Nhân sự','Tầng 2',180),
('PC-NS-203','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-203','2025-05-15',13200000,'in_use','Nhân sự','Tầng 2',180),
('PC-NS-204','Dell Vostro 3888',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-204','2025-06-21',11500000,'in_use','Nhân sự','Tầng 2',180),
('PC-NS-205','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-205','2025-07-28',13200000,'in_use','Nhân sự','Tầng 2',180),
('PC-NS-206','Dell Vostro 3888',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-206','2025-09-03',11500000,'in_use','Nhân sự','Tầng 2',180),
('PC-NS-207','HP ProDesk 400 G7',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-NS-207','2025-10-10',13200000,'in_use','Nhân sự','Tầng 2',180),
('PC-KTH-301','Dell Precision 3650',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-301','2023-02-20',28500000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-KTH-302','HP Z2 Tower G9',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-302','2023-03-29',31000000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-KTH-303','Dell Precision 3650',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-303','2023-05-05',28500000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-KTH-304','HP Z2 Tower G9',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-304','2023-06-11',31000000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-KTH-305','Dell Precision 3650',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-305','2023-07-18',28500000,'broken','Kỹ thuật','Tầng 3',180),
('PC-KTH-306','HP Z2 Tower G9',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-306','2023-08-24',31000000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-KTH-307','Dell Precision 3650',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-KTH-307','2023-09-30',28500000,'in_use','Kỹ thuật','Tầng 3',180),
('PC-MKT-401','Asus ExpertCenter D500',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-401','2023-11-06',12000000,'in_use','Marketing','Tầng 4',180),
('PC-MKT-402','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-402','2023-12-13',21000000,'in_use','Marketing','Tầng 4',180),
('PC-MKT-403','Asus ExpertCenter D500',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-403','2024-01-19',12000000,'in_use','Marketing','Tầng 4',180),
('PC-MKT-404','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-404','2024-02-25',21000000,'broken','Marketing','Tầng 4',180),
('PC-MKT-405','Asus ExpertCenter D500',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-405','2024-04-02',12000000,'in_use','Marketing','Tầng 4',180),
('PC-MKT-406','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-406','2024-05-09',21000000,'in_use','Marketing','Tầng 4',180),
('PC-MKT-407','Asus ExpertCenter D500',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-MKT-407','2024-06-15',12000000,'in_use','Marketing','Tầng 4',180),
('PC-IT-501','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-501','2024-07-22',21000000,'in_use','IT','Tầng 5',180),
('PC-IT-502','Lenovo ThinkCentre M90',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-502','2024-08-28',19500000,'in_use','IT','Tầng 5',180),
('PC-IT-503','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-503','2024-10-04',21000000,'in_use','IT','Tầng 5',180),
('PC-IT-504','Lenovo ThinkCentre M90',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-504','2024-11-10',19500000,'in_use','IT','Tầng 5',180),
('PC-IT-505','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-505','2024-12-17',21000000,'in_use','IT','Tầng 5',180),
('PC-IT-506','Lenovo ThinkCentre M90',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-506','2025-01-23',19500000,'in_use','IT','Tầng 5',180),
('PC-IT-507','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-IT-507','2025-03-01',21000000,'in_use','IT','Tầng 5',180),
('PC-BGD-501','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-501','2025-04-07',21000000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-502','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-502','2025-05-14',18500000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-503','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-503','2025-06-20',21000000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-504','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-504','2025-07-27',18500000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-505','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-505','2025-09-02',21000000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-506','HP EliteDesk 800 G6',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-506','2025-10-09',18500000,'in_use','Ban giám đốc','Tầng 5',180),
('PC-BGD-507','Dell OptiPlex 7090',(SELECT id FROM categories WHERE name='Máy tính'),'SN-PC-BGD-507','2023-02-19',21000000,'in_use','Ban giám đốc','Tầng 5',180),
('PR-HC-101','Canon LBP 2900',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-HC-101','2023-06-01',4500000,'in_use','Hành chính','Tầng 1',90),
('PR-KD-101','Brother HL-L2321D',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-KD-101','2023-08-11',3200000,'in_use','Kinh doanh','Tầng 1',90),
('PR-KT-201','HP LaserJet M404',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-KT-201','2023-10-21',7800000,'in_use','Kế toán','Tầng 2',90),
('PR-NS-201','Canon LBP 6030',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-NS-201','2023-12-31',5200000,'in_use','Nhân sự','Tầng 2',90),
('PR-KTH-301','HP LaserJet Pro M428',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-KTH-301','2024-03-11',9800000,'in_use','Kỹ thuật','Tầng 3',90),
('PR-MKT-401','Epson L3250',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-MKT-401','2024-05-21',5600000,'in_use','Marketing','Tầng 4',90),
('PR-IT-501','Brother DCP-L2540DW',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-IT-501','2024-07-31',6100000,'in_use','IT','Tầng 5',90),
('PR-BGD-501','HP Color LaserJet M454',(SELECT id FROM categories WHERE name='Máy in'),'SN-PR-BGD-501','2024-10-10',14500000,'in_use','Ban giám đốc','Tầng 5',90),
('NW-IT-101','Switch Cisco CBS250 24 port',(SELECT id FROM categories WHERE name='Thiết bị mạng'),'SN-NW-IT-101','2022-09-01',9500000,'in_use','IT','Tầng 1',365),
('NW-IT-201','Switch Cisco CBS250 24 port',(SELECT id FROM categories WHERE name='Thiết bị mạng'),'SN-NW-IT-201','2022-09-01',9500000,'in_use','IT','Tầng 2',365),
('NW-IT-301','Switch Cisco CBS250 24 port',(SELECT id FROM categories WHERE name='Thiết bị mạng'),'SN-NW-IT-301','2022-09-01',9500000,'in_use','IT','Tầng 3',365),
('NW-IT-401','Switch Cisco CBS250 24 port',(SELECT id FROM categories WHERE name='Thiết bị mạng'),'SN-NW-IT-401','2022-09-01',9500000,'in_use','IT','Tầng 4',365),
('NW-IT-501','Switch Cisco CBS250 24 port',(SELECT id FROM categories WHERE name='Thiết bị mạng'),'SN-NW-IT-501','2022-09-01',9500000,'in_use','IT','Tầng 5',365),
('SW-IT-501','Microsoft Office 365',(SELECT id FROM categories WHERE name='Phần mềm'),NULL,'2024-02-01',3200000,'in_use','IT','Tầng 5',NULL);

-- Khởi tạo bộ đếm mã từ các tài sản mẫu: PC-KT-206 -> prefix 'PC-KT-2', số máy 06
INSERT INTO code_counters (prefix, last_no)
SELECT LEFT(asset_code, CHAR_LENGTH(asset_code) - 2), MAX(CAST(RIGHT(asset_code, 2) AS UNSIGNED))
FROM assets GROUP BY LEFT(asset_code, CHAR_LENGTH(asset_code) - 2);

-- Bản ghi bảo trì mẫu (rải qua nhiều tuần, nhiều tháng để thử bộ lọc và xuất Excel)
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-06-18', '2026-12-15', 'Nguyễn Văn A', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-KT-201';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-15', '2026-12-14', 'Nguyễn Văn A', 250000, 'Vệ sinh trục cuốn giấy' FROM assets WHERE asset_code = 'PR-HC-101';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-07-06', '2027-01-02', 'Nguyễn Văn A', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-KTH-301';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-07-13', '2027-01-09', 'Trần Văn B', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-KTH-302';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-06-29', '2026-12-26', 'Lê Minh Châu', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-BGD-501';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-06-22', '2026-12-19', 'Phạm Quốc Dũng', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-IT-501';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-14', '2026-12-13', 'Nguyễn Văn A', 250000, 'Thay mực, vệ sinh trục cuốn giấy' FROM assets WHERE asset_code = 'PR-KD-101';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-08', '2026-12-07', 'Trần Văn B', 250000, 'Thay mực, vệ sinh trục cuốn giấy' FROM assets WHERE asset_code = 'PR-KTH-301';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-21', '2026-12-20', 'Lê Minh Châu', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PR-NS-201';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-05', '2027-10-05', 'Phạm Quốc Dũng', 0, 'Kiểm tra firmware, sao lưu cấu hình' FROM assets WHERE asset_code = 'NW-IT-301';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-02', '2027-03-01', 'Nguyễn Văn A', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-HC-101';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-16', '2027-03-15', 'Trần Văn B', 0, 'Cài lại Windows, cập nhật driver' FROM assets WHERE asset_code = 'PC-KD-102';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-23', '2027-03-22', 'Lê Minh Châu', 650000, 'Nâng cấp RAM 8GB lên 16GB' FROM assets WHERE asset_code = 'PC-KD-103';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-09-30', '2027-03-29', 'Phạm Quốc Dũng', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-NS-202';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-07', '2027-04-05', 'Nguyễn Văn A', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-KT-202';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-14', '2027-04-12', 'Trần Văn B', 850000, 'Thay ổ cứng SSD 256GB' FROM assets WHERE asset_code = 'PC-KT-203';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-14', '2027-04-12', 'Lê Minh Châu', 0, 'Cài lại Windows, cập nhật driver' FROM assets WHERE asset_code = 'PC-MKT-401';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-21', '2027-04-19', 'Phạm Quốc Dũng', 480000, 'Thay nguồn máy' FROM assets WHERE asset_code = 'PC-KTH-303';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-10-28', '2027-04-26', 'Nguyễn Văn A', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-KTH-304';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-04', '2027-05-03', 'Trần Văn B', 220000, 'Thay bàn phím và chuột' FROM assets WHERE asset_code = 'PC-KD-104';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-04', '2027-05-03', 'Lê Minh Châu', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-HC-103';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-11', '2027-05-10', 'Phạm Quốc Dũng', 0, 'Cài lại Windows, cập nhật driver' FROM assets WHERE asset_code = 'PC-KT-204';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-11', '2027-05-10', 'Nguyễn Văn A', 650000, 'Nâng cấp RAM 8GB lên 16GB' FROM assets WHERE asset_code = 'PC-MKT-402';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-18', '2027-05-17', 'Trần Văn B', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-BGD-502';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-18', '2027-05-17', 'Lê Minh Châu', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-IT-502';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-25', '2027-02-23', 'Phạm Quốc Dũng', 250000, 'Thay mực, vệ sinh trục cuốn giấy' FROM assets WHERE asset_code = 'PR-MKT-401';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-11-25', '2027-05-24', 'Nguyễn Văn A', 480000, 'Thay nguồn, máy vẫn chưa khởi động được' FROM assets WHERE asset_code = 'PC-KTH-305';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-02', '2027-05-31', 'Trần Văn B', 1200000, 'Thay mainboard, đang chờ linh kiện' FROM assets WHERE asset_code = 'PC-KD-105';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-03', '2027-06-01', 'Lê Minh Châu', 0, 'Kiểm tra định kỳ, không phát hiện lỗi' FROM assets WHERE asset_code = 'PC-NS-203';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-08', '2027-06-06', 'Phạm Quốc Dũng', 850000, 'Thay ổ cứng SSD 256GB' FROM assets WHERE asset_code = 'PC-KT-205';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-09', '2027-06-07', 'Nguyễn Văn A', 320000, 'Thay quạt tản nhiệt, đang theo dõi' FROM assets WHERE asset_code = 'PC-HC-104';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-10', '2027-03-10', 'Trần Văn B', 250000, 'Thay mực, vệ sinh trục cuốn giấy' FROM assets WHERE asset_code = 'PR-IT-501';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-11', '2027-06-09', 'Lê Minh Châu', 0, 'Cài lại Windows, cập nhật driver' FROM assets WHERE asset_code = 'PC-KTH-306';
INSERT INTO maintenances (asset_id, maintenance_date, next_date, technician, cost, note)
SELECT id, '2026-12-13', '2027-06-11', 'Lê Hoàng Nam', 150000, 'Vệ sinh máy, thay keo tản nhiệt' FROM assets WHERE asset_code = 'PC-IT-503';
