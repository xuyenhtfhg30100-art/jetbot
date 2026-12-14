export interface RobotCodeSample {
  id: string;
  label: string;
  description: string;
  code: string;
  sourceUrl?: string;
}

export const ROBOT_CODE_SAMPLES: RobotCodeSample[] = [
  {
    id: 'square',
    label: 'Hình vuông',
    description: 'Tiến thẳng và rẽ trái 90° lặp lại 4 cạnh khép kín.',
    code: `// Điều khiển JetBot chạy theo quỹ đạo hình vuông
log('Bắt đầu tuần tra hình vuông...');

for (let i = 1; i <= 4; i++) {
  log('Cạnh số ' + i + ': Tiến thẳng 8m');
  await robot.moveDistance(8, 0.65);

  log('Rẽ trái 90°');
  await robot.turnAngle(90, 0.65);
}

robot.stop();
log('Hoàn thành quỹ đạo hình vuông!');`,
  },
  {
    id: 'figure8',
    label: 'Chạy số 8',
    description: 'Điều khiển vi sai 2 bánh trái/phải vẽ đường cong số 8.',
    code: `// Điều khiển tốc độ từng bánh (vi sai trái / phải)
log('Chạy vòng cung phải...');
robot.setMotors(0.85, 0.35);
await sleep(2.8);

log('Chuyển sang vòng cung trái + tăng tốc!');
robot.boost(true);
robot.setMotors(0.35, 0.85);
await sleep(2.8);

robot.boost(false);
robot.stop();
log('Đã hoàn tất đường chạy số 8.');`,
  },
  {
    id: 'patrol',
    label: 'Thăm 4 trụ',
    description: 'Tự động dẫn đường tới 4 trụ công nghệ (né bẫy giữa sân) và quét LIDAR.',
    code: `// Tự động dẫn đường tới 4 trụ công nghệ bằng goTo(x, z)
const waypoints = [
  { name: 'Agentic AI', x: 10, z: -42 },
  { name: 'Quantum', x: 52, z: 0 },
  { name: 'Robotics', x: 0, z: 52 },
  { name: 'Fusion', x: -52, z: 0 },
];

for (const wp of waypoints) {
  log('Đang đi tới trụ ' + wp.name + '...');
  await robot.goTo(wp.x, wp.z, 0.8);
  robot.scan();
  await sleep(0.7);
}

log('Quay về tâm sân (0, 0)...');
await robot.goTo(0, 0, 0.75);
robot.stop();
log('Hoàn tất tuần tra cả 4 trụ!');`,
  },
  {
    id: 'radar_guard',
    label: 'Tránh biên',
    description: 'Đọc tọa độ liên tục và tự quay đầu khi gần ranh giới sân.',
    code: `// Vòng lặp đọc cảm biến vị trí trong 12 giây
const start = Date.now();
log('Kích hoạt chế độ tuần tra tự tránh biên...');

while (Date.now() - start < 12000) {
  const s = robot.getState();
  const distFromCenter = Math.hypot(s.x, s.z);

  if (distFromCenter > 30) {
    log('Gần biên (' + Math.round(distFromCenter) + 'm) -> Quay đầu!');
    robot.stop();
    await robot.turnAngle(135, 0.75);
  } else {
    robot.forward(0.7);
  }

  await sleep(0.15);
}

robot.stop();
log('Kết thúc phiên tự lái.');`,
  },
  {
    id: 'mission_5_zones',
    label: 'Nhiệm vụ 5 khu',
    description: 'Chạy qua 5 khu vực: Start → Navigation → Obstacle Zone → Mission Point → Finish.',
    code: `// Lộ trình tự hành qua 5 khu vực nhiệm vụ
log('🟢 START: Khởi hành từ bãi đỗ (0, 0)...');
await robot.goTo(0, -10, 0.75);

log('🔵 NAVIGATION: Di chuyển bám tuyến đường dẫn...');
await robot.goTo(16, -46, 0.8);
await robot.goTo(38, -54, 0.8);
await robot.goTo(72, -26, 0.75);

log('🔴 OBSTACLE ZONE: Luồn lách né các khối vuông đỏ...');
await robot.goTo(79, -18, 0.65);
await robot.goTo(72, -6, 0.65);
await robot.goTo(82, 4, 0.65);
await robot.goTo(73, 15, 0.65);
await robot.goTo(72, 30, 0.7);

log('🟡 MISSION POINT: Tiến tới điểm nhiệm vụ & quét LIDAR...');
await robot.goTo(36, 62, 0.75);
robot.scan();
await sleep(1.0);

log('🟢 FINISH: Quay về điểm xuất phát (0, 0)...');
await robot.goTo(0, 42, 0.8);
await robot.goTo(0, 0, 0.75);
robot.stop();
log('✅ Hoàn thành toàn bộ 5 khu vực!');`,
  },
  {
    id: 'apriltag_py',
    label: 'apriltag_jetbot.py',
    description: 'Chạy trực tiếp module apriltag_jetbot.py (TAG 0 → 1 → 2 → 3).',
    sourceUrl: '/assets/aistudio/apriltag_jetbot__1__5f745ea1.py',
    code: `# apriltag_jetbot.py — Khởi chạy mê cung 4 trạm AprilTag
from apriltag_jetbot import *

print_apriltag_table()
run_all("maze")
`,
  },
];
