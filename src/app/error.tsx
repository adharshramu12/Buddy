"use client";

import { useEffect } from "react";
import { BeeIllustration } from "@/components/Logo";
import { Button, ButtonLink } from "@/components/ui";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="shell flex min-h-[75vh] flex-col items-center justify-center pt-24 text-center">
      <BeeIllustration className="w-28 rotate-12 text-ink/80" />
      <h1 className="display mt-8 text-5xl">Something went buzz.</h1>
      <p className="mt-4 max-w-sm text-ink-soft">
        We couldn&rsquo;t load this page. It&rsquo;s probably a hiccup with the connection. Your bag is safe.
      </p>
      <div className="mt-8 flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Go home
        </ButtonLink>
      </div>
      {error.digest && <p className="mt-6 text-xs text-mute">Reference {error.digest}</p>}
    </div>
  );
}
