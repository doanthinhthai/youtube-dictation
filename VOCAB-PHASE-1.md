# Phase 1 · An toàn dữ liệu từ vựng

## Quy tắc ôn và dữ liệu

| Level đang luyện | Nếu đúng toàn bộ | Ngày ôn kế tiếp |
| --- | --- | --- |
| 1 | Lên level 2 | Sau 3 ngày |
| 2 | Lên level 3 | Sau 7 ngày |
| 3 | Lên level 4 | Sau 14 ngày |
| 4 | Lên level 5 | Sau 30 ngày |
| 5 | Giữ level 5 | Sau 30 ngày |

Thẻ mới bắt đầu ở level 1. Bài kiểm tra gồm gõ từ tiếng Anh dựa vào nghĩa, gõ từng từ trong họ theo nghĩa và từ loại, rồi điền giới từ vào từng chỗ trống. Sai bất kỳ mục nào thì giữ level và để hạn ôn là hôm nay. Lật thẻ và gõ từ nhanh không đổi level. Thẻ cần nghĩa, ít nhất một từ cùng họ và một mẫu giới từ để luyện lên level.

Họ từ có trường {word, part, note}. Mẫu giới từ có {phrase, meaning, prompt, answer}. Bản cũ có thể chỉ chứa {prompt, answer}. Với cụm nhập mới, app tách token chữ cái tiếng Anh. Nếu gặp chuỗi token của từ chính thì chọn giới từ đầu tiên thuộc danh sách nhận diện ngay sau chuỗi đó hoặc xa hơn. Nếu thiếu từ chính thì bắt đầu tìm từ token thứ hai. Nếu không có ứng viên ở đoạn đang tìm, app chọn giới từ cuối trong cả cụm. Khi chỉ sửa nghĩa của cụm đã lưu, app giữ chỗ trống cũ.

Worker cấp cấu hình public và hỗ trợ đăng nhập tên người dùng. Worker tra email bằng secret phía máy chủ. Supabase Auth xác thực mật khẩu và cấp phiên. Google dùng Supabase Auth. Browser dùng publishable key và phiên Supabase để gọi Data API. RPC lấy chủ sở hữu từ auth.uid(). RLS lọc người đọc theo tài khoản, policy có WITH CHECK, và app ghi qua RPC. Khóa ngoại kép buộc thẻ và bộ trong cùng một liên kết thuộc cùng chủ sở hữu. Phase 1 dùng cấu hình và secret hiện có.

## Đồng bộ và xung đột

Nội dung trong dicta_cards và lịch ở dicta_card_schedule có version riêng. Sửa nghĩa và chấm ôn có thể đến theo bất kỳ thứ tự nào. Nếu hai thiết bị sửa nội dung với cùng version, máy chủ chấp nhận lượt đến trước. Thiết bị còn lại báo **Thẻ đã được sửa trên thiết bị khác** và giữ bản sửa, kể cả các thao tác offline phụ thuộc vào bản sửa đó. Chọn **Tải bản nháp**, rồi **Tải dữ liệu mới nhất** để đối chiếu và nhập lại phần cần giữ. Biên nhận id thao tác ngăn các lượt gửi lại áp dụng lần thứ hai.

Giới hạn tài khoản gồm 20.000 thẻ và 200 bộ, tính cả bộ hệ thống và thẻ đang xóa mềm. Khóa trùng dùng từ chính, từ loại và nghĩa đã chuẩn hóa Unicode, hoa thường, khoảng trắng và dấu nháy. Khi vắng từ loại, hệ thống dùng dạng từ như từ đơn hoặc cụm từ. Chỉ mục GIN với cấu hình simple hỗ trợ tìm theo token tiếng Anh và tiếng Việt mà không cần bộ tách theo ngôn ngữ. Giao diện Phase 1 vẫn dùng tìm kiếm sổ tay hiện hành. Cloud trả tối đa 500 thẻ mỗi trang, giao diện hiển thị tiếp từng nhóm 80 thẻ.

## Kiểm tra

Chạy từ thư mục gốc trên nhánh Phase 1.

