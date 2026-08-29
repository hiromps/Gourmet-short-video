# gurupo VELO Reel（Remotionレンダリングエンジン）

gurupo-daihon 専用のデータ駆動レンダリングエンジン。`render.json`（1本＝1ファイル）を
差し替えるだけで、話者別色の字幕・イラストトランジション・BGMを合成した
`1080×1920 / H.264` の縦型動画を書き出す。**AI音声・合成音声は一切含めない。**

姉妹スキル instagram-daihon のエンジンとは字幕デザインが別物（あちらは袋文字・中央/上部、
こちらは話者別色・半透明背景ボックス・下部セーフエリア。`references/subtitle-style.md` 準拠）。

## セットアップ（初回のみ）

```bash
cd assets/remotion-template
npm install
```

素材は `public/` 配下へ配置する（Remotionの `staticFile` 制約）。プロジェクトの
`input/` から必要な素材を `public/videos` `public/illustrations` `public/bgm` へコピー
または junction する。`render.json` の `src` は `public/` からの相対パスで書く。

顔モザイクが必要なクリップは、先に `scripts/face_mosaic.py` で処理した
モザイク済みファイルを `public/` に置き、その相対パスを `src` に指定する。

## レンダー

```bash
# プレビュー（ブラウザ）
npm run studio

# 本番レンダー（render.json を props に）
npx remotion render GurupoVeloReel out/VELO音声後付け用動画.mp4 \
  --props=render.json --codec=h264 --crf=20
```

出力尺と fps は `render.json` の `clips` から自動計算される（`calculateMetadata`）。

## render.json スキーマ

| フィールド | 説明 |
|---|---|
| `fps` | 素材fpsに合わせる（30/60等） |
| `bgm.file` / `bgm.volume` | 全編1曲。既定音量0.18。**人間発話中の自動ダッキングはしない**（下記） |
| `showVeloMarkers` | QC時のみ true。VELO区間IDを画面に表示。final出力は false |
| `clips[].src` | `public/` からの相対パス（モザイク済みファイルを指す場合あり） |
| `clips[].inSec` / `outSec` | 素材内の切り出し秒 |
| `clips[].speed` | 0.85〜1.25。**人間の声を含むクリップは 1.0 固定** |
| `clips[].keepAudio` | 人間発話区間は true（元音声を残す） |
| `clips[].subtitles[]` | `startSec`/`endSec` は**タイムライン絶対秒**。`speaker` で色分け |
| `clips[].subtitles[].speaker` | `female`(ピンク) / `male`(水色) / `unknown`(白) / `explanation`(白) |
| `clips[].subtitles[].emphasis` | 強調語（1画面1箇所、112%拡大） |
| `clips[].illustration` | `src`/`durationSec`(0.25〜0.60)/`anim`(popIn/wipe/stamp) |
| `clips[].veloSegmentId` | VELO後付け区間の目印。音声は生成しない |

## 音声の扱い（重要）

- 各クリップの元音声は `keepAudio: true` のときだけ残る。
- BGMは `<Audio>` で固定音量。**Remotion側では人間発話中の自動ダッキングを行わない。**
- 声とBGMの厳密なダッキング／ノイズ整音が必要な場合は、レンダー後に ffmpeg で
  後処理する（`references/edit-pipeline.md` の整音セクション参照）。
- **追加のAI音声・合成音声・TTSはこのエンジンに一切入れない。** VELOでの後付けは
  `VELO用ナレーション原稿.txt` と `VELO音声挿入ガイド.json` を使って人手で行う。
