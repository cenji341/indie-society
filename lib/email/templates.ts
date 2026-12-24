export interface NotificationEmailSnapshot {
  id?: string;
  type: string;
  title: string;
  body: string;
  link_path: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  actionUrl: string;
}

export const EMAIL_EVENT_LABELS: Record<string, string> = {
  submission_received: "Submission received",
  changes_requested: "Changes requested",
  submission_approved: "Submission approved",
  submission_rejected: "Submission decision",
  film_published: "Film published",
  film_unpublished: "Film unpublished",
  revision_approved: "Revision approved",
  revision_rejected: "Revision decision",
  report_updated: "Report update",
  role_changed: "Account role updated",
  staff_new_submission: "New film submission",
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeSiteUrl(siteUrl: string): string {
  const trimmed = siteUrl.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : "http://localhost:3000";
}

function safeLinkPath(linkPath: string | null | undefined): string {
  if (typeof linkPath !== "string") return "/dashboard/notifications";
  if (!/^\/(?!\/)[^\s\\]*$/.test(linkPath)) return "/dashboard/notifications";
  return linkPath;
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/**
 * Builds the branded transactional email for an in-app notification snapshot.
 * Uses only title/body/link from the notification — never private moderation
 * notes, credentials or other internal fields.
 */
export function buildNotificationEmail({
  notification,
  siteUrl,
}: {
  notification: NotificationEmailSnapshot;
  siteUrl: string;
}): RenderedEmail {
  const base = normalizeSiteUrl(siteUrl);
  const actionPath = safeLinkPath(notification.link_path);
  const actionUrl = `${base}${actionPath}`;
  const notificationsUrl = `${base}/dashboard/notifications`;
  const settingsUrl = `${base}/dashboard/settings`;
  const title = truncate(notification.title.trim() || "Indie Society update", 160);
  const body = truncate(notification.body.trim() || "You have a new update on Indie Society.", 1800);
  const label = EMAIL_EVENT_LABELS[notification.type] ?? "Indie Society update";
  const subject = truncate(`Indie Society · ${title}`, 180);
  const intro = escapeHtml(notification.type === "role_changed" ? label : "From the Society");
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body).replace(/\r?\n/g, "<br />");
  const safeActionUrl = escapeHtml(actionUrl);
  const safeNotificationsUrl = escapeHtml(notificationsUrl);
  const safeSettingsUrl = escapeHtml(settingsUrl);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#0E0E0D;color:#F2EFE9;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeTitle} — ${safeBody}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0E0E0D;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#181816;border:1px solid #2E2C27;border-radius:8px;">
            <tr>
              <td style="padding:28px 32px 18px 32px;border-bottom:1px solid #2E2C27;">
                <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.1;color:#F2EFE9;letter-spacing:-0.02em;">
                  Indie <span style="font-style:italic;">Society</span>
                </div>
                <div style="margin-top:8px;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#8F8C84;">
                  ${intro}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px 8px 32px;">
                <div style="width:36px;height:3px;background:#D4AF37;border-radius:2px;margin-bottom:18px;"></div>
                <h1 style="margin:0 0 16px 0;font-family:Georgia,'Times New Roman',serif;font-weight:500;font-size:28px;line-height:1.2;color:#F2EFE9;">
                  ${safeTitle}
                </h1>
                <p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:#F2EFE9;">${safeBody}</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px 0;">
                  <tr>
                    <td style="border-radius:4px;background:#D4AF37;">
                      <a href="${safeActionUrl}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:600;color:#0E0E0D;text-decoration:none;border-radius:4px;">
                        View in your dashboard
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px 0;font-size:12px;line-height:1.6;color:#8F8C84;">
                  Or open this link: <a href="${safeActionUrl}" style="color:#C9A44C;word-break:break-all;">${safeActionUrl}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px 28px 32px;border-top:1px solid #2E2C27;font-size:12px;line-height:1.6;color:#8F8C84;">
                <p style="margin:0 0 8px 0;">
                  You received this email because email notifications are enabled for your Indie Society account.
                </p>
                <p style="margin:0;">
                  <a href="${safeNotificationsUrl}" style="color:#C9A44C;">Notifications</a>
                  &nbsp;·&nbsp;
                  <a href="${safeSettingsUrl}" style="color:#C9A44C;">Email preferences</a>
                </p>
                <p style="margin:14px 0 0 0;color:#8F8C84;">
                  Indie Society welcomes films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "INDIE SOCIETY",
    label,
    "",
    title,
    "",
    body,
    "",
    "View in your dashboard:",
    actionUrl,
    "",
    "—",
    "You received this email because email notifications are enabled for your Indie Society account.",
    `Manage email preferences: ${settingsUrl}`,
    `Notifications: ${notificationsUrl}`,
    "",
    "Indie Society welcomes films that use AI as a minor supporting tool, but we do not accept films where AI-generated visuals make up a substantial part of the creative work.",
  ].join("\n");

  return { subject, html, text, actionUrl };
}
