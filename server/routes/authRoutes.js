const express = require("express");
const router = express.Router();
const {
  sendOtp,
  verifyOtp,
  getMe,
  toggleWishlist,
  updateProfile,
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  getAdmins,
  addAdmin,
  removeAdmin,
  getCustomers,
} = require("../controllers/authController");
const { protect, adminOnly } = require("../middleware/auth");
const { otpRequestLimiter, otpVerifyLimiter } = require("../middleware/rateLimiter");

router.post("/send-otp", otpRequestLimiter, sendOtp);
router.post("/verify-otp", otpVerifyLimiter, verifyOtp);
router.get("/me", protect, getMe);
router.put("/profile", protect, updateProfile);
router.post("/wishlist/toggle", protect, toggleWishlist);

// Address Book management routes
router.get("/addresses", protect, getAddresses);
router.post("/addresses", protect, addAddress);
router.put("/addresses/:id", protect, updateAddress);
router.delete("/addresses/:id", protect, deleteAddress);
router.put("/addresses/:id/default", protect, setDefaultAddress);

// Admin Team & Customer management routes (Admin only)
router.get("/customers", protect, adminOnly, getCustomers);
router.get("/admins", protect, adminOnly, getAdmins);
router.post("/admins", protect, adminOnly, addAdmin);
router.delete("/admins/:id", protect, adminOnly, removeAdmin);

module.exports = router;

