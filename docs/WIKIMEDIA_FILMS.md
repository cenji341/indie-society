# Wikimedia Commons Curated Film Imports

Date verified: **23 December 2026**

This record covers four independent short films imported from their original
Wikimedia Commons WebM files. **Travelling Light**, **The Day I Helped Save
the World** and **Breakfast at the Bodega** completed available license,
attribution, third-party-rights and visual-origin/AI checks and were approved
and published through the existing staff review/publication workflow on 23
December 2026. **Hands** remains an unpublished private curated draft awaiting
human review because significant soundtrack/credits and visual-origin evidence
is missing. Each record uses `source_type = curated_open_license` with
`owner_id NULL` — never fake filmmaker accounts or filmmaker submissions.
Verification findings and exact missing evidence are stored in Supabase
`curated_film_metadata` and reviewed by staff.

## Published film pages

- `/films/travelling-light` — Travelling Light (2017)
- `/films/the-day-i-helped-save-the-world` — The Day I Helped Save the World (2012)
- `/films/breakfast-at-the-bodega` — Breakfast at the Bodega (2022)
- `/films/hands` — returns 404 (unpublished draft; do not publish until missing evidence is resolved)

## Shared playback and artwork rules

- **Playback:** the complete film is streamed directly from the Wikimedia Commons-hosted WebM
  (the official Commons VP9 transcode of each original upload, loaded in the
  existing in-page `<video>` player). The films are not downloaded, re-uploaded,
  trimmed or modified by Indie Society.
- **Posters and stills:** real film frames were extracted from the original
  Wikimedia Commons WebM files at the timestamps recorded below, then cropped
  to 2:3 (posters, 600×900) or resized to 16:9 (stills, 1600×900) with
  .NET `System.Drawing` (high-quality bicubic resampling). **No generative AI
  or AI image tools were used for any poster, thumbnail or still.** Every
  asset is a derivative of the CC BY 3.0 film and carries the same attribution.
- **License verification:** all three Commons pages declare **Creative Commons
  Attribution 3.0 Unported (CC BY 3.0)** —
  https://creativecommons.org/licenses/by/3.0/ — which permits redistribution
  and public streaming (including commercial use) with appropriate credit, a
  link to the license and disclosure of modifications. The required attribution
  and modification notes are stored per record and displayed on the public
  film page.

## 1. Hands (2009)

- **Status:** **UNPUBLISHED — awaiting review / do not publish.**
  - Imported as a private curated draft (`id 517c9e2e-5b5f-42ef-b8ef-9797c1f4a427`).
  - The record has **no answered AI disclosure** and cannot be submitted,
    approved or published until the missing evidence below is supplied and
    verified by a human.
- **Official title:** Hands (original Vimeo title: `hands`)
- **Creator / credit:** Ramin Mazur (Commons author/artist and Vimeo channel
  `raminmazur`). The Commons page is the only available credit record; the film
  itself contains no on-screen credits or title cards, so the record lists
  Ramin Mazur as director/creator based on the source attribution.
- **Release date / runtime:** 6 November 2009; **5:10** (310.056 s; stored
  `runtime_minutes = 5`, `runtime_seconds = 310`).
- **Genre / metadata:** Experimental; country and language are recorded as
  "Not stated" because the source does not state them. Tagline/synopsis are
  based only on the source description ("my short experience in cinema") and
  the observed black-and-white imagery of hands, smoke and water.
- **Wikimedia Commons source:** https://commons.wikimedia.org/wiki/File:Hands_short_film.webm
  - Uploaded 3 August 2020 by Victorgrigas from Vimeo 7467573.
- **Original source:** https://vimeo.com/7467573 (Vimeo upload 6 November 2009).
  - On 23 December 2026 the original Vimeo video was not publicly accessible:
    Vimeo API v2 and oEmbed returned 404; the player config returned only an
    unavailable video id. Only the Wikimedia Commons copy and its 2020 license
    review record remain available.
- **License & attribution:** CC BY 3.0; attribution **Ramin Mazur**. Commons
  records a `VimeoReview` by YouTubeReviewBot on 6 August 2020. The Commons
  template explicitly notes the automated review checks only the posted
  license and that **human review is required** for derivative works,
  freedom-of-panorama and other copyright issues.
