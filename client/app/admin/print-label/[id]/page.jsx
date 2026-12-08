"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getOrderById } from "@/lib/api";

// Pure JS Code 39 1D barcode generator component
function Barcode({ value, height = 56, barWidth = 1.9, showText = false }) {
  const encodings = {
    "0": "101001101101", "1": "110101100101", "2": "101011001011", "3": "110110100101",
    "4": "101001101011", "5": "110100110101", "6": "101100110101", "7": "101001011011",
    "8": "110100101101", "9": "101100101101", "A": "110101001011", "B": "101101001011",
    "C": "110110100101", "D": "101011001011", "E": "110101100101", "F": "101101100101",
    "G": "101001101101", "H": "110100110110", "I": "101100110110", "J": "101011011010",
    "K": "110101010011", "L": "101101010011", "M": "110110101001", "N": "101011010011",
    "O": "110101101001", "P": "101101101001", "Q": "101001101101", "R": "110100110110",
    "S": "101100110110", "T": "101011011010", "U": "110010101011", "V": "101100101011",
    "W": "110011010101", "X": "101101101001", "Y": "110010110101", "Z": "101100110101",
    "-": "100101011011", ".": "110010101101", " ": "100110101101", "*": "100101101101",
    "$": "100100100101", "/": "100100101001", "+": "100101001001", "%": "101001001001",
  };

  const cleanValue = `*${(value || "").toUpperCase().replace(/[^0-9A-Z\-\.\s\$\/\+\%]/g, "")}*`;
  let binaryString = "";
  for (const char of cleanValue) {
    binaryString += encodings[char] || encodings["*"];
    binaryString += "0";
  }

  const bars = [];
  let x = 0;

  for (let i = 0; i < binaryString.length; i++) {
    if (binaryString[i] === "1") {
      let width = 1;
      while (i + 1 < binaryString.length && binaryString[i + 1] === "1") {
        width++;
        i++;
      }
      bars.push(
        <rect
          key={x}
          x={x * barWidth}
          y={0}
          width={width * barWidth}
          height={height}
          fill="black"
        />
      );
      x += width;
    } else {
      let width = 1;
      while (i + 1 < binaryString.length && binaryString[i + 1] === "0") {
        width++;
        i++;
      }
      x += width;
    }
  }

  const totalWidth = Math.max(1, x * barWidth);
  return (
    <div className="flex flex-col items-center justify-center w-full">
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${totalWidth} ${height}`}
        preserveAspectRatio="none"
        className="max-w-full"
      >
        {bars}
      </svg>
      {showText && (
        <span className="text-[9px] font-mono mt-0.5 tracking-[3px] text-black font-bold uppercase">
          {value}
        </span>
      )}
    </div>
  );
}

export default function PrintLabelPage() {
  const { id } = useParams();
  const router = useRouter();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.body.classList.add("print-mode-active");
    return () => {
      document.body.classList.remove("print-mode-active");
    };
  }, []);

  useEffect(() => {
    async function fetchOrder() {
      try {
        const res = await getOrderById(id);
        setOrder(res.data);
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load order details.");
      } finally {
        setLoading(false);
      }
    }
    if (id) {
      fetchOrder();
    }
  }, [id]);

  useEffect(() => {
    if (order && !loading && !error) {
      const timer = setTimeout(() => {
        window.print();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [order, loading, error]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-100 flex flex-col items-center justify-center font-sans text-neutral-900">
        <div className="w-10 h-10 border-4 border-black border-t-transparent rounded-full animate-spin" />
        <p className="mt-4 text-sm font-semibold">Generating Shipping Label...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-neutral-100 flex flex-col items-center justify-center font-sans p-6 text-center">
        <div className="bg-white border border-red-200 rounded-2xl p-8 max-w-md shadow-sm">
          <p className="text-red-600 text-3xl">⚠️</p>
          <h2 className="text-lg font-bold mt-3 text-neutral-900">Error Loading Order</h2>
          <p className="text-sm text-neutral-600 mt-1">{error || "Order not found."}</p>
          <button
            onClick={() => router.push("/admin")}
            className="mt-6 px-4 py-2 bg-black text-white rounded-lg text-xs font-semibold hover:bg-neutral-800 transition-all"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isPrepaid = order.paymentStatus === "paid";
  const awb = order.delhiveryWaybill || order.awbNumber || order.trackingId || order.orderNumber;
  const courierLabel = (order.courierPartner || "DELHIVERY").toUpperCase();
  const isDelhivery = courierLabel.includes("DELHIVERY");
  const recipientName = order.shippingAddress?.fullName || order.user?.name || "Customer";
  const city = order.shippingAddress?.city || "";
  const state = order.shippingAddress?.state || "";
  const pincode = order.shippingAddress?.pincode || "";
  const routingCode = city ? `${city.slice(0, 3).toUpperCase()}/SRT` : "IN/SRT";

  const createdDate = order.createdAt ? new Date(order.createdAt) : new Date();
  const formattedDate = `${createdDate.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).replace(/ /g, "-")} | ${createdDate.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })}`;

  return (
    <div className="min-h-screen bg-neutral-200 flex flex-col items-center py-6 font-sans print:bg-white print:py-0 print:min-h-0">
      {/* Top Toolbar (Hidden on Print) */}
      <div className="w-[4in] mb-4 flex justify-between items-center bg-white px-4 py-3 rounded-xl border border-neutral-300 shadow-sm print:hidden">
        <div>
          <h1 className="text-xs font-bold text-black">MurtiPuja Shipping Label</h1>
          <p className="text-[10px] text-neutral-500">Order: {order.orderNumber}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-black text-white rounded-lg text-[10px] font-bold hover:bg-neutral-800 transition-all flex items-center gap-1 shadow-sm cursor-pointer"
          >
            🖨️ Print
          </button>
          <button
            onClick={() => window.close()}
            className="px-3 py-1.5 bg-neutral-100 text-black rounded-lg text-[10px] font-bold hover:bg-neutral-200 transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* 4x6 Delhivery-Style Thermal Label Container */}
      <div className="print-page w-[4in] min-h-[5.9in] bg-white border-[1.5px] border-black p-3 flex flex-col text-black font-sans leading-tight shadow-md print:shadow-none print:w-[4in] print:h-[6in] print:m-0 print:p-2.5 overflow-hidden select-none">
        <style jsx global>{`
          @media print {
            body {
              background: white !important;
              color: black !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            .print-page {
              width: 4in !important;
              height: 6in !important;
              page-break-inside: avoid;
              page-break-after: always;
            }
          }
          @page {
            size: 4in 6in;
            margin: 0;
          }
        `}</style>

        {/* 1. Header Logos: MURTI PUJA (Left) & DELHIVERY (Right) */}
        <div className="flex items-center justify-between pb-2.5 border-b border-neutral-400">
          <div className="flex flex-col leading-none font-serif tracking-wider text-neutral-800">
            <span className="text-[12px] font-medium">MURTI</span>
            <span className="text-[12px] font-medium pl-1">PUJA</span>
          </div>

          {isDelhivery ? (
            <div className="flex items-center select-none" aria-label="DELHIVERY">
              <span className="font-black text-[22px] tracking-tighter text-black leading-none relative flex items-center">
                <span className="relative">
                  D
                  <span className="absolute left-0 bottom-[1px] w-[5px] h-[5px] bg-red-600" />
                </span>
                ELHIVER
                <span className="relative">
                  Y
                  <span className="absolute right-[1px] top-[2px] w-[4px] h-[4px] bg-red-600" />
                </span>
              </span>
            </div>
          ) : (
            <span className="font-black text-base uppercase tracking-wider text-black">
              {courierLabel}
            </span>
          )}
        </div>

        {/* 2. AWB & Main Barcode Block */}
        <div className="py-2.5 border-b border-neutral-400">
          <p className="text-[11px] font-normal text-black mb-1.5">
            AWB# {awb}
          </p>
          <div className="px-6">
            <Barcode value={awb} height={58} barWidth={1.7} />
          </div>
          <div className="flex items-center justify-between text-[10px] mt-1.5">
            <span className="font-normal">{pincode}</span>
            <span className="font-bold">AWB# {awb}</span>
            <span className="font-normal">{routingCode}</span>
          </div>
        </div>

        {/* 3. Ship To (Left) & Payment / Date (Right) */}
        <div className="grid grid-cols-12 border-b border-neutral-400">
          <div className="col-span-7 pr-2.5 py-2 border-r border-neutral-400 space-y-0.5">
            <p className="text-[11px] leading-snug">
              Ship to - <strong className="font-bold text-[12px]">{recipientName}</strong>
            </p>
            <p className="text-[9.5px] leading-snug text-neutral-900">
              {order.shippingAddress?.addressLine1}
              {order.shippingAddress?.addressLine2 ? `, ${order.shippingAddress.addressLine2}` : ""}
              {city ? `, ${city}` : ""}
              {state ? `, ${state}` : ""}
            </p>
            <p className="text-[12.5px] font-bold leading-tight pt-0.5">
              {city}{state ? ` (${state})` : ""}
            </p>
            <p className="text-[11px] font-bold pt-0.5">
              PIN - {pincode}
            </p>
            {(order.shippingAddress?.phone || order.user?.phone) && (
              <p className="text-[9px] text-neutral-800">
                Ph: +91 {order.shippingAddress?.phone || order.user?.phone}
              </p>
            )}
          </div>

          <div className="col-span-5 pl-2.5 py-2 flex flex-col justify-start">
            <p className="text-[10.5px] font-bold">
              {`${isPrepaid ? "Pre-paid" : "COD"} - ${order.shippingMode || "Surface"}`}
            </p>
            <p className="text-[11px] font-bold mt-0.5">
              INR {order.totalAmount}
            </p>
            <p className="text-[8.5px] text-neutral-800 mt-0.5">
              Inv# {order.orderNumber}
            </p>
            <div className="border-t border-neutral-300 my-2" />
            <p className="text-[10px] font-bold">Date</p>
            <p className="text-[9px] text-neutral-900 mt-0.5">{formattedDate}</p>
          </div>
        </div>

        {/* 4. Seller Address (Left) & Order Barcode (Right) */}
        <div className="grid grid-cols-12 border-b border-neutral-400">
          <div className="col-span-6 pr-2 py-2 border-r border-neutral-400">
            <p className="text-[10px] leading-snug">
              Seller:<strong className="font-bold">MurtiPuja</strong>
            </p>
            <p className="text-[9px] leading-snug text-neutral-900 mt-0.5">
              C-504, stair no. -1, Yamuna Palace, Satellite Rd, Sudama Chowk, Mota Varachha
            </p>
          </div>

          <div className="col-span-6 pl-2 py-2 flex flex-col justify-center">
            <p className="text-[11px] font-normal text-black mb-1">{order.orderNumber}</p>
            <Barcode value={order.orderNumber} height={36} barWidth={1.3} />
          </div>
        </div>

        {/* 5. Product Table */}
        <div className="py-2 flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-400 text-[9.5px] font-bold text-black">
                <th className="pb-1 font-bold">Product Name</th>
                <th className="pb-1 text-right font-bold w-10">Qty.</th>
                <th className="pb-1 text-right font-bold w-12">Price</th>
                <th className="pb-1 text-right font-bold w-12">Total</th>
              </tr>
            </thead>
            <tbody>
              {order.items?.map((item, idx) => (
                <tr key={item._id || idx} className="text-[9.5px] text-black align-top">
                  <td className="py-1 pr-2">
                    {item.title} ({[item.size, item.finish].filter(Boolean).join("/")}) x{item.quantity}
                  </td>
                  <td className="py-1 text-right">{item.quantity}</td>
                  <td className="py-1 text-right">{item.price}</td>
                  <td className="py-1 text-right">{item.price * item.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 6. Footer Return Address & Page */}
        <div className="mt-auto pt-1.5 border-t border-neutral-400 flex items-end justify-between gap-2 text-[8.5px] text-neutral-900">
          <p className="leading-snug flex-1">
            Return Address: C-504, stair no. -1, Yamuna Palace, Satellite Rd, Sudama Chowk, Mota Varachha
          </p>
          <span className="shrink-0 whitespace-nowrap">Page 1 of 1</span>
        </div>
      </div>
    </div>
  );
}
