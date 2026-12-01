const express = require("express");
const router = express.Router();
const Inquiry = require("../models/Inquiry");
const { protect, adminOnly } = require("../middleware/auth");
const { publicInquiryLimiter } = require("../middleware/rateLimiter");
const { sendInquiryAckEmail } = require("../utils/emailService");

// POST /api/inquiries (Public bulk inquiry or contact support submission)
router.post("/", publicInquiryLimiter, async (req, res) => {
  try {
    const {
      type = "bulk",
      name,
      phone,
      email,
      subject,
      productTitle,
      productSlug,
      productId,
      variantDetails,
      quantity,
      occasion,
      notes,
    } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ message: "Name and Phone number are required." });
    }

    const inquiryType = type === "contact" ? "contact" : "bulk";
    const inquiry = await Inquiry.create({
      type: inquiryType,
      name: String(name).trim(),
      phone: String(phone).trim(),
      email: email ? String(email).trim() : "",
      subject: subject ? String(subject).trim() : "",
      productTitle:
        productTitle ||
        (inquiryType === "contact" ? subject || "Customer Support Message" : "General Bulk Inquiry"),
      productSlug: productSlug || "",
      productId: productId || null,
      variantDetails: variantDetails || "",
      quantity: quantity || (inquiryType === "contact" ? "1" : "10+"),
      occasion: occasion || (inquiryType === "contact" ? "Customer Support" : "Corporate / Bulk Gifting"),
      notes: notes || "",
    });

    sendInquiryAckEmail(inquiry);

    res.status(201).json({ success: true, inquiry });
  } catch (err) {
    console.error("Failed to save inquiry:", err);
    res.status(500).json({ message: "Failed to submit inquiry", error: err.message });
  }
});

// GET /api/inquiries (Admin only)
router.get("/", protect, adminOnly, async (req, res) => {
  try {
    const filter = {};
    if (req.query.type && ["bulk", "contact"].includes(req.query.type)) {
      filter.type = req.query.type;
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }
    const inquiries = await Inquiry.find(filter).sort({ createdAt: -1 });
    res.json(inquiries);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// PATCH /api/inquiries/:id (Admin only - update status or admin notes)
router.patch("/:id", protect, adminOnly, async (req, res) => {
  try {
    const { status, adminNotes } = req.body;
    const updates = {};
    if (status) updates.status = status;
    if (adminNotes !== undefined) updates.adminNotes = String(adminNotes).trim();

    const inquiry = await Inquiry.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!inquiry) {
      return res.status(404).json({ message: "Inquiry not found" });
    }
    res.json({ success: true, inquiry });
  } catch (err) {
    res.status(500).json({ message: "Failed to update inquiry", error: err.message });
  }
});

// DELETE /api/inquiries/:id (Admin only)
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    const deleted = await Inquiry.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: "Inquiry not found" });
    }
    res.json({ success: true, message: "Inquiry deleted" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete inquiry", error: err.message });
  }
});

module.exports = router;
