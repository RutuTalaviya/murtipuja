const Order = require("../models/Order");
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const Coupon = require("../models/Coupon");
const User = require("../models/User");
const razorpay = require("../config/razorpay");
const crypto = require("crypto");
const { calculateCartDiscounts } = require("../utils/discountCalculator");
const { syncExpiredPromotions } = require("../utils/promotionExpirySync");
const { sendWhatsAppMessage, sendWhatsAppTemplate } = require("../utils/whatsappService");
const { sendOrderConfirmationEmail, sendOrderStatusEmail } = require("../utils/emailService");
const { checkDelhiveryPincode } = require("../utils/delhivery");
const { validateAddressAndServiceability, PINCODE_REGEX } = require("../utils/addressValidation");

/**
 * Automated WhatsApp Notification Dispatcher for Order Lifecycle Milestones
 */
async function sendOrderStatusWhatsApp(order, newStatus) {
  try {
    const phone = order.shippingAddress?.phone || order.user?.phone;
    if (!phone) return;

    const customerName = order.shippingAddress?.fullName || order.user?.name || "Customer";
    const awb = order.delhiveryWaybill || order.awbNumber || order.trackingId || "";
    const clientBaseUrl = (process.env.CLIENT_URL || "https://murtipuja.com").replace(/\/+$/, "");
    const trackingUrl = `${clientBaseUrl}/track-order?orderId=${order.orderNumber}`;

    switch (newStatus) {
      case "confirmed":
      case "placed": {
        // Template: order_confirmed ({{1}}: Name, {{2}}: OrderID, {{3}}: Product(s), {{4}}: Size & Finish, {{5}}: Amount, {{6}}: TrackingUrl)
        const itemsList = Array.isArray(order.items) ? order.items : [];
        const productSummary =
          itemsList
            .map((item) => `${item.title || "Sacred Murti"} (x${item.quantity || 1})`)
            .join(", ")
            .slice(0, 200) || "Sacred Murti";
        const variantSummary =
          itemsList
            .map((item) => `${item.size || "Standard"} / ${item.finish || "Classic"}`)
            .join(", ")
            .slice(0, 200) || "Standard";

        await sendWhatsAppTemplate(phone, "order_confirmed", [
          customerName,
          order.orderNumber,
          productSummary,
          variantSummary,
          order.totalAmount,
          trackingUrl,
        ]);
        break;
      }

      case "shipped":
        // Template: order_shipped ({{1}}: Name, {{2}}: OrderID, {{3}}: Courier, {{4}}: AWB, {{5}}: TrackingUrl)
        await sendWhatsAppTemplate(phone, "order_shipped", [
          customerName,
          order.orderNumber,
          order.courierPartner || "Delhivery Express",
          awb || "Tracking in Progress",
          trackingUrl,
        ]);
        break;

      case "delivered":
        // Template: order_delivered ({{1}}: Name, {{2}}: OrderID)
        await sendWhatsAppTemplate(phone, "order_delivered", [
          customerName,
          order.orderNumber,
        ]);
        break;

      case "out_for_delivery":
        await sendWhatsAppMessage(
          phone,
          `Hello ${customerName}, your MurtiPuja order #${order.orderNumber} is out for delivery today. Please keep in touch with the courier delivery partner.`
        );
        break;

      case "cancelled": {
        // Template: order_cancelled ({{1}}: Name, {{2}}: OrderID, {{3}}: Summary/Reason, {{4}}: TrackingUrl)
        const cancelSummary =
          order.paymentStatus === "refunded"
            ? `Full refund of INR ${order.totalAmount} initiated (credits within 3-5 business days)`
            : order.cancellationReason || "Cancelled as requested";
        await sendWhatsAppTemplate(phone, "order_cancelled", [
          customerName,
          order.orderNumber,
          cancelSummary,
          trackingUrl,
        ]);
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.warn(`[WhatsApp Notification] Failed for order ${order.orderNumber} (${newStatus}):`, err.message);
  }
}

/**
 * Automated WhatsApp Notification for Return / Exchange Lifecycle
 * Template: return_status_update ({{1}}: Name, {{2}}: OrderID, {{3}}: RequestType, {{4}}: StatusNote, {{5}}: ReturnTrackUrl)
 */
async function sendReturnWhatsApp(order, statusNote) {
  try {
    const phone = order.shippingAddress?.phone || order.user?.phone;
    if (!phone) return;

    const customerName = order.shippingAddress?.fullName || order.user?.name || "Customer";
    const reqType = order.returnRequest?.requestType === "exchange" ? "Exchange Request" : "Return Request";
    const clientBaseUrl = (process.env.CLIENT_URL || "https://murtipuja.com").replace(/\/+$/, "");
    const returnTrackUrl = `${clientBaseUrl}/return-and-exchange/track`;

    await sendWhatsAppTemplate(phone, "return_status_update", [
      customerName,
      order.orderNumber,
      reqType,
      statusNote || "Return request updated",
      returnTrackUrl,
    ]);
  } catch (err) {
    console.warn(`[WhatsApp Return Notification] Failed for order ${order.orderNumber}:`, err.message);
  }
}

/**
 * Automated WhatsApp Notification when a Razorpay Refund is Initiated
 * Template: refund_processed ({{1}}: Name, {{2}}: OrderID, {{3}}: AmountINR, {{4}}: RefundID, {{5}}: Reason)
 */
async function sendRefundWhatsApp(order, { amount, refundId, reason }) {
  try {
    const phone = order.shippingAddress?.phone || order.user?.phone;
    if (!phone) return;

    const customerName = order.shippingAddress?.fullName || order.user?.name || "Customer";
    const refundAmt = Number(amount ?? order.totalAmount ?? 0);

    await sendWhatsAppTemplate(phone, "refund_processed", [
      customerName,
      order.orderNumber,
      refundAmt,
      refundId || "Initiated via Razorpay",
      reason || "Order refund processed",
    ]);
  } catch (err) {
    console.warn(`[WhatsApp Refund Notification] Failed for order ${order.orderNumber}:`, err.message);
  }
}

/**
 * POST /api/coupons/validate
 * body: { code, orderValue }
 */
async function validateCoupon(req, res, next) {
  try {
    const { code, orderValue } = req.body;
    if (!code) {
      return res.status(400).json({ message: "Coupon code is required" });
    }

    await syncExpiredPromotions();

    const cleanCode = code.toUpperCase().trim();
    const coupon = await Coupon.findOne({
      code: cleanCode,
      isActive: true,
      $or: [{ expiryDate: { $gt: new Date() } }, { expiryDate: null }],
    });

    if (!coupon) {
      const rawCoupon = await Coupon.findOne({ code: cleanCode });
      if (!rawCoupon) {
        return res.status(404).json({ message: `Coupon code '${cleanCode}' is invalid` });
      }
      return res.status(400).json({ message: `Coupon code '${cleanCode}' has expired or is paused` });
    }

    if (orderValue < coupon.minOrderValue) {
      return res.status(400).json({
        message: `Minimum order value of ₹${coupon.minOrderValue} is required to use this coupon`,
      });
    }

    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({ message: `Coupon code '${cleanCode}' usage limit has been reached` });
    }

    return res.status(200).json(coupon);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/orders/create
 * body: { shippingAddress, billingAddress, couponCode, offerId, returnPolicyAcknowledged }
 */
async function createOrder(req, res, next) {
  try {
    const { shippingAddress, billingAddress, couponCode, offerId, returnPolicyAcknowledged } = req.body;

    if (!returnPolicyAcknowledged) {
      return res.status(400).json({
        message: "You must acknowledge and agree to the unboxing video policy.",
      });
    }

    if (!shippingAddress) {
      return res.status(400).json({ message: "Shipping address is required." });
    }

    const shippingValidation = await validateAddressAndServiceability({
      addressLine1: shippingAddress.addressLine1,
      city: shippingAddress.city,
      state: shippingAddress.state,
      pincode: shippingAddress.pincode,
      phone: shippingAddress.phone || req.user?.phone,
      requirePhone: true,
    });
    if (!shippingValidation.valid) {
      return res.status(400).json({ message: shippingValidation.message });
    }
    shippingAddress.pincode = shippingValidation.cleanPin;
    shippingAddress.phone = shippingValidation.cleanPhone;

    if (billingAddress && billingAddress.pincode) {
      const cleanBillPin = String(billingAddress.pincode).trim();
      if (!PINCODE_REGEX.test(cleanBillPin)) {
        return res.status(400).json({ message: "Please enter a valid 6-digit Indian billing PIN code." });
      }
      if (cleanBillPin !== shippingValidation.cleanPin) {
        const billingValidation = await validateAddressAndServiceability({
          addressLine1: billingAddress.addressLine1 || shippingAddress.addressLine1,
          city: billingAddress.city || shippingAddress.city,
          state: billingAddress.state || shippingAddress.state,
          pincode: cleanBillPin,
          phone: billingAddress.phone || shippingValidation.cleanPhone,
          requirePhone: false,
        });
        if (!billingValidation.valid) {
          return res.status(400).json({
            message: billingValidation.message.replace("Delivery is currently not serviceable", "Billing PIN code could not be verified as serviceable"),
          });
        }
        billingAddress.pincode = billingValidation.cleanPin;
      }
    }

    // 1. Fetch user's cart
    const cart = await Cart.findOne({ user: req.user._id }).populate("items.product");
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ message: "Your cart is empty" });
    }

    // 2. Validate products, prices, and stock
    const orderItems = [];

    for (const item of cart.items) {
      const product = item.product;
      if (!product) {
        return res.status(400).json({ message: `Product not found` });
      }

      const variant = product.variants.find((v) => v.sku === item.variantSku);
      if (!variant) {
        return res.status(400).json({ message: `Variant SKU ${item.variantSku} not found` });
      }

      if (variant.stock < item.quantity) {
        return res.status(400).json({
          message: `Product '${product.title}' (${variant.size}/${variant.finish}) is out of stock. Available: ${variant.stock}`,
        });
      }

      const price = Boolean(product.isOnSale && variant.discountPrice && variant.discountPrice < variant.price)
        ? variant.discountPrice
        : variant.price;

      orderItems.push({
        product: product._id,
        variantSku: item.variantSku,
        title: product.title,
        image: product.images?.[0]?.url || "",
        size: variant.size,
        finish: variant.finish,
        price,
        quantity: item.quantity,
      });
    }

    // 3. Run discount calculation utility
    const calculations = await calculateCartDiscounts(cart.items, couponCode, offerId);

    if (couponCode && calculations.couponError) {
      return res.status(400).json({ message: calculations.couponError });
    }

    if (offerId && calculations.offerError) {
      return res.status(400).json({ message: calculations.offerError });
    }


    const {
      subtotal,
      shippingFee,
      totalDiscount,
      comboDiscount,
      autoOfferDiscount,
      tax,
      totalAmount,
      appliedCombos,
      appliedOffers,
      appliedCouponCode,
    } = calculations;

    // 6. Generate order number (MP-YYYY-Random)
    const year = new Date().getFullYear();
    const rand = Math.floor(10000 + Math.random() * 90000); // 5 digit random number
    const orderNumber = `MP-${year}-${rand}`;

    // Clean up any previously abandoned pending checkout attempts for this user
    await Order.deleteMany({
      user: req.user._id,
      paymentStatus: "pending",
    });

    // 7. Create DB entry for Order
    const order = await Order.create({
      orderNumber,
      user: req.user._id,
      items: orderItems,
      shippingAddress,
      billingAddress,
      subtotal,
      shippingFee,
      discount: totalDiscount,
      comboDiscount,
      autoOfferDiscount,
      tax,
      totalAmount,
      couponApplied: appliedCouponCode || undefined,
      appliedComboOffers: appliedCombos.map((c) => c.title),
      appliedAutoOffers: appliedOffers.map((o) => o.title),
      returnPolicyAcknowledged,
      acknowledgedAt: new Date(),
      paymentMethod: "razorpay",
      paymentStatus: "pending",
      orderStatus: "placed",
      statusHistory: [{ status: "placed" }],
    });

    // 8. Create Razorpay order
    const rpOptions = {
      amount: totalAmount * 100, // in paisa
      currency: "INR",
      receipt: order._id.toString(),
    };

    let razorpayOrder;
    try {
      razorpayOrder = await razorpay.orders.create(rpOptions);
    } catch (rpErr) {
      console.error("Razorpay order creation failed:", rpErr);
      // Clean up local order to avoid dangling records
      await Order.findByIdAndDelete(order._id);
      return res.status(502).json({
        message: "Failed to initialize payment gateway. Please try again.",
      });
    }

    // 9. Save Razorpay Order ID to database order
    order.paymentInfo = {
      razorpayOrderId: razorpayOrder.id,
    };
    await order.save();

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID || "";
    return res.status(201).json({ order, razorpayOrder, razorpayKeyId });
  } catch (error) {
    next(error);
  }
}