~~~powershell
$testFiles = @(Get-ChildItem tests -Filter '*.test.mjs' | Select-Object -ExpandProperty FullName)
node --test @testFiles
pwsh -NoProfile -File tests/run-vocabulary-sql.ps1
npx wrangler deploy --dry-run
~~~

Bộ SQL dùng Docker với image postgres:18.6 đã có sẵn. Container vô hiệu hóa mạng, không mở cổng và tự dừng sau khi chạy. Script dựng phần tối thiểu của Auth và Storage để chạy schema cùng các test. Chỉ dùng bootstrap này cho cơ sở dữ liệu thử nghiệm.

Để tự thử luồng giao diện có đăng nhập, dùng Worker và một project Supabase thử nghiệm đã áp dụng các file SQL nền cùng migration Phase 1. Khai báo SUPABASE_PUBLISHABLE_KEY và SUPABASE_SECRET_KEY qua .dev.vars cục bộ hoặc Wrangler secret trong môi trường thử nghiệm. Cập nhật SUPABASE_URL ở Worker và URL public trong dist/config.js cho khớp môi trường đó. Nếu thử OAuth, cấu hình redirect cho địa chỉ thử nghiệm.

1. Trong chính tab khách, thêm thẻ, luyện nghe, đăng nhập và bấm **Nhập dữ liệu**. Thử lần lượt chỉ từ vựng, chỉ tiến độ nghe, rồi cả hai. Tắt mạng khi nhập, sau đó kết nối lại. Khi đồng bộ xong, tải lại và kiểm tra không có bản ghi trùng.
2. Xóa một thẻ và bấm **Hoàn tác** trong 8 giây bằng chuột, cảm ứng hoặc bàn phím. Nghĩa, level và lịch ôn phải trở lại. Xóa một thẻ khác, để hết thời gian rồi tải lại. Thẻ đó phải còn ẩn.
3. Chặn request đọc từ vựng ở hồ sơ trình duyệt thử nghiệm chưa có cache. Sổ tay phải báo lỗi và hiện **Thử lại**. Với hồ sơ đã có cache, sửa thẻ khi mất mạng, kiểm tra trạng thái **Đã lưu trên máy, chờ đồng bộ** rồi kết nối lại và kiểm tra **Đã đồng bộ**.
4. Mở cùng thẻ bằng cùng tài khoản trên hai thiết bị hoặc hai hồ sơ trình duyệt. Thiết bị A sửa nghĩa. Thiết bị B dùng thẻ đã mở để làm đủ 3 phần ôn. Tải lại và kiểm tra nghĩa của A cùng level/hạn ôn của B. Thử đảo thứ tự gửi. Sau đó để cả hai sửa nghĩa trên cùng version, kiểm tra thông báo xung đột và bản nháp của lượt gửi sau.
5. Tạo cùng cách viết với nghĩa hoặc từ loại khác để kiểm tra cảnh báo và quyền lưu. Sau đó thử lưu đúng cả ba trường đã chuẩn hóa, kể cả từ hai thiết bị, để kiểm tra DB chặn trùng.

## Sao lưu và chuyển đổi production sau khi được duyệt

