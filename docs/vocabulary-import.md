# Nhập và xuất bộ từ Dicta

Mở **Bộ từ**, chọn **Nhập thẻ**, rồi chọn tệp CSV, tệp JSON hoặc dán văn bản. Xem trước các dòng lỗi và cảnh báo trước khi xác nhận. Mỗi lần nhập hỗ trợ tối đa 5.000 dòng dữ liệu. Khi tải bản sao JSON lớn hơn, chọn **Phần của bản sao JSON**, xem trước và xác nhận từng phần. Dicta giữ các liên kết bộ và lịch ôn theo từng thẻ trong mỗi phần.

Một thẻ được xác định bằng từ tiếng Anh, từ loại và nghĩa. Nếu thiếu từ loại, Dicta dùng loại thẻ. Khi so sánh, Dicta chuẩn hóa Unicode, chữ hoa thường, khoảng trắng và dấu nháy đơn. Hai thẻ cùng từ có thể có nghĩa hoặc từ loại khác nhau. Dòng trùng hoàn toàn bổ sung liên kết bộ cho thẻ đã có. Tùy chọn **Chỉ bổ sung trường còn trống** cũng bổ sung dữ liệu thiếu trên thẻ đã có. Thẻ đã có giữ nguyên level và lịch ôn. Thẻ mới bắt đầu ở level 1. **Rải ngày ôn đầu** mặc định xếp tối đa 20 thẻ mới mỗi ngày. Khi bật khôi phục lịch ôn từ JSON, các thẻ mới có lịch trong tệp giữ lịch đó.

## CSV hoặc văn bản dán

Dùng UTF-8, có hoặc không có BOM. Dicta tự nhận dấu phẩy, dấu chấm phẩy hoặc tab. Dòng tiêu đề có thể đổi thứ tự cột. Nếu bỏ tiêu đề, dùng thứ tự `word,part,meaning,example,deck,family,prepositions`. Chỉ `word` bắt buộc. Có thể bỏ các cột còn trống ở cuối dòng.

| Cột | Dữ liệu |
| --- | --- |
| `word` | Từ hoặc cụm từ tiếng Anh, tối đa 80 ký tự |
| `part` | Từ loại, tối đa 40 ký tự |
| `meaning` | Nghĩa, tối đa 300 ký tự |
| `example` | Câu ví dụ, tối đa 500 ký tự |
| `deck` | Tên một bộ, tối đa 60 ký tự |
| `family` | Mảng JSON các mục `{ "word": "…", "part": "…", "note": "…" }` |
| `prepositions` | Mảng JSON các mục `{ "prompt": "… ___ …", "answer": "…", "phrase": "…", "meaning": "…" }` |

Đặt một ô chứa dấu phân cách, dấu ngoặc kép hoặc xuống dòng trong cặp ngoặc kép. Mỗi dấu `"` bên trong một ô đã đặt ngoặc kép được ghi thành `""`. Cột họ từ và giới từ dùng cùng cấu trúc với JSON bên dưới. Một thẻ ở nhiều bộ có thể lặp ở nhiều dòng với tên bộ khác nhau. Dicta nhận ra các dòng đó là cùng một thẻ và hợp nhất liên kết. Khi xuất CSV, Dicta thêm dấu nháy đơn trước giá trị có thể được trình bảng tính đọc như công thức. Dùng JSON để giữ nguyên chính xác toàn bộ dữ liệu.

[Tệp CSV mẫu](vocabulary-import-example.csv)

## JSON đầy đủ

Một tệp là một đối tượng UTF-8 có `format` bằng `"dicta-vocabulary"`, `version` bằng `1` và mảng `cards`. Các mảng `decks`, `memberships`, `schedules` là tùy chọn. Mỗi phần tử `memberships` hoặc `schedules` dùng ID của một thẻ đã khai báo. Một bộ có thể có trong `decks` dù chưa có thẻ. ID trong `decks` dùng để nối dữ liệu trong tệp. Khi nhập, Dicta tìm bộ tương ứng trong tài khoản theo tên, hoặc tạo bộ người dùng mới. Bộ hệ thống mang tên `Chưa phân loại`.

| Mục | Trường |
| --- | --- |
| `cards[]` | `word` bắt buộc. `id` là chuỗi tối đa 150 ký tự, duy nhất trong tệp. Nếu bỏ ID, Dicta tạo ID mới. |
| Nội dung thẻ | `partOfSpeech`, `note`, `context` tương ứng với `part`, `meaning`, `example` của CSV. `kind` có thể là `word`, `phrase`, `collocation`, `phrasal` hoặc chuỗi rỗng. Các trường tùy chọn khác gồm `source` (100 ký tự), `lessonId` (150 ký tự), `topic` (60 ký tự), `family`, `prepositions`. |
| `family[]` | Tối đa 8 mục mỗi thẻ. Các chuỗi `word` (80 ký tự), `part` (40 ký tự) và `note` (300 ký tự) đều bắt buộc. |
| `prepositions[]` | Tối đa 8 mục mỗi thẻ. `prompt` (500 ký tự) phải có chỗ trống `___`, `answer` dài tối đa 80 ký tự. Có thể thêm cả `phrase` và `meaning`, mỗi trường tối đa 300 ký tự. |
| `decks[]` | Chuỗi `id` (150 ký tự), `name` (60 ký tự), `kind` tùy chọn (`user` mặc định hoặc `system`), `sortOrder` tùy chọn (số nguyên, mặc định `0`). |
| `memberships[]` | `cardId` và `deckId`. Tạo nhiều mục cho một thẻ để đưa thẻ vào nhiều bộ. |
| `schedules[]` | `cardId`, `level` từ 1 đến 5, `due` và `lastReviewed` là ngày `YYYY-MM-DD` hoặc `null`. Tệp xuất từ dữ liệu đã chuyển đổi có thể kèm `stage` cũ. |

Tệp JSON có thể kèm lịch ôn khi xuất một bộ hoặc toàn thư viện. Để khôi phục danh sách bộ và lịch ôn, dùng liên kết trong tệp và bật tùy chọn giữ lịch. Khi một thẻ trùng thẻ sẵn có, Dicta dùng thẻ sẵn có. ID bộ có thể được tạo mới khi nhập vào tài khoản khác.

[Tệp JSON mẫu](vocabulary-import-example.json)
