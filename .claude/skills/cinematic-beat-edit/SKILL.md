---
name: cinematic-beat-edit
description: 参考リール（GM Visuals系の空間紹介動画）をフレーム・特徴点・音量解析して言語化した「拍同期シネマティック編集」をグルメショート動画で再現するスキル。BGMのBPMを計測して全カットを1拍/2拍に量子化し、全カットに2キーフレームのズーム（1.05〜1.12倍）と4種類のイージングカーブ（急減速イーズアウト／直線／加速イーズイン／S字）を割り当て、ドロップ直撃の1.6〜2.0倍ズーム＋速度比例ブラーのホイップ遷移、ドロップ前の無音ブレイク、暖色グレード＋ビネットまでを cuts.json で宣言してRemotionでレンダーする。After Effects / Premiere / DaVinci / CapCut での手動再現手順も併記。ユーザーが「この動画みたいな編集」「シネマティックに」「ビートに合わせてカット」「音ハメ」「ズームやブラーの遷移を入れて」「カーブ（イージング）」「GM Visuals風」「空間紹介っぽく」「参考動画を解析して」と言ったとき、または他人のリールを添付して編集手法の再現・解析を求めたときに必ずこのスキルを使う。台本・テロップ文言は姉妹スキル（hiro-daihon / sayuri-daihon 等）が担当し、本スキルはカットのリズム・動き・遷移・音・ルックの「編集レイヤー」を担当する。
---

# 拍同期シネマティック編集（cinematic-beat-edit）

参考動画（Instagram リール `DcpjMRdMWP4`、カフェ「Ốm Sữa」の空間紹介、編集 GM Visuals）を
ffmpeg / OpenCV / librosa で実測し、編集手法を **再現できる粒度の数値とルール** に落としたスキル。
解析の全文は `references/reference-breakdown.md`、技法ごとの言語化と各ソフトの手順は
`references/technique-catalog.md` にある。**着手前に必ずこの2つを読む。**

## この編集の正体（30秒で分かる要約）

参考動画は 23 秒・24 カット・BGM 85 BPM。やっていることは 8 つだけ：

1. **拍グリッドでカット**：全カットの尺が 1 拍（0.7 秒）か 2 拍（1.4 秒）。3 拍以上はエンドカードだけ
2. **全カットに 2 キーフレームの動き**：スケール 1.05〜1.12 倍のプッシュ／プル（静止カットは看板のみ）
3. **カーブは 4 種類だけ**：突入＝急減速イーズアウト／淡々＝直線／抜け＝加速イーズイン／決め＝S字（＋商品はゆったり山型）
4. **ドロップに最大モーション**：サビ頭の直前に S字で 1.6 倍・2.0 倍の大ズーム＋ブラー
5. **ドロップ前に無音ブレイク**：2〜2.5 秒音を消し、直線パンのワイドを見せて落差を作る
6. **ブラー遷移は 3 か所まで**：加速で抜けて、急減速で受ける（レイヤーを 2〜4 フレーム重ねる）
7. **同じ暖色グレード＋ビネット**を調整レイヤー 1 枚で全カットに
8. **構成は動線**：外観→導線→空間→商品→ワイド（無音）→ディテール→看板（静止）

```
 (A) 急減速イーズアウト   (B) 直線     (C) 加速イーズイン   (D) S字
 ┌────                 ╲             ╱             ╭──
 │╭──                   ╲           ╱╱          ──╯
 │╱                      ╲      ───╯          ─╯
 突入して止まる          等速      加速して抜ける    溜めて一気に止まる
 whipIn/settle       drift/driftOut  pushAccel/pullAccel  sCurve/dome
```

## 依頼の種類と出力

| 依頼 | 出力 |
|---|---|
| 「この動画みたいに編集して」（素材＋曲あり） | 拍表 → カット表（拍割・motion 付き。承認を取る）→ `cuts.json` → Remotion レンダー → QC → mp4 |
| 「この動画の編集を解析して」（参考動画のみ） | `scripts/analyze_reference.py` の結果を `reference-breakdown.md` と同じ形式（タイムライン表・カーブ・音・法則）で言語化 |
| 「AE / CapCut で自分で作りたい」 | `technique-catalog.md` の該当ソフト列の手順を、その案件のカット表に当てはめて提示 |
| 「hiro-daihon の動画に動きを足して」 | 既存の `work/<slug>-reel/` に `motion.ts` / `MotionClip.tsx` を移植（`remotion-motion.md` 末尾） |

