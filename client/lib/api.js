import axios from "axios";

// Helper to determine the API base URL
function getApiBaseUrl() {
  if (typeof window !== "undefined") {
    // In browser: if running on production (murtipuja.com), use https://api.murtipuja.com
    if (window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return "https://api.murtipuja.com";
    }
    // In local dev, use Next.js proxy / relative URL
    return "";
  }
  return (process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:5000").replace(/\/+$/, "");
}

const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: { "Content-Type": "application/json" },
});

/** Helper to resolve relative backend /uploads/ paths to clean accessible URLs */
export function formatImageUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }

  // If URL points to localhost:5000 or 127.0.0.1:5000, replace with api.murtipuja.com
  if (trimmed.includes("localhost:5000") || trimmed.includes("127.0.0.1:5000")) {
    return trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1):5000/, "https://api.murtipuja.com");
  }

  // If URL incorrectly points to frontend domain murtipuja.com/uploads/ (instead of api.murtipuja.com/uploads/), fix it
  if (trimmed.includes("murtipuja.com/uploads/") && !trimmed.includes("api.murtipuja.com")) {
    return trimmed.replace(/^https?:\/\/(www\.)?murtipuja\.com\/uploads\//, "https://api.murtipuja.com/uploads/");
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  // Local development on localhost
  if (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    if (trimmed.startsWith("/uploads/")) return trimmed;
    if (trimmed.startsWith("uploads/")) return `/${trimmed}`;
    return trimmed;
  }

  // Production: Always resolve relative /uploads/ to backend domain https://api.murtipuja.com/uploads/...
  if (trimmed.startsWith("/uploads/")) {
    return `https://api.murtipuja.com${trimmed}`;
  }
  if (trimmed.startsWith("uploads/")) {
    return `https://api.murtipuja.com/${trimmed}`;
  }
  return trimmed;
}

/** Returns the persistent guest cart id, creating one if it doesn't exist yet. */
export function getGuestId() {
  if (typeof window === "undefined") return null;
  let guestId = localStorage.getItem("mp_guest_id");
  if (!guestId) {
    guestId = crypto.randomUUID();
    localStorage.setItem("mp_guest_id", guestId);
  }
  return guestId;
}

// Attach the JWT token (if present) to every request, and a guest cart id
// as a fallback so cart routes always have something to identify the cart with.
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    if (window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      config.baseURL = "https://api.murtipuja.com";
    } else {
      config.baseURL = "";
    }
    const token = localStorage.getItem("mp_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    config.headers["x-guest-id"] = getGuestId();
  }
  return config;
});

export const sendOtp = (phone) => api.post("/api/auth/send-otp", { phone });
export const verifyOtp = (phone, otp) => api.post("/api/auth/verify-otp", { phone, otp });
export const getMe = () => api.get("/api/auth/me");
export const updateProfile = (data) => api.put("/api/auth/profile", data);

// Address Book API methods
export const getAddresses = () => api.get("/api/auth/addresses");
export const addAddress = (data) => api.post("/api/auth/addresses", data);
export const updateAddress = (id, data) => api.put(`/api/auth/addresses/${id}`, data);
export const deleteAddress = (id) => api.delete(`/api/auth/addresses/${id}`);
export const setDefaultAddress = (id) => api.put(`/api/auth/addresses/${id}/default`);

export const getCart = (couponCode, offerId) => api.get("/api/cart", { params: { couponCode, offerId } });
export const addToCart = (productId, variantSku, quantity = 1, couponCode, offerId) =>
  api.post("/api/cart/add", { productId, variantSku, quantity }, { params: { couponCode, offerId } });
export const updateCartItem = (itemId, quantity, couponCode, offerId) =>
  api.put(`/api/cart/item/${itemId}`, { quantity }, { params: { couponCode, offerId } });
export const removeCartItem = (itemId, couponCode, offerId) =>
  api.delete(`/api/cart/item/${itemId}`, { params: { couponCode, offerId } });
export const mergeGuestCart = (guestId, couponCode, offerId) =>
  api.post("/api/cart/merge", { guestId }, { params: { couponCode, offerId } });
export const checkPincodeServiceability = (pincode) =>
  api.get("/api/shipping/serviceability", { params: { pincode } });
