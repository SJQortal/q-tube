import {
  Box,
  CircularProgress,
  Modal,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import Compressor from 'compressorjs';
import { useAtom, useSetAtom } from 'jotai';
import { showError, useAuth, useGlobal, usePublish } from 'qapp-core';
import React, { useEffect, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { QTUBE_VIDEO_BASE } from '../../../constants/Identifiers.ts';
import {
  fontSizeMedium,
  maxSize,
  titleFormatter,
  videoMaxSize,
} from '../../../constants/Misc.ts';
import { useMediaInfo } from '../../../hooks/useMediaInfo.tsx';
import {
  AltertObject,
  setNotificationAtom,
} from '../../../state/global/notifications.ts';
import { editVideoAtom } from '../../../state/publish/video.ts';
import { GenreField } from '../../../qt/components/GenreField.tsx';
import {
  clipsToPublish,
  useHoverClips,
} from '../../../qt/components/publish/hoverClipMaker.ts';
import { framesBesideClip } from '../../../qt/components/publish/media.ts';
import {
  filedFrom,
  filedKind,
  GENRE_WORDS,
  headerCodes,
  qdnDescription,
  type Filed,
} from '../../../qt/lib/genres.ts';
import {
  CLIP_DOCUMENT_BUDGET,
  documentSize,
  fitClip,
} from '../../../qt/lib/hoverClip.ts';
import { t, tc, tr } from '../../../qt/lib/i18n.ts';
import { refiled } from '../../../qt/lib/metaDoc.ts';
import { objectToBase64 } from '../../../utils/PublishFormatter.ts';
import {
  getFileExtension,
  getFileName,
  processFilename,
} from '../../../utils/stringFunctions.ts';
import { FrameExtractor } from '../../common/FrameExtractor/FrameExtractor.tsx';
import ImageUploader from '../../common/ImageUploader.tsx';
import { TextEditor } from '../../common/TextEditor/TextEditor.tsx';
import { extractTextFromHTML } from '../../common/TextEditor/utils.ts';

import { toBase64 } from '../PublishVideo/useVideoPublishingWorkflow.tsx';
import {
  VideoFilenameDisplay,
  VideoDurationDisplay,
} from '../PublishVideo/components/VideoFormElements.tsx';
import {
  DiscardChangesDialog,
  EditorCloseButton,
  EditorHeader,
} from '../PublishVideo/components/EditorParts.tsx';
import {
  editorFooterSx,
  editorSheetSx,
  useCloseGuard,
} from '../PublishVideo/components/editorLayout.ts';

import {
  AddCoverImageButton,
  AddLogoIcon,
  CoverImagePreview,
  CrowdfundActionButton,
  CrowdfundActionButtonRow,
  CustomInputField,
  LogoPreviewRow,
  ModalBody,
  NewCrowdfundTitle,
  TimesIcon,
} from './EditVideo-styles.tsx';

export const EditVideo = () => {
  const theme = useTheme();
  const setNotification = useSetAtom(setNotificationAtom);
  const setEditVideo = useSetAtom(editVideoAtom);
  const { name: username, address: userAddress } = useAuth();
  const { lists } = useGlobal();
  const [editVideoProperties] = useAtom(editVideoAtom);

  const publishFromLibrary = usePublish();

  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [coverImage, setCoverImage] = useState<string>('');
  const [file, setFile] = useState<null | File>(null);
  const [filed, setFiled] = useState<Filed>({});
  const [imageExtracts, setImageExtracts] = useState<any>([]);
  const [videoProcessingProgress, setVideoProcessingProgress] =
    useState<number>(0);
  const [framesExtractedCount, setFramesExtractedCount] = useState<number[]>([
    0, 0, 0, 0,
  ]);
  const [videoDurations, setVideoDurations] = useState<number[]>([
    editVideoProperties?.duration || 0,
  ]);
  // Set by the user's own edits only (not by loading the video), so closing asks first.
  const [touched, setTouched] = useState(false);
  // The replacement file's frame size, once the browser has read it (for its quality).
  const [fileDims, setFileDims] = useState<{ width: number; height: number } | null>(null);
  // From the press of Publish to its answer. A second press would publish twice, and what is
  // changed meanwhile would be lost: the form is locked.
  const [preparing, setPreparing] = useState(false);
  const pressed = useRef(false);
  const { isHEVC } = useMediaInfo();
  // A new file's hover clip is made while the form is filled in, once its pictures are taken.
  useHoverClips(
    file ? [file] : [],
    videoProcessingProgress >= 100 && !preparing
  );
  // The video being edited now, null once the window is closed.
  const editing = useRef(editVideoProperties);
  useEffect(() => {
    editing.current = editVideoProperties;
  }, [editVideoProperties]);

  useEffect(() => {
    // Handle undefined duration by displaying as 0
    const duration =
      editVideoProperties?.duration !== undefined
        ? editVideoProperties.duration
        : 0;
    setVideoDurations([Math.floor(duration)]);
  }, [editVideoProperties?.duration]);

  // Calculate video processing progress
  useEffect(() => {
    if (!file && !editVideoProperties?.videoReference) {
      setVideoProcessingProgress(0);
      return;
    }

    const totalPoints = 5; // 4 frames + 1 duration
    let completedPoints = 0;

    // Count successful frame extractions (non-empty strings)
    const successfulFrames = imageExtracts.filter(
      (extract) => extract && extract.length > 0
    ).length;
    completedPoints += successfulFrames;

    // Add duration point if duration is available
    if (videoDurations[0] > 0) {
      completedPoints += 1;
    }

    const progress = Math.floor((completedPoints / totalPoints) * 100);
    setVideoProcessingProgress(progress);
  }, [
    imageExtracts,
    videoDurations,
    file,
    editVideoProperties?.videoReference,
  ]);

  const { getRootProps, getInputProps } = useDropzone({
    accept: {
      'video/*': [],
    },
    maxFiles: 1,
    maxSize,
    onDrop: async (acceptedFiles, rejectedFiles) => {
      const firstFile = acceptedFiles[0];

      const notSupportedCodec = await isHEVC(firstFile);

      const isMKV = getFileExtension(firstFile) === 'mkv';
      const isUnsupportedFile = notSupportedCodec || isMKV;

      if (isUnsupportedFile) {
        if (notSupportedCodec)
          showError(
            t('{name} uses the unsupported encoding: HEVC', {
              name: firstFile.name,
            })
          );
        if (isMKV)
          showError(
            t('{name} uses the unsupported file container: MKV', {
              name: firstFile.name,
            })
          );
      } else {
        setFile(firstFile);
        setFileDims(null);
        setTouched(true);
        // Reset progress when a new file is selected
        setVideoProcessingProgress(0);
        setFramesExtractedCount([0, 0, 0, 0]);
        setImageExtracts([]);
        // Update title based on filename (same as PublishVideo)
        const fileName = getFileName(firstFile?.name || '');
        const filteredTitle = fileName.replace(titleFormatter, '');
        // Its title stays: it is the same video with another file.
        setTitle((was) => was.trim() || filteredTitle || '');
        // Auto-refresh duration when a new file is selected
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.onloadedmetadata = () => {
          setVideoDurations([Math.floor(video.duration)]);
          if (video.videoWidth > 0 && video.videoHeight > 0)
            setFileDims({ width: video.videoWidth, height: video.videoHeight });
          URL.revokeObjectURL(video.src);
        };
        video.src = URL.createObjectURL(firstFile);
      }

      let errorString: null | string = null;

      rejectedFiles.forEach(({ file, errors }) => {
        errors.forEach((error) => {
          if (error.code === 'file-too-large') {
            errorString = t('File must be under {size}MB', {
              size: videoMaxSize,
            });
          }
          console.error(`Error with file ${file.name}: ${error.message}`);
        });
      });
      if (errorString) {
        const notificationObj: AltertObject = {
          msg: errorString,
          alertType: 'error',
        };
        setNotification(notificationObj);
      }
    },
  });

  useEffect(() => {
    if (editVideoProperties) {
      setTitle(editVideoProperties?.title || '');
      if (editVideoProperties?.htmlDescription) {
        setDescription(editVideoProperties?.htmlDescription);
      } else if (editVideoProperties?.fullDescription) {
        const paragraph = `<p>${editVideoProperties?.fullDescription}</p>`;
        setDescription(paragraph);
      }
      setCoverImage(editVideoProperties?.videoImage || '');

      setFiled(filedFrom(editVideoProperties));
    }
  }, [editVideoProperties]);

  const onClose = () => {
    setEditVideo(null);
    setFile(null);
    setTitle('');
    setImageExtracts([]);
    setDescription('');
    setCoverImage('');
    setVideoProcessingProgress(0);
    setFramesExtractedCount([0, 0, 0, 0]);
    setVideoDurations([0]);
    setFiled({});
    setFileDims(null);
    setTouched(false);
  };
  const { requestClose, modalProps, discardDialog } = useCloseGuard(
    onClose,
    touched
  );

  async function publishQDNResource() {
    if (pressed.current) return;
    pressed.current = true;
    const clips = clipsToPublish(file ? [file] : []);
    setPreparing(true);
    try {
      if (!username) throw new Error(t('A name is required to publish'));
      if (!title) throw new Error(t('Please enter a title'));
      if (!coverImage) throw new Error(t('Please select cover image'));
      if (filed.category == null) throw new Error(t('Please select a category'));
      if (!editVideoProperties) return;
      if (!userAddress) throw new Error(t('Unable to locate user address'));

      // A new file's length is still being read (an old one may never have had it).
      if (file && videoDurations[0] === 0) {
        showError(t('Video duration is still loading'));
        return;
      }
      let errorMsg = '';
      let name = '';
      if (username) {
        name = username;
      }
      if (!name) {
        errorMsg = t(
          'Cannot publish without access to your name. Please authenticate.'
        );
      }

      if (editVideoProperties?.user !== username) {
        errorMsg = t("Cannot publish another user's resource");
      }

      if (errorMsg) {
        const notificationObj: AltertObject = {
          msg: errorMsg,
          alertType: 'error',
        };
        setNotification(notificationObj);
        return;
      }
      const listOfPublishes: any[] = [];

      const fullDescription = extractTextFromHTML(description);
      let fileExtension = 'mp4';
      const fileExtensionSplit = file?.name?.split('.');
      if (fileExtensionSplit && fileExtensionSplit?.length > 1) {
        fileExtension = fileExtensionSplit?.pop() || 'mp4';
      }

      const filename = title;
      const alphanumericString = processFilename(filename);

      // Every key of the listing stays (year, quality, watchNext, Subscreen's and unknown keys);
      // only the window's own fields change. id/user/created/updated are the editor's, not the listing's.
      /* eslint-disable @typescript-eslint/no-unused-vars */
      const {
        id: _id,
        user: _user,
        created: _c,
        updated: _u,
        ...base
      } = editVideoProperties;
      /* eslint-enable @typescript-eslint/no-unused-vars */
      let videoObject: any = {
        ...refiled(base, filed),
        title,
        htmlDescription: description,
        fullDescription,
        videoImage: coverImage,
        videoReference: base.videoReference,
        extracts: file ? imageExtracts : base.extracts,
        commentsId: base.commentsId,
        code: base.code,
        videoType: file?.type || base.videoType || 'video/mp4',
        filename: `${alphanumericString.trim()}.${fileExtension}`,
        fileSize: file?.size || base.fileSize || 0,
        duration: videoDurations[0] || base.duration || 0,
      };
      if (file) {
        // These described the old file. The new file's quality comes from its frame size.
        for (const key of [
          'quality',
          'videoWidth',
          'videoHeight',
          'width',
          'height',
          'resolution',
          'videoCodec',
        ])
          delete videoObject[key];
        if (fileDims) {
          const { qualityFromDimensions } = await import(
            '../../../qt/lib/subscreen/utils/media.ts'
          );
          const quality = qualityFromDimensions(
            fileDims.width,
            fileDims.height
          );
          if (quality) videoObject.quality = quality;
        }
        // So did its hover clip. The new one goes along when it is ready and there is room for it.
        delete videoObject.hoverClip;
        const hoverClip = (await clips).get(file);
        const extracts =
          hoverClip && (await framesBesideClip(imageExtracts).catch(() => null));
        if (extracts) {
          const withClip = { ...videoObject, extracts, hoverClip };
          if (documentSize(withClip) <= CLIP_DOCUMENT_BUDGET)
            videoObject = withClip;
        }
      }
      // A larger picture can leave no room for the clip it had.
      videoObject = fitClip(videoObject);
      // The window was closed meanwhile: nothing is sent.
      if (editing.current !== editVideoProperties) return;
      // The QDN description is plain text (the header and the first 150 characters).
      const metadescription = qdnDescription(
        `${headerCodes(videoObject)}code:${base.code ?? ''}`,
        fullDescription.slice(0, 150)
      );

      // Description is obtained from raw data
      const requestBodyJson: any = {
        action: 'PUBLISH_QDN_RESOURCE',
        name: username,
        service: 'DOCUMENT',
        data64: await objectToBase64(videoObject),
        title: title.slice(0, 50),
        description: metadescription,
        identifier: editVideoProperties.id,
        tag1: QTUBE_VIDEO_BASE,
        filename: `video_metadata.json`,
      };
      listOfPublishes.push(requestBodyJson);

      if (file && editVideoProperties.videoReference?.identifier) {
        const requestBodyVideo: any = {
          action: 'PUBLISH_QDN_RESOURCE',
          name: username,
          service: 'VIDEO',
          file,
          title: title.slice(0, 50),
          description: metadescription,
          identifier: editVideoProperties.videoReference?.identifier,
          tag1: QTUBE_VIDEO_BASE,
          filename: file.name,
        };
        listOfPublishes.push(requestBodyVideo);
      }

      await publishFromLibrary.publishMultipleResources(listOfPublishes);

      lists.updateNewResources([
        {
          data: videoObject,
          qortalMetadata: {
            identifier: editVideoProperties.id,
            service: 'DOCUMENT',
            name: username,
            size: 100,
            updated: Date.now(),
            metadata: {
              title: title.slice(0, 50),
              description: metadescription,
              tags: [QTUBE_VIDEO_BASE],
            },
            created: editVideoProperties?.created,
          },
        },
      ]);
      const notificationObj: AltertObject = {
        msg: t('Video updated'),
        alertType: 'success',
      };
      setNotification(notificationObj);

      onClose();
    } catch (error: any) {
      const isError = error instanceof Error;
      const message = isError ? error?.message : t('Failed to publish update');
      const notificationObj: AltertObject = {
        msg: message,
        alertType: 'error',
      };
      setNotification(notificationObj);
      throw new Error('Failed to publish update');
    } finally {
      pressed.current = false;
      setPreparing(false);
    }
  }

  const onFramesExtracted = async (imgs) => {
    try {
      const imagesExtracts: string[] = [];

      for (const img of imgs) {
        try {
          let compressedFile;
          const image = img;
          await new Promise<void>((resolve) => {
            new Compressor(image, {
              quality: 0.8,
              maxWidth: 750,
              mimeType: 'image/webp',
              success(result) {
                const file = new File([result], 'name', {
                  type: 'image/webp',
                });
                compressedFile = file;
                resolve();
              },
              error(error) {
                console.error(error);
              },
            });
          });
          if (!compressedFile) continue;
          const result = await toBase64(compressedFile);

          if (result && typeof result === 'string') {
            imagesExtracts.push(result);
          }
        } catch (error) {
          console.error(error);
        }
      }

      setImageExtracts(imagesExtracts);
    } catch (error) {
      console.error(error);
    }
  };
  return (
    <>
      <Modal
        open={!!editVideoProperties}
        {...modalProps}
        aria-labelledby="modal-title"
        aria-describedby="modal-description"
      >
        <ModalBody
          sx={[
            { maxHeight: '98vh', backgroundColor: 'background.paper' },
            editorSheetSx,
          ]}
        >
          <EditorHeader>
            <NewCrowdfundTitle id="modal-title">
              {t('Update Video properties')}
            </NewCrowdfundTitle>
            <EditorCloseButton onClick={requestClose} />
          </EditorHeader>
          <Box
            inert={preparing}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'inherit',
              opacity: preparing ? 0.6 : 1,
            }}
          >
            <Tooltip
              title={t('Cannot add files while videos are processing')}
              arrow
              disableHoverListener={
                videoProcessingProgress <= 0 || videoProcessingProgress >= 100
              }
              slotProps={{
                tooltip: {
                  sx: {
                    fontSize: fontSizeMedium,
                  },
                },
              }}
            >
              <Box
                {...getRootProps()}
                sx={{
                  border: '1px dashed gray',
                  padding: 2,
                  textAlign: 'center',
                  marginBottom: 2,
                  cursor: 'pointer',
                  opacity:
                    videoProcessingProgress > 0 && videoProcessingProgress < 100
                      ? 0.5
                      : 1,
                }}
              >
                <input
                  {...getInputProps()}
                  disabled={
                    videoProcessingProgress > 0 && videoProcessingProgress < 100
                  }
                />
                <Typography>
                  {t('Click to update video file - optional')}
                </Typography>
              </Box>
            </Tooltip>
            <Box sx={{ width: '100%', marginBottom: 2 }}>
              <Typography
                component="label"
                htmlFor="edit-video-categories"
                sx={{ display: 'block', marginBottom: 1 }}
              >
                {tr(GENRE_WORDS[filedKind(filed)].title)}
              </Typography>
              <GenreField
                id="edit-video-categories"
                value={filed}
                kinds
                inPlace
                required
                onChange={(next) => {
                  setFiled(next);
                  setTouched(true);
                }}
              />
            </Box>
            {(file || editVideoProperties?.videoReference) && (
              <FrameExtractor
                videoFile={file || undefined}
                fileReference={
                  file
                    ? undefined
                    : {
                        name: editVideoProperties?.videoReference?.name,
                        service: editVideoProperties?.videoReference?.service,
                        identifier:
                          editVideoProperties?.videoReference?.identifier,
                      }
                }
                onFramesExtracted={(imgs) => onFramesExtracted(imgs)}
                onFrameProgress={(frameIndex, frameCount) => {
                  setFramesExtractedCount((prev) => {
                    const newCount = [...prev];
                    newCount[frameIndex] = frameCount;
                    return newCount;
                  });
                }}
                videoDurations={videoDurations}
                setVideoDurations={setVideoDurations}
                index={0}
                shouldProcess={true}
              />
            )}
            <React.Fragment>
              {!coverImage ? (
                <ImageUploader
                  onPick={(img: string) => {
                    setCoverImage(img);
                    setTouched(true);
                  }}
                >
                  <AddCoverImageButton variant="contained">
                    {t('Add Cover Image')}
                    <AddLogoIcon
                      sx={{
                        height: '25px',
                        width: 'auto',
                      }}
                    ></AddLogoIcon>
                  </AddCoverImageButton>
                </ImageUploader>
              ) : (
                <LogoPreviewRow>
                  <CoverImagePreview src={coverImage} alt={tc('cover image', 'logo')} />
                  <TimesIcon
                    color={theme.palette.text.primary}
                    onClickFunc={() => {
                      setCoverImage('');
                      setTouched(true);
                    }}
                    height={'32'}
                    width={'32'}
                  ></TimesIcon>
                </LogoPreviewRow>
              )}
              <CustomInputField
                name="title"
                label={t('Title of video')}
                variant="filled"
                value={title}
                onChange={(e) => {
                  const value = e.target.value;
                  const formattedValue = value.replace(titleFormatter, '');
                  setTitle(formattedValue);
                  setTouched(true);
                }}
                inputProps={{ maxLength: 180 }}
                required
              />
              {/* Show filename when EditVideo opens or when file is updated */}
              <VideoFilenameDisplay
                filename={
                  file
                    ? file.name
                    : editVideoProperties?.filename || t('No file selected')
                }
                fileExtension={
                  file
                    ? file.name.includes('.')
                      ? ''
                      : `.${file.type.split('/')[1]}`
                    : ''
                }
              />
              {/* Show duration display when EditVideo opens or when file is updated */}
              <VideoDurationDisplay duration={videoDurations[0]} />
              <Typography
                sx={{
                  fontSize: '18px',
                }}
              >
                {t('Description of video')}
              </Typography>
              <TextEditor
                inlineContent={description}
                setInlineContent={(
                  value: string,
                  _delta: unknown,
                  source: string
                ) => {
                  setDescription(value);
                  // The editor also reports its own clean-up of the loaded text; only typing counts.
                  if (source === 'user') setTouched(true);
                }}
              />
            </React.Fragment>
          </Box>

          <CrowdfundActionButtonRow sx={editorFooterSx}>
            <CrowdfundActionButton
              onClick={() => {
                requestClose();
              }}
              variant="contained"
              color="error"
            >
              {t('Cancel')}
            </CrowdfundActionButton>
            <Box
              sx={{
                display: 'flex',
                gap: '20px',
                alignItems: 'center',
              }}
            >
              <CrowdfundActionButton
                variant="contained"
                onClick={() => {
                  publishQDNResource();
                }}
                disabled={
                  preparing || (!!file && videoProcessingProgress < 100)
                }
              >
                {preparing
                  ? t('Publishing…')
                  : !!file &&
                      videoProcessingProgress > 0 &&
                      videoProcessingProgress < 100
                    ? t('Video Processing {percent}%', {
                        percent: videoProcessingProgress,
                      })
                    : t('Publish')}
              </CrowdfundActionButton>
            </Box>
          </CrowdfundActionButtonRow>
        </ModalBody>
      </Modal>
      <DiscardChangesDialog
        {...discardDialog}
        message={t(
          'Your changes to this video have not been published and will be lost.'
        )}
      />
    </>
  );
};
