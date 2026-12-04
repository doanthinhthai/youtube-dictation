# Phase 3 · Ôn tập từ vựng

## Thay đổi

| Tệp | Phần triển khai |
| --- | --- |
| `dist/app.js`, `dist/vocabulary-library-ui.js`, `dist/vocabulary-review-ui.js` | Nút **Ôn tập** ở sổ tay và từng bộ. Chọn phạm vi, hạn ôn, số thẻ, thứ tự, phương pháp và chiều ôn. Tiến độ, xác nhận thoát, tổng kết và ôn lại từ sai. |
| `dist/vocabulary-review-interactions.js`, `dist/vocabulary-review-interactions.css` | Lật thẻ bằng chuột, cảm ứng hoặc bàn phím, hai hướng vuốt, hoàn tác và phát âm nếu trình duyệt hỗ trợ. Ghép 3–5 cặp, ghi số lỗi từng thẻ và báo kết quả bằng chữ. |
| `dist/vocabulary-review.js`, `dist/vocabulary-review-source.js`, `dist/online.js` | Chốt danh sách ID và phiên bản lịch khi mở lượt, lưu checkpoint IndexedDB theo tài khoản, tải nội dung hiện tại theo lô tối đa 50 ID. Thẻ vừa tạo vào lượt tiếp, thẻ xóa được bỏ qua, thẻ đổi nghĩa dùng nội dung mới khi tải. Khi phiên bản lịch xung đột, hiển thị thông báo đã ôn trên thiết bị khác và bỏ qua. |
| `dist/vocabulary.js` | Bài **Luyện theo level** dùng từ chính và các mục họ từ, giới từ có sẵn. Quy tắc ngày và level theo Phase 1. Chỉ **Luyện theo level + Đến hạn** gửi một thao tác lịch. |
| `dist/vocabulary-card-edit.js`, `dist/vocabulary-library-ui.js`, `dist/vocabulary-ui.js` | Các giá trị đề xuất nằm trong **Gợi ý từ bộ mẫu**. Người dùng chọn **Dùng gợi ý** hoặc điền dữ liệu để lưu chi tiết. Bản gửi sửa nội dung ở kho theo thẻ chỉ chứa các trường đã thay đổi. |
| `supabase/20261204_vocabulary_review.sql`, `supabase/20261204_vocabulary_review_snapshot.sql`, `supabase/20261204_vocabulary_content_patch.sql` | RPC phân trang và chốt ID theo chủ sở hữu, RPC đọc thẻ theo lô ID, RPC cập nhật từng trường qua phiên bản dòng và biên nhận cũ. Các migration Phase 1–2 khớp `ef46fe9`. |

## Cách code cũ xử lý thẻ thiếu dữ liệu và phần đã đổi

`git diff origin/main -- dist/vocabulary.js` cho thấy `wordDetails()` đã có ở `c3525ee`. Hàm dùng `wordKey(entry.word)` để tra bộ mẫu. Từ loại, nghĩa và ID không tham gia khóa, nên các thẻ cùng cách viết có thể nhận cùng mẫu. Quy tắc đã chốt áp dụng theo từ chính cho mọi nguồn, bao gồm thẻ Bộ mẫu đã migrate với `source: 'toeic'`. Các trường null hoặc vắng mặt dùng mẫu khi hiển thị và chấm. Mảng rỗng và giá trị đã lưu được tôn trọng.

Cách luyện level cũ yêu cầu có cả họ từ và giới từ. Phiên mới dùng các phần thẻ có sẵn. Thẻ thiếu nghĩa bị bỏ qua và có số đếm. Ôn trước lịch và ba phương pháp luyện riêng chỉ ghi kết quả trong phiên. Sửa riêng nghĩa ở kho theo thẻ tạo `content-patch` với trường `note`. Regression SQL xác nhận hai trường chi tiết vẫn là NULL và phiên bản lịch giữ nguyên.

## Chốt phiên và cách ly

Máy chủ trả các ID theo thứ tự đã xác định, kèm phiên bản lịch. Client lưu danh sách và tiến độ theo tài khoản trong IndexedDB. RPC nội dung kiểm tra chủ sở hữu khi nhận từng lô ID. Cách này dùng các quyền đọc sẵn có và tránh tạo bảng phiên trên máy chủ. Test dùng 500 thẻ đến hạn, trang 50, đối chiếu đủ tập thẻ, thứ tự, khóa phụ ID và 12 seed cố định. Test hai tài khoản kiểm tra quyền với ID trùng và kiểm tra xung đột lịch giữa thiết bị.

