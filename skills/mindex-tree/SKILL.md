---
name: mindex-tree
description: Build, query and maintain a project-local knowledge base made only of structured Markdown files (no Obsidian, no vector DB, no graph DB). Converts any source (laws, decrees, internal regulations, plans, task lists by code, department/staff lists, manuals; PDF/DOCX/XLSX/HTML or raw .md) into a navigable tree of groups → documents → units (Chương/Điều/khoản/điểm, sections, records) with line-addressable anchors, append-only timestamped versioning, and a zero-dependency Node CLI (kb.mjs) for find/read/update/add. Use when the user wants to turn documents into "tri thức", a knowledge memory, a kho tri thức, an agent-readable knowledge base, or to query/update one that already exists (a folder with INDEX.md + _tools/kb.mjs).
---

# Mindex Tree — Kho tri thức Markdown dạng cây

Biến tài liệu thành **cây tri thức .md** nằm ngay trong dự án. Agent chỉ cần đọc `INDEX.md` gốc rồi đi dần xuống nhánh con cho tới đúng mục cần — hoặc gọi `kb.mjs find/read` để lấy đúng đoạn, tốn ít token nhất.

## Kiến trúc (đọc 1 lần là hiểu)

```
knowledge/                       ← gốc kho (mặc định; đổi bằng --root)
├── INDEX.md                     ← ĐIỂM VÀO DUY NHẤT cho agent (tự sinh)
├── <nhóm>/<nhóm-con>/
│   ├── _group.md                ← mô tả nhóm (sửa tay được)
│   ├── INDEX.md                 ← danh sách văn bản (tự sinh)
│   └── <doc-id>/
│       ├── _doc.md              ← metadata văn bản: số hiệu, hiệu lực, profile, fidelity… (sửa tay được)
│       ├── INDEX.md             ← mục lục: id + dải dòng L.. (tự sinh)
│       └── content.md | part-01.md, part-02.md…   ← TRI THỨC, mỗi mục mở đầu bằng anchor
├── _sources/raw/                ← file gốc (pdf, docx…) — sao lưu
├── _sources/normalized/         ← bản .md chuẩn hoá đã ingest (bất biến, đối chiếu nguyên văn)
├── _meta/  registry.json (cache) · ledger.json (hash chống sửa) · QUERY_GUIDE.md · CHANGELOG.md · config.json · profiles/
└── _tools/kb.mjs + profiles/    ← công cụ được copy vào kho → dự án tự đủ, không cần skill vẫn truy vấn được
```

Anchor của mỗi mục (một dòng HTML comment, không hiện khi render):

```
<!-- @kb id=luat-dlm/d3/k2 type=khoan lvl=6 v=1 at=2026-12-09T23:47+07:00 title="2. Thời hạn trả lời là 72 giờ." sl=32-33 -->
```

Phạm vi một mục = từ anchor tới anchor kế tiếp có `lvl` ≤ nó, hoặc tới `<!-- @kb-break -->`. `sl` = dòng trong bản nguồn chuẩn hoá. Registry chỉ là cache, sinh lại được bằng `kb index` — **file .md là nguồn sự thật**.

Công cụ: `node <skill-dir>/scripts/kb.mjs …` trước khi có kho; sau `init` dùng `node knowledge/_tools/kb.mjs …`. Toàn bộ lệnh: `kb.mjs help`.

## Quy trình A — Dựng kho mới

1. **Khởi tạo** (một lần): `node <skill>/scripts/kb.mjs init --root knowledge --title "Kho tri thức UBND xã X"`.
2. **Đưa nguồn về .md có cấu trúc** nếu chưa phải md → đọc `references/convert-to-md.md` (PDF, scan, DOCX, DOC, XLSX/CSV, HTML, ảnh). Rồi `kb normalize in.md --out clean.md` để nối dòng gãy, bỏ số trang, chuẩn Unicode NFC.
3. **Nhận diện**: `kb detect clean.md` → profile + metadata (số hiệu, ngày ban hành, hiệu lực). Profile có sẵn:
   - `legal-vn` — Luật, NĐ, TT, QĐ, Quy chế, Nội quy, Điều lệ: Phần/Chương/Mục/Điều/khoản/điểm.
   - `outline-vn` — Kế hoạch, Báo cáo, Hướng dẫn, Công văn: I./1./1.1./a).
   - `task-list` — bảng công việc theo mã/loại. `org-directory` — bảng phòng ban/nhân sự.
   - `markdown-headings` — mặc định theo #/##/###.
   Văn bản loại khác → thêm profile JSON, xem `references/profiles.md`.
