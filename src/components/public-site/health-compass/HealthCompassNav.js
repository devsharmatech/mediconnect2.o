"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Compass, ChevronLeft, ChevronRight } from "lucide-react";

export default function HealthCompassNav({
  categories = [],
  topics = [],
  activeCategorySlug = "",
  activeTopicSlug = "",
  initialQuery = "",
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const catScrollRef = useRef(null);
  const topicScrollRef = useRef(null);

  const handleSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      router.push("/health-compass");
      return;
    }
    router.push(`/health-compass?q=${encodeURIComponent(q)}`);
  };

  const scrollContainer = (ref, delta) => {
    if (ref.current) {
      ref.current.scrollBy({ left: delta, behavior: "smooth" });
    }
  };

  return (
    <div className="bg-white border-b border-[#DCE6EB]">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3.5 space-y-3">
        {/* Layer A: Scrollable Categories + Search */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="relative flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => scrollContainer(catScrollRef, -220)}
              aria-label="Scroll categories left"
              className="hidden sm:flex shrink-0 w-7 h-7 rounded border border-[#DCE6EB] bg-white items-center justify-center text-[#0B3A5B] hover:border-[#0067A1] hover:text-[#0067A1] transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div
              ref={catScrollRef}
              className="flex items-center gap-2 overflow-x-auto scroll-smooth min-w-0 flex-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
            >
              <Link
                href="/health-compass"
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold border transition whitespace-nowrap ${
                  !activeCategorySlug
                    ? "bg-[#0067A1] text-white border-[#0067A1]"
                    : "bg-[#F7FAFC] text-[#0B3A5B] border-[#DCE6EB] hover:border-[#0067A1]"
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                All Health Topics
              </Link>

              {categories.map((cat) => {
                const isActive = activeCategorySlug === cat.slug;
                return (
                  <Link
                    key={cat.id || cat.slug}
                    href={`/health-compass/${cat.slug}`}
                    className={`shrink-0 px-3.5 py-1.5 rounded-md text-xs font-semibold border transition whitespace-nowrap ${
                      isActive
                        ? "bg-[#0067A1] text-white border-[#0067A1]"
                        : "bg-white text-[#0B3A5B] border-[#DCE6EB] hover:bg-[#F7FAFC] hover:border-[#0067A1]"
                    }`}
                  >
                    {cat.label || cat.name}
                  </Link>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollContainer(catScrollRef, 220)}
              aria-label="Scroll categories right"
              className="hidden sm:flex shrink-0 w-7 h-7 rounded border border-[#DCE6EB] bg-white items-center justify-center text-[#0B3A5B] hover:border-[#0067A1] hover:text-[#0067A1] transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={handleSearch}
            className="relative w-full md:w-64 lg:w-72 shrink-0"
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symptoms, conditions..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#DCE6EB] rounded bg-[#F7FAFC] focus:bg-white focus:outline-none focus:border-[#0067A1]"
            />
          </form>
        </div>

        {/* Layer B: Scrollable Topic Chips */}
        {topics.length > 0 && (
          <div className="flex items-center gap-1.5 pt-2.5 border-t border-slate-100 min-w-0">
            <span className="text-xs font-semibold text-[#607580] shrink-0 mr-1">
              Topics:
            </span>

            <button
              type="button"
              onClick={() => scrollContainer(topicScrollRef, -200)}
              aria-label="Scroll topics left"
              className="hidden sm:flex shrink-0 w-6 h-6 rounded border border-[#DCE6EB] bg-white items-center justify-center text-[#0B3A5B] hover:border-[#0067A1] hover:text-[#0067A1] transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div
              ref={topicScrollRef}
              className="flex items-center gap-2 overflow-x-auto scroll-smooth min-w-0 flex-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
            >
              {topics.map((topic) => {
                const isActive = activeTopicSlug === topic.slug;
                const targetHref = activeCategorySlug
                  ? `/health-compass/${activeCategorySlug}?topic=${topic.slug}`
                  : `/health-compass?topic=${topic.slug}`;
                return (
                  <Link
                    key={topic.id || topic.slug}
                    href={targetHref}
                    className={`shrink-0 px-3 py-1 rounded-md text-xs font-medium border transition whitespace-nowrap ${
                      isActive
                        ? "bg-[#059669] text-white border-[#059669]"
                        : "bg-[#F7FAFC] text-[#0B3A5B] border-[#DCE6EB] hover:bg-white hover:border-[#0067A1]"
                    }`}
                  >
                    {topic.label || topic.name}
                  </Link>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollContainer(topicScrollRef, 200)}
              aria-label="Scroll topics right"
              className="hidden sm:flex shrink-0 w-6 h-6 rounded border border-[#DCE6EB] bg-white items-center justify-center text-[#0B3A5B] hover:border-[#0067A1] hover:text-[#0067A1] transition"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
