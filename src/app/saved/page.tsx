import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { SavedList } from "@/components/SavedList";

export const metadata: Metadata = { title: "Saved books", robots: { index: false } };

export default function SavedPage() {
  return (
    <>
      <PageHeader eyebrow="Saved" title="Books you're keeping an eye on." />
      <div className="shell pb-24">
        <SavedList />
      </div>
    </>
  );
}