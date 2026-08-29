#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


def fail(message: str, errors: list[str]) -> None:
    errors.append(message)


def ffprobe_video(path: Path) -> dict:
    if not shutil.which("ffprobe"):
        return {"warning": "ffprobeが見つからないため動画仕様を自動確認できません"}
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate",
        "-of", "json", str(path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        return {"error": proc.stderr.strip() or "ffprobeに失敗しました"}
    return json.loads(proc.stdout)


def load_json(path: Path, errors: list[str]) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"{path.name}を読めません: {exc}", errors)
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description="グルメショート動画の出力を検証します")
    parser.add_argument("project", nargs="?", default=".", help="プロジェクトフォルダ")
    args = parser.parse_args()

    project = Path(args.project).resolve()
    out = project / "output"
    errors: list[str] = []
    warnings: list[str] = []

    required = [
        "VELO音声後付け用動画.mp4", "台本.md", "台本.json", "編集指示.json",
        "発話一覧.json", "字幕.srt",
        "VELO用ナレーション原稿.txt", "VELO音声挿入ガイド.json",
        "投稿用キャプション.txt", "店舗情報.json", "事実確認.md",
        "素材一覧.json", "要確認事項.md",
    ]
    for name in required:
        if not (out / name).exists():
            fail(f"必須ファイルがありません: output/{name}", errors)

    srt = out / "字幕.srt"
    if srt.exists():
        srt_text = srt.read_text(encoding="utf-8", errors="ignore")
        if "-->" not in srt_text:
            fail("字幕.srtにタイムコード（-->）がありません", errors)
        if not srt_text.strip():
            fail("字幕.srtが空です", errors)

    video = out / "VELO音声後付け用動画.mp4"
    if video.exists():
        info = ffprobe_video(video)
        if "warning" in info:
            warnings.append(info["warning"])
        elif "error" in info:
            fail(info["error"], errors)
        else:
            try:
                duration = float(info["format"]["duration"])
                if duration < 60.1:
                    fail(f"動画が短すぎます: {duration:.2f}秒（60.1秒以上必要）", errors)
            except Exception:
                fail("動画尺を取得できません", errors)
            video_streams = [s for s in info.get("streams", []) if s.get("codec_type") == "video"]
            if not video_streams:
                fail("動画ストリームがありません", errors)
            else:
                stream = video_streams[0]
                if stream.get("width") != 1080 or stream.get("height") != 1920:
                    fail(
                        f"解像度が違います: {stream.get('width')}×{stream.get('height')}（1080×1920必要）",
                        errors,
                    )

    caption = out / "投稿用キャプション.txt"
    if caption.exists():
        text = caption.read_text(encoding="utf-8")
        if "#" in text:
            fail("投稿用キャプションにハッシュタグまたは#記号があります", errors)
        for keyword in ["営業時間", "アクセス", "駐車場"]:
            if keyword not in text:
                fail(f"投稿用キャプションに「{keyword}」がありません", errors)

    plan_path = out / "編集指示.json"
    if plan_path.exists():
        plan = load_json(plan_path, errors)
        if plan is not None:
            expected = ["product_hero", "exterior", "ordering", "human_speech"]
            if plan.get("opening_sequence") != expected:
                fail("冒頭順が商品→外観→注文→人の発話になっていません", errors)
            if plan.get("synthetic_voice_enabled") is not False:
                fail("編集指示で合成音声が無効になっていません", errors)
            coverage = plan.get("human_speech_coverage", {})
            if coverage.get("total_detected") != coverage.get("total_included"):
                fail("検出した人間発話の採用数が一致していません", errors)
            if coverage.get("omitted"):
                fail("未採用の人間発話があります", errors)
            # 字幕の話者色分けが規定値かを確認（女性=ピンク/男性=水色/不明・説明=白）
            allowed_speakers = {"female", "male", "unknown", "explanation"}
            for clip in plan.get("clips", []):
                clip_id = clip.get("id", "?")
                for sub in clip.get("subtitles", []) or []:
                    speaker = sub.get("speaker")
                    if speaker is not None and speaker not in allowed_speakers:
                        fail(f"字幕の話者種別が不正です（{clip_id}）: {speaker}", errors)

    guide_path = out / "VELO音声挿入ガイド.json"
    if guide_path.exists():
        guide = load_json(guide_path, errors)
        if guide is not None:
            if guide.get("audio_generated_by_skill") is not False:
                fail("VELO音声挿入ガイドでSkillによる音声生成が無効になっていません", errors)
            narration_style = guide.get("narration_style", {})
            if narration_style.get("dialect") != "natural_kansai":
                fail("VELO音声挿入ガイドの基本トーンが自然な関西弁に設定されていません", errors)
            segments = guide.get("segments", [])
            previous_start = -1.0
            seen_ids: set[str] = set()
            for index, segment in enumerate(segments, start=1):
                segment_id = segment.get("segment_id")
                if not segment_id:
                    fail(f"VELO音声挿入ガイドの{index}番目にsegment_idがありません", errors)
                elif segment_id in seen_ids:
                    fail(f"VELO音声挿入ガイドに重複IDがあります: {segment_id}", errors)
                else:
                    seen_ids.add(segment_id)

                try:
                    start = float(segment["timeline_start"])
                    end = float(segment["timeline_end"])
                    max_duration = float(segment["max_duration_seconds"])
                except Exception:
                    fail(f"VELO音声挿入ガイドの{index}番目の時間指定が不正です", errors)
                    continue

                if start < previous_start:
                    fail("VELO用ナレーション区間がタイムコード順に並んでいません", errors)
                previous_start = start
                if end <= start:
                    fail(f"VELO用ナレーション区間の終了時刻が不正です: {segment_id}", errors)
                if max_duration <= 0 or max_duration > (end - start) + 0.1:
                    fail(f"VELO用ナレーションの最大尺が区間尺を超えています: {segment_id}", errors)
                if segment.get("overlaps_human_speech") is not False:
                    fail(f"VELO用ナレーションが人間の発話区間と重なっています: {segment_id}", errors)
                if not str(segment.get("text", "")).strip():
                    fail(f"VELO用ナレーション原稿が空です: {segment_id}", errors)
                if segment.get("narration_mode") not in {"kansai_inner_voice", "kansai_information"}:
                    fail(f"VELO用ナレーションのモードが不正です: {segment_id}", errors)
                if not str(segment.get("delivery", "")).strip():
                    fail(f"VELO用ナレーションに演技指示deliveryがありません: {segment_id}", errors)

    print("\n=== 検証結果 ===")
    for warning in warnings:
        print(f"警告: {warning}")
    if errors:
        for error in errors:
            print(f"NG: {error}")
        print(f"\n{len(errors)}件の修正が必要です")
        return 1
    print("OK: 自動検証項目をすべて通過しました")
    print("顔モザイク、字幕セーフエリア、人間の発話、VELO用原稿の配置は目視・聴取でも確認してください")
    return 0


if __name__ == "__main__":
    sys.exit(main())
