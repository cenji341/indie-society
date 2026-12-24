-- Phase 2.0 agreement version 2 (2026-12-24.2): clarifies manual YouTube
-- Studio uploads as the launch default, automated API uploads behind staff
-- approval, official channel ownership verification, shared attribution and
-- removal workflow. Version 2026-12-24.1 remains preserved for existing records.
update public.distribution_agreement_versions
  set is_current = false
  where is_current and version <> '2026-12-24.2';

insert into public.distribution_agreement_versions
  (version, title, body_text, sha256, requires_legal_review, is_current, effective_at)
values (
  '2026-12-24.2',
  'Indie Society YouTube Distribution Agreement',
  $agreement$INDIE SOCIETY YOUTUBE DISTRIBUTION AGREEMENT
Version 2026-12-24.2 (effective 24 December 2026)
LEGAL REVIEW NOTICE: This agreement is a platform operational authorization record. It is flagged for review by a qualified attorney before Indie Society distributes third-party works on YouTube. It is not legal advice or a guarantee that the creator controls every third-party right in the work.

1. Parties and work. This agreement is between the creator ("you") and Indie Society ("Indie Society", "we", "us") for the specific film or series episode identified in the authorization record you accept (the "Work"). Each acceptance applies only to that Work and does not authorize any other film, episode, season or future work.

2. Non-exclusive license. You retain copyright and all ownership in the Work. You grant Indie Society a non-exclusive, worldwide, royalty-free license, for the duration of this agreement, to: (a) upload and host the Work on the official Indie Society YouTube channel, whether by manual upload through YouTube Studio or by automated upload through the YouTube Data API after staff approval; (b) reproduce the Work as necessary for authorized hosting, encoding and delivery; (c) stream, publicly display and publicly perform the Work; (d) distribute the Work through the official channel; (e) embed the official YouTube upload on Indie Society pages; and (f) use the Work's approved title, artwork, thumbnail, stills, synopsis and credits to present and identify the Work.

3. Limits. This license does not transfer ownership, is not exclusive, and does not grant rights to sell the Work, claim Content ID ownership, monetize the Work, create unrelated promotional edits, or sublicense the Work beyond what is necessary for the authorized YouTube distribution and Indie Society presentation. Nothing requires you to grant rights you do not control.

4. YouTube terms. YouTube's own terms, policies and Content ID processes apply to videos hosted on YouTube. Indie Society may upload the Work manually through YouTube Studio or through the YouTube Data API, and staff must review the Work's authorization and rights declarations before upload or publication. Indie Society verifies that an official upload belongs to its connected official channel before linking or publishing it on Indie Society. Indie Society will not represent that it owns the Work and will credit you and link to your Indie Society profile and approved public links in the YouTube description. YouTube may remove or restrict content under its policies; Indie Society will cooperate with reasonable removal requests as described below.

5. Your declarations. You confirm that you own or control the rights necessary to grant this permission, including music, footage, artwork, thumbnails, performances and other third-party material in the Work, or that you have obtained all required permissions and clearances. You are responsible for the accuracy of your declarations. Indie Society records your declarations as evidence of what you represented; it does not independently verify every third-party right.

6. Attribution and links. For both manual and automated uploads, Indie Society will include the Work title, creator/director credit, relevant principal credits, production company when provided, a link to your Indie Society profile, a link to the Work page on Indie Society, and any official website or public social profile you choose to provide. We will not invent links or credits. Mandatory creator credit will not be silently removed.

7. Duration, withdrawal and removal requests. This agreement begins when you accept it and continues until terminated under this section. You may request withdrawal or removal by using the removal request workflow in your Indie Society dashboard or by contacting the operator. For YouTube distribution, Indie Society will stop new uploads, hide the official embed where appropriate, and process the request in good faith, including making the official upload private, deleting it through the official channel, or recording removal after manual deletion where required by this agreement, YouTube policies or applicable law. Website distribution and YouTube distribution are separate: a YouTube removal request does not automatically require removal from the Indie Society website unless you request website removal or the law requires it. Indie Society may retain historical authorization, dispute and removal records as documented in its Privacy Policy and retention rules.

8. Disputes. If authorization is disputed or a removal request is open, Indie Society will block new YouTube uploads of the Work while the matter is reviewed. If a valid authorization ends, Indie Society will stop further distribution and handle existing publications in accordance with this agreement and applicable law. Nothing in this agreement prevents either party from exercising rights available under applicable law.

9. Evidence. When you accept this agreement, Indie Society records your authenticated account ID, account email at acceptance, the exact Work identity and title, the agreement version, exact agreement text, SHA-256 hash, UTC timestamp, your two affirmative acceptances, your rights declarations, and your IP address and user-agent string when collected. Indie Society also retains staff-only records of the upload method (manual through YouTube Studio or automated through the YouTube API), staff rights review, official channel ownership verification, publication and unpublishing actions, and removal or dispute events. This evidence is private to Indie Society staff and is used to document consent and respond to legitimate rights inquiries. See the Privacy Policy for retention and deletion information.

10. No guarantee. This agreement records consent and representations; it does not create a warranty by Indie Society that the Work is cleared for every jurisdiction or use, and it does not limit rights you or third parties may have under law. Both checkboxes must be accepted affirmatively; pre-checked boxes are not valid acceptance.$agreement$,
  'c5d206bb73371b848a47ef943808e581013e65152c9620893d7dacca5d9eea5d',
  true,
  true,
  '2026-12-24T00:00:00Z'
)
on conflict (version) do update
  set title = excluded.title,
      body_text = excluded.body_text,
      sha256 = excluded.sha256,
      requires_legal_review = excluded.requires_legal_review,
      is_current = true;
