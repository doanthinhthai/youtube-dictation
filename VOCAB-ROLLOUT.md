# Chuẩn bị rollout từ vựng

## Thứ tự chuyển production sau khi duyệt

1. Kiểm tra bản PostgreSQL trong Supabase Dashboard → SQL Editor bằng supabase/vocab-rollout-preflight.sql. Sao lưu theo runbook Phase 1. Để các thiết bị đồng bộ dữ liệu offline trước thời điểm chuyển.
2. Chạy các file schema trong phần dưới theo đúng thứ tự và kiểm tra rollout_tools_present. Ở bước này chỉ thêm schema và công cụ. Chưa gọi dicta_vocab_migrate cho tài khoản đang dùng kho cũ.
3. Sau khi schema sẵn sàng, mới gộp nhánh đã duyệt vào main để Cloudflare tự deploy. Thử mở kho cũ bằng frontend mới và kiểm tra tiến độ nghe. Nếu frontend được phục vụ trước schema, mã hiện có dùng kho cũ khi Supabase trả PGRST202 cho RPC trạng thái. Chức năng xuất bản sao đầy đủ cần schema mới.
4. Dùng report cho một tài khoản thử. Chuẩn bị phương án gộp nếu cần và thực hiện xác nhận chỉ cho tài khoản đó. Chạy migration theo tài khoản, tải lại frontend, đối chiếu lịch ôn, nghĩa, bộ và tiến độ nghe. Chuyển tiếp theo đợt sau khi thử đạt.

Cờ nằm trong public.dicta_vocab_migrations.active. Mặc định của một dòng mới là true. Nếu chưa có dòng và value.words tồn tại thì frontend dùng kho cũ. Nếu chưa có dòng và không có khóa words, lần đọc dicta_vocab_state của frontend mới sẽ khởi tạo kho bảng. active=false trên tài khoản đã chuyển mở bản cũ chỉ đọc.

## Supabase thử nghiệm

1. Tạo project Supabase riêng, lưu project ref staging và mật khẩu database. Trong SQL Editor chạy supabase/vocab-rollout-preflight.sql hoặc lệnh sau để xem phiên bản.

~~~sql
show server_version;
~~~

Schema cần PostgreSQL từ 13 với UTF-8. NORMALIZE/NFKC và gen_random_uuid() lõi có từ PostgreSQL 13. Chạy trên phiên bản tương ứng ở staging trước khi dùng production. PostgreSQL trong Docker không xác định phiên bản project Supabase nào.

2. Trong SQL Editor của **project staging**, chạy mỗi file riêng theo thứ tự. Mở từng file trong repo để dán vào SQL Editor.

| Thứ tự | File trong Supabase |
| --- | --- |
| 1 | online.sql |
| 2 | auth.sql |
| 3 | 20261125_progress.sql |
| 4 | 20261125_private_lessons.sql |
| 5 | 20261204_vocabulary.sql |
| 6 | 20261204_vocabulary_rollout.sql |
| 7 | 20261204_vocabulary_library.sql |
| 8 | 20261204_vocabulary_review.sql |
| 9 | 20261204_vocabulary_review_snapshot.sql |
| 10 | 20261204_vocabulary_content_patch.sql |
| 11 | 20261204_vocabulary_letter_review.sql |

Chạy lại preflight. Cả vocabulary_compatible, vocabulary_schema_present và rollout_tools_present phải là true. tests/sql/local-bootstrap.sql chỉ dùng với Docker thử nghiệm vì Supabase đã cung cấp Auth, Storage và role thật.

3. Tạo hai tài khoản email trên **project staging**.

   1. Mở **Authentication → Sign In / Providers → Email** và bật Email nếu đang tắt.
   2. Mở **Authentication → Users → Add user → Create new user**. Nhập email và mật khẩu của A, chọn **Auto Confirm User**, rồi tạo. Lặp lại với email và mật khẩu khác cho B. Sao chép UUID của từng tài khoản từ danh sách Users.
   3. Nếu dùng A để thử kho cũ, nạp dữ liệu vào A trước khi A đăng nhập app. Sau đó mở app bằng hai hồ sơ trình duyệt riêng. Chọn **Đăng nhập**, điền email đầy đủ và mật khẩu của A hoặc B. App gửi email trực tiếp tới Supabase Auth, nên hai tài khoản thử có thể dùng ngay mà chưa đặt tên người dùng.