- **Third-party music / artwork / footage:** **Unresolved.** The WebM has an
  audio track (VP9/Opus per Commons), but no credits, music/sound attribution,
  cast/crew releases or third-party asset list exist on the Commons page or in
  the film. No evidence of the musical/sound sources was found.
- **Evidence of visual creation:** **Unresolved.** No production notes,
  storyboards, behind-the-scenes material or creator commentary were found
  beyond "my short experience in cinema". The frames show black-and-white
  close-ups of hands, a cigarette, smoke and water, but the creation method
  and crew/performers are not documented. A 2009 date alone is not treated as
  satisfying the visual-authorship/AI-use policy.
- **Poster / stills:** real frames from the original Commons WebM at 00:01
  (poster crop), 02:30 (still 1) and 04:00 (still 2). Recorded in
  `poster_source_url` / `still_sources` and in Supabase.
- **Playback source:** https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c9/Hands_short_film.webm/Hands_short_film.webm.240p.vp9.webm
  (official Wikimedia Commons 240p VP9 transcode of the 640×360 original; runtime verified as 310.05 s in app/admin preview).
- **Exact missing evidence before publication:**
  1. Creator/original-page evidence for the audio/music and sound rights (or
     confirmation that all audio was created by Ramin Mazur).
  2. Credits/crew/performer information or releases, and confirmation of any
     third-party footage/artwork.
  3. Documented evidence of how the visuals were created, sufficient for a
     human visual-authorship/AI-use review.
  4. Re-verification of the license at an accessible original source (CC BY is
     irrevocable if valid, but the original page is currently unavailable).

## 2. Travelling Light (2017)

- **Status:** **APPROVED & PUBLISHED** (23 December 2026) through the existing
  staff review/publication workflow using the project's real administrator.
  Available license, credits, third-party music/artwork and visual-origin
  checks passed; public page `/films/travelling-light` returns 200 with the
  in-page player and licensing/attribution section. Record ID:
  `7315cf9a-d468-4c2f-ae75-101f5da4f8cf`.
- **Official title:** Travelling Light (YouTube/Commons title: *Travelling
  Light - Stopmotion Film*)
- **Director / creator / credits:** Alok Utsav. End credits verified in the
  film: "a film by Alok Utsav"; "written, directed, animated and sound by Alok
  Utsav"; special-thanks list; closing card for Srishti School of Art, Design
  and Technology (2014). Stored credits: director and writer Alok Utsav;
  creator Alok Utsav.
- **Release year / runtime:** 2017 (YouTube publication 22 March 2017; the
  closing card and festival records date the student production to 2014);
  **6:28** (388.402 s; stored `runtime_minutes = 6`, `runtime_seconds = 388`).
- **Genre / metadata:** Animation (primary), Drama; India; no dialogue.
- **Wikimedia Commons source:** https://commons.wikimedia.org/wiki/File:Travelling_Light_-_Stopmotion_Film.webm
  - Uploaded 3 February 2018 by ComputerHotline from YouTube
    https://www.youtube.com/watch?v=ZO-0FnM_IuM.
- **Original source / creator page:**
  - https://www.youtube.com/watch?v=ZO-0FnM_IuM (still live on 23 December
    2026; title, author Alok Utsav, duration 388 s, and YouTube metadata
    displayed "Creative Commons Attribution license (reuse allowed)").
  - https://alokutsav.com/travelling-light (creator portfolio: director |
    cinematographer | editor, with production description).
- **License & attribution:** CC BY 3.0; attribution **Alok Utsav**. The Commons
  page records a **manual license review by Sjoerddebruin on 27 September
  2018** confirming the YouTube availability under the stated license.
  Attribution/license link/modification disclosure as recorded in the database.
- **Third-party music / artwork / footage:** No third-party music, footage or
  artwork credits appear. The end credit states sound was by Alok Utsav; the
  closing Srishti School logo/name is recorded as an excluded institutional
  mark in `license_exceptions`.
