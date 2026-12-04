const User = require("../models/User");
const Otp = require("../models/Otp");
const Product = require("../models/Product");
const generateToken = require("../utils/generateToken");
const { sendWhatsAppMessage } = require("../utils/whatsappService");
const { validateAddressAndServiceability } = require("../utils/addressValidation");
const {
  generateOtp,
  hashOtp,
  compareOtp,
  getExpiryDate,
  sendOtpSms,
  sendOtpWhatsApp,
  sendOtpDispatch,
  OtpDeliveryError,
} = require("../utils/otpService");


const PHONE_REGEX = /^[6-9]\d{9}$/; // basic Indian 10-digit mobile validation

/**
 * POST /api/auth/send-otp
 * body: { phone }
 */
async function sendOtp(req, res, next) {
  try {
    const { phone } = req.body;

    if (!phone || !PHONE_REGEX.test(phone)) {
      return res.status(400).json({ message: "Please provide a valid 10-digit mobile number" });
    }

    // Remove any previous unexpired OTPs for this number before issuing a new one
    await Otp.deleteMany({ phone });

    const otp = generateOtp();
    const hashedOtp = await hashOtp(otp);

    await Otp.create({
      phone,
      hashedOtp,
      expiresAt: getExpiryDate(),
    });

    // Always write generated OTP to otp.log and PM2 console for seamless monitoring
    const fs = require("fs");
    const path = require("path");
    try {
      fs.writeFileSync(
        path.join(__dirname, "..", "otp.log"),
        `Latest OTP for ${phone}: ${otp} (Time: ${new Date().toLocaleTimeString("en-IN")})\n`
      );
    } catch (e) {}

    console.log(`\n========================================\n🔑 [MURTIPUJA OTP] Phone: +91 ${phone}\n👉 Generated OTP: ${otp}\n========================================\n`);

    // Fetch existing customer name if available
    const existingUser = await User.findOne({ phone }).select("name");
    const customerName = existingUser?.name || "Customer";

    try {
      await sendOtpDispatch(phone, otp, customerName);
    } catch (deliveryError) {
      console.error(`[OTP Error] Failed to send OTP to ${phone}:`, deliveryError.message, deliveryError.providerResponse || "");
      
      if (process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_FALLBACK === "true") {
        console.warn(`[OTP NOTE] Delivery failed (${deliveryError.message}), but allowing generated OTP for testing.`);
        return res.status(200).json({
          message: `OTP sent (Dev/Log mode: ${otp})`,
          devOtp: otp,
        });
      }

      // In production, return clean descriptive message
      return res.status(400).json({
        message: deliveryError.message || "Could not deliver OTP. Please check your connection and try again.",
      });
    }

    return res.status(200).json({
      message: "OTP sent successfully to your WhatsApp",
      ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
    });

  } catch (error) {
    console.error("[sendOtp unhandled error]:", error);
    return res.status(400).json({ message: error.message || "Failed to process OTP request" });
  }
}

/**
 * POST /api/auth/verify-otp
 * body: { phone, otp }
 */
