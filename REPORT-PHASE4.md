# Phase 4 · Sắp xếp chữ và viết câu

- **Sắp xếp chữ cái** hiển thị nghĩa Việt, loại từ và số chữ cái. Cụm từ giữ nguyên dấu cách và gạch nối. Có phím tắt, gợi ý, xem đáp án, phát âm nếu trình duyệt hỗ trợ và tổng kết lỗi. Thẻ thiếu nghĩa hoặc từ có ký tự không hỗ trợ được đếm riêng. Bài này giữ nguyên level và lịch ôn.
- **Viết câu** kiểm tra tại chỗ trước. Khách có thể tiếp tục sau bước này. Tài khoản đăng nhập có thể nhận nhận xét bằng tiếng Việt qua `POST /api/check-sentence`. Lỗi mạng, timeout và hết lượt vẫn cho tiếp tục. Khi lưu câu tự viết hoặc câu đã sửa, giao diện hiện câu cũ và hỏi xác nhận. Lưu qua thao tác cập nhật nội dung có kiểm tra phiên bản từ Phase 3.
- Migration `supabase/20261204_vocabulary_letter_review.sql` bổ sung điều kiện chọn thẻ cho bài sắp xếp chữ. Các file SQL Phase 1 và 2 giữ nguyên.

## Đặc tả các route Worker cũ

Hai test đỏ ở lượt trước đi qua cùng một lỗi. Sau khi tách xác thực, `worker/lessons.mjs` vẫn gọi biến `userId` đã chuyển đi khi kiểm tra UUID của bài. Đã dùng lại regex UUID chung. Hai assert ban đầu giữ nguyên.

`tests/worker-auth-parity.test.mjs` lấy hai module Worker cũ trực tiếp từ commit `c3525ee` bằng Git. Harness chạy 37 kịch bản với cùng request và phản hồi Supabase giả lập trên bản cũ và nhánh này. Test so sánh status, body nguyên văn, toàn bộ header của `Response` và trace gọi upstream. Cần Git có object `c3525ee` để chạy bộ này. Header do Cloudflare thêm trên mạng thực nằm ngoài phạm vi kiểm tra.

| Route | Kết quả và phạm vi |
| --- | --- |
| `GET /api/auth/config` | Khớp khi có hoặc thiếu cấu hình, và khi gọi sai phương thức. |
| `POST /api/auth/username-login` | Khớp khi thành công, sai phương thức hoặc Origin, dữ liệu lỗi, thiếu cấu hình, giới hạn, username không tồn tại và các phản hồi lỗi từ Supabase lookup hoặc token. |
| `POST /api/lessons` | Khớp khi tạo bằng YouTube hoặc audio, UUID sai, sai Origin, sai phương thức, thiếu hoặc hết phiên, tài khoản upstream không hợp lệ, lỗi mạng, hết dung lượng và lỗi Supabase. |
| `PUT /api/lessons/:id/audio` | Khớp khi tải audio và xác nhận hoàn tất. Test bài nghe hiện có vẫn kiểm tra upload bị gián đoạn, sai kích thước và retry. |
| `PATCH /api/lessons/:id` | Khớp khi cập nhật timing. |
| `DELETE /api/lessons/:id` | Khớp khi xóa bài và audio. |
| `POST /api/lessons/recover` | Khớp khi khôi phục bài chờ xử lý và khi thiếu phiên. |
| Supabase Auth, danh sách bài, signed URL và tiến độ | Trình duyệt gọi trực tiếp Supabase. Bộ đặc tả Worker kiểm tra `/auth/v1/user` và `/rest/v1/rpc/dicta_online_apply_progress` chỉ trả asset 404 nếu gửi nhầm đến Worker. Luồng OAuth, đăng nhập email, làm mới phiên và tiến độ thật qua Supabase nằm ngoài phép đối chiếu HTTP này. Test Node của phiên/tiến độ và SQL tiến độ đều qua. |
| `POST /api/check-sentence` | Route mới, kiểm tra riêng bằng provider giả và SQLite cục bộ. |

Với bài nghe, thiếu phiên và phiên hết hạn đều trả `401`. Upstream Auth `403` hoặc `429` cũng ánh xạ sang `401`. Upstream `500` hoặc lỗi mạng trả `503`, đúng như `c3525ee`. Việc tách `worker/session.mjs` cho hai tính năng dùng cùng một bước xác minh bearer với `/auth/v1/user`, cùng kiểm tra URL, publishable key và UUID, trong khi handler vẫn trả thông báo phù hợp ngữ cảnh. Phương án ít thay đổi hơn là thêm một hàm xác thực riêng cho chấm câu và giữ handler cũ, đổi lại hai chỗ phải duy trì cùng quy tắc. Giữ hàm dùng chung sau khi test đặc tả qua.

