# Gourmet-short-video

Instagramリール/TikTok向けの「グルメ紹介ショート動画」を、**台本作成 → 動画編集 → 量産・投稿計画**まで
Claude Codeの Agent Skills で自動生成するためのプロジェクト。

台本の型（文体・企画フォーマット）が異なる複数の姉妹スキルと、共通の Remotion 動画編集エンジンで構成される。

## スキル一覧

### 現役（実案件で日常的に使用・最も改良を重ねている）

| スキル | 対象 | 特徴 |
|---|---|---|
| [`hiro-daihon`](.claude/skills/hiro-daihon/SKILL.md) | hiro本人 / Instagramアカウント oc.eat | oc.eat自身の投稿実績を最優先した企画・台本ルール。企画適性の採点、AIナレーションの自動生成・合成（Fish Audio, Holiday Twist音声）までワンストップ |
| [`sayuri-daihon`](.claude/skills/sayuri-daihon/SKILL.md) | さゆり（ユーザーの配偶者） | hiro-daihonの女性版派生。テロップの見た目（フォント・配色）はhiro-daihonと完全共通にしつつ、文体とナレーション話速だけを差し替え |

| [`cinematic-beat-edit`](.claude/skills/cinematic-beat-edit/SKILL.md) | 編集レイヤー（全スキル共通で併用） | 参考リール（GM Visuals系）を実測解析して言語化した「拍同期シネマティック編集」。BPM計測→1拍/2拍でカット→2キーフレームのズーム＋4種カーブ→ドロップ直撃の大ズーム＋ブラー遷移→無音ブレイク→暖色グレードを `cuts.json` で宣言しRemotionでレンダー。AE/Premiere/DaVinci/CapCutでの手動再現手順も収録 |

この2スキルは実際の投稿 → インサイト分析 → スキル改訂のサイクルを繰り返し運用しており、
禁止事項・テロップ仕様・ナレーション設計・キャプションテンプレートが他スキルより細かく
整備・更新され続けている。新規のグルメ動画案件はまずこの2スキルを使う。

### 過去に使用・基盤としての参考（現在は積極的に使っていない）

| スキル | 型のベース | 特徴 |
|---|---|---|
| [`instagram-daihon`](.claude/skills/instagram-daihon/SKILL.md) | 神戸グルメまひろ風 | 関西弁ミックス・激しいオノマトペ・断言フック・ハッシュタグ25〜30個・飲食専門 |
| [`yui-daihon`](.claude/skills/yui-daihon/SKILL.md) | Yui（@iam_yui_o0）風 | 標準語寄りの柔らかい常体・比喩フック・世界観/映え重視・ハッシュタグ3〜5個・ジャンル横断 |
| [`gurupo-daihon`](.claude/skills/gurupo-daihon/SKILL.md) | — | ナレーションを後付け前提（VELO等）にした編集専用スキル。AI音声の生成・合成は行わない |

hiro-daihon / sayuri-daihon のRemotionテンプレート・ナレーション合成の仕組みは、
instagram-daihon / yui-daihon のエンジンをフォークして作られている。

すべてのスキルが以下の3モードを持つ：

- **台本モード**（素材動画なし）: フック案×3・台本本体・キャプション・撮影カットリストの4点セットを生成
- **編集モード**（素材動画あり）: 台本 → カット表 → `cuts.json` → Remotionレンダー → 完成mp4
  （hiro-daihon / sayuri-daihonはさらにAIナレーションの生成・合成まで行い、完成品として納品する）
- **量産モード**（複数店舗・複数本）: 制作キュー表 → 台本一括生成 → バッチレンダー → 投稿カレンダー提案

## 使い方（Claude Code）

このリポジトリを Claude Code のプロジェクトとして開くと、`.claude/skills/` 配下のスキルが自動的に利用可能になる。

```
「hiro風の台本作って」「oc.eat用に」        → hiro-daihon が自動起動
「さゆり用のグルメ動画」                    → sayuri-daihon が自動起動
「東大阪のクレープ屋の台本作って」          → まひろ風/Yui風を明示すれば instagram-daihon / yui-daihon も利用可
「この動画素材で編集して」（動画を添付）     → 編集モードでカット編集・テロップ付与・ナレーション合成まで実行
「この5店舗分まとめて台本作って」           → 量産モードでキュー表→バッチ生成
「この動画みたいにシネマティックに」「音ハメで」 → cinematic-beat-edit が編集レイヤーを担当（台本・テロップは上記スキル）
「この参考動画の編集を解析して」（動画を添付）  → cinematic-beat-edit の解析スクリプトでカット・拍・ズーム・カーブを数値化
```

どのスキルを使うかは依頼内容から自動判定される。特に指定がなければ現役の hiro-daihon /
sayuri-daihon が優先され、まひろ風・Yui風がほしい場合は「まひろ風で」「Yui風で」と明示する。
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

**hiro-daihon / sayuri-daihon は共有の `reel/` を使わず、案件ごとに
`work/<店slug>-reel/`（各スキルの `assets/remotion-template/` を複製した独立プロジェクト）を
作って編集する。** `cuts.json` でカット・テロップを定義するのは同じで、レンダー後に
`scripts/mix-narration.js` でAIナレーション（Fish Audio / Holiday Twist音声）を合成してから
`outputs/` に納品する。`work/` はソース素材・レンダー済み動画・`node_modules` を含むため
`.gitignore` で除外している（バージョン管理対象は `.claude/skills/` 配下のテンプレート・
スクリプトのみ）。

## リポジトリに含まれないもの

実店舗の撮影素材・レンダー済み動画・個人のSNSプロフィール画像など、公開に適さないデータは
`.gitignore` で除外している（`uploads/`, `outputs/`, `reel*/public/`, `reel*/out/`, `reel-yui/cuts.json` など）。
実案件で使う際はローカルに素材を配置して利用すること。
