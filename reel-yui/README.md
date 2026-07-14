# gourmet-reel（Remotion編集テンプレート・Yui風）

Yui（@iam_yui_o0）風グルメリールのレンダリングテンプレート。
instagram-daihon（まひろ風）スキルと同一のRemotionエンジンを流用し、
テーマに `yui`（白×ピンクの柔らかい配色）を追加したもの。使い方は
`references/edit-pipeline.md` を参照。

- 編集の単一ソースは動画1本につきJSON 1ファイル（カット＋テロップ＋テーマ定義）。
  単発なら直下の `cuts.json`、量産時は `cuts/<slug>.json` に置き `--props` で切替
- 素材動画は `public/uploads/<店slug>/` に置く。fpsは素材準拠（60fpsなら60）
- デザイン調整は `src/telops.tsx` 冒頭の THEMES / LAYOUT 定数のみ触る

```bash
npm install
# 単発
npx remotion render GourmetReel out/final.mp4 --codec=h264 --crf=20
# 量産
for f in cuts/*.json; do
  npx remotion render GourmetReel "out/$(basename "$f" .json).mp4" --props="$f" --codec=h264 --crf=20
done
```
