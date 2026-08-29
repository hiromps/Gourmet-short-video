#!/usr/bin/env python3
"""顔だけモザイク前処理（SKILL.md 手順⑧）。

OpenCV の YuNet 顔検出器（scripts/models/face_detection_yunet_2023mar.onnx）で顔を
検出し、顔領域だけにモザイクをかける。頭部全体・身体・料理・背景には広げない。
検出が一瞬外れたフレームは、直近の検出を数フレーム保持して塗り残しを防ぐ（temporal hold）。

音声は cv2 では保持されないため、処理後に ffmpeg で元動画の音声を多重化する。

使い方:
    python scripts/face_mosaic.py 入力.mp4 出力.mp4
    python scripts/face_mosaic.py 入力.mp4 出力.mp4 --expand 0.12 --blocks 10 --confidence 0.6

制約:
- 強い遮蔽・極端に小さい顔・大きく傾いた横顔は取りこぼすことがある。
  出力は必ず目視で確認し、塗り残しがあれば --confidence を下げるか手作業で補う。
- 個体別トラッキング（顔ごとのID追跡）は行わず、フレーム単位検出＋短時間保持で近似する。

モデルが無い場合の取得:
    curl -sSL -o scripts/models/face_detection_yunet_2023mar.onnx \\
      https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    import cv2
except ImportError:
    print("NG: opencv-python が必要です。 pip install opencv-python", file=sys.stderr)
    sys.exit(2)

MODEL_PATH = Path(__file__).resolve().parent / "models" / "face_detection_yunet_2023mar.onnx"


def clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def pixelate(region, blocks: int):
    """領域を blocks×(縦横比連動) のブロックに縮小してから最近傍で戻し、顔を識別不能にする。"""
    h, w = region.shape[:2]
    if h < 2 or w < 2:
        return region
    bw = max(1, blocks)
    bh = max(1, int(round(blocks * h / max(1, w))))
    small = cv2.resize(region, (bw, bh), interpolation=cv2.INTER_LINEAR)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)


def expand_box(x: int, y: int, bw: int, bh: int, ratio: float, frame_w: int, frame_h: int):
    """検出枠を ratio 分だけ上下左右へ広げる（顔輪郭より 8〜15% 広げる指定に対応）。"""
    dx = int(bw * ratio)
    dy = int(bh * ratio)
    x0 = clamp(x - dx, 0, frame_w)
    y0 = clamp(y - dy, 0, frame_h)
    x1 = clamp(x + bw + dx, 0, frame_w)
    y1 = clamp(y + bh + dy, 0, frame_h)
    return x0, y0, x1, y1


def mux_audio(video_only: Path, source_with_audio: Path, output: Path) -> bool:
    """元動画の音声を、モザイク済み映像へ多重化する。音声が無ければ映像のみで出力。"""
    if not shutil.which("ffmpeg"):
        shutil.copyfile(video_only, output)
        return False
    cmd = [
        "ffmpeg", "-y", "-i", str(video_only), "-i", str(source_with_audio),
        "-map", "0:v:0", "-map", "1:a:0?",  # 音声は存在すれば付ける
        "-c:v", "copy", "-c:a", "aac", "-shortest",
        "-movflags", "+faststart", str(output),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        shutil.copyfile(video_only, output)
        return False
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="顔だけモザイク前処理（YuNet）")
    parser.add_argument("input", help="入力動画")
    parser.add_argument("output", help="出力動画（モザイク済み）")
    parser.add_argument("--expand", type=float, default=0.12, help="検出枠の拡張率（0.08〜0.15推奨、既定0.12）")
    parser.add_argument("--blocks", type=int, default=10, help="モザイクの粗さ。小さいほど粗い（既定10）")
    parser.add_argument("--confidence", type=float, default=0.6, help="顔検出スコア閾値（既定0.6。取りこぼしは下げる）")
    parser.add_argument("--hold-frames", type=int, default=6, help="検出が外れたとき直近枠を保持するフレーム数（既定6）")
    parser.add_argument("--model", default=str(MODEL_PATH), help="YuNet ONNX モデルのパス")
    args = parser.parse_args()

    if not hasattr(cv2, "FaceDetectorYN"):
        print("NG: この OpenCV は FaceDetectorYN に未対応です（4.5.4以上が必要）", file=sys.stderr)
        return 2
    model = Path(args.model)
    if not model.exists():
        print(f"NG: 顔検出モデルがありません: {model}", file=sys.stderr)
        print("  取得: curl -sSL -o scripts/models/face_detection_yunet_2023mar.onnx \\", file=sys.stderr)
        print("    https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx", file=sys.stderr)
        return 2

    src = Path(args.input)
    if not src.exists():
        print(f"NG: 入力が見つかりません: {src}", file=sys.stderr)
        return 2
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(str(src))
    if not cap.isOpened():
        print(f"NG: 動画を開けません: {src}", file=sys.stderr)
        return 2

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frame_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    frame_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0

    detector = cv2.FaceDetectorYN.create(
        str(model), "", (frame_w, frame_h), args.confidence, 0.3, 5000
    )
    detector.setInputSize((frame_w, frame_h))

    tmp_dir = Path(tempfile.mkdtemp(prefix="face_mosaic_"))
    tmp_video = tmp_dir / "video_only.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(tmp_video), fourcc, fps, (frame_w, frame_h))

    held_boxes: list[tuple[int, int, int, int]] = []
    hold_left = 0
    processed = 0
    faces_frames = 0

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            processed += 1

            _, faces = detector.detect(frame)
            boxes: list[tuple[int, int, int, int]] = []
            if faces is not None:
                for f in faces:
                    x, y, bw, bh = int(f[0]), int(f[1]), int(f[2]), int(f[3])
                    if bw <= 1 or bh <= 1:
                        continue
                    boxes.append(expand_box(x, y, bw, bh, args.expand, frame_w, frame_h))

            if boxes:
                held_boxes = boxes
                hold_left = args.hold_frames
                faces_frames += 1
            elif hold_left > 0:
                # 検出が一瞬外れたフレーム：直近の枠を保持して塗り残しを防ぐ
                boxes = held_boxes
                hold_left -= 1

            for (x0, y0, x1, y1) in boxes:
                if x1 - x0 < 2 or y1 - y0 < 2:
                    continue
                frame[y0:y1, x0:x1] = pixelate(frame[y0:y1, x0:x1], args.blocks)

            writer.write(frame)
            if total and processed % max(1, total // 10) == 0:
                print(f"  処理中… {processed}/{total} フレーム", file=sys.stderr)
    finally:
        cap.release()
        writer.release()

    muxed = mux_audio(tmp_video, src, out)
    shutil.rmtree(tmp_dir, ignore_errors=True)

    print("\n=== 顔モザイク完了 ===")
    print(f"入力: {src}")
    print(f"出力: {out}")
    print(f"総フレーム: {processed} / 顔検出フレーム: {faces_frames}")
    print("音声: " + ("元動画から多重化しました" if muxed else "多重化なし（元に音声が無いかffmpeg未検出）"))
    print("※ 横顔・遮蔽・小さい顔の塗り残しがないか必ず目視で確認してください")
    return 0


if __name__ == "__main__":
    sys.exit(main())
