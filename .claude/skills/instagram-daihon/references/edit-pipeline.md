# 動画編集パイプライン（Remotion：カット→テロップ合成→書き出し）

ユーザーが素材動画をアップロードしたら、この手順で完成動画まで仕上げる。
**音声は素材の音をそのまま使う。BGMは追加しない・音量もいじらない**
（ユーザーが後から自分で音楽を入れるため）。

## 完成仕様

- 解像度：1080x1920（9:16縦）／H.264（CRF 20）＋AAC
- **fpsは素材準拠**：60fps素材なら `cuts.json` の `fps` を60にしてそのまま出力する
  （30に落とさない。ヌルヌル感はシズルの武器）。混在時は主力素材のfpsに合わせる
- 尺：25〜35秒（フォーマットによる上限は `format-patterns.md` 参照。F6は最大50秒）
- 音声：素材のオリジナル音声をパススルー方針（Remotionが各カットの音声を
  そのまま合成する。再エンコードは可、音量・EQ等の加工は不可）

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
  `src/telops.tsx` の定数を調整する）。
- カットの切り出し・結合はffmpeg中間ファイルを作らず、Remotionの
  `<Sequence>` + `<OffthreadVideo startFrom>` でフレーム精度で行う。
  concat起因の音ズレ・パラメータ不一致は構造的に発生しない。
- 修正指示（「3カット目を0.5秒短く」「テロップの文言変更」）は
  cuts.jsonの該当行を直して再レンダーするだけ。**修正コストが最小になる**。

## カットのリズム規則（バズの核）

まひろ系グルメリールのテンポを数値で再現する。

| パート | カット尺 | カット数 |
|---|---|---|
| ①フック（0-2秒） | 0.8〜1.5秒 | 1〜2 |
| ②一言ギャップ（2-6秒） | 1.5〜2.0秒 | 2 |
| ③料理描写（6-20秒） | 1.5〜2.5秒 | 6〜8 |
| ④シズル・味変（20-25秒） | 1.0〜1.5秒 | 3〜4（短カット連打で加速） |
| ⑤実用情報+CTA（25-30秒） | 2.0〜2.5秒 | 2 |

- **合計14〜18カット／30秒**（平均1.7〜2.1秒）を目標にする
- 同じ画角を2カット連続で使わない（引き→寄り→引きで交互に）
- ④は意図的にカットを短くしてテンポを上げる（飽きる時間帯の対策）
- 3秒を超えるカットは原則禁止。長回しは `playbackRate: 1.25`〜`1.5` で
  倍速にするか分割する（音声ピッチも連動して上がるが、この用途では許容）
- **例外：会話・ストーリークリップ（保護クリップ）は次節の規則が優先**

## 会話・ストーリークリップの保護規則

店主との会話・注文のやり取り・語りなど「音声に物語があるクリップ」は、
テンポ規則の例外として**発話の途中で切らない**。人情型（F1-B）の核になる素材。

- **文の切れ目でだけ切る**：IN点は発話の頭の直前（息継ぎ・間）、OUT点は
  文末の余韻まで。語尾が切れると視聴者は編集ミスと感じ、店主への印象も悪くなる
- **3秒ルールを適用しない**：会話クリップは必要なだけ長く使ってよい
  （目安：1クリップ最大10秒、1動画に1〜2箇所まで）。その分、前後のカットを
  短くしてテンポを補償する（会話の直後にシズル短カット連打を置くと効果的）
- **倍速禁止**：`playbackRate` は必ず1（声のピッチが変わると台無しになる）
- **分割禁止・並べ替え禁止**：会話の順序を入れ替えて意味を変えない
- カット表では種別列に「会話」と明記し、承認時にユーザーが判別できるようにする

### 切れ目の見つけ方（無音区間の検出）

会話クリップのIN/OUT候補は、無音（間）を機械的に検出して決める：

```bash
ffmpeg -i input.mp4 -af silencedetect=noise=-30dB:d=0.4 -f null - 2>&1 | grep silence_
```

`silence_start`/`silence_end` が息継ぎ・文の切れ目の候補。この境界に
IN/OUT点を置けば発話が切れない。検出結果が怪しい場合（BGMや店内騒音が
大きい素材）は、ユーザーに「会話は何秒〜何秒か」を直接確認する。

