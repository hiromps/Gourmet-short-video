import React from 'react';
import {AbsoluteFill, OffthreadVideo, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {evalMotion, resolveMotion} from './motion';
import type {Cut, GradeDef} from './CinematicReel';

// ── 1カット分の映像レイヤー（After Effects の「レイヤー＋位置/スケールキーフレーム」相当） ──
//
// durFrames    : このカットの本来の尺（拍で量子化済み）。progress はこの尺で 0→1
// extraFrames  : 次カットのブラー遷移のために、下敷きとして延長する余白フレーム
// transitionIn : このカット自身が「ブラーから現れる」場合の設定（前カットの上に重なる）

export const GRADE_FILTERS: Record<NonNullable<GradeDef['preset']>, string> = {
  // 参考動画のトーン：暖色・コントラスト強め・彩度やや高め（カフェ・居酒屋・ラーメン向き）
  warm: 'saturate(1.12) contrast(1.06) brightness(1.02) sepia(0.10)',
  // 素材の色を活かす最小限（寿司・スイーツ・白皿の料理向き）
  clean: 'saturate(1.06) contrast(1.04)',
  // 青みの都会的トーン（バー・夜景向き）
  cool: 'saturate(1.05) contrast(1.06) hue-rotate(6deg)',
  none: 'none',
};

export const MotionClip: React.FC<{
  cut: Cut;
  fps: number;
  durFrames: number;
  grade: GradeDef;
  sourceAudio: boolean;
}> = ({cut, fps, durFrames, grade, sourceAudio}) => {
  const frame = useCurrentFrame();
  const motion = resolveMotion(cut.motion);
  const durSec = durFrames / fps;
  const progress = durFrames <= 1 ? 1 : frame / (durFrames - 1);
  const st = evalMotion(motion, progress, durSec);

  // ブラー遷移の「入り」：前カットの上に重なりつつ、ブラー＋不透明度で現れる
  let opacity = 1;
  let inBlur = 0;
  if (cut.transitionIn) {
    const ov = Math.max(1, cut.transitionIn.frames ?? Math.round(fps * 0.12));
    opacity = interpolate(frame, [0, ov], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    inBlur = interpolate(frame, [0, ov], [cut.transitionIn.type === 'crossBlur' ? 14 : 28, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  }

  const blur = Math.max(st.blurPx, inBlur);
  const filters = [GRADE_FILTERS[grade.preset ?? 'warm'], blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : '']
    .filter((s) => s && s !== 'none')
    .join(' ');

  return (
    <AbsoluteFill style={{opacity, overflow: 'hidden', backgroundColor: 'black'}}>
      <OffthreadVideo
        src={staticFile(cut.src)}
        startFrom={Math.round(cut.inSec * fps)}
        playbackRate={cut.playbackRate ?? 1}
        volume={sourceAudio ? cut.volume ?? 1 : 0}
        muted={!sourceAudio || (cut.volume ?? 1) === 0}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `translate(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px) scale(${st.scale.toFixed(4)}) rotate(${st.rotate.toFixed(3)}deg)`,
          transformOrigin: '50% 50%',
          filter: filters || undefined,
        }}
      />
    </AbsoluteFill>
  );
};