### Nạp kho cũ cho tài khoản A

Để lấy dữ liệu thật, chạy câu **SELECT** này trong SQL Editor **production** với UUID của tài khoản nguồn. Câu lệnh chỉ xuất mảng `value.words` và giữ nguyên ID, level, hạn ôn. Giữ kết quả riêng vì có thể chứa ghi chú thật.

~~~sql
select replace(encode(convert_to((value->'words')::text, 'UTF8'), 'base64'), chr(10), '') as words_b64
from public.dicta_online_state
where user_id = 'SOURCE_UUID'::uuid
  and jsonb_typeof(value->'words') = 'array';
~~~

Sao chép riêng giá trị `words_b64`. Chuyển sang SQL Editor **staging**, thay UUID bằng UUID của A và dán giá trị đó vào chỗ `PASTE_WORDS_BASE64`. Lệnh chỉ chèn cho A chưa có hàng trạng thái và chưa chuyển kho. Nếu A đã đăng nhập và tự khởi tạo kho bảng, hãy chọn một tài khoản thử mới.

~~~sql
do $seed$
declare
  owner_id uuid := 'STAGING_A_UUID'::uuid;
  words jsonb := convert_from(decode('PASTE_WORDS_BASE64', 'base64'), 'UTF8')::jsonb;
begin
  if jsonb_typeof(words) is distinct from 'array' then
    raise exception 'Expected a JSON array of legacy words';
  end if;
  if exists(select 1 from public.dicta_vocab_migrations where user_id = owner_id) then
    raise exception 'Choose a staging user that has not migrated';
  end if;
  insert into public.dicta_online_state(user_id, value)
    values (owner_id, jsonb_build_object('words', words));
end $seed$;
~~~

Nếu SELECT không trả mảng hoặc dữ liệu thật không có nhóm trùng để thử `apply`, dùng tài khoản staging mới và cặp thẻ mẫu sau. Chạy `report` rồi `preview` cho UUID staging. Khi đã kiểm tra lựa chọn thẻ giữ lại, chạy `apply` theo mục bên dưới. Lệnh chỉ ghi phương án vào staging. Việc chuyển kho là bước riêng.

~~~sql
insert into public.dicta_online_state(user_id,value)
values ('ACCOUNT_A_UUID'::uuid, '{"words":[
  {"id":"a-word-1","word":"apply","note":"ứng tuyển","topic":"TOEIC","context":"Apply for this job.","level":2,"due":"2027-01-02"},
  {"id":"a-word-2","word":"APPLY","note":"ỨNG TUYỂN","topic":"Interviews","level":4,"due":"2027-02-03"}
]}'::jsonb);
~~~

Có thể thử A với kho cũ và B đã chuyển. Tài khoản B không có khóa words sẽ tự khởi tạo kho bảng khi vào frontend mới.

## Worker thử từ nhánh hiện tại

Tại PowerShell trong thư mục repo, trên nhánh rollout đang cần kiểm tra, tạo bản sao chạy thử trong TEMP và đổi cả URL ở frontend lẫn Worker. Trình duyệt chỉ chấp nhận cấu hình Worker khi hai URL khớp.

~~~powershell
$branch = git branch --show-current
if ($branch -notmatch '^codex/vocab-(library|phase[2-5])$') { throw 'Mở nhánh rollout cần kiểm tra trước' }
$cfg = Get-Content -Raw wrangler.jsonc | ConvertFrom-Json -AsHashtable
$testUrl = (Read-Host 'URL project Supabase staging').Trim()
if ($testUrl -notmatch '^https://[a-z0-9-]+\.supabase\.co$' -or $testUrl -eq $cfg.vars.SUPABASE_URL) {
  throw 'Cần một project staging khác production'
}
$stamp = [guid]::NewGuid().ToString('N').Substring(0,8)
$testFolder = Join-Path ([IO.Path]::GetTempPath()) "dicta-rollout-$stamp"
New-Item -ItemType Directory -Path $testFolder | Out-Null
Copy-Item -LiteralPath @('dist','worker','wrangler.jsonc') -Destination $testFolder -Recurse
Set-Location -LiteralPath $testFolder
$cfg.name = "dicta-rollout-$stamp"
$cfg.vars.SUPABASE_URL = $testUrl
if ($cfg.vars.Contains('DICTA_SENTENCE_AI_PROVIDER')) { $cfg.vars.DICTA_SENTENCE_AI_PROVIDER = 'disabled' }
$cfg | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8 wrangler.jsonc
(Get-Content -Raw dist/config.js).Replace(
  (Select-String -Path dist/config.js -Pattern 'https://[a-z0-9-]+\.supabase\.co').Matches[0].Value,
  $testUrl
) | Set-Content -Encoding utf8 dist/config.js
~~~