1. Làm theo [quy trình sao lưu và diễn tập khôi phục](VOCAB-ROLLOUT.md#sao-lưu-database-auth-và-audio). Hai lệnh dưới là cú pháp `--linked` của phiên bản CLI trước. Kiểm tra project ref rồi lưu schema và dữ liệu vào một thư mục riêng ngoài Git. Dùng thêm bản Auth và audio nếu cần khôi phục toàn dự án.

~~~powershell
supabase db dump --linked --schema public --file "C:\path\to\private-backup\dicta-schema.sql"
supabase db dump --linked --schema public --data-only --use-copy --file "C:\path\to\private-backup\dicta-data.sql"
~~~

2. Chọn thời điểm chuyển khi người học đã đồng bộ các thiết bị đang chỉnh sửa. Chạy supabase/vocab-rollout-preflight.sql, rồi áp dụng supabase/20261204_vocabulary.sql và supabase/20261204_vocabulary_rollout.sql theo thứ tự, mỗi file schema **một lần**. Khi cả hai schema sẵn sàng, mới gộp nhánh đã duyệt vào main để deploy frontend. Việc chép theo tài khoản có thể chạy lại. Tài khoản có khóa words dùng kho cũ đến khi chuyển thành công. Frontend mới tự khởi tạo kho bảng cho tài khoản chưa có khóa words.
3. Chuyển thử một tài khoản sau khi frontend mới đã chạy. Thay ACCOUNT_UUID bằng UUID lấy từ Supabase Authentication. Chạy báo cáo chỉ đọc và xem trước phương án gộp nếu có thẻ trùng. Quy trình có hướng dẫn staging, xuất bản sao trước khi gộp và checklist Data API. [Hướng dẫn chuẩn bị rollout](VOCAB-ROLLOUT.md)

Hàm chuyển khóa theo tài khoản và hàng tiến độ, dùng lại id thẻ, tạo bộ theo topic hoặc dùng **Chưa phân loại**, rồi đối chiếu checksum các trường và số bản ghi trước khi bật cờ.

~~~sql
select public.dicta_vocab_migrate('ACCOUNT_UUID'::uuid);

select m.user_id, m.active, m.card_count, m.verified_at,
       m.checksum = md5(coalesce(s.value->'words', '[]'::jsonb)::text) as backup_matches,
       (select count(*) from public.dicta_cards c where c.user_id = m.user_id) as cards,
       (select count(*) from public.dicta_card_schedule t where t.user_id = m.user_id) as schedules
from public.dicta_vocab_migrations m
join public.dicta_online_state s using (user_id)
where m.user_id = 'ACCOUNT_UUID'::uuid;
~~~

Kiểm tra các cột đếm trước khi thêm/xóa thẻ thử. Nếu trùng id, trùng danh tính thẻ, vượt giới hạn hoặc hỏng cấu trúc thì hàm rollback cho riêng tài khoản đó. Tài khoản có nhóm trùng có thể dùng phương án gộp đã kiểm tra và được xác nhận. Bản nguồn cũ vẫn đủ để đối chiếu. Chuyển các tài khoản còn lại theo đợt sau khi thử đạt.

~~~sql
select s.user_id
from public.dicta_online_state s
left join public.dicta_vocab_migrations m using (user_id)
where s.value ? 'words' and m.user_id is null;
~~~

4. Sau khi xác nhận rollout, bật pg_cron trên Supabase và chạy supabase/vocabulary-maintenance.sql bằng quyền quản trị. Job xóa hẳn các thẻ đã xóa mềm hơn 30 ngày. Kiểm tra cron.job và cron.job_run_details.

## Quay lại

Đồng bộ thiết bị có thể truy cập. Vào **Cài đặt → Xuất sao lưu từ vựng JSON** hoặc dùng lệnh export trong hướng dẫn rollout. JSON chứa thẻ, bộ, liên kết, lịch và bản nguồn từ vựng. Nếu cần giữ biên nhận đồng bộ, sao lưu bảng đó với database dump. Sau khi kiểm tra file, tắt cờ theo tài khoản trong một giao dịch.

~~~sql
begin;
select public.dicta_vocab_lock('ACCOUNT_UUID'::uuid);
update public.dicta_vocab_migrations set active = false where user_id = 'ACCOUNT_UUID'::uuid;
commit;
~~~

Tải lại để xem bản sao cũ ở chế độ chỉ đọc. Mọi thay đổi từ sau thời điểm chuyển vẫn nằm trong bảng mới. Tiến độ nghe tiếp tục lấy từ bản ghi hiện tại. Để quay lại bảng mới, chạy giao dịch tương tự với active = true. Các thao tác từ vựng offline tồn đọng từ phiên bản cũ được giữ ở trình duyệt để tải xuống và đối chiếu, tránh dùng cả thẻ cũ để ghi đè thay đổi sau khi chuyển.

- [Sao lưu Supabase](https://supabase.com/docs/guides/platform/backups)
- [Lệnh Supabase CLI db dump](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)
- [Row Level Security của Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