## Step 0: 素材と曲の確認

- **素材**：全カットが「動きながら撮った動画」か（静止画・固定三脚だけの素材ではこの質感は出ない。
  その場合は先に伝え、`drift` 主体の控えめ設定で進めるか確認する）。1 店舗 20〜30 クリップ、各 4 秒以上。
- **曲**：ユーザーが用意した BGM ファイル（本スキルは曲を生成・選曲しない。無ければ「BPM 80〜100 の
  ドロップがはっきりした曲」を用意してもらう）。著作権・商用利用可否はユーザーの責任で確認してもらう。
- **台本・テロップ**：文言は姉妹スキル（hiro-daihon 等）の出力を使う。無ければ本スキルは
  テロップ無し（参考動画と同じ）で仕上げてよい。
- **尺**：参考動画型は 22〜24 秒（32 拍）。hiro-daihon の F1/F3 なら 36〜48 拍に伸ばす。

## Step 1: 拍グリッドを作る

```bash
pip install imageio-ffmpeg librosa numpy opencv-python-headless   # 初回のみ
python3 .claude/skills/cinematic-beat-edit/scripts/beat_grid.py public/music/track.mp3 --json beats.json --start 0
```

- 出力の `bpm` / `beat_sec` / `drops`（サビ頭候補）/ `quiet`（ブレイクに使える無音候補）を控える。
- 推定 BPM が倍・半分に化けることがある（85 が 170 や 42 になる）。1 拍が 0.6〜0.9 秒に収まらなければ
  `--bpm` で固定し直す。**Claude は音を聴けないので、拍の正しさの最終確認はユーザーに頼む。**
- 曲の使用開始位置（`startSec`）は「1 度目のドロップが動画の 3〜4 秒目、2 度目が 16〜17 秒目」に
  来るように決める（参考動画は 3.3 秒と 16.5 秒）。

## Step 2: カット表（拍割）を作り、承認を取る

`references/gourmet-shotlist.md` の 24 カット表をベースに、素材を当てはめる。表の列は
`# | 区間 | 拍 | 素材ファイル | IN秒 | 内容 | motion | 遷移 | 音 | テロップ`。

必ず守る割り当て規則：

- 拍パターンは参考動画の `2,1,2,1,2,1,1,1,2,2,2,1,1,1,1,1,2,1,1,1,1,1,1,2` を基本にし、同じ拍数を 4 回以上続けない
- **#1（フック）= `whipIn` 2 拍**。一番うまそうなカットに突入する（外観から始めない）
- **ドロップ1 直撃 = `sCurve`（1.6 倍）**、**ドロップ2 直撃 = `sCurve` scaleTo 2.0**。直前のカットは `pullAccel`/`pushAccel` で抜け、直後は `settle` + `transitionIn` で受ける
- ブレイク（音を消す区間）はドロップ2 の 2〜2.5 秒前から。その間のカットは `hold` + 直線パン（`curve: linear`）
- 通常カットは `drift` と `driftOut` を交互。商品カットは `dome`
- `transitionIn`（ブラー遷移）は **1 本に 3 か所まで**
- 大ズーム（1.6〜2.0 倍）に使う素材は被写体が中央にあるもの
- テロップは 1 拍のカットに 1 枚ずつ入れない。2〜4 カットまたぎで出す（姉妹スキルの「複数カットまたぎ」技法）

**カット表はユーザー承認を取ってから `cuts.json` に落とす**（IN 点の手戻り防止）。

## Step 3: cuts.json を書く

雛形は `scripts/plan_cuts.py` で生成できる（ショット順＋役割 → 拍割と motion を自動割当）：

```bash
python3 .claude/skills/cinematic-beat-edit/scripts/plan_cuts.py shots.json --bpm 85 \
  --music music/track.mp3 --start 0 --break 14.0-16.4 --out cuts.json
```

手で書く場合の最小形（仕様の全文は `references/remotion-motion.md`）：

