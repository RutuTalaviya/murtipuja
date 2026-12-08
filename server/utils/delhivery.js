const axios = require("axios");

/**
 * Delhivery One (Express B2C Logistics) Integration Helper
 * Documentation: https://one.delhivery.com/ & https://delhivery-express.freshdesk.com/
 */

function getBaseUrl() {
  const isSandbox = process.env.DELHIVERY_SANDBOX === "true";
  return isSandbox
    ? "https://staging-express.delhivery.com"
    : "https://track.delhivery.com";
}

function getApiToken() {
  return (process.env.DELHIVERY_API_TOKEN || "").trim();
}

/**
 * Create/Book a B2C Express Shipment with Delhivery One
 * @param {Object} order - MurtiPuja Order document
 * @param {Object} user - Customer document
 */
async function createDelhiveryShipment(order, user = {}, packageDetails = {}) {
  const token = getApiToken();
  const rawType = String(packageDetails.packageType || "").toLowerCase();
  const packageType = ["box", "card", "flyer"].includes(rawType) ? rawType : "box";
  const plasticPackaging = packageType === "flyer" || packageType === "card";
  const shippingMode = packageDetails.shippingMode === "Express" ? "Express" : "Surface";
  const isFragile = Boolean(packageDetails.isFragile);

  const defaultDimsByType = {
    box: { weight: 500, length: 15, width: 15, height: 15 },
    card: { weight: 200, length: 22, width: 16, height: 2 },
    flyer: { weight: 300, length: 25, width: 20, height: 4 },
  };
  const defaults = defaultDimsByType[packageType] || defaultDimsByType.box;

  if (!token || token.includes("your_delhivery_api_token")) {
    console.warn("WARNING: DELHIVERY_API_TOKEN not configured in server/.env. Using mock mode.");
    const mockWaybill = "DEL" + Math.floor(100000000000 + Math.random() * 900000000000);
    return {
      success: true,
      isMock: true,
      waybill: mockWaybill,
      courierPartner: "Delhivery Express",
      status: "Manifested",
      message: `[MOCK] Delhivery (${shippingMode} · ${plasticPackaging ? "Flyer" : "Box"}) shipment booked for Order ${order.orderNumber}. Waybill: ${mockWaybill}`,
      packageDetails: {
        packageType,
        plasticPackaging,
        shippingMode,
        isFragile,
        weight: Number(packageDetails.weight) || defaults.weight,
        length: Number(packageDetails.length) || defaults.length,
        width: Number(packageDetails.width) || defaults.width,
        height: Number(packageDetails.height) || defaults.height,
      },
    };
  }

  const baseUrl = getBaseUrl();
  const pickupLocation = process.env.DELHIVERY_PICKUP_LOCATION || "prada";

  // Use admin-entered dimensions and weight if provided, else type-based defaults
  const boxLength = Math.max(1, Number(packageDetails.length) || defaults.length);
  const boxWidth = Math.max(1, Number(packageDetails.width) || defaults.width);
  const boxHeight = Math.max(1, Number(packageDetails.height) || defaults.height);
  const packageWeightGrams = Math.max(50, Number(packageDetails.weight) || defaults.weight);

  const totalItems = (order.items || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
  const productsDesc = order.items.map((i) => `${i.title} (${i.size || "Standard"}/${i.finish || "Matte"}) x${i.quantity}`).join(", ").slice(0, 200);

  const customerName = (user.name || order.shippingAddress.name || "Customer").trim();
  const customerPhone = (order.shippingAddress.phone || user.phone || "").replace(/\D/g, "");

  const shipmentEntry = {
    name: customerName,
    add: `${order.shippingAddress.addressLine1} ${order.shippingAddress.addressLine2 || ""}`.trim(),
    pin: order.shippingAddress.pincode,
    city: order.shippingAddress.city,
    state: order.shippingAddress.state,
    country: order.shippingAddress.country || "India",
    phone: customerPhone,
    order: order.orderNumber,
    payment_mode: "Prepaid",
    return_pin: process.env.DELHIVERY_RETURN_PINCODE || "394101",
    return_city: process.env.DELHIVERY_RETURN_CITY || "Surat",
    return_state: process.env.DELHIVERY_RETURN_STATE || "Gujarat",
    return_country: "India",
    return_add: process.env.DELHIVERY_RETURN_ADDRESS || "C-504, stair no. -1, Yamuna Palace, Satellite Rd, Sudama Chowk, Mota Varachha, Surat, Gujarat 394101",
    return_name: process.env.DELHIVERY_RETURN_NAME || "MurtiPuja Studio",
    return_phone: process.env.DELHIVERY_RETURN_PHONE || "+918866445729",
    products_desc: productsDesc,
    order_date: new Date(order.createdAt).toISOString().slice(0, 19).replace("T", " "),
    total_amount: Number(order.totalAmount || 0),
    cod_amount: 0,
    seller_add: process.env.DELHIVERY_RETURN_ADDRESS || "C-504, stair no. -1, Yamuna Palace, Satellite Rd, Sudama Chowk, Mota Varachha, Surat, Gujarat 394101",
    seller_name: "MurtiPuja",
    seller_inv: order.orderNumber,
    quantity: String(totalItems),
    waybill: "", // Auto-assigned by Delhivery
    shipment_length: boxLength,
    shipment_width: boxWidth,
    shipment_height: boxHeight,
    weight: packageWeightGrams,
    shipping_mode: shippingMode,
    plastic_packaging: plasticPackaging,
    pickup_location: pickupLocation,
  };
  if (isFragile) {
    shipmentEntry.fragile_shipment = true;
  }

  const shipmentData = {
    shipments: [shipmentEntry],
    pickup_location: {
      name: pickupLocation,
    },
  };

  try {
    const postData = `format=json&data=${encodeURIComponent(JSON.stringify(shipmentData))}`;

    const response = await axios.post(`${baseUrl}/api/cmu/create.json`, postData, {
      headers: {
        Authorization: `Token ${token}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      timeout: 20000,
    });

    const resData = response.data;
    console.log("Delhivery CMU Response:", JSON.stringify(resData));

    if (resData.packages && resData.packages.length > 0) {
      const pkg = resData.packages[0];
      if (pkg.status === "Fail") {
        const errorMsg = (pkg.remarks && pkg.remarks.join(", ")) || "Delhivery booking failed";
        throw new Error(errorMsg);
      }

      return {
        success: true,
        waybill: pkg.waybill || pkg.wb,
        refnum: pkg.refnum || order.orderNumber,
        status: pkg.status || "Success",
        courierPartner: "Delhivery Express",
        remarks: pkg.remarks,
        rawResponse: resData,
        packageDetails: {
          packageType,
          plasticPackaging,
          shippingMode,
          isFragile,
          weight: packageWeightGrams,
          length: boxLength,
          width: boxWidth,
          height: boxHeight,
        },
      };
    }

    if (resData.success === false || resData.error) {
      throw new Error(resData.error || resData.message || "Failed to create Delhivery shipment");
    }

    return {
      success: true,
      waybill: resData.waybill || resData.upload_wbn,
      courierPartner: "Delhivery Express",
      rawResponse: resData,
      packageDetails: {
        packageType,
        plasticPackaging,
        shippingMode,
        isFragile,
        weight: packageWeightGrams,
        length: boxLength,
        width: boxWidth,
        height: boxHeight,
      },
    };
  } catch (error) {
    const errDetails = error.response?.data || error.message;
    console.error("Delhivery Booking Error:", errDetails);
    throw new Error(typeof errDetails === "string" ? errDetails : JSON.stringify(errDetails));
  }
}

/**
 * Track an existing shipment via Delhivery Live Tracking API
 * @param {string} waybill - Delhivery Waybill / AWB Number
 */
async function trackDelhiveryShipment(waybill) {
  const token = getApiToken();

  if (!token || token.includes("your_delhivery_api_token")) {
    return {
      success: true,
      isMock: true,
      waybill,
      status: "In Transit",
      location: "Surat Central Hub, Gujarat",
      expectedDelivery: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      scans: [
        {
          scanDateTime: new Date().toISOString(),
          location: "Surat Logistics Hub",
          status: "In Transit",
          activity: "Package dispatched via Air Cargo Express",
          instructions: "On schedule",
        },
        {
          scanDateTime: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
          location: "MurtiPuja Surat Studio",
          status: "Manifested",
          activity: "Sacred murti packed & handed over to Delhivery courier executive",
          instructions: "Pickup completed",
        },
      ],
    };
  }

  const baseUrl = getBaseUrl();

  try {
    const response = await axios.get(`${baseUrl}/api/v1/packages/json/?waybill=${encodeURIComponent(waybill)}`, {
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json",
      },
      timeout: 15000,
    });

    const data = response.data;
    const shipmentData = data.ShipmentData?.[0]?.Shipment;

    if (!shipmentData) {
      return {
        success: false,
        message: "No tracking data found for this Waybill in Delhivery.",
        raw: data,
      };
    }

    const currentStatusObj = shipmentData.Status || {};
    const scansList = (shipmentData.Scans || []).map((s) => {
      const scan = s.ScanDetail || {};
      return {
        scanDateTime: scan.ScanDateTime || scan.ScannedDateTime,
        location: scan.ScannedLocation || scan.ScanLocation || "",
        status: scan.ScanType || scan.Scan,
        activity: scan.Instructions || scan.Comment || scan.ScanType || "Status Updated",
        instructions: scan.Instructions || "",
      };
    });

    return {
      success: true,
      waybill,
      status: currentStatusObj.Status || currentStatusObj.StatusType || "In Transit",
      statusType: currentStatusObj.StatusType,
      statusCode: currentStatusObj.StatusCode,
      location: currentStatusObj.StatusLocation || "",
      statusDateTime: currentStatusObj.StatusDateTime,
      expectedDelivery: shipmentData.ExpectedDeliveryDate || null,
      origin: shipmentData.Origin,
      destination: shipmentData.Destination,
      consignee: shipmentData.Consignee?.Name,
      scans: scansList,
      raw: shipmentData,
    };
  } catch (error) {
    console.error("Delhivery Track Error:", error.response?.data || error.message);
    throw new Error(error.response?.data?.message || error.message || "Failed to fetch Delhivery tracking data");
  }
}

/**
 * Generate Shipping Label / Packing Slip URL for Delhivery Waybill
 * @param {string} waybill - Delhivery Waybill Number
 */
async function generateDelhiveryLabel(waybill) {
  const token = getApiToken();
  const baseUrl = getBaseUrl();

  if (!token || token.includes("your_delhivery_api_token")) {
    return {
      success: true,
      isMock: true,
      waybill,
      labelUrl: `https://track.delhivery.com/api/p/packing_slip?wbns=${waybill}&pdf=true`,
    };
  }

  try {
    // Delhivery Packing Slip API requires Token and returns JSON containing pre-signed S3 pdf_download_link
    const response = await axios.get(`${baseUrl}/api/p/packing_slip?wbns=${encodeURIComponent(waybill)}&pdf=true`, {
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json",
      },
      timeout: 15000,
    });

    const data = response.data;
    const s3PdfUrl = data?.packages?.[0]?.pdf_download_link;

    if (!s3PdfUrl) {
      throw new Error("Delhivery did not return a valid PDF download link.");
    }

    return {
      success: true,
      waybill,
      labelUrl: s3PdfUrl,
    };
  } catch (error) {
    const errData = error.response?.data;
    const errMsg = (typeof errData === "object" ? (errData.detail || errData.message || JSON.stringify(errData)) : errData) || error.message;
    console.error("Delhivery Label Error:", errData || error.message);
    throw new Error(errMsg || "Failed to generate Delhivery shipping label");
  }
}

/**
 * Request / Schedule Doorstep Courier Pickup with Delhivery
 * @param {Object} options - { pickupDate, pickupTime, pickupLocation, packageCount }
 */
async function requestDelhiveryPickup(options = {}) {
  const token = getApiToken();
  const baseUrl = getBaseUrl();

  if (!token || token.includes("your_delhivery_api_token")) {
    return {
      success: true,
      isMock: true,
      message: "[MOCK] Delhivery courier pickup scheduled successfully.",
      pickupToken: "MOCK_PK_" + Date.now(),
    };
  }

  const pickupLocation = options.pickupLocation || process.env.DELHIVERY_PICKUP_LOCATION || "prada";
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const pickupDate = options.pickupDate || todayStr;
  const pickupTime = options.pickupTime || "16:00:00";
  const expectedPackageCount = Number(options.packageCount || 1);

  try {
    const response = await axios.post(
      `${baseUrl}/fm/request/new/`,
      {
        pickup_time: pickupTime,
        pickup_date: pickupDate,
        pickup_location: pickupLocation,
        expected_package_count: expectedPackageCount,
      },
      {
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      }
    );

    const resData = response.data;
    console.log("Delhivery Pickup Request Response:", JSON.stringify(resData));

    return {
      success: true,
      data: resData,
      message: resData.pr_status || "Delhivery courier pickup request scheduled successfully!",
      pickupToken: resData.pr_id || resData.incoming_center_name || "",
    };
  } catch (error) {
    const errData = error.response?.data;
    const errMsg = (typeof errData === "object" ? (errData.prepaid || errData.message || errData.error || JSON.stringify(errData)) : errData) || error.message;
    console.error("Delhivery Pickup Error:", errData || error.message);
    throw new Error(errMsg);
  }
}

/**
 * Check Pincode Serviceability with Delhivery
 * @param {string} pincode - 6-digit Indian PIN code
 */
async function checkDelhiveryPincode(pincode) {
  const token = getApiToken();
  if (!token || token.includes("your_delhivery_api_token")) {
    return {
      serviceable: true,
      pincode,
      prepaid: true,
      cod: false,
      state: "Gujarat",
      city: "Surat",
    };
  }

  const baseUrl = getBaseUrl();
  try {
    const response = await axios.get(`${baseUrl}/c/api/pin-codes/json/?filter_codes=${pincode}`, {
      headers: {
        Authorization: `Token ${token}`,
      },
      timeout: 10000,
    });

    const data = response.data;
    const pinInfo = data.delivery_codes?.[0]?.postal_code;
    if (pinInfo) {
      return {
        serviceable: pinInfo.pre_paid === "Y",
        pincode,
        prepaid: pinInfo.pre_paid === "Y",
        cod: pinInfo.cod === "Y",
        city: pinInfo.district || pinInfo.city,
        state: pinInfo.state,
      };
    }
    return { serviceable: false, pincode };
  } catch (error) {
    console.error("Delhivery Pincode Error:", error.message);
    return { serviceable: true, pincode }; // Graceful fallback
  }
}

/**
 * Automatically sync all in-transit Delhivery shipments in background
 */
async function autoSyncActiveDelhiveryOrders() {
  try {
    const mongoose = require("mongoose");
    const Order = mongoose.models.Order || require("../models/Order");
    const activeOrders = await Order.find({
      orderStatus: { $in: ["shipped", "out_for_delivery"] },
      delhiveryWaybill: { $exists: true, $ne: "" },
    }).limit(50);

    if (!activeOrders || activeOrders.length === 0) return;

    for (const order of activeOrders) {
      try {
        const waybill = order.delhiveryWaybill;
        const trackData = await trackDelhiveryShipment(waybill);
        if (trackData && trackData.success) {
          order.delhiveryStatus = trackData.status || order.delhiveryStatus;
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
          }

          const statusLower = (trackData.status || "").toLowerCase();
          let newStatus = null;
          if (statusLower.includes("delivered")) newStatus = "delivered";
          else if (statusLower.includes("out for delivery")) newStatus = "out_for_delivery";
          else if (statusLower.includes("in transit") || statusLower.includes("dispatched") || statusLower.includes("manifested")) newStatus = "shipped";
          else if (statusLower.includes("rto") || statusLower.includes("returned")) newStatus = "returned";

          if (newStatus && order.orderStatus !== newStatus) {
            order.orderStatus = newStatus;
            order.statusHistory.push({ status: newStatus, updatedAt: new Date() });
          }
          await order.save();
        }
      } catch (singleErr) {
        console.warn(`Auto-sync error for Order ${order.orderNumber}:`, singleErr.message);
      }
    }
  } catch (err) {
    console.error("autoSyncActiveDelhiveryOrders error:", err.message);
  }
}

/**
 * Cancel a manifested or in-transit shipment with Delhivery
 * @param {string} waybill - Delhivery Waybill / AWB Number
 */
async function cancelDelhiveryShipment(waybill) {
  const token = getApiToken();
  const baseUrl = getBaseUrl();

  if (!token || token.includes("your_delhivery_api_token")) {
    return {
      success: true,
      isMock: true,
      waybill,
      message: `[MOCK] Delhivery shipment cancelled for waybill ${waybill}`,
    };
  }

  try {
    const response = await axios.post(
      `${baseUrl}/api/p/edit`,
      {
        waybill,
        cancellation: "true",
      },
      {
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        timeout: 15000,
      }
    );

    const resData = response.data;
    console.log("Delhivery Cancel Response:", JSON.stringify(resData));

    const remarksMsg = Array.isArray(resData.remarks)
      ? resData.remarks.join(", ")
      : resData.remarks || resData.message || "Delhivery shipment cancelled successfully";

    return {
      success: true,
      waybill,
      message: remarksMsg,
      raw: resData,
    };
  } catch (error) {
    const errDetails = error.response?.data || error.message;
    console.error("Delhivery Cancel Error:", errDetails);
    throw new Error(
      typeof errDetails === "object"
        ? errDetails.message || errDetails.error || JSON.stringify(errDetails)
        : errDetails
    );
  }
}

module.exports = {
  createDelhiveryShipment,
  trackDelhiveryShipment,
  generateDelhiveryLabel,
  requestDelhiveryPickup,
  cancelDelhiveryShipment,
  checkDelhiveryPincode,
  autoSyncActiveDelhiveryOrders,
};
