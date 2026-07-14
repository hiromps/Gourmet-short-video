# 動画編集パイプライン（Remotion：カット→テロップ合成→書き出し）

ユーザーが素材動画をアップロードしたら、この手順で完成動画まで仕上げる。
エンジンは `instagram-daihon`（まひろ風）スキルと共通（`assets/remotion-template/`）。
**音声は素材の音をそのまま使う。BGMは追加しない・音量もいじらない**
（ユーザーが後から自分で音楽を入れるため）。

## 完成仕様

- 解像度：1080x1920（9:16縦）／H.264（CRF 20）＋AAC
- **fpsは素材準拠**：60fps素材なら `cuts.json` の `fps` を60にしてそのまま出力する
  （30に落とさない）。混在時は主力素材のfpsに合わせる
- 尺：`format-patterns.md` 参照（Y1〜Y3=25〜30秒、Y4=20〜25秒）
- 音声：素材のオリジナル音声をパススルー方針（再エンコードは可、音量・EQ等の加工は不可）

## アーキテクチャ（データ駆動編集）

```
カット表（ユーザー承認済み）
   ↓ Claudeが変換
cuts.json（カット定義＋テロップ定義の単一ソース）
   ↓ assets/remotion-template/ が描画
npx remotion render → final.mp4
```

- **Claudeが書くのは `cuts.json` だけ**。テンプレートのReactコンポーネントは
  検証済みなので原則書き換えない（デザイン変更依頼があった場合のみ
  `src/telops.tsx` の定数を調整する）
- カットの切り出し・結合はffmpeg中間ファイルを作らず、Remotionの
  `<Sequence>` + `<OffthreadVideo startFrom>` でフレーム精度で行う
- 修正指示（「3カット目を0.5秒短く」「テロップの文言変更」）はcuts.jsonの該当行を
  直して再レンダーするだけ

## カットのリズム規則

まひろ型と同じテンポ規則を流用する（このアカウントも「保存されるショート動画」の
物理的な条件は同じため）。

| パート | カット尺 | カット数 |
|---|---|---|
| ①フック（0-2秒） | 0.8〜1.5秒 | 1〜2 |
| ②ギャップ・世界観説明（2-6秒） | 1.5〜2.0秒 | 2 |
| ③料理・体験描写（6-20秒） | 1.5〜2.5秒 | 6〜8 |
| ④シズル・映えカット（20-25秒） | 1.0〜1.5秒 | 3〜4 |
| ⑤CTA（25-30秒） | 2.0〜2.5秒 | 1〜2 |

- 合計14〜18カット／30秒（平均1.7〜2.1秒）を目標にする
- 同じ画角を2カット連続で使わない
- 3秒を超えるカットは原則禁止（`playbackRate` で倍速にするか分割する）
- 会話・語りクリップの保護規則（発話の途中で切らない・倍速禁止）はまひろ型と共通。
  詳細な無音区間検出コマンド・`subs` の使い方も同一仕様なので
  `instagram-daihon` スキルの `edit-pipeline.md` を参照してよい

## 手順

### Step 1: 素材の把握（ffprobe）

```bash
for f in /mnt/user-data/uploads/*.{mp4,mov,MP4,MOV} ; do
  [ -e "$f" ] && ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,r_frame_rate,duration -of csv=p=0 "$f" && echo "$f"
done
```

### Step 2: カット表の作成（ユーザー承認を取る）

台本の5段構造に素材を割り当てたカット表を作り、**編集前にユーザーに見せて承認を得る**。
形式：`No. | 台本パート | 種別(通常/会話) | 素材ファイル | IN点 | OUT点 | 尺 | テロップ文`

素材のどこが使えるかは、各素材から1秒おきにフレームを抽出して目視確認する：
```bash
ffmpeg -y -i input.mp4 -vf "fps=1,scale=270:-1,tile=6x5" preview.png
```
（タイル画像をviewで見て、料理の登場・フォトスポット・内装の見せ場を特定する。
Yui型は「映える構図」がまひろ型以上に重要なので、候補カットを多めに見る）

