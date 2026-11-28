import { Bone, GridSkeleton, HeaderSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading books">
      <HeaderSkeleton />
      <div className="shell">
        <Bone className="h-14 rounded-full" />
        <div className="mt-5 flex gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Bone key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="mt-12">
          <GridSkeleton />
        </div>
      </div>
    </div>
  );
}