## Kiểm tra cục bộ

- `node --test` qua 104/104. Kiểm tra cú pháp JavaScript và `git diff --check` qua.
- `pwsh -NoProfile -File tests/run-vocabulary-sql.ps1 -Benchmark` qua toàn bộ trên PostgreSQL 18.6. Ca biên nhận so sánh từng phần tử JSON đã được đặt ngoặc đúng. Assert kiểm tra xung đột và quyền của hai tài khoản giữ nguyên.
- Wrangler 4.171.0 chạy `deploy --dry-run` thành công với 63 tệp tĩnh. Đã dọn thư mục tạm.

## Cách thử trên staging

1. Áp dụng ba migration Phase 3 sau các migration Phase 1–2. Mở **Bộ từ → Ôn tập**. Kiểm tra lượt mặc định là toàn bộ thẻ đến hạn, rồi thử ôn riêng một bộ với số lượng 10 và thứ tự ngẫu nhiên. Tạo một thẻ thiếu nghĩa để kiểm tra số đếm bị bỏ qua.
2. Với **Luyện theo level**, dùng thẻ có nghĩa nhưng chưa có họ từ và giới từ. Thử trả lời đúng và sai. So sánh ngày ôn khi chọn **Đến hạn** rồi thử **Ôn ngay**.
3. Với **Gõ từ tiếng Anh**, nhập một đáp án khác cách viết hoa và một đáp án sai. Thử **Ôn lại các từ sai** và kiểm tra ngày ôn. Với **Lật thẻ**, chạm thẻ, vuốt trái và phải, thử hoàn tác. Trên máy tính dùng Space, phím mũi tên, Backspace hoặc Ctrl+Z. Bật chế độ giảm chuyển động rồi thử lại.
4. Với **Ghép cặp**, thử cả hai chiều. Ghép sai một lần, sau đó ghép đúng cả vòng và kiểm tra số lỗi từng thẻ. Thử thao tác bằng Tab và Enter, chạm nút mở nghĩa dài trên điện thoại.
5. Mở phiên trên thiết bị A. Trên B, sửa nghĩa một thẻ sắp tới, xóa một thẻ, thêm thẻ mới và ôn một thẻ đã nằm trong phiên. Kiểm tra lần lượt nội dung mới, số bỏ qua, thành viên ổn định và thông báo xung đột. Đóng tab A giữa phiên, mở lại và chọn **Tiếp tục lượt trước**.
6. Sửa riêng nghĩa của thẻ trùng từ mẫu khi hai trường chi tiết còn thiếu. Tải lại và kiểm tra các đề xuất vẫn nằm trong phần gợi ý. Bấm **Dùng gợi ý** cho một nhóm, lưu và đối chiếu nhóm còn lại.

Thao tác trên thiết bị thật và độ trễ PostgREST còn chờ lượt thử staging. Lượt đến hạn đang ôn tiếp tục dùng mốc ngày và phạm vi tại lúc bắt đầu. Kết quả ngoại tuyến giới hạn trong bản lưu có sẵn.

## Phụ lục Phase 2

Commit `ef46fe9` chứa [REPORT-PHASE2.md](REPORT-PHASE2.md) cùng test cách ly. Báo cáo đó có diff của bài test và kết quả kiểm tra cố ý nới RLS trong container cục bộ. Test bao gồm biên nhận theo chủ sở hữu, đọc chéo dưới RLS, phát lại đúng kết quả và khóa ghép chủ sở hữu với UUID thao tác. Phase 2 dùng IndexedDB cho cache và tiến độ nhập, giữ ID thao tác qua lần mở lại và chống hai tab ghi đè mốc lô. Benchmark hồi quy Phase 3 trên 20.000 thẻ ghi nhận 33,384 ms cho tổng quan bộ, 133,902 ms cho trang đầu, 19,177 ms cho tìm kiếm, 2,342 giây cho nhập 5.000 thẻ và 8,366 ms cho truy vấn tạo danh sách ID đến hạn. Các mốc là thời gian SQL cục bộ.
