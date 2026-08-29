import {Config} from '@remotion/cli/config';

Config.setEntryPoint('./src/index.ts');
Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
// H.264 / yuv420p / Web最適化（faststart）はcodec=h264で既定。音声はAACで多重化される。