export const submitInquiry = (data) => api.post("/api/inquiries", data);
export const getAdminInquiries = (params) => api.get("/api/inquiries", { params });
export const updateAdminInquiry = (id, data) => api.patch(`/api/inquiries/${id}`, data);
export const deleteAdminInquiry = (id) => api.delete(`/api/inquiries/${id}`);
export const getAdminCustomers = () => api.get("/api/auth/customers");


// Orders & Returns
export const getMyOrders = () => api.get("/api/orders/my-orders");
export const getOrderById = (id) => api.get(`/api/orders/${id}`);
export const cancelMyOrder = (id, payload) => api.post(`/api/orders/${id}/cancel`, payload || {});
export const trackOrderPublic = (orderNumber, phone) => api.post("/api/orders/track-public", { orderNumber, phone });
export const submitReturnRequest = (id, payload) =>
  api.post(`/api/orders/${id}/return-request`, payload);

// Admin Control Panel
export const getAdminDashboard = (params) => api.get("/api/admin/dashboard", { params });
export const getAdminRefundReport = (params) => api.get("/api/admin/refund-report", { params });
export const getAdminOrders = () => api.get("/api/admin/orders");
export const confirmAllOrders = () => api.put("/api/admin/orders/confirm-all");
export const getAdminCombos = () => api.get("/api/admin/combos");
export const createAdminCombo = (data) => api.post("/api/admin/combos", data);
export const updateAdminCombo = (id, data) => api.put(`/api/admin/combos/${id}`, data);
export const updateOrderStatus = (id, payload) => {
  const data = typeof payload === "string" ? { status: payload } : payload;
  return api.put(`/api/orders/${id}/status`, data);
};
export const reviewReturnRequest = (id, status, unboxingVideoVerified) =>
  api.put(`/api/orders/${id}/return-request/review`, { status, unboxingVideoVerified });
export const deleteAdminCombo = (id) => api.delete(`/api/admin/combos/${id}`);
export const receiveReturnRequest = (id, payload) =>
  api.put(`/api/orders/${id}/return-request/receive`, payload || {});
export const payExchangeDifference = (id, payload) =>
  api.post(`/api/orders/${id}/return-request/pay-difference`, payload);

// Offers, Combos & Coupons
export const getActiveCoupons = () => api.get("/api/admin/public/coupons");
export const getAdminCoupons = () => api.get("/api/admin/coupons");
export const createAdminCoupon = (data) => api.post("/api/admin/coupons", data);
export const updateAdminCoupon = (id, data) => api.put(`/api/admin/coupons/${id}`, data);
export const deleteAdminCoupon = (id) => api.delete(`/api/admin/coupons/${id}`);

export const getActiveOffers = () => api.get("/api/admin/public/offers");
export const getAdminOffers = () => api.get("/api/admin/offers");
export const createAdminOffer = (data) => api.post("/api/admin/offers", data);
export const updateAdminOffer = (id, data) => api.put(`/api/admin/offers/${id}`, data);
export const deleteAdminOffer = (id) => api.delete(`/api/admin/offers/${id}`);

// Shiprocket & Logistics Actions
export const syncOrderShipping = (id) => api.post(`/api/admin/orders/${id}/sync-shipping`);
export const pushOrderToShiprocket = (id) => api.post(`/api/admin/orders/${id}/push-shiprocket`);
export const generateShiprocketAwb = (id) => api.post(`/api/admin/orders/${id}/generate-awb`);
export const generateShiprocketLabel = (id) => api.post(`/api/admin/orders/${id}/generate-label`);

// Delhivery One Logistics Actions
export const pushOrderToDelhivery = (id, data = {}) => api.post(`/api/admin/orders/${id}/delhivery/ship`, data);
export const syncDelhiveryTracking = (id) => api.post(`/api/admin/orders/${id}/delhivery/track`);
export const getDelhiveryLabel = (id) => api.get(`/api/admin/orders/${id}/delhivery/label`);
export const scheduleDelhiveryPickup = (id, data = {}) => api.post(`/api/admin/orders/${id}/delhivery/pickup`, data);
export const cancelDelhiveryOrder = (id, data = {}) => api.post(`/api/admin/orders/${id}/delhivery/cancel`, data);
export const adminCancelOrder = cancelDelhiveryOrder;

// Wishlist
export const toggleWishlist = (productId) => api.post("/api/auth/wishlist/toggle", { productId });

