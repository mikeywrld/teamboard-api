# TeamBoard REST API v1 Contract (Implemented)

Tất cả 22 endpoint dưới đây đã được triển khai hoàn chỉnh trên Express 5 + MongoDB Atlas và công bố trực tuyến tại `https://teamboard-api-n7j1.onrender.com/api/v1/docs` (kèm chuẩn OpenAPI 3.0 tại `/api/v1/docs/openapi.json`).

| Method | Endpoint | Auth | Mô tả | Mã thành công |
| --- | --- | --- | --- | --- |
| POST | /api/v1/auth/register | Không | Đăng ký tài khoản (`bcryptjs`) | 201 |
| POST | /api/v1/auth/login | Không | Đăng nhập, trả stateless JWT | 200 |
| POST | /api/v1/auth/google | Không | Đăng nhập / đăng ký qua Google OAuth 2.0 ID Token | 200 |
| GET | /api/v1/auth/me | Có | Thông tin người dùng hiện tại | 200 |
| GET | /api/v1/projects | Có | Danh sách project của tôi | 200 |
| POST | /api/v1/projects | Có | Tạo project mới (sinh `joinCode` tự động) | 201 |
| POST | /api/v1/projects/join | Có | Tham gia project bằng `joinCode` | 200 |
| GET | /api/v1/projects/:id | Thành viên | Chi tiết project | 200 |
| DELETE | /api/v1/projects/:id | Chủ project | Xóa project và dữ liệu phụ thuộc | 204 |
| GET | /api/v1/projects/:id/members | Thành viên | Danh sách thành viên project | 200 |
| GET | /api/v1/projects/:id/tasks | Thành viên | Danh sách task (`?status=&assignee=&priority=&q=&sort=&page=&per-page=`) | 200 |
| POST | /api/v1/projects/:id/tasks | Thành viên | Tạo task mới | 201 |
| GET | /api/v1/tasks/:id | Thành viên | Chi tiết task kèm danh sách bình luận | 200 |
| PUT | /api/v1/tasks/:id | Thành viên | Cập nhật thông tin task | 200 |
| PATCH | /api/v1/tasks/:id/status | Thành viên | Chuyển cột Kanban (`todo`, `doing`, `review`, `done`), ghi nhật ký & phát Socket.IO | 200 |
| DELETE | /api/v1/tasks/:id | Thành viên | Xóa task (giữ lại lịch sử `activity_logs`) | 204 |
| GET | /api/v1/tasks/:id/comments | Thành viên | Danh sách bình luận của task | 200 |
| POST | /api/v1/tasks/:id/comments | Thành viên | Thêm bình luận mới & ghi nhật ký | 201 |
| GET | /api/v1/projects/:id/activities | Thành viên | Nhật ký hoạt động tự động của project | 200 |
| GET | /api/v1/projects/:id/stats | Thành viên | Thống kê đóng góp thành viên (`?format=csv` để tải file CSV) | 200 |
| POST | /api/v1/projects/:id/assistant | Thành viên | Trợ lý AI báo cáo tiến độ (Hybrid Gemini 2.5 Flash + Smart Live-Data Fallback) | 200 |
| GET | /api/v1/health | Không | Kiểm tra trạng thái server | 200 |
| GET | /api/v1/docs | Không | Trang tài liệu API công khai (HTML / JSON / `/openapi.json`) | 200 |

## Quy ước đã áp dụng

- Tiền tố phiên bản `/api/v1`, danh từ số nhiều chữ thường (`/projects`, `/tasks`, `/comments`, `/activities`).
- Xác thực stateless bằng JWT qua header `Authorization: Bearer <token>`, không lộ `passwordHash`.
- Lưu trữ trên **MongoDB Atlas** (`teamboard` database) với bộ đếm `counters` cấp `id` số nguyên tăng dần.
- Mọi lỗi đều trả cấu trúc thống nhất `{ "error": { "code": "...", "message": "..." } }` (`400`, `401`, `403`, `404`, `409`, `500`).
