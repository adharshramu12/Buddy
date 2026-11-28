import clsx from "clsx";

export function Bone({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-xl bg-butter/60", className)} />;
}

export function CardSkeleton() {
  return (
    <div className="rounded-[1.6rem] border border-line/80 bg-[#fffef9] p-2.5">
      <Bone className="aspect-[4/5] rounded-[1.2rem]" />
      <div className="space-y-2 px-2 pb-2 pt-4">
        <Bone className="h-4 w-3/4" />
        <Bone className="h-3 w-1/2" />
        <Bone className="h-4 w-1/3" />
      </div>
    </div>
  );
}

export function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

export function HeaderSkeleton() {
  return (
    <div className="shell pb-10 pt-32 md:pt-40">
      <Bone className="mb-5 h-3 w-24" />
      <Bone className="h-14 w-2/3 max-w-xl" />
    </div>
  );
}
