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
