import { FilmRowSkeleton } from "@/components/films/film-row";

export default function HomeLoading() {
  return (
    <div aria-busy="true" aria-label="Loading the homepage">
      <div className="mx-auto w-full max-w-[1600px] px-4 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        <div className="relative min-h-[510px] overflow-hidden rounded-md border border-border-subtle bg-surface/60 sm:min-h-[540px] lg:min-h-[580px]">
          <div className="absolute inset-0 animate-shimmer opacity-40" />
          <div className="relative flex min-h-[510px] flex-col justify-end p-5 sm:min-h-[540px] sm:p-8 lg:min-h-[580px] lg:p-10">
            <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_140px] xl:grid-cols-[minmax(0,1fr)_156px]">
              <div className="mx-auto w-full max-w-3xl space-y-4">
                <div className="mx-auto h-3 w-48 animate-shimmer rounded-xs bg-card" />
                <div className="mx-auto h-5 w-64 animate-shimmer rounded-xs bg-card" />
                <div className="mx-auto h-14 w-[86%] animate-shimmer rounded-xs bg-card" />
                <div className="mx-auto h-4 w-72 animate-shimmer rounded-xs bg-card" />
                <div className="mx-auto h-4 w-full max-w-xl animate-shimmer rounded-xs bg-card" />
                <div className="flex justify-center gap-3 pt-2">
                  <div className="h-11 w-36 animate-shimmer rounded-sm bg-card" />
                  <div className="h-11 w-28 animate-shimmer rounded-sm bg-card" />
                  <div className="h-11 w-36 animate-shimmer rounded-sm bg-card" />
                </div>
              </div>
              <div className="hidden flex-col gap-2 lg:flex">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="aspect-[16/9] w-full animate-shimmer rounded-sm bg-card" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-[1600px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_252px] lg:px-8 xl:grid-cols-[minmax(0,1fr)_292px]">
        <div className="min-w-0 space-y-9">
          <FilmRowSkeleton />
          <FilmRowSkeleton />
          <FilmRowSkeleton />
        </div>
        <aside aria-hidden="true" className="hidden space-y-4 lg:block">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="space-y-3 rounded-md border border-border-subtle bg-card p-4">
              <div className="h-5 w-36 animate-shimmer rounded-xs" />
              {Array.from({ length: 4 }).map((__, row) => (
                <div key={row} className="flex items-center gap-3">
                  <div className="h-[58px] w-10 animate-shimmer rounded-xs" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-4/5 animate-shimmer rounded-xs" />
                    <div className="h-3 w-2/3 animate-shimmer rounded-xs" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
