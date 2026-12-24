import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import { isStaff } from "@/lib/permissions/roles";
import { getAuthorizationEvidence } from "@/lib/queries/series";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx || !isStaff(ctx.profile.role)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const evidence = await getAuthorizationEvidence(id);
  if (!evidence) return new NextResponse("Not found", { status: 404 });
  const { authorization: a, creator, events, uploads, publicationEvents, removalRequests } = evidence;
  const lines: string[] = [
    "# Indie Society — YouTube Distribution Authorization Evidence Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "Classification: PRIVATE — internal documentation / legitimate rights inquiry response",
    "Note: this report records the creator's representations and Indie Society's evidence of consent. It is not independent verification of third-party rights or legal advice. The distribution agreement is flagged for qualified legal review before third-party YouTube distribution.",
    "",
    "## Work and creator",
    `- Authorization ID: ${a.id}`,
    `- Work type: ${a.work_type}`,
    `- Work title at acceptance: ${a.work_title}`,
    `- Film ID: ${a.film_id ?? "—"}`,
    `- Episode ID: ${a.episode_id ?? "—"}`,
    `- Series ID: ${a.series_id ?? "—"}`,
    `- Authenticated account ID: ${a.user_id}`,
    `- Verified email at acceptance: ${a.accepted_email}`,
    `- Current profile: ${creator ? `${creator.display_name} (@${creator.username})` : "removed"}`,
    `- Current authorization status: ${a.status}`,
    `- Status last updated: ${a.status_updated_at}`,
    "",
    "## Acceptance evidence",
    `- Agreement version: ${a.agreement_version}`,
    "- Agreement title: Indie Society YouTube Distribution Agreement",
    `- Agreement SHA-256: ${a.agreement_sha256}`,
    `- UTC acceptance timestamp: ${a.accepted_at}`,
    `- Checkbox 1 (affirmative agreement acceptance): ${a.checkbox_1_accepted ? "YES" : "NO"}`,
    `- Checkbox 2 (rights confirmation): ${a.checkbox_2_accepted ? "YES" : "NO"}`,
    `- IP address evidence: ${a.ip_address ?? "not collected"}`,
    `- User-agent evidence: ${a.user_agent ?? "not collected"}`,
    "",
    "## Rights declarations at acceptance",
    "```json",
    JSON.stringify(a.rights_declarations, null, 2),
    "```",
    "",
    "## Exact agreement text at acceptance",
    "```text",
    a.agreement_text,
    "```",
    "",
    "## Authorization event history",
    ...(events.length === 0
      ? ["- No additional events recorded."]
      : events.map((event) => `- ${event.created_at} · ${event.event_type} · actor ${event.actor_role ?? "system"}${event.notes ? ` · ${event.notes}` : ""}`)),
    "",
    "## YouTube upload and publication history",
    ...(uploads.length === 0
      ? ["- No YouTube upload records."]
      : uploads.flatMap((upload) => [
          `- Upload ${upload.id} · method ${upload.upload_method} · status ${upload.status} · visibility ${upload.visibility} · video ${upload.video_id ?? "—"} · channel ${upload.channel_id ?? "—"}`,
          `  - title: ${upload.title}`,
          `  - rights review approved: ${upload.rights_approved_at ?? "not recorded"} (${upload.rights_approved_by ?? "not recorded"})`,
          `  - official channel verified: ${upload.channel_verified ? "YES" : "NO"} at ${upload.channel_verified_at ?? "—"} · YouTube privacy ${upload.youtube_privacy_status ?? "unknown"}`,
          `  - created ${upload.created_at}${upload.published_at ? ` · published ${upload.published_at}` : ""}${upload.unpublished_at ? ` · unpublished ${upload.unpublished_at}` : ""}`,
          ...(upload.upload_error ? [`  - last error: ${upload.upload_error}`] : []),
        ])),
    "",
    "## Publication event history",
    ...(publicationEvents.length === 0
      ? ["- No additional publication events."]
      : publicationEvents.map((event) => `- ${event.created_at} · ${event.event_type} · upload ${event.upload_id ?? "—"}`)),
    "",
    "## Dispute and removal request history",
    ...(removalRequests.length === 0
      ? ["- No removal or dispute requests recorded."]
      : removalRequests.map((request) => `- ${request.created_at} · ${request.work_title} · scope ${request.scope} · reason ${request.reason} · status ${request.status}${request.details ? ` · details: ${request.details}` : ""}${request.staff_notes ? ` · staff notes: ${request.staff_notes}` : ""}`)),
    "",
    "## Retention reminder",
    "Retain this evidence according to the Privacy Policy and documented authorization retention rules. Do not publish private email addresses, IP addresses or user-agent evidence publicly.",
    "",
  ];
  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="indie-society-authorization-${a.id}.md"`,
      "Cache-Control": "no-store",
    },
  });
}
