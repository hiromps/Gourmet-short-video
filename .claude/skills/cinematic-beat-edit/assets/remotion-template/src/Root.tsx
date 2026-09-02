import React from 'react';
import {Composition} from 'remotion';
import {CinematicReel, calcTotalFrames} from './CinematicReel';
import type {ReelData} from './CinematicReel';
import sample from '../cuts.json';

// 動画1本 = props用JSON 1ファイル。--props=cuts/<slug>.json で差し替える。
// 尺とfpsは cuts 定義（拍数×BPM）から自動計算する。
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CinematicReel"
      component={CinematicReel}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={300}
      defaultProps={sample as ReelData}
      calculateMetadata={({props}) => ({
        fps: props.fps,
        durationInFrames: calcTotalFrames(props),
      })}
    />
  );
};
