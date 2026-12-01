# MurtiPuja — Full-Stack E-Commerce Platform

A full-stack Next.js 14 + Express + MongoDB e-commerce storefront and operations panel for **MurtiPuja** (precision 3D-printed sacred murtis, consecrated and handcrafted in Surat, India).

## Core Architecture

- **Frontend (`client/`)**: Next.js 14 App Router, Tailwind CSS, SSR/ISR SEO (`generateMetadata`, JSON-LD, dynamic `sitemap.xml` & `robots.txt`), `AuthContext`, `CartContext` (guest + user cart merge), `WishlistContext`.
- **Backend (`server/`)**: Node.js + Express + MongoDB/Mongoose, JWT authentication, MSG91 WhatsApp/SMS OTP, Razorpay prepaid checkout + server webhook, Shiprocket & Delhivery logistics integration, automated promotion expiry sync & shipment tracking cron, sharp WebP image optimization, and transactional email service.

## Key Features

- **Authentication & Accounts**: Mobile OTP login via MSG91 WhatsApp/SMS, JWT sessions, saved address book, wishlist, order history, and downloadable GST tax invoices (`/account/orders/[id]/invoice`).
- **Catalog & Storefront**: Dynamic home banners (hero/middle/footer), deity/series showcases, video reels carousel, multi-variant (size & finish) selector, pincode serviceability & delivery estimator, combo offers, coupons, automatic cart offers, search modal, and filtered catalog (`/products`).
- **Checkout & Payments**: 100% prepaid Razorpay checkout with automatic guest-to-user cart merge on login, server-side signature verification, and `POST /api/payment/razorpay/webhook` fallback.
- **Logistics & Post-Order**: Delhivery & Shiprocket order booking, AWB/label generation, scheduled pickups, tracking webhooks, public order tracking (`/track-order`), and unboxing-video-verified Return & Exchange workflow (`/return-and-exchange`, `/track-return`).
- **Bulk & Support**: Corporate/bulk inquiry portal (`/bulk-inquiry`, `/custom-bulk-orders`) and Contact Us support ticket form (`/contact`) persisted in MongoDB.
- **CMS & Policies**: Admin-editable dynamic pages (`about`, `contact`, `faqs`, `shipping-policy`, `refund-policy`, `terms`, `privacy-policy`).
- **Admin Dashboard (`/admin`)**: Revenue/order analytics, low-stock alerts, order management + CSV export, damage/return claims review, inquiries & contact leads inbox, customers directory, full catalog/variant/CMS CRUD, and shipping label printing (`/admin/print-label/[id]`).

## 1. Backend Setup

```bash
cd server
npm install
cp .env.example .env
```

Configure `server/.env` (MongoDB URI, `JWT_SECRET`, `CLIENT_URL`, MSG91, Razorpay, Delhivery, and optional Resend/Brevo email keys), then run:

```bash
npm run dev
```

Health check: `GET http://localhost:5000/api/health`

Run backend tests:

```bash
npm test
```

## 2. Frontend Setup

```bash
cd client
npm install
cp .env.local.example .env.local
npm run dev
```

Frontend runs on `http://localhost:3000`.