/**
 * Idempotently confirms a paid order (used by both browser verify and Razorpay webhook)
 */
async function finalizeOrderPayment(order, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  if (!order) return null;
  if (order.paymentStatus === "paid") {
    return order;
  }

  order.paymentStatus = "paid";
  order.orderStatus = "confirmed";
  order.paymentInfo = {
    razorpayOrderId: razorpayOrderId || order.paymentInfo?.razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature: razorpaySignature || order.paymentInfo?.razorpaySignature,
  };
  order.statusHistory.push({ status: "confirmed" });
  await order.save();

  // Trigger Shiprocket Order Creation
  try {
    const shiprocket = require("../utils/shiprocket");
    const srData = await shiprocket.createShiprocketOrder(order, order.user);
    if (srData) {
      order.shiprocketOrderId = srData.order_id?.toString();
      order.shiprocketShipmentId = srData.shipment_id?.toString();
      await order.save();
      console.log(`Shiprocket order created successfully. Order ID: ${order.shiprocketOrderId}, Shipment ID: ${order.shiprocketShipmentId}`);
    }
  } catch (srErr) {
    console.error("Failed to automatically create Shiprocket order for tracking:", srErr.message);
  }

  // Deduct variant stock
  for (const item of order.items) {
    const product = await Product.findById(item.product);
    if (product) {
      const variant = product.variants.find((v) => v.sku === item.variantSku);
      if (variant) {
        variant.stock = Math.max(0, variant.stock - item.quantity);
        await product.save();
      }
    }
  }

  // Update coupon usage
  if (order.couponApplied) {
    const coupon = await Coupon.findOne({ code: order.couponApplied });
    if (coupon) {
      coupon.usedCount += 1;
      await coupon.save();
    }
  }

  // Clear User's Cart
  await Cart.deleteOne({ user: order.user?._id || order.user });

  // Automated WhatsApp & Email confirmation to customer
  sendOrderStatusWhatsApp(order, "confirmed");
  sendOrderConfirmationEmail(order);

  return order;
}

/**
 * POST /api/payment/razorpay/verify
 * body: { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
 */
