// Trạng thái tài sản (nhãn + màu) dùng chung cho mọi trang
const STATUS = {
  in_stock:  { label: 'Lưu kho',      badge: 'bg-gray-100 text-gray-700' },
  in_use:    { label: 'Đang sử dụng', badge: 'bg-green-100 text-green-800' },
  broken:    { label: 'Hỏng',         badge: 'bg-red-100 text-red-800' },
  repairing: { label: 'Đang sửa',     badge: 'bg-yellow-100 text-yellow-800' },
  disposed:  { label: 'Thanh lý',     badge: 'bg-gray-900 text-white', strike: true }
};

// Trạng thái nào được phép chuyển sang trạng thái nào
const TRANSITIONS = {
  in_stock:  ['in_use', 'broken', 'repairing'],
  in_use:    ['in_stock', 'broken', 'repairing', 'disposed'],
  broken:    ['repairing', 'disposed'],
  repairing: ['in_use', 'in_stock', 'broken', 'disposed'],
  disposed:  []
};

const FLOORS = [1, 2, 3, 4, 5]; // toà nhà giả lập 5 tầng

const todayStr = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

module.exports = { STATUS, TRANSITIONS, FLOORS, todayStr };
