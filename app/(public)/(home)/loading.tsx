import { FilmRowSkeleton } from "@/components/films/film-row";

export default function HomeLoading() {
  return (
    <div aria-busy="true" aria-label="Loading the homepage">
      <div className="relative h-[470px] w-full overflow-hidden bg-surface/60 sm:h-[520px] lg:h-[min(62vh,600px)] lg:min-h-[540px]">
        <div className="absolute inset-0 animate-shimmer opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-background/20" />
        <div className="relative mx-auto flex h-full w-full max-w-[1800px] items-end px-4 pb-7 sm:px-6 sm:pb-9 lg:px-10 lg:pb-11">
          <div className="w-full max-w-[620px] space-y-4">
            <div className="h-3 w-48 animate-shimmer rounded-xs bg-card" />
            <div className="h-12 w-[85%] animate-shimmer rounded-xs bg-card" />
            <div className="h-4 w-64 animate-shimmer rounded-xs bg-card" />
            <div className="h-4 w-full max-w-lg animate-shimmer rounded-xs bg-card" />
            <div className="flex gap-2.5 pt-1">
              <div className="h-10 w-32 animate-shimmer rounded-sm bg-card" />
              <div className="h-10 w-28 animate-shimmer rounded-sm bg-card" />
              <div className="h-10 w-36 animate-shimmer rounded-sm bg-card" />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1800px] space-y-7 px-4 py-6 sm:px-6 lg:px-8">
        <FilmRowSkeleton />
        <FilmRowSkeleton />
        <FilmRowSkeleton />
      </div>
    </div>
  );
}
