import { Box } from '@mui/material';
import React, { type ReactNode } from 'react';
import { T } from '../../../../qt/components/T';
import { CodecTypography } from '../PublishVideo-styles.tsx';
import { FileLoader } from './FileLoader.tsx';

const bold = (x: ReactNode) => <span style={{ fontWeight: 'bold' }}>{x}</span>;

export const PublishVideoInitializer: React.FC = () => {
  return (
    <>
      <FileLoader />
      <Box sx={{ marginTop: 2 }}>
        <CodecTypography>
          <T
            text="Supported File Containers: <b>MP4</b>, M4V, OGG, WEBM, WAV"
            tags={{ b: bold }}
          />
        </CodecTypography>
        <CodecTypography>
          <T
            text="Audio Codecs: <b>Opus</b>, MP3, FLAC, PCM (8/16/32-bit, μ-law), Vorbis"
            tags={{ b: bold }}
          />
        </CodecTypography>
        <CodecTypography>
          <T
            text="Video Codecs: <b>AV1</b>, VP8, VP9, H.264"
            tags={{ b: bold }}
          />
        </CodecTypography>
      </Box>
    </>
  );
};
