"use client";

export default function WhyChooseUs({ brandName = "MurtiPuja" }) {
  const features = [
    {
      id: "every-space",
      title: "Made for Every Space",
      subtitle: "Home temples, desks & living spaces",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 sm:w-9 sm:h-9 text-[#2C1F0E]"
          aria-hidden="true"
        >
          <path d="M12 2v2" />
          <path d="M8 9c0-2.5 1.8-4.5 4-5 2.2.5 4 2.5 4 5" />
          <path d="M5 9h14" />
          <path d="M7 9v10" />
          <path d="M17 9v10" />
          <path d="M10 19v-4a2 2 0 0 1 4 0v4" />
          <path d="M3 19h18" />
          <path d="M4 22h16" />
        </svg>
      ),
    },
    {
      id: "hand-finish",
      title: "Hand finish",
      subtitle: "Intricate 0.1mm detailing",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 sm:w-9 sm:h-9 text-[#2C1F0E]"
          aria-hidden="true"
        >
          <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
          <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v6" />
          <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
          <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
        </svg>
      ),
    },
    {
      id: "perfect-gifting",
      title: "Perfect for gifting",
      subtitle: "Insured & secure packaging",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 sm:w-9 sm:h-9 text-[#2C1F0E]"
          aria-hidden="true"
        >
          <rect x="3" y="8" width="18" height="4" rx="1" />
          <path d="M12 8v13" />
          <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
          <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
        </svg>
      ),
    },
    {
      id: "premium-quality",
      title: "Premium quality",
      subtitle: "Long-lasting divine finish",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 sm:w-9 sm:h-9 text-[#2C1F0E]"
          aria-hidden="true"
        >
          <path d="M6 3h12l4 6-10 13L2 9Z" />
          <path d="M11 3 8 9l4 13 4-13-3-6" />
          <path d="M2 9h20" />
        </svg>
      ),
    },
  ];

  return (
    <section
      className="relative w-full py-12 sm:py-16 md:py-20 border-t-2 border-stone-200 overflow-hidden"
      style={{
        backgroundColor: "#FBF1D4",
        backgroundImage: `
          linear-gradient(180deg, rgba(255, 250, 236, 0.72) 0%, rgba(250, 234, 191, 0.85) 100%),
          repeating-linear-gradient(45deg, transparent 0px, transparent 38px, rgba(193, 146, 48, 0.11) 38px, rgba(193, 146, 48, 0.11) 39px),
          repeating-linear-gradient(-45deg, transparent 0px, transparent 38px, rgba(193, 146, 48, 0.11) 38px, rgba(193, 146, 48, 0.11) 39px)
        `,
      }}
    >
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Decorative Header with Gold Lines & Diamonds */}
        <div className="flex items-center justify-center gap-3 sm:gap-5 mb-10 sm:mb-14">
          <div className="hidden xs:flex sm:flex items-center flex-1 max-w-[180px] gap-2">
            <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#C4963A]/60 to-[#C4963A]" />
            <span className="w-2.5 h-2.5 rotate-45 bg-gradient-to-br from-[#F3DA8B] to-[#C28D28] border border-[#9E701C]/40 shadow-xs shrink-0" />
          </div>

          <h2 className="text-center font-serif text-2xl sm:text-3xl md:text-4xl font-semibold text-[#1E1A14] tracking-wide px-1">
            Why {brandName}
          </h2>

          <div className="hidden xs:flex sm:flex items-center flex-1 max-w-[180px] gap-2">
            <span className="w-2.5 h-2.5 rotate-45 bg-gradient-to-br from-[#F3DA8B] to-[#C28D28] border border-[#9E701C]/40 shadow-xs shrink-0" />
            <div className="h-[1.5px] w-full bg-gradient-to-l from-transparent via-[#C4963A]/60 to-[#C4963A]" />
          </div>
        </div>

        {/* 4 Feature Pillars with Vertical Gold Hairline Dividers */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-y-10 gap-x-4 md:gap-0 md:divide-x divide-[#C4963A]/30 items-start">
          {features.map((item) => (
            <div
              key={item.id}
              className="flex flex-col items-center text-center px-3 sm:px-6 group cursor-default"
            >
              {/* Golden Arched Tomb Capsule */}
              <div className="mb-4 sm:mb-5 w-[76px] h-[88px] sm:w-[88px] sm:h-[100px] rounded-t-full rounded-b-2xl bg-gradient-to-b from-[#F8E49D] via-[#E1B64D] to-[#BC8823] border border-[#FFF3C4]/80 shadow-[0_10px_22px_rgba(158,112,24,0.22),inset_0_2px_6px_rgba(255,255,255,0.65)] flex items-center justify-center transition-transform duration-300 group-hover:-translate-y-1">
                {item.icon}
              </div>

              {/* Pillar Title */}
              <h3 className="font-serif text-base sm:text-lg md:text-[19px] font-semibold text-[#1F1A12] leading-snug">
                {item.title}
              </h3>

              {/* Pillar Subtitle */}
              <p className="mt-1.5 text-xs sm:text-[13px] text-[#5C4928] font-medium leading-relaxed max-w-[180px]">
                {item.subtitle}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
