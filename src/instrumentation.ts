import type { Instrumentation } from "next";

export function register() {
  // Hook for tracing/error SDKs (e.g. Sentry, OpenTelemetry) once an account exists.
}

/** Every server-side render/action/route error lands here as one structured log line. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      event: "request_error",
      service: "bookbee-web",
      message: e.message,
      digest: e.digest,
      method: request.method,
      path: request.path,
      routePath: context.routePath,
      routeType: context.routeType,
      stack: e.stack?.split("\n").slice(0, 6).join("\n"),
    }),
  );
};
