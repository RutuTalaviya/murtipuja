const express = require("express");
const router = express.Router();
const {
  validateCoupon,
  createOrder,
  verifyRazorpayPayment,
  getMyOrders,
  getOrderById,
  cancelMyOrder,
  createReturnRequest,
  payExchangeDifference,
  getAllOrders,
  updateOrderStatus,
  reviewReturnRequest,
  markReturnReceived,
  getAdminDashboard,
  getAdminRefundReport,
  handleShiprocketWebhook,
  syncOrderShipping,
  pushOrderToShiprocket,
  generateShiprocketAwbHandler,
  generateShiprocketLabelHandler,
  confirmAllPlacedOrders,
  trackOrderPublic,
  pushOrderToDelhivery,
  syncDelhiveryTracking,
  getDelhiveryLabel,
  scheduleDelhiveryPickupHandler,
  handleDelhiveryWebhook,
  discardPendingOrder,
  adminCancelOrderHandler,
  handleRazorpayWebhook,
  checkPincodeServiceability,
} = require("../controllers/orderController");
const { protect, adminOnly, optionalAuth } = require("../middleware/auth");

// Public / Semi-public coupon validation
router.post("/coupons/validate", protect, validateCoupon);

// Order Tracking with optional auth check
router.post("/orders/track-public", optionalAuth, trackOrderPublic);

// Orders & Checkout
router.post("/orders/create", protect, createOrder);
router.post("/payment/razorpay/verify", protect, verifyRazorpayPayment);
router.delete("/orders/:id/discard", protect, discardPendingOrder);

// Customer Account Orders
router.get("/orders/my-orders", protect, getMyOrders);
router.get("/orders/:id", protect, getOrderById);
router.post("/orders/:id/cancel", protect, cancelMyOrder);
router.post("/orders/:id/return-request", protect, createReturnRequest);
router.post("/orders/:id/return-request/pay-difference", protect, payExchangeDifference);

// Admin dashboard & Order management
router.get("/admin/orders", protect, adminOnly, getAllOrders);
router.put("/admin/orders/confirm-all", protect, adminOnly, confirmAllPlacedOrders);
router.put("/orders/:id/status", protect, adminOnly, updateOrderStatus);
router.post("/admin/orders/:id/cancel", protect, adminOnly, adminCancelOrderHandler);
router.put("/orders/:id/return-request/review", protect, adminOnly, reviewReturnRequest);
router.put("/orders/:id/return-request/receive", protect, adminOnly, markReturnReceived);
router.get("/admin/dashboard", protect, adminOnly, getAdminDashboard);
router.get("/admin/refund-report", protect, adminOnly, getAdminRefundReport);

// Shiprocket Shipping
router.post("/admin/orders/:id/sync-shipping", protect, adminOnly, syncOrderShipping);
router.post("/admin/orders/:id/push-shiprocket", protect, adminOnly, pushOrderToShiprocket);
router.post("/admin/orders/:id/generate-awb", protect, adminOnly, generateShiprocketAwbHandler);
router.post("/admin/orders/:id/generate-label", protect, adminOnly, generateShiprocketLabelHandler);

// Delhivery One Logistics Endpoints
router.post("/admin/orders/:id/delhivery/ship", protect, adminOnly, pushOrderToDelhivery);
router.post("/admin/orders/:id/delhivery/track", protect, adminOnly, syncDelhiveryTracking);
router.get("/admin/orders/:id/delhivery/label", protect, adminOnly, getDelhiveryLabel);
router.post("/admin/orders/:id/delhivery/pickup", protect, adminOnly, scheduleDelhiveryPickupHandler);
router.post("/admin/orders/:id/delhivery/cancel", protect, adminOnly, adminCancelOrderHandler);

// Logistics Webhooks & Public Pincode Check
router.post("/shipping/shiprocket/webhook", handleShiprocketWebhook);
router.post("/shipping/delhivery/webhook", handleDelhiveryWebhook);
router.post("/payment/razorpay/webhook", handleRazorpayWebhook);
router.get("/shipping/serviceability", checkPincodeServiceability);

module.exports = router;

