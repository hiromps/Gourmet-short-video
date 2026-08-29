# 編集・レンダリングパイプライン（実行手順）

SKILL.md の手順⑥〜⑪（カット編集・字幕・顔モザイク・イラスト・整音・レンダリング）を
実際に動かすための具体手順。エンジンは `assets/remotion-template/`（Remotionデータ駆動）。

## 完成仕様

- 1080×1920 / 9:16 / H.264 / AAC / yuv420p / faststart
- 60.1秒以上（標準65〜85秒）
- AI音声・合成音声は一切含めない
- 字幕は話者別色 + 半透明黒背景ボックス（`references/subtitle-style.md`）

## 全体フロー

```
① ffprobe で素材の尺・解像度・fps・音声有無を取得（素材一覧.json）
② 発話を文字起こし・全採用区間を確定（発話一覧.json）
③〜⑤ 店舗確認・台本・VELO原稿
⑥ カット表を組み、素材を public/ へ配置
⑦ 顔モザイクが要るクリップを face_mosaic.py で前処理 → public/videos/_mosaic/
⑧ render.json を作る（編集指示.json と同じ情報 + 字幕テキスト・話者・イラスト）
⑨ remotion render で焼き込み（映像 + 話者別色字幕 + イラスト + 元音声 + BGM）
⑩ 必要なら ffmpeg で整音（人間発話中のBGMダッキング等）
⑪ srt（素テキスト）・キャプション等の付随出力を書き出す
⑫ validate_outputs.py で検証
```

## Step 1: 素材把握・リネーム（ffprobe）

```bash
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate \
  -of json input/videos/xxx.mp4
```

fps は素材に合わせる（勝手に変換しない）。SKILL.md ①の手順どおり内容確認・カテゴリ分類・
リネームのマッピングを決め、取得結果とあわせて `output/素材一覧.json` に記録する
（元ファイル名・リネーム後・カテゴリ・内容・使えそうな秒数レンジ）。実際のリネームは
Step 3 で `public/` へコピーする際に行う（元の `input/` ファイルはリネームしない）。
冒頭4カットの候補が複数ある場合は、この素材一覧をもとにユーザーへ確認する
（SKILL.md ④参照）。

## Step 2: 顔モザイク前処理（該当クリップのみ）

顔が映るクリップは、Remotionに渡す前にモザイク済みファイルを作る。

```bash
python scripts/face_mosaic.py input/videos/talk.mp4 \
  assets/remotion-template/public/videos/_mosaic/talk.mp4
```

`render.json` の該当 `src` は `videos/_mosaic/talk.mp4` を指す。
顔が映らないクリップは前処理不要（そのまま `public/videos/` へ配置）。

## Step 3: 素材を public/ へ配置

Remotion の `staticFile` は `public/` 配下しか読めない。プロジェクトの `input/` から
必要な素材を `public/` へコピー（または junction）する。

```bash
# 例（Git Bash）
mkdir -p assets/remotion-template/public/videos assets/remotion-template/public/illustrations assets/remotion-template/public/bgm
# Step 1の素材一覧のマッピングどおり、1本ずつリネームしながらコピーする
cp input/videos/IMG_0001.mp4 assets/remotion-template/public/videos/01_product-hero-carbonara.mp4
cp input/videos/IMG_0002.mp4 assets/remotion-template/public/videos/02_exterior-gaikan.mp4
# ...（素材一覧の全行分）
cp input/illustrations/*.png assets/remotion-template/public/illustrations/
cp input/bgm/*.mp3           assets/remotion-template/public/bgm/
```

## Step 4: render.json を作る

`assets/remotion-template/render.example.json` を雛形にする。ポイント：

- `clips` はタイムライン順に並べる。冒頭は product_hero → exterior → ordering → human_speech。
- 字幕の `startSec`/`endSec` は**タイムライン絶対秒**（素材内秒ではない）。
- 人間発話クリップは `keepAudio: true`・`speed: 1.0` 固定。
- 同じ画角を3秒以上続けない（重要発話は分割しない）。
- 話者色：女性=`female`、男性=`male`、不明=`unknown`、説明/VELO=`explanation`。
- VELO後付け予定区間は `veloSegmentId` を付ける（音声は入れない）。

`編集指示.json` と `render.json` は同じ編集意図を表す。`編集指示.json` は人間確認・
検証用の正、`render.json` はレンダラー入力。両者の clips 構成は一致させる。

## Step 5: プレビュー（レンダー前QC）

```bash
cd assets/remotion-template && npm run studio
```

冒頭順・字幕色・セーフエリア・尺（60.1秒以上）・イラストの割り込み位置を目視確認。
VELO区間を確認したいときは render.json の `showVeloMarkers` を true にしてプレビュー
（final出力では false に戻す）。

## Step 6: 本番レンダー

```bash
cd assets/remotion-template
npx remotion render GurupoVeloReel out/VELO音声後付け用動画.mp4 \
  --props=render.json --codec=h264 --crf=20
```

書き出した mp4 を `output/VELO音声後付け用動画.mp4` へ移動。

## Step 7: 整音（必要な場合のみ、ffmpeg）

Remotionは人間発話中のBGM自動ダッキングをしない。声とBGMのバランス調整が必要なら
レンダー後に ffmpeg の `sidechaincompress` で後処理する。

```bash
# 声トラックをキーにBGMをダッキング（例。実際は声とBGMを分離できる構成のときのみ）
ffmpeg -i rendered.mp4 -i bgm.mp3 -filter_complex \
  "[1:a][0:a]sidechaincompress=threshold=0.03:ratio=8:attack=5:release=250[bgm];[0:a][bgm]amix=inputs=2[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -movflags +faststart out.mp4
```

多くの場合は render.json の `bgm.volume` を下げるだけで十分。過剰な後処理はしない。

## Step 8: 付随出力と検証

- `字幕.srt`：プラットフォーム投稿用の**素テキスト字幕**（色・背景なし）。焼き込み字幕とは
  別物。話者色や背景は srt では表現できないため、装飾はRemotion焼き込み側が担う。
- `投稿用キャプション.txt` ほかを書き出す。
- 最後に検証：

```bash
python scripts/validate_outputs.py <project>
```

## フォールバック：Node.jsが使えない環境（ffmpeg + ASS）

Remotionが使えない場合は ffmpeg で最小構成を作る。話者別色の字幕は `.ass` で焼き込む
（srtでは色・背景を出せない）。カット結合 → ass字幕焼き込み → BGM合成の順。
ただし画質・アニメーション・イラストトランジションは簡素になる。第一選択はRemotion。
