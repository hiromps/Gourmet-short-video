import React from 'react';
import {AbsoluteFill, Audio, OffthreadVideo, Sequence, staticFile} from 'remotion';
import {SubtitleBlock} from './subtitles';
import type {SubtitleDef} from './subtitles';
import {IllustrationOverlay, VeloMarker} from './overlays';
import type {IllustrationDef} from './overlays';

// 1クリップ = タイムライン上の1カット。編集指示.json の clips とほぼ同じ構造。
// 素材は事前に public/ 配下へ配置する（顔モザイク済みファイルを指す場合もある）。
export type Clip = {
  src: string; // public/ からの相対パス
  inSec: number; // 素材内の開始秒
  outSec: number; // 素材内の終了秒
  speed?: number; // 0.85〜1.25。人間の声を含むクリップでは 1.0 固定
  keepAudio?: boolean; // 人間の発話区間は true。元音声を残す
  subtitles?: SubtitleDef[]; // タイムライン絶対秒で指定
  illustration?: IllustrationDef; // カット頭のトランジション
  veloSegmentId?: string; // VELO後付けナレーション区間の目印（音声は生成しない）
};

export type ReelData = {
  fps: number;
  bgm?: {file: string; volume?: number}; // 全編1曲。既定音量0.18。自動ダッキングはしない（edit-pipeline.md参照）
  showVeloMarkers?: boolean; // QC用。true でVELO区間IDを画面に表示。final出力は false
  clips: Clip[];
};

// クリップ尺（フレーム数）。倍速時は実時間が縮む
export const clipFrames = (c: Clip, fps: number): number =>
  Math.max(1, Math.round(((c.outSec - c.inSec) / (c.speed ?? 1)) * fps));

export const calcTotalFrames = (data: ReelData): number =>
  data.clips.reduce((sum, c) => sum + clipFrames(c, data.fps), 0);

// タイムライン絶対秒 → 当該クリップ内フレーム番号
const toClipFrame = (absSec: number, clipStartSec: number, speed: number, fps: number): number =>
  Math.round(((absSec - clipStartSec) / speed) * fps);

export const GurupoVeloReel: React.FC<ReelData> = (data) => {
  const {fps} = data;
  let from = 0;
  // タイムライン上での各クリップ開始秒（字幕の絶対秒→クリップ内フレーム変換に使う）
  const clipStartSec: number[] = [];
  {
    let acc = 0;
    for (const c of data.clips) {
      clipStartSec.push(acc);
      acc += clipFrames(c, fps) / fps;
    }
  }

  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {data.clips.map((clip, i) => {
        const dur = clipFrames(clip, fps);
        const speed = clip.speed ?? 1;
        const startSec = clipStartSec[i];
        const el = (
          <Sequence key={i} from={from} durationInFrames={dur} name={`cut${String(i + 1).padStart(2, '0')}`}>
            <OffthreadVideo
              src={staticFile(clip.src)}
              startFrom={Math.round(clip.inSec * fps)}
              playbackRate={speed}
              muted={!clip.keepAudio}
              style={{width: '100%', height: '100%', objectFit: 'cover'}}
            />

            {/* イラストトランジション（カット頭） */}
            {clip.illustration ? <IllustrationOverlay def={clip.illustration} /> : null}

            {/* 話者別色の字幕。タイムライン絶対秒→クリップ内フレームへ変換して同期 */}
            {clip.subtitles?.map((s, j) => {
              const subFrom = Math.max(0, toClipFrame(s.startSec, startSec, speed, fps));
              const subEnd = toClipFrame(s.endSec, startSec, speed, fps);
              const subDur = Math.max(1, subEnd - subFrom);
              return (
                <Sequence key={`sub${j}`} from={subFrom} durationInFrames={subDur} name={`sub${j + 1}`}>
                  <SubtitleBlock sub={s} />
                </Sequence>
              );
            })}

            {/* VELO区間の目印（QC時のみ） */}
            {data.showVeloMarkers && clip.veloSegmentId ? <VeloMarker id={clip.veloSegmentId} /> : null}
          </Sequence>
        );
        from += dur;
        return el;
      })}

      {/* BGM：全編1曲。固定音量。人間発話中の自動ダッキングはRemotion側では行わない。 */}
      {data.bgm ? <Audio src={staticFile(data.bgm.file)} volume={data.bgm.volume ?? 0.18} loop /> : null}
    </AbsoluteFill>
  );
};
