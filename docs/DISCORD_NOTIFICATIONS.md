# Indie Society — Discord YouTube Upload Notifications

The `#youtube-uploads` channel in the Indie Society Discord server is notified automatically
through the MonitoRSS bot (free tier, 20-minute refresh interval).

## Feed URL

Use the Indie Society public Atom feed endpoint:

```
https://indiesociety.online/api/youtube-feed
```

The endpoint reads the official Indie Society YouTube channel's public uploads playlist through
the existing connected official-channel OAuth token and emits a YouTube-compatible Atom feed.
It exists because YouTube's own RSS endpoint (`https://www.youtube.com/feeds/videos.xml?...`)
intermittently returns HTTP 503 for this channel, which caused MonitoRSS feed requests to fail
and new uploads not to post automatically.

## Message template

```
🎬 **New on Indie Society!**

**{{title}}**
{{link}}
```

MonitoRSS uses double braces for placeholders in this feed configuration.

## Channel permissions

The MonitoRSS bot role needs only View Channel, Send Messages and Embed Links in
`#youtube-uploads`; members cannot send messages there.

## Verification

1. Open the MonitoRSS dashboard → Indie Society feed → confirm the feed URL above and that the
   status is healthy (green check).
2. Publish a new public video on the official channel and confirm MonitoRSS delivers it to
   `#youtube-uploads` within the refresh interval.
3. If YouTube's own RSS endpoint is healthy again, the endpoint can remain in use as the
   reliable primary feed; no paid service is required.
