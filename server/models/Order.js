const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  variantSku: { type: String, required: true },
  title: { type: String, required: true },
  image: { type: String },
  size: { type: String, required: true },
  finish: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true, min: 1 },
});

const addressSchema = new mongoose.Schema({
  fullName: { type: String },
  name: { type: String },
  phone: { type: String },
  addressLine1: { type: String, required: true },
  addressLine2: { type: String },
  city: { type: String, required: true },
  state: { type: String, required: true },
  pincode: { type: String, required: true },
  country: { type: String, default: "India" },
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: [orderItemSchema],
    shippingAddress: { type: addressSchema, required: true },
    billingAddress: { type: addressSchema, required: true },
    paymentMethod: { type: String, default: "razorpay" },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded", "refund_pending", "refund_failed"],
      default: "pending",
    },
    paymentInfo: {
      razorpayOrderId: { type: String },
      razorpayPaymentId: { type: String },
      razorpaySignature: { type: String },
      razorpayRefundId: { type: String },
    },
    orderStatus: {
      type: String,
      enum: ["placed", "confirmed", "shipped", "out_for_delivery", "delivered", "cancelled", "returned"],
      default: "placed",
    },
    subtotal: { type: Number, required: true },
    shippingFee: { type: Number, required: true, default: 0 },
    discount: { type: Number, required: true, default: 0 },
    comboDiscount: { type: Number, required: true, default: 0 },
    autoOfferDiscount: { type: Number, required: true, default: 0 },
    tax: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true },
    couponApplied: { type: String },
    appliedComboOffers: [{ type: String }],
    appliedAutoOffers: [{ type: String }],
    trackingId: { type: String },
    courierPartner: { type: String, default: "Delhivery Express" },
    shiprocketOrderId: { type: String },
    shiprocketShipmentId: { type: String },
    awbNumber: { type: String },
    delhiveryWaybill: { type: String },
    delhiveryStatus: { type: String },
    delhiveryLastLocation: { type: String },
    delhiveryExpectedDelivery: { type: Date },
    delhiveryLabelUrl: { type: String },
    delhiveryPickupStatus: { type: String },
    delhiveryPickupId: { type: String },
    delhiveryPickupDate: { type: String },
    delhiveryPickupSlot: { type: String },
    packageType: { type: String, enum: ["box", "card", "flyer"], default: "box" },
    plasticPackaging: { type: Boolean, default: false },
    shippingMode: { type: String, enum: ["Surface", "Express"], default: "Surface" },
    isFragile: { type: Boolean, default: false },
    packageWeight: { type: Number, default: 500 },
    packageDimensions: {
      length: { type: Number, default: 15 },
      width: { type: Number, default: 15 },
      height: { type: Number, default: 15 },
    },
    delhiveryScans: [
      {
        scanDateTime: { type: Date },
        location: { type: String },
        status: { type: String },
        activity: { type: String },
        instructions: { type: String },
      },
    ],
    statusHistory: [
      {
        status: { type: String, required: true },
        comment: { type: String },
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    returnPolicyAcknowledged: { type: Boolean, default: false },
    acknowledgedAt: { type: Date },
    cancellationReason: { type: String },
    cancelledBy: { type: String, enum: ["customer", "admin"], default: null },
    cancelledAt: { type: Date },
    returnRequest: {
      isRequested: { type: Boolean, default: false },
      requestType: { type: String, enum: ["exchange", "return"], default: null },
      claimReasonType: { type: String, enum: ["damage", "size_color", "wrong_item", "other"], default: null },
      condition: { type: String, enum: ["broken_damaged", "good_condition"], default: "broken_damaged" },
      reason: { type: String },
      unboxingVideoUrl: { type: String },
      unboxingVideoVerified: { type: Boolean, default: false },
      originalVariantSku: { type: String },
      originalPrice: { type: Number, default: 0 },
      exchangeVariantSku: { type: String, default: null },
      replacementPrice: { type: Number, default: 0 },
      priceDifference: { type: Number, default: 0 }, // +ve: customer owes, -ve: refund owed
      differencePaymentStatus: {
        type: String,
        enum: ["not_applicable", "pending", "paid", "refund_pending", "refunded"],
        default: "not_applicable",
      },
      differencePaymentInfo: {
        razorpayOrderId: { type: String },
        razorpayPaymentId: { type: String },
        razorpaySignature: { type: String },
      },
      inspectionResult: {
        type: String,
        enum: ["pending", "intact_received", "transit_damaged_50_percent", "rejected_damaged"],
        default: "pending",
      },
      transitDamageCompensationAmount: { type: Number, default: 0 },
      transitDamageRefundId: { type: String },
      status: {
        type: String,
        enum: [
          "requested",
          "under_review",
          "approved",
          "pickup_scheduled",
          "in_transit",
          "received",
          "replacement_shipped",
          "completed",
          "rejected",
        ],
        default: null,
      },
      adminNotes: { type: String },
      requestedAt: { type: Date },
      resolvedAt: { type: Date },
      refundProcessedAt: { type: Date },
    },
  },
  { timestamps: true }
);

// High performance query & tracking indexes
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1 });
orderSchema.index({ awbNumber: 1 });
orderSchema.index({ delhiveryWaybill: 1 });
orderSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Order", orderSchema);
