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

**Claude Code — cài thành plugin** (khuyến nghị):

Trong phiên Claude Code:
```
/plugin marketplace add ecvsolutions/Mindex-Tree
/plugin install mindex-tree@mindex-tree
```

Hoặc trong terminal:
```bash
claude plugin marketplace add ecvsolutions/Mindex-Tree
claude plugin install mindex-tree@mindex-tree
```

Kiểm tra: `claude plugin list` phải thấy `mindex-tree@mindex-tree` với trạng thái `enabled`. Khi cài thành plugin, skill có tên đầy đủ là `mindex-tree:mindex-tree`.

Cập nhật / gỡ bỏ:
```bash
claude plugin marketplace update mindex-tree   # lấy phiên bản mới
claude plugin uninstall mindex-tree@mindex-tree
```

**Claude Code — copy thủ công:**
```bash
git clone https://github.com/ecvsolutions/Mindex-Tree && cd Mindex-Tree
./install.sh claude --global      # → ~/.claude/skills/mindex-tree
./install.sh claude               # → .claude/skills/ của dự án hiện tại
```

**Claude.ai / Claude Desktop:** *Settings → Capabilities → Skills → Upload skill*, chọn file [`dist/mindex-tree.skill`](dist/mindex-tree.skill) (hoặc zip thư mục `skills/mindex-tree`).

Sau đó chỉ cần nói: *"Dùng mindex-tree biến thư mục `docs/` thành kho tri thức"*.

### 2. Cài một lệnh cho mọi agent — `npx skills` (khuyến nghị)

[`skills`](https://github.com/vercel-labs/skills) là CLI cài skill chung cho ~70 agent (Claude Code, Codex, Cursor, Gemini CLI, Antigravity, Copilot, Windsurf, Cline, OpenCode…). Nó tự tìm `skills/mindex-tree/SKILL.md` trong repo này:

```bash
npx skills add ecvsolutions/Mindex-Tree                       # chọn agent tương tác, cài vào dự án
npx skills add ecvsolutions/Mindex-Tree -g -a codex -a gemini-cli -y   # cài toàn cục cho agent chỉ định
npx skills add ecvsolutions/Mindex-Tree --list                # chỉ xem có skill gì
```
(Yêu cầu Node.js ≥ 22.20 cho riêng CLI `skills`; bản thân `kb.mjs` chỉ cần Node ≥ 18.)

### 3. Cài tay / từng agent

Mọi agent dưới đây dùng **cùng định dạng** `SKILL.md`; chỉ khác nơi đặt. Mẹo: `.agents/skills/` là đường dẫn dự án chung của Codex, Cursor, Gemini CLI, Antigravity, Copilot, Cline, OpenCode.

| Agent | Dự án | Toàn cục | Lệnh `install.sh` |
|---|---|---|---|
| **Claude Code** | `.claude/skills/` | `~/.claude/skills/` | `claude` |
| **OpenAI Codex** | `.agents/skills/` | `~/.agents/skills/` | `codex` |
| **Cursor** | `.agents/skills/` | `~/.cursor/skills/` | `cursor` |
| **Gemini CLI** | `.gemini/skills/` hoặc `.agents/skills/` | `~/.gemini/skills/` | `gemini` |
| **Google Antigravity** | `.agents/skills/` (cũ: `.agent/skills/`) | `~/.gemini/config/skills/` (cũ: `~/.gemini/antigravity/skills/`) | `antigravity` |
| **VS Code + Copilot** | `.github/skills/` hoặc `.agents/skills/` | `~/.copilot/skills/` | `copilot` |
| **Windsurf** | `.windsurf/skills/` | `~/.codeium/windsurf/skills/` | `windsurf` |
| **Cline / OpenCode** | `.agents/skills/` | `~/.agents/skills/` · `~/.config/opencode/skills/` | `cline` · `opencode` |

```bash
git clone https://github.com/ecvsolutions/Mindex-Tree && cd Mindex-Tree
./install.sh codex                 # cài vào dự án hiện tại (.agents/skills)
./install.sh antigravity --global  # cài toàn cục
```

Cách riêng của từng công cụ:
- **Codex:** trong phiên Codex gõ `$skill-installer` và dán link repo; hoặc copy như bảng trên rồi khởi động lại Codex.
- **Gemini CLI:** `gemini skills install https://github.com/ecvsolutions/Mindex-Tree.git --path skills/mindex-tree` (thêm `--scope workspace` để cài cho dự án). Kiểm tra bằng `/skills list`.
- **VS Code / Copilot:** bật Agent mode; skill được tự phát hiện từ `.github/skills/`.
- **Claude.ai / Desktop:** *Settings → Capabilities → Skills → Upload*, chọn [`dist/mindex-tree.skill`](dist/mindex-tree.skill).

> ⚠️ Đường dẫn các công cụ này thay đổi khá nhanh (đối chiếu tháng 12/2026 với tài liệu Codex, VS Code, Antigravity và bảng của `vercel-labs/skills`). Nếu agent không nhận skill, xem tài liệu "skills" mới nhất của công cụ đó — nội dung skill không cần đổi.

### 4. Agent chưa hỗ trợ SKILL.md (Zed, Aider, …)

Chế độ tối giản — skill vẫn dùng được vì CLI chạy độc lập:

1. Copy `skills/mindex-tree/` vào dự án (giữ `scripts/` và `references/`).
2. Dán [`adapters/AGENTS.snippet.md`](adapters/AGENTS.snippet.md) vào file chỉ dẫn của agent: `AGENTS.md` (Codex & nhiều agent), `CLAUDE.md`, `GEMINI.md`, `.cursor/rules/`, `.windsurf/rules/`, `.clinerules/`, `.github/copilot-instructions.md`, `CONVENTIONS.md` (Aider).
3. Chạy trực tiếp:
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
