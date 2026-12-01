require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const connectDB = require("./config/db");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const { protect } = require("./middleware/auth");
const { uploadLimiter, returnProofUploadLimiter } = require("./middleware/rateLimiter");
const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const orderRoutes = require("./routes/orderRoutes");
const offerRoutes = require("./routes/offerRoutes");

// Register all mongoose models at startup
require("./models/User");
require("./models/Category");
require("./models/Product");
require("./models/Otp");
require("./models/Cart");
require("./models/Order");
require("./models/Review");
require("./models/Coupon");
require("./models/Banner");
require("./models/Offer");
require("./models/ComboOffer");
require("./models/Finish");
require("./models/NavMenu");
require("./models/Video");
require("./models/PageContent");
require("./models/Tag");
require("./models/Purpose");
require("./models/Inquiry");

const categoryRoutes = require("./routes/categoryRoutes");
const finishRoutes = require("./routes/finishRoutes");
const tagRoutes = require("./routes/tagRoutes");
const purposeRoutes = require("./routes/purposeRoutes");
const navMenuRoutes = require("./routes/navMenuRoutes");
const bannerRoutes = require("./routes/bannerRoutes");
const videoRoutes = require("./routes/videoRoutes");
const pageRoutes = require("./routes/pageRoutes");
const inquiryRoutes = require("./routes/inquiryRoutes");

const { syncExpiredPromotions } = require("./utils/promotionExpirySync");
const { autoSyncActiveDelhiveryOrders } = require("./utils/delhivery");

connectDB().then(() => {
  syncExpiredPromotions();
  // Auto-sync expired promotions every 60 seconds
  setInterval(syncExpiredPromotions, 60 * 1000);

  // Auto-sync live Delhivery in-transit shipments in background every 30 minutes
  autoSyncActiveDelhiveryOrders();
  setInterval(autoSyncActiveDelhiveryOrders, 30 * 60 * 1000);
});


const app = express();
app.set("trust proxy", 1);

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "https://murtipuja.com",
  "https://www.murtipuja.com",
  "http://murtipuja.com",
  "http://www.murtipuja.com",
  process.env.CLIENT_URL,
  process.env.CORS_ORIGIN,
].filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    const isDev = process.env.NODE_ENV !== "production";
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      /^https?:\/\/(.+\.)?murtipuja\.com$/.test(origin) ||
      (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    ) {
      callback(null, true);
    } else {
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-guest-id", "Accept"],
  optionsSuccessStatus: 200,
};

const compression = require("compression");
app.use(compression());
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(
  express.json({
    limit: "100mb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ limit: "100mb", extended: true }));
let sharp = null;
try {
  sharp = require("sharp");
} catch (e) {
  console.warn("sharp image compression library not loaded, using fallback:", e.message);
}

// Serve static uploads directory from backend with 30-day cache headers
const serverUploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(serverUploadsDir)) {
  fs.mkdirSync(serverUploadsDir, { recursive: true });
}

const staticUploadOptions = {
  maxAge: "30d",
  immutable: true,
  etag: true,
  lastModified: true,
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
  },
};

app.use("/uploads", express.static(serverUploadsDir, staticUploadOptions));

// Also serve client public/uploads if exists (local dev support)
const clientUploadsDir = path.join(__dirname, "../client/public/uploads");
if (fs.existsSync(clientUploadsDir)) {
  app.use("/uploads", express.static(clientUploadsDir, staticUploadOptions));
}

const ALLOWED_IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".tiff", ".gif"];
const ALLOWED_VIDEO_EXTS = [".mp4", ".mov", ".webm"];
const ALLOWED_UPLOAD_EXTS = [...ALLOWED_IMAGE_EXTS, ...ALLOWED_VIDEO_EXTS];

