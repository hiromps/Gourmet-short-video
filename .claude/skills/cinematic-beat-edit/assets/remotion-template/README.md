# cinematic-reel（拍同期シネマティック編集テンプレート）

参考動画（After Effects で作られた空間紹介リール）の編集手法を Remotion で再現する
レンダリングテンプレート。使い方は `../../SKILL.md` と `../../references/remotion-motion.md` を参照。

- 編集の単一ソースは動画1本につき JSON 1ファイル（`cuts.json`。量産時は `cuts/<slug>.json` を `--props` で切替）
- 各カットは **拍数（`beats`）で尺を決め**、**`motion` プリセットでキーフレーム・カーブ・ブラー**を決める
- 素材動画は `public/uploads/<店slug>/`、BGM は `public/music/` に置く
- テロップは hiro-daihon / sayuri-daihon と同じ指定（`main` / `price` / `badge` / `subs`）がそのまま使える
- フォント（Noto Serif JP Bold）は 7MB あるためこのテンプレートには同梱していない。
  `cp ../../../hiro-daihon/assets/remotion-template/public/fonts/NotoSerifJP-Bold.ttf public/fonts/`
  でコピーする（無くてもフォールバックのフォントでレンダーは通る）

```bash
npm install
npm run typecheck
# 単発
npx remotion render CinematicReel out/final.mp4 --codec=h264 --crf=20
# 量産
for f in cuts/*.json; do
  npx remotion render CinematicReel "out/$(basename "$f" .json).mp4" --props="$f" --codec=h264 --crf=20
done
# 代表フレームの確認
npx remotion still CinematicReel out/check.png --frame=60
```
