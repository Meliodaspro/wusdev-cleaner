# Lịch sử thay đổi

## 0.8.0 — Ứng dụng khởi động, Lịch sử và Cài đặt

- Bật và tắt mục XDG Autostart cho người dùng hiện tại sau khi xác nhận.
- Lưu lịch sử hoạt động bằng SQLite, tìm kiếm, lọc và xóa có xác nhận.
- Mở rộng cài đặt với trang mặc định, giảm chuyển động, chu kỳ lấy mẫu và quyền riêng tư.

## 0.7.0 — App Uninstaller

- Thêm danh sách ứng dụng desktop DEB và Snap với biểu tượng cục bộ, phiên bản, dung lượng ước tính, bộ lọc và tìm kiếm.
- Mô phỏng tác động gỡ DEB qua APT, chặn thay đổi nhiều gói và đánh dấu các thành phần được bảo vệ.
- Thêm xác nhận một lần, kiểm tra lại phiên bản và yêu cầu quyền qua Polkit trước khi gỡ.

## 0.6.0 — Process và Service Manager

- Thêm bảng tiến trình Linux với CPU, RSS, PID, UID và trạng thái. Hỗ trợ tìm kiếm, lọc, sắp xếp và tạm dừng cập nhật.
- Gửi SIGTERM sau xác nhận, kiểm tra lại danh tính tiến trình và quyền sở hữu.
- Thêm quản lý dịch vụ systemd theo phạm vi hệ thống và người dùng. Kiểm tra trạng thái trước khi gửi lệnh khởi động, dừng hoặc khởi động lại.

## 0.5.0 — Docker và Ollama Manager

- Xem container, image và volume Docker cục bộ. Thêm khởi động, dừng và khởi động lại container sau xác nhận.
- Xem model Ollama và bộ nhớ. Hỗ trợ nạp và giải phóng model.
- Thêm bộ lọc, tìm kiếm, kiểm tra trạng thái trước thao tác, giới hạn thời gian và thông báo lỗi kết nối.

## 0.4.0 — Developer Cleaner

- Xem trước cache npm, pip, Gradle và Cargo với đường dẫn, số tệp và tỷ lệ dung lượng.
- Chọn từng thư mục để chuyển vào Thùng rác hoặc khôi phục sau xác nhận.
- Kiểm tra lại cây thư mục, bỏ qua thay đổi và tránh ghi đè. Bổ sung kiểm thử với thư mục tạm.

## 0.3.0 — Disk Analyzer

- Quét riêng thư mục cá nhân và các thư mục con, theo dõi số tệp, hủy hoặc quét lại.
- Thêm bản đồ bong bóng tương tác, thanh đường dẫn và danh sách tệp trực tiếp.
- Lọc theo tên, loại và sắp xếp theo dung lượng, số tệp hoặc tên.
- Bổ sung kiểm thử giới hạn đường dẫn và liên kết tượng trưng.

## 0.2.0 — Phase 2

- Thêm phân tích dung lượng theo thư mục cá nhân, tìm kiếm và danh sách tệp lớn từ cùng lượt Smart Scan.
- Thêm xem trước, chọn ảnh thu nhỏ, xác nhận chuyển vào Thùng rác và khôi phục.
- Kiểm tra lại tệp trước khi chuyển, chống ghi đè và vô hiệu hóa kết quả quét cũ sau thay đổi.

## 0.1.0 — Phase 1

- Thêm Tổng quan với dữ liệu Linux và biểu đồ CPU, mạng theo thời gian thực.
- Thêm Quét thông minh cho 13 nhóm, hiển thị dung lượng, số tệp, thời gian, mức rủi ro và hỗ trợ hủy.
- Chặn chạy bằng root, bỏ qua symlink và xử lý lỗi quyền truy cập theo từng mục.
- Thêm giao diện tiếng Việt và tiếng Anh, chế độ sáng và tối, tùy chọn hiệu ứng kính.
- Giữ các chức năng quản lý và xóa dữ liệu ngoài phạm vi bản đầu.