export const getCategories = (params) => api.get("/api/categories", { params });
export const getCategoryTree = () => api.get("/api/categories/tree");
export const createCategory = (data, slug) => {
  const payload = typeof data === "object" ? data : { name: data, slug };
  return api.post("/api/categories", payload);
};
export const updateCategory = (id, data) => api.put(`/api/categories/${id}`, data);
export const deleteCategory = (id) => api.delete(`/api/categories/${id}`);

export const getFinishes = () => api.get("/api/finishes");
export const createFinish = (name, slug, colorCode) => api.post("/api/finishes", { name, slug, colorCode });
export const updateFinish = (id, name, slug, colorCode) => api.put(`/api/finishes/${id}`, { name, slug, colorCode });
export const deleteFinish = (id) => api.delete(`/api/finishes/${id}`);

export const getProducts = (params) => api.get("/api/products", { params });
export const getDeities = () => api.get("/api/products/deities");
export const getProductTags = () => api.get("/api/tags");
export const getTags = () => api.get("/api/tags");
export const createTag = (data) => api.post("/api/tags", typeof data === "string" ? { name: data } : data);
export const updateTag = (id, data) => api.put(`/api/tags/${id}`, data);
export const deleteTag = (id) => api.delete(`/api/tags/${id}`);

export const getPurposes = () => api.get("/api/purposes");
export const createPurpose = (data) => api.post("/api/purposes", typeof data === "string" ? { name: data } : data);
export const updatePurpose = (id, data) => api.put(`/api/purposes/${id}`, data);
export const deletePurpose = (id) => api.delete(`/api/purposes/${id}`);

export const createProduct = (data) => api.post("/api/products", data);
export const updateProduct = (id, data) => api.put(`/api/products/${id}`, data);
export const deleteProduct = (id) => api.delete(`/api/products/${id}`);

// Navigation Menu
export const getNavMenu = () => api.get("/api/nav-menu");
export const getAdminNavMenu = () => api.get("/api/admin/nav-menu");
export const createNavMenuItem = (data) => api.post("/api/admin/nav-menu", data);
export const updateNavMenuItem = (id, data) => api.put(`/api/admin/nav-menu/${id}`, data);
export const deleteNavMenuItem = (id) => api.delete(`/api/admin/nav-menu/${id}`);
export const reorderNavMenuItems = (items) => api.put("/api/admin/nav-menu/reorder", { items });

// Banners Management
export const getBanners = (params) => api.get("/api/banners", { params });
export const getAdminBanners = () => api.get("/api/admin/banners");
export const createBanner = (data) => api.post("/api/admin/banners", data);
export const updateBanner = (id, data) => api.put(`/api/admin/banners/${id}`, data);
export const deleteBanner = (id) => api.delete(`/api/admin/banners/${id}`);
export const reorderBanners = (items) => api.put("/api/admin/banners/reorder", { items });

// Video Reels Management
export const getVideos = () => api.get("/api/videos");
export const getAdminVideos = () => api.get("/api/admin/videos");
export const createVideo = (data) => api.post("/api/admin/videos", data);
export const updateVideo = (id, data) => api.put(`/api/admin/videos/${id}`, data);
export const deleteVideo = (id) => api.delete(`/api/admin/videos/${id}`);
export const reorderVideos = (items) => api.put("/api/admin/videos/reorder", { items });

// Dynamic Pages CMS (About, Contact, FAQs, Policies)
export const getPageContent = (slug) => api.get(`/api/pages/${slug}`);
export const getAllPages = () => api.get("/api/pages");
export const updatePageContent = (slug, data) => api.put(`/api/pages/${slug}`, data);
export const resetPageToDefault = (slug) => api.post(`/api/pages/${slug}/reset-default`);
export const resetAllPagesToDefaults = () => api.post("/api/pages/reset-all-defaults");

/**
 * Helper to extract gallery media for a specific product variant / color.
 * Displays ALL images associated with the selected color/variant (no skipping).
 */
