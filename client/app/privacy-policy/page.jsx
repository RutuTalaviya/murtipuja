"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getPageContent } from "@/lib/api";

export default function PrivacyPolicyPage() {
  const [pageData, setPageData] = useState(null);

  useEffect(() => {
    async function loadData() {
      try {
        const res = await getPageContent("privacy-policy");
        if (res.data?.success && res.data?.data) {
          setPageData(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load privacy policy page:", err);
      }
    }
    loadData();
  }, []);

  const title = pageData?.title || "Privacy Policy";
  const subtitle =
    pageData?.subtitle ||
    pageData?.hero?.description ||
    "How MurtiPuja collects, protects, and uses your personal information";
  const badge = pageData?.hero?.badge || "Data Protection & Privacy";
  const body = pageData?.body;

  return (
    <main className="min-h-screen bg-white px-4 md:px-8 lg:px-12 py-8 md:py-12 font-display w-full">
      <div className="w-full space-y-8">
        {/* Header */}
        <div className="border-b-2 border-black pb-6">
          <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-400 font-extrabold mb-1">
            {badge}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-black font-extrabold uppercase tracking-wider">
            {title}
          </h1>
          <p className="text-xs text-neutral-500 font-semibold uppercase tracking-wider mt-1.5">
            {subtitle}
          </p>
        </div>

        {/* Dynamic Content */}
        <div className="text-xs md:text-sm text-neutral-700 space-y-6 leading-relaxed max-w-4xl font-semibold">
          {body ? (
            <div className="whitespace-pre-line space-y-4 font-normal font-sans text-sm leading-relaxed text-neutral-700">
              {body}
            </div>
          ) : (
            <>
              <p>
                At <strong>MurtiPuja</strong>, your privacy and trust are sacred to us. This Privacy Policy explains how we collect, use, and safeguard your personal information when you visit our storefront or place an order.
              </p>

              <section className="space-y-2 border-t-2 border-neutral-100 pt-4">
                <h2 className="font-display text-base text-black font-extrabold uppercase tracking-wider">
                  1. Information We Collect
                </h2>
                <p className="text-neutral-600 text-xs leading-relaxed">
                  When you sign in using OTP verification, save addresses, or complete an order, we collect your mobile number, name, email address, shipping/billing addresses, and order details strictly required to deliver your idols and provide support.
                </p>
              </section>

              <section className="space-y-2 border-t-2 border-neutral-100 pt-4">
                <h2 className="font-display text-base text-black font-extrabold uppercase tracking-wider">
                  2. 256-Bit SSL Payment Security
                </h2>
                <p className="text-neutral-600 text-xs leading-relaxed">
                  All online payments (UPI, Cards, Net Banking) are processed exclusively via Razorpay. MurtiPuja never sees or stores your debit/credit card numbers, CVV, or UPI PINs on our servers.
                </p>
              </section>

              <section className="space-y-2 border-t-2 border-neutral-100 pt-4">
                <h2 className="font-display text-base text-black font-extrabold uppercase tracking-wider">
                  3. Order & Delivery Communications
                </h2>
                <p className="text-neutral-600 text-xs leading-relaxed">
                  We share necessary delivery information only with our verified logistics partners (Delhivery / Shiprocket) and notification providers (MSG91) to dispatch parcels and send live tracking updates via WhatsApp, SMS, and Email. We never sell or rent your data to advertisers.
                </p>
              </section>

              <section className="space-y-2 border-t-2 border-neutral-100 pt-4">
                <h2 className="font-display text-base text-black font-extrabold uppercase tracking-wider">
                  4. Cookies & Local Storage
                </h2>
                <p className="text-neutral-600 text-xs leading-relaxed">
                  We use browser local storage to keep you signed in, remember your guest shopping cart before login, and preserve your wishlist selections.
                </p>
              </section>

              <section className="space-y-2 border-t-2 border-neutral-100 pt-4">
                <h2 className="font-display text-base text-black font-extrabold uppercase tracking-wider">
                  5. Contact & Data Requests
                </h2>
                <p className="text-neutral-600 text-xs leading-relaxed">
                  For any privacy questions or account data deletion requests, please email us at{" "}
                  <a href="mailto:support@murtipuja.com" className="underline text-black font-bold">
                    support@murtipuja.com
                  </a>{" "}
                  or reach us at MurtiPuja Studio, Mota Varachha, Surat - 394101, Gujarat, India.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Back Button */}
        <div className="pt-6 border-t-2 border-black flex flex-wrap gap-3">
          <Link
            href="/"
            className="inline-block px-6 py-3 border-2 border-black bg-black text-white hover:bg-gold hover:text-black text-xs font-extrabold uppercase tracking-widest transition-colors"
          >
            ← Back to Store
          </Link>
          <Link
            href="/terms"
            className="inline-block px-6 py-3 border-2 border-black bg-white text-black hover:bg-neutral-100 text-xs font-extrabold uppercase tracking-widest transition-colors"
          >
            View Terms & Conditions
          </Link>
        </div>
      </div>
    </main>
  );
}

