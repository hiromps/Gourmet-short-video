#!/usr/bin/env python3
"""参考動画（他人のリール等）を解析して、編集構造を数値化するスクリプト。

出力：
  - カット位置（秒）と各ショットの尺・拍数換算
  - 各ショットのズーム量（カット頭→末尾のスケール変化。ORB特徴点＋部分アフィン推定）
  - シャープネスの推移（ブラー遷移の位置を特定する）
  - BGMのBPM・拍位置・音量の推移（ブレイク＝無音区間の特定）
  - 2fpsのコンタクトシート PNG

使い方：
  pip install imageio-ffmpeg opencv-python-headless numpy librosa
  python3 analyze_reference.py ref.mp4 --out analysis/   # analysis/report.md, analysis.json, contact.png

注意：解析対象が「解説レイアウト」（画面の一部に完成映像が埋め込まれている）の場合は
  --crop x:y:w:h で完成映像の領域だけを指定する（例 720x1280 の動画で --crop 144:0:432:690）。
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np

try:
    import cv2
except ImportError:
    sys.exit("opencv-python-headless が必要です: pip install opencv-python-headless")


def ffmpeg_exe():
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return "ffmpeg"


def detect_cuts(frames, fps, k=2.5, min_gap=3):
    gray = [cv2.cvtColor(cv2.resize(f, (108, 192)), cv2.COLOR_BGR2GRAY) for f in frames]
    diff = np.array([0.0] + [float(np.mean(cv2.absdiff(gray[i], gray[i - 1]))) for i in range(1, len(gray))])
    thr = diff.mean() + k * diff.std()
    cuts, last = [], -99
    for i in range(1, len(diff)):
        if diff[i] > thr and (diff[i] >= diff[i - 1]) and i - last > min_gap:
            cuts.append(i)
            last = i
    sharp = [float(cv2.Laplacian(g, cv2.CV_64F).var()) for g in gray]
    return cuts, diff, sharp


def estimate_zoom(fa, fb):
    orb = cv2.ORB_create(1500)
    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    ga, gb = cv2.cvtColor(fa, cv2.COLOR_BGR2GRAY), cv2.cvtColor(fb, cv2.COLOR_BGR2GRAY)
    ka, da = orb.detectAndCompute(ga, None)
    kb, db = orb.detectAndCompute(gb, None)
    if da is None or db is None:
        return None
    m = bf.match(da, db)
    if len(m) < 20:
        return None
    pa = np.float32([ka[x.queryIdx].pt for x in m])
    pb = np.float32([kb[x.trainIdx].pt for x in m])
    M, inl = cv2.estimateAffinePartial2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=3)
    if M is None:
        return None
    s = float(np.sqrt(M[0, 0] ** 2 + M[0, 1] ** 2))
    return {"scale": round(s, 3), "dx": round(float(M[0, 2]), 1), "dy": round(float(M[1, 2]), 1), "inliers": int(inl.sum())}


def analyze_audio(video, out_dir):
    wav = os.path.join(out_dir, "audio.wav")
    subprocess.run([ffmpeg_exe(), "-y", "-loglevel", "error", "-i", video, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
    try:
        import librosa
    except ImportError:
        return {"error": "librosa 未インストール（pip install librosa）"}
    y, sr = librosa.load(wav, sr=16000)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units="time")
    tempo = float(np.atleast_1d(tempo)[0])
    rms = librosa.feature.rms(y=y)[0]
    t = librosa.frames_to_time(np.arange(len(rms)), sr=sr)
    step = 0.5
    prof = [(round(float(i), 1), round(float(rms[(t >= i) & (t < i + step)].mean()), 3)) for i in np.arange(0, t[-1], step)]
    med = float(np.median([v for _, v in prof]))
    quiet = [s for s, v in prof if v < med * 0.25]
    return {
        "bpm": round(tempo, 1),
        "beat_sec": round(60 / tempo, 3) if tempo else None,
        "beats": [round(float(b), 2) for b in beats],
        "rms_profile": prof,
        "quiet_segments_sec": quiet,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--out", default="analysis")
    ap.add_argument("--crop", help="x:y:w:h 解析対象領域（解説レイアウトの埋め込み映像だけを見る）")
    ap.add_argument("--no-audio", action="store_true")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    cap = cv2.VideoCapture(args.video)
    fps = cap.get(cv2.CAP_PROP_FPS)
    frames = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if args.crop:
            x, y, w, h = map(int, args.crop.split(":"))
            f = f[y : y + h, x : x + w]
        frames.append(f)
    n = len(frames)
    dur = n / fps
    cuts, diff, sharp = detect_cuts(frames, fps)

    audio = None if args.no_audio else analyze_audio(args.video, args.out)
    beat = audio.get("beat_sec") if audio and "beat_sec" in audio else None

    bounds = [0] + cuts + [n]
    shots = []
    for i in range(len(bounds) - 1):
        a, b = bounds[i], bounds[i + 1]
        sec = (b - a) / fps
        z = estimate_zoom(frames[a + 1], frames[b - 2]) if b - a > 4 else None
        seg_sharp = float(np.mean(sharp[a:b])) if b > a else 0
        shots.append(
            {
                "no": i + 1,
                "start": round(a / fps, 2),
                "end": round(b / fps, 2),
                "dur": round(sec, 2),
                "beats": round(sec / beat, 2) if beat else None,
                "zoom": z,
                "sharpness": round(seg_sharp),
            }
        )

    # ブラーの谷（シャープネスが全体中央値の40%未満に落ちる0.25秒区間）
    s = np.array(sharp)
    win = max(1, int(fps * 0.25))
    med = float(np.median(s))
    blur_dips = []
    for i in range(0, n - win, win):
        v = float(s[i : i + win].mean())
        if v < med * 0.4:
            blur_dips.append(round(i / fps, 2))

    # コンタクトシート
    sheet = os.path.join(args.out, "contact.png")
    vf = "fps=2,scale=180:-1,tile=8x{}".format(int(np.ceil(dur * 2 / 8)))
    if args.crop:
        vf = "crop={}:{}:{}:{},".format(w, h, x, y) + vf
    subprocess.run([ffmpeg_exe(), "-y", "-loglevel", "error", "-i", args.video, "-vf", vf, "-frames:v", "1", sheet], check=False)

    result = {
        "video": args.video,
        "fps": fps,
        "frames": n,
        "duration_sec": round(dur, 2),
        "cut_count": len(shots),
        "avg_shot_sec": round(dur / len(shots), 2),
        "cuts_sec": [round(c / fps, 2) for c in cuts],
        "blur_dips_sec": blur_dips,
        "audio": audio,
        "shots": shots,
    }
    with open(os.path.join(args.out, "analysis.json"), "w") as fp:
        json.dump(result, fp, ensure_ascii=False, indent=2)

    lines = [
        f"# 参考動画解析: {os.path.basename(args.video)}",
        "",
        f"- 尺 {dur:.2f} 秒 / {fps:g} fps / {len(shots)} カット（平均 {dur/len(shots):.2f} 秒）",
    ]
    if audio and "bpm" in audio:
        lines.append(f"- BPM {audio['bpm']}（1拍 {audio['beat_sec']} 秒）/ 無音・ブレイク候補: {audio['quiet_segments_sec']}")
    lines += [f"- ブラー遷移の候補（シャープネスの谷）: {blur_dips}", "", "| # | 開始 | 終了 | 尺 | 拍 | ズーム | dx,dy | 信頼度 |", "|---|---|---|---|---|---|---|---|"]
    for sh in shots:
        z = sh["zoom"] or {}
        lines.append(
            f"| {sh['no']} | {sh['start']} | {sh['end']} | {sh['dur']} | {sh['beats']} | {z.get('scale','-')} | {z.get('dx','-')},{z.get('dy','-')} | {z.get('inliers','-')} |"
        )
    lines += ["", "ズームの信頼度（inliers）が 30 未満のショットは、ブラーや大きな動きで特徴点が追えていない＝ホイップ遷移の可能性が高い。"]
    with open(os.path.join(args.out, "report.md"), "w") as fp:
        fp.write("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(f"\n→ {args.out}/analysis.json, report.md, contact.png")


if __name__ == "__main__":
    main()
