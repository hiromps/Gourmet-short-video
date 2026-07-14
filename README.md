# Gourmet-short-video

Instagramリール/TikTok向けの「グルメ紹介ショート動画」を、**台本作成 → 動画編集 → 量産・投稿計画**まで
Claude Codeの Agent Skills で自動生成するためのプロジェクト。

台本の型（文体・企画フォーマット）が異なる2つの姉妹スキルと、共通の Remotion 動画編集エンジンで構成される。

## スキル一覧

| スキル | 型のベース | 特徴 |
|---|---|---|
| [`instagram-daihon`](.claude/skills/instagram-daihon/SKILL.md) | 神戸グルメまひろ風 | 関西弁ミックス・激しいオノマトペ・断言フック・ハッシュタグ25〜30個・飲食専門 |
| [`yui-daihon`](.claude/skills/yui-daihon/SKILL.md) | Yui（@iam_yui_o0）風 | 標準語寄りの柔らかい常体・比喩フック・世界観/映え重視・ハッシュタグ3〜5個・ジャンル横断 |

両スキルとも以下の3モードを持つ：

- **台本モード**（素材動画なし）: フック案×3・台本本体・キャプション・撮影カットリストの4点セットを生成
- **編集モード**（素材動画あり）: 台本 → カット表 → `cuts.json` → Remotionレンダー → 完成mp4
- **量産モード**（複数店舗・複数本）: 制作キュー表 → 台本一括生成 → バッチレンダー → 投稿カレンダー提案

## 使い方（Claude Code）

このリポジトリを Claude Code のプロジェクトとして開くと、`.claude/skills/` 配下のスキルが自動的に利用可能になる。

```
「東大阪のクレープ屋の台本作って」          → instagram-daihon または yui-daihon が自動起動
「この動画素材で編集して」（動画を添付）     → 編集モードでカット編集・テロップ付与まで実行
「この5店舗分まとめて台本作って」           → 量産モードでキュー表→バッチ生成
```

どちらのスキルを使うかは依頼内容から自動判定される（迷ったら明示的に「Yui風で」「まひろ風で」と指定）。
詳しい手順・禁止事項は各 `SKILL.md` と `references/` 配下のドキュメントを参照。

他プロジェクトへ持ち込む場合は、ルート直下の `instagram-daihon.skill` / `yui-daihon.skill`
（Agent Skills パッケージ形式）をそのままインポートすればよい。

## Remotion 動画編集パイプライン

台本の編集モード・量産モードは `reel/`（instagram-daihon用）と `reel-yui/`（yui-daihon用）の
Remotion プロジェクトで実際のレンダリングを行う。両者は同じテンプレート構成。

```bash
cd reel   # または reel-yui
npm install

# 単発レンダー
npx remotion render GourmetReel out/final.mp4 --codec=h264 --crf=20

# 量産（cuts/ 配下の複数JSONを一括レンダー）
for f in cuts/*.json; do
  npx remotion render GourmetReel "out/$(basename "$f" .json).mp4" --props="$f" --codec=h264 --crf=20
done
```

編集の単一ソースは `cuts.json`（カット・テロップ・テーマの宣言的定義）で、
コンポーネント本体（`src/GourmetReel.tsx` / `src/telops.tsx`）は基本的に書き換えない。
フォーマットは `reel/cuts.json` のサンプルを参照。デザイン調整は `src/telops.tsx` 冒頭の
`THEMES` / `LAYOUT` 定数のみ触る。

素材動画は `public/uploads/<店slug>/` に置く運用（fpsは素材準拠）。

## リポジトリに含まれないもの

実店舗の撮影素材・レンダー済み動画・個人のSNSプロフィール画像など、公開に適さないデータは
`.gitignore` で除外している（`uploads/`, `outputs/`, `reel*/public/`, `reel*/out/`, `reel-yui/cuts.json` など）。
実案件で使う際はローカルに素材を配置して利用すること。
