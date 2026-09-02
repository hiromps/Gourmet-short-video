# Remotion テンプレートの使い方（cuts.json 仕様）

テンプレート本体：`assets/remotion-template/`。案件ごとに `work/<店slug>-cine/` へ複製して使う
（hiro-daihon と同じ運用。`work/` は git 管理外）。

```bash
mkdir -p work && cp -r .claude/skills/cinematic-beat-edit/assets/remotion-template work/<店slug>-cine
cd work/<店slug>-cine
cp ../../.claude/skills/hiro-daihon/assets/remotion-template/public/fonts/NotoSerifJP-Bold.ttf public/fonts/  # テロップを使う場合
npm install
mkdir -p public/uploads/<店slug> public/music   # 素材と BGM を置く
python3 ../../.claude/skills/cinematic-beat-edit/scripts/beat_grid.py public/music/track.mp3 --json beats.json
# cuts.json を書く（下記仕様）
npm run typecheck
npx remotion render CinematicReel out/<店slug>.mp4 --codec=h264 --crf=20
```

## トップレベル

| フィールド | 型 | 説明 |
|---|---|---|
| `fps` | number | 出力 fps。素材準拠（30 か 60） |
| `bpm` | number | BGM の BPM。`beats` で尺を指定するカットがあるなら必須 |
| `theme` | `pop`/`bold`/`human`/`stylish` | テロップ配色（姉妹スキルと同じ）。既定 `stylish` |
| `sourceAudio` | boolean | 素材の環境音を使うか。既定 true。参考動画のように音楽だけなら false |
| `music` | object | BGM。`src`（public からの相対パス）, `startSec`（曲の使用開始秒）, `volume`（数値 or `[{sec,vol}]` キーフレーム）, `fadeOutSec` |
| `grade` | object | `preset`: `warm`（既定）/`clean`/`cool`/`none`, `vignette` 0〜1（既定 0.35）, `grain` 0〜1（既定 0） |
| `tate` | object | 常駐縦書きテロップ（姉妹スキルと同じ。基本は入れない） |
| `cuts` | Cut[] | カット配列（順番＝並び順） |

## Cut

| フィールド | 型 | 説明 |
|---|---|---|
| `src` | string | `public/` からの相対パス |
| `inSec` | number | 素材内の IN 点（秒） |
| `beats` | number | 尺を拍数で指定（1 か 2 が基本）。`bpm` 必須 |
| `durSec` | number | 尺を秒で直接指定（`beats` より優先） |
| `outSec` | number | `beats`/`durSec` が無いときだけ使う（従来の cuts.json 互換） |
| `playbackRate` | number | 倍速。会話クリップでは使わない |
| `motion` | string or object | 下表のプリセット名、または `{"preset": "...", "scaleTo": 2.0, ...}` で上書き |
| `transitionIn` | object | このカットが前カットの上にブラーで現れる。`{"type": "whipBlur" \| "crossBlur", "frames": 4}` |
| `volume` | number | 素材音の音量（`sourceAudio: true` のとき） |
| `main` / `price` / `badge` / `subs` | | テロップ（hiro-daihon の `telop-style.md` と同じ仕様） |
| `note` | string | カット表のメモ。Remotion Studio のシーケンス名に出る |

## motion プリセット（参考動画の実測に基づく既定値）

| プリセット | scale | curve | blur | 使う場面 |
|---|---|---|---|---|
| `hold` | 1.00 → 1.00 | linear | 0 | エンドカード・看板 |
| `drift` | 1.00 → 1.06 | linear | 0 | 通常の連打（寄り） |
| `driftOut` | 1.06 → 1.00 | linear | 0 | 通常の連打（引き）。`drift` と交互に |
| `whipIn` | 1.45 → 1.00 | easeOutExpo | 1.0 | 冒頭フック（突入して止まる） |
| `settle` | 1.14 → 1.00 | easeOutExpo | 0.5 | ブラー遷移・ドロップの受け側 |
| `pushAccel` | 1.00 → 1.18 | easeInExpo | 1.0 | 加速して抜ける（次は `transitionIn`） |
| `pullAccel` | 1.16 → 1.00 | easeInExpo | 1.0 | 引きながら加速して抜ける |
| `sCurve` | 1.00 → 1.60 | sCurve | 0.8 | ドロップ直撃の大ズーム（`scaleTo: 2.0` で 2 度目） |
| `sCurveOut` | 1.60 → 1.00 | sCurve | 0.8 | 大ズームから戻す |
| `dome` | 1.08 固定・pan −40→+40px | easeInOut | 0 | 商品カットのゆったり横スライド |

上書きできるキー：`scaleFrom`, `scaleTo`, `panFrom`, `panTo`（px, 1080×1920 基準）, `rotateFrom`, `rotateTo`（deg）,
`curve`（`linear`/`easeIn`/`easeOut`/`easeInOut`/`easeInExpo`/`easeOutExpo`/`sCurve`/`bezier(x1,y1,x2,y2)`）, `blur`（0〜1）。

- scale は 1.0 未満にできない（黒フチ防止で自動的に 1.0 に丸める）
- pan の可動範囲は `(scale−1)×1080/2` px（横）。scale 1.08 なら ±43px まで
- ブラーは「カーブの微分（速度）× blur × 6」px、上限 40px。加速カーブ＋blur 1.0 で末尾に約 25〜30px

## 尺の計算

`cutSeconds = durSec ?? beats×60/bpm ?? (outSec−inSec)/playbackRate`。総尺はカットの尺の合計
（`transitionIn` の重なりは前カットを下敷きとして延長するだけで、拍グリッドを崩さない）。
`calculateMetadata` で自動計算するので Root.tsx は触らない。

## 音量キーフレーム（ブレイク）

```json
"music": {
  "src": "music/track.mp3", "startSec": 12.0,
  "volume": [{"sec":0,"vol":1},{"sec":14.0,"vol":1},{"sec":14.15,"vol":0},{"sec":16.35,"vol":0},{"sec":16.45,"vol":1}],
  "fadeOutSec": 0.8
}
```

`sec` は **動画内の秒**（曲の秒ではない）。`startSec` で曲のどこから使うかをずらし、
ドロップが狙ったカット頭に来るようにする（`beat_grid.py --start <startSec>` で確認）。

## QC（レンダー前後の確認）

```bash
npx remotion still CinematicReel out/f000.png --frame=0        # 冒頭ホイップのブラー量
npx remotion still CinematicReel out/drop.png --frame=<ドロップ直前>  # 大ズームで被写体が切れていないか
```

- ズーム 1.6〜2.0 倍のカットは **被写体が画面中央にある素材**を選ぶ（端にあると拡大で切れる）
- `transitionIn` を付けたカットの前カットは、末尾 4 フレーム分の余裕が素材に必要（`inSec + 尺 + 0.15 秒`）
- 総尺・fps の確認：`python3 -c "import cv2;c=cv2.VideoCapture('out/x.mp4');print(c.get(7)/c.get(5))"`

## 既存の hiro-daihon 案件に「動きだけ」を足す場合

`src/motion.ts` と `src/MotionClip.tsx` を既存プロジェクトの `src/` にコピーし、`GourmetReel.tsx` の
`<OffthreadVideo …/>` を `<MotionClip cut={cut} fps={data.fps} durFrames={dur} grade={{preset:'none'}} sourceAudio />`
に置き換える（`Cut` 型に `motion?` と `transitionIn?` を追加）。テロップ・ナレーション合成の手順はそのまま。
