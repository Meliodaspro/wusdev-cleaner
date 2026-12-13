<p align="center"><img src="public/wusdev.svg" width="86" alt="WusDev Cleaner"></p>

# WusDev Cleaner

**WusDev Cleaner** giúp bạn tìm thư mục chiếm nhiều dung lượng, xem trước cache có thể dọn và theo dõi tài nguyên trên Linux. Giao diện hỗ trợ tiếng Việt và tiếng Anh. Dữ liệu quét được xử lý trên máy.

[**Tải bản v0.8.0 cho Ubuntu amd64**](https://github.com/Meliodaspro/wusdev-cleaner/releases/download/v0.8.0/wusdev-cleaner_0.8.0_amd64.deb) · [Các bản phát hành](https://github.com/Meliodaspro/wusdev-cleaner/releases) · [Thay đổi](CHANGELOG.md) · [Giấy phép MIT](LICENSE)

| Bạn muốn | Mở trong ứng dụng |
| --- | --- |
| Xem CPU, RAM, swap, ổ đĩa, mạng và tiến trình | Tổng quan |
| Tìm tệp lớn và so sánh dung lượng thư mục | Quét thông minh, Phân tích ổ đĩa |
| Dọn và khôi phục cache | Dọn rác hệ thống, Dọn dẹp Developer |
| Kiểm tra container, image, volume và model AI | Quản lý Docker, Quản lý Ollama |
| Gỡ ứng dụng hoặc quản lý phiên làm việc | Gỡ ứng dụng, Quản lý tiến trình, Dịch vụ hệ thống, Ứng dụng khởi động |
| Xem hoạt động và đổi tùy chọn | Lịch sử, Cài đặt |

## Phạm vi hỗ trợ và lộ trình

Hiện tại, WusDev Cleaner chỉ hỗ trợ **Ubuntu 24.04 LTS trên amd64 (x86-64)**. Dự án ưu tiên sửa lỗi, kiểm tra độ an toàn khi dọn và khôi phục dữ liệu, đồng thời kiểm thử cài đặt và nâng cấp trên Ubuntu.

Chỉ sau khi phiên bản Ubuntu hoạt động ổn định, dự án mới mở rộng sang **Debian, Fedora, Arch Linux và Linux Mint**. Bốn bản phân phối này chưa được hỗ trợ chính thức và chưa có lịch phát hành.

## Cài đặt trên Ubuntu 24.04 LTS

Bản phát hành này dành cho **amd64 (x86-64)**. Kiểm tra kiến trúc bằng `dpkg --print-architecture`. Tải cả gói DEB và tệp `SHA256SUMS` từ [GitHub Releases](https://github.com/Meliodaspro/wusdev-cleaner/releases/tag/v0.8.0) vào cùng một thư mục. Mở Terminal tại đó.

```sh
sha256sum --check SHA256SUMS
```

Chỉ tiếp tục khi thấy `wusdev-cleaner_0.8.0_amd64.deb: OK`. Nếu kiểm tra thất bại, hãy tải lại cả hai tệp.

```sh
sudo apt install ./wusdev-cleaner_0.8.0_amd64.deb
```

Mở **WusDev Cleaner** từ menu ứng dụng hoặc chạy `wusdev-cleaner` bằng tài khoản thường. Không chạy ứng dụng bằng sudo. Máy dùng bản DEB không cần cài Node.js hay Rust.

### Lần sử dụng đầu tiên

1. Vào **Quét thông minh** và chạy quét. Bạn có thể hủy bất cứ lúc nào. Bước này chỉ đọc dữ liệu.
2. Mở **Phân tích ổ đĩa** để xem bản đồ dung lượng. Nhấn vào thư mục để xem sâu hơn.
3. Nếu muốn dọn cache, mở mục dọn dẹp tương ứng, chọn từng mục rồi kiểm tra danh sách trước khi xác nhận. Có thể **Khôi phục** trước khi làm trống Thùng rác.

> **Lưu ý** — Dung lượng quét được là ước tính. Việc chuyển cache vào Thùng rác chưa giải phóng dung lượng. Gỡ ứng dụng không thể hoàn tác qua Thùng rác. Hãy sao lưu dữ liệu cần giữ trước khi gỡ.

### Cập nhật hoặc gỡ WusDev Cleaner

Để cập nhật, tải gói mới cùng mã kiểm tra tương ứng và lặp lại bước cài đặt với tên tệp mới. Để gỡ ứng dụng, chạy lệnh sau. Dữ liệu lịch sử của người dùng được lưu riêng. Nếu muốn xóa lịch sử, thực hiện trong ứng dụng trước khi gỡ.

```sh
sudo apt remove wusdev-cleaner
```

## Phát triển từ mã nguồn

Ứng dụng dùng Tauri 2, Rust, React, TypeScript, Tailwind CSS, Motion, Lucide, Recharts và SQLite. Cài Node.js 24 kèm npm và Rust stable kèm Cargo. Trên Ubuntu 24.04, cài thư viện phát triển bằng lệnh sau.

```sh
sudo apt update
sudo apt install git build-essential pkg-config libwebkit2gtk-4.1-dev libssl-dev \
  libsqlite3-dev librsvg2-dev libgtk-3-dev libgdk-pixbuf-2.0-dev libdbus-1-dev \
  libxdo-dev libayatana-appindicator3-dev patchelf curl file
git clone https://github.com/Meliodaspro/wusdev-cleaner.git
cd wusdev-cleaner
npm ci
npm run tauri dev
```

Để đóng gói như bản phát hành trên Ubuntu amd64, chạy `bash scripts/package-deb.sh` từ nhánh `main`. Script chuẩn hóa tên gói Debian thành `wusdev-cleaner` và tạo tệp DEB cùng `SHA256SUMS` trong `release/`. Khi chỉ dùng lệnh Tauri, gói thô mang tên `wus-dev-cleaner`. Chạy riêng Vite trong trình duyệt sẽ thiếu kết nối với Rust.

Mã giao diện ở `src/`, các lệnh Rust ở `src-tauri/src/`. Cấu hình quyền Tauri nằm trong `src-tauri/capabilities/`. Có thể dùng các tính năng cốt lõi ngoại tuyến sau khi cài. Docker, Ollama và Snap chỉ cần thiết khi sử dụng các chức năng tương ứng.

## Sử dụng

- Tổng quan mặc định cập nhật mỗi 2 giây khi hiển thị. CPU và tốc độ mạng cần hai mẫu. Mạng cộng các giao diện trừ loopback, có thể tính trùng qua cầu mạng hoặc VPN. Biểu đồ mạng thể hiện chiều tải xuống.
- RAM khả dụng lấy từ MemAvailable. Ổ đĩa hiển thị phân vùng gắn tại /. Nhiệt độ phụ thuộc cảm biến hwmon.
- Quét thông minh chạy một tác vụ nền. Có thể chuyển trang hoặc hủy. Tiến độ hiển thị theo 7 vị trí quét, thời gian từng vị trí khác nhau. Kết quả hủy chỉ phản ánh phần đã duyệt.
- Cài đặt lưu lựa chọn tiếng Việt hoặc tiếng Anh, sáng hoặc tối và hiệu ứng kính trên máy. Có thể thay đổi trang mở đầu và tốc độ cập nhật.
- Chạy ứng dụng bằng tài khoản thường. Polkit có thể yêu cầu xác thực cho từng lệnh quản trị.

## Ứng dụng khởi động, Lịch sử và Cài đặt 0.8.0

**Ứng dụng khởi động** đọc các mục desktop trong /etc/xdg/autostart và thư mục autostart bên dưới XDG_CONFIG_HOME (mặc định ~/.config). Tệp của người dùng cùng tên được ưu tiên. Công tắc thể hiện trạng thái cấu hình Hidden và X-GNOME-Autostart-enabled. Môi trường desktop, điều kiện khởi chạy và chương trình đã cài vẫn quyết định ứng dụng có chạy hay không. Không bao gồm dịch vụ systemd hoặc tác vụ cron.

Thay đổi có hiệu lực ở lần đăng nhập sau và chỉ áp dụng cho tài khoản hiện tại. Với mục hệ thống, WusDev tạo tệp ẩn riêng trong thư mục người dùng và bỏ tệp đó khi bật lại. Với mục cá nhân, WusDev chỉnh cờ trong tệp desktop sau khi xác nhận. Một số thành phần phiên đăng nhập chỉ cho xem. Không thực thi lệnh trong tệp khi thay đổi cài đặt.

**Lịch sử** lưu tối đa 500 hoạt động mới nhất trong history.sqlite3 thuộc thư mục dữ liệu ứng dụng (thường là ~/.local/share/com.wusdev.cleaner). Dữ liệu gồm thời điểm, loại thao tác, trạng thái, tên đối tượng nếu có và số lượng hoặc dung lượng tùy thao tác. Không lưu danh sách đường dẫn quét. Trạng thái đã gửi chỉ xác nhận hệ thống tiếp nhận yêu cầu. Dung lượng quét hoặc chuyển vào Thùng rác không phải số byte đã giải phóng. Chức năng xóa lịch sử cần xác nhận và áp dụng cho cả các mục ngoài bộ lọc.

**Cài đặt** lưu lựa chọn ngôn ngữ, giao diện sáng hoặc tối, hiệu ứng kính, giảm chuyển động, trang khi mở ứng dụng và chu kỳ cập nhật Tổng quan (1, 2, 5 hoặc 10 giây). Ghi lịch sử bật mặc định. Tắt tùy chọn này để ngừng ghi mới và giữ các bản ghi cũ.

## App Uninstaller 0.7.0

Mở **Gỡ ứng dụng** để tìm theo tên hoặc mã gói, lọc theo nguồn và sắp xếp theo tên hoặc dung lượng. Danh sách lấy từ các mục khởi chạy desktop hiển thị của DEB và Snap hệ thống. Mỗi gói xuất hiện một lần. Chưa hỗ trợ Flatpak, AppImage, phần mềm dòng lệnh không có mục desktop và ứng dụng cài riêng trong thư mục cá nhân.

1. Chọn **Gỡ…** để xem gói, phiên bản, kích thước và tác động. Kích thước DEB dựa trên Installed-Size, Snap dựa trên tệp của phiên bản đang hoạt động. Đây là ước tính, không đảm bảo số byte giải phóng.
2. Đóng ứng dụng và sao lưu dữ liệu quan trọng của các tài khoản bị ảnh hưởng. Gỡ cài đặt áp dụng cho toàn hệ thống và không thể hoàn tác qua Thùng rác.
3. Đánh dấu xác nhận, chọn **Xác nhận gỡ** và xác thực qua Polkit nếu được yêu cầu. Bản xem trước chỉ dùng một lần trong 120 giây. Giữ cửa sổ mở trong lúc trình quản lý gói chạy.

**DEB** dùng dpkg-query để nhận diện gói và apt-get --simulate để kiểm tra tác động. Ứng dụng chặn gói thiết yếu, một số thành phần desktop, gói được giữ phiên bản và trường hợp mô phỏng cho thấy phải thay đổi gói khác. Lệnh thực tế dùng dpkg --remove cho đúng một gói, không purge hay autoremove.

**Snap** kiểm tra mã gói và phiên bản cục bộ. Không có bước mô phỏng APT. Lệnh snap remove có thể gỡ mọi phiên bản và xóa dữ liệu ứng dụng của nhiều người dùng. Không dựa vào khả năng tự sao lưu của Snap.

Cần dpkg-query, apt-get, dpkg, pkexec và tác nhân xác thực Polkit. Đối với Snap cần thêm snap và snapd. Không chạy toàn bộ ứng dụng bằng root.

## Process và Service Manager 0.6.0

**Quản lý tiến trình** đọc /proc mỗi 2,5 giây. Tìm theo tên, PID hoặc UID, lọc theo trạng thái hoặc tài khoản và sắp xếp theo RAM, CPU, PID hoặc tên. CPU cần hai mẫu, 100% tương ứng một lõi. RAM là RSS và có thể bao gồm các trang dùng chung. Tên lấy từ trường comm của Linux nên có thể bị rút ngắn.

Nút **Tạm dừng** chỉ dừng cập nhật bảng. Để yêu cầu một tiến trình của mình thoát, nhấn biểu tượng hình vuông và xác nhận sau khi lưu công việc. Ứng dụng kiểm tra lại tên, thời điểm khởi chạy, quyền sở hữu và dùng pidfd gửi SIGTERM. Tiến trình có thể trì hoãn hoặc bỏ qua yêu cầu. Ứng dụng không tự chuyển sang SIGKILL.

**Dịch vụ hệ thống** hiển thị các unit .service đã nạp của systemd, chia theo hệ thống và người dùng, cập nhật mỗi 6 giây. Có thể tìm tên hoặc mô tả và lọc trạng thái. Biểu tượng khóa đánh dấu các mục chỉ xem, gồm một số dịch vụ thiết yếu. Lựa chọn khởi động, dừng hoặc khởi động lại phụ thuộc trạng thái. Các thao tác có thể ảnh hưởng dịch vụ phụ thuộc.

Cần /usr/bin/systemctl và kết nối D-Bus. systemd quyết định quyền truy cập và có thể yêu cầu xác thực qua Polkit của phiên desktop. Ứng dụng không chạy sudo. Sau xác nhận, thông báo tiếp nhận yêu cầu chỉ cho biết systemd đã nhận lệnh. Kiểm tra trạng thái sau khi bảng cập nhật để biết kết quả.

## Docker và Ollama Manager 0.5.0

Hai màn hình chỉ đọc danh sách khi mở, chuyển tab, nhấn **Tải lại** hoặc sau lệnh thành công. Có thể tìm theo tên hoặc ID, lọc mục đang hoạt động và mở chi tiết. Ứng dụng yêu cầu xác nhận và kiểm tra lại mục trước khi gửi lệnh thay đổi trạng thái.

### Docker

Cần Docker CLI tại `/usr/bin/docker` và quyền sử dụng socket `/var/run/docker.sock`. Không hỗ trợ Docker context từ xa hoặc socket rootless tùy chỉnh. Ứng dụng không tự cấp quyền, chạy sudo hoặc khởi động daemon.

- **Container** hiển thị tên, trạng thái, image, ID và cổng. Có thể khởi động container đã tạo hoặc đã dừng, dừng hoặc khởi động lại container đang chạy. Hai thao tác sau có thể làm gián đoạn dịch vụ và bị chặn đối với container tự xóa khi thoát.
- **Image** hiển thị tag, ID, tuổi và kích thước do Docker báo cáo. Các image có thể dùng chung lớp dữ liệu.
- **Volume** hiển thị tên, driver và phạm vi. Image và volume chỉ được xem. Không có lệnh xóa hoặc prune.

### Ollama

Cần `/usr/bin/curl` và Ollama đang phục vụ tại `127.0.0.1:11434`. Ứng dụng đọc model đã cài và đối chiếu tên cùng digest với danh sách đang nạp. Thông tin gồm kích thước, họ model, số tham số và mức lượng tử hóa nếu có. RAM ước tính bằng bộ nhớ model trừ VRAM do Ollama báo cáo.

Chọn **Nạp** để yêu cầu giữ model GGUF cục bộ trong bộ nhớ 5 phút hoặc **Giải phóng** để yêu cầu dỡ model. Lệnh không gửi prompt, tải model mới hay xóa tệp. Trạng thái thực tế phụ thuộc Ollama và các ứng dụng khác đang sử dụng model. Nếu lệnh hết thời gian, hãy tải lại danh sách để kiểm tra.

## Developer Cleaner 0.4.0

Mở **Dọn dẹp Developer** để xem dung lượng và số tệp của từng thư mục tải gói. Đóng các công cụ đang cài gói hoặc biên dịch, chọn từng thư mục, kiểm tra đường dẫn và xác nhận chuyển vào Thùng rác. Không có lựa chọn mặc định. Ứng dụng không làm trống Thùng rác. Sau khi dọn, bản dựng ngoại tuyến có thể thất bại cho đến khi tải lại gói.

| Công cụ | Thư mục được hỗ trợ |
| --- | --- |
| npm | `~/.npm/_cacache` |
| pip | `~/.cache/pip/http-v2`, `~/.cache/pip/http`, `~/.cache/pip/wheels` |
| Gradle | `~/.gradle/caches/modules-2/files-2.1` |
| Cargo | `~/.cargo/registry/cache` |

Phạm vi hẹp hơn Smart Scan. Chỉ xử lý toàn bộ thư mục ở các đường dẫn trên. Không quét dự án để dọn node_modules hay thư mục build. Bộ dọn bỏ qua cây chứa liên kết, điểm gắn kết con, tệp khác chủ sở hữu hoặc một số dấu hiệu dự án và cơ sở dữ liệu. Kiểm tra lại thông tin tệp trước khi chuyển. Chỉ hỗ trợ XDG mặc định và cùng hệ thống tệp với Thùng rác.

Dùng **Khôi phục** trước khi làm trống Thùng rác. Mỗi đường dẫn có tối đa một bản trong Thùng rác do ứng dụng quản lý. Nếu đường dẫn đích đã tồn tại hoặc thư mục cha không còn, ứng dụng bỏ qua thao tác. Không tự động hợp nhất thư mục đã được trình quản lý gói tạo lại.

## Disk Analyzer 0.3.0

1. Mở **Phân tích ổ đĩa** và nhấn **Phân tích** để quét riêng thư mục cá nhân. Nếu đã chạy Smart Scan, ứng dụng dùng lại số liệu của lượt quét đó.
2. Biểu đồ và thanh tỷ lệ dùng tổng kích thước logic của các tệp đọc được trong thư mục hiện tại. Bản đồ hiển thị tối đa 18 mục lớn nhất và ẩn các vòng tròn quá nhỏ. Diện tích mỗi vòng tỷ lệ với số byte. Rê chuột để đối chiếu với danh sách đầy đủ bên phải.
3. Chọn thư mục trong danh sách hoặc trên bản đồ để xem các mục con. Bấm **Cá nhân** hoặc tên trên thanh đường dẫn để trở lại. Bảng liệt kê cả tệp trực tiếp và thư mục có tệp đọc được. Ô tìm kiếm lọc tên ở cấp hiện tại. Sắp xếp theo dung lượng, số tệp hoặc tên.
4. Ứng dụng giữ tối đa 12 kết quả phân tích gần đây trong bộ nhớ. Dùng **Quét lại** để cập nhật thư mục đang xem. Hủy quét giữ nguyên kết quả trước đó.

Disk Analyzer chỉ đọc trong ~/ và không duyệt qua liên kết tượng trưng hoặc điểm gắn kết con. Phân vùng / ở Tổng quan có phạm vi khác. Chỉ số bỏ qua của kết quả lấy từ Smart Scan tính trên toàn lượt quét.

## Dọn cache ảnh thu nhỏ

- Mở **Dọn rác hệ thống** để xem tên và kích thước từng ảnh thu nhỏ. Chọn tệp, nhấn **Chuyển vào Thùng rác**, kiểm tra danh sách rồi xác nhận. Chọn tất cả áp dụng cho mọi trang. Không có tệp nào được chọn mặc định.
- Để hoàn tác, vào **Khôi phục**, chọn ảnh và xác nhận. Có thể khôi phục sau khi mở lại ứng dụng nếu ảnh và thông tin gốc vẫn còn trong Thùng rác. Tệp thay đổi sau khi xem trước hoặc trùng tên tại đích sẽ bị bỏ qua. Sau khi chuyển tệp, quét lại để cập nhật số liệu.
- Chuyển tệp vào Thùng rác chưa giải phóng dung lượng. Làm trống Thùng rác bên ngoài ứng dụng sẽ mất khả năng khôi phục.

Chỉ hỗ trợ các đường dẫn XDG mặc định dưới /home, trên cùng hệ thống tệp. Bộ dọn nhận tệp PNG có tên gồm 32 ký tự hex trong ~/.cache/thumbnails/{normal,large,x-large,xx-large}. Bỏ qua thư mục fail, liên kết, tệp nhiều liên kết cứng, thư mục cho phép nhóm hoặc người khác ghi và tệp không thuộc người dùng. Vì vậy số liệu xem trước có thể nhỏ hơn số liệu Smart Scan. Ảnh đã chuyển được lưu tại ~/.local/share/Trash/files với tiền tố wusdev_ và thông tin khôi phục trong Trash/info.

## Phạm vi và giới hạn

Quét thư mục cá nhân dưới /home, /tmp, /var/tmp, /var/cache/apt/archives, /var/log/journal, /run/log/journal và /var/lib/docker/buildkit. Phân loại theo đường dẫn mặc định trong src-tauri/src/scan.rs. Cache đặt ở đường dẫn tùy chỉnh có thể không được nhận diện. Trong Smart Scan, Docker chỉ đo thư mục BuildKit và cache buildx có thể đọc, không kết nối daemon hoặc phân tích volume.

Bộ quét dùng openat2 trên Linux 5.6 trở lên, bỏ qua liên kết tượng trưng, không vượt điểm gắn kết con và giới hạn độ sâu 100 cấp. Quyền truy cập, tệp thay đổi khi quét hoặc giới hạn duyệt có thể khiến kết quả thiếu. Dấu * cho biết có mục bị bỏ qua trong nhóm.

Dung lượng là tổng kích thước logic theo đường dẫn. Tệp thưa và liên kết cứng có thể làm tăng ước tính. Cache, thùng rác, nhật ký và tệp tạm có thể chứa dữ liệu đang dùng. Tổng cần xem xét không đảm bảo số byte có thể giải phóng. Tệp cá nhân từ 100 MiB ngoài các nhóm chuyên biệt được thống kê riêng và hiển thị tối đa 20 đường dẫn lớn nhất.

## Kiểm tra

```sh
npm run build
cd src-tauri
cargo fmt --check
cargo test --locked
cargo clippy --all-targets -- -D warnings
```

Xem [yêu cầu gốc](PHASE1.md) và [lịch sử thay đổi](CHANGELOG.md).

## Đóng góp và báo lỗi

Gửi [issue](https://github.com/Meliodaspro/wusdev-cleaner/issues) với phiên bản ứng dụng, bản phân phối Linux, các bước tái hiện và kết quả mong đợi. Hãy ẩn tên tài khoản, đường dẫn riêng tư, mã truy cập và dữ liệu cá nhân trước khi gửi ảnh hoặc nhật ký.

Khi gửi pull request, mô tả phạm vi thay đổi và cách kiểm tra. Với chức năng có thể thay đổi dữ liệu, dùng thư mục tạm hoặc môi trường thử nghiệm.

## Giấy phép

Mã nguồn WusDev Cleaner được phát hành theo [MIT](LICENSE). Các thư viện và tài nguyên bên thứ ba giữ giấy phép tương ứng.