- **Evidence of visual creation / No AI:** Creator description (Commons,
  YouTube and portfolio) states a two-month stop-motion project at Srishti
  School of Art, Design and Technology, shot frame by frame at 24 fps over
  more than 20 days with about 13,000 still frames, covering scripting,
  storyboarding, production design, character design, camera rig, lighting
  and post-production. The film itself shows handmade miniature stop-motion
  sets and puppets. Production (2014–2017) predates modern generative video/AI
  imagery; no generative AI tools are credited or indicated. Traditional
  stop-motion miniature animation is permitted by the policy. The record sets
  `ai_visual_use = 'none'` with this evidence.
- **Poster / stills:** real frames from the original Commons WebM at 03:14
  (poster crop and still 1) and 05:25 (still 2); no generative AI.
- **Playback source:** https://upload.wikimedia.org/wikipedia/commons/transcoded/f/fe/Travelling_Light_-_Stopmotion_Film.webm/Travelling_Light_-_Stopmotion_Film.webm.480p.vp9.webm
  (official Wikimedia Commons 480p VP9 transcode of the 1920×1080 original; runtime verified as 388.42 s in app/admin preview).
- **End credits verified:** 06:00 title card; 06:06 "a film by Alok Utsav";
  06:08–06:16 special thanks; 06:18–06:22 "written, directed, animated and
  sound by Alok Utsav"; 06:24 Srishti School of Art, Design and Technology 2014
  card. Original credits retained in the embedded film.

## 3. The Day I Helped Save the World (2012)

- **Status:** **APPROVED & PUBLISHED** (23 December 2026) through the existing
  staff review/publication workflow using the project's real administrator.
  Available license, credits, third-party music/artwork and visual-origin
  checks passed; public page `/films/the-day-i-helped-save-the-world` returns
  200 with the in-page player and licensing/attribution section. Record ID:
  `a856e143-95f2-4c3c-ad80-ee7245602bb3`.
- **Official title:** The Day I Helped Save the World (Wikimedia Commons
  filename capitalises "The World": `The_Day_I_Helped_Save_The_World.webm`;
  Vimeo title has a double space: "The Day  I Helped Save The World")
- **Director / creator / credits:** Gary Mirabelle. End credits verified in
  the film: written, directed and produced by Gary Mirabelle; camera, lighting,
  model making, CG effects and music composed and performed all credited to
  Gary Mirabelle; "NON STOP STOP MOTION PRODUCTION". Stored credits: director,
  writer and producer Gary Mirabelle; creator Gary Mirabelle.
- **Release year / runtime:** 2012 (Vimeo upload 19 November 2012);
  **9:34** (574.216 s; stored `runtime_minutes = 10`, `runtime_seconds = 574`,
  displayed as 9m 34s).
- **Genre / metadata:** Animation (primary), Action, Science Fiction; United
  States; English. Synopsis based on the creator's Vimeo/Commons description
  and the NYLA International Film Festival past-films listing.
- **Wikimedia Commons source:** https://commons.wikimedia.org/wiki/File:The_Day_I_Helped_Save_The_World.webm
  - Uploaded 6 June 2021 by ComputerHotline from Vimeo 53899310.
- **Original source:** https://vimeo.com/53899310 (still public and embeddable
  on 23 December 2026; Vimeo API/oEmbed: author Gary Mirabelle, duration
  574 s, uploaded 19 November 2012).
- **License & attribution:** CC BY 3.0; attribution **Gary Mirabelle**. Commons
  records a `VimeoReview` license confirmation by YouTubeReviewBot on 6 June
  2021. Because the Commons bot checks only the posted license, a manual
  credits/description review was completed on 23 December 2026 before
  publication. Attribution/license link/modification disclosure as recorded
  in the database.
- **Third-party music / artwork / footage:** No third-party music, footage or
  artwork credits appear. Music is explicitly composed and performed by Gary
  Mirabelle; camera, lighting, model making and CG effects are also credited
  to him, and the creator description states the project took close to two
  years and he "worked entirely alone". Framed photo props appear inside the
  handmade miniature sets without separate third-party credits; noted in
  `license_exceptions` and evidence notes.
- **Evidence of visual creation / No AI:** Creator description states a
  stop-motion short at 24 fps with some CG effects. The film shows miniature
  puppets, sets and practical model work. Production (2012) predates modern
  generative AI imagery; no generative AI tools are listed or implied.
  Traditional stop-motion, model making, practical effects and conventional
  CG compositing are permitted by the policy. The record sets
  `ai_visual_use = 'none'` with this evidence.
