"use client";

import { useEffect } from "react";
import { BeeIllustration } from "@/components/Logo";
import { Button, ButtonLink } from "@/components/ui";
import { reportClientError } from "@/lib/report-error";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportClientError(error, "error-boundary"), [error]);
  const digest = (error as { digest?: string } | null)?.digest;

  return (
    <div className="shell flex min-h-[75vh] flex-col items-center justify-center pt-24 text-center">
      <BeeIllustration className="w-28 rotate-12 text-ink/80" />
      <h1 className="display mt-8 text-5xl">Something went buzz.</h1>
      <p className="mt-4 max-w-sm text-ink-soft">
        We couldn&rsquo;t load this page. It&rsquo;s probably a hiccup with the connection. Your bag is safe.
      </p>
      <div className="mt-8 flex gap-3">
        <Button onClick={() => retry()}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Go home
        </ButtonLink>
      </div>
      {digest && <p className="mt-6 text-xs text-mute">Reference {digest}</p>}
    </div>
  );
}