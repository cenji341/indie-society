# Indie Society — YouTube Film Upload Quality Checklist

This checklist is mandatory for manual YouTube Studio uploads and applies alongside the
authorization, rights-review, ownership-verification and publication workflow in
`docs/PHASE_2_0_YOUTUBE.md`. It does not change the manual-first workflow or add paid services.

## Before downloading or uploading

- Confirm the specific film has current active YouTube distribution authorization evidence
  (current agreement version, both acceptances, all rights declarations) and is approved.
- Confirm there are no open removal/dispute requests, withdrawn/disputed/revoked authorizations
  or unresolved rights concerns affecting YouTube publication.
- Record the creator-approved source URL and the current official YouTube URL (if any).

## Obtain the highest-quality authorized file

1. Prefer the filmmaker's original video file when it is available and accessible.
2. Otherwise use the highest-quality file provided or approved by the filmmaker.
3. Otherwise download the creator-approved source video at the highest available resolution,
   frame rate and quality that the platform offers (do not accept a downloader's low default).
4. When video and audio are available separately at the best quality, download both and merge
   them correctly (stream copy preferred; avoid unnecessary re-encoding).
5. Do not upscale low-resolution sources or describe a source as 1080p/4K without verifying its
   actual container resolution.

## Verify the local file before upload

- Confirm it is the correct full film and an actual playable video file (not an error page or
  partial download).
- Check actual width/height, frame rate, duration, video codec/track and audio track.
- Check playback at the start, middle and near the end, and check audio/video synchronization.
- Run the reusable automated quality gate before upload (requires FFmpeg and yt-dlp):

  ```powershell
  node scripts/youtube-quality-gate.mjs `
    --file "C:\path\to\film.mp4" `
    --source-url "https://youtu.be/SOURCE_VIDEO_ID" `
    --orientation landscape
  ```

  The gate selects the highest available source stream, rejects resolution/frame-rate/aspect-ratio
  downgrades, missing audio, duration mismatches and corrupt/truncated files, and can also verify
  the processed YouTube playback resolution with `--playback-video-id OFFICIAL_VIDEO_ID`.
- Record the source resolution and file details. If the best authorized source is genuinely
  360p/720p only, keep the best available version and record the limitation; tell the operator
  what the filmmaker would need to provide for a better master.

## Upload and verify on YouTube

- Upload the verified file to the official Indie Society channel with the correct title,
  description, creator attribution, thumbnail, audience setting and other verified settings.
- Wait for YouTube processing (including HD/4K versions) to complete; do not assume a pending
  upload is low quality just because a higher quality is not yet available. 4K/1440p playback
  renditions can appear several minutes after `processingStatus` reports `succeeded`; keep
  checking until the expected resolution is actually offered.
- Check YouTube Data API `fileDetails`/`processingDetails` or Studio file details, and confirm
  the highest playback quality actually offered by YouTube on the public/official upload.
- Record the verified source resolution, uploaded file resolution and YouTube playback
  resolution in the admin YouTube dashboard (or via `record_youtube_upload_quality`). Manual
  publication is blocked until this quality record exists and the recorded playback resolution
  is not lower than the source.
- Check copyright checks/claims and other restrictions. Never file a false dispute or bypass a
  restriction; if an issue prevents normal release, leave the replacement unpublished and report it.
- Verify the finished public URL, title, description, credits, thumbnail and matching Indie
  Society film page official embed. For a replacement, keep the old upload public and the site
  working until the replacement is public and linked; then make the old duplicate unlisted
  (never delete it) and record the old and new URLs.
- If playback quality is still lower than expected, check whether YouTube is still processing
  before assuming the download/upload was low quality.

## Keep a record

Record per upload: authorized source URL, local file name, actual file resolution/frame
rate/duration/codec, highest verified YouTube playback resolution, processing status, checks
or claims, public YouTube URL and Indie Society page link. Record any unavoidable source
quality limitation.