- **Poster / stills:** real frames from the original Commons WebM at 05:00
  (poster crop), 04:30 (still 1) and 07:30 (still 2); no generative AI.
- **Playback source:** https://upload.wikimedia.org/wikipedia/commons/transcoded/b/bc/The_Day_I_Helped_Save_The_World.webm/The_Day_I_Helped_Save_The_World.webm.480p.vp9.webm
  (official Wikimedia Commons 480p VP9 transcode of the 1280×720 original; runtime verified as 574.22 s in app/admin preview).
- **End credits verified:** final credits at ~09:02–09:20 list written/directed/
  produced, camera, lighting, model making, CG effects and music all by Gary
  Mirabelle, plus "NON STOP STOP MOTION PRODUCTION". Original credits retained
  in the embedded film.

## 4. Breakfast at the Bodega (2022)

- **Status:** **APPROVED & PUBLISHED** (23 December 2026) through the existing
  staff review/publication workflow using the project's real administrator.
  License, attribution, credits and visual-origin/AI checks passed; public page
  `/films/breakfast-at-the-bodega` returns 200 with the in-page player and
  licensing/attribution section. Record ID:
  `8b33dd89-e87e-4bdc-938a-9610b66108d6`.
- **Official title:** Breakfast at the Bodega
- **Director / creator / credits:** Marina Elise Barham (credited on Commons
  and Vimeo as Marina Elise). Writers Cameron Strittmatter and Marina Elise
  Barham; producer Cameron Strittmatter; director of photography Jacob Wilson;
  editor Kevin Tadge; production designer Meg Venkatesh; VFX Jesse Threatt;
  composer Bradley Thomas Turner; cast Troy Tripicchio, Steven Alonte, Yasmine
  Al-Bustami, Mika Wurf, Kareem Rahma, Hannah Jane McMurray, Kendahl Landreth,
  Katherine Leidlein (full cast/crew listed on the Commons page).
- **Release year / runtime:** 2022 (Vimeo upload 23 October 2022); **14:24**
  (864.541 s; stored `runtime_minutes = 14`, `runtime_seconds = 864`).
- **Genre / metadata:** Drama (primary), Comedy; United States; English;
  tagline "A Brooklyn fairytale of sorts."
- **Wikimedia Commons source:** https://commons.wikimedia.org/wiki/File:Breakfast_at_the_Bodega.webm
  - Uploaded 30 July 2025 by Yeeno from Vimeo 763150738; selected as Wikimedia
    Commons Media of the Day in August 2025.
- **Original source / creator page:**
  - https://vimeo.com/763150738 (still live and embeddable on 23 December
    2026; Vimeo oEmbed/API: author Marina Elise, duration 864 s, uploaded 23
    October 2022; full cast/crew credits).
  - https://www.marinaelise.com/narrative (creator site embedding the film).
- **License & attribution:** **CC BY 3.0**; attribution **Marina Elise**.
  Commons records a **human LicenseReview by King of Hearts on 9 August 2025**
  confirming the Vimeo license. CC BY 3.0 permits redistribution and public
  streaming with credit, license link and modification disclosure.
- **Third-party music / artwork / footage:** No third-party songs, footage or
  artwork credits appear. The score is credited as original music by composer
  Bradley Thomas Turner; VFX by Jesse Threatt; no separate music publisher or
  stock-footage credit is listed. Brand/product packaging visible in the bodega
  set dressing is incidental and noted as excluded trademark material.