### Step 3: Remotionプロジェクトの準備（初回のみ）

```bash
cp -r <このスキル>/assets/remotion-template /mnt/user-data/work/reel
cd /mnt/user-data/work/reel
npm install
mkdir -p public/uploads
cp /mnt/user-data/uploads/*.{mp4,mov,MP4,MOV} public/uploads/ 2>/dev/null
```

4K素材は1080x1920プロキシへ変換してから使う（まひろ型スキルと同一手順）：
```bash
ffmpeg -y -i <4K素材> -vf "crop=ih*9/16:ih,scale=1080:1920" -r <素材fps> \
  -c:v libx264 -preset fast -crf 18 -c:a copy public/uploads/<店slug>/<名前>.mov
```

### Step 4: cuts.json の作成（カット表 → JSON）

```json
{
  "fps": 60,
  "theme": "yui",
  "cuts": [
    {
      "src": "uploads/albero/IMG_0001.mp4",
      "inSec": 3.0,
      "outSec": 4.6,
      "main": { "text": "まるで宇宙みたい", "highlight": "宇宙", "highlightColor": "yellow" }
    },
    {
      "src": "uploads/albero/IMG_0002.mp4",
      "inSec": 12.0,
      "outSec": 13.8,
      "main": { "text": "30種類以上が食べ放題", "highlight": "30種類", "highlightColor": "yellow" },
      "price": { "text": "3,980円" }
    }
  ]
}
```

- `theme`：既定は `yui`。記念日・デート系（Y4）は `stylish` を使う
  （選定基準は `format-patterns.md`、配色の実体は `telop-style.md`）
- `price`：**Y3（お得・食べ放題型）以外は出す頻度を控えめに**する。世界観優先の
  Y1/Y7では価格テロップを出さない、または1回のみに絞ってよい
- `badge`：Yui型では基本使わない（ランキング・まとめ企画がないため）
- その他フィールド（`main`/`subs`/`tate`/禁則）の仕様はまひろ型スキルと完全共通

### Step 5: プレビューQC（レンダー前の確認）

```bash
npx remotion still GourmetReel qc_cut03.png --frame=142
```

低解像度ドラフト確認：
```bash
npx remotion render GourmetReel out/draft.mp4 --scale=0.25 --crf=30
ffmpeg -y -i out/draft.mp4 -vf "fps=1/3,scale=270:-1,tile=4x3" qc.png
```

### Step 6: 本番レンダーと納品

```bash
npx remotion render GourmetReel out/final.mp4 --codec=h264 --crf=20
```

- 最終QC：`ffmpeg -y -i out/final.mp4 -vf "fps=1/3,scale=270:-1,tile=4x3" qc_final.png`
  で確認（テロップの見切れ・誤字・料理との被り・音声の有無）
- 問題なければ `/mnt/user-data/outputs/` にコピーして納品
- 納品時にカット表とcuts.jsonの内容（テロップ全文）も添える

### Step 7: 修正ループ

修正指示を受けたら cuts.json の該当箇所だけ直して Step 5→6 を再実行する。

## トラブルシューティング

まひろ型スキルの `edit-pipeline.md` と共通のトラブルシューティング項目
（フォント読み込み失敗・絵文字が豆腐になる・4K素材でのレンダー失敗・
`--props` の浅いマージ問題等）がそのまま当てはまる。特に：

- **指定していないテロップ（tate等）が勝手に出る** → プロジェクト直下の `cuts.json`
  に `tate` などの任意キーを書かない（`--props` は浅いマージのため漏れる）
- **4K素材でレンダーが落ちる** → Step 3のプロキシ変換を先に行う

## フォールバック：ffmpeg + ASS方式（Node.jsが使えない環境のみ）

まひろ型スキルと同じ `assets/telop-template.ass` を使う旧方式が使える
（記法は `telop-style.md` のレガシー節、実体はまひろ型スキルの同ファイル参照）。