4. **Chọn nhóm** theo `references/grouping.md` (lĩnh vực → loại văn bản; tổ chức/phòng ban; công việc). Đặt tên nhóm: `kb group phap-ly/dat-dai --title "Pháp luật đất đai" --desc "…"`. Mô tả nhóm quyết định agent có rẽ đúng nhánh không — viết rõ.
5. **Chọn độ trung thực** (fidelity) — xem bảng dưới.
6. **Ingest**: `kb ingest clean.md --group phap-ly/dat-dai --id ldd-2024 --raw goc.pdf [--profile legal-vn] [--fidelity verbatim] [--dry-run]`. Luôn chạy `--dry-run` trước với tài liệu lạ để xem cây mục; sai thì sửa nguồn/đổi profile, không sửa tay content.md.
7. Kiểm tra `INDEX.md` của văn bản: số mục, tiêu đề, có mục nào "nuốt" nội dung không. `kb verify`.
8. Nếu fidelity ≠ verbatim: rút gọn nội dung **dưới** từng anchor (giữ nguyên dòng anchor), rồi `kb seal <doc-id>`.
9. Gợi ý thêm vào `CLAUDE.md`/`AGENTS.md` của dự án: “Tri thức nghiệp vụ ở `knowledge/INDEX.md`; truy vấn bằng `node knowledge/_tools/kb.mjs`”.

Doc id: ngắn, ổn định, không dấu (`ldd-2024`, `nd-12-2025`, `qc-chi-tieu-noi-bo`, `cv-2026-12`). Id mục sinh tự động theo trích dẫn: `ldd-2024/d5/k2/a` = Điều 5 khoản 2 điểm a (Điều đánh số liên tục nên id Điều không phụ thuộc Chương).

## Quy trình B — Truy vấn (tiết kiệm token)

1. Đọc `knowledge/INDEX.md` → chọn nhóm → `INDEX.md` nhóm → `INDEX.md` văn bản (mục lục có id + dải dòng). Không mở cả content.md.
2. Lấy đúng đoạn:
   - `kb read <id> --depth 0` → thân mục + danh sách id mục con, rồi đi sâu khi cần.
   - `kb read <doc-id> "điều 5 khoản 2 điểm a"` → trích dẫn tự nhiên.
   - Hoặc công cụ Read với offset/limit theo `Lx–y` trong INDEX.
3. Chưa biết vị trí: `kb find "từ khoá" --limit 5` (không dấu được, `"cụm từ"` để khớp cụm, `--doc/--group/--type` để thu hẹp).
4. Dữ liệu bảng (công việc/nhân sự): `kb find --where "Trạng thái=Đang xử lý" --where "Người xử lý~van a" --fields`.
5. Mặc định `read` trả **bản mới nhất** và ghép đúng vị trí (đánh dấu ⟳). Câu hỏi “tại thời điểm…” → `--asof YYYY-MM-DD`. Mục bị bãi bỏ có cảnh báo ⚠. Văn bản `condensed` mà cần nguyên văn → `kb read <id> --source`.
6. Trả lời người dùng kèm trích dẫn id/điều khoản và phiên bản/ngày hiệu lực khi có.

## Quy trình C — Cập nhật / bổ sung (append-only)

**Không bao giờ sửa nội dung tri thức đã ghi.** Mọi thay đổi là một khối mới ghi nối cuối file, có `v`, `at`, `eff`, `status`, `src`, `note`; nội dung cũ giữ nguyên và vẫn xem được (`--history`, `--v N`, `--asof`).

