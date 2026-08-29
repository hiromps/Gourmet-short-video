# hiro-daihon スキルのインストール（配布パッケージ用）

hiro / oc.eat 専用のグルメショート動画スキル。企画採点→台本→Remotion編集→
AIナレーション合成→投稿計画まで一括で行う。本体は `SKILL.md`、詳細手順は
`references/`、Remotionテンプレートとフォントは `assets/`、ナレーション合成
スクリプトは `scripts/` に同梱。

## インストール先

- **Claude Code（他プロジェクト・他マシン）**：このフォルダごと
  `~/.claude/skills/hiro-daihon/`（全プロジェクト共通）または
  対象プロジェクトの `.claude/skills/hiro-daihon/` に置く
- **claude.ai / デスクトップアプリ**：このフォルダを zip のまま
  設定 → 機能（Capabilities）→ スキル からアップロード

## 動作要件

| 要件 | 用途 | 備考 |
|---|---|---|
| Node.js 18+ | Remotionレンダー・mix-narration.js | 初回に `npm install`（assets/remotion-template 内） |
| ffmpeg / ffprobe | 素材解析・プロキシ変換・ナレーション混合 | PATHに通す |
| Fish Audio MCP | AIナレーション生成（Step 7・必須） | 下記設定。無い環境では narration-tts.md 記載のstdioハーネスで代替 |
| フォント | テロップ描画 | `assets/remotion-template/public/fonts/` に同梱（Noto Serif JP Bold・SIL OFL 1.1）。追加設定不要 |

## Fish Audio MCP の設定例（.mcp.json）

APIキーは環境変数か `.claude/settings.local.json` の `env` に置き、
`.mcp.json` には `${VAR}` 参照だけを書く（キーの直書き禁止）。

```json
{
  "mcpServers": {
    "fish-audio": {
      "command": "npx",
      "args": ["-y", "@zhoujinandrew/fish-audio-mcp-server"],
      "env": {
        "FISH_API_KEY": "${FISH_API_KEY}",
        "FISH_MODEL_ID": "s2.1-pro-free",
        "FISH_OUTPUT_FORMAT": "wav",
        "FISH_AUTO_PLAY": "false"
      }
    }
  }
}
```

- Windows は `"command": "cmd", "args": ["/c", "npx", "-y", "@zhoujinandrew/fish-audio-mcp-server"]`
- `FISH_MODEL_ID=s2.1-pro-free` は期間限定の無料枠。終了後は `s2.1-pro`（要チャージ）に変更
- ボイスは Holiday Twist に固定（ID・パラメータは `references/narration-tts.md`）

## 作業フォルダ

成果物はプロジェクト直下の `work/<店slug>-reel/`（中間物）と `outputs/`（納品物）に
置く。claude.ai 環境では `/mnt/user-data/work/`・`/mnt/user-data/outputs/` を使う
（各リファレンスに併記済み）。
