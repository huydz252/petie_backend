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
  tests/          Kiểm thử API, CORS, vị trí, S3 và Socket.IO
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

Prettier được cài trong devDependencies và cấu hình trong .prettierrc.json. `npm test` không yêu cầu PostgreSQL/AWS hoạt động: kiểm thử HTTP giả lập repository, còn kiểm thử Socket.IO mở kết nối WebSocket trên máy chạy test. Kiểm tra S3 thật chạy riêng qua `npm run s3:check`.

## API cho giao diện

Các route dưới đây dùng tiền tố `/api/v1` và yêu cầu access token:

| Route | Kết quả chính |
| --- | --- |
| `GET /posts?page=1&limit=10` | `items`, `page`, `total`; mỗi bài có tối đa 30 bình luận gần nhất |
| `GET /posts/:postId/comments?limit=30&cursor=...` | `items`, `nextCursor`, `likeCount`, `likedByMe` |
| `POST /posts/:postId/like` | `liked`, `likeCount` sau khi lưu |
| `GET /posts/saved` | Mảng ID bài viết đã lưu của tài khoản hiện tại |
| `PUT /posts/:postId/save` và `DELETE /posts/:postId/save` | Lưu hoặc bỏ lưu bài viết theo tài khoản |
| `PATCH /posts/:postId` | Sửa `caption`, `mediaUrls` và/hoặc `petIds` của bài viết mình tạo |
| `GET /users/:id/profile` | Thông tin công khai và các bài viết/thú cưng đầu tiên |
| `GET /users/:id/posts?page=1&limit=20` | `items`, `page`, `total` để xem tiếp bài viết trên hồ sơ |
| `GET /users/:id/pets?page=1&limit=20` | `items`, `page`, `total` để xem tiếp thú cưng trên hồ sơ |
| `GET /search?q=...&page=1&limit=12` | `users`, `posts`, `page`, `hasMoreUsers`, `hasMorePosts` |
| `GET /chat/rooms` | Danh sách phòng chat có `lastMessage`, `lastMessageAt`, `unreadCount` |
| `GET /chat/rooms/:roomId/messages/page?limit=50&cursor=...` | `items`, `nextCursor` |
| `PUT /chat/rooms/:roomId/read` | Đánh dấu phòng đã đọc; trả về `readAt` |
| `PATCH /medical/:id` | Sửa một hoặc nhiều trường của hồ sơ y tế thuộc thú cưng của mình |
| `DELETE /medical/:id` | Xóa hồ sơ y tế thuộc thú cưng của mình; trả về `{ "ok": true }` |
| `POST /sos/:sosId/sightings` | Người khác gửi vị trí GPS, ghi chú và ảnh tùy chọn khi thấy thú cưng; SOS phải còn hoạt động |
| `GET /sos/:sosId/sightings` | Chỉ chủ SOS xem được vị trí và ảnh của các tin báo |

`POST /posts/:postId/comments` và `PATCH /posts/:postId/comments/:commentId` trả về bình luận có `user`, `likeCount`, `likedByMe`. Tin nhắn gửi bằng HTTP hoặc sự kiện Socket.IO `send_message` đều nhận `content` và `mediaUrl`; chỉ cần có một trong hai. Khi kết nối Socket.IO bằng access token, server tự đăng ký kênh riêng của người dùng và phát `new_message` đến các thành viên cuộc trò chuyện, không cần gọi `join_room` để nhận tin nhắn mới.

Để trả lời một bình luận, gửi thêm `parentId` (UUID của bình luận thuộc cùng bài viết) trong `POST /posts/:postId/comments`. Phản hồi và danh sách bình luận chứa `parentId` để giao diện hiển thị luồng trả lời.

## Triển khai

Các thay đổi trong repo chưa tự triển khai lên EC2. Sau khi pull nhánh `qhuy` trên máy chủ, cần cài dependencies, sinh Prisma Client, chạy migration, build và khởi động lại PM2. Migration `202612200001_chat_read_state` bổ sung mốc đã đọc cho từng thành viên chat; cần chạy migration này trước khi dùng API chat mới. Đường dẫn start vẫn là `dist/server.js`. Không commit `.env` hoặc private key.

Script deploy/update-s3-low-memory.sh đã cập nhật sang đường dẫn test mới trong dist/tests/. Cấu hình máy EC2 hiện tại và S3 được mô tả trong deploy/S3.md. Không commit .env hoặc private key.

Migration `202612200002_comment_replies` thêm liên kết trả lời bình luận. Trên EC2 cần pull mã mới, chạy `npx prisma migrate deploy`, build và khởi động lại backend trước khi dùng giao diện trả lời.

Migration `202612200003_saved_posts` thêm bảng bài viết đã lưu theo tài khoản. Cần triển khai migration này trước khi dùng API lưu bài viết.

Migration `202612200004_sos_sightings` thêm tin báo đã thấy. Vị trí chính xác của tin báo chỉ được trả qua API cho chủ SOS, không xuất hiện trong danh sách SOS công khai.
