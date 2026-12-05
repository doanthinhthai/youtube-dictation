# Phase 5 · Kiểm chứng và chuẩn bị ra mắt

Nhánh `codex/vocab-phase5` bắt đầu từ `602caf0`. Gói phát hành giữ nguyên 11 migration triển khai. Tệp preflight chỉ đọc catalog PostgreSQL. Chưa áp dụng bản nháp dọn biên nhận, chưa thay đổi `value.words` và chưa chạy thao tác trên dịch vụ production.

## Kết quả kiểm tra

| Phần | Trạng thái | Kết quả |
| --- | --- | --- |
| Phụ lục Phase 2 và 3 | Đạt cục bộ | Đã đối chiếu từng mục ở phần dưới. |
| Workers AI và Durable Object | Đạt cục bộ, chờ staging | Dry-run nhận binding và lớp SQLite. Trần staging 30 trong cấu hình TEMP, production 100. Script mới xếp năm mẫu chèn chỉ dẫn đầu tiên và in số mẫu từng nhóm. Chưa chạy model thật. |
| Kịch bản đầu-cuối | Đạt với dữ liệu giả, chờ staging | Node và SQL bao phủ nhập dữ liệu khách, đồng bộ lại, thoát/tiếp tục phiên, đổi ngày, xung đột phiên bản, gỡ bộ, xóa và hoàn tác. Thao tác bàn phím đại diện của cả năm cách ôn đã chạy trong trình duyệt. Chuỗi đầy đủ với đăng nhập thật và hai thiết bị còn chờ staging. |
| An toàn dữ liệu | Đạt cục bộ, chờ phục hồi qua staging | JSON 5.001 thẻ khứ hồi qua xuất, chia phần, lập thao tác nhập và xuất lại. Test giữ dữ liệu trong trường hợp hết bộ nhớ, JSON hỏng, tab cũ và đổi tài khoản. Cần đối chiếu bản xuất trước/sau khi phục hồi qua Supabase thật. |
| Bảo mật | Đạt trong fixture, chờ Data API staging | Kiểm tra ACL của 8 bảng, 14 RPC theo phiên, `search_path` của các hàm chạy quyền owner và phép thử bỏ khóa chủ sở hữu biên nhận. Có kiểm tra CSV và endpoint AI giả lập. |
| Accessibility và responsive | Đạt smoke cục bộ, còn kiểm tra thiết bị thật | Đã thử bằng bàn phím và đo dialog ở 360, 768, 1280 px. Các ca cảm ứng thật, screen reader và chế độ giảm chuyển động nằm trong checklist staging. |
| Hiệu năng | SQL đạt cục bộ, chờ số đo trình duyệt staging | Đo 20.000 thẻ trên PostgreSQL 18.6. Mục tiêu đầu-cuối qua PostgREST vẫn là khoảng 1 giây mở màn bộ và 500 ms lấy trang 50 thẻ. |
| Chi phí và kế hoạch ra mắt | Tài liệu đã làm, chờ duyệt | Có checklist gói Free, sao lưu, staging, preflight, phát hành từng đợt và đường quay lại. |

## Phụ lục Phase 2 và 3