async function verifyOtp(req, res, next) {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({ message: "Phone and OTP are required" });
    }

    const otpRecord = await Otp.findOne({ phone }).sort({ createdAt: -1 });

    if (!otpRecord || new Date() > new Date(otpRecord.expiresAt)) {
      if (otpRecord) await Otp.deleteMany({ phone });
      return res.status(400).json({
        expired: true,
        message: "OTP has expired. Please click 'Resend OTP' to request a new code.",
      });
    }

    if (otpRecord.attempts >= 5) {
      await Otp.deleteMany({ phone });
      return res.status(429).json({ message: "Too many incorrect attempts. Please request a new OTP." });
    }

    const isMatch = await compareOtp(otp, otpRecord.hashedOtp);
    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ message: "Incorrect OTP" });
    }

    // OTP correct — clean up, then find or create the user
    await Otp.deleteMany({ phone });

    let user = await User.findOne({ phone });
    let isNewUser = false;

    if (!user) {
      user = await User.create({ phone, phoneVerified: true, authProvider: "otp" });
      isNewUser = true;
    } else if (!user.phoneVerified) {
      user.phoneVerified = true;
      await user.save();
    }

    // If user exists but hasn't set an email yet, treat as needing the email step
    if (!user.email) {
      isNewUser = true;
    }

    const token = generateToken(user);

    return res.status(200).json({
      token,
      isNewUser,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        isNewUser,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Returns the logged-in user's profile (requires `protect` middleware)
 */
async function getMe(req, res) {
  const { _id, name, phone, email, role, addresses, wishlist } = req.user;
  res.status(200).json({ id: _id, name, phone, email, role, addresses, wishlist });
}

async function toggleWishlist(req, res, next) {
  try {
    const { productId } = req.body;
    if (!productId) {
      return res.status(400).json({ message: "Product ID is required" });
    }

    const user = req.user;
    const index = user.wishlist.indexOf(productId);
    let isAdded = false;

    if (index === -1) {
      user.wishlist.push(productId);
      isAdded = true;
    } else {
      user.wishlist.splice(index, 1);
    }

    await user.save();

    // Send WhatsApp notification if a product was added and the user is logged in
    if (isAdded && user.phone) {
      const clientBaseUrl = (process.env.CLIENT_URL || "https://murtipuja.com").replace(/\/+$/, "");
      Product.findById(productId)
        .then((product) => {
          if (product) {
            const messageText = `Hi ${user.name || "Customer"},\n\nYou have added "${product.title}" to your Favorites ❤️ on MurtiPuja. Check your wishlist here: ${clientBaseUrl}/wishlist`;
            sendWhatsAppMessage(user.phone, messageText).catch((err) => {
              console.error("Failed to send WhatsApp wishlist notification:", err.message);
            });
          }
        })
        .catch((err) => {
          console.error("Failed to fetch product for WhatsApp notification:", err.message);
        });
    }

    return res.status(200).json(user.wishlist);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/auth/profile
 * body: { email, name }
 * Requires `protect` middleware
 */
async function updateProfile(req, res, next) {
  try {
    const { email, name } = req.body;
    const user = req.user;

    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const cleanEmail = email.toLowerCase().trim();
      if (!emailRegex.test(cleanEmail)) {
        return res.status(400).json({ message: "Please provide a valid email address" });
      }

      // Check if another user already has this email
      const existingUser = await User.findOne({ email: cleanEmail, _id: { $ne: user._id } });
      if (existingUser) {
        return res.status(400).json({ message: "This email is already associated with another account" });
      }

      user.email = cleanEmail;
    }

    if (name && typeof name === "string") {
      user.name = name.trim();
    }

    await user.save();

    return res.status(200).json({
      message: "Profile updated successfully",
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/addresses
 * Returns saved addresses for the authenticated user
 */
async function getAddresses(req, res, next) {
  try {
    const user = req.user;
    return res.status(200).json(user.addresses || []);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/addresses
 * Add a new delivery address
 */
async function addAddress(req, res, next) {
  try {
    const user = req.user;
    const { fullName, name, phone, label, addressLine1, addressLine2, city, state, pincode, isDefault } = req.body;

    const validation = await validateAddressAndServiceability({
      addressLine1,
      city,
      state,
      pincode,
      phone: phone || user.phone,
      requirePhone: true,
    });
    if (!validation.valid) {
      return res.status(400).json({ message: validation.message });
    }

    const hasAddresses = user.addresses && user.addresses.length > 0;
    const shouldBeDefault = isDefault || !hasAddresses;

    if (shouldBeDefault && user.addresses) {
      user.addresses.forEach((addr) => {
        addr.isDefault = false;
      });
    }

    const newAddress = {
      fullName: (fullName || name || user.name || "").trim(),
      phone: validation.cleanPhone || (phone || user.phone || "").trim(),
      label: label || "Home",
      addressLine1: addressLine1.trim(),
      addressLine2: (addressLine2 || "").trim(),
      city: city.trim(),
      state: state.trim(),
      pincode: validation.cleanPin,
      country: "India",
      isDefault: shouldBeDefault,
    };

    user.addresses.push(newAddress);
    await user.save();

    return res.status(201).json({
      message: "Address saved successfully",
      addresses: user.addresses,
      address: user.addresses[user.addresses.length - 1],
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/auth/addresses/:id
 * Update an existing address
 */
async function updateAddress(req, res, next) {
  try {
    const user = req.user;
    const addressId = req.params.id;
    const { fullName, name, phone, label, addressLine1, addressLine2, city, state, pincode, isDefault } = req.body;

    const address = user.addresses.id(addressId);
    if (!address) {
      return res.status(404).json({ message: "Address not found" });
    }

    const validation = await validateAddressAndServiceability({
      addressLine1: addressLine1 !== undefined ? addressLine1 : address.addressLine1,
      city: city !== undefined ? city : address.city,
      state: state !== undefined ? state : address.state,
      pincode: pincode !== undefined ? pincode : address.pincode,
      phone: phone !== undefined ? phone : address.phone,
      requirePhone: false,
    });
    if (!validation.valid) {
      return res.status(400).json({ message: validation.message });
    }

    if (isDefault) {
      user.addresses.forEach((addr) => {
        addr.isDefault = false;
      });
      address.isDefault = true;
    }

    if (fullName !== undefined || name !== undefined) address.fullName = (fullName || name || "").trim();
    if (phone !== undefined) address.phone = validation.cleanPhone || phone.trim();
    if (label) address.label = label;
    if (addressLine1) address.addressLine1 = addressLine1.trim();
    if (addressLine2 !== undefined) address.addressLine2 = addressLine2.trim();
    if (city) address.city = city.trim();
    if (state) address.state = state.trim();
    if (pincode) address.pincode = validation.cleanPin;

    await user.save();

    return res.status(200).json({
      message: "Address updated successfully",
      addresses: user.addresses,
      address,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/auth/addresses/:id
 * Delete a saved address
 */
async function deleteAddress(req, res, next) {
  try {
    const user = req.user;
    const addressId = req.params.id;

    const addressIndex = user.addresses.findIndex((a) => a._id.toString() === addressId);
    if (addressIndex === -1) {
      return res.status(404).json({ message: "Address not found" });
    }

    const wasDefault = user.addresses[addressIndex].isDefault;
    user.addresses.splice(addressIndex, 1);

    // If deleted address was default, make the first remaining address default
    if (wasDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }

    await user.save();

    return res.status(200).json({
      message: "Address removed successfully",
      addresses: user.addresses,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/auth/addresses/:id/default
 * Set an address as default
 */
async function setDefaultAddress(req, res, next) {
  try {
    const user = req.user;
    const addressId = req.params.id;

    const address = user.addresses.id(addressId);
    if (!address) {
      return res.status(404).json({ message: "Address not found" });
    }

    user.addresses.forEach((addr) => {
      addr.isDefault = false;
    });
    address.isDefault = true;

    await user.save();

    return res.status(200).json({
      message: "Default address updated",
      addresses: user.addresses,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/customers
 * List all customers with aggregated order stats (Admin only)
 */
async function getCustomers(req, res, next) {
  try {
    const Order = require("../models/Order");
    const customers = await User.find({ role: { $ne: "admin" } })
      .select("name email phone createdAt addresses")
      .sort({ createdAt: -1 })
      .lean();

    const orderStats = await Order.aggregate([
      { $match: { paymentStatus: { $in: ["paid", "refunded"] } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$user",
          ordersCount: { $sum: 1 },
          totalSpent: { $sum: "$totalAmount" },
          lastOrderAt: { $max: "$createdAt" },
          lastShippingAddress: { $first: "$shippingAddress" },
        },
      },
    ]);

    const statsMap = new Map(orderStats.map((s) => [String(s._id), s]));
    const enriched = customers.map((c) => {
      const stat = statsMap.get(String(c._id));
      const fallbackName =
        c.name ||
        c.addresses?.find((a) => a.fullName)?.fullName ||
        stat?.lastShippingAddress?.fullName ||
        "";
      return {
        ...c,
        name: fallbackName || c.name || "",
        ordersCount: stat?.ordersCount || 0,
        totalSpent: stat?.totalSpent || 0,
        lastOrderAt: stat?.lastOrderAt || null,
        lastShippingAddress: stat?.lastShippingAddress || null,
      };
    });

    return res.status(200).json(enriched);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/admins
 * List all users with role "admin"
 */
async function getAdmins(req, res, next) {
  try {
    const admins = await User.find({ role: "admin" })
      .select("name email phone role createdAt updatedAt")
      .sort({ createdAt: -1 });
    return res.status(200).json(admins);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/admins
 * Promote or create an admin by mobile number
 * body: { phone, name, email }
 */
async function addAdmin(req, res, next) {
  try {
    const { phone, name, email } = req.body;
    if (!phone) {
      return res.status(400).json({ message: "Mobile number is required" });
    }

    const cleanPhone = String(phone).replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      return res.status(400).json({ message: "Please provide a valid 10-digit mobile number" });
    }
    const standardPhone = cleanPhone.length === 10 ? cleanPhone : cleanPhone.slice(-10);

    let user = await User.findOne({
      $or: [{ phone: standardPhone }, { phone: `91${standardPhone}` }]
    });

    if (user) {
      user.role = "admin";
      user.phoneVerified = true;
      if (name && name.trim()) user.name = name.trim();
      if (email && email.trim()) user.email = email.trim().toLowerCase();
      await user.save();
    } else {
      user = await User.create({
        phone: standardPhone,
        name: name?.trim() || "Admin",
        email: email?.trim()?.toLowerCase() || undefined,
        role: "admin",
        phoneVerified: true,
        authProvider: "otp"
      });
    }

    return res.status(200).json({
      message: `Admin access granted to ${user.phone}`,
      admin: {
        _id: user._id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/auth/admins/:id
 * Revoke admin access (demote back to customer)
 */
async function removeAdmin(req, res, next) {
  try {
    const targetUserId = req.params.id;

    if (req.user._id.toString() === targetUserId) {
      return res.status(400).json({ message: "You cannot revoke your own admin access." });
    }

    const user = await User.findById(targetUserId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.role = "customer";
    await user.save();

    return res.status(200).json({
      message: `Admin access revoked for ${user.phone}. Role changed to customer.`
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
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
};

