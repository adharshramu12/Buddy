import { Bone } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="shell grid gap-12 pt-28 lg:grid-cols-[1.05fr_1fr] lg:gap-20" aria-busy="true" aria-label="Loading book">
      <Bone className="aspect-[4/5] rounded-[2.25rem] lg:aspect-auto lg:h-[70vh]" />
      <div className="space-y-5">
        <Bone className="h-3 w-24" />
        <Bone className="h-14 w-4/5" />
        <Bone className="h-5 w-1/3" />
        <Bone className="mt-8 h-64 rounded-[1.75rem]" />
      </div>
    </div>
  );
}
