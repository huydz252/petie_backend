# Petie Backend

Backend dùng kiến trúc phân lớp (Layered Architecture) cho Express + TypeScript. Các URL /api/v1 và định dạng JSON được giữ nguyên để Flutter không phải đổi cách gọi API.

## Cấu trúc

```text
src/
  server.ts       Khởi động HTTP, Socket.io và xử lý dừng tiến trình
  app.ts          Ghép middleware và router Express, không tự mở cổng
  config/         Biến môi trường, CORS, Firebase
  routes/         Tiếp nhận HTTP, kiểm tra schema, chọn status và trả JSON
  schemas/        Zod validation và kiểu dữ liệu đầu vào theo tính năng
  services/       Xử lý nghiệp vụ, quyền sở hữu, S3, token và thông báo
  repositories/   Truy vấn Prisma và các transaction
  realtime/       Xác thực socket, join_room, send_message và phát sự kiện
  shared/         HttpError, async handler, tính khoảng cách và làm mờ vị trí
  scripts/        Các lệnh vận hành, ví dụ kiểm tra S3
  tests/          Kiểm thử API, CORS, vị trí và S3
```

Ví dụ luồng thêm thú cưng:

```text
POST /api/v1/pets
  → authenticate
  → pet.routes.ts kiểm tra petSchema
  → pet.service.ts
  → pet.repository.ts
  → Prisma / PostgreSQL
```

Các tính năng auth, user, pet, post, medical, SOS, chat và media có route riêng. Route chỉ xử lý phần HTTP; service không phụ thuộc Request/Response của Express. Repository là nơi truy cập database. Các thao tác nhiều bảng như like, comment và đổi trạng thái SOS dùng transaction trong repository để giữ dữ liệu nhất quán.

app.ts nhận token service và bộ phát sự kiện để có thể kiểm thử mà không khởi động server thật hoặc gọi AWS/database thật. server.ts là composition root, ghép các thành phần và mở cổng. Socket.io được gắn sau HTTP request handler của Express để tránh hai handler cùng trả response cho request WebSocket.

## Làm việc với code

```bash
npm run dev
npm run build
npm test
npm run format
npm run format:check
npm run s3:check
```

Prettier được cài trong devDependencies và cấu hình trong .prettierrc.json. npm test chạy các kiểm thử không yêu cầu PostgreSQL/AWS hoạt động. Các kiểm thử HTTP dùng repository giả để kiểm tra xác thực, validation, mã trạng thái và JSON. Kiểm tra S3 thật chạy riêng qua s3:check.

## Triển khai

Refactor này thực hiện ở project local. Chỉ cập nhật EC2 sau khi commit/push toàn bộ file mới và các file bị xóa vào Git, pull về máy chủ, cài dependencies rồi build/restart PM2. Đường dẫn start vẫn là dist/server.js. Không thay .env hay migration database.

Script deploy/update-s3-low-memory.sh đã cập nhật sang đường dẫn test mới trong dist/tests/. Cấu hình máy EC2 hiện tại và S3 được mô tả trong deploy/S3.md. Không commit .env hoặc private key.