| Tình huống | Lệnh |
|---|---|
| Khoản/điều được sửa đổi | `kb update ldd-2024/d5/k2 --text "2. …" --eff 2027-01-01 --src "Luật 05/2026/QH15" --note "sửa thời hạn"` |
| Sửa cả điều (kèm khoản con) | `kb update ldd-2024/d5 --file dieu5-moi.md --eff …` (khoản con tự nhận id + phiên bản) |
| Bãi bỏ | `kb update ldd-2024/d7 --status repealed --src "…" --note "…"` |
| Thêm khoản/điều mới | `kb add --parent ldd-2024/d5 --type khoan --num 4 --text "4. …" --eff …` |
| Cập nhật trường của bản ghi | `kb update cv-2026-12/cv-001 --set "Trạng thái=Hoàn thành" --set "Ghi chú=…"` |
| Thêm bản ghi | `kb add --parent cv-2026-12/g-hanh-chinh --id CV-010 --set "Mã CV=CV-010" --set "Nội dung=…"` |
| Văn bản mới thay thế toàn bộ văn bản cũ | `ingest` thành doc id mới (`ldd-2024` → `ldd-2027`); sửa `_doc.md` của văn bản cũ: `status: het-hieu-luc`, `desc: Thay thế bởi ldd-2027` |

Chi tiết và các ca khó: `references/versioning.md`. Mọi thao tác được ghi vào `_meta/CHANGELOG.md`. `kb verify` phát hiện nội dung cũ bị sửa trực tiếp (so hash trong ledger).

## Độ trung thực & tiết kiệm token

| fidelity | Khi dùng | Quy tắc |
|---|---|---|
| `verbatim` (mặc định) | Luật, NĐ, TT, QĐ, quy chế, nội quy, hợp đồng, biểu mức/định mức, bất cứ thứ gì có thể bị trích dẫn hoặc có giá trị pháp lý | Giữ nguyên văn. Tiết kiệm token bằng điều hướng (`--depth`, INDEX), không bằng cắt chữ. |
| `condensed` | Kế hoạch, báo cáo, hướng dẫn nghiệp vụ, biên bản, tài liệu tham khảo dài | Rút gọn dưới từng anchor nhưng **giữ**: số liệu, mốc thời gian, hạn, tiền, tên người/đơn vị, nghĩa vụ (phải/không được), điều kiện, ngoại lệ, mã hiệu. Bỏ: căn cứ, lời dẫn, câu lặp, văn phong hành chính. Nguyên văn vẫn ở `_sources/` (`read --source`). |
| `outline` | Tài liệu chỉ cần biết “có gì, ở đâu” | Mỗi mục 1–2 dòng tóm tắt + từ khoá. |

Khi tự đánh giá: nếu câu trả lời sai một con số/một chữ “không” có thể gây hậu quả → `verbatim`. Chi tiết kỹ thuật rút gọn: `references/token-budget.md`.

## Quy tắc bắt buộc

- Không sửa tay `INDEX.md`, `registry.json`, dòng anchor, hay nội dung phía trên `<!-- @kb-break -->`. Metadata thì sửa `_doc.md`/`_group.md` rồi `kb index`.
- Không tự bịa id: lấy từ INDEX, `find`, `tree` hoặc trích dẫn tự nhiên.
- Sau khi thêm hàng loạt: `kb verify`; trước thay đổi lớn: `kb backup`.
- Nguồn chưa rõ cấu trúc (không có Điều/I./#) → thêm tiêu đề Markdown vào bản chuẩn hoá trước khi ingest, đừng ingest một khối phẳng.
- Kết quả trả lời phải dựa trên nội dung đọc được từ kho; nếu kho không có, nói rõ là không có.

## Mở rộng

- Loại văn bản mới → profile JSON trong `knowledge/_meta/profiles/` (ưu tiên hơn profile của `_tools`). `references/profiles.md`.
- Cấu hình (`_meta/config.json`): `splitLines` (ngưỡng tách file, 800), `outlineMax` (số dòng mục lục tối đa), `readMax`, `tz`, `keepEmptyCells`.
- Liên kết chéo: dùng `tags` trong `_doc.md` (vd. `dept:tai-chinh`, `linh-vuc:dat-dai`) và nhắc id văn bản liên quan trong `desc`.
- Kho rất lớn: chia nhóm sâu hơn thay vì tăng kích thước INDEX; `find --group` để giới hạn phạm vi.
