# Chuẩn bị rollout từ vựng

## Đường ngắn tối thiểu trước khi lên production

1. **BẮT BUỘC — Chuẩn bị staging riêng.** Áp dụng đủ 11 file SQL, xác nhận preflight `11/11` và tạo hai tài khoản email thử. Giữ một tài khoản ở kho cũ, dùng tài khoản còn lại để thử chuyển kho. [Supabase thử nghiệm](#supabase-thử-nghiệm)
2. **BẮT BUỘC — Chạy code đang phục vụ production trên schema mới.** Đối chiếu SHA đang deploy, tạo bản TEMP từ `main`, chạy với Supabase staging và thử cả hai trạng thái tài khoản. [Kiểm tra main với schema mới](#kiểm-tra-main-với-schema-mới)
3. **BẮT BUỘC — Thử bản phát hành và bản sao lưu.** Dùng bản rollout với AI tắt để kiểm tra nghe, đồng bộ và ôn từ vựng. Nhập JSON vào tài khoản staging trống, rồi mở và đối chiếu hai file dump staging. [Checklist app](#checklist-supabase-thật) · [Diễn tập khôi phục trên staging](#diễn-tập-khôi-phục-trên-staging)
4. **BẮT BUỘC — Deploy một lần qua HTTPS trên Workers Free.** Dùng **bản rollout**, `DICTA_SENTENCE_AI_PROVIDER=disabled` và Worker thử riêng. Xác nhận Cloudflare chấp nhận Durable Object SQLite `SentenceChecks`, binding `SENTENCE_GATE`, `AI` và cả hai binding rate limit. Kiểm tra URL HTTPS và đăng nhập staging, ghi Deployment ID rồi xóa Worker thử. Một lần dry-run hoặc chạy local chỉ kiểm tra được phần cục bộ. [Deploy thử qua HTTPS và dọn Worker](#deploy-thử-qua-https-với-quyền-giới-hạn-ở-worker-staging)
5. **BẮT BUỘC — Sao lưu, chạy SQL rồi deploy production.** Kiểm tra Branch control trước khi push, xác minh lệnh deploy hiện có, giữ AI tắt. Kiểm tra bản sao lưu production trước khi chạy SQL. Chỉ gộp sau khi preflight đạt, rồi kiểm tra lại tài khoản kho cũ và chuyển tài khoản chủ dự án theo từng đợt. [Sao lưu production](#sao-lưu-database-auth-và-audio) · [Thứ tự chuyển production](#thứ-tự-chuyển-production-sau-khi-duyệt)

**Có thể làm sau khi phát hành với AI tắt**

- Chạy bộ đánh giá AI trên staging sau khi được duyệt. Tạo lại Worker thử riêng nếu đã dọn. Chỉ cân nhắc bật AI trên production sau khi kết quả đạt. [Đánh giá AI](#bật-ai-riêng-cho-lượt-đánh-giá-staging)
- Thử hoặc cấu hình đăng nhập Google trên staging. Dùng tài khoản email cho đường ngắn. [Google OAuth trên staging](#google-oauth-trên-staging)
- Diễn tập khôi phục toàn project, gồm Auth và phát thử audio. [Khôi phục toàn project](#khôi-phục-toàn-project-trên-supabase-sạch-tùy-chọn)

## Thứ tự chuyển production sau khi duyệt

1. Hoàn tất checklist, [thử nhập JSON và kiểm tra dump staging](#diễn-tập-khôi-phục-trên-staging). Trong production, chờ các thiết bị đồng bộ dữ liệu offline. Tạo và kiểm tra bản sao lưu chính thức trước khi chạy migration hoặc deploy. Ghi ID bản Worker đang phục vụ và commit Git tương ứng. [Quy trình sao lưu production](#sao-lưu-database-auth-và-audio)
2. Mở **SQL Editor production** và chạy `supabase/vocab-rollout-preflight.sql` ở chế độ chỉ đọc. Đối chiếu `migration_checks` với bảng thứ tự bên dưới. Bỏ qua mọi file đã báo `true`. Mỗi lượt chỉ chạy **một file** đang báo `false`, theo thứ tự và sau khi xác nhận file chưa từng áp dụng dở. Chạy lại preflight ngay sau file đó. Mốc vừa chạy phải chuyển sang `true` trước khi sang file tiếp theo. Khi đủ cả 11 mốc, `vocabulary_compatible` và `all_migrations_present` phải cùng là `true`. Thử tài khoản kho cũ trước khi gọi `dicta_vocab_migrate`.
3. Trước bất kỳ lần push nhánh `codex/vocab-*` nào, vào **Workers & Pages → youtube-dictation → Settings → Builds → Branch control** (tài liệu ghi **Build**), kiểm tra đúng repo và **Production branch** là `main`. Bỏ chọn **Enable Preview Builds**, lưu rồi mở lại để kiểm tra. Nếu push rồi, kiểm tra lịch sử build và hủy các build nhánh phụ còn chạy. Thiết lập này vẫn để `main` tự deploy. [Điều khiển nhánh Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)

   **Có thể giữ Deploy command đang dùng** nếu lệnh thực sự chạy `wrangler deploy` với cấu hình của nhánh, đúng Worker và đã kiểm tra bản Wrangler tương thích. Xem **Deployments → View build history → build gần nhất**, mở log tìm dòng `wrangler x.y.z` và lệnh đã chạy. Nếu log không in phiên bản hoặc dùng `npx wrangler` không ghim, chạy lệnh kiểm tra `npx wrangler --version` với cùng cách gọi, thư mục gốc và dependency trong môi trường build tương đương. Có thể in phiên bản trong **Build command** của Worker thử độc lập rồi bỏ dòng kiểm tra. Lịch sử build chỉ cho biết phiên bản của lần đã chạy. Với lệnh không ghim, CI có thể dùng phiên bản khác ở lần sau. [Cấu hình Build](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

   Lệnh khuyến nghị `npx --package wrangler@4.171.0 wrangler deploy` ghim đúng bản đã kiểm tra và đọc `wrangler.jsonc` ở thư mục repo. `dist/` đã có sẵn nên **Build command** có thể để trống. Nếu giữ lệnh cũ, thử cùng phiên bản và tùy chọn trên Worker HTTPS staging (đổi tên đích sang staging) rồi xác nhận log và binding thực tế. Phiên bản phải hiểu `migrations[].new_sqlite_classes`, `ai` và `ratelimits`. Wrangler quá cũ có thể báo lỗi hoặc bỏ qua cấu hình cần thiết. Nếu lệnh chỉ upload version, dùng sai file cấu hình hoặc làm thiếu binding, xử lý trước khi gộp. [Cấu hình Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/) · [Migration Durable Object](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)

   Khi **Enable Preview Builds** bật, mỗi push nhánh phụ chạy **Build command** nếu có, rồi chạy **Preview command** đang lưu trong Dashboard. Kiểm tra lệnh thực tế và mục **Set up Worker Previews** để biết Worker dùng chế độ nào. [Build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)

   - **Preview cũ.** Lệnh mặc định trước đây là `npx wrangler versions upload`. Với lệnh đó và cấu hình gốc của Dicta, bản upload dùng binding, biến và secret runtime của Worker production, gồm `SUPABASE_URL`, các key Supabase đã đặt, `AI` và cấu hình rate limit. Nếu bản này chạy được, nó có thể truy cập Supabase production. Lần đưa `SentenceChecks` lên mà `v1-sentence-check` chưa được áp dụng có thể làm upload lỗi vì `versions upload` không áp dụng migration. Workflow Version URLs cũng không tạo URL cho Worker có Durable Object. Migration production cần một lần `wrangler deploy`. [So sánh hai workflow](https://developers.cloudflare.com/workers/previews/compare-workflows/) · [Deployments với Durable Objects](https://developers.cloudflare.com/durable-objects/deployments/durable-object-gradual-deployments/) · [Phiên bản và migration](https://developers.cloudflare.com/workers/platform/infrastructure-as-code/#considerations-with-durable-objects)
   - **Worker Previews.** Lệnh mặc định là `npx wrangler preview`. Assets và binding `ASSETS` lấy từ nhánh đang build. Runtime dùng `previews.vars` và binding của preview. Repo đặt `SUPABASE_URL=https://dicta-preview.invalid`, tắt AI, khai báo rate limit `21001` và `21002`, và không khai báo `previews.ai`. Secret runtime lấy từ **Previews Base** khi tạo preview hoặc từ thiết lập riêng của preview. Kiểm tra cả hai nơi để chắc không có key hoặc URL production. Với cấu hình repo hiện tại, API Dicta không dùng Supabase production, dù `dist/config.js` vẫn chứa URL production và vì thế đăng nhập preview chưa dùng được. Không đưa key production vào biến build. **Build variables and secrets** là cấu hình của tiến trình build. [Cấu hình Worker Previews](https://developers.cloudflare.com/workers/previews/configuration/) · [Biến và secret khi build](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
   - **Durable Object trong Worker Previews.** Cloudflare dùng class và migration SQLite ở cấp gốc để cấp namespace lưu trữ riêng cho `SentenceChecks` theo từng preview. Repo hiện thiếu `previews.durable_objects.bindings` cho `env.SENTENCE_GATE`. Build có thể phát cảnh báo binding thiếu dù đã phát hành URL. Một preview thành công có thể tạo tài nguyên Durable Object riêng trên Cloudflare. [Tài nguyên và cách ly Previews](https://developers.cloudflare.com/workers/previews/resources/#durable-objects)

   Khi chủ dự án duyệt, gộp nhánh vào `main`. Lần deploy production đầu áp dụng `v1-sentence-check` cho `SentenceChecks`, giữ `AI` và `SENTENCE_GATE`. `DICTA_SENTENCE_AI_PROVIDER=disabled` giữ chấm câu ở chế độ cục bộ. Ghi Deployment ID, thử bài nghe mẫu, đăng nhập và `/api/auth/config`. Chỉ bật `workers-ai` sau khi bộ đánh giá staging đạt và được duyệt. Nếu muốn bật lại build nhánh phụ, với Worker cũ vào **Settings → Builds → Set up Worker Previews → Set up**, rà lệnh, URL, binding và secret thử rồi chọn **Switch to Worker Previews**. Thao tác đổi workflow một chiều. Sau khi xác nhận cấu hình preview phù hợp, chọn lại **Enable Preview Builds** ở **Branch control**, lưu rồi kiểm tra build của lần push thử kế tiếp. [Chuyển sang Worker Previews](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/#existing-workers-connected-to-builds) · [Migration Durable Object](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)
4. Dùng tài khoản **chưa migrate** để mở kho cũ, lưu thử từ và luyện nghe. Đối chiếu dữ liệu với nguồn. Khi đạt, chạy report chỉ đọc cho **tài khoản của chủ dự án**, xem trước và sao lưu phương án gộp nếu cần. Chỉ chuyển tài khoản đó. Tải lại và đối chiếu thẻ, số bộ, hạn ôn, nghĩa, họ từ, giới từ và tiến độ nghe riêng.
5. Dùng thật **2 đến 3 ngày** với tài khoản vừa chuyển. Theo dõi lỗi Worker/PostgREST, độ trễ danh sách và các lượt đến hạn, xung đột trên hai thiết bị, lần thoát khi đang ôn và biên nhận đồng bộ. Chỉ mở rộng theo đợt nhỏ sau khi số liệu ổn định và checklist không có ca chặn. Giữ `value.words` nguyên vẹn qua mọi đợt của lần phát hành này.

Cờ nằm trong public.dicta_vocab_migrations.active. Mặc định của một dòng mới là true. Nếu chưa có dòng và value.words tồn tại thì frontend dùng kho cũ. Nếu chưa có dòng và không có khóa words, lần đọc dicta_vocab_state của frontend mới sẽ khởi tạo kho bảng. active=false trên tài khoản đã chuyển mở bản cũ chỉ đọc.

## Cài công cụ trên Windows

Chỉ cài công cụ còn thiếu. Sau khi cài, mở cửa sổ PowerShell 7 mới để nhận `PATH` mới. Các lệnh `npx` tải công cụ theo yêu cầu và không thêm dependency vào repo.

| Công cụ | Cài hoặc mở | Kiểm tra và lỗi thường gặp |
| --- | --- | --- |
| PowerShell 7 và Git | `winget install --id Microsoft.PowerShell --source winget` và `winget install --id Git.Git --exact` | `pwsh --version` và `git --version` phải in phiên bản. Mở lại terminal nếu chưa nhận lệnh. [PowerShell](https://learn.microsoft.com/powershell/scripting/install/installing-powershell-on-windows) |
| Node.js 24 và npm | Chạy bộ cài Windows `.msi` của Node.js 24. | `node --version` phải là `v24.x`, `npm --version` in phiên bản. Nếu PowerShell chặn `npx.ps1`, dùng `npx.cmd` cho các lệnh tương ứng. [Node.js 24](https://nodejs.org/en/download/archive/v24) |
| Docker Desktop | Cài bằng bộ cài Windows, mở Docker Desktop và chờ engine chạy. Supabase CLI dùng Docker để chạy `pg_dump`. | `docker info --format '{{.ServerVersion}}'` phải in phiên bản server. Lỗi `dockerDesktopLinuxEngine` thường là engine chưa chạy. Để chạy suite SQL, người dùng có thể chuẩn bị image bằng `docker pull postgres:18.6`. [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) |
| Supabase CLI | Dùng `npx supabase --version`, chấp nhận tải gói `supabase` trong npm nếu được hỏi. Chạy `npx supabase login` khi chuẩn bị dump. | Sau khi đăng nhập, `npx supabase projects list` hiện project của bạn. Đối chiếu project ref. [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) |
| PostgreSQL client | Chạy bộ cài PostgreSQL cho Windows và chọn **Command Line Tools**. Dùng client cùng hoặc mới hơn bản server của project nguồn. | `psql --version` và `pg_dump --version` phải in phiên bản. Nếu chưa có trong `PATH`, mở terminal mới hoặc thêm thư mục `bin` của bộ cài. [PostgreSQL Windows](https://www.postgresql.org/download/windows/) |
| Wrangler | Dùng `npx --package wrangler@4.171.0 wrangler --version`. Không cần cài global. | Phải thấy `4.171.0`. Với deploy staging, dùng token giới hạn trong phần HTTPS bên dưới. [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/) |

Nếu đã tải bộ cài chính thức và muốn mở từ PowerShell, nhập đường dẫn file khi được hỏi. Chạy dòng MSI cho Node.js và dòng EXE riêng cho Docker Desktop hoặc PostgreSQL.

~~~powershell
$nodeInstaller = Read-Host 'Đường dẫn file MSI Node.js 24 đã tải'
msiexec.exe /i "$nodeInstaller"
$installer = Read-Host 'Đường dẫn file EXE Docker Desktop hoặc PostgreSQL đã tải'
Start-Process -FilePath $installer -Wait
~~~

## Supabase thử nghiệm

1. Tạo project Supabase riêng, lưu project ref staging và mật khẩu database. Trong SQL Editor chạy supabase/vocab-rollout-preflight.sql hoặc lệnh sau để xem phiên bản.

~~~sql
show server_version;
~~~

Schema cần PostgreSQL từ 13 với UTF-8. NORMALIZE/NFKC và gen_random_uuid() lõi có từ PostgreSQL 13. Chạy trên phiên bản tương ứng ở staging trước khi dùng production. PostgreSQL trong Docker không xác định phiên bản project Supabase nào.

2. Trong SQL Editor của **project staging**, chạy mỗi file riêng theo thứ tự. Mở từng file trong repo để dán **toàn bộ** nội dung, gồm `BEGIN` và `COMMIT`.

| Thứ tự | File trong `supabase/` | Chạy lại |
| --- | --- | --- |
| 1 | `online.sql` | Chạy được lại trên schema nền. Sau file 3 hoặc 4, chạy lại sẽ thay hàm lưu tiến độ hoặc policy Storage bằng bản cũ. |
| 2 | `auth.sql` | Chạy lại được cùng phiên bản. |
| 3 | `20261125_progress.sql` | Chạy lại được cùng phiên bản. |
| 4 | `20261125_private_lessons.sql` | Chạy lại được cùng phiên bản. |
| 5 | `20261204_vocabulary.sql` | Áp dụng một lần. |
| 6 | `20261204_vocabulary_rollout.sql` | Áp dụng một lần. |
| 7 | `20261204_vocabulary_library.sql` | Áp dụng một lần. |
| 8 | `20261204_vocabulary_review.sql` | Áp dụng một lần. |
| 9 | `20261204_vocabulary_review_snapshot.sql` | Áp dụng một lần. |
| 10 | `20261204_vocabulary_content_patch.sql` | Áp dụng một lần. |
| 11 | `20261204_vocabulary_letter_review.sql` | Áp dụng một lần. |

Chạy lại `supabase/vocab-rollout-preflight.sql` sau mỗi file. `migration_checks` kiểm tra đối tượng schema, không ghi lịch sử chạy file. Cả **7 file `20261204_vocabulary*.sql`** đều có một cặp `BEGIN`/`COMMIT` bao trọn file. Khi gửi nguyên file và một lệnh SQL thất bại, PostgreSQL hủy giao dịch của file đó. Nếu phiên còn báo `current transaction is aborted`, chạy `ROLLBACK` trong cùng phiên rồi chạy preflight lại. Nếu mất kết nối sau khi gửi `COMMIT` hoặc preflight mâu thuẫn với log, kiểm tra catalog và log trước khi chạy lại. `tests/sql/local-bootstrap.sql` chỉ dùng cho Docker. Giữ `supabase/proposals/` và job dọn định kỳ ngoài 11 file phát hành.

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

Tại PowerShell 7 trong thư mục gốc repo, chọn `rollout` để lấy commit hiện tại của nhánh rollout, hoặc `main` để lấy commit từ nhánh `main` cục bộ mà không đổi nhánh đang mở. Cả hai lựa chọn lấy các file đã commit, ghi SHA dùng thử, đổi URL ở frontend, Worker và Content-Security-Policy (CSP) của bản thử, rồi cấp hai `namespace_id` riêng cho staging. URL trong frontend và Worker phải khớp. CSP trong dist/_headers cũng phải cho phép chính URL staging ở connect-src và media-src để đăng nhập và phát audio. Giữ nguyên `staging-target.json` và `Test-StagingTarget.ps1` để các lệnh HTTPS dùng lại. Khi cần kiểm tra commit hoặc project khác, tạo bản TEMP mới.

~~~powershell
$source = (Read-Host 'Nguồn code: rollout hoặc main [mặc định rollout]').Trim().ToLowerInvariant()
if ($source -eq '') { $source = 'rollout' }
if ($source -notin @('rollout', 'main')) { throw 'Chọn rollout hoặc main' }
$ref = 'refs/heads/main'
if ($source -eq 'rollout') {
  $branch = git branch --show-current
  if ($branch -notmatch '^codex/vocab-(library|phase[2-5])$') { throw 'Mở nhánh rollout cần kiểm tra trước' }
  $ref = 'HEAD'
}
$revision = git rev-parse --verify "$ref^{commit}"
if ($LASTEXITCODE -ne 0) { throw "Không tìm thấy commit của $ref" }
$cfgText = git show "${revision}:wrangler.jsonc"
if ($LASTEXITCODE -ne 0) { throw 'Commit nguồn thiếu wrangler.jsonc' }
$cfg = ($cfgText -join "`n") | ConvertFrom-Json -AsHashtable
$currentCfg = Get-Content -Raw -LiteralPath wrangler.jsonc | ConvertFrom-Json -AsHashtable
$productionUrl = $cfg.vars.SUPABASE_URL
$productionUrls = @($productionUrl, $currentCfg.vars.SUPABASE_URL)
$testUrl = (Read-Host 'URL project Supabase staging').Trim()
$supabasePattern = '^https://[a-z0-9-]+\.supabase\.co$'
if ($productionUrl -cnotmatch $supabasePattern -or $testUrl -cnotmatch $supabasePattern -or $testUrl -in $productionUrls) {
  throw 'Cần một project staging khác production'
}
$reservedIds = @(foreach ($settings in @($cfg, $currentCfg)) {
  ($settings.ratelimits + $settings.previews.ratelimits) | ForEach-Object { [long]$_.namespace_id }
})
$stagingIds = @{}
foreach ($name in @('USERNAME_IP_LIMIT', 'USERNAME_RATE_LIMIT')) {
  $binding = @($cfg.ratelimits | Where-Object name -CEQ $name)
  if ($binding.Count -ne 1 -or [long]$binding[0].namespace_id -le 0) { throw "Cần đúng một binding $name trong repo" }
  do { $id = Get-Random -Minimum 10000 -Maximum 2147483647 }
  while ($id -in $reservedIds -or [string]$id -in $stagingIds.Values)
  $binding[0].namespace_id = $stagingIds[$name] = [string]$id
}
$stamp = [guid]::NewGuid().ToString('N').Substring(0,8)
$testFolder = Join-Path ([IO.Path]::GetTempPath()) "dicta-rollout-$stamp"
New-Item -ItemType Directory -Path $testFolder | Out-Null
$archive = Join-Path $testFolder 'source.zip'
git archive --format=zip "--output=$archive" $revision -- dist worker wrangler.jsonc
if ($LASTEXITCODE -ne 0) { throw 'Không tạo được bản sao của commit nguồn' }
Expand-Archive -LiteralPath $archive -DestinationPath $testFolder -ErrorAction Stop
Remove-Item -LiteralPath $archive -ErrorAction Stop
Set-Location -LiteralPath $testFolder
$cfg.name = "dicta-rollout-$stamp"
$cfg.vars.SUPABASE_URL = $testUrl
if ($cfg.vars.Contains('DICTA_SENTENCE_AI_PROVIDER')) {
  $cfg.vars.DICTA_SENTENCE_AI_PROVIDER = 'disabled'
  $cfg.vars.DICTA_SENTENCE_GLOBAL_DAILY_LIMIT = '30'
}
$cfg | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8 wrangler.jsonc
(Get-Content -Raw dist/config.js).Replace($productionUrl, $testUrl) | Set-Content -Encoding utf8 dist/config.js
(Get-Content -Raw -LiteralPath dist/_headers).Replace($productionUrl, $testUrl) | Set-Content -Encoding utf8 -LiteralPath dist/_headers
@{
  worker = $cfg.name
  url = $testUrl
  productionUrls = $productionUrls
  reservedIds = $reservedIds
  stagingIds = $stagingIds
  source = $source
  revision = $revision
} | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 staging-target.json

@'
$ErrorActionPreference = 'Stop'
$tempRoot = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).ProviderPath.TrimEnd('\')
$folder = (Resolve-Path -LiteralPath $PSScriptRoot).ProviderPath.TrimEnd('\')
$worker = Split-Path -Leaf $folder
if ((Split-Path -Parent $folder).TrimEnd('\') -ne $tempRoot -or $worker -cnotmatch '^dicta-rollout-[0-9a-f]{8}$') {
  throw 'Mở đúng thư mục TEMP của staging'
}
$expected = Get-Content -Raw -LiteralPath (Join-Path $folder 'staging-target.json') | ConvertFrom-Json -AsHashtable
$configPath = Join-Path $folder 'wrangler.jsonc'
$cfg = Get-Content -Raw -LiteralPath $configPath | ConvertFrom-Json -AsHashtable
$url = $cfg.vars.SUPABASE_URL
$frontend = Get-Content -Raw -LiteralPath (Join-Path $folder 'dist/config.js')
$frontendUrls = @([regex]::Matches($frontend, 'https://[a-z0-9-]+\.supabase\.co') | ForEach-Object Value | Sort-Object -Unique)
if ($cfg.name -cne $worker -or $worker -cne $expected.worker -or $cfg.route -or $cfg.routes -or
    $url -cnotmatch '^https://[a-z0-9-]+\.supabase\.co$' -or $url -cne $expected.url -or $url -in $expected.productionUrls -or
    $frontendUrls.Count -ne 1 -or $frontendUrls[0] -cne $url) {
  throw 'Sai tên Worker, có route tùy chỉnh hoặc URL Supabase không khớp staging'
}
$assetHeaders = Get-Content -Raw -LiteralPath (Join-Path $folder 'dist/_headers')
foreach ($directive in @('connect-src', 'media-src')) {
  $sources = [regex]::Match($assetHeaders, "(?:^|;)\s*$directive\s+([^;\r\n]+)").Groups[1].Value -split '\s+'
  if ($sources -cnotcontains $url -or @($sources | Where-Object { $_ -in $expected.productionUrls }).Count) {
    throw "CSP $directive phải cho phép URL staging và loại URL production"
  }
}
$seen = @()
foreach ($name in @('USERNAME_IP_LIMIT', 'USERNAME_RATE_LIMIT')) {
  $binding = @($cfg.ratelimits | Where-Object name -CEQ $name)
  if ($binding.Count -ne 1) { throw "Cần đúng một binding $name trong staging" }
  $id = [string]$binding[0].namespace_id
  if ($id -cnotmatch '^[1-9][0-9]{0,9}$' -or $id -cne $expected.stagingIds[$name] -or
      [long]$id -in $expected.reservedIds -or $id -in $seen) {
    throw "namespace_id staging sai hoặc bị trùng cho $name"
  }
  $seen += $id
}
@{ configPath = $configPath; config = $cfg }
'@ | Set-Content -Encoding utf8 Test-StagingTarget.ps1
$null = & ./Test-StagingTarget.ps1
"Đã tạo bản staging từ $source $revision tại $testFolder"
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

### Kiểm tra main với schema mới

1. Trong **Cloudflare → youtube-dictation → Deployments**, đối chiếu SHA Git của deployment đang phục vụ với `git rev-parse main`. Nếu khác, xác định commit production và cập nhật bản `main` cục bộ dùng để kiểm tra trước khi tiếp tục. Kịch bản này cần đúng code đang phục vụ. Trong **SQL Editor staging**, chạy `supabase/vocab-rollout-preflight.sql` để xác nhận đủ `11/11`, rồi chuẩn bị hai tài khoản giả có ít nhất một từ trong `value.words`. Giữ **A chưa migrate** (chưa có dòng trong `dicta_vocab_migrations`). Với **B**, dùng UUID staging của B khi gọi `dicta_vocab_migrate` theo hướng dẫn. Ghi lại `value.words` của hai tài khoản và thẻ, bộ, lịch ôn của B để so sánh. [Nạp kho cũ cho tài khoản A](#nạp-kho-cũ-cho-tài-khoản-a) · [Chuyển tài khoản thử](#báo-cáo-xem-trước-và-xác-nhận-gộp)
2. Tạo bản TEMP chọn **`main`** và nhập key staging vào `.dev.vars`. Chạy `wrangler dev --local` như trên. Dùng hồ sơ trình duyệt sạch cho từng tài khoản và kiểm tra lần lượt theo bảng. Thử nghe **trước** khi sửa sổ tay. Với B, dùng hai phiên trình duyệt sạch riêng cho ca lưu và ca xóa để mỗi ca có request riêng. Bản `main` lưu hàng đợi ở trình duyệt và tự thử lại khi bị từ chối.

| Thao tác trên bản `main` | A — Chưa migrate | B — Đã migrate |
| --- | --- | --- |
| Đăng nhập email và tạo một bài nghe riêng bằng audio mẫu ngắn kèm transcript | Đăng nhập được. Bài xuất hiện và phát được sau tải lại. | Cùng kết quả. B chỉ thấy bài của B. |
| Làm một câu, chuyển vị trí rồi mở lại bài từ hồ sơ sạch sau khi đồng bộ | Câu trả lời và vị trí được lưu vào `value.progress`. | Cùng kết quả khi batch chỉ chứa tiến độ. `value.words`, thẻ, bộ và lịch ôn của B giữ nguyên. |
| **Sổ tay của tôi** → thêm một từ thử, đợi đồng bộ rồi xác minh trên hồ sơ sạch. Sau đó xóa từ thử. Với B, thử lưu từ mới và thử xóa một từ có trong bản kho cũ ở hai phiên sạch. | Sau lưu, từ mới có trong `value.words`. Sau xóa, từ biến mất khỏi `value.words`. Các từ khác và tiến độ nghe đã lưu giữ nguyên. | Giao diện có thể hiện thay đổi tạm. RPC `dicta_online_apply_progress` trả `DICTA_RELOAD_VOCABULARY` (`55000`). Bản `main` hiện **Đồng bộ đang gián đoạn. Tiến độ mới được giữ trên thiết bị.** `value.words`, thẻ, bộ và lịch ôn trên server giữ nguyên. Nếu gửi sửa từ và tiến độ trong cùng batch bị từ chối, tiến độ trong batch đó cũng chưa lưu. |
| **Cài đặt → Xuất tiến độ JSON** từ hồ sơ sạch | Tải được `dicta-progress-*.json`. Kiểm tra `state.progress` có tiến độ vừa lưu và `state.words` phản ánh sổ tay đã đồng bộ. | Tải được cùng định dạng và có tiến độ đã đồng bộ. `state.words` phản ánh bản kho cũ bị đóng băng. File xuất lấy trạng thái trên trình duyệt, nên tab có chỉnh sửa đang chờ có thể xuất cả dữ liệu tạm. |

Nếu A không lưu được từ hoặc một trong hai tài khoản không đăng nhập, tạo bài hay đồng bộ được tiến độ riêng, dừng trước bước áp dụng SQL production. Lỗi từ vựng của B là kết quả bảo vệ bản sao cũ. Giữ tài khoản production ở kho cũ cho đến khi code mới đã deploy và kiểm tra xong.

### Kiểm tra hạn mức chấm câu bằng AI

1. Trong Cloudflare Dashboard, chọn đúng tài khoản rồi mở **Workers & Pages → Workers plans** để xem Workers Free hay Workers Paid. Đối chiếu ở **Billing → Subscriptions** nếu cần xác nhận gói trả phí. Với mục tiêu chi phí bằng 0, giữ Workers Free. Gói Paid có phí thuê bao và có thể tính thêm khi vượt phần miễn phí. [Gói Workers](https://developers.cloudflare.com/workers/platform/pricing/)
2. Trong cùng tài khoản, mở **Workers AI** và xem mục **Usage / Analytics** của Workers AI. Kiểm tra số Neurons đã dùng trong ngày UTC trước và sau mỗi lượt. Worker staging và production có bộ đếm ứng dụng riêng. Cùng một tài khoản Cloudflare thì dùng chung 10.000 Neurons miễn phí mỗi ngày và cùng reset lúc 00:00 UTC, tức 07:00 giờ Việt Nam. [Trang Workers AI](https://dash.cloudflare.com/?to=/:account/ai) · [Hạn mức và giá](https://developers.cloudflare.com/workers-ai/platform/pricing/)
3. Bản sao staging giữ AI ở `disabled` và đặt `DICTA_SENTENCE_GLOBAL_DAILY_LIMIT` là `30`. `wrangler.jsonc` trong repo dùng `100` cho production. Khi chủ dự án duyệt thử model thật, chỉ đổi `DICTA_SENTENCE_AI_PROVIDER` thành `workers-ai` trong bản staging ở TEMP. Xem dự toán từ script đánh giá trước khi xác nhận request thật. Kiểm tra cả số Neurons đã dùng bởi ứng dụng khác nếu staging cùng tài khoản. `wrangler dev` mặc định có thể dùng AI từ xa, nên giữ AI tắt khi kiểm tra cục bộ. [Workers AI với Wrangler](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/)
4. `new_sqlite_classes` tạo SQLite từ lần deploy đầu, tương thích Workers Free. Trong ngày, gói Free gồm **100.000 yêu cầu Durable Object**, **13.000 GB-giây**, **5 triệu hàng đọc** và **100.000 hàng ghi**. Dung lượng SQLite là **5 GB trên tài khoản** và **1 GB mỗi object** trên Free. Mỗi Worker dùng một object cho cổng AI. Tối đa 130 lần gọi model/ngày cộng cả staging và production. Nếu mỗi lần tốn đủ 10 giây và tính theo 128 MiB, riêng khoảng chờ model tương đương khoảng 163 GB-giây, trước chi phí khởi tạo và thời gian object còn hoạt động. Cache bảy ngày có tối đa 910 kết quả nếu chạm cả hai trần mỗi ngày. Với dữ liệu và chỉ mục, quy mô dự kiến chỉ vài MB. Cache hit, yêu cầu bị chặn và alarm vẫn tính vào mức dùng Durable Object. Theo dõi số đo tài khoản vì trần số lần gọi model chỉ kiểm soát một phần tải. [Giá Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Giới hạn Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/)

### Deploy thử qua HTTPS với quyền giới hạn ở Worker staging

Để chốt bước bắt buộc trước rollout, chọn **`rollout`** khi tạo bản TEMP và kiểm tra **Workers & Pages → Workers plans** là **Free**. Giữ `DICTA_SENTENCE_AI_PROVIDER=disabled`. Bản `main` phục vụ kịch bản tương thích SQL cục bộ và không có các binding AI mới. [Workers plans](https://developers.cloudflare.com/workers/platform/pricing/)

1. Cloudflare hỗ trợ **API token giới hạn theo từng Worker đã tồn tại**. Trong Dashboard, dùng quyền **Workers Admin** cấp sản phẩm để tạo Worker mẫu đúng tên đã sinh trong TEMP, dạng `dicta-rollout-xxxxxxxx`. Sau đó vào **Account API tokens**, gán **Editor** chỉ trên Worker đó để deploy và quản lý secret. Quyền cũ **Workers Scripts Edit** áp dụng cho mọi Worker trong tài khoản. Trên tài khoản hiện có cả staging lẫn production, token cấp tài khoản có thể sửa hoặc triển khai nhầm production. Nếu giao diện chỉ cho chọn phạm vi toàn tài khoản, dùng `wrangler dev --local` cho các lượt thử. Chỉ dùng HTTPS từ máy khi có token giới hạn đích hoặc tài khoản Cloudflare riêng dành cho staging. [Workers roles, scopes và quyền cho Wrangler](https://developers.cloudflare.com/workers/authorization/workers/)
2. Chạy đoạn dưới tại TEMP của bản rollout. Script dừng trước khi lưu secret hoặc deploy nếu tên Worker, URL Supabase ở hai file hoặc một trong hai ID rate limit sai, hay AI đang bật. Các kiểm tra này bổ trợ cho phạm vi token. Nhập hai key lấy từ **Supabase staging** khi `secret put` yêu cầu.

~~~powershell
$stage = & ./Test-StagingTarget.ps1
if (!$stage -or $stage.config.vars.DICTA_SENTENCE_AI_PROVIDER -cne 'disabled') {
  throw 'Cần bản TEMP rollout đã xác minh và AI ở chế độ disabled'
}
$configPath = $stage.configPath
$workerName = $stage.config.name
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
  $stage = & ./Test-StagingTarget.ps1
  if (!$stage -or $stage.config.name -cne $workerName -or $stage.config.vars.DICTA_SENTENCE_AI_PROVIDER -cne 'disabled') {
    throw 'Đích staging hoặc chế độ AI thay đổi trước deploy'
  }
  npx --package wrangler@4.171.0 wrangler deploy --config $configPath --name $workerName
  if ($LASTEXITCODE -ne 0) { throw 'Chưa deploy được Worker staging' }
} finally {
  Remove-Item Env:CLOUDFLARE_API_TOKEN, Env:CLOUDFLARE_ACCOUNT_ID -ErrorAction SilentlyContinue
}
~~~

3. Trong **Workers & Pages → Worker thử → Deployments** xác nhận deployment thành công, ghi ID và phiên bản Wrangler. Đối chiếu cấu hình hoặc log deploy có `SENTENCE_GATE (SentenceChecks)`, `AI`, `USERNAME_IP_LIMIT`, `USERNAME_RATE_LIMIT` và provider `disabled`. Mở **Visit** qua HTTPS, tải thử trang, kiểm tra `/api/auth/config` trả cấu hình của Supabase staging và đăng nhập bằng email thử. Nếu Cloudflare từ chối migration/binding hoặc thiếu mục nào, dừng rollout để sửa. [Migration SQLite](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) · [Binding Workers AI](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/)
4. Khi đã ghi kết quả, đối chiếu tên `dicta-rollout-xxxxxxxx` rồi xóa Worker thử qua **Workers & Pages → Worker thử → Settings → Manage Service → Delete** bằng quyền phù hợp. Thu hồi token staging và xác nhận Worker `youtube-dictation` vẫn phục vụ. Tạo lại Worker thử khi cần đánh giá AI sau này. [Dọn staging](#chi-phí-0-đồng-và-dọn-staging)

### Bật AI riêng cho lượt đánh giá staging

1. Dùng URL HTTPS của Worker staging. Trước lượt đánh giá thật, kiểm tra Neurons còn lại trong **Workers AI → Usage / Analytics**. Xác nhận project Supabase là staging và Worker có tên `dicta-rollout-xxxxxxxx`. Trần `30` tính cả lần thử lại của model. Preview và production vẫn tắt theo cấu hình trong repo.
2. Trong PowerShell tại **bản sao TEMP** của staging, chạy đoạn dưới và chọn `workers-ai`. Dùng account ID và token staging như bước deploy HTTPS. Giữ nguyên binding `AI`, `SENTENCE_GATE` và migration `v1-sentence-check`.

~~~powershell
$stage = & ./Test-StagingTarget.ps1
if (!$stage -or $stage.config.vars.DICTA_SENTENCE_GLOBAL_DAILY_LIMIT -ne '30') { throw 'Kiểm tra đích và trần 30 lượt của staging' }
$configPath = $stage.configPath
$cfg = $stage.config
$provider = (Read-Host 'Nhập workers-ai khi đánh giá, hoặc disabled khi đã xong').Trim()
if ($provider -cnotin @('workers-ai','disabled')) { throw 'Giá trị provider không hợp lệ' }
$env:CLOUDFLARE_ACCOUNT_ID = (Read-Host 'Cloudflare account ID của Worker staging').Trim()
$env:CLOUDFLARE_API_TOKEN = Read-Host -MaskInput 'Token chỉ được sửa Worker staging'
try {
  if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[0-9a-f]{32}$' -or -not $env:CLOUDFLARE_API_TOKEN) {
    throw 'Thiếu thông tin Cloudflare staging'
  }
  $cfg.vars.DICTA_SENTENCE_AI_PROVIDER = $provider
  $cfg | ConvertTo-Json -Depth 20 | Set-Content -Encoding utf8 -LiteralPath $configPath
  $stage = & ./Test-StagingTarget.ps1
  if (!$stage -or $stage.config.name -cne $cfg.name -or
      $stage.config.vars.DICTA_SENTENCE_GLOBAL_DAILY_LIMIT -ne '30') { throw 'Đích hoặc hạn mức staging thay đổi trước deploy' }
  npx --package wrangler@4.171.0 wrangler deploy --config $configPath --name $cfg.name
  if ($LASTEXITCODE -ne 0) { throw 'Chưa đổi được provider của Worker staging' }
} finally {
  Remove-Item Env:CLOUDFLARE_API_TOKEN, Env:CLOUDFLARE_ACCOUNT_ID -ErrorAction SilentlyContinue
}
~~~

3. Chạy dự toán từ thư mục repo với `node scripts/evaluate-sentences.mjs --limit 5`. Khi đã duyệt, dùng URL staging và [quy trình cấp token, xác nhận và tiếp tục bộ đánh giá](REPORT-PHASE4.md#chạy-đánh-giá-khi-đã-duyệt). Bắt đầu bằng tệp tiến độ mới để 5 mẫu chèn chỉ dẫn chạy trước.
4. Khi xong hoặc tạm dừng sang ngày khác, chạy lại đoạn deploy TEMP với `disabled`. Mở bài xếp chữ, viết câu hợp lệ và bấm kiểm tra. Khi đã đăng nhập, API trả `503` với `code: unavailable`. Giao diện thông báo **Chưa kiểm tra được bằng AI** và vẫn cho tiếp tục. Chế độ này dừng trước Durable Object, không dùng Neurons hay lượt trong bộ đếm. Nếu vẫn nhận đánh giá từ AI, đối chiếu URL và Deployment ID của staging.

### Google OAuth trên staging

1. Trong Google Auth Platform → **Clients**, tạo OAuth client loại **Web application** cho staging. Thêm origin của app thử vào **Authorized JavaScript origins**. Trong **Authorized redirect URIs**, dán callback từ Google provider của Supabase staging, dạng `https://<staging-ref>.supabase.co/auth/v1/callback`. Nếu Google đặt ứng dụng External ở chế độ Testing, thêm các email Google dùng thử trong **Audience → Test users**. [Cấu hình Google cho Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Chế độ Testing của Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)
2. Trong Supabase **staging → Authentication → Sign In / Providers → Google**, bật provider. Dán Google Client ID và Client Secret staging vào đây. Hai giá trị này thuộc cấu hình Supabase Auth.
3. Trong **Authentication → URL Configuration** của Supabase staging, đặt Site URL thành địa chỉ app thử. Thêm chính xác `<origin>/?auth=signin` vào Redirect URLs, ví dụ `http://127.0.0.1:8787/?auth=signin` hoặc URL HTTPS của Worker thử. Dùng đúng origin khi bắt đầu và hoàn tất đăng nhập trong cùng hồ sơ trình duyệt. [Redirect URLs của Supabase](https://supabase.com/docs/guides/auth/redirect-urls)

## Sao lưu database, Auth và audio

**File dump có dữ liệu người dùng.** Lưu ngoài repo ở thư mục riêng có kiểm soát truy cập, tránh thư mục dùng chung. `.gitignore` chỉ là lớp bảo vệ phụ. Không dán dump, bản xuất JSON thật, manifest audio hay thông tin kết nối vào chat. Chờ các thiết bị đồng bộ và chọn thời điểm ít ghi để bản dữ liệu, danh sách file và audio nhất quán.

**Bản sao lưu chính thức trước deploy production** gồm `dicta-schema.sql`, `dicta-data.sql` và bản base64 `value.words` của các tài khoản chuẩn bị chuyển, gồm tài khoản chủ dự án. Với từng UUID nguồn, chạy câu `SELECT` chỉ đọc trong [Nạp kho cũ](#nạp-kho-cũ-cho-tài-khoản-a) trên production rồi lưu ô `words_b64` vào một file riêng trong thư mục dump. Nếu không có kết quả, ghi nhận tài khoản không có mảng kho cũ. Base64 có thể giải mã thành dữ liệu người dùng. Giữ file như dump và kiểm tra giải mã được thành mảng JSON trước khi chuyển. Dừng nếu tài khoản dự kiến có từ mà kết quả thiếu hoặc không giải mã được.

| Nút trong Cài đặt | `main` trước rollout | Nhánh rollout |
| --- | --- | --- |
| **Xuất tiến độ JSON** | Có (`export-state`). | Có. |
| **Xuất sao lưu từ vựng JSON** | Chưa có. | Có (`export-vocab-backup`), hiện khi đã đăng nhập. |

Sau deploy, dùng hai nút này để lấy bản bổ sung theo tài khoản khi tính năng có sẵn. Bản trước deploy lấy từ database theo các bước dưới đây.

Hai file dump chỉ lấy schema và dữ liệu **`public`**. Sau khi áp dụng đủ migration, 13 bảng Dicta gồm những bảng sau. Bản dump trước rollout chỉ có các bảng đã tồn tại ở thời điểm chụp.

- Bài nghe và tài khoản ứng dụng: `dicta_online_state`, `dicta_online_lessons`, `dicta_online_audio_reservations`, `dicta_online_usernames`, `dicta_online_progress_receipts`.
- Từ vựng: `dicta_cards`, `dicta_decks`, `dicta_deck_cards`, `dicta_card_schedule`, `dicta_vocab_migrations`, `dicta_vocab_receipts`, `dicta_vocab_merge_plans`, `dicta_vocab_removed_memberships`.

`dicta_online_lessons.audio_path` có trong dump. Bản dump này không gồm danh mục `storage.objects`, nội dung file audio hoặc tài khoản Supabase Auth. Cần sao lưu các phần đó riêng nếu muốn khôi phục cả dự án. Bản JSON của app dùng để khôi phục từ vựng theo tài khoản.

1. Trong Dashboard, lấy **Project ref** của nguồn từ **Settings → General**. Chạy `npx supabase login`, `npx supabase projects list` và `docker info`. Khi thử quy trình lần đầu, dùng nguồn staging có tài khoản và file giả. Giữ lại cả ID phiên bản Worker và kết quả preflight của nguồn. [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)
2. Trong PowerShell, nhập ref nguồn và chạy hai lệnh sau. CLI in dòng `Target` chỉ database đã chọn. Kiểm tra đường dẫn hai file và xác nhận mỗi lệnh thoát mã 0. Nếu CLI báo không nhận `--remote`, dùng bản CLI hiện hành có cờ này. [Tham chiếu lệnh db dump](https://supabase.com/docs/reference/cli/supabase-db-dump)

~~~powershell
$sourceRef = (Read-Host 'Project ref Supabase nguồn đã đối chiếu trong Dashboard').Trim()
if ($sourceRef -notmatch '^[a-z0-9]{20}$') { throw 'Project ref không hợp lệ' }
$backupDir = Join-Path $env:LOCALAPPDATA ('DictaBackups\' + $sourceRef + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backupDir | Out-Null
npx supabase db dump "--remote=$sourceRef" --schema public --file (Join-Path $backupDir 'dicta-schema.sql')
if ($LASTEXITCODE -ne 0) { throw 'Chưa sao lưu được public schema' }
npx supabase db dump "--remote=$sourceRef" --schema public --data-only --use-copy --file (Join-Path $backupDir 'dicta-data.sql')
if ($LASTEXITCODE -ne 0) { throw 'Chưa sao lưu được public data' }
Get-ChildItem -LiteralPath $backupDir | Select-Object Name, Length
~~~

3. **Kiểm tra dump trước khi tiếp tục.** Mở hai file tại máy để kiểm tra `dicta-schema.sql` có DDL cho `public.dicta_online_state` và `dicta-data.sql` có khối `COPY` cùng các dòng dữ liệu. Khi nguồn đã ngừng ghi, chạy `select count(*) from public.dicta_online_state;` trong SQL Editor của đúng project nguồn. Chạy đoạn PowerShell sau trong phiên vừa dump rồi đối chiếu với số đếm SQL. Nếu bảng có dữ liệu mà số đếm là 0, số đếm lệch hoặc thiếu mốc kết thúc `COPY`, kiểm tra lại ref, lệnh dump và thời điểm chụp trước khi rollout.

~~~powershell
$schemaDump = Join-Path $backupDir 'dicta-schema.sql'
$dataDump = Join-Path $backupDir 'dicta-data.sql'
foreach ($path in @($schemaDump, $dataDump)) {
  if (!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -eq 0) {
    throw "File dump thiếu hoặc rỗng: $path"
  }
}
if (!(Select-String -LiteralPath $schemaDump -Quiet -Pattern '^\s*CREATE TABLE\s+(?:IF NOT EXISTS\s+)?"?public"?\."?dicta_online_state"?\s*\(')) {
  throw 'Dump schema thiếu bảng dicta_online_state'
}
$rows = 0
$inTable = $false
$complete = $false
$reader = [IO.File]::OpenText($dataDump)
try {
  while ($null -ne ($line = $reader.ReadLine())) {
    if (!$inTable) {
      $inTable = $line -match '^\s*COPY\s+"?public"?\."?dicta_online_state"?\s*\(.*\bFROM stdin;\s*$'
    } elseif ($line -eq '\.') {
      $complete = $true
      break
    } else { $rows++ }
  }
} finally {
  $reader.Dispose()
}
if (!$complete) { throw 'Không tìm thấy khối COPY hoàn chỉnh của dicta_online_state' }
"Số dòng dicta_online_state trong dump = $rows"
~~~

4. **Danh sách audio.** Trong SQL Editor nguồn, chạy truy vấn chỉ đọc dưới đây. Lưu kết quả CSV vào thư mục sao lưu. Giữ nguyên tên object có cả thư mục UUID. Đối chiếu với `audio_path` của bài đã tải xong.

~~~sql
select name as object_path, metadata->>'size' as bytes
from storage.objects
where bucket_id = 'dicta-online-audio'
order by name;
~~~

5. **File audio.** Mở **Storage → Files → dicta-online-audio**, tải bản thử của từng tệp. Lưu nhánh thư mục `<UUID>/<tên file>` như manifest. Với nhiều tệp, dùng công cụ S3 tương thích theo tài liệu Supabase để tải xuống theo bucket và kiểm tra số tệp, đường dẫn, kích thước. Giữ credential Storage ngoài thư mục chia sẻ và log. [Tải bản sao Storage](https://supabase.com/docs/guides/storage/management/download-objects)
6. **Tài khoản Auth.** Khi cần khôi phục cả dự án, dùng quy trình Supabase dành cho backup và restore Auth. Tài khoản và identities cần giữ UUID gốc để liên kết dữ liệu `public`. Cấu hình email, OAuth, redirect và key staging phải thiết lập riêng. Với bài diễn tập bên dưới, chỉ sao lưu người dùng giả từ nguồn staging. [Khôi phục bằng Supabase CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

### Diễn tập khôi phục trên staging

- **Bắt buộc, nhập JSON.** Trên staging hiện có, tạo tài khoản thử mới với bộ từ trống. Từ tài khoản thử nguồn, xuất sao lưu từ vựng JSON có bộ, thẻ và lịch ôn. Đăng nhập tài khoản trống, mở **Bộ từ → Nhập thẻ**, chọn JSON và bật giữ lịch. Xuất lại dữ liệu để đối chiếu số thẻ, bộ, liên kết và hạn ôn. [Định dạng JSON](docs/vocabulary-import.md)
- **Bắt buộc, kiểm tra dump.** Dùng tài khoản giả trên staging có dữ liệu đã đồng bộ, sao lưu rồi mở hai file và kiểm tra số dòng `COPY` khớp nguồn theo bước 3 của phần sao lưu. Lặp lại kiểm tra cho bản dump production trước migration. [Quy trình kiểm tra dump](#sao-lưu-database-auth-và-audio)
- **Tùy chọn, nạp lại bằng `psql`.** Có thể nạp dump dữ liệu vào Docker cục bộ theo mục bên dưới. Nếu muốn chạy đủ quy trình gồm Auth và phát audio từ trình duyệt ở bước 8, cần một Supabase đích sạch. Giữ production, staging nguồn và staging đích cùng hoạt động cần **project Supabase thứ ba**, vượt giới hạn **2 project Free đang hoạt động**. Hai kiểm tra bắt buộc ở trên dùng staging hiện có. [Giới hạn project Free](https://supabase.com/docs/guides/platform/billing-faq#how-many-free-projects-can-i-have)

#### Nạp thử dữ liệu SQL trên PostgreSQL 18.6 cục bộ (tùy chọn)

Dùng bản dump từ staging với tài khoản giả. Trong **SQL Editor của staging nguồn**, lấy UUID của tài khoản có dữ liệu để dựng khóa ngoại trong PostgreSQL cục bộ. Lưu riêng các dòng ở cột `fixture_sql` vào `dicta-auth-ids.sql` cùng thư mục dump, mỗi dòng một lệnh. Chỉ mang UUID sang môi trường thử.

~~~sql
select format('insert into auth.users(id) values (%L);', id) as fixture_sql
from auth.users
order by id;
~~~

Chạy PowerShell 7 tại repo với Docker Desktop đang mở và image `postgres:18.6` đã có. Script dùng schema Auth/Storage tối giản từ test SQL, dựng 11 migration đúng thứ tự, rồi nạp file `dicta-data.sql` nguyên vẹn. Container chạy cô lập và bị xóa khi dừng.

~~~powershell
$backupDir = (Read-Host 'Thư mục dump của staging nguồn giả').Trim()
$dataDump = (Resolve-Path -LiteralPath (Join-Path $backupDir 'dicta-data.sql') -ErrorAction Stop).ProviderPath
$authIds = (Resolve-Path -LiteralPath (Join-Path $backupDir 'dicta-auth-ids.sql') -ErrorAction Stop).ProviderPath
$files = @(
  'online.sql', 'auth.sql', '20261125_progress.sql', '20261125_private_lessons.sql',
  '20261204_vocabulary.sql', '20261204_vocabulary_rollout.sql', '20261204_vocabulary_library.sql',
  '20261204_vocabulary_review.sql', '20261204_vocabulary_review_snapshot.sql',
  '20261204_vocabulary_content_patch.sql', '20261204_vocabulary_letter_review.sql'
)
$schemaFiles = @('tests/sql/local-bootstrap.sql') + @($files | ForEach-Object { "supabase/$_" })
$container = 'dicta-restore-' + [guid]::NewGuid().ToString('N')
$dbPassword = [guid]::NewGuid().ToString('N')
docker run --pull=never --detach --rm --name $container --network none -e "POSTGRES_PASSWORD=$dbPassword" postgres:18.6 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker chưa chạy hoặc chưa có image postgres:18.6' }
try {
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    docker exec $container pg_isready -q -h 127.0.0.1 -U postgres
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 1
  }
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL cục bộ chưa sẵn sàng' }
  foreach ($file in $schemaFiles) {
    docker cp (Resolve-Path -LiteralPath $file -ErrorAction Stop).ProviderPath "${container}:/tmp/current.sql"
    if ($LASTEXITCODE -ne 0) { throw "Không chép được $file" }
    docker exec $container psql -X -q -U postgres -v ON_ERROR_STOP=1 -f /tmp/current.sql
    if ($LASTEXITCODE -ne 0) { throw "Lỗi khi dựng schema từ $file" }
  }
  docker cp $authIds "${container}:/tmp/auth-ids.sql"
  if ($LASTEXITCODE -ne 0) { throw 'Không chép được file UUID' }
  docker cp $dataDump "${container}:/tmp/data.sql"
  if ($LASTEXITCODE -ne 0) { throw 'Không chép được file data' }
  docker exec $container psql -X -q -U postgres -v ON_ERROR_STOP=1 --single-transaction -f /tmp/auth-ids.sql -f /tmp/data.sql
  if ($LASTEXITCODE -ne 0) { throw 'Khôi phục dữ liệu thất bại' }
  docker exec $container psql -X -U postgres -v ON_ERROR_STOP=1 -c 'select count(*) as restored_state_rows from public.dicta_online_state;'
  if ($LASTEXITCODE -ne 0) { throw 'Không đếm được dữ liệu sau khôi phục' }
} finally {
  docker stop $container | Out-Null
}
~~~

So `restored_state_rows` với số nguồn và khối `COPY`. Có thể chạy thêm các câu đếm ở bước 7 bên dưới trong `try` trước khi dừng container. Lỗi khóa ngoại thường do file UUID thiếu chủ sở hữu trong dump. Bài diễn tập này kiểm tra dump dữ liệu `public` nạp được vào schema của repo. Docker dùng Auth tối giản. Muốn kiểm tra nạp chính file `dicta-schema.sql` có DDL riêng của Supabase, khôi phục Auth thật hoặc phát file audio, dùng quy trình đầy đủ ở phần tiếp theo.

#### Khôi phục toàn project trên Supabase sạch (tùy chọn)

1. **Chuẩn bị nguồn giả.** Trên staging nguồn, dùng tài khoản email thử, tạo ít nhất một bài riêng có audio, luyện và đồng bộ tiến độ, lưu thẻ và bộ. Giữ bản sao nguồn. Dùng một project đích riêng khi có chỗ cho project thứ ba. Dùng tài khoản và audio giả cho toàn bộ bài diễn tập.
2. **Lấy Auth của nguồn thử.** Trong Dashboard nguồn thử, mở **Connect → Session pooler**. Ở thư mục repo, dùng `$sourceRef` và `$backupDir` từ bản sao lưu staging vừa tạo. Chép Host và Port vào PowerShell rồi chạy lệnh dưới. Nhập mật khẩu database khi terminal yêu cầu. Đích phải có cùng phiên bản schema Auth tương thích. Bản này có thể chứa hash mật khẩu của tài khoản giả, xử lý như file dump riêng.

~~~powershell
$productionUrl = (Get-Content -Raw -LiteralPath wrangler.jsonc | ConvertFrom-Json).vars.SUPABASE_URL
if ($sourceRef -notmatch '^[a-z0-9]{20}$' -or "https://$sourceRef.supabase.co" -eq $productionUrl -or
    !(Test-Path -LiteralPath (Join-Path $backupDir 'dicta-data.sql') -PathType Leaf)) {
  throw 'Cần bản dump từ nguồn staging có dữ liệu giả'
}
$env:PGHOST = (Read-Host 'Host của Session pooler staging nguồn').Trim()
$env:PGPORT = (Read-Host 'Port của Session pooler staging nguồn').Trim()
$env:PGUSER = "postgres.$sourceRef"
$env:PGDATABASE = 'postgres'
$env:PGSSLMODE = 'require'
if ($env:PGHOST -notmatch '^[a-z0-9.-]+\.pooler\.supabase\.com$') { throw 'Host pooler không hợp lệ' }
pg_dump -W --data-only --no-owner --no-privileges --table=auth.users --table=auth.identities `
  --file (Join-Path $backupDir 'dicta-auth-fixtures.sql')
if ($LASTEXITCODE -ne 0) { throw 'Chưa sao lưu được UUID Auth của nguồn staging' }
~~~

3. **Chuyển kết nối sang project staging đích sạch.** Mở **Connect → Session pooler** của đích. Trong PowerShell ở thư mục repo, nhập Host, Port, User và ref staging đích. Sau khi kiểm tra tự động, chạy `psql -X -W -c 'select current_database(), current_user;'` để xác nhận kết nối. Nếu lỗi mật khẩu hoặc `Tenant or user not found`, đối chiếu lại pooler username và project ref.

~~~powershell
$restoreRef = (Read-Host 'Project ref của staging đích sạch').Trim()
$productionUrl = (Get-Content -Raw -LiteralPath wrangler.jsonc | ConvertFrom-Json).vars.SUPABASE_URL
if ($restoreRef -notmatch '^[a-z0-9]{20}$' -or $restoreRef -eq $sourceRef -or
    "https://$restoreRef.supabase.co" -eq $productionUrl) { throw 'Cần project staging đích riêng' }
$env:PGHOST = (Read-Host 'Host của Session pooler staging đích').Trim()
$env:PGPORT = (Read-Host 'Port của Session pooler staging đích').Trim()
$env:PGUSER = (Read-Host 'User của Session pooler staging đích').Trim()
$env:PGDATABASE = 'postgres'
$env:PGSSLMODE = 'require'
if ($env:PGUSER -ne "postgres.$restoreRef" -or $env:PGHOST -notmatch '^[a-z0-9.-]+\.pooler\.supabase\.com$') {
  throw 'Thông tin pooler không khớp staging đích'
}
~~~

4. **Dựng lại schema bằng `psql`.** Trong thư mục repo, tạo đối số `-f` cho 11 file trong bảng ở trên, đúng thứ tự. Với fixture do chính nhánh này tạo, dùng 11 file làm nguồn khôi phục schema để có cả cấu hình bucket và policy trên Storage. Giữ `dicta-schema.sql` để đối chiếu. Khi phục hồi một nguồn có DDL riêng ngoài repo, khôi phục theo dump `dicta-schema.sql` và quy trình Supabase, tái lập riêng tùy chỉnh ở schema quản lý `auth`/`storage`. Chọn một phương án khôi phục DDL. Chạy cả dump schema và 11 file lên cùng đích sẽ gặp đối tượng trùng. Với fixture, lệnh chạy đủ 11 file là:

~~~powershell
$files = @(
  'online.sql', 'auth.sql', '20261125_progress.sql', '20261125_private_lessons.sql',
  '20261204_vocabulary.sql', '20261204_vocabulary_rollout.sql', '20261204_vocabulary_library.sql',
  '20261204_vocabulary_review.sql', '20261204_vocabulary_review_snapshot.sql',
  '20261204_vocabulary_content_patch.sql', '20261204_vocabulary_letter_review.sql'
)
$schemaArgs = foreach ($file in $files) { '-f'; (Join-Path 'supabase' $file) }
psql -X -W -v ON_ERROR_STOP=1 @schemaArgs
if ($LASTEXITCODE -ne 0) { throw 'Dừng khôi phục, chạy preflight để kiểm tra file lỗi' }
psql -X -W -v ON_ERROR_STOP=1 -f supabase/vocab-rollout-preflight.sql
~~~

   Kết quả đúng là `all_migrations_present = t`. Trong **Storage**, kiểm tra bucket `dicta-online-audio` tồn tại và đang private. Nếu `already exists`, kiểm tra đích có thật sự trống và mốc nào đã áp dụng trước khi thử lại.
5. **Khôi phục Auth rồi public data trong cùng giao dịch.** Kiểm tra **Authentication → Users** của đích chưa có người dùng thử. Dùng đúng `dicta-auth-fixtures.sql` và `dicta-data.sql` từ cùng nguồn.

~~~powershell
psql -X -W --single-transaction -v ON_ERROR_STOP=1 `
  -f (Join-Path $backupDir 'dicta-auth-fixtures.sql') `
  -f (Join-Path $backupDir 'dicta-data.sql')
if ($LASTEXITCODE -ne 0) { throw 'Dữ liệu chưa được khôi phục, xem lỗi đầu tiên' }
~~~

   Trong **Authentication → Users**, UUID của tài khoản thử phải khớp nguồn. Lỗi khóa ngoại thường do Auth thiếu UUID hoặc dùng dump sai nguồn. Dừng và kiểm tra UUID/schema. Giữ constraint hoạt động trong bài diễn tập. Với phục hồi cả project và dữ liệu Auth phức tạp hơn fixture, dùng [quy trình CLI của Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
6. **Phục hồi audio.** Mở **Storage → Files → dicta-online-audio** của đích. Tạo thư mục UUID nếu chưa có rồi tải file lên đúng `audio_path` theo manifest. Dùng Dashboard hoặc Storage API để metadata được tạo cùng file. Không chèn trực tiếp vào `storage.objects`. Giữ bucket private. Nếu không tải được, kiểm tra loại MIME và tên file, quota và quyền quản lý bucket. [Schema Storage](https://supabase.com/docs/guides/storage/schema/design)
7. **Đối chiếu trước khi mở app.** Trong SQL Editor của nguồn và đích, chạy cùng các câu đếm dưới đây rồi đối chiếu. Đếm thêm các bảng khác trong danh sách 13 nếu fixture có dữ liệu tương ứng. Với audio, chạy lại truy vấn manifest và so đường dẫn/kích thước của tất cả file đã sao lưu. Kiểm tra trước khi đăng nhập để lượt thử không tự tạo thêm dữ liệu.

~~~sql
select (select count(*) from auth.users) as users,
       (select count(*) from auth.identities) as identities,
       (select count(*) from public.dicta_online_state) as states,
       (select count(*) from public.dicta_online_lessons) as lessons,
       (select count(*) from public.dicta_cards) as cards,
       (select count(*) from public.dicta_decks) as decks,
       (select count(*) from public.dicta_deck_cards) as links,
       (select count(*) from public.dicta_card_schedule) as schedules;
~~~

8. **Thử từ trình duyệt.** Trỏ Worker thử riêng đến staging đích bằng URL và API key của đích, giữ AI tắt. Đăng nhập với tài khoản giả đã khôi phục. Mở vị trí luyện dở, bài riêng và phát audio; kiểm tra bộ, thẻ và lịch ôn. Đăng nhập tài khoản thử khác để xác nhận không thấy bài riêng. Nếu bài hiện mà audio lỗi `404`, kiểm tra đường dẫn object. Nếu lỗi `403`, kiểm tra phiên và policy private. Chỉ đánh dấu đạt sau khi phát được file và tiến độ cũ hiện đúng.

## Staging từng bước cho lần đầu

| Bước | Nơi bấm hoặc lệnh | Kết quả đúng | Lỗi thường gặp |
| --- | --- | --- | --- |
| 1. Mở repo | PowerShell 7 tại thư mục repo. Chạy `git status --short -b`, `git rev-parse --short HEAD`, rồi [kiểm tra các công cụ](#cài-công-cụ-trên-windows). | Đang ở `codex/vocab-phase5`. Ghi lại SHA. | Nếu đang ở thư mục khác, quay về repo đã dùng cho Phase 5. Công cụ mới cài có thể cần terminal mới. |
| 2. Chọn project thử | Supabase Dashboard → **New project** hoặc mở project staging riêng. Xem ref ở **Settings → General**. | Ref khác production và project ở gói Free. | Nếu hết chỗ cho project Free, dùng project staging hiện có hoặc chờ bố trí slot. |
| 3. Cài schema | Staging → **SQL Editor → New query**. Chạy preflight, từng file trong [bảng 11 file](#supabase-thử-nghiệm), rồi preflight sau mỗi file. | Số mốc tăng từ `0/11` đến `11/11` đối với project trống. | `already exists` báo có đối tượng cũ hoặc chọn nhầm đích. Kiểm tra trước khi chạy lại. |
| 4. Tạo tài khoản thử | **Authentication → Sign In / Providers → Email** rồi **Users → Add user → Create new user → Auto Confirm User**. Tạo A và B. Nạp fixture `value.words` cho A trước lần đăng nhập đầu. | Hai UUID riêng. A có kho cũ, B dùng kho bảng khi mở app. | Nếu A đã vào app, hãy chọn tài khoản A thử mới để nạp kho cũ. |
| 5. Tạo bản sao Worker | Chạy đoạn [tạo bản sao TEMP](#worker-thử-từ-nhánh-hiện-tại) tại repo. Vào **Settings → API Keys** của Supabase staging và nhập key vào `.dev.vars` ở TEMP. | Frontend, Worker và CSP cùng URL staging. Worker tên `dicta-rollout-xxxxxxxx`, AI tắt và có hai ID rate limit riêng. | Nếu bước kiểm tra đích dừng, tạo lại bản TEMP từ repo. `503` ở `/api/auth/config` thường do thiếu key hoặc sai URL. |
| 6. Chạy local | Tại TEMP, chạy `npx --package wrangler@4.171.0 wrangler dev --local --ip 127.0.0.1 --port 8787`. Mở `http://127.0.0.1:8787`. | Trang Dicta mở được. Chạy thử một bài mẫu rồi đăng nhập A và B bằng hai hồ sơ trình duyệt. | Nếu cổng bận, dừng tiến trình thử cũ hoặc dùng cổng khác và cập nhật URL Auth nếu thử OAuth. Nếu đăng nhập lỗi, kiểm tra Email provider, xác nhận email và URL staging. |
| 7. Thử dữ liệu | Làm [checklist hai tài khoản, hai thiết bị và năm cách ôn](#checklist-supabase-thật). Xuất JSON rồi thử nhập vào tài khoản trống. | Quyền dữ liệu tách đúng, lịch thay đổi đúng phương pháp, nghe và ôn vẫn dùng được khi AI tắt. | Nếu timeout hoặc dữ liệu khác kỳ vọng, giữ bản nháp và thu log đã che ở phần dưới. |
| 8. Diễn tập phục hồi | [Mở hai file dump và kiểm tra số dòng](#sao-lưu-database-auth-và-audio) trên dữ liệu giả. Tùy chọn nạp lại dump bằng `psql` trong Docker hoặc trên Supabase đích sạch. | Khối `COPY` đầy đủ và số dòng khớp nguồn. Với full restore, UUID khớp, mở đúng vị trí nghe và phát được audio. | Số dòng lệch cần kiểm tra nguồn và tạo lại dump. Supabase đích sạch là project thứ ba nếu giữ cả hai project đang chạy. |
| 9. HTTPS bắt buộc, AI tắt | Deploy [Worker HTTPS riêng](#deploy-thử-qua-https-với-quyền-giới-hạn-ở-worker-staging) trên Workers Free, kiểm tra và xóa Worker thử. | Deploy thành công với SQLite Durable Object, AI và hai binding rate limit. URL và đăng nhập trỏ đúng staging. | Kiểm tra gói, quyền token, phiên bản Wrangler và lỗi đầu tiên trong log deploy. |
| 10. Đánh giá AI khi duyệt | Tạo lại Worker thử nếu đã dọn. Bật AI cho [lượt đánh giá](#bật-ai-riêng-cho-lượt-đánh-giá-staging), xem dự toán rồi chạy với `--confirm`. | Năm mẫu chèn chỉ dẫn chạy đầu tiên với tệp tiến độ mới. Tắt AI lại sau lượt. | `401` thường do token thử hết hạn. `429` thì dừng và tiếp tục theo cùng tệp sau khi hạn mức được đặt lại. |

### Gửi log staging đã che thông tin

1. Ghi giờ và múi giờ, commit hoặc Deployment ID, bước tái hiện và kết quả mong đợi. Trong DevTools → **Network**, chọn request lỗi. Chép **method, path bỏ query/hash, HTTP status, mã lỗi và Request ID hoặc CF-Ray** nếu có. Với lỗi Wrangler hoặc SQL, chép vài dòng quanh lỗi đầu tiên và tên file, bỏ các giá trị riêng trong câu lệnh.
2. Dán vào file văn bản riêng trước. Tìm và thay **toàn bộ giá trị** sau `Authorization`, `Bearer`, `apikey`, `Cookie`, `Set-Cookie`, `access_token`, `refresh_token`, `sb_publishable_`, `sb_secret_`, JWT, token Cloudflare, mật khẩu hoặc connection string DB và URL ký bằng `[REDACTED]`. Xóa email, UUID tài khoản, đường dẫn audio chứa UUID và nội dung câu học riêng. Chỉ giữ tên header và mã lỗi nếu cần để chẩn đoán.
3. Đọc lại cả nội dung multiline và URL đã mã hóa trước khi gửi. Chỉ gửi đoạn văn bản đã che. HAR nguyên bản, file `.env`, `.dev.vars`, dump SQL và ảnh tab Headers có thể chứa credential. Nếu lỡ lộ secret, thu hồi hoặc xoay key/token ở nơi phát hành trước khi chia sẻ lại log.

~~~text
Staging | 2026-MM-DD HH:mm GMT+07 | commit <SHA>
Bước: đăng nhập A rồi mở Bộ từ
POST /rest/v1/rpc/dicta_vocab_library_context | 403 | <mã lỗi> | CF-Ray <mã>
Authorization: [REDACTED]
apikey: [REDACTED]
~~~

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

### Tiêu chí dừng và đường quay lại

Tạm dừng chuyển tài khoản mới nếu có mất dữ liệu, thẻ hoặc lịch xuất sai, cross-account đọc hay ghi, thiết bị cũ vẫn ghi được `value.words` đã khóa, lỗi đăng nhập hoặc nghe bài tăng rõ rệt, hoặc các thao tác chính vượt ngưỡng độ trễ ở nhiều lượt thử. Với lỗi riêng của chấm câu hoặc quỹ Neurons, tắt `DICTA_SENTENCE_AI_PROVIDER` trong cấu hình phát hành và tiếp tục kiểm tra cục bộ. Với lỗi dữ liệu, lưu snapshot trước khi chỉnh cờ và kiểm tra bản nháp trên các thiết bị bị ảnh hưởng.

- **Bản Worker cùng vòng đời của Durable Object.** Trong **Workers & Pages → youtube-dictation → Deployments**, mở menu `⋯` của phiên bản ổn định, chọn **Rollback**. Có thể dùng `npx --package wrangler@4.171.0 wrangler rollback VERSION_ID --name youtube-dictation` khi đã xác nhận version và được duyệt. Cloudflare tạo deployment mới nhận 100% traffic cho version đó. Tải lại các tab cũ trước khi xác minh assets. Rollback Worker giữ trạng thái dữ liệu trên Supabase và Durable Object. Cloudflare chỉ cho chọn trong 100 phiên bản gần nhất đang được giữ. [Cách rollback Worker](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- **Bản Worker từ trước lần khai báo `v1-sentence-check`.** Cloudflare chặn rollback xuyên qua lần đổi vòng đời của lớp Durable Object. Chuẩn bị sẵn một bản sửa phát hành tiến lên, giữ tag, binding và export `SentenceChecks`, tắt provider AI và dùng phần giao diện/Worker tương thích với cả dữ liệu mới lẫn cũ. Thử bản này trên staging trước. Giữ namespace chứa hạn mức và cache trong khi sửa. [Giới hạn rollback khi đổi binding](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/#bindings)
- **Chỉ một tài khoản gặp lỗi từ vựng.** Sau khi sao lưu, dùng giao dịch khóa và đặt `dicta_vocab_migrations.active = false` theo [runbook Phase 1](VOCAB-PHASE-1.md#quay-lại). So sánh tiến độ nghe, dữ liệu bảng từ vựng mới và file tải xuống. Chỉ bật lại sau khi đã xử lý nguyên nhân và kiểm tra bản nháp offline.

Đề xuất xem xét dọn `value.words` sau ít nhất **6 tháng kể từ khi kết thúc rollout**, khi không còn thiết bị sử dụng luồng cũ và từng tài khoản có bản sao đã kiểm tra khôi phục. Duyệt riêng một file migration chỉ thêm công cụ báo cáo và dọn có xác nhận theo tài khoản. Thử chế độ chỉ đọc, xuất bản nguồn, so checksum rồi mới xem xét xóa có kiểm soát trong đợt sau. Phase 5 giữ nguyên hoàn toàn nguồn cũ.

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

### Luồng khách, nhập và ôn

- [ ] Dùng hồ sơ trình duyệt mới, xóa dữ liệu site **staging** nếu cần. Khi còn là khách, thêm một thẻ và luyện một câu nghe. Đăng nhập B từ cùng tab, bấm **Nhập dữ liệu**. Đợi báo đã đồng bộ, tải lại rồi kiểm tra đúng một thẻ và tiến độ ở B. Đăng nhập A ở hồ sơ riêng và đối chiếu A chỉ có dữ liệu của A.
- [ ] Tạo bộ mới, nhập [CSV mẫu](docs/vocabulary-import-example.csv). Kiểm tra xem trước, sửa lỗi một dòng rồi xác nhận nhập. Chọn **Thêm bộ mẫu vào thư viện**, thêm cùng bộ hai lần và đối chiếu số thẻ. Tạo một thẻ thuộc hai bộ, sau đó thử **Gỡ khỏi bộ này** và xác nhận thẻ vẫn còn trong bộ kia. Thử **Xóa thẻ** và **Hoàn tác** riêng.
- [ ] Chuẩn bị ít nhất năm thẻ có nghĩa, một thẻ có họ từ và giới từ, một từ lặp chữ và một cụm có khoảng trắng. Ôn lần lượt **Lật thẻ**, **Gõ từ tiếng Anh**, **Ghép cặp**, **Luyện theo level** và **Sắp xếp chữ cái**. Kiểm tra bỏ qua câu tự viết, lưu ví dụ có xác nhận và tình huống mất mạng. Với mỗi cách, ghi lại `level`, `due` và `lastReviewed` trước và sau. Các cách luyện tập và tùy chọn **Ôn ngay** giữ nguyên lịch. Bài level ở chế độ cập nhật lịch mới được ghi lịch. Chỉ thao tác xác nhận lưu ví dụ có thể ghi nội dung.
- [ ] Thoát giữa phiên và mở lại. Với review snapshot, đối chiếu phạm vi, bộ đếm và thứ tự thẻ còn lại. Thử cả trường hợp một thiết bị xóa thẻ đang có trong phiên đã mở của thiết bị kia.
- [ ] Giả lập đổi ngày mà không chỉnh đồng hồ đăng nhập. Trong hai request staging đã xác thực đến RPC `dicta_vocab_library_context`, đặt `p_today` lần lượt là ngày D và D+1. Chuẩn bị một bộ ba thẻ lần lượt đến hạn D, D+1 và D+2 bằng JSON có lịch. Đối chiếu bộ đếm tăng từ một lên hai thẻ và mở phiên đến hạn có số tương ứng. Lặp lại qua giao diện ở hai ngày thực khi dùng thử 2 đến 3 ngày.
- [ ] Để tab đang dùng luồng JSON cũ mở trước khi migrate tài khoản thử A, lưu snapshot từ server, migrate từ thiết bị khác rồi thử lưu từ trong tab cũ. Trong Network, chờ lỗi `DICTA_RELOAD_VOCABULARY`, đối chiếu `value.words` và các bảng mới không bị sửa, sau đó tải lại app. Với client có xử lý của Phase 5, kiểm tra thông báo yêu cầu tải lại và giữ bản nháp. Nếu tab đang chạy bundle cũ hơn, ghi lại thông báo thực tế và lưu nội dung đang sửa trước khi tải lại. SQL trigger vẫn giữ nguyên dữ liệu trên server.

### Khôi phục và an toàn bộ nhớ

- [ ] Trên staging, xuất **toàn thư viện JSON có lịch ôn**. Nhập vào tài khoản thử sạch bằng **Nhập thẻ** và bật giữ lịch. Với bản sao trên 5.000 dòng, chọn lần lượt từng phần của bản sao. Xuất lại và đối chiếu nghĩa, ví dụ, nguồn, họ từ, giới từ, tên bộ, bộ rỗng, liên kết nhiều bộ, level, ngày đến hạn và ngày ôn gần nhất. Đối chiếu bằng danh tính thẻ và tên bộ vì ID bộ ở tài khoản đích có thể đổi. Bản ghi đã xóa mềm được lưu trong snapshot quản trị nhưng không khôi phục qua trình nhập đang dùng.
- [ ] Tạo bản sao của tệp rồi làm hỏng JSON, thêm liên kết đến thẻ không tồn tại hoặc đưa ngày sai định dạng. Kiểm tra preview báo lỗi và số thẻ trên server giữ nguyên nếu chưa xác nhận phần hợp lệ.
- [ ] Trong hồ sơ staging bỏ được, dùng một profile đã chặn lưu trên trình duyệt hoặc dùng fixture kiểm tra quota trong bộ Node. Đối chiếu thông báo khi IndexedDB không dùng được, vẫn tải trang qua server khi online. Khi localStorage không ghi được thao tác mới, đợi thông báo lưu thất bại và đối chiếu server không có thay đổi ngoài thao tác đã được xác nhận. Tách phép thử cache và hàng đợi để phân biệt đường lỗi.
- [ ] Hai tab cùng A thử nhập cùng một lô rồi đóng một tab giữa chừng. Mở lại kiểm tra mốc tiếp tục, số thẻ và lịch không nhân đôi. Sau đó xếp một sửa đổi của A khi offline, đăng xuất và đăng nhập B. Xác nhận B không thấy bản nháp A và không gửi thao tác mang ID của A. Đăng nhập lại A để đồng bộ và đối chiếu bản xuất. Dùng bản sao trước khi thử đăng xuất trong tab có bản nháp thật.
- [ ] Thử Worker mới với dự án staging cũ chưa có đủ 11 file và với tài khoản đã có `value.words`. Kiểm tra thông báo lỗi tính năng thư viện nếu schema thiếu và việc mở sổ tay cũ khi RPC trạng thái chưa tồn tại. Sau đó dùng project staging đã áp đủ schema cho các bước ghi.

### Bảo mật và dữ liệu hiển thị

- [ ] Trong SQL Editor staging, đối chiếu RLS trên `dicta_cards`, `dicta_decks`, `dicta_deck_cards`, `dicta_card_schedule`, các bảng cờ, biên nhận, kế hoạch và thành viên đã gỡ. Bảng nội bộ chỉ mở quyền cần dùng. Các RPC của ứng dụng lấy chủ từ `auth.uid()` hoặc helper xác minh phiên. Với từng `SECURITY DEFINER`, kiểm tra `search_path` được đặt rõ ràng, hàm nội bộ và công cụ quản trị không cho `anon` hoặc người dùng thường gọi. Với các RPC review snapshot, thẻ theo ID, trang, import và content patch, thử token A trên ID thuộc B và kiểm tra B không thay đổi.
- [ ] Dùng chuỗi văn bản có dấu `<`, `>`, dấu nháy và dấu xuống dòng trong từ, tên bộ, nghĩa, ví dụ và kết quả AI giả lập. Nội dung phải hiển thị dưới dạng chữ và màn hình vẫn thao tác được. Với xuất CSV, thử dữ liệu mở đầu bằng `=`, `+`, `-`, `@` và kiểm tra bằng trình soạn thảo văn bản. Ô xuất cần có dấu nháy đơn bảo vệ. Nhập lại CSV có BOM, dấu nháy kép và xuống dòng trong ô bằng tệp mẫu cục bộ.
- [ ] Kiểm tra `/api/check-sentence` bằng cấu hình cục bộ hoặc môi trường thử tắt AI. Thiếu phiên trả `401`, sai Origin trả `403`, dữ liệu không hợp lệ trả `400`, provider tắt trả `503` với kiểm tra cục bộ vẫn dùng được. Dùng fake binding trong bộ Node để xác minh cache, `429`, timeout, lỗi provider, hạn mức, không gửi câu vào log và chỉ hiển thị trường đã qua xác thực cấu trúc. Chỉ đánh giá model thật khi chủ dự án duyệt.

### Bàn phím, cảm ứng và responsive

- [ ] Mở Device Toolbar và thử ở chiều rộng **360, 768 và 1280 px**. Không có thanh cuộn ngang. Bấm được mọi nút thao tác cơ bản, gồm nút **Xóa dòng** và nút ghép cặp có vùng chạm tối thiểu 44×44 px. Lặp lại trên điện thoại thật nếu có.
- [ ] Ở cả năm cách ôn, đi bằng `Tab` và `Shift+Tab`, chọn bằng `Enter` hoặc `Space` theo loại nút, gõ trực tiếp nơi hỗ trợ, thử lật thẻ và ghép cặp chỉ bằng bàn phím. Kiểm tra focus vào đúng phần mở, không thoát khỏi modal khi còn mở, có chỉ báo focus rõ và quay lại nơi mở khi đóng. Nếu đóng phiên đang làm, kiểm tra hộp xác nhận.
- [ ] Dùng NVDA hoặc VoiceOver kiểm tra tên dialog và nút, trạng thái đúng/sai và tiến độ qua live region mà không bị đọc lặp. Bật `prefers-reduced-motion` trong hệ điều hành hoặc bảng Rendering của DevTools. Kiểm tra thao tác vẫn đủ và chỉ báo trạng thái dễ nhận ra bằng chữ hoặc biểu tượng. Kiểm tra tương phản chữ thông thường tối thiểu 4,5:1, chữ lớn 3:1 và đường viền trạng thái thiết yếu 3:1.

### Độ trễ từ trình duyệt qua PostgREST

1. Dùng tài khoản staging có 20.000 thẻ. Mở DevTools → **Network**, bật **Disable cache** trong lúc đo cold load và lọc `rest/v1/rpc/`. Đo riêng phiên cold với dữ liệu chưa nằm trong cache của app và phiên warm sau khi đã mở. Ghi tốc độ mạng giả lập, thời gian và loại thiết bị. Dùng một lượt không throttling và một lượt giả lập mạng/CPU chậm để tách ảnh hưởng.
2. Mở màn bộ, chuyển sang trang 50 thẻ tiếp theo, tìm một từ và bắt đầu phiên ôn. Đối chiếu `dicta_vocab_library_context`, `dicta_vocab_library_page`, `dicta_vocab_review_snapshot` hoặc `dicta_vocab_letter_review_snapshot`, rồi lượt lấy thẻ của snapshot. Ghi tổng thời gian từ tương tác đến nội dung hiện ra (Performance), thời gian `Waiting for server response` và `Duration` của mỗi request (Network). Khi đo tìm kiếm, ghi riêng độ trễ debounce.
3. Chạy lại **5 lần** mỗi ca, lưu trung vị và lần chậm nhất. Ngưỡng tạm trên staging là **khoảng 1 giây** từ mở màn bộ đến khi nội dung dùng được và **khoảng 500 ms** cho một trang 50 thẻ. Lưu số đo tìm kiếm và mở phiên để so giữa các bản. SQL cục bộ trong báo cáo chỉ là thời gian PostgreSQL, còn ngân sách này tính cả HTTP và giao diện.

## Chi phí 0 đồng và dọn staging

- [ ] Xác nhận **Cloudflare Workers Free** trong tài khoản quản lý Worker và kiểm tra đồ thị Neurons trước khi chạy đánh giá. Quỹ chung là 10.000 Neurons/ngày. Stage chỉ bật AI sau khi được duyệt. Với tệp tiến độ đánh giá mới, 5 mẫu chèn chỉ dẫn chạy đầu tiên. Có thể duyệt lô `--limit 5` trước, rồi tiếp tục với cùng tệp tiến độ. Script in số mẫu đã chạy theo từng nhóm. Tệp tiến độ từ Phase 4 tiếp tục theo thứ tự ban đầu. [Hạn mức Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [ ] Trong Supabase Dashboard, kiểm tra tổ chức chứa production và tổ chức chứa staging ở **Billing**. Chọn Free và giữ tổng số project Free hoạt động trong phạm vi giới hạn **2**. Mở **Reports → Database → Database size** của từng project. Đọc **Database size** thay vì tổng disk (disk có WAL và tệp hệ thống). [Gói Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Giới hạn 2 project](https://supabase.com/docs/guides/platform/billing-faq) · [Dung lượng database và disk](https://supabase.com/docs/guides/platform/database-size)
- [ ] **Trước deploy hoặc chạy migration**, tạo dump schema/data và bản base64 kho cũ theo quy trình trên. Sau deploy, tải bản JSON bổ sung theo tài khoản khi tính năng có sẵn. Lưu bản có ngày ở nơi kiểm soát truy cập và đối chiếu số thẻ, bộ, vài hạn ôn. Với bản sao định kỳ hoặc phục hồi toàn project, lên lịch dump và lưu cả Auth, danh sách và file audio khi cần. [Quy trình sao lưu](#sao-lưu-database-auth-và-audio) · [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
- [ ] **Thử khôi phục** trên tài khoản staging sạch. Mở **Bộ từ → Nhập thẻ**, chọn JSON rồi bật giữ lịch. Với hơn 5.000 thẻ, xác nhận từng phần. Xuất lại để so số thẻ, bộ, liên kết, nội dung và hạn ôn theo checklist. Kiểm tra tệp tiến độ riêng và bản database/Storage nếu đang phục hồi toàn bộ project. [Định dạng và quy trình nhập JSON](docs/vocabulary-import.md)
- [ ] **Khi sắp tạm dừng do không hoạt động**, mở project trong Dashboard và sử dụng thường xuyên bằng app thật. Supabase có thể tạm dừng project Free ít hoạt động trong 7 ngày. Mức hoạt động thấp có thể vẫn bị tạm dừng. Theo dõi email của chủ project. Khi bị **Paused**, mở đúng tổ chức và project, bấm **Resume project** và xác nhận. Xem hạn khôi phục trong project. Theo tài liệu hiện hành, **Resume** trong Studio có cửa sổ tới một năm. Nếu hết hạn, tải backup và Storage được cung cấp trong project trước khi tạo project mới và khôi phục. [Tạm dừng và mở lại project Free](https://supabase.com/docs/guides/platform/free-project-pausing) · [Khôi phục sang project mới](https://supabase.com/docs/guides/platform/migrating-within-supabase/dashboard-restore)
- [ ] **Dung lượng tăng** đến hơn **250 MB** (50% của 500 MB) hoặc sau **6 tháng**, tùy mốc nào tới trước, thì xem lại báo cáo dung lượng và đo bảng biên nhận. Giữ bản nháp [dọn biên nhận 90 ngày](supabase/proposals/vocabulary_receipt_retention.sql) ngoài lần phát hành này. Trước khi duyệt cần chốt cách xử lý hàng đợi offline quá 90 ngày, thao tác phụ thuộc biên nhận cũ và cách chứng minh replay không ghi trùng sau dọn. Dọn thẻ đã xóa mềm là việc khác. Chỉ sau khi được duyệt, bật `pg_cron`, dùng `supabase/vocabulary-maintenance.sql` và kiểm tra `cron.job`, `cron.job_run_details` theo [runbook Phase 1](VOCAB-PHASE-1.md).
- [ ] **Khi thử xong**, xuất bản sao và kiểm tra project ref staging cùng tên Worker `dicta-rollout-xxxxxxxx`. Có thể tạm dừng project Supabase Free qua **Settings → General → Project availability → Pause Project**. Chỉ chọn **Delete project** khi đã xác nhận bỏ vĩnh viễn dữ liệu staging. Trong **Workers & Pages**, chọn đúng Worker thử rồi dùng **Manage Service → Delete** với quyền phù hợp. Xác minh Worker production và project Supabase production vẫn hoạt động. Thu hồi token Worker thử nếu đã tạo. Xóa `.dev.vars` và bản sao TEMP của staging sau khi quyết định giữ bản xuất nào. [Tạm dừng hoặc xóa project Supabase](https://supabase.com/docs/guides/platform/delete-project) · [Xóa Worker thử](https://developers.cloudflare.com/workers/tutorials/deploy-a-realtime-chat-app/#uninstall-your-application)

- [Xem phiên bản PostgreSQL trên Supabase](https://supabase.com/docs/guides/database/postgres/which-version-of-postgres)
- [Thay đổi PostgreSQL 13](https://www.postgresql.org/docs/13/release-13.html)
- [Supabase Session pooler](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Worker chạy cục bộ](https://developers.cloudflare.com/workers/local-development/)
