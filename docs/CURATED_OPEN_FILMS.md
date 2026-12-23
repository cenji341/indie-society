# Curated Open-Licensed Films — Import Record & Licensing

Date verified: **23 December 2026**
Status of all five records: **APPROVED & PUBLISHED** in the hosted catalogue. The owner's verified account `cenji` was granted administrator via `pnpm admin:grant`, and the owner published all five films through the existing staff review/publication workflow on 23 December 2026. No fake filmmaker/creator accounts were created; no original creator is represented as an Indie Society member; none of the films was claimed to be personally submitted to Indie Society.

The five curated films are approved and published records in the linked Supabase project (`npxhpftsogmnwakgfrkz`). They are visible on the public homepage, catalogue, sitemap and film URLs (`/films/sintel`, `/films/tears-of-steel`, `/films/big-buck-bunny`, `/films/spring`, `/films/elephants-dream`) with full licensing sections and the existing privacy-enhanced player. Each film went through the audited workflow (prepared draft → submitted for review → staff approval → publication); the publication steps below are retained as the exact record of that process. Default secret/service credentials remain server-only; no fake filmmaker or staff accounts exist.

## 1. Why these sources and how playback is provided

- Each film uses an **official, complete, embeddable YouTube upload from the verified Blender / Blender Studio channel**, linked from the official project website. Embedding is privacy-enhanced via `youtube-nocookie.com` in the existing approved in-page player; Indie Society does not download, re-upload, transcode, trim or hotlink high-bandwidth video files.
- No large media uploads or paid hosting/storage were purchased. For future self-hosting, the five HD masters would be several gigabytes and require paid storage/egress approval; that was deliberately avoided.
- Official runtime was cross-checked between the film's official page and YouTube metadata/oEmbed before import. Actual end-credit sequences were visually verified in the real browser (Windows browser MCP) by playing each film inside Indie Society's player and seeking to the relevant credit-roll timestamp; mobile 390px playback was checked in Chromium with no layout overflow.
- Posters and stills are real official film frames/stills sourced from the official Blender project websites (gallery/video pages), whose licensing notices cover project website content under the film's CC BY license (with logos/trademarks excluded). Because official poster files either contained excluded logos/trademarks or unrelated event logos (e.g. Mango EU event poster, Spring poster logo strip, Peach DVD poster logo, sponsor logos on Sintel poster), Indie Society did **not** use those files. Instead, **derived posters** were cropped/resized (2:3) from licensed film stills with no logos, and stills were resized for web. This modification is disclosed in each record and on the public licensing section; attribution is retained.
- No generative-AI imagery was used for any asset or placeholder. All visual assets are real film frames or original CSS/SVG artwork.
- Human review evidence: official production pages/credits document human teams, open-source tools and release dates before modern generative AI imagery; no generative AI tools are listed in the production pipelines. Traditional CGI/compositing/animation is permitted by the No AI-Generated Visuals policy. Each curated record stores `no_ai_visuals_confirmed = true`, policy version `2026-12-23.1`, and written evidence; moderation review shows the licensing/provenance card instead of filmmaker declarations.

## 2. Film-by-film record

### 1. Sintel (2010)
- **Actual runtime:** 14:48 (888 seconds; DB minutes = 15, exact seconds = 888)
- **Original creator / studio:** Director Colin Levy; writers/credits incl. Esther Wouda; producer Ton Roosendaal; **Blender Foundation — Durian Open Movie Project** (Blender Institute, Amsterdam)
- **Verified full-film source:** https://www.youtube.com/watch?v=eRsGyueVLvQ — official Blender channel (@BlenderOfficial), embeddable, duration 888s; linked from https://durian.blender.org/download/
- **License & official proof:** Creative Commons Attribution 3.0 Unported (CC BY 3.0) — https://creativecommons.org/licenses/by/3.0/ ; proof: https://durian.blender.org/sharing/ and https://durian.blender.org/about/
- **Required attribution:** Include the entire credits scroll when redistributing/screening/broadcasting; otherwise **© copyright Blender Foundation | durian.blender.org** (or www.sintel.org). Copyright notice stored accordingly.
- **Exceptions recorded:** logos on the site (Blender, Durian, Creative Commons) and trademarks; unrelated material such as magazine covers.
- **Artwork sources & permission:** Poster derived (2:3 crop/resize) from official gallery film still `https://durian.blender.org/wp-content/uploads/2010/06/02.d_comp_000411.jpg`; stills from `.../02.g_comp_000106.jpg` and `.../01a_comp_000197.jpg` (resized). Website project content is CC BY 3.0 per `/sharing/`; no logos; attribution as above. Official poster with sponsor logos was not used.
- **No AI compliance evidence:** Produced 2009–2010 by Blender Institute with Blender/open-source tools; human team, director/writer/artists/animator/composer listed on official about/credits; predates generative AI imagery; no generative AI tools listed; traditional CGI/animation permitted.
- **Playback test (2026-12-23):** Windows browser MCP inside admin preview: loaded, played with audio unmuted (volume 1), HTML5 duration 888.061s, controls visible; seeked to 14:32/14:48 and confirmed scrolling contributor credits; mobile 390px Chromium: played (readyState 4), no overflow. Film record ID: `38cc8086-7532-47f5-b3e4-c7856ff0dd32`.
- **Publication status:** **APPROVED & PUBLISHED** via the audited admin workflow (23 December 2026).
- **Remaining issues:** none on source/license/artwork/playback. Re-check official YouTube/Blender availability at production launch; if an official upload becomes unavailable, unpublish or replace with a verified official source.

