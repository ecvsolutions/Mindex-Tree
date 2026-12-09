# 🌳 Mindex Tree

**Kho tri thức Markdown dạng cây cho AI agent** — không cần vector DB, không cần Obsidian, không cần graph DB. Chỉ có file `.md` + một CLI Node không phụ thuộc thư viện.

> *EN:* Mindex Tree is an agent skill that turns documents (laws, regulations, plans, task lists, staff directories…) into a navigable tree of Markdown files, so any AI agent can find the exact clause with minimal tokens.

---

## Mục đích

AI agent thường "nhồi" cả tài liệu dài vào context: tốn token, dễ sót, khó trích dẫn. Mindex Tree làm ngược lại — giống **mục lục của một cuốn sách**: agent mở mục lục, rẽ đúng chương, đọc đúng trang, thay vì đọc cả cuốn.

## Chức năng

| Chức năng | Mô tả |
|---|---|
| **Chuyển đổi** | PDF / DOCX / XLSX / HTML / `.md` → cây `nhóm → văn bản → mục` (Chương/Điều/khoản/điểm, I./1./a), bảng, bản ghi) |
| **Điều hướng tiết kiệm token** | `INDEX.md` nhiều tầng + anchor có dải dòng; agent chỉ đọc đúng đoạn cần |
| **Truy vấn** | `kb find` (từ khoá, không dấu, lọc theo nhóm/loại, lọc bảng `--where`) và `kb read` (hiểu trích dẫn tự nhiên: `"điều 5 khoản 2 điểm a"`) |
| **Cập nhật append-only** | `kb update / add` ghi nối, không sửa nội dung cũ; xem lịch sử `--history`, `--asof <ngày>`, `--v N` |
| **Toàn vẹn** | `kb verify` phát hiện sửa tay trái phép (hash ledger), `kb backup`, `CHANGELOG.md` tự sinh |
| **Profile có sẵn** | `legal-vn`, `outline-vn`, `task-list`, `org-directory`, `markdown-headings` (thêm profile JSON tuỳ ý) |
| **Độ trung thực** | `verbatim` (nguyên văn) · `condensed` (rút gọn) · `outline` (chỉ mục) |
| **Tự đủ** | Sau `init`, CLI được copy vào kho (`knowledge/_tools/kb.mjs`) — dự án truy vấn được mà không cần skill |

Ví dụ gần gũi: kho tri thức giống **tủ hồ sơ có nhãn** — nhãn ngoài (INDEX) cho biết ngăn nào, nhãn trong (anchor) cho biết trang nào; khi luật sửa đổi, bạn **kẹp thêm tờ bổ sung** chứ không tẩy xoá tờ cũ.

## Cấu trúc repo

```
skills/mindex-tree/      ← skill chuẩn Claude (SKILL.md + references/ + scripts/)
dist/mindex-tree.skill   ← gói .skill (zip) để tải/import trực tiếp
.claude-plugin/          ← manifest plugin + marketplace cho Claude Code
adapters/AGENTS.snippet.md ← đoạn hướng dẫn dán vào AGENTS.md cho agent khác
install.sh               ← cài nhanh cho nhiều agent
```

Yêu cầu: **Node.js ≥ 18** (CLI không có dependency).

---

## Cài đặt nhanh

### 1. Claude (chuẩn gốc)

**Claude Code — qua plugin marketplace** (khuyến nghị):
```
/plugin marketplace add ecvsolutions/Mindex-Tree
/plugin install mindex-tree@mindex-tree
```

**Claude Code — copy thủ công:**
```bash
git clone https://github.com/ecvsolutions/Mindex-Tree && cd Mindex-Tree
./install.sh claude --global      # → ~/.claude/skills/mindex-tree
./install.sh claude               # → .claude/skills/ của dự án hiện tại
```

**Claude.ai / Claude Desktop:** *Settings → Capabilities → Skills → Upload skill*, chọn file [`dist/mindex-tree.skill`](dist/mindex-tree.skill) (hoặc zip thư mục `skills/mindex-tree`).

Sau đó chỉ cần nói: *"Dùng mindex-tree biến thư mục `docs/` thành kho tri thức"*.

### 2. Các agent khác

Các agent dưới đây đọc cùng định dạng `SKILL.md` (thư mục có `SKILL.md` + file kèm), chỉ khác **nơi đặt**. Dùng `install.sh` hoặc copy `skills/mindex-tree` vào đúng đường dẫn:

| Agent | Cài cho dự án | Cài toàn cục |
|---|---|---|
| **OpenAI Codex (CLI/IDE)** | `.agents/skills/mindex-tree` | `~/.agents/skills/mindex-tree` |
| **Google Antigravity** | `.agent/skills/mindex-tree` | `~/.gemini/antigravity/skills/mindex-tree` |
| **Gemini CLI** | `.gemini/skills/mindex-tree` | `~/.gemini/skills/mindex-tree` |
| **VS Code + GitHub Copilot** | `.github/skills/mindex-tree` | `~/.copilot/skills/mindex-tree` |

```bash
./install.sh codex            # hoặc: antigravity | gemini | copilot
./install.sh antigravity --global
```

> ⚠️ Các công cụ này đổi đường dẫn khá nhanh. Nếu agent không nhận skill, xem tài liệu "skills" mới nhất của công cụ đó, rồi copy thư mục vào đúng chỗ — nội dung skill không cần đổi.

### 3. Agent chưa hỗ trợ SKILL.md (Cursor, Windsurf, Cline, Aider, Zed, …)

Dùng "chế độ tối giản": đặt skill trong repo và trỏ agent tới nó bằng file chỉ dẫn của công cụ đó.

1. Copy `skills/mindex-tree/` vào dự án (giữ nguyên `scripts/` và `references/`).
2. Dán nội dung [`adapters/AGENTS.snippet.md`](adapters/AGENTS.snippet.md) vào file hướng dẫn của agent:

| Công cụ | File/nơi dán |
|---|---|
| Codex, nhiều agent mới | `AGENTS.md` |
| Claude Code | `CLAUDE.md` |
| Gemini CLI / Antigravity | `GEMINI.md` |
| Cursor | `.cursor/rules/mindex-tree.mdc` |
| Windsurf | `.windsurf/rules/mindex-tree.md` |
| Cline | `.clinerules/mindex-tree.md` |
| Copilot | `.github/copilot-instructions.md` |
| Aider | `CONVENTIONS.md` |

Vì CLI chạy độc lập, mọi agent có terminal đều dùng được:
```bash
node skills/mindex-tree/scripts/kb.mjs init --root knowledge --title "Kho tri thức của tôi"
node knowledge/_tools/kb.mjs find "thời hạn trả lời"
```

---

## Bắt đầu nhanh (5 lệnh)

```bash
KB="node skills/mindex-tree/scripts/kb.mjs"
$KB init --root knowledge --title "Kho tri thức"
$KB ingest quy-che.md --group noi-quy --id qc-2026 --dry-run   # xem cây mục trước
$KB ingest quy-che.md --group noi-quy --id qc-2026 --raw quy-che.pdf
node knowledge/_tools/kb.mjs read qc-2026 "điều 5 khoản 2"
node knowledge/_tools/kb.mjs update qc-2026/d5/k2 --text "2. …" --eff 2027-01-01 --src "QĐ 05/2026"
```

Chi tiết đầy đủ 3 quy trình (dựng kho · truy vấn · cập nhật) trong [`skills/mindex-tree/SKILL.md`](skills/mindex-tree/SKILL.md).

## Giấy phép

MIT — xem [LICENSE](LICENSE).
