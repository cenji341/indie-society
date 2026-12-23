import type { Instrumentation } from "next";
import { logServerEvent } from "@/lib/observability/logger";

/**
 * Lightweight production error monitoring: records server errors as redacted
 * structured JSON log lines (collected by the hosting provider's runtime logs).
 * No third-party monitoring account, no stack traces or request headers logged.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const message = error instanceof Error ? error.message : String(error);
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest?: unknown }).digest)
      : null;
  logServerEvent("error", "server_request_error", {
    message,
    digest,
    path: request.path.split("?")[0]?.slice(0, 300) ?? null,
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
    routerKind: context.routerKind,
    renderSource: context.renderSource,
  });
};
