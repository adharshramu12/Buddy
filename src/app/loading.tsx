import { Bone, HeaderSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className="shell space-y-4">
        <Bone className="h-32" />
        <Bone className="h-32" />
      </div>
    </div>
  );
}
