"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import ImageWithSkeleton from "@/components/ImageWithSkeleton";
import { formatImageUrl } from "@/lib/api";

export default function VideoReelsCarousel({ videos = [] }) {
  const scrollContainerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [scrollProgress, setScrollProgress] = useState(0);

  // Muted & playing states for each video card
  const [mutedStates, setMutedStates] = useState({});
  const [playingStates, setPlayingStates] = useState({});
  // Fullscreen single-video modal state
  const [activeReel, setActiveReel] = useState(null);
  const [modalMuted, setModalMuted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const modalVideoRef = useRef(null);
  const manualPauseRef = useRef({});

  const videoList = Array.isArray(videos) && videos.length > 0 ? videos : [];

  // Ref map to manage video elements
  const videoElementsRef = useRef({});

  useEffect(() => {
    setMounted(true);
  }, []);

  // Handle Escape key & background video pause when single reel fullscreen is open
  useEffect(() => {
    if (!activeReel) return;
    Object.values(videoElementsRef.current).forEach((el) => {
      if (el && !el.paused) el.pause();
    });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") setActiveReel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow || "unset";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeReel]);

  // Intelligent IntersectionObserver to play ONLY in-view videos (respecting manual stop)
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const videoEl = entry.target;
          const vidId = videoEl.dataset.videoId;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            if (vidId && manualPauseRef.current[vidId]) return;
            videoEl.play().catch(() => {
              videoEl.muted = true;
              videoEl.play().catch(() => {});
            });
          } else {
            videoEl.pause();
          }
        });
      },
      {
        threshold: [0, 0.5, 1],
      }
    );

    const elements = Object.values(videoElementsRef.current).filter(Boolean);
    elements.forEach((el) => observer.observe(el));

    return () => {
      elements.forEach((el) => observer.unobserve(el));
      observer.disconnect();
    };
  }, [videoList]);

  // Check scroll positions
  const updateScrollButtons = useCallback(() => {
    if (!scrollContainerRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);

    const totalScroll = scrollWidth - clientWidth;
    if (totalScroll > 0) {
      setScrollProgress((scrollLeft / totalScroll) * 100);
    }
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      updateScrollButtons();
      el.addEventListener("scroll", updateScrollButtons, { passive: true });
      window.addEventListener("resize", updateScrollButtons);
      return () => {
        el.removeEventListener("scroll", updateScrollButtons);
        window.removeEventListener("resize", updateScrollButtons);
      };
    }
  }, [updateScrollButtons, videoList.length]);

  const scroll = (direction) => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const cardWidth = container.querySelector(".reel-card")?.clientWidth || 320;
    const scrollAmount = (cardWidth + 24) * (window.innerWidth < 640 ? 1 : 2);
    
    container.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  };

  const toggleMute = (e, videoId) => {
    e.stopPropagation();
    setMutedStates((prev) => {
      const nextState = !prev[videoId];
      const el = videoElementsRef.current[videoId];
      if (el) {
        el.muted = !nextState;
      }
      return {
        ...prev,
        [videoId]: nextState,
      };
    });
  };

  const togglePlayPause = (e, videoId) => {
    e.stopPropagation();
    const el = videoElementsRef.current[videoId];
    if (!el) return;
    if (el.paused) {
      manualPauseRef.current[videoId] = false;
      el.play().catch(() => {
        el.muted = true;
        el.play().catch(() => {});
      });
      setPlayingStates((prev) => ({ ...prev, [videoId]: true }));
    } else {
      manualPauseRef.current[videoId] = true;
      el.pause();
      setPlayingStates((prev) => ({ ...prev, [videoId]: false }));
    }
  };

  const openFullscreenReel = (video) => {
    setActiveReel(video);
    setModalMuted(false);
    setTimeout(() => {
      if (modalVideoRef.current) {
        modalVideoRef.current.currentTime = 0;
        modalVideoRef.current.play().catch(() => {
          if (modalVideoRef.current) {
            modalVideoRef.current.muted = true;
            setModalMuted(true);
            modalVideoRef.current.play().catch(() => {});
          }
        });
      }
    }, 60);
  };

  const toggleModalMute = (e) => {
    e.stopPropagation();
    if (modalVideoRef.current) {
      modalVideoRef.current.muted = !modalVideoRef.current.muted;
      setModalMuted(modalVideoRef.current.muted);
    }
  };

  if (videoList.length === 0) return null;

  return (
    <section className="w-full bg-white py-12 sm:py-16 md:py-20 border-b-2 border-black overflow-hidden font-display select-none">
      <div className="w-full px-3 sm:px-6 md:px-8 lg:px-12">
        
        {/* Section Header with Left / Right Navigation Controls */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-6 border-b-2 border-black">
          <div>
            <div className="inline-flex items-center gap-2 bg-neutral-100 text-black border-2 border-black px-3 py-1 rounded-none text-[10px] font-extrabold uppercase tracking-widest mb-2.5">
              <span className="w-2 h-2 rounded-none bg-red-600 animate-pulse" />
              <span>Divine Craftsmanship Showcase</span>
            </div>
            <h2 className="font-display text-2xl sm:text-4xl md:text-5xl font-extrabold text-black uppercase tracking-wider">
              Watch The Craft in Motion
            </h2>
            <p className="text-neutral-500 text-xs sm:text-sm font-semibold uppercase tracking-wider mt-1.5 max-w-xl">
              Live short reels capturing 0.1mm micro-precision carving, artisanal finishing, and unboxing moments.
            </p>
          </div>

          {/* Left / Right Scroll Action Buttons in Header */}
          <div className="flex items-center gap-3 self-end sm:self-auto">
            <button
              onClick={() => scroll("left")}
              disabled={!canScrollLeft}
              aria-label="Previous Reel"
              className={`w-11 h-11 rounded-none border-2 border-black flex items-center justify-center text-base font-extrabold transition-colors ${
                canScrollLeft
                  ? "bg-white text-black hover:bg-gold hover:text-black cursor-pointer active:scale-95"
                  : "bg-neutral-100 text-neutral-300 cursor-not-allowed opacity-50"
              }`}
            >
              ←
            </button>

            <button
              onClick={() => scroll("right")}
              disabled={!canScrollRight}
              aria-label="Next Reel"
              className={`w-11 h-11 rounded-none border-2 border-black flex items-center justify-center text-base font-extrabold transition-colors ${
                canScrollRight
                  ? "bg-black text-white hover:bg-gold hover:text-black cursor-pointer active:scale-95"
                  : "bg-neutral-100 text-neutral-300 cursor-not-allowed opacity-50"
              }`}
            >
              →
            </button>
          </div>
        </div>

        {/* Carousel Container with Floating Side Arrow Buttons */}
        <div className="relative mt-8 group/carousel">
          
          {/* Floating Left Arrow Button */}
          {canScrollLeft && (
            <button
              onClick={() => scroll("left")}
              aria-label="Scroll Left"
              className="absolute -left-3 sm:-left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-black text-black flex items-center justify-center text-lg font-extrabold shadow-lg hover:bg-gold hover:text-black transition-all cursor-pointer hidden md:flex"
            >
              ←
            </button>
          )}

          {/* Floating Right Arrow Button */}
          {canScrollRight && (
            <button
              onClick={() => scroll("right")}
              aria-label="Scroll Right"
              className="absolute -right-3 sm:-right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-none bg-white border-2 border-black text-black flex items-center justify-center text-lg font-extrabold shadow-lg hover:bg-gold hover:text-black transition-all cursor-pointer hidden md:flex"
            >
              →
            </button>
          )}

          {/* Scrollable Reels Carousel Track */}
          <div
            ref={scrollContainerRef}
            className="flex gap-4 sm:gap-6 overflow-x-auto scrollbar-none py-2 scroll-smooth"
            style={{ 
              scrollSnapType: "x mandatory", 
              WebkitOverflowScrolling: "touch",
              scrollbarWidth: "none",
              msOverflowStyle: "none"
            }}
          >
            {videoList.map((video, idx) => {
              const vidKey = video._id || `vid_${idx}`;
              const isUnmuted = Boolean(mutedStates[vidKey]);
              const isPlaying = Boolean(playingStates[vidKey]);

              return (
                <div
                  key={vidKey}
                  style={{ scrollSnapAlign: "start" }}
                  onClick={() => openFullscreenReel(video)}
                  className="reel-card group relative w-[250px] sm:w-[280px] md:w-[310px] aspect-[9/16] flex-shrink-0 rounded-none overflow-hidden bg-neutral-950 border-2 border-black cursor-pointer transition-all duration-300 hover:-translate-y-1.5 shadow-sm"
                >
                  {/* Autoplaying Video Element (Square/Sharp Edges) */}
                  <div className="absolute inset-0 w-full h-full bg-neutral-950 rounded-none overflow-hidden">
                    {video.videoUrl ? (
                      <video
                        ref={(el) => {
                          if (el) videoElementsRef.current[vidKey] = el;
                        }}
                        data-video-id={vidKey}
                        src={formatImageUrl(video.videoUrl)}
                        poster={formatImageUrl(video.thumbnailUrl) || undefined}
                        loop
                        muted={!isUnmuted}
                        playsInline
                        preload="metadata"
                        onPlay={() => setPlayingStates((prev) => ({ ...prev, [vidKey]: true }))}
                        onPause={() => setPlayingStates((prev) => ({ ...prev, [vidKey]: false }))}
                        className="w-full h-full object-cover rounded-none transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : video.thumbnailUrl ? (
                      <ImageWithSkeleton
                        src={formatImageUrl(video.thumbnailUrl)}
                        alt={video.title}
                        fill
                        className="object-cover rounded-none transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : null}
                  </div>

                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/40 pointer-events-none rounded-none" />

                  {/* Top Bar inside Card */}
                  <div className="absolute top-3.5 inset-x-3.5 flex justify-between items-center z-10">
                    <span className="inline-flex items-center gap-1.5 bg-black/80 text-white border border-white/30 px-2.5 py-1 rounded-none text-[9.5px] font-extrabold uppercase tracking-widest">
                      <span className="w-1.5 h-1.5 rounded-none bg-red-500 animate-pulse" />
                      <span>{video.badge || "4K REEL"}</span>
                    </span>

                    {/* Mute/Unmute toggle (Sharp Edge - Orange Hover) */}
                    <button
                      type="button"
                      onClick={(e) => toggleMute(e, vidKey)}
                      className="w-8 h-8 rounded-none bg-black/80 border border-white/30 text-white flex items-center justify-center text-xs hover:bg-gold hover:text-black hover:border-gold transition-colors cursor-pointer"
                      title={isUnmuted ? "Mute" : "Unmute audio"}
                    >
                      {isUnmuted ? "🔊" : "🔇"}
                    </button>
                  </div>

                  {/* Center Interactive Start / Stop (Play / Pause) Button — Only toggles Play/Pause */}
                  {video.videoUrl && (
                    <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
                      <button
                        type="button"
                        onClick={(e) => togglePlayPause(e, vidKey)}
                        aria-label={isPlaying ? "Pause video" : "Play video"}
                        title={isPlaying ? "Stop / Pause Video" : "Start / Play Video"}
                        className={`pointer-events-auto w-12 h-12 rounded-none border-2 flex items-center justify-center transition-all duration-200 cursor-pointer shadow-lg ${
                          isPlaying
                            ? "bg-black/75 border-white text-white opacity-0 group-hover:opacity-100 hover:bg-gold hover:text-black hover:border-black"
                            : "bg-gold border-black text-black opacity-100 hover:bg-gold-light hover:scale-105"
                        }`}
                      >
                        {isPlaying ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <rect x="6" y="4" width="4" height="16" />
                            <rect x="14" y="4" width="4" height="16" />
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5" aria-hidden="true">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Bottom Information */}
                  <div className="absolute bottom-3.5 inset-x-3.5 z-10 space-y-1.5">
                    {video.tagline && (
                      <p className="text-[10px] text-amber-400 font-extrabold uppercase tracking-widest line-clamp-1">
                        {video.tagline}
                      </p>
                    )}
                    <h3 className="text-sm sm:text-base font-extrabold text-white uppercase leading-snug line-clamp-2">
                      {video.title}
                    </h3>

                    {/* Action footer */}
                    <div className="pt-2 flex items-center justify-between">
                      <span className="text-[9.5px] text-neutral-300 font-bold uppercase tracking-wider flex items-center gap-1">
                        <span>Tap Video for Fullscreen</span>
                      </span>
                      {video.productLink && (
                        <Link
                          href={video.productLink}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 bg-white text-black hover:bg-gold hover:text-black px-3 py-1.5 rounded-none text-[10px] font-extrabold uppercase tracking-widest transition-colors border border-black"
                        >
                          <span>Shop</span>
                          <span>→</span>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scroll Progress Bar & Controls Indicator */}
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            onClick={() => scroll("left")}
            disabled={!canScrollLeft}
            className="text-xs font-extrabold text-neutral-400 hover:text-black disabled:opacity-30 disabled:cursor-not-allowed uppercase tracking-wider transition-colors"
          >
            ← Prev
          </button>
          <div className="w-48 sm:w-64 bg-neutral-200 h-1.5 rounded-none overflow-hidden border border-black/20">
            <div
              className="bg-black h-full rounded-none transition-all duration-300"
              style={{ width: `${Math.max(15, scrollProgress)}%` }}
            />
          </div>
          <button
            onClick={() => scroll("right")}
            disabled={!canScrollRight}
            className="text-xs font-extrabold text-neutral-400 hover:text-black disabled:opacity-30 disabled:cursor-not-allowed uppercase tracking-wider transition-colors"
          >
            Next →
          </button>
        </div>

      </div>

      {/* Single Clicked Video Fullscreen Modal (Portaled to document.body for true viewport centering) */}
      {mounted && activeReel && createPortal(
        <div
          onClick={() => setActiveReel(null)}
          className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fadeIn font-display"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[500px] h-[92vh] max-h-[860px] flex flex-col items-center justify-center gap-3"
          >
            {/* Top Bar */}
            <div className="w-full flex items-center justify-between shrink-0">
              <span className="inline-flex items-center gap-1.5 bg-black/80 text-white border border-white/30 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-widest">
                <span className="w-1.5 h-1.5 bg-red-500 animate-pulse" />
                <span>{activeReel.badge || "4K REEL"}</span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleModalMute}
                  className="w-9 h-9 bg-black/80 border border-white/30 text-white hover:bg-gold hover:text-black hover:border-gold flex items-center justify-center text-sm transition-colors cursor-pointer"
                  aria-label={modalMuted ? "Unmute" : "Mute"}
                >
                  {modalMuted ? "🔇" : "🔊"}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReel(null)}
                  className="w-9 h-9 bg-black/80 border border-white/30 text-white hover:bg-gold hover:text-black hover:border-gold flex items-center justify-center text-base font-extrabold transition-colors cursor-pointer"
                  aria-label="Close Fullscreen Video"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Perfectly Centered Video Frame */}
            <div className="flex-1 min-h-0 w-full flex items-center justify-center bg-black border-2 border-white/20 shadow-2xl overflow-hidden">
              {activeReel.videoUrl ? (
                <video
                  ref={modalVideoRef}
                  src={formatImageUrl(activeReel.videoUrl)}
                  poster={formatImageUrl(activeReel.thumbnailUrl) || undefined}
                  autoPlay
                  loop
                  controls
                  playsInline
                  muted={modalMuted}
                  className="max-w-full max-h-full w-auto h-auto mx-auto object-contain bg-black"
                />
              ) : activeReel.thumbnailUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={formatImageUrl(activeReel.thumbnailUrl)}
                  alt={activeReel.title}
                  className="max-w-full max-h-full w-auto h-auto mx-auto object-contain bg-black"
                />
              ) : null}
            </div>

            {/* Bottom Title & Shop Bar */}
            {(activeReel.title || activeReel.productLink) && (
              <div className="w-full shrink-0 bg-neutral-950/95 px-4 py-3 border border-white/20 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {activeReel.tagline && (
                    <p className="text-[10px] text-amber-400 font-extrabold uppercase tracking-widest truncate">
                      {activeReel.tagline}
                    </p>
                  )}
                  <h3 className="text-xs sm:text-sm font-extrabold text-white uppercase truncate">
                    {activeReel.title}
                  </h3>
                </div>
                {activeReel.productLink && (
                  <Link
                    href={activeReel.productLink}
                    onClick={() => setActiveReel(null)}
                    className="flex-shrink-0 inline-flex items-center gap-1.5 bg-white text-black hover:bg-gold hover:text-black px-3.5 py-2 text-[10px] font-extrabold uppercase tracking-widest transition-colors border border-black"
                  >
                    <span>Shop</span>
                    <span>→</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
