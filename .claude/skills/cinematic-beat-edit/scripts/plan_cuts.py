#!/usr/bin/env python3
"""ショット一覧（撮影素材の順番）と BPM から、拍で量子化した cuts.json の雛形を作る。

入力 shots.json（配列。順番＝並び順）:
  [{"src":"uploads/店slug/01.mp4","inSec":1.0,"role":"hook"},
   {"src":"uploads/店slug/02.mp4","inSec":0.5},
   {"src":"uploads/店slug/03.mp4","inSec":2.0,"role":"drop","main":{"text":"..."}} ...]

  role（省略可）で拍数とモーションを自動割当する：
    hook   : 2拍 whipIn（冒頭のみ）        drop  : 1〜2拍 sCurve（サビ頭に置く）
    accel  : 2拍 pushAccel（次はブラー受け） wide  : 1拍 線形パン（ブレイク中のワイド）
    product: 1拍 dome / pushAccel          end   : 2拍 hold（看板・ロゴ）
    省略   : 参考動画の拍パターン [2,1,2,1,2,1,1,1,2,2,2,1,1,1,1,1,2,1,1,1,1,1,1,2] を順に使い、drift

使い方：
  python3 plan_cuts.py shots.json --bpm 85 --music music/track.mp3 --start 0 \
      --break 14.0-16.4 --out cuts.json
  --break は「音楽を落とす区間（秒）」。省略時は music.volume を書かない。
"""
import argparse
import json

REF_PATTERN = [2, 1, 2, 1, 2, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 2]

ROLE = {
    "hook": (2, "whipIn"),
    "drop": (1, "sCurve"),
    "accel": (2, "pushAccel"),
    "wide": (1, {"preset": "hold", "scaleFrom": 1.04, "scaleTo": 1.04, "panFrom": [20, 0], "panTo": [-20, 0], "curve": "linear"}),
    "product": (1, "dome"),
    "end": (2, "hold"),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("shots")
    ap.add_argument("--bpm", type=float, required=True)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--music")
    ap.add_argument("--start", type=float, default=0.0, help="曲の使用開始秒（music.startSec）")
    ap.add_argument("--break", dest="brk", help="音楽を落とす区間 例 14.0-16.4（動画内の秒）")
    ap.add_argument("--theme", default="stylish")
    ap.add_argument("--source-audio", action="store_true", help="素材の環境音も使う（既定は音楽のみ）")
    ap.add_argument("--out", default="cuts.json")
    args = ap.parse_args()

    shots = json.load(open(args.shots))
    beat = 60.0 / args.bpm
    cuts, t, pi = [], 0.0, 0
    prev_accel = False
    for i, s in enumerate(shots):
        role = s.get("role")
        if role in ROLE:
            beats, motion = ROLE[role]
        else:
            beats, motion = REF_PATTERN[pi % len(REF_PATTERN)], "drift"
            pi += 1
        c = {"src": s["src"], "inSec": s.get("inSec", 0), "beats": s.get("beats", beats), "motion": s.get("motion", motion)}
        if prev_accel:
            c["transitionIn"] = {"type": "whipBlur"}
            if c["motion"] == "drift":
                c["motion"] = "settle"
        for k in ("main", "price", "badge", "subs", "note", "volume"):
            if k in s:
                c[k] = s[k]
        c.setdefault("note", f"{role or 'shot'} @{t:.2f}s")
        cuts.append(c)
        t += c["beats"] * beat
        prev_accel = role == "accel"

    data = {"fps": args.fps, "bpm": args.bpm, "theme": args.theme, "sourceAudio": bool(args.source_audio)}
    if args.music:
        m = {"src": args.music, "startSec": args.start, "fadeOutSec": 0.8}
        if args.brk:
            a, b = map(float, args.brk.split("-"))
            m["volume"] = [{"sec": 0, "vol": 1}, {"sec": a, "vol": 1}, {"sec": a + 0.15, "vol": 0}, {"sec": b - 0.1, "vol": 0}, {"sec": b, "vol": 1}]
        data["music"] = m
    data["grade"] = {"preset": "warm", "vignette": 0.35, "grain": 0}
    data["cuts"] = cuts
    json.dump(data, open(args.out, "w"), ensure_ascii=False, indent=2)
    print(f"{len(cuts)} カット / 合計 {t:.2f} 秒（{t/beat:.0f} 拍） → {args.out}")
    print("カット頭の秒: ", [round(sum(c['beats'] for c in cuts[:i]) * beat, 2) for i in range(len(cuts))])


if __name__ == "__main__":
    main()
