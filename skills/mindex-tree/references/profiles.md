# Profile: dạy kb.mjs hiểu một loại văn bản mới

Profile là một file JSON. Nơi đặt:

- `knowledge/_meta/profiles/<tên>.json` — riêng cho kho này (ưu tiên; cùng `name` sẽ ghi đè profile có sẵn).
- `knowledge/_tools/profiles/` — profile đi kèm công cụ (bị ghi đè khi cập nhật công cụ).

Sau khi thêm: `kb detect file.md` để xem điểm, `kb ingest … --profile <tên> --dry-run` để xem cây.

## Profile dạng dàn ý (`"mode": "outline"`)

```json
{
  "name": "contract-vn",
  "label": "Hợp đồng (ĐIỀU 1, 1.1, a)",
  "mode": "outline",
  "cite": "Điều 3 mục 3.2 → <doc>/d3/3-2",
  "outlineSkip": ["diem"],
  "detect": [
    { "pattern": "^HỢP ĐỒNG\\b", "weight": 6, "flags": "mu" },
    { "pattern": "^ĐIỀU\\s+\\d+", "weight": 3 }
  ],
  "levels": [
    { "type": "dieu", "key": "d", "pattern": "^Điều\\s+(?<num>\\d+)\\s*[.:]", "flat": true },
    { "type": "muc",  "key": "",  "pattern": "^(?<num>\\d+\\.\\d+)\\.?\\s+\\S", "within": ["dieu"] },
    { "type": "diem", "key": "",  "pattern": "^(?<num>[a-zđ])\\)\\s+\\S", "flags": "u" }
  ],
  "tail": ["^ĐẠI DIỆN BÊN A"]
}
```

| Trường | Ý nghĩa |
|---|---|
| `levels` | Các cấp **từ ngoài vào trong**. Vị trí trong mảng = độ sâu (`lvl = vị trí + 1`). |
| `pattern` | Regex JS so với dòng đã bỏ `#`, `>`, `**` ở đầu (trừ khi `"raw": true`). Nhóm `(?<num>…)` là số hiệu, `(?<title>…)` là tiêu đề. Cờ mặc định `iu` (không phân biệt hoa thường). |
| `key` | Tiền tố đoạn id: `d` + `5` → `d5`. Để `""` thì dùng số (`a`, `1-1`). |
| `flat` | id gắn thẳng dưới doc (`doc/d5`) thay vì dưới cấp cha (`doc/c2/d5`). Dùng cho cấp được đánh số liên tục toàn văn bản (Điều). |
| `roman` | Đổi số La Mã sang số (`Chương II` → `c2`). |
| `within` | Chỉ nhận khi đang nằm trong một trong các cấp này (chặn `1.` ngoài Điều bị coi là khoản). |
| `titleNext` | Khi dòng chỉ có "Chương I", lấy dòng kế làm tiêu đề. |
| `numFromTitle` | id lấy slug tiêu đề (cho tiêu đề không đánh số). |
| `raw` | So regex trên dòng gốc (cần cho `#`). |
| `detect` | Regex + trọng số để tự nhận profile. `baseScore` là điểm sàn. |
| `tail` | Dòng mở đầu phần cuối (nơi nhận, chữ ký): từ đó trở đi thành một mục `_phan-cuoi`, không bị gộp vào Điều cuối. |
| `outlineSkip` | Loại mục không liệt kê trong INDEX văn bản (khoản, điểm) để INDEX gọn; vẫn tra được bằng `read`/`find`. |
| `cite` | Mẫu id hiển thị trong INDEX/QUERY_GUIDE (`<doc>` được thay bằng doc id). |

Thứ tự ưu tiên khi một dòng khớp nhiều cấp: cấp đứng trước trong `levels` thắng → viết pattern loại trừ nhau (ví dụ `^\d+\.\s` không khớp `1.1.`).

Trích dẫn tự nhiên (`read <doc> "điều 5 khoản 2"`) hiểu các từ: phần, chương, mục, tiểu mục, điều, khoản, điểm, ánh xạ tới `type` cùng tên. Đặt `type` theo các từ này khi có thể.

## Profile dạng bảng (`"mode": "table"`)

```json
{
  "name": "procedure-list",
  "label": "Danh mục thủ tục hành chính",
  "mode": "table",
  "headerKeywords": ["thu tuc", "linh vuc", "thoi han giai quyet", "phi"],
  "idColumns": ["^ma( tthc| thu tuc)?$"],
  "groupColumns": ["^linh vuc"],
  "titleColumns": ["ten thu tuc", "^ten"]
}
```

Các regex cột so với tên cột **đã bỏ dấu, chữ thường**. Mỗi dòng → một mục `record` (`doc/<mã>`), nhóm theo cột phân nhóm → `doc/g-<slug>`. Mỗi ô thành dòng `- **Cột**: giá trị` → lọc được bằng `find --where "Cột=giá trị"` và vá bằng `update --set`. Nhiều bảng trong một file → mỗi bảng thành `doc/t1`, `doc/t2`.

## Gợi ý profile cho các loại thường gặp

- Tiêu chuẩn/quy chuẩn kỹ thuật (`1`, `1.1`, `1.1.1`): dùng `outline-vn` hoặc tạo profile số thập phân 3 cấp.
- Văn bản hợp nhất (có chú thích [1], [2]): giữ chú thích ở cuối mục; nếu nhiều thì tách thành file riêng.
- Biểu mẫu: ingest như `markdown-headings`; ô trống giữ nguyên để agent biết trường cần điền.
- Sổ tay/FAQ: mỗi câu hỏi là `##` → id theo câu hỏi.