### 長い会話クリップ内の字幕切り替え（`subs`）

会話クリップは1カットが長いため、テロップは `main`（1枚固定）ではなく
`subs` で発話に同期して複数枚を切り替える：

```json
{
  "src": "uploads/kouraku/店主の話.mp4",
  "inSec": 4.2,
  "outSec": 12.8,
  "subs": [
    { "startSec": 4.2, "endSec": 7.5, "text": "もう60年、この鍋ひとつでやってきた", "highlight": "60年" },
    { "startSec": 7.5, "endSec": 10.4, "text": "休んだのは孫が生まれた日だけ" },
    { "startSec": 10.4, "endSec": 12.8, "text": "それが誇りやね", "highlight": "誇り", "highlightColor": "red" }
  ]
}
```

- `startSec`/`endSec` は**素材内の絶対秒**（inSec/outSecと同じ時間軸）で書く
- 字幕文は発話の忠実な書き起こしを20文字以内に整えたもの（意訳しすぎない。
  声とテロップがズレると嘘っぽくなる）
- `main` と `subs` は同一カットで併用しない（subsがある場合はsubsのみ）
- 会話クリップに `price` バッジやポップ演出は載せない（物語の邪魔）

## 手順

### Step 1: 素材の把握・内容確認・リネーム（ffprobe）

```bash
for f in /mnt/user-data/uploads/*.{mp4,mov,MP4,MOV} ; do
  [ -e "$f" ] && ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,r_frame_rate,duration -of csv=p=0 "$f" && echo "$f"
done
```
縦横・尺・fpsを確認。横動画しかない場合はユーザーに確認の上、
`objectFit: cover` の中央クロップで縦化する（テンプレートのデフォルト挙動）。

続けて各素材の中身を確認する。`IMG_0001.mp4` のような連番ファイル名のままでは
Claudeもユーザーも後から中身を判別できず、フック候補を提示できないため、
**必ずリネーム前提で内容確認を行う**：

```bash
ffmpeg -y -i input.mp4 -vf "fps=1,scale=270:-1,tile=6x5" preview.png
```
（タイル画像をviewで見て、料理の登場・箸上げ・湯気などの見せ場を特定する）

- 内容確認と同時に**素材カタログ**を作り、ユーザーに提示する：
  `No. | 元ファイル名 | リネーム後 | 内容 | 使えそうな秒数レンジ | 種別(通常/会話)`
- リネーム後の名前は `NN_内容slug.ext`（例：`01_gaikan.mp4`, `02_menu-ban.mp4`,
  `03_teikyou.mp4`）。英数字・ハイフンのみ（日本語ファイル名はツール互換性のため避ける）。
- **元の素材フォルダのファイルはリネームしない**（ユーザーの元データを保持する）。
  実際のリネームは Step 3 で `public/uploads/` へコピーする際にこのマッピングどおり行う。
- このカタログをもとに、Step 2 でフック候補をユーザーに確認する。

### Step 2: カット表の作成（フック候補はユーザーに確認、それ以外はユーザー承認を取る）

**冒頭フックに使う素材は、Claudeが一方的に決めない。** 素材カタログからフック案×3
（SKILL.md Step 0）を証明できそうな候補クリップを添えて、「どのクリップの何秒〜何秒」
「何を見せるか」を**毎回ユーザーに質問し、採用するクリップと並び順を確定させてから**
カット表を作る（AskUserQuestionまたは通常の質問で確認する）。フック以外の区間は
台本の5段構造に沿ってClaudeが素材カタログから割り当ててよいが、最終的なカット表は
**編集前にユーザーに見せて承認を得る**。
形式：`No. | 台本パート | 種別(通常/会話) | 素材ファイル(リネーム後) | IN点 | OUT点 | 尺 | テロップ文`

素材に会話・語り・やり取りが含まれる場合は先に全素材の音声を確認し、
該当クリップを「会話」種別にして**保護規則（前節）を適用する**。
会話のIN/OUT点は silencedetect で文の切れ目に合わせる。

### Step 3: Remotionプロジェクトの準備（初回のみ）

