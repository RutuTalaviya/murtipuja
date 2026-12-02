const { checkDelhiveryPincode } = require("./delhivery");

const PINCODE_REGEX = /^[1-9]\d{5}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

function normalizeIndianPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Validates Indian address fields, 6-digit PIN code format, optional mobile number,
 * and checks courier serviceability via Delhivery.
 */
async function validateAddressAndServiceability({
  addressLine1,
  city,
  state,
  pincode,
  phone,
  requirePhone = false,
}) {
  if (!addressLine1 || !String(addressLine1).trim()) {
    return { valid: false, message: "Address Line 1 is required." };
  }
  if (!city || !String(city).trim()) {
    return { valid: false, message: "City is required." };
  }
  if (!state || !String(state).trim()) {
    return { valid: false, message: "State is required." };
  }

  const cleanPin = String(pincode || "").trim();
  if (!PINCODE_REGEX.test(cleanPin)) {
    return {
      valid: false,
      message: "Please enter a valid 6-digit Indian PIN code (cannot start with 0).",
    };
  }

  let cleanPhone = "";
  if (requirePhone || (phone && String(phone).trim())) {
    cleanPhone = normalizeIndianPhone(phone);
    if (!PHONE_REGEX.test(cleanPhone)) {
      return {
        valid: false,
        message: "Please enter a valid 10-digit Indian mobile number.",
      };
    }
  }

  const pinCheck = await checkDelhiveryPincode(cleanPin);
  if (!pinCheck.serviceable) {
    return {
      valid: false,
      message: `Sorry, delivery is currently not serviceable at PIN code ${cleanPin}. Please enter a valid serviceable PIN code.`,
      pinCheck,
    };
  }

  return { valid: true, cleanPin, cleanPhone, pinCheck };
}

module.exports = {
  PINCODE_REGEX,
  PHONE_REGEX,
  normalizeIndianPhone,
  validateAddressAndServiceability,
};