```json
{
  "fps": 30, "bpm": 85, "theme": "stylish", "sourceAudio": false,
  "music": {"src": "music/track.mp3", "startSec": 0,
            "volume": [{"sec":0,"vol":1},{"sec":14.0,"vol":1},{"sec":14.15,"vol":0},{"sec":16.35,"vol":0},{"sec":16.45,"vol":1}],
            "fadeOutSec": 0.8},
  "grade": {"preset": "warm", "vignette": 0.35, "grain": 0},
  "cuts": [
    {"src": "uploads/shop/01.mp4", "inSec": 1.0, "beats": 2, "motion": "whipIn",
     "main": {"text": "梅田、9割が知らない", "highlight": "9割", "highlightColor": "yellow"}},
    {"src": "uploads/shop/02.mp4", "inSec": 0.5, "beats": 1, "motion": "driftOut"},
    {"src": "uploads/shop/03.mp4", "inSec": 0.5, "beats": 2, "motion": "pullAccel"},
    {"src": "uploads/shop/04.mp4", "inSec": 0.5, "beats": 1, "motion": "sCurve"},
    {"src": "uploads/shop/05.mp4", "inSec": 0.5, "beats": 1, "motion": "settle", "transitionIn": {"type": "whipBlur"}}
  ]
}
```

グルメでは `sourceAudio: true` にして、ブレイク中のカットだけ `"volume": 1`（焼く音・注ぐ音を残す）、
他は `"volume": 0` にするのが参考動画からの改良点。

## Step 4: レンダーと QC

```bash
mkdir -p work && cp -r .claude/skills/cinematic-beat-edit/assets/remotion-template work/<店slug>-cine && cd work/<店slug>-cine
cp ../../.claude/skills/hiro-daihon/assets/remotion-template/public/fonts/NotoSerifJP-Bold.ttf public/fonts/   # テロップを使うとき
npm install && npm run typecheck
npx remotion render CinematicReel out/<店slug>.mp4 --codec=h264 --crf=20
npx remotion still CinematicReel out/f000.png --frame=0      # 冒頭ホイップの見え方
```

QC 項目：

- 総尺 = 拍数 × 60/BPM になっているか（`cv2` でフレーム数÷fps を確認）
- ドロップのフレームで映像が「止まる」か（ドロップ直撃カットの末尾＝サビ頭）
- 大ズームのカットで被写体が切れていないか（`remotion still` で確認）
- ブレイク区間が無音（または環境音のみ）になっているか（`ffmpeg -af astats` の RMS で確認）
- テロップの見切れ・誤字（姉妹スキルの QC と同じ）
- 完成ファイルは `outputs/` に置く。hiro-daihon のナレーション合成（Step 7）を続ける場合はそのまま渡す

## 絶対に守ること

- **拍に乗っていないカットを作らない**（`beats` 指定を原則にし、`outSec` 指定はエンドカードだけ）
- **scale を 1.0 未満にしない**（黒フチ）。引きは 1.1→1.0 で書く
- **ブラー遷移は 3 か所まで、大ズームは 2 か所まで**（ドロップ1・ドロップ2）。増やすと安っぽくなる
- **静止カットは看板・ロゴだけ**。それ以外は必ず `motion` を付ける
- 参考動画の「3 段レイアウト（完成映像＋グラフ＋タイムライン）」は解説用。**納品は全画面**で出す
- 曲の権利・店舗の撮影許可はユーザー側で確認してもらう。他人の動画素材を流用しない

## ファイル構成

```
cinematic-beat-edit/
├── SKILL.md
├── references/
│   ├── reference-breakdown.md   参考動画の完全解析（24カットのタイムライン・カーブ・音・AE構造・8法則）
│   ├── technique-catalog.md     T1〜T9 の言語化＋AE/Premiere/DaVinci/CapCut/Remotion の手順
│   ├── gourmet-shotlist.md      グルメ版 撮影リスト＋24カット編集テンプレート＋ジャンル別差し替え
│   └── remotion-motion.md       cuts.json 仕様・motion プリセット表・QC・既存案件への移植
├── scripts/
│   ├── analyze_reference.py     参考動画 → カット・拍・ズーム量・ブラー位置・BPM・音量（report.md / json / contact.png）
│   ├── beat_grid.py             BGM → BPM・拍位置・ドロップ候補・無音候補（beats.json）
│   └── plan_cuts.py             ショット順＋役割 → 拍割・motion 自動割当の cuts.json 雛形
└── assets/remotion-template/    CinematicReel（motion.ts / MotionClip.tsx / CinematicReel.tsx / telops.tsx）
```
