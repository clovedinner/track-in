export default function DashboardLoading() {
  return (
    <main
      className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <span role="status" className="sr-only">
        Loading dashboard…
      </span>
      <div className="animate-pulse space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#121212] pb-6">
          <div className="space-y-3">
            <div className="h-3 w-36 bg-[#D4D4D4]" />
            <div className="h-10 w-72 bg-[#D4D4D4]" />
          </div>
          <div className="h-11 w-40 border-2 border-[#121212] bg-[#FFFFFF]" />
        </div>

        <div className="h-14 border-2 border-[#121212] bg-[#FFFFFF] shadow-[4px_4px_0_#121212]" />

        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              className="h-32 border-2 border-[#121212] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#121212]"
            >
              <div className="h-3 w-24 bg-[#E0E0E0]" />
              <div className="mt-5 h-9 w-32 bg-[#D4D4D4]" />
            </div>
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          {Array.from({ length: 2 }, (_, panelIndex) => (
            <div
              key={panelIndex}
              className="border-2 border-[#121212] bg-[#FFFFFF] shadow-[4px_4px_0_#121212]"
            >
              <div className="h-11 bg-[#121212]" />
              {Array.from({ length: 5 }, (_, rowIndex) => (
                <div key={rowIndex} className="flex items-center justify-between gap-4 border-t border-[#D4D4D4] px-4 py-3.5">
                  <div className="h-4 w-40 bg-[#E0E0E0]" />
                  <div className="h-4 w-24 bg-[#E0E0E0]" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
