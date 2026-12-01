const axios = require("axios");
const fs = require("fs");
const path = require("path");

/**
 * Transactional Email Service
 * Supports Resend (RESEND_API_KEY), Brevo (BREVO_API_KEY), or MSG91 Email.
 * Falls back to writing email.log in dev mode when no provider key is configured.
 */
async function sendEmail({ to, subject, html, text }) {
  if (!to || typeof to !== "string" || !to.includes("@")) {
    return { skipped: true, reason: "No valid recipient email" };
  }

  const fromEmail = process.env.EMAIL_FROM || "MurtiPuja Studio <support@murtipuja.com>";
  const fromName = process.env.EMAIL_FROM_NAME || "MurtiPuja Studio";
  const fromAddress = process.env.EMAIL_FROM_ADDRESS || "support@murtipuja.com";

  // 1. Resend API
  if (process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.includes("your_")) {
    try {
      const response = await axios.post(
        "https://api.resend.com/emails",
        {
          from: fromEmail,
          to: [to],
          subject,
          html,
          text,
        },
        {
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          timeout: 10000,
        }
      );
      return { provider: "resend", data: response.data };
    } catch (err) {
      console.error("[Email Resend Error]:", err.response?.data || err.message);
      throw err;
    }
  }

  // 2. Brevo API
  if (process.env.BREVO_API_KEY && !process.env.BREVO_API_KEY.includes("your_")) {
    try {
      const response = await axios.post(
        "https://api.brevo.com/v3/smtp/email",
        {
          sender: { name: fromName, email: fromAddress },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          textContent: text,
        },
        {
          headers: {
            "api-key": process.env.BREVO_API_KEY,
            "Content-Type": "application/json",
          },
          timeout: 10000,
        }
      );
      return { provider: "brevo", data: response.data };
    } catch (err) {
      console.error("[Email Brevo Error]:", err.response?.data || err.message);
      throw err;
    }
  }

  // 3. Dev / Log fallback
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] To: ${to} | Subject: ${subject}\n${text || ""}\n---\n`;
  console.log(`\n========================================\n[DEV MODE] Email to ${to}\nSubject: ${subject}\n========================================\n`);
  try {
    fs.appendFileSync(path.join(__dirname, "..", "email.log"), logEntry);
  } catch (e) {
    // Ignore file write error
  }
  return { simulated: true };
}

async function sendOrderConfirmationEmail(order) {
  const to = order?.user?.email;
  if (!to) return;

  const clientBaseUrl = (process.env.CLIENT_URL || "https://murtipuja.com").replace(/\/+$/, "");
  const customerName = order.shippingAddress?.fullName || order.user?.name || "Devotee";
  const trackingUrl = `${clientBaseUrl}/track-order?orderId=${order.orderNumber}`;
  const itemsRows = (order.items || [])
    .map(
      (item) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #eee;">${item.title} (${item.size || ""} / ${item.finish || ""})</td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:center;">${item.quantity}</td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">₹${item.price * item.quantity}</td>
        </tr>`
    )
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111;border:1px solid #e5e5e5;padding:24px;">
      <h2 style="margin:0 0 8px;text-transform:uppercase;letter-spacing:1px;">Order Confirmed — #${order.orderNumber}</h2>
      <p style="color:#555;font-size:14px;">Namaste ${customerName}, thank you for your sacred order with <strong>MurtiPuja</strong>.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
        <thead>
          <tr style="border-bottom:2px solid #111;text-align:left;">
            <th style="padding:8px 0;">Sculpture</th>
            <th style="padding:8px 0;text-align:center;">Qty</th>
            <th style="padding:8px 0;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>
      <p style="font-size:15px;font-weight:bold;text-align:right;">Total Paid: ₹${order.totalAmount}</p>
      <p style="margin-top:20px;">
        <a href="${trackingUrl}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;text-decoration:none;font-weight:bold;font-size:12px;text-transform:uppercase;">Track Your Order</a>
      </p>
      <p style="color:#777;font-size:12px;margin-top:24px;">Note: Please record an uncut continuous unboxing video before opening the outer courier seal for any transit claim.</p>
    </div>
  `;

  return sendEmail({
    to,
    subject: `Order Confirmed #${order.orderNumber} — MurtiPuja`,
    html,
    text: `Namaste ${customerName}, your MurtiPuja order #${order.orderNumber} of ₹${order.totalAmount} is confirmed. Track here: ${trackingUrl}`,
  }).catch((err) => console.warn("[Email] Order confirmation failed:", err.message));
}