async function verifyRazorpayPayment(req, res, next) {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ message: "All payment credentials are required" });
    }

    // 1. Verify Razorpay Signature
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret_placeholder";
    const hmac = crypto.createHmac("sha256", keySecret);
    hmac.update(razorpayOrderId + "|" + razorpayPaymentId);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== razorpaySignature) {
      await Order.findByIdAndUpdate(orderId, {
        paymentStatus: "failed",
      });
      return res.status(400).json({ message: "Invalid payment signature verification" });
    }

    // 2. Fetch and confirm order idempotently
    const order = await Order.findById(orderId).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.paymentStatus === "paid") {
      return res.status(200).json({ success: true, message: "Order already confirmed", order });
    }

    await finalizeOrderPayment(order, {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    return res.status(200).json({ success: true, order });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/payment/razorpay/webhook
 * Server-to-server Razorpay Webhook for payment.captured / order.paid / payment.failed
 */
async function handleRazorpayWebhook(req, res) {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;

    if (!webhookSecret) {
      return res.status(500).json({ message: "Razorpay webhook secret not configured" });
    }

    const payloadBytes = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(req.body));
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(payloadBytes)
      .digest("hex");

    if (!signature || signature !== expectedSignature) {
      return res.status(400).json({ message: "Invalid Razorpay webhook signature" });
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;

    const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
    const rzpPaymentId = paymentEntity?.id;

    if (!rzpOrderId) {
      return res.status(200).json({ received: true });
    }

    const order = await Order.findOne({ "paymentInfo.razorpayOrderId": rzpOrderId }).populate("user");
    if (!order) {
      return res.status(200).json({ received: true, note: "Order not found or discarded" });
    }

    if (event === "payment.captured" || event === "order.paid") {
      if (order.paymentStatus !== "paid") {
        await finalizeOrderPayment(order, {
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          razorpaySignature: signature,
        });
        console.log(`[Razorpay Webhook] Order #${order.orderNumber} confirmed via webhook.`);
      }
    } else if (event === "payment.failed") {
      if (order.paymentStatus === "pending") {
        order.paymentStatus = "failed";
        await order.save();
        console.log(`[Razorpay Webhook] Order #${order.orderNumber} marked payment failed.`);
      }
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("[Razorpay Webhook Error]:", error.message);
    return res.status(200).json({ received: false, error: error.message });
  }
}

/**
 * GET /api/shipping/serviceability?pincode=394101
 * Public endpoint to check Delhivery pincode serviceability & estimated delivery days
 */
async function checkPincodeServiceability(req, res, next) {
  try {
    const pincode = String(req.query.pincode || "").trim();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      return res.status(400).json({ message: "Please enter a valid 6-digit Indian PIN code." });
    }

    const result = await checkDelhiveryPincode(pincode);
    const stateLower = (result.state || "").toLowerCase();
    const isMetroOrGujarat =
      stateLower.includes("gujarat") ||
      ["mumbai", "delhi", "new delhi", "bengaluru", "bangalore", "hyderabad", "chennai", "pune", "ahmedabad", "surat"].some(
        (c) => (result.city || "").toLowerCase().includes(c)
      );

    return res.status(200).json({
      ...result,
      estimatedDays: result.serviceable ? (isMetroOrGujarat ? "2–3 business days" : "3–5 business days") : null,
      dispatchNote: result.serviceable ? "Dispatched within 48 hrs · 100% Free Insured Prepaid Delivery" : "Currently not serviceable by courier partner",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/orders/my-orders
 * (Authenticated)
 */
async function getMyOrders(req, res, next) {
  try {
    // Only return orders that have been successfully paid
    const orders = await Order.find({
      user: req.user._id,
      paymentStatus: { $ne: "pending" },
    }).sort("-createdAt");
    return res.status(200).json(orders);
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/orders/:id
 * (Authenticated)
 */
async function getOrderById(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    // Ensure the user owns the order, or is an admin
    if (order.user.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized to view this order" });
    }
    // Block viewing pending orders unless admin
    if (order.paymentStatus === "pending" && req.user.role !== "admin") {
      return res.status(400).json({ message: "Payment has not been completed for this order." });
    }
    return res.status(200).json(order);
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/orders/:id/discard
 * (Authenticated)
 * Immediately delete an uncompleted order draft if customer cancels or payment fails
 */
async function discardPendingOrder(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(200).json({ success: true, message: "Order not found or already removed." });
    }

    if (order.user.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized to discard this order." });
    }

    if (order.paymentStatus === "pending") {
      await Order.findByIdAndDelete(req.params.id);
      console.log(`[Order Discard] Pending order ${order.orderNumber} deleted because payment was not completed.`);
    }

    return res.status(200).json({ success: true, message: "Pending order draft removed." });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/orders/:id/cancel
 * (Authenticated Customer)
 * body: { reason }
 * Enforces strict 24-hour window from order placement
 */
async function cancelMyOrder(req, res, next) {
  try {
    const { reason } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to cancel this order." });
    }

    if (order.orderStatus === "cancelled") {
      return res.status(400).json({ message: "Order is already cancelled." });
    }

    if (["shipped", "out_for_delivery", "delivered", "returned"].includes(order.orderStatus)) {
      return res.status(400).json({
        message: `Order cannot be cancelled as it has already been ${order.orderStatus.replace(/_/g, " ")}. You may initiate an exchange or return upon delivery.`
      });
    }

    // Enforce strict 24-hour cancellation rule
    const orderPlacedTime = new Date(order.createdAt).getTime();
    const hoursElapsed = (Date.now() - orderPlacedTime) / (1000 * 60 * 60);

    if (hoursElapsed > 24) {
      return res.status(400).json({
        message: "Order can only be cancelled within 24 hours of placement. Your cancellation window has expired. Please contact support if you need assistance.",
        hoursElapsed: Math.round(hoursElapsed * 10) / 10
      });
    }

    // Restore stock for all purchased variants
    for (const item of order.items) {
      if (item.product && item.variantSku) {
        try {
          await Product.updateOne(
            { _id: item.product, "variants.sku": item.variantSku },
            { $inc: { "variants.$.stock": item.quantity } }
          );
        } catch (stockErr) {
          console.error(`[Cancel Order] Failed to restock SKU ${item.variantSku}:`, stockErr.message);
        }
      }
    }

    // Process refund if prepaid and paid
    let refundInfo = null;
    if (order.paymentStatus === "paid" && order.paymentInfo?.razorpayPaymentId) {
      try {
        const paymentId = order.paymentInfo.razorpayPaymentId;
        const refundAmount = Math.round(order.totalAmount * 100);

        if (
          process.env.RAZORPAY_KEY_ID &&
          !process.env.RAZORPAY_KEY_ID.includes("mock") &&
          process.env.RAZORPAY_KEY_SECRET
        ) {
          refundInfo = await razorpay.payments.refund(paymentId, {
            amount: refundAmount,
            notes: {
              reason: reason || "Customer self-cancellation within 24 hours",
              orderId: order._id.toString(),
              orderNumber: order.orderNumber,
            },
          });
          order.paymentStatus = "refunded";
          if (!order.paymentInfo) order.paymentInfo = {};
          order.paymentInfo.razorpayRefundId = refundInfo.id;
        } else {
          refundInfo = { id: `rfnd_mock_cancel_${Date.now()}`, simulated: true };
          order.paymentStatus = "refunded";
          if (!order.paymentInfo) order.paymentInfo = {};
          order.paymentInfo.razorpayRefundId = refundInfo.id;
        }
      } catch (refundErr) {
        console.error("[Cancel Order] Razorpay refund error:", refundErr.message);
        order.paymentStatus = "refund_pending";
      }
    }

    order.orderStatus = "cancelled";
    order.cancellationReason = reason || "Customer cancelled within 24h window";
    order.cancelledBy = "customer";
    order.cancelledAt = new Date();

    if (Array.isArray(order.statusHistory)) {
      order.statusHistory.push({
        status: "cancelled",
        comment: `Self-cancelled by customer within 24h: ${reason || "No reason specified"}`,
        updatedAt: new Date(),
      });
    }

    await order.save();

    // Send WhatsApp notifications (cancel + refund if processed)
    sendOrderStatusWhatsApp(order, "cancelled");
    if (order.paymentStatus === "refunded") {
      sendRefundWhatsApp(order, {
        amount: order.totalAmount,
        refundId: order.paymentInfo?.razorpayRefundId || refundInfo?.id,
        reason: order.cancellationReason || "Order cancelled within 24 hours",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Order has been cancelled successfully. 100% refund has been initiated.",
      order,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/orders/:id/return-request
 * (Authenticated)
 * body: {
 *   selectedItemSku,
 *   claimReasonType, // "damage", "size_color", "wrong_item", "other"
 *   condition, // "broken_damaged", "good_condition"
 *   requestType, // "exchange" (primary) or "return"
 *   reason,
 *   unboxingVideoUrl,
 *   exchangeVariantSku
 * }
 */
async function createReturnRequest(req, res, next) {
  try {
    const {
      selectedItemSku,
      claimReasonType,
      condition,
      requestType = "exchange",
      reason,
      unboxingVideoUrl,
      exchangeVariantSku,
    } = req.body;

    if (!reason || !claimReasonType) {
      return res.status(400).json({ message: "Reason and claim type are required." });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to modify this order." });
    }

    if (order.orderStatus !== "delivered") {
      return res.status(400).json({ message: "Return/Exchange claims can only be requested for delivered orders." });
    }

    // Check 7-day claim window
    const deliveredHistoryItem = order.statusHistory?.find((h) => h.status === "delivered");
    const deliveredDate = deliveredHistoryItem ? new Date(deliveredHistoryItem.updatedAt) : new Date(order.updatedAt);
    const diffDays = Math.ceil((new Date() - deliveredDate) / (1000 * 60 * 60 * 24));
    if (diffDays > 7) {
      return res.status(400).json({ message: "Return or exchange requests must be filed within 7 days of delivery." });
    }

    const isBroken = condition === "broken_damaged" || claimReasonType === "damage";

    // 1. SCENARIO 1: Broken / Damaged Product
    if (isBroken) {
      // If customer does NOT have unboxing video: NO return & NO exchange!
      if (!unboxingVideoUrl || typeof unboxingVideoUrl !== "string" || !unboxingVideoUrl.trim()) {
        return res.status(400).json({
          message: "Damage claims strictly require an unboxing video. Without video evidence, returns and exchanges cannot be processed. Please contact WhatsApp support.",
          requiresVideo: true,
        });
      }
      // If customer has unboxing video: Exchange is preferred/primary, Return is secondary
    }

    // 2. SCENARIO 2: Good Condition (Sahi Salamat) Product
    if (!isBroken) {
      // Customer received product safely, but wants exchange. Return/Refund is NOT allowed!
      if (requestType === "return") {
        return res.status(400).json({
          message: "Products delivered in good condition are only eligible for Exchange (Size / Color / Finish). Return & Refund is not available.",
        });
      }
    }

    // 3. Offer / Discount Policy: Orders with any offer/coupon/combo are Final Sale (Non-Returnable)
    const hasOfferApplied = Boolean(
      (order.couponApplied && typeof order.couponApplied === "string" && order.couponApplied.trim().length > 0) ||
      (Array.isArray(order.appliedComboOffers) && order.appliedComboOffers.length > 0) ||
      (Array.isArray(order.appliedAutoOffers) && order.appliedAutoOffers.length > 0) ||
      (Number(order.discount) > 0) ||
      (Number(order.comboDiscount) > 0) ||
      (Number(order.autoOfferDiscount) > 0)
    );

    if (requestType === "return" && hasOfferApplied) {
      return res.status(400).json({
        message: "Orders placed with promotional offers, discount coupons, or combo deals are Final Sale and strictly non-returnable for a refund. You can request a Replacement Exchange if the idol was damaged in transit.",
      });
    }

    // 4. Price difference calculation for exchange
    let originalPrice = 0;
    let replacementPrice = 0;
    let priceDifference = 0;
    let differencePaymentStatus = "not_applicable";
    let razorpayOrder = null;

    const matchedItem = order.items.find((i) => i.variantSku === selectedItemSku) || order.items[0];
    if (matchedItem) {
      originalPrice = Number(matchedItem.price) || 0;
    }

    if (requestType === "exchange") {
      if (!exchangeVariantSku) {
        return res.status(400).json({ message: "Please select a replacement size/finish variant for exchange." });
      }

      const replacementProduct = await Product.findOne({ "variants.sku": exchangeVariantSku });
      if (!replacementProduct) {
        return res.status(404).json({ message: `Replacement variant SKU '${exchangeVariantSku}' not found.` });
      }
      const replacementVariant = replacementProduct.variants.find((v) => v.sku === exchangeVariantSku);
      if (!replacementVariant) {
        return res.status(404).json({ message: `Variant '${exchangeVariantSku}' not found on product.` });
      }

      replacementPrice = Number(replacementVariant.discountPrice || replacementVariant.price) || 0;
      priceDifference = replacementPrice - originalPrice;

      // Scenario A: Customer upgraded to higher priced product (e.g. ₹1500 -> ₹2000 => +₹500 extra)
      if (priceDifference > 0) {
        differencePaymentStatus = "pending";
        try {
          const keyId = process.env.RAZORPAY_KEY_ID || "";
          const keySecret = process.env.RAZORPAY_KEY_SECRET || "";

          if (!keyId || !keySecret || keyId.includes("your_") || keyId.includes("placeholder")) {
            console.warn("WARNING: Razorpay credentials using placeholders. Simulating exchange difference order.");
            razorpayOrder = {
              id: "order_mock_diff_" + Math.floor(100000 + Math.random() * 900000),
              amount: Math.round(priceDifference * 100),
              currency: "INR",
            };
          } else {
            razorpayOrder = await razorpay.orders.create({
              amount: Math.round(priceDifference * 100), // in paise
              currency: "INR",
              receipt: `ex_${order.orderNumber}_${Date.now().toString().slice(-6)}`,
              notes: {
                orderId: order._id.toString(),
                orderNumber: order.orderNumber,
                type: "exchange_price_difference",
                fromSku: matchedItem?.variantSku || "",
                toSku: exchangeVariantSku,
              },
            });
          }
        } catch (rzpErr) {
          console.error("Failed to create Razorpay exchange difference order:", rzpErr.message || rzpErr);
          return res.status(502).json({ message: "Failed to initialize difference payment gateway." });
        }
      } else if (priceDifference < 0) {
        // Scenario B: Customer downgraded to lower priced product (e.g. ₹1500 -> ₹1000 => -₹500 surplus)
        // ₹500 will be refunded to customer once original item is safely received at warehouse
        differencePaymentStatus = "refund_pending";
      } else {
        differencePaymentStatus = "not_applicable";
      }
    }

    const isUpgradePaymentRequired = priceDifference > 0;

    order.returnRequest = {
      // Must NOT be requested/confirmed until customer completes difference payment
      isRequested: isUpgradePaymentRequired ? false : true,
      requestType,
      claimReasonType,
      condition: isBroken ? "broken_damaged" : "good_condition",
      reason,
      unboxingVideoUrl: unboxingVideoUrl || "",
      unboxingVideoVerified: false,
      originalVariantSku: matchedItem?.variantSku || "",
      originalPrice,
      exchangeVariantSku: requestType === "exchange" ? exchangeVariantSku : undefined,
      replacementPrice,
      priceDifference,
      differencePaymentStatus,
      differencePaymentInfo: razorpayOrder
        ? { razorpayOrderId: razorpayOrder.id }
        : undefined,
      inspectionResult: "pending",
      transitDamageCompensationAmount: 0,
      status: isUpgradePaymentRequired ? null : "requested",
      requestedAt: isUpgradePaymentRequired ? null : new Date(),
    };

    await order.save();

    if (!isUpgradePaymentRequired) {
      sendReturnWhatsApp(order, "We have received your request and our team will review it within 24–48 hours.");
    }

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID || "";
    return res.status(200).json({
      order,
      razorpayOrder,
      razorpayKeyId,
      priceDifference,
      differencePaymentStatus,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/orders/:id/return-request/pay-difference
 * (Authenticated)
 * body: { razorpayOrderId, razorpayPaymentId, razorpaySignature }
 */
async function payExchangeDifference(req, res, next) {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ message: "Payment credentials are required." });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret_placeholder";
    const hmac = crypto.createHmac("sha256", keySecret);
    hmac.update(razorpayOrderId + "|" + razorpayPaymentId);
    const generatedSignature = hmac.digest("hex");

    if (generatedSignature !== razorpaySignature && !razorpayOrderId.startsWith("order_mock_")) {
      return res.status(400).json({ message: "Invalid payment signature verification." });
    }

    // Activate and confirm the exchange request now that payment is verified
    order.returnRequest.isRequested = true;
    order.returnRequest.status = "requested";
    order.returnRequest.requestedAt = new Date();
    order.returnRequest.differencePaymentStatus = "paid";
    order.returnRequest.differencePaymentInfo = {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    };
    await order.save();

    sendReturnWhatsApp(order, "Upgrade payment received. Your exchange request is now under review.");

    return res.status(200).json({
      success: true,
      message: "Exchange price difference paid successfully. Exchange confirmed!",
      order,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/orders
 * (Admin only)
 */
async function getAllOrders(req, res, next) {
  try {
    // Only return completed/paid orders for the admin order queue
    const orders = await Order.find({
      paymentStatus: { $ne: "pending" },
    }).populate("user", "name phone email").sort("-createdAt");
    return res.status(200).json(orders);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/orders/:id/status
 * (Admin only)
 * body: { status }
 */
async function updateOrderStatus(req, res, next) {
  try {
    const { status, trackingId, awbNumber, courierPartner } = req.body;
    const order = await Order.findById(req.params.id).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const previousStatus = order.orderStatus;
    if (status) {
      order.orderStatus = status;
      order.statusHistory.push({ status, updatedAt: new Date() });
    }

    if (trackingId !== undefined || awbNumber !== undefined) {
      const awb = (trackingId || awbNumber || "").trim();
      order.trackingId = awb;
      order.awbNumber = awb;
    }

    if (courierPartner !== undefined) {
      order.courierPartner = (courierPartner || "").trim();
    }

    // If manually confirming an order from placed, trigger Shiprocket and deduct stock
    if (status === "confirmed" && previousStatus === "placed") {
      // Trigger Shiprocket Order Creation if not already present
      if (!order.shiprocketOrderId) {
        try {
          const shiprocket = require("../utils/shiprocket");
          const srData = await shiprocket.createShiprocketOrder(order, order.user);
          if (srData) {
            order.shiprocketOrderId = srData.order_id?.toString();
            order.shiprocketShipmentId = srData.shipment_id?.toString();
          }
        } catch (srErr) {
          console.error(`Failed to create Shiprocket order for manually confirmed order ${order.orderNumber}:`, srErr.message);
        }
      }

      // Deduct variant stock
      for (const item of order.items) {
        const product = await Product.findById(item.product);
        if (product) {
          const variant = product.variants.find((v) => v.sku === item.variantSku);
          if (variant) {
            variant.stock = Math.max(0, variant.stock - item.quantity);
            await product.save();
          }
        }
      }
    }

    // If cancelling a confirmed order, restore stock
    if (status === "cancelled" && previousStatus !== "placed" && previousStatus !== "cancelled" && previousStatus !== "returned") {
      for (const item of order.items) {
        const product = await Product.findById(item.product);
        if (product) {
          const variant = product.variants.find((v) => v.sku === item.variantSku);
          if (variant) {
            variant.stock = variant.stock + item.quantity;
            await product.save();
          }
        }
      }
    }

    await order.save();
    const populatedOrder = await Order.findById(order._id).populate("user", "name phone email");

    if (status && status !== previousStatus) {
      sendOrderStatusWhatsApp(populatedOrder, status);
      sendOrderStatusEmail(populatedOrder, status);
    }

    return res.status(200).json(populatedOrder);
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/orders/:id/return-request/review
 * (Admin only)
 * body: { status, unboxingVideoVerified } // status = 'approved' | 'rejected'
 */
async function reviewReturnRequest(req, res, next) {
  try {
    const { status, unboxingVideoVerified } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.returnRequest?.isRequested) {
      return res.status(400).json({ message: "No active claim request found for this order" });
    }

    if (status === "approved" && order.returnRequest.claimReasonType === "damage" && !unboxingVideoVerified) {
      return res.status(400).json({ message: "Cannot approve damage claim without verifying unboxing video." });
    }

    order.returnRequest.status = status;
    order.returnRequest.unboxingVideoVerified = unboxingVideoVerified || false;
    order.returnRequest.resolvedAt = new Date();

    await order.save();

    if (status === "approved") {
      sendReturnWhatsApp(order, "Approved! Reverse pickup or return instructions are being arranged.");
    } else if (status === "rejected") {
      sendReturnWhatsApp(order, "Unable to approve — please check your order page or contact support for details.");
    }

    return res.status(200).json(order);
  } catch (error) {
    next(error);
  }
}

// @desc    Mark returned item as received at warehouse, process refund or complete exchange
// @route   PUT /api/orders/:id/return-request/receive
// @access  Private/Admin
async function markReturnReceived(req, res, next) {
  try {
    const { inspectionResult = "intact_received", adminNotes } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.returnRequest?.isRequested || !["approved", "requested"].includes(order.returnRequest.status)) {
      return res.status(400).json({ message: "Return/Exchange request must be in an approved or active state" });
    }

    order.returnRequest.status = "received";
    order.returnRequest.inspectionResult = inspectionResult;
    if (adminNotes) {
      order.returnRequest.adminNotes = adminNotes;
    }

    const paymentId = order.paymentInfo?.razorpayPaymentId;
    const keyId = process.env.RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";

    // CASE 1: Standard Return & Full Refund
    if (order.returnRequest.requestType === "return") {
      if (!paymentId) {
        return res.status(400).json({
          message: "Cannot process automatic refund. Razorpay Payment ID not found on this order."
        });
      }

      if (order.paymentStatus === "refunded") {
        return res.status(400).json({ message: "This order has already been refunded." });
      }

      try {
        if (!keyId || !keySecret || keyId.includes("your_") || keyId.includes("placeholder")) {
          console.warn("WARNING: Razorpay credentials are using placeholders. Simulating refund.");
          order.paymentInfo.razorpayRefundId = "rfnd_mock_" + Math.floor(100000 + Math.random() * 900000);
        } else {
          console.log(`Initiating automatic Razorpay refund for Payment ID: ${paymentId}`);
          const refundResponse = await razorpay.payments.refund(paymentId, {
            amount: Math.round(order.totalAmount * 100), // in paise
            notes: {
              reason: `Return received at warehouse. Full refund approved for order #${order.orderNumber}`,
            }
          });
          console.log("Razorpay refund processed successfully:", refundResponse.id);
          order.paymentInfo.razorpayRefundId = refundResponse.id;
        }
      } catch (refundErr) {
        console.error("Razorpay Automatic Refund Failed:", refundErr.message || refundErr);
        return res.status(502).json({
          message: `Failed to process refund on Razorpay: ${refundErr.description || refundErr.message || "Unknown error"}`
        });
      }

      order.orderStatus = "returned";
      order.paymentStatus = "refunded";
      order.returnRequest.status = "completed";
      order.returnRequest.refundProcessedAt = new Date();
      order.statusHistory.push({ status: "returned", updatedAt: new Date() });
    }
    // CASE 2: Exchange Request
    else if (order.returnRequest.requestType === "exchange") {
      // SUB-CASE 2A: Return Transit Damage (User Policy: Customer gets 50% refund)
      if (inspectionResult === "transit_damaged_50_percent") {
        const baseAmount = order.returnRequest.originalPrice || order.totalAmount;
        const halfAmount = Math.round(baseAmount * 0.5);

        if (paymentId) {
          try {
            if (!keyId || !keySecret || keyId.includes("your_") || keyId.includes("placeholder")) {
              order.returnRequest.transitDamageRefundId = "rfnd_mock_half_" + Math.floor(100000 + Math.random() * 900000);
            } else {
              const refundResponse = await razorpay.payments.refund(paymentId, {
                amount: Math.round(halfAmount * 100), // in paise
                notes: {
                  reason: `50% Compensation for transit damage during reverse return (Order #${order.orderNumber})`,
                }
              });
              order.returnRequest.transitDamageRefundId = refundResponse.id;
            }
          } catch (halfErr) {
            console.error("50% Transit Damage Refund Failed:", halfErr.message || halfErr);
            return res.status(502).json({
              message: `Failed to process 50% refund on Razorpay: ${halfErr.description || halfErr.message || "Unknown error"}`
            });
          }
        }

        order.returnRequest.transitDamageCompensationAmount = halfAmount;
        order.returnRequest.status = "completed";
        order.returnRequest.resolvedAt = new Date();
        order.statusHistory.push({ status: "transit_damaged_50_refunded", updatedAt: new Date() });
      }
      // SUB-CASE 2B: Intact / Safe Reception
      else {
        // If price difference is negative (e.g. ₹1500 -> ₹1000 => ₹500 surplus refund)
        if (order.returnRequest.priceDifference < 0 && paymentId) {
          const surplusAmount = Math.abs(order.returnRequest.priceDifference);
          try {
            if (!keyId || !keySecret || keyId.includes("your_") || keyId.includes("placeholder")) {
              order.returnRequest.differencePaymentInfo = {
                ...order.returnRequest.differencePaymentInfo,
                refundId: "rfnd_mock_surplus_" + Math.floor(100000 + Math.random() * 900000),
              };
            } else {
              const surplusRefund = await razorpay.payments.refund(paymentId, {
                amount: Math.round(surplusAmount * 100),
                notes: {
                  reason: `Exchange surplus refund for lower-priced variant (Order #${order.orderNumber})`,
                }
              });
              order.returnRequest.differencePaymentInfo = {
                ...order.returnRequest.differencePaymentInfo,
                refundId: surplusRefund.id,
              };
            }
            order.returnRequest.differencePaymentStatus = "refunded";
          } catch (surplusErr) {
            console.error("Exchange Surplus Refund Failed:", surplusErr.message || surplusErr);
          }
        }

        // Process replacement SKU stock adjustment (deduct 1 replacement unit)
        const targetSku = order.returnRequest.exchangeVariantSku;
        if (targetSku) {
          const product = await Product.findOne({ "variants.sku": targetSku });
          if (product) {
            const variant = product.variants.find((v) => v.sku === targetSku);
            if (variant) {
              variant.stock = Math.max(0, variant.stock - 1);
              await product.save();
              console.log(`Decremented replacement variant SKU ${targetSku} stock by 1.`);
            }
          }
        }

        order.returnRequest.status = "completed";
        order.returnRequest.resolvedAt = new Date();
        order.statusHistory.push({ status: "replacement_shipped", updatedAt: new Date() });
      }
    }

    await order.save();

    // Send WhatsApp notifications for Return/Exchange completion & Refund
    if (order.returnRequest?.requestType === "return" && order.paymentStatus === "refunded") {
      sendRefundWhatsApp(order, {
        amount: order.totalAmount,
        refundId: order.paymentInfo?.razorpayRefundId,
        reason: "Returned item received and verified at MurtiPuja warehouse",
      });
    } else if (order.returnRequest?.requestType === "exchange") {
      if (inspectionResult === "transit_damaged_50_percent" && order.returnRequest.transitDamageCompensationAmount > 0) {
        sendRefundWhatsApp(order, {
          amount: order.returnRequest.transitDamageCompensationAmount,
          refundId: order.returnRequest.transitDamageRefundId,
          reason: "50% transit damage compensation refund",
        });
      } else {
        if (order.returnRequest.differencePaymentStatus === "refunded" && order.returnRequest.priceDifference < 0) {
          sendRefundWhatsApp(order, {
            amount: Math.abs(order.returnRequest.priceDifference),
            refundId: order.returnRequest.differencePaymentInfo?.refundId,
            reason: "Exchange surplus price difference refund",
          });
        }
        sendReturnWhatsApp(order, "Item received safely! Your replacement order is now being dispatched.");
      }
    }

    return res.status(200).json(order);
  } catch (error) {
    next(error);
  }
}

/**
 * Shared helper to compute refund analytics, monthly buckets, and filtered rows.
 */
async function computeRefundAnalytics(query = {}) {
  const refundOrders = await Order.find({
    $or: [
      { paymentStatus: "refunded" },
      { "returnRequest.transitDamageCompensationAmount": { $gt: 0 } },
      { "returnRequest.differencePaymentStatus": "refunded" },
    ],
  })
    .populate("user", "name phone email")
    .sort("-updatedAt")
    .lean();

  let totalRefundCount = 0;
  let totalRefundAmount = 0;
  const refundBreakdown = {
    cancelled: { count: 0, amount: 0 },
    returned: { count: 0, amount: 0 },
    partialOrExchange: { count: 0, amount: 0 },
  };

  const normalizedRefunds = [];
  for (const o of refundOrders) {
    let refundAmt = 0;
    let refundType = "cancelled";
    let refundId = o.paymentInfo?.razorpayRefundId || "";
    let refundDate = o.cancelledAt || o.returnRequest?.refundProcessedAt || o.updatedAt || o.createdAt;

    if (o.paymentStatus === "refunded") {
      refundAmt = Number(o.totalAmount || 0);
      if (o.orderStatus === "returned" || o.returnRequest?.requestType === "return") {
        refundType = "returned";
        refundBreakdown.returned.count += 1;
        refundBreakdown.returned.amount += refundAmt;
      } else {
        refundType = "cancelled";
        refundBreakdown.cancelled.count += 1;
        refundBreakdown.cancelled.amount += refundAmt;
      }
    } else if (Number(o.returnRequest?.transitDamageCompensationAmount) > 0) {
      refundAmt = Number(o.returnRequest.transitDamageCompensationAmount);
      refundType = "partialOrExchange";
      refundId = o.returnRequest?.transitDamageRefundId || refundId;
      refundDate = o.returnRequest?.refundProcessedAt || o.updatedAt || o.createdAt;
      refundBreakdown.partialOrExchange.count += 1;
      refundBreakdown.partialOrExchange.amount += refundAmt;
    } else if (o.returnRequest?.differencePaymentStatus === "refunded" && Number(o.returnRequest?.priceDifference) < 0) {
      refundAmt = Math.abs(Number(o.returnRequest.priceDifference));
      refundType = "partialOrExchange";
      refundDate = o.returnRequest?.refundProcessedAt || o.updatedAt || o.createdAt;
      refundBreakdown.partialOrExchange.count += 1;
      refundBreakdown.partialOrExchange.amount += refundAmt;
    }

    if (refundAmt <= 0 && o.paymentStatus !== "refunded") continue;

    totalRefundCount += 1;
    totalRefundAmount += refundAmt;

    const dt = new Date(refundDate || o.createdAt);
    const validDt = Number.isNaN(dt.getTime()) ? new Date(o.createdAt) : dt;

    normalizedRefunds.push({
      _id: o._id,
      orderNumber: o.orderNumber,
      orderDate: o.createdAt,
      orderTotal: Number(o.totalAmount || 0),
      customerName: o.shippingAddress?.fullName || o.user?.name || "Customer",
      phone: o.shippingAddress?.phone || o.user?.phone || "",
      email: o.user?.email || "",
      refundAmount: refundAmt,
      refundType,
      refundId,
      razorpayPaymentId: o.paymentInfo?.razorpayPaymentId || "",
      refundDate: validDt,
      orderStatus: o.orderStatus || "",
      paymentStatus: o.paymentStatus || "",
      reason: o.cancellationReason || o.returnRequest?.reason || "",
    });
  }

  normalizedRefunds.sort((a, b) => new Date(b.refundDate) - new Date(a.refundDate));

  const parseMonthParam = (val) => {
    if (!val || typeof val !== "string") return null;
    const m = val.trim().match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    if (!Number.isFinite(y) || mo < 0 || mo > 11) return null;
    return new Date(y, mo, 1);
  };

  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthsQuery = String(query.months || "6").toLowerCase().trim();
  const parsedFrom = parseMonthParam(query.from);
  const parsedTo = parseMonthParam(query.to);

  let startMonthDate;
  let endMonthDate = currentMonthStart;
  let rangeLabel = "Last 6 Months";

  if (parsedFrom && parsedTo) {
    startMonthDate = parsedFrom <= parsedTo ? parsedFrom : parsedTo;
    endMonthDate = parsedFrom <= parsedTo ? parsedTo : parsedFrom;
    const totalMonthsDiff =
      (endMonthDate.getFullYear() - startMonthDate.getFullYear()) * 12 +
      (endMonthDate.getMonth() - startMonthDate.getMonth()) +
      1;
    if (totalMonthsDiff > 60) {
      startMonthDate = new Date(endMonthDate.getFullYear(), endMonthDate.getMonth() - 59, 1);
    }
    const fromLbl = startMonthDate.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    const toLbl = endMonthDate.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    rangeLabel = fromLbl === toLbl ? fromLbl : `${fromLbl} – ${toLbl}`;
  } else if (monthsQuery === "all") {
    if (normalizedRefunds.length > 0) {
      let minDt = normalizedRefunds[0].refundDate;
      for (const r of normalizedRefunds) {
        if (r.refundDate < minDt) minDt = r.refundDate;
      }
      startMonthDate = new Date(minDt.getFullYear(), minDt.getMonth(), 1);
      const totalMonthsDiff =
        (endMonthDate.getFullYear() - startMonthDate.getFullYear()) * 12 +
        (endMonthDate.getMonth() - startMonthDate.getMonth()) +
        1;
      if (totalMonthsDiff < 6) {
        startMonthDate = new Date(endMonthDate.getFullYear(), endMonthDate.getMonth() - 5, 1);
      } else if (totalMonthsDiff > 60) {
        startMonthDate = new Date(endMonthDate.getFullYear(), endMonthDate.getMonth() - 59, 1);
      }
    } else {
      startMonthDate = new Date(endMonthDate.getFullYear(), endMonthDate.getMonth() - 5, 1);
    }
    rangeLabel = "All Time";
  } else {
    const monthCount = Math.min(36, Math.max(1, parseInt(monthsQuery, 10) || 6));
    startMonthDate = new Date(endMonthDate.getFullYear(), endMonthDate.getMonth() - (monthCount - 1), 1);
    rangeLabel = `Last ${monthCount} Months`;
  }

  const monthBuckets = [];
  const bucketMap = new Map();
  const cursor = new Date(startMonthDate.getFullYear(), startMonthDate.getMonth(), 1);
  while (cursor <= endMonthDate) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    const label = cursor.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    const bucket = { key, label, count: 0, amount: 0 };
    monthBuckets.push(bucket);
    bucketMap.set(key, bucket);
    cursor.setMonth(cursor.getMonth() + 1);
  }

  let periodRefundCount = 0;
  let periodRefundAmount = 0;
  const periodRefundBreakdown = {
    cancelled: { count: 0, amount: 0 },
    returned: { count: 0, amount: 0 },
    partialOrExchange: { count: 0, amount: 0 },
  };
  const recentRefunds = normalizedRefunds.slice(0, 10);
  const periodAllRefunds = [];

  for (const r of normalizedRefunds) {
    const bucketKey = `${r.refundDate.getFullYear()}-${String(r.refundDate.getMonth() + 1).padStart(2, "0")}`;
    const bucket = bucketMap.get(bucketKey);
    const inPeriod = monthsQuery === "all" && !(parsedFrom && parsedTo) ? true : Boolean(bucket);
    if (bucket) {
      bucket.count += 1;
      bucket.amount += r.refundAmount;
    }
    if (inPeriod) {
      periodRefundCount += 1;
      periodRefundAmount += r.refundAmount;
      if (periodRefundBreakdown[r.refundType]) {
        periodRefundBreakdown[r.refundType].count += 1;
        periodRefundBreakdown[r.refundType].amount += r.refundAmount;
      }
      periodAllRefunds.push(r);
    }
  }

  const formatMonthIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  return {
    totalRefundCount,
    totalRefundAmount,
    refundBreakdown,
    periodRefundCount,
    periodRefundAmount,
    periodRefundBreakdown,
    refundChartMonthly: monthBuckets,
    recentRefunds,
    periodRecentRefunds: periodAllRefunds.slice(0, 10),
    periodAllRefunds,
    refundPeriodRange: {
      months: parsedFrom && parsedTo ? "custom" : monthsQuery === "all" ? "all" : String(monthBuckets.length),
      from: formatMonthIso(startMonthDate),
      to: formatMonthIso(endMonthDate),
      label: rangeLabel,
    },
  };
}

/**
 * GET /api/admin/dashboard
 * (Admin only)
 */
async function getAdminDashboard(req, res, next) {
  try {
    // 1. Total revenue
    const revenueData = await Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } },
    ]);
    const totalRevenue = revenueData[0]?.total || 0;

    // 2. Total orders count
    const totalOrders = await Order.countDocuments({ paymentStatus: "paid" });

    // 3. Low stock alerts (variant stock <= 10)
    const products = await Product.find({});
    const lowStockProducts = [];
    products.forEach((p) => {
      p.variants.forEach((v) => {
        if (v.stock <= 10) {
          lowStockProducts.push({
            productId: p._id,
            title: p.title,
            sku: v.sku,
            size: v.size,
            finish: v.finish,
            stock: v.stock,
          });
        }
      });
    });

    // 4. Return requests count
    const activeReturnRequests = await Order.countDocuments({
      "returnRequest.isRequested": true,
      "returnRequest.status": "requested",
    });

    // 5. Refund analytics (full refunds + 50% transit damage + exchange surplus refunds)
    const refundData = await computeRefundAnalytics(req.query);

    return res.status(200).json({
      totalRevenue,
      totalOrders,
      lowStockProducts,
      activeReturnRequests,
      totalRefundCount: refundData.totalRefundCount,
      totalRefundAmount: refundData.totalRefundAmount,
      refundBreakdown: refundData.refundBreakdown,
      periodRefundCount: refundData.periodRefundCount,
      periodRefundAmount: refundData.periodRefundAmount,
      periodRefundBreakdown: refundData.periodRefundBreakdown,
      refundChartMonthly: refundData.refundChartMonthly,
      recentRefunds: refundData.recentRefunds,
      periodRecentRefunds: refundData.periodRecentRefunds,
      refundPeriodRange: refundData.refundPeriodRange,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/refund-report
 * Paginated, searchable & filterable refund report (Admin only)
 */
async function getAdminRefundReport(req, res, next) {
  try {
    const refundData = await computeRefundAnalytics(req.query);
    const refundTypeFilter = String(req.query.refundType || "all").trim();
    const searchQuery = String(req.query.search || "").trim().toLowerCase();

    const filtered = refundData.periodAllRefunds.filter((r) => {
      if (refundTypeFilter !== "all" && r.refundType !== refundTypeFilter) {
        return false;
      }
      if (searchQuery) {
        const haystack = [
          r.orderNumber,
          r.customerName,
          r.phone,
          r.email,
          r.refundId,
          r.razorpayPaymentId,
          r.reason,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(searchQuery)) return false;
      }
      return true;
    });

    const filteredAmount = filtered.reduce((acc, r) => acc + Number(r.refundAmount || 0), 0);
    const returnAll = String(req.query.all || "").toLowerCase() === "true";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = returnAll
      ? Math.max(1, filtered.length)
      : Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const totalItems = filtered.length;
    const totalPages = returnAll ? 1 : Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(page, totalPages);
    const startIdx = returnAll ? 0 : (safePage - 1) * limit;
    const paginatedRows = returnAll ? filtered : filtered.slice(startIdx, startIdx + limit);

    return res.status(200).json({
      refunds: paginatedRows,
      pagination: {
        page: safePage,
        limit,
        totalItems,
        totalPages,
      },
      summary: {
        totalRefundCount: refundData.totalRefundCount,
        totalRefundAmount: refundData.totalRefundAmount,
        periodRefundCount: refundData.periodRefundCount,
        periodRefundAmount: refundData.periodRefundAmount,
        periodRefundBreakdown: refundData.periodRefundBreakdown,
        filteredCount: totalItems,
        filteredAmount,
      },
      refundPeriodRange: refundData.refundPeriodRange,
    });
  } catch (error) {
    next(error);
  }
}

async function handleShiprocketWebhook(req, res, next) {
  try {
    const { event, awb, order_id, current_status } = req.body;

    console.log(`Shiprocket Webhook received. Event: ${event}, Order ID: ${order_id}, Status: ${current_status}`);

    if (!order_id) {
      return res.status(400).json({ message: "order_id is required in webhook body" });
    }

    const order = await Order.findOne({ orderNumber: order_id });
    if (!order) {
      return res.status(404).json({ message: `Order ${order_id} not found` });
    }

    if (awb) {
      order.awbNumber = awb;
      order.trackingId = awb;
    }

    const statusLower = (current_status || event || "").toLowerCase();
    let newStatus = null;

    if (statusLower.includes("shipped") || statusLower.includes("transit") || statusLower.includes("dispatched")) {
      newStatus = "shipped";
    } else if (statusLower.includes("out_for_delivery") || statusLower.includes("out for delivery")) {
      newStatus = "out_for_delivery";
    } else if (statusLower.includes("delivered")) {
      newStatus = "delivered";
    } else if (statusLower.includes("cancelled")) {
      newStatus = "cancelled";
    } else if (statusLower.includes("rto") || statusLower.includes("return")) {
      newStatus = "returned";
    }

    if (newStatus && order.orderStatus !== newStatus) {
      order.orderStatus = newStatus;
      order.statusHistory.push({ status: newStatus, updatedAt: new Date() });
      await order.save();
      console.log(`Updated Order ${order.orderNumber} status to ${newStatus} via Shiprocket webhook`);
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Webhook processing error:", error.message);
    return res.status(200).json({ success: false, error: error.message });
  }
}

async function pushOrderToShiprocket(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const shiprocket = require("../utils/shiprocket");
    const srData = await shiprocket.createShiprocketOrder(order, order.user);

    if (srData) {
      order.shiprocketOrderId = srData.order_id?.toString();
      order.shiprocketShipmentId = srData.shipment_id?.toString();
      if (!order.courierPartner) {
        order.courierPartner = "Shiprocket";
      }
      if (order.orderStatus === "placed") {
        order.orderStatus = "confirmed";
        order.statusHistory.push({ status: "confirmed", updatedAt: new Date() });
      }
      await order.save();
    }

    return res.status(200).json({
      success: true,
      message: `Order pushed to Shiprocket successfully! (Order #${order.shiprocketOrderId})`,
      order,
    });
  } catch (error) {
    next(error);
  }
}

async function generateShiprocketAwbHandler(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.shiprocketShipmentId) {
      return res.status(400).json({ message: "Please push order to Shiprocket first to get a Shipment ID." });
    }

    const shiprocket = require("../utils/shiprocket");
    const awbData = await shiprocket.generateAwb(order.shiprocketShipmentId);

    if (awbData && awbData.awb_code) {
      order.awbNumber = awbData.awb_code;
      order.trackingId = awbData.awb_code;
      if (awbData.courier_name) {
        order.courierPartner = awbData.courier_name;
      }
      if (order.orderStatus === "confirmed" || order.orderStatus === "placed") {
        order.orderStatus = "shipped";
        order.statusHistory.push({ status: "shipped", updatedAt: new Date() });
      }
      await order.save();
    }

    return res.status(200).json({
      success: true,
      message: `AWB Generated: ${order.awbNumber} (${order.courierPartner || "Shiprocket"})`,
      order,
      awbData,
    });
  } catch (error) {
    next(error);
  }
}

async function generateShiprocketLabelHandler(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.shiprocketShipmentId) {
      return res.status(400).json({ message: "Please push order to Shiprocket first." });
    }

    const shiprocket = require("../utils/shiprocket");
    const labelData = await shiprocket.generateLabel(order.shiprocketShipmentId);

    return res.status(200).json({
      success: true,
      labelUrl: labelData.label_url,
      labelData,
    });
  } catch (error) {
    next(error);
  }
}

async function syncOrderShipping(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (!order.shiprocketShipmentId) {
      return res.status(400).json({ message: "This order does not have an associated Shiprocket Shipment ID" });
    }

    const shiprocket = require("../utils/shiprocket");
    const trackingInfo = await shiprocket.trackShipment(order.shiprocketShipmentId);

    const trackingData = trackingInfo.tracking_data;
    if (trackingData) {
      if (trackingData.awb_code) {
        order.awbNumber = trackingData.awb_code;
        order.trackingId = trackingData.awb_code;
      }
      if (trackingData.courier_name) {
        order.courierPartner = trackingData.courier_name;
      }
      
      const statusLower = (trackingData.shipment_status || trackingData.current_status || "").toLowerCase();
      let newStatus = null;

      if (statusLower.includes("shipped") || statusLower.includes("transit") || statusLower.includes("dispatched") || statusLower.includes("in transit")) {
        newStatus = "shipped";
      } else if (statusLower.includes("out_for_delivery") || statusLower.includes("out for delivery")) {
        newStatus = "out_for_delivery";
      } else if (statusLower.includes("delivered")) {
        newStatus = "delivered";
      } else if (statusLower.includes("cancelled")) {
        newStatus = "cancelled";
      } else if (statusLower.includes("rto") || statusLower.includes("return")) {
        newStatus = "returned";
      }

      if (newStatus && order.orderStatus !== newStatus) {
        order.orderStatus = newStatus;
        order.statusHistory.push({ status: newStatus, updatedAt: new Date() });
        console.log(`Synced Order ${order.orderNumber} status to ${newStatus} via Shiprocket tracking API`);
      }
      await order.save();
    }

    return res.status(200).json({ 
      success: true, 
      message: `Shipment status synchronized: ${order.orderStatus.toUpperCase()} (AWB: ${order.awbNumber || "Pending"})`,
      order, 
      trackingInfo 
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/admin/orders/confirm-all
 * (Admin only)
 * Confirms all orders that are currently in 'placed' status.
 */
async function confirmAllPlacedOrders(req, res, next) {
  try {
    const placedOrders = await Order.find({ orderStatus: "placed" }).populate("user");
    
    if (placedOrders.length === 0) {
      return res.status(200).json({ message: "No placed orders found to confirm", count: 0, orders: [] });
    }

    const shiprocket = require("../utils/shiprocket");
    const updatedOrders = [];

    for (const order of placedOrders) {
      order.orderStatus = "confirmed";
      order.statusHistory.push({ status: "confirmed", updatedAt: new Date() });

      // Trigger Shiprocket Order Creation if not already present
      if (!order.shiprocketOrderId) {
        try {
          const srData = await shiprocket.createShiprocketOrder(order, order.user);
          if (srData) {
            order.shiprocketOrderId = srData.order_id?.toString();
            order.shiprocketShipmentId = srData.shipment_id?.toString();
          }
        } catch (srErr) {
          console.error(`Failed to create Shiprocket order for ${order.orderNumber} during bulk confirmation:`, srErr.message);
        }
      }

      // Deduct variant stock
      for (const item of order.items) {
        const product = await Product.findById(item.product);
        if (product) {
          const variant = product.variants.find((v) => v.sku === item.variantSku);
          if (variant) {
            variant.stock = Math.max(0, variant.stock - item.quantity);
            await product.save();
          }
        }
      }

      await order.save();
      updatedOrders.push(order);
    }

    return res.status(200).json({
      message: `Successfully confirmed ${placedOrders.length} orders`,
      count: placedOrders.length,
      orders: updatedOrders,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/orders/track-public
 * body: { orderNumber, phone }
 */
async function trackOrderPublic(req, res, next) {
  try {
    const { orderNumber, phone } = req.body;
    if (!orderNumber || !phone) {
      return res.status(400).json({ message: "Order number and phone number are required." });
    }

    const cleanOrderNumber = orderNumber.trim();
    const cleanPhone = phone.trim().replace(/\D/g, "");

    const order = await Order.findOne({
      $or: [
        { orderNumber: { $regex: new RegExp(`^${cleanOrderNumber}$`, "i") } },
        { awbNumber: cleanOrderNumber }
      ]
    }).populate("user");

    if (!order) {
      return res.status(404).json({ message: "Order not found. Please verify the Order ID." });
    }

    if (order.paymentStatus === "pending") {
      return res.status(404).json({ message: "Order not found or payment incomplete." });
    }

    // 1. If user is logged in (and not admin), strictly ensure they own this order
    if (req.user && req.user.role !== "admin") {
      const orderUserId = order.user?._id?.toString() || order.user?.toString();
      const currentUserId = req.user._id.toString();
      if (orderUserId && orderUserId !== currentUserId) {
        return res.status(403).json({
          message: `This order belongs to another account (+91 ${cleanPhone}). Please log in with the account used to place this order.`
        });
      }
    }

    // 2. Phone number verification check
    const userPhoneClean = order.user?.phone ? order.user.phone.replace(/\D/g, "") : "";
    const shippingPhoneClean = order.shippingAddress?.phone ? order.shippingAddress.phone.replace(/\D/g, "") : "";

    const isPhoneMatch =
      (userPhoneClean && (userPhoneClean.endsWith(cleanPhone) || cleanPhone.endsWith(userPhoneClean))) ||
      (shippingPhoneClean && (shippingPhoneClean.endsWith(cleanPhone) || cleanPhone.endsWith(shippingPhoneClean)));

    if (!isPhoneMatch) {
      return res.status(403).json({ message: "Mobile number does not match this order." });
    }

    const trackingUrl = (order.delhiveryWaybill || order.awbNumber)
      ? `https://www.delhivery.com/track/package/${order.delhiveryWaybill || order.awbNumber}`
      : order.trackingId
      ? `https://shiprocket.co/tracking/${order.trackingId}`
      : null;

    return res.status(200).json({
      success: true,
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      courierPartner: order.courierPartner || "Delhivery Express",
      awbNumber: order.delhiveryWaybill || order.awbNumber || order.trackingId,
      delhiveryWaybill: order.delhiveryWaybill || order.awbNumber,
      delhiveryStatus: order.delhiveryStatus,
      delhiveryLastLocation: order.delhiveryLastLocation,
      delhiveryExpectedDelivery: order.delhiveryExpectedDelivery,
      delhiveryScans: order.delhiveryScans || [],
      trackingUrl,
      createdAt: order.createdAt,
      statusHistory: order.statusHistory,
      items: order.items.map((item) => ({
        title: item.title,
        quantity: item.quantity,
        size: item.size,
        finish: item.finish,
        image: item.image,
      })),
      shippingAddress: {
        city: order.shippingAddress.city,
        state: order.shippingAddress.state,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/orders/:id/delhivery/ship
 * Book B2C express shipment with Delhivery One and generate Waybill (AWB)
 */
async function pushOrderToDelhivery(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const delhivery = require("../utils/delhivery");
    const packageDetails = {
      packageType: req.body?.packageType || "box",
      shippingMode: req.body?.shippingMode || "Surface",
      isFragile: Boolean(req.body?.isFragile),
      weight: req.body?.weight,
      length: req.body?.length,
      width: req.body?.width,
      height: req.body?.height,
    };
    const shipmentRes = await delhivery.createDelhiveryShipment(order, order.user, packageDetails);

    if (shipmentRes.waybill) {
      order.delhiveryWaybill = shipmentRes.waybill;
      order.awbNumber = shipmentRes.waybill;
      order.trackingId = shipmentRes.waybill;
      order.courierPartner = shipmentRes.courierPartner || "Delhivery Express";
      order.delhiveryStatus = shipmentRes.status || "Manifested";
      if (shipmentRes.packageDetails) {
        order.packageType = shipmentRes.packageDetails.packageType || "box";
        order.plasticPackaging = Boolean(shipmentRes.packageDetails.plasticPackaging);
        order.shippingMode = shipmentRes.packageDetails.shippingMode || "Surface";
        order.isFragile = Boolean(shipmentRes.packageDetails.isFragile);
        order.packageWeight = shipmentRes.packageDetails.weight;
        order.packageDimensions = {
          length: shipmentRes.packageDetails.length,
          width: shipmentRes.packageDetails.width,
          height: shipmentRes.packageDetails.height,
        };
      }

      if (order.orderStatus === "placed" || order.orderStatus === "confirmed") {
        order.orderStatus = "shipped";
        order.statusHistory.push({ status: "shipped", updatedAt: new Date() });
      }
      await order.save();
      const populatedOrder = await Order.findById(order._id).populate("user", "name phone email");
      sendOrderStatusWhatsApp(populatedOrder, "shipped");

      return res.status(200).json({
        success: true,
        message: `Shipment booked with Delhivery One! Waybill AWB: ${order.delhiveryWaybill}`,
        order: populatedOrder,
        shipmentRes,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Shipment booked with Delhivery One! Waybill AWB: ${order.delhiveryWaybill}`,
      order,
      shipmentRes,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/orders/:id/delhivery/track
 * Fetch real-time scan journey and current status from Delhivery Tracking API
 */
async function syncDelhiveryTracking(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const waybill = order.delhiveryWaybill || order.awbNumber || order.trackingId;
    if (!waybill) {
      return res.status(400).json({ message: "This order does not have a Delhivery Waybill / AWB Number" });
    }

    const delhivery = require("../utils/delhivery");
    const trackData = await delhivery.trackDelhiveryShipment(waybill);

    if (trackData && trackData.success) {
      order.delhiveryStatus = trackData.status;
      order.delhiveryLastLocation = trackData.location || order.delhiveryLastLocation;
      if (trackData.expectedDelivery) {
        order.delhiveryExpectedDelivery = new Date(trackData.expectedDelivery);
      }
      if (Array.isArray(trackData.scans) && trackData.scans.length > 0) {
        order.delhiveryScans = trackData.scans.map((s) => ({
          scanDateTime: s.scanDateTime ? new Date(s.scanDateTime) : new Date(),
          location: s.location || "",
          status: s.status || "",
          activity: s.activity || "",
          instructions: s.instructions || "",
        }));

        const isPickupScheduled =
          trackData.statusCode === "FMPUR-101" ||
          trackData.scans.some((s) => (s.activity || s.instructions || "").toLowerCase().includes("pickup scheduled"));
        if (isPickupScheduled) {
          order.delhiveryPickupStatus = "Scheduled";
        }
      }

      // Auto-update order status based on Delhivery current status
      const statusLower = (trackData.status || "").toLowerCase();
      let newStatus = null;
      if (statusLower.includes("delivered")) {
        newStatus = "delivered";
      } else if (statusLower.includes("out for delivery") || statusLower.includes("out_for_delivery")) {
        newStatus = "out_for_delivery";
      } else if (statusLower.includes("in transit") || statusLower.includes("dispatched") || statusLower.includes("shipped") || statusLower.includes("manifested")) {
        newStatus = "shipped";
      } else if (statusLower.includes("rto") || statusLower.includes("returned")) {
        newStatus = "returned";
      } else if (statusLower.includes("cancelled")) {
        newStatus = "cancelled";
      }

      if (newStatus && order.orderStatus !== newStatus) {
        order.orderStatus = newStatus;
        order.statusHistory.push({ status: newStatus, updatedAt: new Date() });
        await order.save();
        sendOrderStatusWhatsApp(order, newStatus);
      } else {
        await order.save();
      }
    }

    const populatedOrder = await Order.findById(order._id).populate("user", "name phone email");
    return res.status(200).json({
      success: true,
      message: `Delhivery tracking synced: ${order.delhiveryStatus || order.orderStatus}`,
      order: populatedOrder,
      trackData,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/orders/:id/delhivery/label
 * Generate printable thermal/PDF shipping label for Delhivery parcel
 */
async function getDelhiveryLabel(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const waybill = order.delhiveryWaybill || order.awbNumber || order.trackingId;
    if (!waybill) {
      return res.status(400).json({ message: "Please book shipment with Delhivery first to generate label." });
    }

    const delhivery = require("../utils/delhivery");
    const labelData = await delhivery.generateDelhiveryLabel(waybill);

    order.delhiveryLabelUrl = labelData.labelUrl;
    await order.save();

    return res.status(200).json({
      success: true,
      labelUrl: labelData.labelUrl,
      waybill,
      orderNumber: order.orderNumber,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/orders/:id/delhivery/pickup
 * Schedule Doorstep courier pickup for Delhivery order
 */
async function scheduleDelhiveryPickupHandler(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).populate("user");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const waybill = order.delhiveryWaybill || order.awbNumber;
    if (!waybill) {
      return res.status(400).json({ message: "Please book shipment with Delhivery first to generate AWB before scheduling pickup." });
    }

    const delhivery = require("../utils/delhivery");
    const pickupDate = req.body?.pickupDate;
    const pickupTime = req.body?.pickupTime || "16:00:00";
    const packageCount = Number(req.body?.packageCount || 1);

    const pickupRes = await delhivery.requestDelhiveryPickup({
      pickupLocation: process.env.DELHIVERY_PICKUP_LOCATION || "prada",
      pickupDate,
      pickupTime,
      packageCount,
    });

    order.delhiveryPickupStatus = "Scheduled";
    if (pickupRes.pickupToken) {
      order.delhiveryPickupId = String(pickupRes.pickupToken);
    }
    if (pickupDate) order.delhiveryPickupDate = pickupDate;
    if (pickupTime) order.delhiveryPickupSlot = pickupTime;
    await order.save();
    const populatedOrder = await Order.findById(order._id).populate("user", "name phone email");

    return res.status(200).json({
      success: true,
      message: pickupRes.message || "Doorstep courier pickup scheduled successfully with Delhivery!",
      order: populatedOrder,
      pickupRes,
    });
  } catch (error) {
    const errMsg = error.message || "Failed to schedule Delhivery pickup.";
    if (errMsg.toLowerCase().includes("wallet balance") || errMsg.toLowerCase().includes("prepaid") || errMsg.toLowerCase().includes("less than 500")) {
      return res.status(400).json({
        message: `Delhivery Wallet Alert: ${errMsg}. A minimum balance of ₹500 is required in your one.delhivery.com wallet to schedule doorstep courier pickup. Please recharge your Delhivery One wallet.`,
      });
    }
    return res.status(400).json({ message: errMsg });
  }
}

/**
 * POST /api/shipping/delhivery/webhook
 * Public webhook endpoint for automated real-time status updates from Delhivery
 */
async function handleDelhiveryWebhook(req, res, next) {
  try {
    const payload = req.body;
    console.log("Delhivery Webhook Received:", JSON.stringify(payload));

    const waybill = payload.waybill || payload.Shipment?.AWB || payload.wbn;
    if (waybill) {
      const order = await Order.findOne({
        $or: [{ delhiveryWaybill: waybill }, { awbNumber: waybill }, { trackingId: waybill }],
      });

      if (order) {
        const status = payload.status || payload.Shipment?.Status?.Status || "";
        const location = payload.location || payload.Shipment?.Status?.StatusLocation || "";

        order.delhiveryStatus = status;
        if (location) order.delhiveryLastLocation = location;

        const statusLower = status.toLowerCase();
        let newStatus = null;
        if (statusLower.includes("delivered")) newStatus = "delivered";
        else if (statusLower.includes("out for delivery")) newStatus = "out_for_delivery";
        else if (statusLower.includes("in transit") || statusLower.includes("dispatched") || statusLower.includes("manifested")) newStatus = "shipped";
        else if (statusLower.includes("rto") || statusLower.includes("returned")) newStatus = "returned";

        if (newStatus && order.orderStatus !== newStatus) {
          order.orderStatus = newStatus;
          order.statusHistory.push({ status: newStatus, updatedAt: new Date() });
          await order.save();
          sendOrderStatusWhatsApp(order, newStatus);
        } else {
          await order.save();
        }
      }
    }

    return res.status(200).json({ success: true, message: "Webhook processed successfully" });
  } catch (error) {
    console.error("Delhivery Webhook Error:", error);
    return res.status(200).json({ success: false, message: error.message });
  }
}

/**
 * POST /api/admin/orders/:id/cancel
 * Cancel order by Admin:
 * 1. Cancels Delhivery shipment via /api/p/edit (if waybill exists)
 * 2. If prepaid & autoRefund=true, initiates 100% Razorpay refund back to original payment method
 * 3. Updates order status to 'cancelled' and payment status to 'refunded'
 * 4. Sends automated WhatsApp notification to customer
 */
async function adminCancelOrderHandler(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).populate("user", "name phone email");
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.orderStatus === "cancelled") {
      return res.status(400).json({ message: "This order is already cancelled." });
    }

    const { reason = "Cancelled by admin", autoRefund = true } = req.body || {};
    let cancellationNotes = [];

    // 1. Cancel Delhivery Shipment if Waybill exists
    const waybill = order.delhiveryWaybill || order.awbNumber;
    let delhiveryCancelled = false;
    if (waybill) {
      try {
        const delhivery = require("../utils/delhivery");
        const cancelRes = await delhivery.cancelDelhiveryShipment(waybill);
        delhiveryCancelled = true;
        order.delhiveryStatus = "Cancelled";
        cancellationNotes.push(`Delhivery shipment #${waybill} cancelled`);
      } catch (delErr) {
        console.warn(`[Admin Cancel] Delhivery cancel notice for AWB ${waybill}:`, delErr.message);
        cancellationNotes.push(`Delhivery notice: ${delErr.message}`);
      }
    }

    // 2. Process 100% Razorpay Refund if Prepaid
    let refundInfo = null;
    const isPrepaid = order.paymentStatus === "paid" || (order.paymentInfo && order.paymentInfo.razorpayPaymentId);
    const paymentId = order.paymentInfo?.razorpayPaymentId;

    if (isPrepaid && autoRefund && order.paymentStatus !== "refunded") {
      if (paymentId) {
        try {
          const Razorpay = require("razorpay");
          const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET,
          });

          if (
            process.env.RAZORPAY_KEY_ID &&
            !process.env.RAZORPAY_KEY_ID.includes("mock") &&
            process.env.RAZORPAY_KEY_SECRET
          ) {
            refundInfo = await razorpay.payments.refund(paymentId, {
              amount: Math.round(Number(order.totalAmount || 0) * 100),
              notes: {
                reason: (reason || "Admin order cancellation").slice(0, 255),
                orderId: order._id.toString(),
                orderNumber: order.orderNumber,
              },
            });
            order.paymentStatus = "refunded";
            if (!order.paymentInfo) order.paymentInfo = {};
            order.paymentInfo.razorpayRefundId = refundInfo.id;
            cancellationNotes.push(`100% refund processed via Razorpay (ID: ${refundInfo.id})`);
          } else {
            refundInfo = { id: `rfnd_mock_cancel_${Date.now()}`, simulated: true };
            order.paymentStatus = "refunded";
            if (!order.paymentInfo) order.paymentInfo = {};
            order.paymentInfo.razorpayRefundId = refundInfo.id;
            cancellationNotes.push(`[SIMULATED] 100% refund processed (ID: ${refundInfo.id})`);
          }
        } catch (refundErr) {
          const errMsg = refundErr.error?.description || refundErr.message || String(refundErr);
          console.error("[Admin Cancel] Razorpay refund error:", errMsg);
          if (errMsg.toLowerCase().includes("already") && errMsg.toLowerCase().includes("refund")) {
            order.paymentStatus = "refunded";
            cancellationNotes.push("Payment was already refunded on Razorpay");
          } else {
            order.paymentStatus = "refund_pending";
            cancellationNotes.push(`Razorpay refund notice: ${errMsg}`);
          }
        }
      } else {
        cancellationNotes.push("Razorpay paymentId not found. Manual refund required.");
      }
    }

    // 3. Restore product inventory / variant stock
    if (Array.isArray(order.items)) {
      for (const item of order.items) {
        if (item.product && item.variantSku) {
          try {
            await Product.updateOne(
              { _id: item.product, "variants.sku": item.variantSku },
              { $inc: { "variants.$.stock": item.quantity || 1 } }
            );
          } catch (stockErr) {
            console.error(`[Admin Cancel] Failed to restock SKU ${item.variantSku}:`, stockErr.message);
          }
        }
      }
    }

    // 4. Update Order Record
    order.orderStatus = "cancelled";
    order.cancellationReason = reason || "Cancelled by admin";
    order.cancelledBy = "admin";
    order.cancelledAt = new Date();

    if (Array.isArray(order.statusHistory)) {
      order.statusHistory.push({
        status: "cancelled",
        comment: `Cancelled by admin: ${reason || "No reason specified"}. ${cancellationNotes.join(". ")}`,
        updatedAt: new Date(),
      });
    }

    await order.save();

    // 4. Send WhatsApp Notifications to Customer (Cancel + Refund if refunded)
    const populatedOrder = await Order.findById(order._id).populate("user", "name phone email");
    sendOrderStatusWhatsApp(populatedOrder || order, "cancelled");
    if (order.paymentStatus === "refunded") {
      sendRefundWhatsApp(populatedOrder || order, {
        amount: order.totalAmount,
        refundId: order.paymentInfo?.razorpayRefundId,
        reason: order.cancellationReason || "Order cancelled by store",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Order #${order.orderNumber} cancelled successfully. ${cancellationNotes.join(". ")}`,
      order: populatedOrder,
      delhiveryCancelled,
      refundInfo,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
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
};

