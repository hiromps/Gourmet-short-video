import React from 'react';
import {Composition} from 'remotion';
import {GurupoVeloReel, calcTotalFrames} from './GurupoVeloReel';
import type {ReelData} from './GurupoVeloReel';
import sample from '../render.example.json';

// 動画1本 = props用JSON 1ファイル（render.json）。
// レンダー時に --props=render.json で差し替える。
// 尺とfpsはprops（clips定義）から自動計算する。
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="GurupoVeloReel"
      component={GurupoVeloReel}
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