```bash
cp -r <このスキル>/assets/remotion-template /mnt/user-data/work/reel
cd /mnt/user-data/work/reel
npm install          # 初回のみ。remotion / @remotion/cli / @remotion/google-fonts
mkdir -p public/uploads
# Step 1の素材カタログのマッピングどおり、1本ずつリネームしながらコピーする
cp /mnt/user-data/uploads/IMG_0001.mp4 public/uploads/01_gaikan.mp4
cp /mnt/user-data/uploads/IMG_0002.mp4 public/uploads/02_teikyou.mp4
# ...（カタログの全行分）
```
素材は必ず `public/` 配下に置く（`staticFile()` で参照するため）。

**4K素材（3840x2160等）はそのまま使わず、コピー時に1080x1920プロキシへ変換する**
（4K HEVCの直接デコードはレンダーが数十分かかる上、一時領域不足で
`Failed to fetch ...mov` エラーで落ちる。フルHD素材はプロキシ不要）:
```bash
ffmpeg -y -i <4K素材> -vf "crop=ih*9/16:ih,scale=1080:1920" -r <素材fps> \
  -c:v libx264 -preset fast -crf 18 -c:a copy public/uploads/<店slug>/<名前>.mov
```
中央クロップ＋縮小なので `objectFit: cover` と見た目は同一。cuts.jsonのIN/OUT秒はそのまま使える。

### Step 4: cuts.json の作成（カット表 → JSON）

承認済みカット表をプロジェクト直下の `cuts.json` に変換する。スキーマ：

```json
{
  "fps": 60,
  "theme": "pop",
  "cuts": [
    {
      "src": "uploads/01_gaikan.mp4",
      "inSec": 12.4,
      "outSec": 14.1,
      "playbackRate": 1,
      "main": { "text": "皮はパリッパリで旨すぎた", "highlight": "旨すぎた", "highlightColor": "yellow" }
    },
    {
      "src": "uploads/02_teikyou.mp4",
      "inSec": 3.0,
      "outSec": 4.8,
      "badge": "第3位",
      "main": { "text": "80歳の店主が60年間ワンオペ", "highlight": "60年間", "highlightColor": "red" }
    }
  ]
}
```

- `fps`：素材のfpsに合わせる（Step 1のffprobe結果。60fps素材なら60）
- `theme`：ビジュアルテーマ。`pop`(既定・まひろ基本形)／`bold`(ランキング・デカ盛り)／
  `human`(人情・老舗)／`stylish`(デート・カフェ)。選定基準は `format-patterns.md`、
  配色・フォントの実体は `telop-style.md` のテーマ表
- `inSec`/`outSec`：素材内のIN/OUT点（秒、小数可）。カット尺 = (out−in)÷playbackRate
- `main`：メインテロップ。カットの表示中ずっと出る。**既定は縦書き・画面中央**。
  人物・会話シーンのみ `"orientation": "horizontal"` で上部横書き（下部配置は不可）。
  `highlight` は文中の完全一致部分文字列を色替え（yellow=味・驚き／red=警告系のみ）。
  **価格・合計金額はmain.textに書かない**（金額はキャプションの「頂いたもの」のみ）
- `price`：**使わない（廃止）**。独立した価格ポップインは縦書きメインテロップと被り、
  文中に組み込んでも縦書きは桁の多い数字が読みにくい。金額情報はキャプション専用
- `badge`：ランキング型・まとめ型で順位/店名をカット頭に出す（例:"第3位","①幸楽"）。
  F2/F6以外では使わない
- `subs`：会話クリップ専用の発話同期字幕（前節参照）。`main` と併用しない
- `tate`：店名・エリアの常駐縦書き。**基本は書かない（非表示が標準）**。
  ユーザーが常駐表示を明示的に求めた場合のみ指定
- テロップ文の禁則（1行20文字以内・絵文字の扱い等）は `telop-style.md` に従う

**量産時**：動画1本 = JSONファイル1つを `cuts/<連番-店slug>.json` に置き、
`npx remotion render GourmetReel out/<slug>.mp4 --props=cuts/<slug>.json` で
レンダーする（プロジェクト直下の `cuts.json` は単発編集用のデフォルト）。
一括手順は `batch-production.md`。

### Step 5: プレビューQC（レンダー前の確認）

各カットの代表フレームを静止画で抜き、テロップの見切れ・料理との被りを確認する：

```bash
# カットNの頭のフレーム番号 = それ以前のカット尺(フレーム換算)の累積
npx remotion still GourmetReel qc_cut03.png --frame=142
```

