# WUSDEV CLEANER – PHASE 1

Bạn là Senior Linux System Engineer, Rust Developer và UI/UX Designer.

Hãy trực tiếp phát triển ứng dụng desktop WusDev Cleaner dành riêng cho Linux, ưu tiên Ubuntu 24.04 LTS.

## 1. Mục tiêu

Xây dựng ứng dụng dọn dẹp, tối ưu và quản lý hệ thống Linux với giao diện cao cấp, hiện đại, lấy cảm hứng từ CleanMyMac nhưng có nhận diện thương hiệu riêng.

Ứng dụng phải nhẹ, nhanh, an toàn và sử dụng dữ liệu hệ thống thực tế.

## 2. Công nghệ

- Tauri 2.
- Rust backend.
- React + TypeScript.
- Tailwind CSS.
- Motion Animation.
- Lucide Icons.
- Recharts.
- SQLite khi cần lưu lịch sử.
- Polkit cho các thao tác yêu cầu quyền quản trị.

Không sử dụng Electron.

## 3. Thiết kế giao diện

Thiết kế theo phong cách Premium Desktop Application.

- Sidebar hiện đại.
- Dark Mode mặc định.
- Light Mode.
- Glassmorphism nhẹ, có thể tắt.
- Bo góc mềm mại.
- Animation chuyển trang mượt.
- Hiệu ứng quét hệ thống.
- Biểu đồ thời gian thực.
- Gradient xanh dương, tím và cyan.
- Hỗ trợ tiếng Việt mặc định và tiếng Anh.
- Không sử dụng emoji thay cho icon.
- Không thiết kế giống trang web quản trị thông thường.
- Tối ưu giao diện cho màn hình desktop Linux.

## 4. Sidebar

Tạo các mục điều hướng:

- Tổng quan.
- Quét thông minh.
- Dọn rác hệ thống.
- Phân tích ổ đĩa.
- Dọn dẹp Developer.
- Quản lý Docker.
- Quản lý AI Model.
- Quản lý ứng dụng.
- Quản lý tiến trình.
- Dịch vụ hệ thống.
- Ứng dụng khởi động.
- Lịch sử.
- Cài đặt.

Những module chưa triển khai phải hiển thị trạng thái đang phát triển, không sử dụng dữ liệu giả.

## 5. Dashboard

Hiển thị dữ liệu thực tế:

- Tên thiết bị.
- Phiên bản hệ điều hành.
- Phiên bản kernel.
- Thời gian hoạt động.
- CPU và mức sử dụng CPU.
- Nhiệt độ CPU nếu hệ thống hỗ trợ.
- RAM đã sử dụng và còn trống.
- Swap.
- Tổng dung lượng ổ đĩa.
- Dung lượng đã sử dụng.
- Tốc độ mạng upload/download.
- Số lượng tiến trình.
- Dung lượng rác có thể dọn sau khi quét.

Tạo nút Smart Scan nổi bật ở trung tâm.

Sử dụng Rust để lấy dữ liệu hệ thống, không hardcode dữ liệu.

## 6. Smart Scan

Triển khai quét thực tế các nhóm:

- Cache người dùng.
- Thumbnail cache.
- File tạm.
- Thùng rác.
- APT cache.
- System journal.
- Browser cache.
- npm cache.
- pip cache.
- Gradle cache.
- Cargo cache.
- Docker cache.
- Các file có dung lượng lớn.

Hiển thị tiến độ quét, số lượng file, dung lượng và thời gian quét.

Cho phép hủy quá trình quét.

Quá trình quét không được làm treo giao diện.

Phase 1 chỉ thực hiện quét và phân tích, chưa thực hiện xóa dữ liệu.

## 7. Bảo mật

- Không chạy toàn bộ ứng dụng bằng root.
- Không tự động thực thi sudo.
- Không tự động xóa file.
- Không sử dụng rm -rf một cách thiếu kiểm soát.
- Không đi theo symbolic link trong quá trình quét.
- Không quét vô hạn vào /proc, /sys, /dev.
- Không tự động xóa database, Docker volume, dữ liệu dự án hoặc model AI.
- Phân loại mức độ an toàn của từng nhóm dữ liệu.
- Không coi lỗi permission denied là lỗi nghiêm trọng làm ứng dụng bị crash.
- Mọi thao tác xóa trong các phiên bản sau phải có bước xem trước và xác nhận.

## 8. Hiệu năng

- Tối ưu cho máy không có GPU rời.
- Hạn chế sử dụng CPU khi ứng dụng không hoạt động.
- Không tạo quá nhiều tiến trình nền.
- Quét bất đồng bộ bằng Rust.
- Giới hạn tần suất cập nhật biểu đồ.
- Không tải tài nguyên giao diện từ CDN.
- Có thể hoạt động offline.

## 9. Quy trình thực hiện

- Kiểm tra môi trường và cấu trúc dự án hiện tại.
- Tạo kiến trúc source code rõ ràng, dễ mở rộng.
- Triển khai giao diện hoàn chỉnh.
- Kết nối frontend với Rust backend.
- Triển khai Dashboard và Smart Scan bằng dữ liệu thực.
- Kiểm tra lỗi TypeScript và Rust.
- Chạy ứng dụng bằng npm run tauri dev.
- Kiểm tra giao diện và sửa lỗi.
- Tạo README.md và CHANGELOG.md.
- Đặt phiên bản ban đầu là 0.1.0.

Hãy trực tiếp chỉnh sửa source code và triển khai dự án, không chỉ đưa ra kế hoạch hoặc hướng dẫn.

Không chuyển sang Phase 2 cho đến khi Phase 1 hoạt động ổn định.