export function getVariantGalleryMedia(variant, allVariants = [], productImages = [], productTitle = "") {
  const finishName = (variant?.finish || "").toLowerCase().trim();
  const seen = new Set();
  const variantCollected = [];

  const addImg = (img, fallbackAlt) => {
    if (!img) return;
    const rawUrl = typeof img === "object" ? img?.url : img;
    if (rawUrl && typeof rawUrl === "string" && rawUrl.trim() && !seen.has(rawUrl.trim())) {
      seen.add(rawUrl.trim());
      variantCollected.push({
        url: rawUrl.trim(),
        alt: (typeof img === "object" ? img?.alt : fallbackAlt) || fallbackAlt || productTitle,
      });
    }
  };

  // 1. Collect all images from variant's own `images` array (if uploaded per variant in admin)
  if (Array.isArray(variant?.images) && variant.images.length > 0) {
    variant.images.forEach((img) => addImg(img, `${productTitle} - ${variant.finish || ""}`));
  }

  // 2. Collect from all other variants having the EXACT same finish/color (e.g. 6 inch vs 9 inch of same color)
  if (finishName && Array.isArray(allVariants)) {
    const sameFinishVariants = allVariants.filter(
      (v) => (v.finish || "").toLowerCase().trim() === finishName && v !== variant
    );
    sameFinishVariants.forEach((v) => {
      if (Array.isArray(v.images) && v.images.length > 0) {
        v.images.forEach((img) => addImg(img, `${productTitle} - ${v.finish || ""}`));
      }
    });
  }

  // If variant-specific multi-images exist (at least 1 image), return all of them
  if (variantCollected.length > 0) {
    return variantCollected;
  }

  // 3. Fallback to product.images partitioning by variant image markers
  if (Array.isArray(productImages) && productImages.length > 0) {
    const prodImgUrls = productImages.map((img) => (typeof img === "object" ? img?.url : img)?.trim()).filter(Boolean);

    // Check if alt text explicitly matches this finish name
    if (finishName) {
      const finishMatching = productImages.filter((img) => {
        const alt = (typeof img === "object" ? img?.alt : "") || "";
        return alt.toLowerCase().includes(finishName);
      });
      if (finishMatching.length > 0) {
        return finishMatching.map((img) => ({
          url: typeof img === "object" ? img.url : img,
          alt: (typeof img === "object" ? img.alt : `${productTitle} - ${variant?.finish || ""}`) || productTitle,
        }));
      }
    }

    // Get current variant's cover image url
    const currentVarUrl = (typeof variant?.image === "object" ? variant?.image?.url : variant?.image)?.trim();

    if (currentVarUrl && prodImgUrls.length > 0) {
      const startIndex = prodImgUrls.findIndex(
        (u) => u === currentVarUrl || u.endsWith(currentVarUrl) || currentVarUrl.endsWith(u)
      );

      if (startIndex !== -1) {
        // Find the index of the next variant with a different image in product.images
        let endIndex = prodImgUrls.length;
        if (Array.isArray(allVariants)) {
          for (const otherV of allVariants) {
            if (otherV === variant) continue;
            const otherUrl = (typeof otherV?.image === "object" ? otherV?.image?.url : otherV?.image)?.trim();
            if (otherUrl && otherUrl !== currentVarUrl) {
              const otherIdx = prodImgUrls.findIndex(
                (u) => u === otherUrl || u.endsWith(otherUrl) || otherUrl.endsWith(u)
              );
              if (otherIdx > startIndex && otherIdx < endIndex) {
                endIndex = otherIdx;
              }
            }
          }
        }

        const partitionedSlice = productImages.slice(startIndex, endIndex).map((img) => ({
          url: typeof img === "object" ? img.url : img,
          alt: (typeof img === "object" ? img.alt : `${productTitle} - ${variant?.finish || ""}`) || productTitle,
        }));

        if (partitionedSlice.length > 0) {
          return partitionedSlice;
        }
      }
    }

    // 4. Single-variant or unpartitioned product.images fallback (show all product images)
    return productImages.map((img) => ({
      url: typeof img === "object" ? img.url : img,
      alt: (typeof img === "object" ? img.alt : productTitle) || productTitle,
    }));
  }

  // 5. If variant had a single image field
  if (variant?.image) {
    const rawUrl = typeof variant.image === "object" ? variant.image?.url : variant.image;
    if (rawUrl) {
      return [{ url: rawUrl, alt: `${productTitle} - ${variant?.finish || ""}` }];
    }
  }

  return [];
}

/** Admin Team Management */
export async function getAdminTeam() {
  return await api.get("/api/auth/admins");
}

export async function addAdminUser(data) {
  return await api.post("/api/auth/admins", data);
}

export async function removeAdminUser(id) {
  return await api.delete(`/api/auth/admins/${id}`);
}

export default api;