| Mục | Đã làm / Chưa làm | File và dòng |
| --- | --- | --- |
| Tên dialog qua `aria-labelledby` | Đã làm. Bổ sung tên dialog dùng chung cho sổ tay cũ. Dialog thư viện, nhập và ôn đã có tên riêng. | `dist/index.html:22`, `dist/vocabulary-library-ui.js:70`, `dist/vocabulary-bulk-ui.js:91`, `dist/vocabulary-review-ui.js:73` |
| Nút xóa dòng trên mobile | Đã làm. Nút sổ tay cũ có kích thước tối thiểu 44 × 44 px. Form thư viện dùng nút chung cao ít nhất 44 px và quy tắc ngang riêng cho dòng họ từ/giới từ. | `dist/vocabulary.css:227`, `dist/vocabulary-library.css:26`, `dist/vocabulary-library.css:147` |
| Giới từ có xem trước sửa được | Đã có trong form thư viện. Từ một cụm có nhiều giới từ, có thể chọn chỗ trống rồi sửa câu hỏi và đáp án. | `dist/vocabulary-library-ui.js:162` |
| Huy hiệu thiếu dữ liệu | Đã có cả Thiếu nghĩa, Thiếu họ từ, Thiếu giới từ. | `dist/vocabulary-library-ui.js:463` |
| Gỡ khỏi bộ và xóa thẻ | Đã có nhãn và hộp xác nhận riêng. Gỡ chỉ bỏ liên kết, xóa tác động đến thẻ trong mọi bộ. | `dist/vocabulary-library-ui.js:653`, `dist/vocabulary-library-ui.js:947` |
| Thêm bộ mẫu, không nhân đôi | Đã có nút ghi rõ hành động. Test nhập lại fixture 26 thẻ nhận đúng các ID cũ và các liên kết bộ. SQL xác nhận biên nhận phát lại không tạo thẻ trùng. | `dist/vocabulary-library-ui.js:536`, `tests/vocabulary-io.test.mjs:196`, `tests/sql/vocabulary-library.sql:246` |
| Giới hạn và thông báo | Đã làm. Khách tối đa 150 thẻ hoặc khoảng 1 MiB dữ liệu từ vựng của tab. Cùng một kiểm tra cho thêm tay, lưu cụm, bộ mẫu và nhập lô. Ứng dụng báo rõ mức 20.000 thẻ/tài khoản và giới hạn 5.000 dòng/lần nhập. Tài khoản đã đăng nhập ở kho cũ dùng giới hạn riêng của luồng cũ. | `dist/vocabulary.js:9`, `dist/app.js:446`, `dist/vocabulary-bulk-ui.js:80`, `dist/vocabulary-library-ui.js:11`, `dist/vocabulary-io.js:4`, `tests/vocabulary-guest-limit.test.mjs` |
| Khứ hồi JSON | Đã kiểm tra nội dung, bộ rỗng, liên kết nhiều bộ, giá trị trống chủ ý và lịch ôn. | `tests/vocabulary-io.test.mjs:112`, `tests/vocabulary-io.test.mjs:138` |
| CSV có BOM, ngoặc kép và xuống dòng | Đã kiểm tra BOM, ngoặc kép lồng, ô có xuống dòng và dòng CSV sai định dạng. | `tests/vocabulary-io.test.mjs:10`, `tests/vocabulary-io.test.mjs:23` |

- `note` trong `content-patch` là **nghĩa của từ chính** (`dicta_cards.meaning`). `context` là câu ví dụ. `family[].note` là nghĩa của mục họ từ. Test sửa riêng `note` kiểm tra nội dung còn lại, bộ, level và ngày ôn. `supabase/20261204_vocabulary.sql:203`, `tests/sql/vocabulary-content-patch.sql:28`.
- `tests/vocabulary-review.test.mjs:81` chạy cả năm phương pháp với hai phạm vi trên hàng đợi thao tác thật. Chỉ **Luyện theo level + Đến hạn** tạo một thao tác `schedule`. Mọi tổ hợp còn lại có hàng đợi rỗng, gồm cả thao tác nội dung. Khi người dùng xác nhận **Lưu làm ví dụ**, đó là một thao tác sửa nội dung do người dùng yêu cầu riêng.
- Xáo chữ được kiểm tra với thứ tự xáo khác từ gốc (`:7`), từ ghép có dấu cách hay gạch nối (`:14`), chữ lặp trong `letter` (`:29`), từ một chữ và nhóm toàn chữ giống nhau (`:43`) trong `tests/vocabulary-letters.test.mjs`.
- Kiểm tra sai lệch có chủ đích chỉ chạy trong hai giao dịch của một PostgreSQL 18.6 dùng một lần, không mạng. Tạm bỏ `r.user_id=owner` khỏi tra cứu biên nhận của `dicta_vocab_library_apply`. `psql` trả mã **3** cho cả **(a) B replay returned A receipts** và **(d) the shared UUID collided**. Hai ca được chia thành hai khối SQL để quan sát cả hai assert mà không phải nới điều kiện. Đóng kết nối rollback từng giao dịch, sau đó chạy file gốc thành công và dọn container. `tests/sql/vocabulary-library.sql:266`, `tests/sql/vocabulary-library.sql:313`.

## Sửa lỗi và bảo toàn dữ liệu

