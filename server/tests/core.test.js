const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { generateOtp, hashOtp, compareOtp } = require("../utils/otpService");
const { sendEmail } = require("../utils/emailService");
const { checkDelhiveryPincode } = require("../utils/delhivery");
const { sanitizeTemplateValue } = require("../utils/whatsappService");
const { validateAddressAndServiceability } = require("../utils/addressValidation");

test("OTP generation, hashing, and comparison", async () => {
  const otp = generateOtp();
  assert.match(otp, /^\d{6}$/);
  const hashed = await hashOtp(otp);
  assert.notEqual(hashed, otp);
  assert.equal(await compareOtp(otp, hashed), true);
  assert.equal(await compareOtp("000000", hashed), false);
});

test("Email service skips invalid addresses and logs valid dev-mode emails", async () => {
  const skipped = await sendEmail({ to: "", subject: "Test", text: "Hi" });
  assert.equal(skipped.skipped, true);

  const originalResend = process.env.RESEND_API_KEY;
  const originalBrevo = process.env.BREVO_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.BREVO_API_KEY;

  const result = await sendEmail({
    to: "test@example.com",
    subject: "Smoke Test",
    text: "Hello MurtiPuja",
  });
  assert.equal(result.simulated, true);

  if (originalResend !== undefined) process.env.RESEND_API_KEY = originalResend;
  if (originalBrevo !== undefined) process.env.BREVO_API_KEY = originalBrevo;
});

test("Delhivery pincode helper validates graceful fallback when token unset", async () => {
  const originalToken = process.env.DELHIVERY_API_TOKEN;
  process.env.DELHIVERY_API_TOKEN = "your_delhivery_api_token";
  const res = await checkDelhiveryPincode("394101");
  assert.equal(res.serviceable, true);
  assert.equal(res.pincode, "394101");
  if (originalToken !== undefined) process.env.DELHIVERY_API_TOKEN = originalToken;
});

test("Controllers export expected handlers", () => {
  const cartCtrl = require("../controllers/cartController");
  assert.equal(typeof cartCtrl.mergeCart, "function");

  const authCtrl = require("../controllers/authController");
  assert.equal(typeof authCtrl.getCustomers, "function");

  const orderCtrl = require("../controllers/orderController");
  assert.equal(typeof orderCtrl.handleRazorpayWebhook, "function");
  assert.equal(typeof orderCtrl.checkPincodeServiceability, "function");

  const { DEFAULT_PAGES } = require("../controllers/pageController");
  assert.ok(DEFAULT_PAGES["privacy-policy"]);
});

test("WhatsApp messages do not contain hardcoded localhost URLs", () => {
  const authCode = fs.readFileSync(path.join(__dirname, "../controllers/authController.js"), "utf8");
  const cartCode = fs.readFileSync(path.join(__dirname, "../controllers/cartController.js"), "utf8");
  assert.equal(authCode.includes("http://localhost:3000"), false);
  assert.equal(cartCode.includes("http://localhost:3000"), false);
});

test("WhatsApp template sanitizer strips newlines and tabs for MSG91", () => {
  const cleaned = sanitizeTemplateValue("Hi Rutu,\n\nYou added \"Shiva\" to cart.\n\nLink: https://murtipuja.com/cart");
  assert.equal(/[\r\n\t]/.test(cleaned), false);
  assert.equal(cleaned, 'Hi Rutu, You added "Shiva" to cart. Link: https://murtipuja.com/cart');
});

test("Address validation rejects 5-digit PIN 12345, leading-zero PIN, and invalid mobile", async () => {
  const badPin5 = await validateAddressAndServiceability({
    addressLine1: "Test Road",
    city: "Surat",
    state: "Gujarat",
    pincode: "12345",
    phone: "9876543210",
    requirePhone: true,
  });
  assert.equal(badPin5.valid, false);

  const badPinZero = await validateAddressAndServiceability({
    addressLine1: "Test Road",
    city: "Surat",
    state: "Gujarat",
    pincode: "012345",
    phone: "9876543210",
    requirePhone: true,
  });
  assert.equal(badPinZero.valid, false);

  const badPhone = await validateAddressAndServiceability({
    addressLine1: "Test Road",
    city: "Surat",
    state: "Gujarat",
    pincode: "394101",
    phone: "12345",
    requirePhone: true,
  });
  assert.equal(badPhone.valid, false);
});