### 2. Tears of Steel (2012)
- **Actual runtime:** 12:14 (734 seconds; DB minutes = 12, exact seconds = 734)
- **Original creator / studio:** Director & writer Ian Hubert; producer Ton Roosendaal; **Blender Foundation — Mango Open Movie Project** (Blender Institute, Amsterdam)
- **Verified full-film source:** https://www.youtube.com/watch?v=OHOpb2fS-cM — official Blender channel, embeddable, duration 734s; linked from https://mango.blender.org/
- **License & official proof:** CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/ ; proof: https://mango.blender.org/about/ and https://mango.blender.org/sharing/
- **Required attribution:** Keep the entire credit scroll when sharing/showing; otherwise **(CC) Blender Foundation | mango.blender.org**. Copyright notice stored accordingly.
- **Exceptions recorded:** logos on the site (Blender, Mango, Creative Commons), trademarks/sponsor logos; unrelated material such as magazine covers.
- **Artwork sources & permission:** Poster derived from official 4K-render gallery still `https://mango.blender.org/wp-content/gallery/4k-renders/01_thom_celia_bridge.jpg`; stills from that still and `03_captain_brain.jpg` (resized). Mango website project content is CC BY 3.0 per `/sharing/`; no logos. The EU Parliament event poster (`EU-poster.png`) contained event/organisation logos and was deliberately not used.
- **No AI compliance evidence:** Produced 2011–2012 by Blender Institute with Blender/open-source tools combining live-action Amsterdam footage with human-built CGI/VFX; human cast/crew listed on official about page; predates generative AI imagery; no generative AI tools listed; traditional VFX/CGI permitted.
- **Playback test (2026-12-23):** Windows browser MCP inside admin preview: loaded and played, audio unmuted (volume 1), duration 734.021s, controls visible; seeked to **10:01/12:14** and confirmed the credits roll (**“Music and Sound — JORAM LETWORY”**), and to 12:06–12:08 confirming final scene; mobile 390px Chromium: played (readyState 4), no overflow. Film record ID: `437b497a-3c60-4a39-82a0-b696838499fd`.
- **Publication status:** **APPROVED & PUBLISHED** via the audited admin workflow (23 December 2026).
- **Remaining issues:** none on source/license/artwork/playback. Re-check official YouTube/Blender availability at production launch; if an official upload becomes unavailable, unpublish or replace with a verified official source.