- **Evidence of visual creation / No AI:** Live-action short filmed in 4K in
  Brooklyn with named actors and crew (IFN: "Filmed with a camera, with actors
  and real locations"); directed by Marina Elise Barham, with conventional VFX
  by Jesse Threatt and an original score. Production dates 2021–2022; no
  generative AI tools or AI-generated visual content are listed or indicated.
  Traditional live-action cinematography and conventional VFX are permitted by
  the policy; `ai_visual_use = 'none'` recorded with this evidence.
- **Poster / stills:** real frames from the Commons film at 10:25 (poster crop
  and still 1) and 03:20 (still 2); extracted from the official 1080p Commons
  transcode of the 4K upload, cropped/resized; no generative AI.
- **Playback source:** https://upload.wikimedia.org/wikipedia/commons/transcoded/0/02/Breakfast_at_the_Bodega.webm/Breakfast_at_the_Bodega.webm.480p.vp9.webm
  (official Wikimedia Commons 480p VP9 transcode of the 4K original; runtime
  verified as 864.54 s in the published page).
- **End credits verified:** final credits at ~14:05 list Writers Cameron
  Strittmatter & Marina Elise, Dir. of Photography Jacob Wilson, Production
  Designer Meg Venkatesh, Editor Kevin Tadge, Assistant Editors Laura Lamp &
  Eowyn Innes, Visual Effects Jesse Threatt, Composer Bradley Thomas Turner;
  "fin" card at ~14:20. Original credits retained in the embedded film.

## Import implementation

- `scripts/data/curated-films.json` stores the verified film records (the
  Wikimedia Commons entries live alongside the earlier Blender films).
- `scripts/prepare-curated-films.mjs` (with `--dry-run` and `--only <key>`)
  uploads the real-frame posters/stills to private `submission-media` and
  prepares/updates private curated drafts via the audited
  `admin_save_curated_film` RPC (plus `admin_set_curated_ai_disclosure` when
  verified). It never creates filmmaker/admin accounts and never publishes.
  For an unverified record such as Hands, `ai_visual_use` is `null` and the
  script clears the disclosure so submission/approval/publication is blocked.
- Publication of verified records uses the existing staff workflow:
  submit for review → human approval (`moderate_film`) → explicit
  publication (`set_film_publication`) with private-to-public storage copies.
  Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega
  completed that workflow on 23 December 2026 and are live with public
  poster/still copies. Hands remains an unpublished draft and cannot be
  submitted while its AI disclosure is unanswered, pending the missing evidence
  listed above.

## Publication status

- **Imported:** Hands, Travelling Light, The Day I Helped Save the World,
  Breakfast at the Bodega.
- **Published:** Travelling Light (`/films/travelling-light`), The Day I
  Helped Save the World (`/films/the-day-i-helped-save-the-world`) and
  Breakfast at the Bodega (`/films/breakfast-at-the-bodega`).
- **Awaiting review / missing evidence:** Hands remains an unpublished private
  draft blocked on soundtrack/music rights, credits/performer releases,
  third-party asset confirmation and documented visual-creation evidence.

## Playback, layout and integration verification (23 December 2026)

- **Published film playback (Playwright Chromium, public pages):** Travelling
  Light (duration 388.423 s; played and advanced from 10s to ~12.95s; audio
  decoded; seeked to 378s), The Day I Helped Save the World (duration 574.222 s;
  played and advanced from 120s to ~123s; audio decoded; seeked to 542.5s) and
  Breakfast at the Bodega (duration 864.541 s; played and advanced from 120s to
  ~122.95s; audio decoded; seeked to 842s near the end credits) all stream from
  their official Wikimedia Commons WebM transcode URLs with original end-credit
  frames retained.
- **Hands playback (staff-only admin preview, still private):** original
  Commons 240p WebM loaded (duration 310.05 s), played with audio decoding and
  seeked to 308 s; it is not exposed publicly.
- **Public page content checks:** all three published film pages show the
  title, creator/director, runtime, synopsis, credits, Curated Open-Licensed
  Film and Human-Created Film badges, license name/link, required attribution
  and visual-authorship/AI notes; no horizontal overflow at 1440px or 390px.
- **Homepage integration:** at 1920px and 390px the existing film-first hero
  and rows populate with the newly published films (Recently Added, Short
  Films, Drama/Comedy/Animation films); all 30 poster images loaded; no
  horizontal overflow; Hands is absent from the homepage, catalogue, sitemap
  and returns 404.
- **Source/link checks:** all Commons file pages, CC BY 3.0 license URL,
  original YouTube/Vimeo evidence pages, creator pages and IFN/Bodega source
  pages returned HTTP 200 (the old breakfastatthebodega.com site is dead and is
  not linked); sitemap includes all three published film URLs and excludes
  Hands.
- **Poster/still provenance:** all nine images (three films × poster + two
  stills) are real frames from the original Commons WebM files, cropped and
  resized locally; no generative-AI artwork or thumbnails were created or
  used. Hands' private draft also has three real-frame assets.
