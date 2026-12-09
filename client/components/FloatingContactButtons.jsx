"use client";

import { usePathname } from "next/navigation";

const SUPPORT_PHONE_E164 = "+918866445729";
const SUPPORT_PHONE_DISPLAY = "+91 88664 45729";
const WHATSAPP_URL =
  "https://wa.me/918866445729?text=Hi%20MurtiPuja%20Support,%20I%20have%20an%20inquiry.";

export default function FloatingContactButtons() {
  const pathname = usePathname() || "";

  // Hide on admin pages and printable invoice/label routes
  if (pathname.startsWith("/admin") || pathname.endsWith("/invoice")) {
    return null;
  }

  return (
    <div className="print:hidden">
      {/* Bottom-Left Floating Call Button */}
      <a
        href={`tel:${SUPPORT_PHONE_E164}`}
        aria-label={`Call MurtiPuja Support at ${SUPPORT_PHONE_DISPLAY}`}
        title={`Call ${SUPPORT_PHONE_DISPLAY}`}
        className="group fixed bottom-5 left-4 sm:bottom-7 sm:left-6 z-40 inline-flex items-center gap-2 focus:outline-none"
      >
        <span className="p-1.5 rounded-full bg-sky-500/15 ring-1 ring-sky-500/25 shadow-lg transition-transform duration-200 group-hover:scale-105">
          <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#1E88E5] group-hover:bg-[#1976D2] text-white flex items-center justify-center shadow-md transition-colors">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.25 1.01l-2.2 2.2z" />
            </svg>
          </span>
        </span>
        <span className="hidden sm:inline-block opacity-0 -translate-x-1 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 bg-neutral-900 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg shadow-md whitespace-nowrap">
          Call {SUPPORT_PHONE_DISPLAY}
        </span>
      </a>

      {/* Bottom-Right Floating WhatsApp Button */}
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp with MurtiPuja Support"
        title="Chat on WhatsApp"
        className="group fixed bottom-5 right-4 sm:bottom-7 sm:right-6 z-40 inline-flex flex-row-reverse items-center gap-2 focus:outline-none"
      >
        <span className="p-1.5 rounded-full bg-emerald-500/15 ring-1 ring-emerald-500/25 shadow-lg transition-transform duration-200 group-hover:scale-105">
          <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#25D366] group-hover:bg-[#20BA5A] text-white flex items-center justify-center shadow-md transition-colors">
            <svg
              width="23"
              height="23"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12.031 0C5.394 0 .016 5.378.016 12.016c0 2.122.554 4.19 1.609 6.015L0 24l6.164-1.616A11.96 11.96 0 0012.031 24c6.637 0 12.016-5.378 12.016-12.016 0-6.638-5.379-12.016-12.016-12.016zm0 22.029c-1.802 0-3.568-.484-5.116-1.401l-.367-.218-3.799.996 1.014-3.702-.239-.38a9.997 9.997 0 01-1.532-5.308c0-5.534 4.505-10.038 10.039-10.038 5.534 0 10.039 4.504 10.039 10.038 0 5.535-4.505 10.04-10.039 10.04zm5.503-7.514c-.302-.152-1.787-.882-2.064-.983-.277-.101-.479-.152-.68.152-.202.303-.781.983-.958 1.185-.176.202-.353.227-.655.076s-1.274-.47-2.426-1.498c-.897-.799-1.502-1.787-1.678-2.09-.176-.303-.019-.467.133-.618.136-.135.302-.353.454-.53.151-.177.202-.303.302-.505.101-.202.051-.379-.025-.53s-.68-1.641-.933-2.247c-.246-.59-.496-.51-.68-.519l-.58-.01c-.202 0-.53.076-.807.379-.277.303-1.059 1.035-1.059 2.524s1.084 2.928 1.236 3.13c.151.202 2.134 3.259 5.17 4.571.722.312 1.286.499 1.726.638.725.23 1.385.198 1.906.12.58-.087 1.787-.731 2.039-1.438.252-.707.252-1.313.176-1.439-.075-.126-.277-.202-.579-.354z" />
            </svg>
          </span>
        </span>
        <span className="hidden sm:inline-block opacity-0 translate-x-1 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 bg-neutral-900 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg shadow-md whitespace-nowrap">
          WhatsApp Support
        </span>
      </a>
    </div>
  );
}

