import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadNotoSansJP} from '@remotion/google-fonts/NotoSansJP';

// Google Fontsのロードに失敗してもフォールバックで続行する（ネット遮断環境対応）
const tryLoad = (fn: () => {fontFamily: string}, fallback: string): string => {
  try {
    return fn().fontFamily;
  } catch {
    return fallback;
  }
};

// 字幕フォント：Noto Sans JP SemiBold（600）。subtitle-style.md 準拠
const NOTO = tryLoad(
  () => loadNotoSansJP('normal', {weights: ['600'], subsets: ['japanese', 'latin']}),
  'Noto Sans JP',
);
const jpFallback = ', "Yu Gothic", "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif';
const FONT_STACK = `"${NOTO}"${jpFallback}`;

// 話者・用途別の文字色（subtitle-style.md のカラー表と一致）
export type Speaker = 'female' | 'male' | 'unknown' | 'explanation';

const SPEAKER_COLOR: Record<Speaker, string> = {
  female: '#FF7EB6', // 女性の人間話者：ピンク
  male: '#63D7FF', // 男性の人間話者：明るい水色
  unknown: '#FFFFFF', // 話者不明：白（推測で性別を付けない）
  explanation: '#FFFFFF', // 説明・VELO後付けナレーション用：白
};

// レイアウト定数（1080×1920キャンバス、subtitle-style.md のセーフエリア準拠）
const LAYOUT = {
  fontSize: 64, // 通常64px（56〜72の範囲）
  maxWidth: 936, // 1080 - 左右72px×2 のセーフエリア
  lineHeight: 1.12, // 1.05〜1.15
  bgOpacity: 0.7, // 62〜78%
  padX: 32, // 横28〜38px
  padY: 18, // 縦14〜22px
  radius: 16,
  strokeWidth: 3, // 縁取り黒2〜4px
  // 基本字幕領域 Y=1180〜1510px の下端寄り。ブロックの下端を約1500pxに合わせる
  bottomOffset: 420, // 1920 - 1500
} as const;

export type SubtitleDef = {
  startSec: number; // タイムライン絶対秒
  endSec: number;
  text: string;
  speaker?: Speaker;
  emphasis?: string; // 強調する語（1画面1箇所まで、105〜118%拡大）
};

// 黒縁取り（paint-order でフチが文字を侵食しないように）
const outlined = (width: number): React.CSSProperties => ({
  WebkitTextStroke: `${width}px #000`,
  paintOrder: 'stroke fill',
  textShadow: '0 8px 14px rgba(0,0,0,0.65)', // 影：黒、Y=6〜10、blur=10〜18
});

// 強調語だけ少し拡大する（1画面1箇所の想定）
const renderText = (text: string, emphasis: string | undefined, color: string): React.ReactNode => {
  if (!emphasis || !text.includes(emphasis)) {
    return text;
  }
  const idx = text.indexOf(emphasis);
  return (
    <>
      {text.slice(0, idx)}
      <span style={{fontSize: '1.12em', color}}>{emphasis}</span>
      {text.slice(idx + emphasis.length)}
    </>
  );
};

// 単一字幕の表示。話者別の文字色 + 半透明黒の角丸背景 + 黒縁取り。下部セーフエリア固定。
export const SubtitleBlock: React.FC<{sub: SubtitleDef}> = ({sub}) => {
  const speaker = sub.speaker ?? 'unknown';
  const color = SPEAKER_COLOR[speaker];
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // 約0.1秒でフェードイン（fps非依存）
  const enter = spring({frame, fps, config: {damping: 200}, durationInFrames: Math.max(2, Math.round(fps * 0.1))});
  const rise = interpolate(enter, [0, 1], [10, 0]);

  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center'}}>
      <div
        style={{
          marginBottom: LAYOUT.bottomOffset,
          maxWidth: LAYOUT.maxWidth,
          padding: `${LAYOUT.padY}px ${LAYOUT.padX}px`,
          borderRadius: LAYOUT.radius,
          backgroundColor: `rgba(0,0,0,${LAYOUT.bgOpacity})`,
          opacity: enter,
          transform: `translateY(${rise}px)`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            fontFamily: FONT_STACK,
            fontWeight: 600,
            fontSize: LAYOUT.fontSize,
            lineHeight: LAYOUT.lineHeight,
            color,
            textAlign: 'center',
            // 意味の切れ目で改行された文字列（\n）をそのまま尊重、最大2行想定
            whiteSpace: 'pre-line',
            wordBreak: 'keep-all',
            ...outlined(LAYOUT.strokeWidth),
          }}
        >
          {renderText(sub.text, sub.emphasis, color)}
        </div>
      </div>
    </AbsoluteFill>
  );
};