- Khi máy chủ từ chối một batch cũ vì tài khoản vừa migrate, bản hiện tại đọc mã `55000` và thông báo `DICTA_RELOAD_VOCABULARY` do trigger trả về. Giao diện hướng dẫn tải bản nháp rồi tải lại. Thay đổi từ vựng vẫn ở trên máy, tiến độ nghe trong batch được gửi lại riêng. Bản nháp và thông báo của tài khoản A bị ẩn ngay khi phiên đổi sang B, kể cả trước khi B tải dữ liệu xong. `dist/online.js:153`, `dist/online-session.js:129`, `tests/online-session.test.mjs:108`.
- Tab đang chạy bundle lịch sử chưa có xử lý trên vẫn được trigger bảo vệ dữ liệu phía máy chủ. Tab đó có thể chỉ hiện lỗi đồng bộ chung cho tới khi tải lại app. Checklist yêu cầu tải lại các tab trước khi chuyển từng tài khoản và giữ bản nháp offline. `supabase/20261204_vocabulary.sql:288`, `tests/sql/vocabulary.sql:87`.
- Ghép sai bỏ chọn cặp và đưa focus về cột đầu. Sau cặp cuối vẫn hiện thông báo qua live region. Gõ từ và luyện level cập nhật live region sau khi chấm. Câu dài ở dialog ôn có thể xuống dòng. `dist/vocabulary-review-interactions.js:238`, `dist/vocabulary-review-ui.js:294`, `dist/vocabulary-review.css:10`.
- Sao lưu từ vựng gồm nội dung, bộ, liên kết và lịch của thẻ đang dùng. Luồng nhập JSON hiện phục hồi dữ liệu sử dụng được, bỏ qua thẻ đã xóa mềm, tạo ánh xạ bộ theo tên và giữ lịch của thẻ trùng trong tài khoản đích. Để kiểm tra khứ hồi, dùng tài khoản đích trống và so theo nội dung, tên bộ, liên kết và lịch. Bản xuất từ app không thay thế sao lưu PostgreSQL hoặc file audio.

## Bảo mật, khả năng tiếp cận và hiệu năng