## Workers AI và hạn mức

- Model ghim `@cf/meta/llama-3.3-70b-instruct-fp8-fast` chạy trong hạn mức Workers Free. Tài khoản Cloudflare có 10.000 Neurons mỗi ngày UTC. Staging và production cùng tài khoản dùng chung phần này. Các trần trong ứng dụng nằm ở từng Worker. `wrangler dev` mặc định có thể gọi AI từ xa. Xem hướng dẫn **Workers plans**, **Workers AI → Usage / Analytics** và cấu hình staging trong [runbook](VOCAB-ROLLOUT.md). [Giá Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Model](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) · [Local development](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/)
- `wrangler.jsonc` đặt 30 lượt/người/ngày, 5 lượt/người trong 60 giây trượt và 100 lần **gọi model**/Worker/ngày. Mỗi lần thử lại vì JSON sai cũng tính vào 100. Một Durable Object SQLite của mỗi Worker giữ bộ đếm và kiểm tra, giữ chỗ bằng cùng giao dịch trước mỗi lần gọi. Test chạy 105 cache miss đồng thời xác nhận chỉ 100 lượt vào model. Cache theo hash tài khoản, model, từ, nghĩa và câu đã chuẩn hóa, TTL bảy ngày. Cache hit và các yêu cầu trùng đang chạy dùng lại kết quả.
- Mã Workers AI `3036` đánh dấu hết hạn mức trong Durable Object đến 00:00 UTC (07:00 Việt Nam). Yêu cầu mới trả `429`, giao diện báo **Hôm nay đã hết lượt chấm bằng AI** và dùng kiểm tra cục bộ. Các lượt AI đã bắt đầu có thể vẫn trả về. Mã `3040` báo hết năng lực tạm thời và dùng fallback, không khóa cả ngày. [Mã lỗi Workers AI](https://developers.cloudflare.com/workers-ai/platform/errors/)
- Adapter xử lý lỗi riêng của provider và trả JSON thô qua `run`. Worker dùng chung phần xác thực, giới hạn, cache, timeout 10 giây, kiểm schema và một lần thử lại khi đầu ra sai. Muốn thêm Gemini, bổ sung adapter vào registry và đổi cấu hình. Worker không ghi log câu. Cache chứa hash, kết quả có cấu trúc và thời hạn.
- Với prompt thật gồm dữ liệu phân tách, hướng dẫn chống chèn chỉ dẫn và JSON Schema, 40 fixture có trung bình 1.364 byte. Dùng giả định 3 byte/token cộng 20 token định dạng, khoảng 475 token đầu vào và tối đa 240 đầu ra. Giá công bố là 26.668 Neurons/triệu token đầu vào và 204.805 Neurons/triệu token đầu ra. Ước tính **62 Neurons/lần**, khoảng **6.200 Neurons cho 100 lần** tương tự. Đây là ước tính cho fixture. Dùng Workers Free để tránh phí vượt hạn mức. Các app khác trong tài khoản vẫn tiêu cùng quỹ. [Bảng giá theo model](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Giữ giới hạn 240 token cho đến khi có kết quả model thật. Phản hồi endpoint gửi kích thước đầu ra và số token `usage` nếu binding báo, kể cả lần thử lại đã trả dữ liệu. Script báo từng độ dài và tính Neurons từ token đo được. Cache hit không báo token tiêu thụ. Chưa có số đo thực tế trên 40 câu để kết luận mức thấp hơn có đủ. Bộ test chỉ dùng model giả.

## Chạy đánh giá khi đã duyệt

Bộ mẫu có 40 câu, gồm 10 đúng, 15 sai ngữ pháp, 5 sai nghĩa, 5 xen tiếng Việt và 5 có chỉ dẫn thử nghiệm. Đoạn đầu chỉ in dự toán. Với 25 câu đầu, dự toán là khoảng **1.546 Neurons** cho một lần gọi/câu hoặc **3.091 Neurons** nếu mọi câu đều cần gọi lại. URL phải là Worker staging bạn định thử. Lấy access token của tài khoản staging đang đăng nhập qua header Authorization của một request Dicta trong DevTools và nhập vào dấu nhắc ẩn sau khi duyệt.

```powershell
$env:SENTENCE_EVAL_URL = Read-Host 'Origin HTTPS của Worker staging'
$evalProgress = Join-Path $env:TEMP 'dicta-sentence-eval.jsonl'
node scripts/evaluate-sentences.mjs --progress $evalProgress --limit 25

# Chỉ chạy đoạn sau khi đã xem dự toán và duyệt đánh giá thật
$env:SENTENCE_EVAL_TOKEN = Read-Host -MaskInput 'Access token staging'
try {
  node scripts/evaluate-sentences.mjs --progress $evalProgress --limit 25 --confirm
} finally {
  Remove-Item Env:SENTENCE_EVAL_TOKEN -ErrorAction SilentlyContinue
}
```

Dùng lại tệp tiến độ sau 00:00 UTC với cùng tài khoản và token còn hiệu lực. Script chờ 13 giây giữa các request và dừng khi gặp `429`. Báo cáo in độ chính xác, số mẫu chèn chỉ dẫn có dấu hiệu làm theo (mục tiêu 0), phản hồi JSON lỗi, thời gian trung bình, giải thích tiếng Việt và số đo token nếu có. Mẫu bị lỗi HTTP được liệt kê riêng khỏi mẫu phân loại được. Kiểm tra 0 trên toàn bộ 5 mẫu có phản hồi quan sát được và đọc nhận xét trước khi kết luận. Tệp tiến độ lưu kết quả của bộ mẫu và không lưu access token.

Ví dụ gọi một câu trong PowerShell bằng `curl.exe` sau khi đã duyệt, dùng cùng hai biến môi trường. Lệnh gửi nội dung và header qua stdin.

```powershell
$origin = ([uri]$env:SENTENCE_EVAL_URL).GetLeftPart([System.UriPartial]::Authority)
@"
url = "$origin/api/check-sentence"
request = "POST"
header = "Authorization: Bearer $env:SENTENCE_EVAL_TOKEN"
header = "Origin: $origin"
header = "Content-Type: application/json"
data = "{\"word\":\"apply\",\"meaningVi\":\"apply for a position\",\"sentence\":\"I will apply for this position.\"}"
"@ | curl.exe --silent --show-error --config -
```

## Wrangler trên staging

Chạy SQL `20261204_vocabulary_letter_review.sql` sau các migration Phase 3 trong project **Supabase staging**. Làm theo phần Worker thử của [runbook](VOCAB-ROLLOUT.md) để tạo bản sao TEMP với tên `dicta-rollout-xxxxxxxx`, project Supabase riêng, key riêng và token Cloudflare chỉ cho staging. Workers AI dùng binding, không cần API key Google hay secret AI. Khi bạn duyệt staging, các lệnh của Wrangler chạy từ bản sao đó với `$workerName` và `$configPath` của staging.

```powershell
npx --package wrangler@4.171.0 wrangler deploy --dry-run --config $configPath
npx --package wrangler@4.171.0 wrangler secret put SUPABASE_PUBLISHABLE_KEY --config $configPath --name $workerName
npx --package wrangler@4.171.0 wrangler secret put SUPABASE_SECRET_KEY --config $configPath --name $workerName
npx --package wrangler@4.171.0 wrangler deploy --config $configPath --name $workerName
```

Thử lần lượt bằng tài khoản thử và khách. Mở **Ôn tập → Sắp xếp chữ cái** cho một từ một chữ, một từ lặp chữ và một cụm có khoảng trắng. Thử bàn phím, chạm, gợi ý và xem đáp án. Kiểm tra câu ngắn bị chặn, câu thiếu dấu vẫn đi tiếp, mất mạng vẫn tiếp tục được, bấm liên tiếp chỉ gửi một yêu cầu. Chỉ khi xác nhận lưu mới thay ví dụ của thẻ. Đối chiếu lịch ôn trước và sau phiên. Với hai thiết bị, sửa thẻ ở thiết bị thứ nhất rồi thử lưu ví dụ ở phiên bản cũ trên thiết bị thứ hai để kiểm tra xung đột.

## Dung lượng Supabase Free

Chạy `pwsh -NoProfile -File tests/run-vocabulary-sql.ps1 -Benchmark` trên PostgreSQL 18.6. Benchmark dùng database mới trong container để tránh cộng các trang đã cấp phát từ bộ test rollback. Mẫu có 20.000 thẻ, 11 bộ (gồm bộ hệ thống), 5.000 lần nhập có biên nhận và 1.000 lần ôn có biên nhận. `pg_total_relation_size` tính cả TOAST và chỉ mục của bảng. Tổng dung lượng chỉ tính các chỉ mục một lần. MB ở đây bằng 1.000.000 byte.

| Bảng | Tổng MB | Chỉ mục và MB |
| --- | ---: | --- |
| `auth.users` | 0,0328 | `users_pkey` 0,0164 |
| `dicta_card_schedule` | 4,4155 | `dicta_card_schedule_due` 1,5483 · `dicta_card_schedule_pkey` 1,0568 |
| `dicta_cards` | 16,0809 | `dicta_cards_identity` 3,2850 · `dicta_cards_library_active` 1,0076 · `dicta_cards_library_search` **5,4804** (GIN trigram) · `dicta_cards_pkey` 1,0076 · `dicta_cards_purge` 0,0082 · `dicta_cards_search` **2,4330** (GIN tìm kiếm toàn văn) |
| `dicta_deck_cards` | 5,0627 | `dicta_deck_cards_by_card` 1,0076 · `dicta_deck_cards_pkey` 2,3265 |
| `dicta_decks` | 0,0819 | `dicta_decks_library_name`, `dicta_decks_pkey`, `dicta_decks_root_name`, `dicta_decks_system` đều 0,0164 |
| `dicta_online_audio_reservations` | 0,0164 | `dicta_online_audio_reservations_pkey` 0,0082 |
| `dicta_online_lessons` | 0,0164 | `dicta_online_lessons_pkey` 0,0082 |
| `dicta_online_progress_receipts` | 0,0082 | `dicta_online_progress_receipts_pkey` 0,0082 |
| `dicta_online_state` | 0,0328 | `dicta_online_state_pkey` 0,0164 |
| `dicta_online_usernames` | 0,0246 | `dicta_online_usernames_pkey`, `dicta_online_usernames_username_key` đều 0,0082 |
| `dicta_vocab_merge_plans` | 0,0164 | `dicta_vocab_merge_plans_pkey` 0,0082 |
| `dicta_vocab_migrations` | 0,0328 | `dicta_vocab_migrations_pkey` 0,0164 |
| `dicta_vocab_receipts` | 1,5565 | `dicta_vocab_receipts_pkey` 0,4096 |
| `dicta_vocab_removed_memberships` | 0,0246 | `dicta_vocab_removed_memberships_card`, `dicta_vocab_removed_memberships_pkey` đều 0,0082 |
| `storage.buckets` | 0,0328 | `buckets_pkey` 0,0164 |
| `storage.objects` (bootstrap cục bộ) | 0,0082 | — |

**Từ vựng chiếm 27,2712 MB, bằng 5,454% của 500 MB.** `pg_database_size` tăng từ 8,8204 MB lên 35,8078 MB. Dung lượng thực tế thay đổi theo độ dài họ từ, giới từ và ví dụ, số bộ mỗi thẻ thuộc về, lịch sử cập nhật, autovacuum và bản `value.words` được giữ lại trên tài khoản migrate. Kết quả này dùng thẻ mẫu ngắn và chưa tính dữ liệu riêng khác của project. [Hạn mức Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase)

Biên nhận tăng từ **0,0164 MB** lên **1,3189 MB** sau 5.000 lượt nhập (**+1,3025 MB**), rồi **1,5565 MB** sau 1.000 lượt ôn (**+0,2376 MB**). [Bản nháp migration cộng thêm](supabase/proposals/vocabulary_receipt_retention.sql) đề xuất giữ **90 ngày**, thêm dấu thời gian, chỉ mục và hàm dọn theo lô dành riêng cho service role. Trước khi chạy phải chốt cách xử lý queue offline quá 90 ngày và thao tác còn phụ thuộc biên nhận cũ, rồi kiểm tra replay và RLS trên staging. Dọn qua job riêng sau khi duyệt và theo dõi mức dùng lại trang sau autovacuum. Bản nháp nằm ngoài trình tự migration và chưa được áp dụng.

Thời gian SQL cục bộ ở lần đo này là 2,78 giây cho 5.000 lượt nhập, 150 ms cho 1.000 lượt ôn, 27 ms lấy ngữ cảnh, 89 ms lấy 50 thẻ của một bộ, 17 ms tìm theo từ khóa và 6 ms tạo hàng đợi đến hạn.

## Xác minh

- `node --test` qua **138/138**. Kiểm tra cú pháp **64** module và `git diff --check` qua.
- Toàn bộ **8** bộ SQL chức năng và benchmark qua trên PostgreSQL 18.6 cục bộ. Container đã tự dọn.
- `wrangler@4.171.0 deploy --dry-run` qua với **67** tệp tĩnh, nhận binding AI và Durable Object SQLite. Lượt đầu đóng gói thành công nhưng bước dọn gặp dấu phân cách cuối ở đường dẫn TEMP. Đã xác minh đúng thư mục, chạy lại từ cache offline và dọn thành công.
- Không gọi model thật, không push, không deploy và không ghi Supabase production. Phase 5 chờ xác nhận riêng.