### 3. Big Buck Bunny (2008)
- **Actual runtime:** 9:57 (597 seconds; DB minutes = 10, exact seconds = 597)
- **Original creator / studio:** Director Sacha Goedegebure; producer Ton Roosendaal; **Blender Foundation — Peach Open Movie Project** (Blender Institute, Amsterdam)
- **Verified full-film source:** https://www.youtube.com/watch?v=YE7VzlLtp-4 — official Blender channel, embeddable, duration 597s; linked from https://peach.blender.org/download/
- **License & official proof:** CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/ ; proof: https://peach.blender.org/about/
- **Required attribution:** Include the entire credits roll when screening/broadcasting the entire film; for reuse of parts/artwork/screening parts attribute **(c) copyright 2008, Blender Foundation / www.bigbuckbunny.org**. Copyright notice stored accordingly.
- **Exceptions recorded:** website logos (Blender, Peach, Creative Commons) and trademarks; DVD cover/inlay and disc print; some DVD texture files have their own attribution. Official poster with Peach logo and DVD cover art were not used.
- **Artwork sources & permission:** Poster derived from official film frame `https://peach.blender.org/wp-content/uploads/bbb-splash.png`; stills from that frame and `bunny-bow.png` (resized). Website project content is CC BY 3.0 per `/about/`; no logos.
- **No AI compliance evidence:** Produced 2007–2008 by Blender Institute with Blender/open-source tools; human team/credits documented on official pages; predates generative AI imagery; no generative AI tools listed; traditional CGI/animation permitted.
- **Playback test (2026-12-23):** Windows browser MCP inside admin preview: loaded and played, audio unmuted (volume 1), duration 596.501s, controls visible; seeked to 9:30/9:57 and confirmed closing credit card (**“Big Buck Bunny has been realised with financial support from Digital Pioneers fund / Blender Foundation”**); mobile 390px Chromium: played (readyState 4), no overflow. Film record ID: `aecdd110-07e7-45b5-b000-bfb4507b6877`.
- **Publication status:** **APPROVED & PUBLISHED** via the audited admin workflow (23 December 2026).
- **Remaining issues:** none on source/license/artwork/playback. Re-check official YouTube/Blender availability at production launch; if an official upload becomes unavailable, unpublish or replace with a verified official source.

### 4. Spring (2019)
- **Actual runtime:** 7:44 (464 seconds; DB minutes = 8, exact seconds = 464)
- **Original creator / studio:** Written & directed by Andy Goralczyk; producer Francesco Siddi; **Blender Animation Studio (Blender Foundation)**
- **Verified full-film source:** https://www.youtube.com/watch?v=WhWc3b3KhnY — official Blender Studio channel (@BlenderStudio), embeddable, duration 464s; linked from https://studio.blender.org/projects/spring/
- **License & official proof:** Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/ ; proof: https://studio.blender.org/projects/spring/pages/about/
- **Required attribution / copyright notice:** **© Blender Foundation | cloud.blender.org/spring**
- **Exceptions recorded:** logos on the website (Blender, Spring, Creative Commons) and trademarks; unrelated material such as magazine covers. Official Spring poster (`Poster - 'Pillar'`) contains excluded Blender/Blender Cloud/Creative Commons logos and was deliberately not used.
- **Artwork sources & permission:** Poster derived from the official project page/OG film frame `https://studio.blender.org/files/public/thumbnail/ea/65/ea65feaacf95911f39844e2ea97e68b5_m.webp`; still 1 uses that frame resized; still 2 is one frame cropped from the official “Frames Selection” contact sheet (asset 889) in https://studio.blender.org/projects/spring/gallery/ and resized. Project website content is CC BY 4.0 per About/Licensing; no logos.
- **No AI compliance evidence:** Produced 2016–2019 by Blender Animation Studio using Blender 2.80, GIMP and Krita; official credits/production logs document human director/crew/artists/composer; predates modern generative AI imagery; no generative AI tools listed; traditional CGI/animation permitted.
- **Playback test (2026-12-23):** Windows browser MCP inside admin preview: loaded and played, audio unmuted (volume 1), duration 464.141s, controls visible; seeked to 7:28/7:44 and confirmed credits (**“Blender Cloud subscribers and Blender Developers Community”**, studio staff and thanks lists); mobile 390px Chromium: played (readyState 4), no overflow. Film record ID: `b28fee84-f6d4-476c-bc2c-12bb7033f818`.
- **Publication status:** **APPROVED & PUBLISHED** via the audited admin workflow (23 December 2026).
- **Remaining issues:** none on source/license/artwork/playback. Re-check official YouTube/Blender availability at production launch; if an official upload becomes unavailable, unpublish or replace with a verified official source.