async function saveUploadedMedia({ filename, base64, allowedExts, maxBytes }) {
  if (!filename || !base64) {
    const err = new Error("Filename and base64 data are required");
    err.statusCode = 400;
    throw err;
  }

  const fileExt = path.extname(filename).toLowerCase();
  if (!allowedExts.includes(fileExt)) {
    const err = new Error(`Unsupported file format '${fileExt || "unknown"}'. Allowed: ${allowedExts.join(", ")}`);
    err.statusCode = 400;
    throw err;
  }

  const cleanBase64 = String(base64).includes(",") ? String(base64).split(",")[1] : String(base64);
  const rawBuffer = Buffer.from(cleanBase64, "base64");
  if (!rawBuffer.length) {
    const err = new Error("Uploaded file is empty");
    err.statusCode = 400;
    throw err;
  }
  if (maxBytes && rawBuffer.length > maxBytes) {
    const err = new Error(`File exceeds maximum size limit of ${Math.round(maxBytes / (1024 * 1024))}MB`);
    err.statusCode = 413;
    throw err;
  }

  if (!fs.existsSync(serverUploadsDir)) {
    fs.mkdirSync(serverUploadsDir, { recursive: true });
  }

  const baseName = path.basename(filename, fileExt).replace(/[^a-zA-Z0-9]/g, "_").slice(0, 50) || "file";
  const isImage = ALLOWED_IMAGE_EXTS.includes(fileExt);

  let finalBuffer = rawBuffer;
  let savedFilename = `${baseName}_${Date.now()}${fileExt}`;

  if (isImage && sharp) {
    try {
      finalBuffer = await sharp(rawBuffer)
        .rotate()
        .resize({
          width: 1600,
          height: 1600,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 80, effort: 4 })
        .toBuffer();

      savedFilename = `${baseName}_${Date.now()}.webp`;
      console.log(`[Image Upload] Optimized ${filename} (${(rawBuffer.length / 1024).toFixed(1)} KB -> ${(finalBuffer.length / 1024).toFixed(1)} KB WebP)`);
    } catch (sharpError) {
      console.warn("Sharp compression failed, falling back to raw buffer:", sharpError.message);
      finalBuffer = rawBuffer;
    }
  }

  const filepath = path.join(serverUploadsDir, savedFilename);
  fs.writeFileSync(filepath, finalBuffer);

  // Mirror to client public/uploads if directory exists (dev convenience)
  try {
    if (fs.existsSync(path.join(__dirname, "../client/public"))) {
      if (!fs.existsSync(clientUploadsDir)) {
        fs.mkdirSync(clientUploadsDir, { recursive: true });
      }
      fs.writeFileSync(path.join(clientUploadsDir, savedFilename), finalBuffer);
    }
  } catch (mirrorErr) {
    // Ignore mirror error on production VPS
  }

  return `/uploads/${savedFilename}`;
}

// Authenticated upload route (Admin & logged-in users)
app.post(["/api/upload", "/upload"], protect, uploadLimiter, async (req, res) => {
  try {
    const relativeUrl = await saveUploadedMedia({
      filename: req.body?.filename,
      base64: req.body?.base64,
      allowedExts: ALLOWED_UPLOAD_EXTS,
      maxBytes: 75 * 1024 * 1024,
    });
    return res.status(200).json({ url: relativeUrl });
  } catch (error) {
    console.error("Upload error:", error);
    return res.status(error.statusCode || 500).json({ message: error.message || "Server error during upload" });
  }
});

// Rate-limited public upload route specifically for return/exchange unboxing video proof
app.post(["/api/upload/return-proof", "/upload/return-proof"], returnProofUploadLimiter, async (req, res) => {
  try {
    const relativeUrl = await saveUploadedMedia({
      filename: req.body?.filename,
      base64: req.body?.base64,
      allowedExts: [".mp4", ".mov", ".webm", ".jpg", ".jpeg", ".png", ".webp"],
      maxBytes: 35 * 1024 * 1024,
    });
    return res.status(200).json({ url: relativeUrl });
  } catch (error) {
    console.error("Return proof upload error:", error);
    return res.status(error.statusCode || 500).json({ message: error.message || "Server error during upload" });
  }
});

app.get(["/api/health", "/health"], (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mount routes with /api prefix (standard direct calls)
app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/tags", tagRoutes);
app.use("/api/purposes", purposeRoutes);
app.use("/api/finishes", finishRoutes);
app.use("/api", orderRoutes);
app.use("/api/admin", offerRoutes);
app.use("/api", navMenuRoutes);
app.use("/api", bannerRoutes);
app.use("/api", videoRoutes);
app.use("/api/pages", pageRoutes);
app.use("/api/inquiries", inquiryRoutes);

// ALSO mount routes without /api prefix (for Nginx reverse proxies that strip /api)
app.use("/auth", authRoutes);
app.use("/products", productRoutes);
app.use("/cart", cartRoutes);
app.use("/categories", categoryRoutes);
app.use("/tags", tagRoutes);
app.use("/purposes", purposeRoutes);
app.use("/finishes", finishRoutes);
app.use("/admin", offerRoutes);
app.use("/", orderRoutes);
app.use("/", navMenuRoutes);
app.use("/", bannerRoutes);
app.use("/", videoRoutes);
app.use("/pages", pageRoutes);
app.use("/inquiries", inquiryRoutes);

app.use(notFound);

app.use(errorHandler);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`MurtiPuja API running on port ${PORT} [${process.env.NODE_ENV || "development"}]`);
});
