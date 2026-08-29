import React from 'react';
import {AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// 手描きイラストのトランジション定義。SKILL 手順⑨に対応。
// カット頭で 0.25〜0.60秒だけ表示し、場面転換・商品登場・評価切替を演出する。
export type IllustrationDef = {
  src: string; // public/ からの相対パス（例: "illustrations/pop.png"）
  durationSec?: number; // 0.25〜0.60推奨。既定0.4
  anim?: 'popIn' | 'wipe' | 'stamp'; // 既定popIn
};

// 元の線・色・縦横比を保つ（勝手に描き足さない）。中央に原寸フィットで重ねる。
export const IllustrationOverlay: React.FC<{def: IllustrationDef}> = ({def}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const anim = def.anim ?? 'popIn';
  const dur = Math.max(1, Math.round((def.durationSec ?? 0.4) * fps));

  // 表示区間の外は描画しない
  if (frame >= dur) {
    return null;
  }

  // 入り（前半）でイン、出（後半）でアウト
  const half = Math.max(1, Math.round(dur / 2));
  const enter = spring({frame, fps, config: {damping: 12, stiffness: 200}, durationInFrames: half});
  const exit = interpolate(frame, [dur - half, dur], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const vis = Math.min(enter, exit);

  let transform = '';
  let clipPath: string | undefined;
  if (anim === 'popIn') {
    const scale = interpolate(enter, [0, 1], [0.5, 1]) * interpolate(exit, [0, 1], [0.85, 1]);
    transform = `scale(${scale})`;
  } else if (anim === 'stamp') {
    const scale = interpolate(enter, [0, 1], [1.6, 1]);
    transform = `scale(${scale}) rotate(-6deg)`;
  } else {
    // wipe：左から右へ手描きワイプ
    const p = interpolate(enter, [0, 1], [0, 100], {extrapolateRight: 'clamp'});
    clipPath = `inset(0 ${100 - p}% 0 0)`;
  }

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
      <Img
        src={staticFile(def.src)}
        style={{
          maxWidth: '78%',
          maxHeight: '60%',
          objectFit: 'contain',
          opacity: anim === 'wipe' ? 1 : vis,
          transform,
          clipPath,
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.35))',
        }}
      />
    </AbsoluteFill>
  );
};

// VELO後付けナレーション区間の目印（QC用）。final出力には出さないのが既定。
// showVeloMarkers=true のときだけ右上に小さくIDを出し、編集者が区間を確認できる。
// 音声はSkillでは生成しない（AI音声禁止）。ここは映像上の目印のみ。
export const VeloMarker: React.FC<{id: string}> = ({id}) => {
  return (
    <div
      style={{
        position: 'absolute',
        top: 40,
        right: 40,
        padding: '6px 14px',
        borderRadius: 8,
        backgroundColor: 'rgba(255,120,0,0.85)',
        color: '#fff',
        fontFamily: 'sans-serif',
        fontWeight: 700,
        fontSize: 28,
        letterSpacing: '0.04em',
      }}
    >
      🎙 {id}
    </div>
  );
};