- `tests/sql/vocabulary-acl.sql` xác nhận RLS trên 8 bảng, chỉ 4 bảng nghiệp vụ có quyền đọc trực tiếp cho `authenticated`, không có quyền ghi trực tiếp cho `anon` hoặc `authenticated`. RPC dữ liệu lấy owner từ phiên hoặc hàm owner nội bộ. `anon` chỉ có thể gọi 5 hàm tiện ích thuần nhận dữ liệu do bên gọi cung cấp. Các RPC tài khoản và helper có truy cập dữ liệu được kiểm tra quyền riêng. Đối chiếu thêm quyền PostgREST thật trong checklist.
- Các view thư viện, nhập/xuất, ôn và AI đưa dữ liệu vào node text/`textContent`. Phần HTML sổ tay cũ dùng escape khi chèn từ, nghĩa và ví dụ. Test CSV kiểm tra dấu nháy bảo vệ ô công thức, cả khi có khoảng trắng đầu ô. Worker kiểm tra phiên Supabase, Origin cùng host, JSON và độ dài từng trường. Cache, hạn mức, timeout, schema lỗi và chèn chỉ dẫn đã thử qua fake binding. Bộ chấm câu không log nội dung input.
- Đã chạy mã UI thật với dữ liệu giả. Thử lật bằng Space và chấm bằng phím mũi tên, ghép bằng Enter, gõ `guy` để xếp chữ, gửi đáp án ở Gõ từ và Luyện theo level. Ba dialog đo được rộng 324/704/704 px tại viewport 360/768/1280 px, không tràn ngang. Nút thao tác nhìn thấy trong ba ca đo có chiều cao tối thiểu 44 px. Màu chữ chính trên trắng đạt khoảng 13,06:1, chữ trắng trên nút chính đạt 7,48:1. Cần kiểm tra NVDA/VoiceOver, cảm ứng thật, màu trạng thái còn lại và reduced motion theo [checklist staging](VOCAB-ROLLOUT.md#bàn-phím-cảm-ứng-và-responsive).
- Benchmark SQL trên 20.000 thẻ và 11 bộ mất khoảng **33 ms** lấy ngữ cảnh, **143 ms** lấy trang 50 thẻ, **15 ms** tìm không dấu, **5 ms** dựng ID đến hạn và **2,41 giây** nhập 5.000 dòng. Mẫu dùng **27,27 MB** dữ liệu từ vựng (5,45% của 500 MB). Kiểm tra ngưỡng 250 MB hoặc sau 6 tháng. Rà replay quá hạn và biên nhận bị phụ thuộc trước khi duyệt bản nháp dọn biên nhận. [Cách đo đầu-cuối và xem dung lượng](VOCAB-ROLLOUT.md#độ-trễ-từ-trình-duyệt-qua-postgrest)

## Ra mắt theo đợt

1. Duyệt nhánh, sao lưu và kiểm tra môi trường staging riêng. Chạy [checklist staging](VOCAB-ROLLOUT.md#checklist-supabase-thật) với hai tài khoản, hai thiết bị, và gói Free. Kiểm tra các tab cũ, thử mất mạng, phục hồi JSON, xác nhận không lẫn tài khoản, rồi đo độ trễ PostgREST. Staging cấu hình trần 30 lần gọi/ngày và tắt AI mặc định.
2. Chỉ khi bạn duyệt model thật, bật AI trong cấu hình staging, xem dự toán và chạy `node scripts/evaluate-sentences.mjs --progress <tệp-mới.jsonl> --limit 5 --confirm` với token staging. Năm mẫu chèn chỉ dẫn chạy trước trong tệp mới. Tệp tiến độ Phase 4 tiếp tục theo thứ tự cũ để không bỏ qua kết quả. Kiểm tra số mẫu đã chạy theo từng nhóm và số lần làm theo chỉ dẫn thử nghiệm.
3. Sau khi staging đạt và được duyệt, sao lưu production, chạy lần lượt 11 file SQL với các mốc preflight chỉ đọc. Gộp vào `main` để Cloudflare Git integration deploy. Deploy đầu tạo `SentenceChecks` bằng `new_sqlite_classes` và nối binding AI. Kiểm tra tài khoản chưa migrate cùng tiến độ nghe. Chỉ migrate tài khoản của chủ dự án trước. Theo dõi lỗi, hạn mức, khôi phục và dung lượng trong **2–3 ngày** rồi mới mở rộng theo đợt. [Trình tự chi tiết](VOCAB-ROLLOUT.md#thứ-tự-chuyển-production-sau-khi-duyệt)
4. Dừng mở rộng nếu thấy mất dữ liệu, phiên sai chủ, tiến độ nghe lỗi, tỷ lệ 5xx tăng hoặc giới hạn và độ trễ vượt ngưỡng. Tắt AI nếu vấn đề chỉ liên quan chấm câu. Rollback từ Deployments hoặc Wrangler chỉ giữa các phiên bản tương thích cùng lớp Durable Object. Khi cần quay về hành vi trước lần tạo lớp, phát hành bản sửa giữ lớp và binding nhưng tắt AI. Giữ bản sao của dữ liệu bảng trước khi chuyển cờ kho. `value.words` dùng để đối chiếu và không chứa các lượt sửa mới sau migrate. [Cloudflare Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/#bindings) · [Quy trình quay lại](VOCAB-ROLLOUT.md#tiêu-chí-dừng-và-đường-quay-lại)

## Việc nên làm sau

- Khi so khớp họ từ và giới từ với bộ mẫu, xét thêm loại từ. Giữ nguyên cách so khớp hiện tại trong đợt này.
- Đánh giá riêng việc dùng FSRS, nhập `.apkg` của Anki, và cờ “từ khó” lưu lâu dài. Nếu duyệt thêm lint, bắt đầu với flat config cho ES modules và tách globals trình duyệt/Worker/Node. Chưa thêm dependency ESLint.
- Chỉ đề xuất migration dọn `value.words` sau ít nhất 90 ngày từ đợt chuyển cuối, khi bản xuất đã được phục hồi thử, hàng đợi offline đã xử lý và chủ dự án đóng cửa sổ rollback. Chạy thử trên staging trước khi duyệt riêng. [Sao lưu và chi phí](VOCAB-ROLLOUT.md#chi-phí-0-đồng-và-dọn-staging)

## Cổng kiểm tra trước commit

- Node **146/146**, cú pháp **65** module, `git diff --check` qua.
- Tất cả **9** bộ SQL và benchmark qua trên PostgreSQL 18.6. Preflight kiểm tra sau từng bước từ **0/11** đến **11/11**. Lượt cuối cần khởi động lại Docker Desktop vì daemon cục bộ đang tắt trước khi bắt đầu test. Container tự dọn.
- Wrangler **4.171.0** `deploy --dry-run` qua với **67** tệp tĩnh. Đã xóa bản tải tạm. Không gọi model thật, không push và không deploy.
