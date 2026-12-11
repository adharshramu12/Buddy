"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Catches errors that never reach a React error boundary (event handlers, promises, scripts). */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Cross-origin script errors arrive as "Script error." with no detail: nothing useful to send.
      if (!e.error && e.message === "Script error.") return;
      reportClientError(e.error ?? e.message, "window.error");
    };
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason, "unhandledrejection");
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onRejection);
    return () => {
      removeEventListener("error", onError);
      removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}