### 5. Elephants Dream (2006)
- **Actual runtime:** 10:54 (654 seconds; DB minutes = 11, exact seconds = 654)
- **Original creator / studio:** Director Bassam Kurdali; producer Ton Roosendaal; **Blender Foundation / Netherlands Media Art Institute — Orange Open Movie Project**
- **Verified full-film source:** https://www.youtube.com/watch?v=TLkA0RELQ1g — official Blender channel, embeddable, duration 654s; linked from https://studio.blender.org/films/elephants-dream/
- **License & official proof:** Creative Commons Attribution 2.5 (CC BY 2.5) — https://creativecommons.org/licenses/by/2.5/ ; proof: https://orange.blender.org/blog/creative-commons-license-2/ , https://orange.blender.org/press/ , https://orange.blender.org/download/
- **Required attribution:** Include entire credits roll when screening/broadcasting the entire film; for parts of the film/reuse attribute **(c) copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org**. Copyright notice stored accordingly.
- **Exceptions recorded:** website logos (Blender, Orange, Creative Commons) and trademarks; DVD cover/inlay and DVD disc print; standalone soundtrack audio files on the website are under CC BY-NC-ND 2.5 (not used here; the film's own soundtrack is embedded as part of the film); some textures may have their own attribution. DVD cover art not used.
- **Artwork sources & permission:** Poster derived from official gallery still `https://orange.blender.org/wp-content/themes/orange/images/media/gallery/s2_bridge.jpg` (crop to 2:3 around characters); stills from that still and `s5_proog.jpg` (resized). Website content is CC BY 2.5 per the official license post; no logos/DVD cover.
- **No AI compliance evidence:** Produced 2005–2006 by Orange team/Blender Foundation with Netherlands Media Art Institute using Blender/open-source tools; human director, art director, lead artists, technical director, voice actors and composer documented in official press/credits; predates generative AI imagery; no generative AI tools listed; traditional CGI/animation permitted.
- **Playback test (2026-12-23):** Windows browser MCP inside admin preview: loaded and played, audio unmuted (volume 1), duration 654.381s, controls visible; seeked to 10:38/10:55 and confirmed scrolling contributor credits; mobile 390px Chromium: played (readyState 4), no overflow. Film record ID: `9859e254-b0c6-4d98-8a89-8cffaffa283a`.
- **Publication status:** **APPROVED & PUBLISHED** via the audited admin workflow (23 December 2026).
- **Remaining issues:** none on source/license/artwork/playback. Re-check official YouTube/Blender availability at production launch; if an official upload becomes unavailable, unpublish or replace with a verified official source.

## 3. What was implemented

### Database (migration `20261223110000_curated_open_films.sql`)
- `films.source_type` (`filmmaker_submission` default / `curated_open_license`), nullable `owner_id` with consistency constraint enforcing curated records have `owner_id NULL` and filmmaker submissions keep an owner. No fake filmmaker accounts.
- `curated_film_metadata` table (RLS): license, attribution, copyright, exceptions, modifications, original source/video source/evidence URLs, verification date, exact runtime, poster/still source and usage notes, No AI evidence, end-credit and playback verification notes. Public can read only when the parent film is approved + published; staff can review private drafts; writes only via audited server-side RPCs.
- `published_films` view updated to left-join owner + metadata: curated records expose `source_type`, null `filmmaker_id/username/role`, and `filmmaker_name = creator_name`.
- RPCs: `admin_save_curated_film` (admin or service-role preparation only; creates/updates private draft with validation; replaces credits/genres/media; audits `curated_created`/`curated_updated`/`curated_reopened`), `admin_submit_curated_film` (admin only; validates completeness and current No AI policy version; moves draft to `pending_review`; audits `curated_submitted`).
- Existing `moderate_film` and `set_film_publication` updated to skip fake-owner notifications for `owner_id NULL` records and to disallow `changes_requested` on curated records; approval/rejection/publication still go through existing human staff workflows and audit log.

### Admin UI
- `/admin/curated` lists curated records with status, creator, license, verification date and actions (currently all five Approved/Published).
- `/admin/curated/new` + `/admin/curated/[id]` provide the administrator-only import/editor form: film details, media uploads, credits, license/attribution/provenance, artwork usage notes, No AI evidence, verification date, plus a staff-only private playback/end-credits preview. Saving never publishes; submit-for-review is a separate action.
- `/admin/submissions/[id]` shows a Curated Open-Licensed Film licensing/provenance card for staff review; approvals/rejections and publication remain on the existing staff review page.
- `scripts/prepare-curated-films.mjs` (with `scripts/data/curated-films.json`) prepares/updates the five curated records from verified data and artwork uploads without publishing.

### Public film page
- Clearly labelled **Curated Open-Licensed Film** badge (plus No AI-Generated Visuals; Official Selection only if staff feature it).
- Creator credit uses original creator/studio; no fake filmmaker profile link; sidebar explains it is not a filmmaker submission and links original source + license.
- **Film credits & licensing** section lists original creator, studio, license + link, required attribution, copyright, original source, verified video source, evidence URL + date, exceptions, modifications/artwork notes, No AI evidence, end-credits/playback notes and review notes.
- Existing player/embed, watchlist, reports, stills, related films and SEO structured data (now adding `license`, `creator`, `productionCompany`, `creditText` for curated films) remain.

## 4. Owner/admin publication workflow (completed)

Publication is never bypassed in code. The owner's real account (`cenji`) was granted administrator (see `docs/ADMIN_SETUP.md`) and completed this workflow for all five films; the steps remain documented for future curated imports:

1. Sign in and open `/admin/curated`.
2. For each film: review **Edit curated record** (licensing fields, artwork previews, private playback/end-credit preview), correct anything needed, save.
3. Click **Submit for review**.
4. Open **Staff review & publication** (`/admin/submissions/[id]`), confirm the licensing/provenance card and visual-authorship/AI notes plus the Human-Created Film Policy disclosure, then record **Approve** (or Reject with reason; editing a rejected draft reopens it).
5. On the approved record, click **Publish** in the header. This copies the approved poster/stills from private `submission-media` to the public `film-posters`/`film-stills` buckets and publishes the film through the existing audited RPC.
6. Optionally set Featured placement (admin) on `/admin/submissions/[id]` or `/admin/films`; featured published films drive the homepage hero thumbnail stack; published films automatically populate the homepage rows and catalogue.
7. Verify `/films/<slug>` shows the Curated Open-Licensed Film badge, credits & licensing section and plays the complete film; then verify the homepage film-first hero/rows populate automatically.

All five films are now approved and published, so their `/films/<slug>` pages return 200 with full licensing sections and the film-first homepage renders real backdrops/posters/rows. Any newly prepared draft remains private and its public `/films/<slug>` returns 404 until the same steps are completed.


---

## Human-Created Film Policy (v2026-12-23.2) and four additional Commons imports

The strict No AI-Generated Visuals declaration has been replaced by the Human-Created Film Policy (see `docs/AI_VISUALS_POLICY.md`). Existing published curated records were migrated to `ai_visual_use = 'none'` under policy v2026-12-23.2; their license, attribution and artwork records are unchanged. Curated records now store available visual-authorship/AI notes (`visual_authorship_notes`, legacy `no_ai_evidence` kept in sync) rather than requiring exhaustive proof of zero AI involvement. Copyright/licensing verification is unchanged.

The following four Wikimedia Commons open-licensed imports were verified against their Commons file pages: **Hands** remains an unpublished private draft awaiting missing evidence; **Travelling Light**, **The Day I Helped Save the World** and **Breakfast at the Bodega** were approved and published through the existing staff review/publication workflow on 23 December 2026 (no fake filmmaker accounts).

### Hands (2009)
- **Record:** `hands` — film ID `517c9e2e-5b5f-42ef-b8ef-9797c1f4a427` — **draft / unpublished** (public `/films/hands` returns 404 until staff review/publication).
- **Runtime:** 5:10 (310 seconds; API duration 310.056s; runtime_minutes 5).
- **Creator/studio:** Ramin Mazur (independent short film).
- **Source:** original Vimeo https://vimeo.com/7467573 ; verified full upload on Wikimedia Commons https://commons.wikimedia.org/wiki/File:Hands_short_film.webm (official 240p VP9 WebM transcode of the 640×360 original, streamed directly in the app).
- **License & proof:** CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ ; Commons page records VimeoReview license review dated 2020-08-06.
- **Required attribution:** "Hands" by Ramin Mazur, via Vimeo and Wikimedia Commons, licensed under CC BY 3.0. Copyright notice: © 2009 Ramin Mazur.
- **Artwork:** poster and stills derived from frames of the CC BY 3.0 film (no logos or generated imagery); attribution to Ramin Mazur under CC BY 3.0.
- **Visual authorship / AI disclosure:** **UNRESOLVED — do not publish.** Available source information credits Ramin Mazur as author of this 2009 personal black-and-white short (hands, water, smoke), but there are no production notes, on-screen credits or creator commentary explaining how the visuals were made, and the WebM contains an audio track with no music/sound attribution. The draft's AI-disclosure field is left unanswered (`ai_visual_use = null`) so submission/approval/publication remains blocked until a human curator obtains process evidence and soundtrack/third-party rights information.
- **Copyright status:** CC BY 3.0 permits redistribution/streaming with attribution, but third-party music/audio, performer releases and derivative-work rights remain **unverified**. The original Vimeo source is no longer publicly accessible; Commons records only the automated VimeoReview dated 2020-08-06 (which checks the posted license only, not derivative works). Missing evidence: (1) audio/music rights or creator confirmation that all audio is original; (2) credits/crew/performer releases or third-party asset confirmation; (3) documented visual-creation process evidence for the visual-authorship/AI-use review.
- **Playback/credits:** no on-screen credits or title cards appear in the film (checked by frame sampling across 00:00–05:10); the full Commons WebM plays at 310.056s in the app/admin preview. No endorsement implied; see `docs/WIKIMEDIA_FILMS.md` for the full verification record.

### Travelling Light (2017)
- **Record:** `travelling-light` — film ID `7315cf9a-d468-4c2f-ae75-101f5da4f8cf` — **approved / published** (23 December 2026; public `/films/travelling-light` returns 200).
- **Runtime:** 6:28 (388 seconds; API duration 388.402s; runtime_minutes 6).
- **Creator/studio:** Alok Utsav / Srishti School of Art, Design and Technology.
- **Source:** original YouTube https://www.youtube.com/watch?v=ZO-0FnM_IuM ; verified full upload on Wikimedia Commons https://commons.wikimedia.org/wiki/File:Travelling_Light_-_Stopmotion_Film.webm (official 480p VP9 WebM transcode of the 1920×1080 original, streamed directly in the app).
- **License & proof:** CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ ; Commons page records LicenseReview dated 2018-09-27.
- **Required attribution:** "Travelling Light - Stopmotion Film" by Alok Utsav, via YouTube and Wikimedia Commons, licensed under CC BY 3.0. Copyright notice: © 2017 Alok Utsav.
- **Artwork:** poster cropped 2:3 from a film frame (miniature puppet carrying the red box); stills from frames of the CC BY 3.0 film; attribution to Alok Utsav under CC BY 3.0.
- **Visual authorship / AI disclosure:** Creator's description documents hand-made stop motion over more than two months: about 13,000 RAW frames shot over 20+ days, plus scripting, storyboarding, production/character design, camera rigs, lighting and post-production at Srishti School of Art, Design and Technology. End credits name Alok Utsav as writer, director, animator and sound. No generative AI tools documented; available information supports human-created stop motion. No exhaustive zero-AI provenance statement required. Stored `ai_visual_use = 'none'`.
- **Copyright status:** resolved for hosting/redistribution under CC BY 3.0 with attribution; no endorsement implied.
- **Playback/credits:** credits verified in source video frames: "a film by Alok Utsav" (~366s), special thanks, "written, directed, animated and sound by Alok Utsav" (~370–382s), Srishti School credit (~384s). Official Commons 480p WebM transcode played with audio and seeked to the credits in the published page (388.42s); full verification record in `docs/WIKIMEDIA_FILMS.md`. **Published 23 December 2026** through the staff workflow; public poster/still copies created.

### The Day I Helped Save the World (2012)
- **Record:** `the-day-i-helped-save-the-world` — film ID `a856e143-95f2-4c3c-ad80-ee7245602bb3` — **approved / published** (23 December 2026; public `/films/the-day-i-helped-save-the-world` returns 200).
- **Runtime:** 9:34 (574 seconds; API duration 574.216s; runtime_minutes 10).
- **Creator/studio:** Gary Mirabelle / Non Stop Stop Motion Production.
- **Source:** original Vimeo https://vimeo.com/53899310 ; verified full upload on Wikimedia Commons https://commons.wikimedia.org/wiki/File:The_Day_I_Helped_Save_The_World.webm (official 480p VP9 WebM transcode of the 1280×720 original, streamed directly in the app).
- **License & proof:** CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ ; Commons page records VimeoReview dated 2021-06-06.
- **Required attribution:** "The Day I Helped Save The World" by Gary Mirabelle, via Vimeo and Wikimedia Commons, licensed under CC BY 3.0. Copyright notice: © 2012 Gary Mirabelle.
- **Artwork:** poster cropped 2:3 from a film frame (puppet protagonist holding a small prop); stills from frames of the CC BY 3.0 film; attribution to Gary Mirabelle under CC BY 3.0.
- **Visual authorship / AI disclosure:** Creator's description: stop-motion at 24 fps with some CG effects, made over nearly two years working alone. End credits name Gary Mirabelle for writing, directing, producing, lighting, model making, CG effects, and composing/performing music, under Non Stop Stop Motion Production. Made in 2012 before modern generative AI imagery; conventional stop motion/CG documented, no generative AI tools listed, no evidence of AI-generated visual content. No exhaustive zero-AI provenance statement required. Stored `ai_visual_use = 'none'`.
- **Copyright status:** resolved for hosting/redistribution under CC BY 3.0 with attribution; no endorsement implied.
- **Playback/credits:** credits verified in source video frames: closing lawn scene, "Written, Directed and Produced Gary Mirabelle", lighting/model making/CG effects, "Music Composed and Performed Gary Mirabelle", "Non Stop Stop Motion Production" (~538–562s). Official Commons 480p WebM transcode played with audio and seeked to the credits in the published page (574.22s); full verification record in `docs/WIKIMEDIA_FILMS.md`. **Published 23 December 2026** through the staff workflow; public poster/still copies created.

### Breakfast at the Bodega (2022)
- **Record:** `breakfast-at-the-bodega` — film ID `8b33dd89-e87e-4bdc-938a-9610b66108d6` — **approved / published** (23 December 2026; public `/films/breakfast-at-the-bodega` returns 200).
- **Runtime:** 14:24 (864 seconds; API duration 864.541s; runtime_minutes 14).
- **Creator/studio:** Marina Elise Barham (credited as Marina Elise) / independent short film.
- **Source:** original Vimeo https://vimeo.com/763150738 ; verified full upload on Wikimedia Commons https://commons.wikimedia.org/wiki/File:Breakfast_at_the_Bodega.webm (official 480p VP9 WebM transcode of the 4K original, streamed directly in the app); creator page https://www.marinaelise.com/narrative embeds the film.
- **License & proof:** CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ ; Commons page records human LicenseReview by King of Hearts dated 2025-08-09. **Free-use status: yes, CC BY 3.0** (redistribution/streaming allowed with attribution, license link and modification disclosure). Attribution: Marina Elise (Marina Elise Barham).
- **Credits:** Director Marina Elise Barham; Writers Cameron Strittmatter & Marina Elise Barham; Producer Cameron Strittmatter; DP Jacob Wilson; Editor Kevin Tadge; Production Designer Meg Venkatesh; VFX Jesse Threatt; Composer Bradley Thomas Turner; cast listed in record (Troy Tripicchio, Steven Alonte, Yasmine Al-Bustami, Mika Wurf, Kareem Rahma, Hannah Jane McMurray, Kendahl Landreth, Katherine Leidlein).
- **Artwork:** poster and stills derived from real frames of the CC BY 3.0 film at 10:25 and 03:20 (no logos/generated imagery added); attribution to Marina Elise under CC BY 3.0.
- **Visual authorship / AI disclosure:** Live-action short filmed in 4K in Brooklyn with named actors and crew (IFN: filmed with a camera, actors and real locations); conventional VFX by Jesse Threatt and original score by Bradley Thomas Turner; production 2021–2022. No generative AI tools or AI-generated visual content listed or indicated; `ai_visual_use = 'none'`.
- **Third-party music/rights:** Original score credited to Bradley Thomas Turner; no third-party songs/footage/artwork credits; brand packaging in bodega set dressing is incidental/excluded. Copyright status: resolved for hosting/redistribution under CC BY 3.0 with attribution; no endorsement implied.
- **Playback/credits:** official Commons 480p WebM transcode played with audio and seeked to end credits in the published page (864.54s); end credits at ~14:05 list writers, DP, production designer, editor, assistant editors, VFX and composer. **Published 23 December 2026**; public poster/still copies created. Full record in `docs/WIKIMEDIA_FILMS.md`.

**Final status:** Travelling Light, The Day I Helped Save the World and Breakfast at the Bodega are **approved and published** with public `/films/<slug>` pages, players and licensing/attribution sections, and appear in the homepage discovery rows (Recently Added, Short Films, Drama/Comedy/Animation films). Hands remains an **unpublished private draft** (public `/films/hands` returns 404; absent from homepage/sitemap): its CC BY 3.0 declaration is recorded, but soundtrack/third-party rights, credits/releases and documented visual-creation evidence remain unresolved, so its AI disclosure is unanswered (`ai_visual_use = NULL`) and it cannot be submitted, approved or published until a human resolves those gaps (see `docs/WIKIMEDIA_FILMS.md`).
