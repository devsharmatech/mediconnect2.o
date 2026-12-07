"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, Pagination } from "swiper/modules";
import {
  FaChevronLeft,
  FaChevronRight,
  FaClock,
  FaArrowRight,
  FaCheckCircle,
} from "react-icons/fa";

import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";

export default function HealthCompassHomeSlider() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadArticles = async () => {
      try {
        const res = await fetch("/api/v1/health-compass/articles?limit=5");
        if (!res.ok) return;
        const json = await res.json();
        if (active && json.success && Array.isArray(json.data?.articles)) {
          setArticles(json.data.articles.slice(0, 5));
        }
      } catch (err) {
        console.error("HealthCompassHomeSlider fetch error:", err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadArticles();
    return () => {
      active = false;
    };
  }, []);

  if (loading || articles.length === 0) {
    return null;
  }

  return (
    <section className="py-10 sm:py-14 bg-[#F7FAFC] border-b border-[#DCE6EB] w-full max-w-full overflow-hidden">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div className="text-center md:text-left">
            <p className="text-[11px] sm:text-xs font-bold tracking-widest text-[#1677A8] uppercase mb-1.5">
              HEALTH COMPASS
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B3A5B] tracking-tight">
              Recently Published Health Guides
            </h2>
            <p className="text-xs sm:text-sm text-[#607580] mt-1.5 max-w-2xl mx-auto md:mx-0 leading-relaxed">
              Doctor-reviewed articles on conditions, symptoms, lab tests, and
              everyday preventive care.
            </p>
          </div>

          <div className="flex items-center justify-center md:justify-end gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                suppressHydrationWarning
                className="hc-swiper-prev w-9 h-9 rounded-full border border-[#DCE6EB] bg-white flex items-center justify-center text-[#0B3A5B] hover:text-[#1677A8] hover:border-[#1677A8] transition-all cursor-pointer z-10 shadow-2xs"
                aria-label="Previous health guide"
              >
                <FaChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                suppressHydrationWarning
                className="hc-swiper-next w-9 h-9 rounded-full border border-[#DCE6EB] bg-white flex items-center justify-center text-[#0B3A5B] hover:text-[#1677A8] hover:border-[#1677A8] transition-all cursor-pointer z-10 shadow-2xs"
                aria-label="Next health guide"
              >
                <FaChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <Link
              href="/health-compass"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282] transition inline-flex items-center gap-1.5"
            >
              <span>View All</span>
              <FaArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        <div className="relative w-full max-w-full overflow-hidden">
          <Swiper
            modules={[Navigation, Pagination]}
            spaceBetween={20}
            slidesPerView={1}
            navigation={{
              prevEl: ".hc-swiper-prev",
              nextEl: ".hc-swiper-next",
            }}
            pagination={{ clickable: true, dynamicBullets: true }}
            grabCursor={true}
            loop={articles.length > 3}
            breakpoints={{
              640: {
                slidesPerView: 2,
                spaceBetween: 20,
              },
              1024: {
                slidesPerView: 3,
                spaceBetween: 24,
              },
            }}
            className="pb-12 w-full max-w-full"
          >
            {articles.map((art) => (
              <SwiperSlide key={art.id} className="h-auto">
                <Link
                  href={`/health-compass/${art.category_slug || "health-awareness"}/${art.slug}`}
                  className="group bg-white rounded-2xl border border-[#DCE6EB] hover:border-[#0067A1] transition-all flex flex-col h-full overflow-hidden"
                >
                  {art.featured_image_url && (
                    <div className="h-44 overflow-hidden bg-slate-100 border-b border-[#DCE6EB]">
                      <img
                        src={art.featured_image_url}
                        alt={art.alt_text || art.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs mb-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#E8F2F7] text-[#1677A8] font-semibold">
                          {art.category_label || art.category_name || "Health"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#607580]">
                          <FaClock className="w-3 h-3" />
                          {art.reading_time || 3} min
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#0B3A5B] group-hover:text-[#0067A1] transition-colors line-clamp-2">
                        {art.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#607580] mt-1.5 line-clamp-2 leading-relaxed">
                        {art.dek}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-[#607580]">
                      <span>{art.author_name || "MediConnect Editorial"}</span>
                      {art.reviewer_name && (
                        <span className="inline-flex items-center gap-1 text-[#059669] font-semibold">
                          <FaCheckCircle className="w-3 h-3" />
                          Reviewed
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </SwiperSlide>
            ))}
          </Swiper>
        </div>
      </div>
    </section>
  );
}