全体を素早く通し確認したい場合は低解像度ドラフトを回す：
```bash
npx remotion render GourmetReel out/draft.mp4 --scale=0.25 --crf=30
ffmpeg -y -i out/draft.mp4 -vf "fps=1/3,scale=270:-1,tile=4x3" qc.png
```

### Step 6: 本番レンダーと納品

```bash
npx remotion render GourmetReel out/final.mp4 --codec=h264 --crf=20
```

- 尺（durationInFrames）はcuts.jsonから自動計算されるので指定不要
- 最終QC：`ffmpeg -y -i out/final.mp4 -vf "fps=1/3,scale=270:-1,tile=4x3" qc_final.png`
  をviewで確認（テロップの見切れ・誤字・料理との被り・縦書きの常駐・音声の有無）
- 問題なければ `/mnt/user-data/outputs/` にコピーして present_files で納品
- 納品時に**カット表とcuts.jsonの内容（テロップ全文）も添える**。
  ユーザーが「No.5のテロップを〜に」と行番号で修正指示できるようにするため

### Step 7: 修正ループ

修正指示を受けたら cuts.json の該当箇所だけ直して Step 5→6 を再実行する。
テンポ調整（「もっと速く」）は ③④のカットの `outSec` を詰めるか
`playbackRate` を上げる。デザイン調整（色・サイズ）は `src/telops.tsx` 冒頭の
定数ブロックのみ触る。

## トラブルシューティング

- **指定していないテロップ（tate等）が勝手に出る** → Remotionは `--props` のJSONと
  プロジェクト直下 `cuts.json`（defaultProps）を**浅くマージ**する。propsファイルに
  無いキーはサンプル側の値が漏れて描画される。対策：直下の `cuts.json` には
  `tate` などの任意キーを絶対に書かない（テンプレートのサンプルは対策済み）。
  量産時は特に注意——前の動画のキーがサンプルに残っていると全動画に混入する

- **フォントが細い/違う** → `@remotion/google-fonts/MPLUSRounded1c` のロード失敗。
  ネット遮断環境ではテンプレートが自動でシステムフォント（Noto Sans CJK JP）に
  フォールバックする。`fc-list | grep -i noto` で存在確認
- **絵文字が豆腐（□）になる** → Linux環境に `fonts-noto-color-emoji` がない。
  インストールできない場合はテロップから絵文字を外す（原則どおり絵文字は
  キャプション専用。使う場合は必ず still でフレーム確認してから）
- **レンダーが始まらない/Chromeエラー** → `npx remotion browser ensure` で
  ヘッドレスブラウザを取得。Linuxで依存ライブラリ不足なら
  `apt-get install -y libnss3 libatk-bridge2.0-0 libgbm1 libasound2`
- **袋文字の縁が文字を侵食する** → 古いChromeで `paint-order: stroke fill` 非対応。
  `remotion browser ensure` で最新版を取得すれば解消
- **カットの頭に別シーンが一瞬映る** → inSecの直前にシーンチェンジがある。
  inSecを0.1〜0.2秒後ろへずらす
- **音が出ないカットがある** → 素材に音声トラックがない。無音のままでよいか
  ユーザーに確認（Remotionは無音トラックを自動で埋めるので結合は壊れない）
- **レンダー途中で `Failed to fetch ...mov`（disk space low）** → 4K素材の直接使用か
  ディスク空き不足が原因。素材をプロキシ変換（Step 3参照）し、`df -h` で
  空き2GB以上を確認してから再レンダー。レンダー前に素材解像度を必ず確認すること

## フォールバック：ffmpeg + ASS方式（Node.jsが使えない環境のみ）

Remotionが使えない場合のみ、旧方式で仕上げる：
カット毎に `ffmpeg -ss IN -to OUT` で切り出し→同一パラメータで正規化
（1080x1920/30fps/libx264 CRF20/AAC 44.1kHz）→concat結合→
`assets/telop-template.ass` のEventsを書き換えて
`ffmpeg -i joined.mp4 -vf "ass=telop.ass" -c:v libx264 -crf 20 -c:a copy final.mp4`
で焼き込む（`-c:a copy` で音声無劣化）。ASSの記法は `telop-style.md` 末尾の
レガシー節を参照。
