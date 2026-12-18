export default function AdminLoading() {
  return (
    <main
      className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      <span role="status" className="sr-only">
        Loading workspace…
      </span>
      <div className="animate-pulse space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#121212] pb-6">
          <div className="space-y-3">
            <div className="h-3 w-32 bg-[#D4D4D4]" />
            <div className="h-9 w-64 bg-[#D4D4D4]" />
          </div>
          <div className="h-11 w-40 border-2 border-[#121212] bg-[#FFFFFF]" />
        </div>

        <div className="h-14 border-2 border-[#121212] bg-[#FFFFFF] shadow-[4px_4px_0_#121212]" />

        <div className="border-2 border-[#121212] bg-[#FFFFFF] shadow-[4px_4px_0_#121212]">
          <div className="h-11 bg-[#121212]" />
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 border-t border-[#D4D4D4] px-4 py-4">
              <div className="h-4 w-48 bg-[#E0E0E0]" />
              <div className="h-4 w-24 bg-[#E0E0E0]" />
              <div className="ml-auto h-4 w-20 bg-[#E0E0E0]" />
              <div className="h-4 w-28 bg-[#E0E0E0]" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