Tạo .dev.vars **trong thư mục TEMP vừa tạo** bằng trình soạn thảo. Dùng API Keys từ project staging và nhập giá trị thật vào file cục bộ.

~~~dotenv
SUPABASE_PUBLISHABLE_KEY=sb_publishable_STAGING_KEY
SUPABASE_SECRET_KEY=sb_secret_STAGING_KEY
~~~

Chạy tại thư mục TEMP rồi mở http://127.0.0.1:8787. Lệnh npx có thể tải Wrangler nếu máy chưa có bản chỉ định.

~~~powershell
npx --package wrangler@4.171.0 wrangler dev --local --ip 127.0.0.1 --port 8787
~~~

Dùng hai hồ sơ trình duyệt độc lập để thử trên một máy. Lệnh `wrangler dev --local` chạy Worker trên máy bạn, không tải Worker lên Cloudflare.

### Kiểm tra hạn mức chấm câu bằng AI

1. Trong Cloudflare Dashboard, chọn đúng tài khoản rồi mở **Workers & Pages → Workers plans** để xem Workers Free hay Workers Paid. Đối chiếu ở **Billing → Subscriptions** nếu cần xác nhận gói trả phí. Với mục tiêu chi phí bằng 0, giữ Workers Free. Gói Paid có phí thuê bao và có thể tính thêm khi vượt phần miễn phí. [Gói Workers](https://developers.cloudflare.com/workers/platform/pricing/)
2. Trong cùng tài khoản, mở **Workers AI** và xem mục **Usage / Analytics** của Workers AI. Kiểm tra số Neurons đã dùng trong ngày UTC trước và sau mỗi lượt. Worker staging và production có bộ đếm ứng dụng riêng. Cùng một tài khoản Cloudflare thì dùng chung 10.000 Neurons miễn phí mỗi ngày và cùng reset lúc 00:00 UTC, tức 07:00 giờ Việt Nam. [Trang Workers AI](https://dash.cloudflare.com/?to=/:account/ai) · [Hạn mức và giá](https://developers.cloudflare.com/workers-ai/platform/pricing/)
3. Bản sao staging tắt AI mặc định. Khi đã duyệt thử model thật, sửa `DICTA_SENTENCE_AI_PROVIDER` thành `workers-ai` trong `wrangler.jsonc` ở TEMP và chỉnh `DICTA_SENTENCE_GLOBAL_DAILY_LIMIT` cho staging, ví dụ 25 nếu dùng chung tài khoản. Chạy script đánh giá ở chế độ xem dự toán trước, dùng lô nhỏ nếu Neurons còn ít. `wrangler dev` mặc định có thể dùng AI từ xa, nên giữ AI tắt khi kiểm tra cục bộ. [Workers AI với Wrangler](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/)

### Deploy thử qua HTTPS với quyền giới hạn ở Worker staging

1. Trong Cloudflare Dashboard, tạo một Worker mẫu với đúng tên staging đã sinh trong TEMP, dạng `dicta-rollout-xxxxxxxx`. Trong **Account API tokens**, tạo token thuộc tài khoản với quyền **Editor** chỉ trên Worker staging đó. Giữ nguyên routes và custom domain của production. Nếu dashboard chưa có phạm vi từng Worker, dùng một tài khoản Cloudflare riêng cho staging và token chỉ có quyền trong tài khoản đó, hoặc tiếp tục chạy local.
2. Trong `wrangler.jsonc` ở TEMP, kiểm tra URL Supabase staging và đặt hai `namespace_id` rate limit khác production. Chạy đoạn dưới tại TEMP. Wrangler dùng token giới hạn quyền thay cho phiên đăng nhập tương tác. Nhập hai key lấy từ **Supabase staging** khi các lệnh `secret put` yêu cầu. [Phân quyền Worker và Wrangler](https://developers.cloudflare.com/workers/authorization/)

~~~powershell
$configPath = (Resolve-Path wrangler.jsonc).Path
$workerName = (Get-Content -Raw $configPath | ConvertFrom-Json).name
if ($workerName -notmatch '^dicta-rollout-[0-9a-f]{8}$') { throw 'Mở thư mục TEMP của staging trước' }
$env:CLOUDFLARE_ACCOUNT_ID = (Read-Host 'Cloudflare account ID chứa Worker staging').Trim()
$env:CLOUDFLARE_API_TOKEN = Read-Host -MaskInput 'Token chỉ được sửa Worker staging'
try {
  if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[0-9a-f]{32}$' -or -not $env:CLOUDFLARE_API_TOKEN) {
    throw 'Cần account ID và token staging'
  }
  npx --package wrangler@4.171.0 wrangler secret put SUPABASE_PUBLISHABLE_KEY --config $configPath --name $workerName
  if ($LASTEXITCODE -ne 0) { throw 'Chưa lưu được publishable key staging' }
  npx --package wrangler@4.171.0 wrangler secret put SUPABASE_SECRET_KEY --config $configPath --name $workerName
  if ($LASTEXITCODE -ne 0) { throw 'Chưa lưu được secret key staging' }
  npx --package wrangler@4.171.0 wrangler deploy --config $configPath --name $workerName
  if ($LASTEXITCODE -ne 0) { throw 'Chưa deploy được Worker staging' }
} finally {
  Remove-Item Env:CLOUDFLARE_API_TOKEN, Env:CLOUDFLARE_ACCOUNT_ID -ErrorAction SilentlyContinue
}
~~~

### Google OAuth trên staging

1. Trong Google Auth Platform → **Clients**, tạo OAuth client loại **Web application** cho staging. Thêm origin của app thử vào **Authorized JavaScript origins**. Trong **Authorized redirect URIs**, dán callback từ Google provider của Supabase staging, dạng `https://<staging-ref>.supabase.co/auth/v1/callback`. Nếu Google đặt ứng dụng External ở chế độ Testing, thêm các email Google dùng thử trong **Audience → Test users**. [Cấu hình Google cho Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Chế độ Testing của Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)
2. Trong Supabase **staging → Authentication → Sign In / Providers → Google**, bật provider. Dán Google Client ID và Client Secret staging vào đây. Hai giá trị này thuộc cấu hình Supabase Auth.
3. Trong **Authentication → URL Configuration** của Supabase staging, đặt Site URL thành địa chỉ app thử. Thêm chính xác `<origin>/?auth=signin` vào Redirect URLs, ví dụ `http://127.0.0.1:8787/?auth=signin` hoặc URL HTTPS của Worker thử. Dùng đúng origin khi bắt đầu và hoàn tất đăng nhập trong cùng hồ sơ trình duyệt. [Redirect URLs của Supabase](https://supabase.com/docs/guides/auth/redirect-urls)

## Báo cáo, xem trước và xác nhận gộp

Chạy tại **thư mục gốc repo** trong PowerShell. Dùng PostgreSQL client đã có hoặc thêm --docker vào từng lệnh nếu chỉ có Docker và image postgres:18.6. Công cụ nhận kết nối libpq. Trong Supabase Dashboard → Connect → Session pooler của **project staging**, lấy host, port và username. Không đưa thông tin kết nối quản trị vào tài liệu, Git hoặc Worker.

~~~powershell
$env:PGHOST = 'HOST_POOLER_STAGING'
$env:PGPORT = '5432'
$env:PGDATABASE = 'postgres'
$env:PGUSER = 'USER_POOLER_STAGING'
$env:PGSSLMODE = 'require'
$env:PGPASSWORD = Read-Host -MaskInput 'Mật khẩu database staging'
$accountId = 'ACCOUNT_A_UUID'
$planFile = Join-Path $env:TEMP "dicta-plan-$accountId.json"
$backupFile = Join-Path $env:TEMP "dicta-before-merge-$accountId.json"

node tools/vocab-rollout.mjs report --docker --account $accountId
node tools/vocab-rollout.mjs preview --docker --account $accountId --plan-out $planFile
~~~

report và preview dùng giao dịch chỉ đọc. Báo cáo có số thẻ, thẻ lỗi kèm lý do, nhóm trùng gồm dữ liệu gốc của từng thẻ, level, hạn ôn, thẻ được giữ và đích gộp. canMigrate nói về dữ liệu gốc, afterMerge mô tả kết quả dự kiến, migrationReady nói liệu dữ liệu hay phương án đã ghi hiện có đủ để chuyển. Phương án mặc định tính số mục họ từ và giới từ cộng một điểm nếu có ví dụ. Điểm bằng nhau thì ưu tiên level cao hơn, sau đó ưu tiên dòng đứng trước.

Mở tệp phương án. Giữ nguyên accountId và sourceChecksum, sửa số dòng được giữ trong selections theo từng khóa nhóm. Chẳng hạn {"1":2} chọn dòng 2 của nhóm 1. Xem trước lại với tệp đã sửa.

~~~powershell
node tools/vocab-rollout.mjs preview --docker --account $accountId --plan $planFile
~~~

Chỉ chạy lệnh dưới nếu đã chấp thuận phương án. Dùng đường dẫn sao lưu chưa tồn tại. Công cụ kiểm tra dự báo, đọc snapshot JSON, ghi xong và đóng file trước khi gửi lệnh lưu phương án. Nếu ghi file thất bại hay nguồn đổi, lệnh dừng. Phương án lưu tại dicta_vocab_merge_plans và tài khoản vẫn dùng kho cũ.

~~~powershell
node tools/vocab-rollout.mjs apply --docker --account $accountId --plan $planFile --backup-out $backupFile --confirm "MERGE:$accountId"
~~~

Khi sẵn sàng chuyển tài khoản, chạy trong **SQL Editor staging**.

~~~sql
select public.dicta_vocab_migrate('ACCOUNT_A_UUID'::uuid);
~~~

Migration giữ ID và lịch ôn của thẻ được chọn, hợp nhất các mục họ từ và giới từ khác nhau, điền ví dụ, nguồn và bài gốc còn trống. Các bộ cũ của cả nhóm đều được liên kết. Ví dụ hoặc nguồn xung đột vẫn nằm trong bản sao gốc. Nếu hợp nhất vượt 8 mục cho họ từ hoặc giới từ, phương án bị chặn để tránh cắt dữ liệu. value.words giữ nguyên. Nếu bản cũ thay đổi sau xác nhận thì migration dừng. Tạo phương án mới. Nếu dữ liệu sau chỉnh sửa đã hết trùng, có thể xóa **phương án cũ** bằng giao dịch quản trị dưới đây trước khi chuyển.

~~~sql
begin;
select public.dicta_vocab_lock('ACCOUNT_A_UUID'::uuid);
delete from public.dicta_vocab_merge_plans where user_id='ACCOUNT_A_UUID'::uuid;
commit;
~~~

Trong SQL Editor cũng có thể xem báo cáo mà không cần chạy CLI.

~~~sql
select public.dicta_vocab_rollout_report('ACCOUNT_A_UUID'::uuid);
~~~

## Sao lưu trước khi rollback

Trong app, mở **Cài đặt → Xuất sao lưu từ vựng JSON**. Tệp lấy cùng một snapshot máy chủ gồm thẻ, bộ, liên kết, lịch, bản ghi đã xóa mềm, cờ và dữ liệu từ vựng cũ. Kiểm tra accountId và số lượng thẻ, bộ, liên kết, lịch trong file trước khi tắt cờ. Dữ liệu chỉ có trên thiết bị cần đồng bộ riêng. Nếu trình duyệt gặp giới hạn tải hoặc timeout, xuất bằng CLI với cùng dữ liệu.

~~~powershell
$rollbackBackup = Join-Path $env:TEMP "dicta-before-rollback-$accountId.json"
node tools/vocab-rollout.mjs export --docker --account $accountId --backup-out $rollbackBackup
Remove-Item Env:PGPASSWORD
~~~

Sau khi tắt active, các sửa nghĩa, lượt ôn và bộ phát sinh sau chuyển đổi vẫn nằm trong bốn bảng mới. App ở chế độ rollback hiển thị bản cũ chỉ đọc. Bật lại active để dùng ngay dữ liệu mới đang có. Xem giao dịch rollback trong runbook Phase 1.

## Checklist Supabase thật

SQL cục bộ dùng SET LOCAL ROLE authenticated/anon/service_role để đóng vai Data API. Hàm auth.uid() giả lập lấy UUID từ request.jwt.claim.sub do test đặt trong giao dịch. Test không dựng PostgREST, xác minh chữ ký JWT, ánh xạ role từ token hay kiểm tra cấu hình API gateway. Làm các bước sau ở staging sau khi schema mới xuất hiện trong Data API.

### Hai tài khoản và quyền Data API

- [ ] Đăng nhập A và B trong hai hồ sơ riêng. Mỗi tài khoản tạo từ riêng, kiểm tra trong app và trong file JSON sao lưu. A chỉ thấy ID, thẻ, bộ, liên kết và lịch của A, B chỉ thấy dữ liệu của B.
- [ ] Dùng publishable key staging cùng token authenticated của A thử truy vấn /rest/v1/dicta_cards?user_id=eq.ACCOUNT_B_UUID. Phải trả mảng rỗng. Thử tương tự với dicta_decks, dicta_deck_cards và dicta_card_schedule, rồi đảo A/B.
- [ ] Với token A, gọi dicta_vocab_export qua /rest/v1/rpc/dicta_vocab_export, body {}. accountId phải là A. Gọi lại chỉ với publishable key và không có bearer token. Kết quả phải bị từ chối và không trả dữ liệu. Lặp lại kiểm tra anon cho dicta_vocab_state, dicta_vocab_page và dicta_vocab_apply trên staging. Lỗi permission denied hoặc RPC không được lộ trên Data API đều chấp nhận được khi không có dữ liệu và không có ghi.
- [ ] Kiểm tra anon lẫn A không gọi được hàm quản trị dicta_vocab_rollout_report, dicta_vocab_snapshot, dicta_vocab_stage_merge qua Data API. Tại SQL Editor, role quản trị gọi report được. Dùng token A thử gắn hoặc sửa ID thẻ thuộc B qua RPC, thao tác phải bị từ chối hoặc trả conflict và B không đổi.
- [ ] Thử export ở trạng thái rollback. Tệp vẫn chứa các lần sửa và ngày ôn của bảng mới trong khi sổ tay đang xem bản cũ. Mở lại active và đối chiếu.

### Hai thiết bị hoặc hai hồ sơ cùng tài khoản

- [ ] A đăng nhập ở cả hai thiết bị, mở cùng thẻ và tải trước khi thử. Thiết bị 1 sửa nghĩa, thiết bị 2 làm Luyện theo level. Hai kết quả phải cùng tồn tại sau tải lại.
- [ ] Cả hai thiết bị chỉnh cùng nghĩa ở cùng version. Thiết bị gửi sau phải báo xung đột và tải được bản nháp của mình.
- [ ] Tắt mạng thiết bị 2, sửa một thẻ, kiểm tra trạng thái chờ đồng bộ. Bật mạng, chờ xác nhận rồi kiểm tra JSON sao lưu có bản đã sửa.
- [ ] Xóa thẻ bằng một thiết bị, bấm Hoàn tác trong 8 giây và tải lại ở thiết bị kia. Thẻ phải khôi phục lịch và bộ. Nếu hết thời gian, thẻ vẫn ẩn, còn bản ghi xóa mềm có trong bản sao JSON.
- [ ] Với một người dùng kho cũ, mở frontend mới trước migration và thử bài nghe, lưu nghĩa và ôn. Sau khi chuyển, tải lại và đối chiếu dữ liệu đã chép, đồng thời đối chiếu value.words với nguồn trước chuyển đổi.

- [Xem phiên bản PostgreSQL trên Supabase](https://supabase.com/docs/guides/database/postgres/which-version-of-postgres)
- [Thay đổi PostgreSQL 13](https://www.postgresql.org/docs/13/release-13.html)
- [Supabase Session pooler](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Worker chạy cục bộ](https://developers.cloudflare.com/workers/local-development/)
