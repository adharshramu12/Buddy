import { BeeIllustration } from "@/components/Logo";
import { ButtonLink } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="shell flex min-h-[80vh] flex-col items-center justify-center pt-24 text-center">
      <BeeIllustration className="w-32 -rotate-12 text-ink/80" />
      <h1 className="display mt-8 text-6xl">This page flew off.</h1>
      <p className="mt-4 max-w-sm text-ink-soft">The book may have just been bought, or the link is wrong. Plenty more on the shelf.</p>
      <ButtonLink href="/explore" className="mt-8">
        Back to the shelf
      </ButtonLink>
    </div>
  );
}