async function sendOrderStatusEmail(order, newStatus) {
  const to = order?.user?.email;
  if (!to || !["shipped", "out_for_delivery", "delivered", "cancelled"].includes(newStatus)) return;

  const clientBaseUrl = (process.env.CLIENT_URL || "https://murtipuja.com").replace(/\/+$/, "");
  const customerName = order.shippingAddress?.fullName || order.user?.name || "Devotee";
  const trackingUrl = `${clientBaseUrl}/track-order?orderId=${order.orderNumber}`;
  const awb = order.delhiveryWaybill || order.awbNumber || order.trackingId || "";
  const statusLabel = newStatus.replace(/_/g, " ").toUpperCase();

  return sendEmail({
    to,
    subject: `Order #${order.orderNumber} Update: ${statusLabel} — MurtiPuja`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111;border:1px solid #e5e5e5;padding:24px;">
        <h2 style="margin:0 0 8px;text-transform:uppercase;">Order Status: ${statusLabel}</h2>
        <p style="font-size:14px;color:#444;">Namaste ${customerName}, your order <strong>#${order.orderNumber}</strong> is now <strong>${statusLabel}</strong>.</p>
        ${awb ? `<p style="font-size:13px;">Tracking / AWB: <strong>${awb}</strong> (${order.courierPartner || "Courier"})</p>` : ""}
        <p style="margin-top:16px;">
          <a href="${trackingUrl}" style="display:inline-block;background:#111;color:#fff;padding:10px 18px;text-decoration:none;font-weight:bold;font-size:12px;text-transform:uppercase;">View Live Tracking</a>
        </p>
      </div>
    `,
    text: `Namaste ${customerName}, your MurtiPuja order #${order.orderNumber} status is now ${statusLabel}.${awb ? ` AWB: ${awb}.` : ""} Track: ${trackingUrl}`,
  }).catch((err) => console.warn("[Email] Order status update failed:", err.message));
}

async function sendInquiryAckEmail(inquiry) {
  if (!inquiry?.email) return;
  const isContact = inquiry.type === "contact";
  return sendEmail({
    to: inquiry.email,
    subject: isContact
      ? "We received your message — MurtiPuja Support"
      : "Bulk / Custom Order Inquiry Received — MurtiPuja",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111;border:1px solid #e5e5e5;padding:24px;">
        <h2 style="margin:0 0 8px;text-transform:uppercase;">Namaste ${inquiry.name}</h2>
        <p style="font-size:14px;color:#444;">Thank you for contacting <strong>MurtiPuja Studio</strong>. Our concierge team has received your ${isContact ? "support message" : "bulk/custom inquiry"} and will get back to you within 24 working hours.</p>
        ${inquiry.productTitle ? `<p style="font-size:13px;"><strong>Subject / Item:</strong> ${inquiry.productTitle}</p>` : ""}
        <p style="font-size:12px;color:#777;margin-top:20px;">For urgent assistance, WhatsApp us at +91 88664 45729 (Mon–Sat, 10 AM – 7 PM IST).</p>
      </div>
    `,
    text: `Namaste ${inquiry.name}, we received your ${isContact ? "support message" : "bulk inquiry"} at MurtiPuja Studio and will respond within 24 working hours.`,
  }).catch((err) => console.warn("[Email] Inquiry ack failed:", err.message));
}

module.exports = {
  sendEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusEmail,
  sendInquiryAckEmail,
};

