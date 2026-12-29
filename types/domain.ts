import type { ModerationStatus, PublicationStatus } from "@/lib/permissions/status";
import type { Role } from "@/lib/permissions/roles";
import type { FeedbackCategory, FeedbackStatus } from "@/lib/validation/engagement";

export type { ModerationStatus, PublicationStatus, Role };

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  avatar_path: string | null;
  location: string | null;
  website_url: string | null;
  social_links: Record<string, string>;
  role: Role;
  email_notifications_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmailOutboxRow {
  id: string;
  user_id: string | null;
  notification_id: string | null;
  recipient_email: string;
  type: string;
  title: string;
  body: string;
  link_path: string | null;
  status: "queued" | "sending" | "sent" | "failed";
  attempts: number;
  max_attempts: number;
  next_attempt_at: string;
  locked_at: string | null;
  last_error: string | null;
  provider_message_id: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FilmmakerProfile {
  user_id: string;
  professional_name: string;
  biography: string;
  public_location: string | null;
  website_url: string | null;
  imdb_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Genre {
  id: string;
  name: string;
  slug: string;
  display_order: number;
}

export interface PublishedFilm {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  synopsis: string;
  release_year: number | null;
  runtime_minutes: number | null;
  country: string | null;
  language: string | null;
  production_company: string | null;
  release_info: string | null;
  poster_public_path: string | null;
  trailer_url: string | null;
  viewing_url: string | null;
  official_website_url: string | null;
  is_featured: boolean;
  featured_order: number | null;
  has_mature_content: boolean;
  has_graphic_violence: boolean;
  has_sensitive_subject: boolean;
  genre_slugs: string[];
  published_at: string | null;
  created_at: string;
  primary_genre_id: string | null;
  source_type: "filmmaker_submission" | "curated_open_license";
  filmmaker_id: string | null;
  filmmaker_username: string | null;
  filmmaker_name: string;
  filmmaker_avatar_path: string | null;
  filmmaker_role: Role | null;
  primary_genre_name: string | null;
  primary_genre_slug: string | null;
  credit_names?: string[];
  search_text?: string;
  /** Server-computed aggregate; average is null when rating_count is 0. */
  rating_average: number | null;
  rating_count: number;
}

export interface PlaybackProgress {
  user_id: string;
  film_id: string;
  position_seconds: number;
  duration_seconds: number;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface FeedbackSubmissionRow {
  id: string;
  user_id: string | null;
  category: FeedbackCategory;
  subject: string;
  message: string;
  reply_email: string | null;
  page_path: string | null;
  film_id: string | null;
  status: FeedbackStatus;
  resolution_notes: string | null;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccountDeletionRequestRow {
  id: string;
  user_id: string;
  reason: string | null;
  status: "pending" | "completed" | "declined";
  resolution_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CuratedFilmMetadata {
  film_id: string;
  creator_name: string;
  production_studio: string;
  license_name: string;
  license_url: string;
  required_attribution: string;
  copyright_notice: string;
  license_exceptions: string;
  modifications: string;
  original_source_url: string;
  video_source_url: string;
  video_source_label: string;
  evidence_url: string;
  evidence_notes: string;
  no_ai_evidence: string;
  visual_authorship_notes?: string | null;
  verified_on: string;
  runtime_seconds: number;
  poster_source_url: string;
  poster_usage_notes: string;
  still_sources: Array<{
    source_url?: string;
    usage_notes?: string;
    modification?: string;
    [key: string]: unknown;
  }>;
  end_credits_notes: string;
  playback_notes: string;
  created_at: string;
  updated_at: string;
}

export interface FilmRow {
  id: string;
  owner_id: string | null;
  youtube_authorization_required?: boolean;
  source_type: "filmmaker_submission" | "curated_open_license";
  slug: string | null;
  title: string;
  tagline: string | null;
  synopsis: string;
  release_year: number | null;
  runtime_minutes: number | null;
  country: string | null;
  language: string | null;
  primary_genre_id: string | null;
  production_company: string | null;
  release_info: string | null;
  poster_path: string | null;
  poster_public_path: string | null;
  trailer_url: string | null;
  viewing_url: string | null;
  official_website_url: string | null;
  is_original_work: boolean;
  has_artwork_permission: boolean;
  is_publicly_available: boolean;
  has_mature_content: boolean;
  has_graphic_violence: boolean;
  has_sensitive_subject: boolean;
  ai_visual_use: "none" | "minor_supporting" | "substantial" | null;
  ai_visual_use_explanation: string | null;
  ai_policy_version: string | null;
  ai_confirmed_at: string | null;
  /** Legacy pre-2026-12-23.2 columns, kept mirrored for compatibility. */
  no_ai_visuals_confirmed: boolean;
  no_ai_policy_version: string | null;
  no_ai_confirmed_at: string | null;
  filmmaker_note?: string | null;
  creative_process_notes: string | null;
  guidelines_accepted_at: string | null;
  moderation_status: ModerationStatus;
  publication_status: PublicationStatus;
  is_featured: boolean;
  featured_order: number | null;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  genre_slugs: string[];
}

export interface PublishedSeries {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  synopsis: string;
  description: string | null;
  release_year: number | null;
  country: string | null;
  language: string | null;
  production_company: string | null;
  release_info: string | null;
  poster_public_path: string | null;
  backdrop_public_path: string | null;
  trailer_url: string | null;
  official_website_url: string | null;
  is_featured: boolean;
  featured_order: number | null;
  genre_slugs: string[];
  published_at: string | null;
  created_at: string;
  primary_genre_id: string | null;
  filmmaker_id: string;
  filmmaker_username: string;
  filmmaker_name: string;
  filmmaker_display_name?: string;
  filmmaker_avatar_path: string | null;
  filmmaker_role: Role | null;
  filmmaker_social_links?: Record<string, string> | null;
  primary_genre_name: string | null;
  primary_genre_slug: string | null;
  season_count: number;
  episode_count: number;
  published_episode_count: number;
  search_text?: string;
  /** Server-computed aggregate for the series as a whole; null average when count is 0. */
  rating_average: number | null;
  rating_count: number;
}

export interface PublishedEpisode {
  id: string;
  series_id: string;
  season_id: string;
  episode_number: number;
  season_number: number;
  season_title: string | null;
  season_description: string | null;
  title: string;
  synopsis: string;
  runtime_minutes: number | null;
  release_date: string | null;
  thumbnail_public_path: string | null;
  viewing_url: string | null;
  ai_visual_use: "none" | "minor_supporting" | "substantial" | null;
  published_at: string | null;
  created_at: string;
  series_slug: string;
  series_title: string;
  series_synopsis: string;
  series_poster_public_path: string | null;
  series_backdrop_public_path: string | null;
  series_trailer_url: string | null;
  series_genre_slugs: string[];
  filmmaker_id: string;
  filmmaker_username: string;
  filmmaker_name: string;
  filmmaker_avatar_path: string | null;
  filmmaker_role: Role | null;
  filmmaker_social_links?: Record<string, string> | null;
  owner_id: string;
  primary_genre_name: string | null;
  primary_genre_slug: string | null;
}

export interface SeriesRow {
  id: string;
  owner_id: string;
  slug: string | null;
  title: string;
  tagline: string | null;
  synopsis: string;
  description: string | null;
  release_year: number | null;
  country: string | null;
  language: string | null;
  primary_genre_id: string | null;
  production_company: string | null;
  release_info: string | null;
  official_website_url: string | null;
  poster_path: string | null;
  poster_public_path: string | null;
  backdrop_path: string | null;
  backdrop_public_path: string | null;
  trailer_url: string | null;
  guidelines_accepted_at: string | null;
  moderation_status: ModerationStatus;
  publication_status: PublicationStatus;
  is_featured: boolean;
  featured_order: number | null;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  genre_slugs: string[];
}

export interface SeriesSeasonRow {
  id: string;
  series_id: string;
  season_number: number;
  title: string | null;
  description: string | null;
  artwork_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeriesEpisodeRow {
  id: string;
  series_id: string;
  season_id: string;
  episode_number: number;
  title: string;
  synopsis: string;
  runtime_minutes: number | null;
  release_date: string | null;
  thumbnail_path: string | null;
  thumbnail_public_path: string | null;
  viewing_url: string | null;
  rights_declarations: Record<string, unknown>;
  ai_visual_use: "none" | "minor_supporting" | "substantial" | null;
  ai_visual_use_explanation: string | null;
  ai_policy_version: string | null;
  ai_confirmed_at: string | null;
  moderation_status: ModerationStatus;
  publication_status: PublicationStatus;
  submitted_at: string | null;
  approved_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DistributionAuthorizationRow {
  id: string;
  user_id: string;
  accepted_email: string;
  work_type: "film" | "episode";
  film_id: string | null;
  episode_id: string | null;
  series_id: string | null;
  work_title: string;
  agreement_version: string;
  agreement_text: string;
  agreement_sha256: string;
  checkbox_1_accepted: boolean;
  checkbox_2_accepted: boolean;
  rights_declarations: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  accepted_at: string;
  status: "active" | "superseded" | "withdrawn" | "disputed" | "revoked";
  status_updated_at: string;
}

export interface DistributionRemovalRequestRow {
  id: string;
  requester_id: string;
  work_type: "film" | "episode";
  film_id: string | null;
  episode_id: string | null;
  series_id: string | null;
  work_title: string;
  scope: "youtube_only" | "website_only" | "both";
  reason: string;
  details: string | null;
  status: "open" | "under_review" | "approved" | "denied" | "completed";
  staff_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface YoutubeUploadRow {
  id: string;
  work_type: "film" | "episode";
  film_id: string | null;
  episode_id: string | null;
  series_id: string | null;
  owner_id: string | null;
  authorization_id: string | null;
  channel_id: string | null;
  title: string;
  description: string;
  description_generated_at: string | null;
  description_updated_by: string | null;
  source_url: string | null;
  status: string;
  visibility: string;
  upload_method: "manual" | "automatic";
  rights_approved_by: string | null;
  rights_approved_at: string | null;
  channel_verified: boolean;
  channel_verified_at: string | null;
  youtube_privacy_status: "private" | "unlisted" | "public" | null;
  last_verified_at: string | null;
  source_resolution?: string | null;
  uploaded_resolution?: string | null;
  verified_playback_resolution?: string | null;
  quality_metadata?: Record<string, unknown> | null;
  quality_recorded_by?: string | null;
  quality_recorded_at?: string | null;
  video_id: string | null;
  video_url: string | null;
  upload_error: string | null;
  attempts: number;
  locked_at: string | null;
  queued_by: string | null;
  uploaded_at: string | null;
  published_at: string | null;
  unpublished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebsiteOnlyExceptionRow {
  id: string;
  work_type: "film" | "series";
  film_id: string | null;
  series_id: string | null;
  internal_note: string;
  permission_reference: string | null;
  website_permission_documented: boolean;
  website_permission_details: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  removed_by: string | null;
  removed_at: string | null;
}

export interface WebsiteOnlyExceptionWithActors extends WebsiteOnlyExceptionRow {
  created_by_name: string | null;
  updated_by_name: string | null;
}

export interface FilmCredit {
  id: string;
  film_id: string;
  profile_id: string | null;
  person_name: string;
  credit_type: string;
  display_order: number;
  created_at: string;
}

export interface FilmMediaRow {
  id: string;
  film_id: string;
  storage_path: string;
  public_path: string | null;
  media_type: string;
  alt_text: string | null;
  display_order: number;
  created_at: string;
}

export interface FilmRevisionRow {
  id: string;
  film_id: string;
  proposed_data: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  submitted_by: string;
  ai_visual_use: "none" | "minor_supporting" | "substantial" | null;
  ai_visual_use_explanation: string | null;
  ai_policy_version: string | null;
  ai_confirmed_at: string | null;
  /** Whether the revision inherited the original approval's disclosure or confirmed a new one. */
  ai_disclosure_source?: "inherited" | "revision" | null;
  /** Legacy columns kept in sync for compatibility. */
  no_ai_visuals_confirmed: boolean;
  no_ai_policy_version: string | null;
  no_ai_confirmed_at: string | null;
  reviewer_feedback: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
}

export interface ModerationReviewRow {
  id: string;
  film_id: string;
  revision_id: string | null;
  moderator_id: string;
  decision: "approved" | "rejected" | "changes_requested";
  private_notes: string | null;
  filmmaker_feedback: string | null;
  violation_category: string | null;
  created_at: string;
}

export interface FilmFeedbackRow {
  id: string;
  film_id: string;
  revision_id: string | null;
  decision: "approved" | "rejected" | "changes_requested";
  filmmaker_feedback: string | null;
  violation_category: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  film_id: string | null;
  actor_id: string | null;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link_path: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface ReportRow {
  id: string;
  target_type: "film" | "filmmaker";
  target_id: string;
  reporter_id: string;
  reason: string;
  details: string | null;
  status: "open" | "under_review" | "resolved" | "dismissed";
  resolution_notes: string | null;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActionResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  redirectTo?: string;
  data?: Record<string, unknown>;
}
