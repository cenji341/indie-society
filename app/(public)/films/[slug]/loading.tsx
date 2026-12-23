import { Skeleton } from "@/components/ui/misc";

export default function FilmDetailLoading() {
  return (
    <div>
      <div className="border-b border-border-subtle">
        <div className="container-page pb-12 pt-6">
          <Skeleton className="h-4 w-40" />
          <div className="mt-8 grid gap-8 sm:grid-cols-[190px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)] lg:items-end lg:gap-12">
            <Skeleton className="mx-auto aspect-[2/3] w-[168px] rounded-xs sm:mx-0 sm:w-full" />
            <div className="space-y-4">
              <Skeleton className="mx-auto h-3 w-48 sm:mx-0" />
              <Skeleton className="mx-auto h-14 w-full max-w-xl sm:mx-0" />
              <Skeleton className="mx-auto h-5 w-2/3 sm:mx-0" />
              <Skeleton className="mx-auto h-4 w-1/2 sm:mx-0" />
              <div className="flex justify-center gap-3 pt-3 sm:justify-start">
                <Skeleton className="h-12 w-40" />
                <Skeleton className="h-12 w-36" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="container-page grid gap-12 py-12 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-md" />
          <Skeleton className="h-56 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}
