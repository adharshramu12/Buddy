"use client";

import clsx from "clsx";
import { getBrowserClient } from "@/lib/supabase/client";
import { PHOTO_BUCKET } from "@/lib/supabase/env";
import { compressPhoto } from "@/lib/photos";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/validation";
import { CameraIcon, CloseIcon } from "../Icons";

export interface SlotPhoto {
  preview: string;
  path: string | null; // set once the upload finished
  error?: string;
}
export type SlotPhotos = Partial<Record<PhotoSlot, SlotPhoto>>;

export const uploadedPhotos = (v: SlotPhotos) =>
  PHOTO_SLOTS.flatMap((s) => (v[s.key]?.path ? [{ slot: s.key, path: v[s.key]!.path! }] : []));
export const isUploading = (v: SlotPhotos) => Object.values(v).some((p) => p && !p.path && !p.error);

/**
 * One labelled spot per required angle, so every listing shows the same evidence:
 * covers, spine, page edges, the edition page, inner pages and any damage.
 */
export function PhotoSlots({ value, onChange, optionalFrom }: { value: SlotPhotos; onChange: (fn: (v: SlotPhotos) => SlotPhotos) => void; optionalFrom?: number }) {
  const set = (slot: PhotoSlot, p: SlotPhoto | undefined) => onChange((v) => ({ ...v, [slot]: p }));

  const upload = async (slot: PhotoSlot, file: File | undefined) => {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    set(slot, { preview, path: null });
    const fail = (error: string) => set(slot, { preview, path: null, error });
    const supabase = getBrowserClient();
    if (!supabase) return fail("Photo uploads aren't connected.");
    const { data } = await supabase.auth.getUser();
    if (!data.user) return fail("Please sign in again.");
    try {
      const { blob, ext, type } = await compressPhoto(file);
      const path = `${data.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: type, upsert: false, cacheControl: "31536000" });
      if (error) return fail("Upload failed. Tap to try again.");
      URL.revokeObjectURL(preview);
      set(slot, { preview: URL.createObjectURL(blob), path });
    } catch (e) {
      fail(e instanceof Error ? e.message : "Upload failed. Tap to try again.");
    }
  };

  const remove = async (slot: PhotoSlot) => {
    const p = value[slot];
    set(slot, undefined);
    if (p?.preview) URL.revokeObjectURL(p.preview);
    // Not attached to a listing yet, so storage lets the owner delete it.
    if (p?.path) await getBrowserClient()?.storage.from(PHOTO_BUCKET).remove([p.path]);
  };

  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {PHOTO_SLOTS.map((s, i) => {
        const p = value[s.key];
        return (
          <li key={s.key} className="min-w-0">
            <div className={clsx("relative aspect-[3/4] overflow-hidden rounded-2xl", p ? "bg-cream" : "dashed bg-white/60")}>
              {p ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.preview} alt={s.label} className={clsx("h-full w-full object-cover", !p.path && "opacity-50")} />
                  {!p.path && !p.error && (
                    <span className="absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full bg-white/60">
                      <span className="block h-full w-1/2 animate-pulse bg-honey" />
                    </span>
                  )}
                  {p.error && <span className="absolute inset-x-2 bottom-2 rounded-lg bg-rust/90 px-2 py-1 text-[0.65rem] leading-snug text-paper">{p.error}</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${s.label} photo`}
                    onClick={() => remove(s.key)}
                    className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/90"
                  >
                    <CloseIcon width={14} height={14} />
                  </button>
                </>
              ) : (
                <label className="grid h-full cursor-pointer place-items-center p-3 text-center text-xs text-ink-soft transition hover:bg-cream/50">
                  <span>
                    <CameraIcon className="mx-auto mb-2" />
                    <span className="block font-medium text-ink">{s.label}</span>
                    <span className="mt-1 block leading-snug text-mute">{s.hint}</span>
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => upload(s.key, e.target.files?.[0])}
                  />
                </label>
              )}
            </div>
            <p className="mt-1.5 truncate text-xs text-ink-soft">
              {i + 1}. {s.label}
              {optionalFrom !== undefined && i >= optionalFrom && <span className="text-mute"> (optional)</span>}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
