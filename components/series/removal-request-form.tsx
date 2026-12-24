"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Field, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { requestContentRemovalAction, type AuthorizationActionResult } from "@/lib/actions/authorization";

const initialState: AuthorizationActionResult = { ok: false };

export function RemovalRequestForm({
  works,
}: {
  works: Array<{ workType: "film" | "episode"; id: string; title: string; status: string }>;
}) {
  const [state, action, pending] = useActionState(requestContentRemovalAction, initialState);
  if (works.length === 0) return null;
  return (
    <form action={action} method="post" className="space-y-4">
      {state.error ? <Alert tone="error" className="text-xs">{state.error}</Alert> : null}
      {state.ok ? (
        <Alert tone="success" className="text-xs">
          Request recorded. While a YouTube withdrawal or dispute is open, new uploads are blocked and staff will review the request.
        </Alert>
      ) : null}
      <Field label="Work" htmlFor="removal-work">
        <NativeSelect id="removal-work" name="workSelect" required onChange={(e) => {
          const [type, id] = e.target.value.split(":");
          const form = e.currentTarget.form;
          if (!form) return;
          const wt = form.querySelector<HTMLInputElement>('input[name="workType"]');
          const fid = form.querySelector<HTMLInputElement>('input[name="filmId"]');
          const eid = form.querySelector<HTMLInputElement>('input[name="episodeId"]');
          if (wt) wt.value = type;
          if (fid) fid.value = type === "film" ? id : "";
          if (eid) eid.value = type === "episode" ? id : "";
        }}>
          {works.map((work) => (
            <option key={`${work.workType}:${work.id}`} value={`${work.workType}:${work.id}`}>
              {work.workType === "film" ? "Film" : "Episode"}: {work.title} ({work.status})
            </option>
          ))}
        </NativeSelect>
      </Field>
      <input type="hidden" name="workType" value={works[0].workType} />
      <input type="hidden" name="filmId" value={works[0].workType === "film" ? works[0].id : ""} />
      <input type="hidden" name="episodeId" value={works[0].workType === "episode" ? works[0].id : ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Scope" htmlFor="removal-scope">
          <NativeSelect id="removal-scope" name="scope" defaultValue="youtube_only">
            <option value="youtube_only">YouTube distribution only</option>
            <option value="website_only">Indie Society website only</option>
            <option value="both">YouTube distribution and Indie Society website</option>
          </NativeSelect>
        </Field>
        <Field label="Reason" htmlFor="removal-reason">
          <NativeSelect id="removal-reason" name="reason" defaultValue="withdrawal">
            <option value="withdrawal">Withdraw authorization</option>
            <option value="dispute">Dispute authorization</option>
            <option value="rights_claim">Rights claim</option>
            <option value="removal">Request removal</option>
            <option value="other">Other</option>
          </NativeSelect>
        </Field>
      </div>
      <Field label="Details" htmlFor="removal-details" hint="Optional · up to 4000 characters">
        <Textarea id="removal-details" name="details" rows={3} maxLength={4000} placeholder="Explain what you want removed or disputed and any relevant context." />
      </Field>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Submit removal / dispute request
      </Button>
    </form>
  );
}
