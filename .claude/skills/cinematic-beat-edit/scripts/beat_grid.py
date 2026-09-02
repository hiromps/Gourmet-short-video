#!/usr/bin/env python3
"""BGM（mp3/wav/動画）から BPM と拍位置を計測し、拍グリッド JSON を出力する。

使い方：
  pip install imageio-ffmpeg librosa numpy
  python3 beat_grid.py track.mp3                 # BPM・1拍秒・拍位置・ドロップ候補を表示
  python3 beat_grid.py track.mp3 --json beats.json --start 0

出力 JSON: {"bpm":85.2,"beat_sec":0.704,"beats":[...秒...],"drops":[...秒...],"quiet":[...秒...]}
  drops : 音量が直前0.5秒の2倍以上に跳ね上がる位置（サビ頭・ドロップ候補）
  quiet : 音量が中央値の25%未満の0.5秒区間（ブレイク＝無音演出に使える位置）
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

import numpy as np


def ffmpeg_exe():
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return "ffmpeg"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--json", help="出力先JSON")
    ap.add_argument("--start", type=float, default=0.0, help="曲のこの秒以降を解析（startSec と同じ値にする）")
    ap.add_argument("--bpm", type=float, help="BPMが分かっている場合に固定する（推定値が倍・半分になる誤検出の回避）")
    args = ap.parse_args()
    try:
        import librosa
    except ImportError:
        sys.exit("librosa が必要です: pip install librosa")

    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, "a.wav")
        subprocess.run([ffmpeg_exe(), "-y", "-loglevel", "error", "-ss", str(args.start), "-i", args.audio, "-vn", "-ac", "1", "-ar", "22050", wav], check=True)
        y, sr = librosa.load(wav, sr=22050)

    kw = {"start_bpm": args.bpm} if args.bpm else {}
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units="time", **kw)
    tempo = float(np.atleast_1d(tempo)[0])
    if args.bpm:
        tempo = args.bpm
    beat_sec = 60.0 / tempo
    # 拍間隔の中央値からもBPMを出してクロスチェック（倍・半分の誤検出に気づけるように）
    ibi = float(np.median(np.diff(beats))) if len(beats) > 2 else beat_sec
    bpm_from_ibi = 60.0 / ibi if ibi > 0 else tempo

    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=512)[0]
    t = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=512)
    step = 0.5
    prof = []
    for i in np.arange(0, t[-1], step):
        m = rms[(t >= i) & (t < i + step)]
        prof.append((float(i), float(m.mean()) if len(m) else 0.0))
    med = float(np.median([v for _, v in prof])) or 1e-6
    quiet = [round(s, 1) for s, v in prof if v < med * 0.25]
    drops = []
    for i in range(1, len(prof)):
        prev, cur = prof[i - 1][1], prof[i][1]
        if prev > 0 and cur > prev * 2.0 and cur > med * 0.8:
            drops.append(round(prof[i][0], 1))

    out = {
        "source": args.audio,
        "startSec": args.start,
        "bpm": round(tempo, 2),
        "beat_sec": round(beat_sec, 4),
        "beats": [round(float(b), 3) for b in beats],
        "drops": drops,
        "quiet": quiet,
    }
    print(f"BPM {out['bpm']}  1拍 = {out['beat_sec']} 秒  (2拍 = {2*beat_sec:.3f} 秒, 4拍 = {4*beat_sec:.3f} 秒)")
    print(f"拍間隔の中央値から: {bpm_from_ibi:.1f} BPM（推定値と 3 以上ずれる、または 1拍が 0.6〜0.9 秒に収まらないなら --bpm で固定する）")
    print(f"ドロップ候補（秒）: {drops}")
    print(f"無音・ブレイク候補（秒）: {quiet}")
    print(f"拍位置（先頭16拍）: {out['beats'][:16]}")
    if args.json:
        with open(args.json, "w") as fp:
            json.dump(out, fp, ensure_ascii=False, indent=2)
        print(f"→ {args.json}")


if __name__ == "__main__":
    main()
