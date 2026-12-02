"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import ImageWithSkeleton from "@/components/ImageWithSkeleton";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import ReturnPolicyModal from "@/components/ReturnPolicyModal";
import api, { sendOtp, verifyOtp, getActiveCoupons, getActiveOffers, addAddress, updateAddress, deleteAddress, checkPincodeServiceability } from "@/lib/api";

const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu and Kashmir", "Ladakh"
];

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cart,
    itemCount,
    subtotal,
    calculations,
    couponCode: appliedCouponCode,
    appliedOfferId,
    applyCoupon,
    removeCoupon,
    applySpecialOffer,
    removeSpecialOffer,
    clearCart,
  } = useCart();
  const { user, login, updateUser } = useAuth();

  // Address Recipient State
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");

  // Address State
  const [shippingAddress, setShippingAddress] = useState({
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "Gujarat",
    pincode: "",
    country: "India",
  });
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [billingAddress, setBillingAddress] = useState({
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "Gujarat",
    pincode: "",
    country: "India",
  });

  // Saved Addresses State
  const [selectedAddressId, setSelectedAddressId] = useState("new");
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [deletingAddressId, setDeletingAddressId] = useState(null);
  const [saveAddressToAccount, setSaveAddressToAccount] = useState(true);
  const [addressLabel, setAddressLabel] = useState("Home");
  const [saveAddressLoading, setSaveAddressLoading] = useState(false);
  const [saveAddressMessage, setSaveAddressMessage] = useState("");

  // Auth State for Guest Users
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Coupon & Offer State
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [offerError, setOfferError] = useState("");
  const [offerLoading, setOfferLoading] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [availableOffers, setAvailableOffers] = useState([]);

  // Fetch active public coupons and offers
  useEffect(() => {
    getActiveCoupons()
      .then((res) => setAvailableCoupons(res.data || []))
      .catch((err) => console.error("Could not fetch coupons:", err));
    getActiveOffers()
      .then((res) => setAvailableOffers(res.data || []))
      .catch((err) => console.error("Could not fetch offers:", err));
  }, []);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [pinCheckState, setPinCheckState] = useState({ loading: false, pincode: "", result: null, error: "" });
  const [billingPinCheckState, setBillingPinCheckState] = useState({ loading: false, pincode: "", result: null, error: "" });

  // Live pincode serviceability check whenever shipping pincode reaches 6 digits
  useEffect(() => {
    const pin = (shippingAddress.pincode || "").trim();
    if (!pin) {
      setPinCheckState({ loading: false, pincode: "", result: null, error: "" });
      return;
    }
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setPinCheckState({
        loading: false,
        pincode: pin,
        result: null,
        error: pin.length === 6 ? "Invalid PIN code (cannot start with 0)." : "",
      });
      return;
    }

    let cancelled = false;
    setPinCheckState((prev) => ({ ...prev, loading: true, error: "" }));
    checkPincodeServiceability(pin)
      .then((res) => {
        if (!cancelled) {
          setPinCheckState({ loading: false, pincode: pin, result: res.data, error: "" });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPinCheckState({
            loading: false,
            pincode: pin,
            result: null,
            error: err.response?.data?.message || "Could not verify PIN code serviceability.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [shippingAddress.pincode]);

  // Live pincode check for billing address when different from shipping
  useEffect(() => {
    if (sameAsBilling) {
      setBillingPinCheckState({ loading: false, pincode: "", result: null, error: "" });
      return;
    }
    const pin = (billingAddress.pincode || "").trim();
    if (!pin) {
      setBillingPinCheckState({ loading: false, pincode: "", result: null, error: "" });
      return;
    }
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setBillingPinCheckState({
        loading: false,
        pincode: pin,
        result: null,
        error: pin.length === 6 ? "Invalid billing PIN code (cannot start with 0)." : "",
      });
      return;
    }

    let cancelled = false;
    setBillingPinCheckState((prev) => ({ ...prev, loading: true, error: "" }));
    checkPincodeServiceability(pin)
      .then((res) => {
        if (!cancelled) {
          setBillingPinCheckState({ loading: false, pincode: pin, result: res.data, error: "" });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBillingPinCheckState({
            loading: false,
            pincode: pin,
            result: null,
            error: err.response?.data?.message || "Could not verify billing PIN code.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sameAsBilling, billingAddress.pincode]);

  // Extract from calculations
  const shippingFee = calculations.shippingFee;
  const tax = calculations.tax;
  const totalAmount = calculations.totalAmount;
  const hasOfferApplied = Boolean(
    appliedCouponCode ||
    appliedOfferId ||
    (calculations.couponDiscount > 0) ||
    (calculations.comboDiscount > 0) ||
    (calculations.autoOfferDiscount > 0) ||
    (calculations.appliedCombos && calculations.appliedCombos.length > 0) ||
    (calculations.appliedOffers && calculations.appliedOffers.length > 0)
  );

  // Load user default address if available (without overriding an already-selected/editing address)
  useEffect(() => {
    if (user?.addresses?.length > 0) {
      const stillExists = user.addresses.some((a) => a._id === selectedAddressId);
      if (stillExists || editingAddressId) {
        return;
      }
      const defaultAddr = user.addresses.find((a) => a.isDefault) || user.addresses[0];
      setSelectedAddressId(defaultAddr._id);
      setShippingAddress({
        addressLine1: defaultAddr.addressLine1 || "",
        addressLine2: defaultAddr.addressLine2 || "",
        city: defaultAddr.city || "",
        state: defaultAddr.state || "Gujarat",
        pincode: defaultAddr.pincode || "",
        country: defaultAddr.country || "India",
      });
      setRecipientName(defaultAddr.fullName || user.name || "");
      setRecipientPhone(defaultAddr.phone || user.phone || "");
      setAddressLabel(defaultAddr.label || "Home");
    } else {
      setSelectedAddressId("new");
      if (user?.name) setRecipientName(user.name);
      if (user?.phone) setRecipientPhone(user.phone);
    }
    if (user?.phone) {
      setPhone(user.phone);
    }
  }, [user]);

  function handleSelectSavedAddress(addr) {
    setEditingAddressId(null);
    setSelectedAddressId(addr._id);
    setShippingAddress({
      addressLine1: addr.addressLine1 || "",
      addressLine2: addr.addressLine2 || "",
      city: addr.city || "",
      state: addr.state || "Gujarat",
      pincode: addr.pincode || "",
      country: addr.country || "India",
    });
    setRecipientName(addr.fullName || user?.name || "");
    setRecipientPhone(addr.phone || user?.phone || "");
    setAddressLabel(addr.label || "Home");
    setSaveAddressMessage("");
  }

  function handleAddNewAddress() {
    setEditingAddressId(null);
    setSelectedAddressId("new");
    setShippingAddress({
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "Gujarat",
      pincode: "",
      country: "India",
    });
    setRecipientName(user?.name || "");
    setRecipientPhone(user?.phone || phone || "");
    setAddressLabel("Home");
    setSaveAddressToAccount(true);
    setSaveAddressMessage("");
  }

  function handleEditSavedAddress(addr, e) {
    if (e) e.stopPropagation();
    setEditingAddressId(addr._id);
    setSelectedAddressId("new");
    setShippingAddress({
      addressLine1: addr.addressLine1 || "",
      addressLine2: addr.addressLine2 || "",
      city: addr.city || "",
      state: addr.state || "Gujarat",
      pincode: addr.pincode || "",
      country: addr.country || "India",
    });
    setRecipientName(addr.fullName || user?.name || "");
    setRecipientPhone(addr.phone || user?.phone || "");
    setAddressLabel(addr.label || "Home");
    setSaveAddressToAccount(true);
    setSaveAddressMessage("");
  }

  async function handleDeleteSavedAddress(addrId, e) {
    if (e) e.stopPropagation();
    if (!window.confirm("Remove this saved address from your account?")) return;

    setDeletingAddressId(addrId);
    setSaveAddressMessage("");
    try {
      const res = await deleteAddress(addrId);
      const updatedAddresses = res.data?.addresses || [];
      if (updateUser) {
        updateUser({ addresses: updatedAddresses });
      }
      if (editingAddressId === addrId) {
        setEditingAddressId(null);
      }
      if (selectedAddressId === addrId || editingAddressId === addrId) {
        if (updatedAddresses.length > 0) {
          const nextAddr = updatedAddresses.find((a) => a.isDefault) || updatedAddresses[0];
          handleSelectSavedAddress(nextAddr);
        } else {
          handleAddNewAddress();
        }
      }
    } catch (err) {
      setCheckoutError(err.response?.data?.message || "Failed to delete address.");
    } finally {
      setDeletingAddressId(null);
    }
  }

  async function handleSaveAddressDirectly() {
    const cleanPhone = (recipientPhone || user?.phone || phone || "").replace(/\D/g, "").slice(-10);
    const cleanPin = shippingAddress.pincode.trim();

    if (!(recipientName || user?.name || "").trim()) {
      setSaveAddressMessage("Please enter Recipient Full Name.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setSaveAddressMessage("Please enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!shippingAddress.addressLine1.trim()) {
      setSaveAddressMessage("Please enter Address Line 1.");
      return;
    }
    if (!shippingAddress.city.trim()) {
      setSaveAddressMessage("Please enter City.");
      return;
    }
    if (!shippingAddress.state.trim()) {
      setSaveAddressMessage("Please select State.");
      return;
    }
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      setSaveAddressMessage("Please enter a valid 6-digit Indian PIN code.");
      return;
    }

    if (!user) {
      setSaveAddressMessage("Please verify your mobile number above first to save your address.");
      return;
    }

    setSaveAddressLoading(true);
    setSaveAddressMessage("");
    try {
      const pinRes = await checkPincodeServiceability(cleanPin);
      if (!pinRes.data?.serviceable) {
        setSaveAddressMessage(`Delivery is not serviceable at PIN code ${cleanPin}. Please enter a valid serviceable PIN.`);
        setSaveAddressLoading(false);
        return;
      }

      const payload = {
        fullName: (recipientName || user?.name || "Customer").trim(),
        phone: cleanPhone,
        label: addressLabel || "Home",
        addressLine1: shippingAddress.addressLine1.trim(),
        addressLine2: (shippingAddress.addressLine2 || "").trim(),
        city: shippingAddress.city.trim(),
        state: shippingAddress.state.trim(),
        pincode: cleanPin,
        isDefault: !user.addresses || user.addresses.length === 0,
      };
      if (editingAddressId) {
        const res = await updateAddress(editingAddressId, payload);
        if (res.data?.addresses && updateUser) {
          updateUser({ addresses: res.data.addresses });
        }
        const editedId = editingAddressId;
        setEditingAddressId(null);
        setSelectedAddressId(editedId);
        setSaveAddressMessage("✓ Address updated successfully!");
      } else {
        const res = await addAddress(payload);
        if (res.data?.addresses) {
          if (updateUser) {
            updateUser({ addresses: res.data.addresses });
          }
          const newlyAdded = res.data.address || res.data.addresses[res.data.addresses.length - 1];
          if (newlyAdded?._id) {
            setSelectedAddressId(newlyAdded._id);
          }
          setSaveAddressMessage("✓ Address saved to your account successfully!");
        }
      }
    } catch (err) {
      setSaveAddressMessage(err.response?.data?.message || "Failed to save address.");
    } finally {
      setSaveAddressLoading(false);
    }
  }

  if (itemCount === 0 && !checkoutLoading) {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center py-20 font-display">
        <div className="text-5xl mb-4">🛍️</div>
        <h1 className="font-display text-2xl text-black font-extrabold uppercase tracking-wider mb-2">Your checkout bag is empty</h1>
        <p className="text-neutral-500 text-xs font-semibold mb-6 max-w-[280px] uppercase tracking-wider">Please add some divine collections to your cart before checking out.</p>
        <Link href="/products" className="bg-black hover:bg-gold hover:text-black text-white px-8 py-3.5 border-2 border-black rounded-none font-extrabold tracking-widest text-xs uppercase transition-all">
          Shop Collection
        </Link>
      </main>
    );
  }

  // Apply Coupon
  async function handleApplyCoupon(e) {
    if (e) e.preventDefault();
    setCouponError("");
    setOfferError("");
    if (!couponCode) return;

    setCouponLoading(true);
    const result = await applyCoupon(couponCode);
    setCouponLoading(false);
    if (!result.success) {
      setCouponError(result.message);
    }
  }

  // Apply Special Offer directly
  async function handleApplyOffer(offerId) {
    setCouponError("");
    setOfferError("");
    setOfferLoading(true);
    const result = await applySpecialOffer(offerId);
    setOfferLoading(false);
    if (!result.success) {
      setOfferError(result.message);
    }
  }

  // Handle Guest Auth Send OTP
  async function handleSendOtp(e) {
    e.preventDefault();
    setAuthError("");
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setAuthError("Enter a valid 10-digit mobile number");
      return;
    }
    setAuthLoading(true);
    try {
      await sendOtp(phone);
      setOtpSent(true);
    } catch (err) {
      setAuthError(err.response?.data?.message || "Could not send OTP. Try again.");
    } finally {
      setAuthLoading(false);
    }
  }

  // Handle Guest Auth Verify OTP
  async function handleVerifyOtp(e) {
    e.preventDefault();
    setAuthError("");
    if (otp.length !== 6) {
      setAuthError("Enter 6-digit OTP");
      return;
    }
    setAuthLoading(true);
    try {
      const res = await verifyOtp(phone, otp);
      login(res.data.token, res.data.user);
      if (res.data.user?.addresses?.length > 0) {
        const defaultAddr = res.data.user.addresses.find((a) => a.isDefault) || res.data.user.addresses[0];
        setSelectedAddressId(defaultAddr._id);
        setShippingAddress({
          addressLine1: defaultAddr.addressLine1 || "",
          addressLine2: defaultAddr.addressLine2 || "",
          city: defaultAddr.city || "",
          state: defaultAddr.state || "Gujarat",
          pincode: defaultAddr.pincode || "",
          country: defaultAddr.country || "India",
        });
        setRecipientName(defaultAddr.fullName || res.data.user.name || "");
        setRecipientPhone(defaultAddr.phone || res.data.user.phone || phone);
        setAddressLabel(defaultAddr.label || "Home");
      } else {
        setRecipientName(res.data.user?.name || "");
        setRecipientPhone(res.data.user?.phone || phone);
      }
    } catch (err) {
      setAuthError(err.response?.data?.message || "Incorrect OTP. Try again.");
    } finally {
      setAuthLoading(false);
    }
  }

  // Validate form and PIN serviceability before opening modal
  async function handlePlaceOrderClick(e) {
    e.preventDefault();
    setCheckoutError("");

    if (!user) {
      setCheckoutError("Please verify your phone number via OTP to continue.");
      return;
    }

    const cleanRecipientPhone = (recipientPhone || user?.phone || phone || "").replace(/\D/g, "").slice(-10);
    if (!(recipientName || user?.name || "").trim()) {
      setCheckoutError("Please enter the recipient's full name.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanRecipientPhone)) {
      setCheckoutError("Please enter a valid 10-digit Indian delivery mobile number.");
      return;
    }

    const cleanPin = (shippingAddress.pincode || "").trim();
    if (
      !shippingAddress.addressLine1?.trim() ||
      !shippingAddress.city?.trim() ||
      !shippingAddress.state?.trim() ||
      !cleanPin
    ) {
      setCheckoutError("Please fill out the complete shipping address.");
      return;
    }

    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      setCheckoutError("Please enter a valid 6-digit Indian PIN code (e.g. 394101).");
      return;
    }

    if (!sameAsBilling) {
      const cleanBillingPin = (billingAddress.pincode || "").trim();
      if (!billingAddress.addressLine1?.trim() || !billingAddress.city?.trim() || !billingAddress.state?.trim()) {
        setCheckoutError("Please fill out the complete billing address.");
        return;
      }
      if (!/^[1-9]\d{5}$/.test(cleanBillingPin)) {
        setCheckoutError("Please enter a valid 6-digit Indian billing PIN code.");
        return;
      }
      try {
        const billPinRes =
          billingPinCheckState.pincode === cleanBillingPin && billingPinCheckState.result
            ? { data: billingPinCheckState.result }
            : await checkPincodeServiceability(cleanBillingPin);
        if (!billPinRes.data?.serviceable) {
          setCheckoutError(`Billing PIN code ${cleanBillingPin} could not be verified as a valid Indian PIN code.`);
          return;
        }
      } catch (err) {
        setCheckoutError(err.response?.data?.message || "Could not verify billing PIN code.");
        return;
      }
    }

    try {
      const pinRes =
        pinCheckState.pincode === cleanPin && pinCheckState.result
          ? { data: pinCheckState.result }
          : await checkPincodeServiceability(cleanPin);
      if (!pinRes.data?.serviceable) {
        setCheckoutError(`Delivery is currently not available at PIN code ${cleanPin}. Please enter a valid serviceable Indian PIN code.`);
        return;
      }
    } catch (err) {
      setCheckoutError(err.response?.data?.message || "Could not verify delivery PIN code. Please check and try again.");
      return;
    }

    setIsModalOpen(true);
  }

  // Handle Agreement and Place Order with Razorpay
  async function handleConfirmOrder() {
    setIsModalOpen(false);
    setCheckoutLoading(true);
    setCheckoutError("");

    const finalShipping = {
      ...shippingAddress,
      fullName: (recipientName || user?.name || "Customer").trim(),
      name: (recipientName || user?.name || "Customer").trim(),
      phone: (recipientPhone || user?.phone || phone || "").trim(),
    };
    const billing = sameAsBilling
      ? finalShipping
      : {
          ...billingAddress,
          fullName: (recipientName || user?.name || "Customer").trim(),
          name: (recipientName || user?.name || "Customer").trim(),
          phone: (recipientPhone || user?.phone || phone || "").trim(),
        };

    // Auto-save address to user account if checked
    if (saveAddressToAccount && user && selectedAddressId === "new") {
      try {
        const payload = {
          fullName: (recipientName || user.name || "Customer").trim(),
          phone: (recipientPhone || user.phone || phone || "").trim(),
          label: addressLabel || "Home",
          addressLine1: shippingAddress.addressLine1.trim(),
          addressLine2: (shippingAddress.addressLine2 || "").trim(),
          city: shippingAddress.city.trim(),
          state: shippingAddress.state.trim(),
          pincode: shippingAddress.pincode.trim(),
          isDefault: !user.addresses || user.addresses.length === 0,
        };
        const addrRes = editingAddressId
          ? await updateAddress(editingAddressId, payload)
          : await addAddress(payload);
        if (addrRes.data?.addresses && updateUser) {
          updateUser({ addresses: addrRes.data.addresses });
        }
        if (editingAddressId) setEditingAddressId(null);
      } catch (saveErr) {
        console.warn("Auto-save address notice:", saveErr.message);
      }
    }

    try {
      // 1. Create order on server and get Razorpay Order ID
      const orderPayload = {
        shippingAddress: finalShipping,
        billingAddress: billing,
        couponCode: appliedCouponCode || null,
        offerId: appliedOfferId || null,
        returnPolicyAcknowledged: true,
      };

      const res = await api.post("/api/orders/create", orderPayload);
      const { order, razorpayOrder, razorpayKeyId } = res.data;

      const rzpKey = razorpayKeyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      if (!rzpKey) {
        setCheckoutError("Payment gateway configuration is missing. Please contact support.");
        setCheckoutLoading(false);
        return;
      }

      // 2. Load Razorpay SDK Script safely
      const loadRazorpay = () => {
        return new Promise((resolve) => {
          if (typeof window !== "undefined" && window.Razorpay) {
            resolve(true);
            return;
          }
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.onload = () => resolve(true);
          script.onerror = () => resolve(false);
          document.body.appendChild(script);
        });
      };

      const loaded = await loadRazorpay();
      if (!loaded || !window.Razorpay) {
        setCheckoutError("Payment gateway failed to load. Please check your internet connection.");
        setCheckoutLoading(false);
        return;
      }

      // 3. Open Razorpay payment gateway
      const options = {
        key: rzpKey,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency || "INR",
        name: "MurtiPuja",
        description: `Order #${order.orderNumber}`,
        order_id: razorpayOrder.id,
        handler: async function (response) {
          try {
            // 4. Verify payment signature on backend
            const verifyRes = await api.post("/api/payment/razorpay/verify", {
              orderId: order._id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });

            if (verifyRes.data.success) {
              clearCart();
              router.push(`/account/orders/${order._id}?success=true`);
            } else {
              setCheckoutError("Payment verification failed. Please contact support.");
            }
          } catch (err) {
            setCheckoutError("Verification error: " + (err.response?.data?.message || err.message));
          } finally {
            setCheckoutLoading(false);
          }
        },
        prefill: {
          name: user.name || "Customer",
          email: user.email || "",
          contact: user.phone || "",
        },
        theme: {
          color: "#000000",
        },
        modal: {
          ondismiss: async function () {
            setCheckoutLoading(false);
            setCheckoutError("Payment was cancelled. Order was NOT placed. Kripya order complete karne ke liye payment complete karein.");
            try {
              if (order?._id) {
                await api.delete(`/api/orders/${order._id}/discard`);
              }
            } catch (dErr) {
              // Ignore discard error
            }
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", async function (response) {
        setCheckoutError(response.error?.description || "Payment failed. Order was NOT placed.");
        setCheckoutLoading(false);
        try {
          if (order?._id) {
            await api.delete(`/api/orders/${order._id}/discard`);
          }
        } catch (dErr) {
          // Ignore discard error
        }
      });
      rzp.open();
    } catch (err) {
      setCheckoutError(err.response?.data?.message || "Failed to create order. Please try again.");
      setCheckoutLoading(false);
    }
  }

  if (itemCount === 0) {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center font-display">
        <h1 className="font-display text-2xl text-black font-extrabold uppercase tracking-wider mb-2">No items to checkout</h1>
        <p className="text-neutral-500 text-xs font-semibold mb-6 uppercase tracking-wider">Your cart is empty. Add products before checkout.</p>
        <Link href="/products" className="bg-black hover:bg-gold hover:text-black text-white px-8 py-3.5 border-2 border-black rounded-none font-extrabold tracking-widest text-xs uppercase transition-all">
          Browse Products
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen lg:h-[calc(100vh-110px)] lg:overflow-hidden bg-white px-4 md:px-8 lg:px-10 py-3 lg:py-4 font-display w-full">
      <div className="w-full lg:h-full grid lg:grid-cols-12 gap-4 lg:gap-5 items-stretch">
        {/* Checkout Forms (Left side - scrolls independently when Billing/New Address opens) */}
        <div className="lg:col-span-7 lg:h-full lg:overflow-y-auto lg:pr-2 space-y-3.5 pb-1">
          {/* Step 1: User Verification */}
          <div className="bg-white rounded-none p-4 border-2 border-black">
            <h2 className="font-display text-sm sm:text-base text-black font-extrabold uppercase tracking-wider mb-2.5 flex items-center gap-2">
              <span className="w-5 h-5 rounded-none border-2 border-black bg-gold text-black text-[11px] flex items-center justify-center font-extrabold">1</span>
              Verification (OTP Login)
            </h2>
            {user ? (
              <div className="bg-green-50 text-green-800 px-3.5 py-2.5 border-2 border-green-600 rounded-none text-xs font-bold uppercase tracking-wider flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold flex items-center gap-1.5 text-green-900">
                  <span>✓</span> Verified Mobile Number
                </p>
                <p className="text-[11px] text-green-800 font-mono font-bold">+91 {user.phone}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-neutral-500 font-semibold uppercase tracking-wider">
                  Quick WhatsApp OTP verification is required to place your order. No passwords needed.
                </p>
                {!otpSent ? (
                  <form onSubmit={handleSendOtp} className="flex gap-2">
                    <div className="flex-1 flex items-center border-2 border-black rounded-none bg-white overflow-hidden">
                      <span className="px-3 text-black text-sm border-r-2 border-black font-bold">+91</span>
                      <input
                        type="tel"
                        maxLength={10}
                        placeholder="Mobile number"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full px-3 py-2.5 outline-none bg-transparent text-sm font-bold text-black focus:bg-neutral-50"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className="bg-black text-white hover:bg-gold hover:text-black border-2 border-black px-5 py-2.5 rounded-none text-xs font-extrabold uppercase tracking-widest disabled:opacity-50"
                    >
                      {authLoading ? "..." : "Send OTP"}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-3">
                    <p className="text-xs text-neutral-600 font-medium">
                      Code sent to your WhatsApp on <span className="font-bold text-black">+91 {phone}</span>
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="Enter 6-digit OTP"

                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                        className="flex-1 text-center tracking-[0.2em] px-3 py-2.5 border-2 border-black rounded-none outline-none focus:bg-neutral-50 text-sm font-bold text-black"
                        required
                      />
                      <button
                        type="submit"
                        disabled={authLoading}
                        className="bg-black text-white hover:bg-gold hover:text-black border-2 border-black px-5 py-2.5 rounded-none text-xs font-extrabold uppercase tracking-widest disabled:opacity-50"
                      >
                        {authLoading ? "Verifying..." : "Verify"}
                      </button>
                    </div>
                    <div className="flex justify-between text-[10px] text-neutral-400 font-extrabold uppercase tracking-widest">
                      <span>Sent to +91 {phone}</span>
                      <button type="button" onClick={() => setOtpSent(false)} className="hover:underline text-black font-extrabold">Change Number</button>
                    </div>
                  </form>
                )}
                {authError && <p className="text-red-600 text-xs mt-1 font-semibold">{authError}</p>}
              </div>
            )}
          </div>

          {/* Step 2: Shipping Address */}
          <div className="bg-white rounded-none p-4 border-2 border-black">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-sm sm:text-base text-black font-extrabold uppercase tracking-wider flex items-center gap-2">
                <span className="w-5 h-5 rounded-none border-2 border-black bg-gold text-black text-[11px] flex items-center justify-center font-extrabold">2</span>
                Shipping Address
              </h2>
              {user && (
                <Link
                  href="/account/addresses"
                  className="text-[10.5px] font-bold text-neutral-500 hover:text-black uppercase tracking-wider underline flex items-center gap-1 self-start sm:self-auto"
                >
                  Manage Address Book
                </Link>
              )}
            </div>

            {/* A. Saved Addresses Selector (shown when user has saved addresses) */}
            {user?.addresses && user.addresses.length > 0 && (
              <div className="mb-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10.5px] text-neutral-500 font-extrabold uppercase tracking-wider">
                    Select Delivery Address ({user.addresses.length} Saved):
                  </p>
                  {selectedAddressId !== "new" ? (
                    <button
                      type="button"
                      onClick={handleAddNewAddress}
                      className="text-[10.5px] font-extrabold text-black hover:text-amber-700 uppercase tracking-wider underline cursor-pointer"
                    >
                      + Add New Address
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const defaultAddr = user.addresses.find((a) => a._id === editingAddressId) || user.addresses.find((a) => a.isDefault) || user.addresses[0];
                        handleSelectSavedAddress(defaultAddr);
                      }}
                      className="text-[10.5px] font-extrabold text-neutral-600 hover:text-black uppercase tracking-wider underline cursor-pointer"
                    >
                      ← Back to Saved
                    </button>
                  )}
                </div>

                {selectedAddressId !== "new" && (
                  <div className="grid grid-cols-1 gap-2.5">
                    {user.addresses.map((addr) => {
                      const isSelected = selectedAddressId === addr._id;
                      return (
                        <div
                          key={addr._id}
                          onClick={() => handleSelectSavedAddress(addr)}
                          className={`p-3 border-2 transition-all cursor-pointer relative ${
                            isSelected
                              ? "border-black bg-amber-50/50 shadow-sm ring-1 ring-black"
                              : "border-neutral-200 hover:border-black bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest bg-neutral-100 border border-neutral-300 text-black shrink-0">
                                {addr.label === "Home" ? "🏠 Home" : addr.label === "Work" ? "🏢 Office" : "📍 " + (addr.label || "Address")}
                              </span>
                              <p className="text-xs font-black text-black truncate">
                                {addr.fullName || user.name || "Recipient"}
                              </p>
                              <span className="text-[11px] font-mono text-neutral-600 shrink-0">
                                {addr.phone || user.phone || ""}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {addr.isDefault && (
                                <span className="text-[9px] font-extrabold text-amber-800 bg-amber-100 px-1.5 py-0.5 uppercase tracking-wider">
                                  Default
                                </span>
                              )}
                              <div
                                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center font-bold text-[9px] ${
                                  isSelected ? "border-black bg-black text-white" : "border-neutral-300"
                                }`}
                              >
                                {isSelected ? "✓" : ""}
                              </div>
                            </div>
                          </div>

                          <p className="text-[11px] text-neutral-700 font-medium leading-snug">
                            {addr.addressLine1}
                            {addr.addressLine2 ? `, ${addr.addressLine2}` : ""}, {addr.city}, {addr.state} - {addr.pincode}
                          </p>

                          <div className="mt-2 pt-1.5 border-t border-black/10 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-black text-black uppercase tracking-wider">
                                {isSelected ? "✓ Selected" : "Tap to select"}
                              </span>
                              {isSelected && !pinCheckState.loading && pinCheckState.result && (
                                <span className={`text-[10px] font-bold ${pinCheckState.result.serviceable ? "text-green-700" : "text-red-600"}`}>
                                  {pinCheckState.result.serviceable
                                    ? `· Deliverable${pinCheckState.result.estimatedDays ? ` (${pinCheckState.result.estimatedDays})` : ""}`
                                    : `· Not serviceable`}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={(e) => handleEditSavedAddress(addr, e)}
                                className="text-[10px] font-extrabold text-black hover:text-amber-700 underline uppercase cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={deletingAddressId === addr._id}
                                onClick={(e) => handleDeleteSavedAddress(addr._id, e)}
                                className="text-[10px] font-extrabold text-red-600 hover:text-red-800 underline uppercase cursor-pointer disabled:opacity-40"
                              >
                                {deletingAddressId === addr._id ? "Deleting..." : "Delete"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* B. Address Input Form (shown if entering a new address or user has no saved addresses) */}
            {(selectedAddressId === "new" || !user?.addresses?.length) ? (
              <div className="space-y-4 pt-2">
                {user?.addresses && user.addresses.length > 0 && (
                  <div className="p-2.5 bg-neutral-100 border border-neutral-300 text-xs font-bold text-black flex items-center justify-between">
                    <span>{editingAddressId ? "✏️ Editing Saved Address" : "📝 Entering New Delivery Address"}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const defaultAddr = user.addresses.find((a) => a._id === editingAddressId) || user.addresses.find((a) => a.isDefault) || user.addresses[0];
                        handleSelectSavedAddress(defaultAddr);
                      }}
                      className="text-[11px] font-bold text-neutral-600 hover:text-black underline uppercase"
                    >
                      {editingAddressId ? "Cancel Edit" : "← Back to Saved Addresses"}
                    </button>
                  </div>
                )}

                {/* Recipient Contact Row */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">
                      Recipient Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rahul Sharma"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                    />
                  </div>

                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">
                      Delivery Contact Mobile *
                    </label>
                    <div className="flex items-center border-2 border-neutral-200 rounded-none bg-white focus-within:border-black">
                      <span className="px-3 text-black text-xs font-bold border-r-2 border-neutral-200">+91</span>
                      <input
                        type="tel"
                        maxLength={10}
                        required
                        placeholder="10-digit mobile number"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full px-3 py-2.5 outline-none bg-transparent text-xs font-bold text-black"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">
                    Address Line 1 (Flat, House No, Building, Street) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="House No, Apartment, Street Name"
                    value={shippingAddress.addressLine1}
                    onChange={(e) => setShippingAddress({ ...shippingAddress, addressLine1: e.target.value })}
                    className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                  />
                </div>

                <div>
                  <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">
                    Address Line 2 (Area, Landmark - Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Near Landmark, Area Colony"
                    value={shippingAddress.addressLine2}
                    onChange={(e) => setShippingAddress({ ...shippingAddress, addressLine2: e.target.value })}
                    className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">City *</label>
                    <input
                      type="text"
                      required
                      placeholder="City / Town"
                      value={shippingAddress.city}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, city: e.target.value })}
                      className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                    />
                  </div>

                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">State *</label>
                    <select
                      required
                      value={shippingAddress.state}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, state: e.target.value })}
                      className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-white outline-none focus:border-black text-xs font-bold text-black"
                    >
                      <option value="">Select State</option>
                      {STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">Pincode *</label>
                    <input
                      type="text"
                      maxLength={6}
                      required
                      placeholder="6-digit PIN"
                      value={shippingAddress.pincode}
                      onChange={(e) => setShippingAddress({ ...shippingAddress, pincode: e.target.value.replace(/\D/g, "") })}
                      className="w-full px-4 py-2.5 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                    />
                  </div>

                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1.5">Country</label>
                    <input
                      type="text"
                      disabled
                      value="India"
                      className="w-full px-4 py-2.5 border border-neutral-200 rounded-none bg-neutral-50 text-neutral-400 font-bold text-xs"
                    />
                  </div>
                </div>

                {/* Live Pincode Serviceability Feedback */}
                {pinCheckState.loading && (
                  <p className="text-[11px] font-bold text-neutral-500">Checking delivery serviceability for PIN {shippingAddress.pincode}...</p>
                )}
                {!pinCheckState.loading && pinCheckState.error && (
                  <p className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-200 px-3 py-2">{pinCheckState.error}</p>
                )}
                {!pinCheckState.loading && pinCheckState.result && (
                  <p
                    className={`text-[11px] font-bold px-3 py-2 border ${
                      pinCheckState.result.serviceable
                        ? "bg-green-50 border-green-200 text-green-800"
                        : "bg-red-50 border-red-200 text-red-800"
                    }`}
                  >
                    {pinCheckState.result.serviceable
                      ? `✓ Deliverable to ${pinCheckState.result.pincode}${pinCheckState.result.city ? ` (${pinCheckState.result.city})` : ""}${pinCheckState.result.estimatedDays ? ` · Est. ${pinCheckState.result.estimatedDays}` : ""}`
                      : `✕ Delivery unavailable at PIN code ${pinCheckState.result.pincode}. Please enter a valid Indian PIN.`}
                  </p>
                )}

                {/* Save Address to Account Controls */}
                <div className="pt-3 border-t border-neutral-200 space-y-3">
                  <div>
                    <label className="block text-[9.5px] text-neutral-500 font-extrabold uppercase tracking-widest mb-2">
                      Save Address Tag / Label:
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: "Home", label: "🏠 Home" },
                        { id: "Work", label: "🏢 Office" },
                        { id: "Other", label: "📍 Other" },
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setAddressLabel(l.id)}
                          className={`px-3.5 py-1.5 border-2 text-xs font-extrabold uppercase tracking-wider transition-all ${
                            addressLabel === l.id
                              ? "border-black bg-black text-white"
                              : "border-neutral-200 bg-white text-neutral-700 hover:border-black"
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-neutral-50 p-3.5 border border-neutral-200">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={saveAddressToAccount}
                        onChange={(e) => setSaveAddressToAccount(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-black border-2 border-black rounded-none cursor-pointer"
                      />
                      <div>
                        <p className="text-xs font-black text-black uppercase tracking-wider">
                          Save this address to my account
                        </p>
                        <p className="text-[10.5px] text-neutral-500 font-medium mt-0.5">
                          Stores this address in your profile so you can 1-click select it in future orders.
                        </p>
                      </div>
                    </label>

                    <button
                      type="button"
                      onClick={handleSaveAddressDirectly}
                      disabled={saveAddressLoading}
                      className="px-4 py-2 bg-black hover:bg-gold hover:text-black text-white border-2 border-black text-[11px] font-extrabold uppercase tracking-widest transition-all whitespace-nowrap self-start sm:self-auto disabled:opacity-50 cursor-pointer shadow-xs"
                      title={editingAddressId ? "Update this saved address" : "Save this address right now to your account"}
                    >
                      {saveAddressLoading ? "Saving..." : editingAddressId ? "💾 Update Address" : "💾 Save Address"}
                    </button>
                  </div>

                  {saveAddressMessage && (
                    <p className={`text-xs font-bold ${saveAddressMessage.startsWith("✓") ? "text-green-700 bg-green-50 p-2 border border-green-200" : "text-red-600 bg-red-50 p-2 border border-red-200"}`}>
                      {saveAddressMessage}
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {/* Same as billing check */}
            <label className="flex items-center gap-2 cursor-pointer mt-3 select-none pt-2.5 border-t border-neutral-200">
              <input
                type="checkbox"
                checked={sameAsBilling}
                onChange={(e) => setSameAsBilling(e.target.checked)}
                className="w-4 h-4 accent-black border-2 border-black rounded-none focus:ring-black cursor-pointer"
              />
              <span className="text-xs text-neutral-600 font-bold uppercase tracking-wider">
                Billing address is same as shipping
              </span>
            </label>
          </div>

          {/* Step 3: Billing Address (Conditionally Shown) */}
          {!sameAsBilling && (
            <div className="bg-white rounded-none p-4 border-2 border-black animate-fade-in">
              <h2 className="font-display text-sm sm:text-base text-black mb-3 font-extrabold uppercase tracking-wider">Billing Address</h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">Address Line 1 *</label>
                  <input
                    type="text"
                    required
                    placeholder="House No, Building, Street"
                    value={billingAddress.addressLine1}
                    onChange={(e) => setBillingAddress({ ...billingAddress, addressLine1: e.target.value })}
                    className="w-full px-3.5 py-2 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">Address Line 2</label>
                  <input
                    type="text"
                    placeholder="Apartment, Landmark"
                    value={billingAddress.addressLine2}
                    onChange={(e) => setBillingAddress({ ...billingAddress, addressLine2: e.target.value })}
                    className="w-full px-3.5 py-2 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">City *</label>
                    <input
                      type="text"
                      required
                      placeholder="City"
                      value={billingAddress.city}
                      onChange={(e) => setBillingAddress({ ...billingAddress, city: e.target.value })}
                      className="w-full px-3.5 py-2 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">State *</label>
                    <select
                      required
                      value={billingAddress.state}
                      onChange={(e) => setBillingAddress({ ...billingAddress, state: e.target.value })}
                      className="w-full px-3.5 py-2 border-2 border-neutral-200 rounded-none bg-white outline-none focus:border-black text-xs font-bold text-black"
                    >
                      <option value="">Select State</option>
                      {STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">Pincode *</label>
                    <input
                      type="text"
                      maxLength={6}
                      required
                      placeholder="6-digit PIN"
                      value={billingAddress.pincode}
                      onChange={(e) => setBillingAddress({ ...billingAddress, pincode: e.target.value.replace(/\D/g, "") })}
                      className="w-full px-3.5 py-2 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] text-neutral-400 font-extrabold uppercase tracking-widest mb-1">Country</label>
                    <input
                      type="text"
                      disabled
                      value="India"
                      className="w-full px-3.5 py-2 border border-neutral-200 rounded-none bg-neutral-50 text-neutral-400 font-bold text-xs"
                    />
                  </div>
                </div>

                {/* Live Billing Pincode Verification Feedback */}
                {billingPinCheckState.loading && (
                  <p className="text-[11px] font-bold text-neutral-500">Verifying billing PIN {billingAddress.pincode}...</p>
                )}
                {!billingPinCheckState.loading && billingPinCheckState.error && (
                  <p className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-200 px-3 py-2">{billingPinCheckState.error}</p>
                )}
                {!billingPinCheckState.loading && billingPinCheckState.result && (
                  <p
                    className={`text-[11px] font-bold px-3 py-2 border ${
                      billingPinCheckState.result.serviceable
                        ? "bg-green-50 border-green-200 text-green-800"
                        : "bg-red-50 border-red-200 text-red-800"
                    }`}
                  >
                    {billingPinCheckState.result.serviceable
                      ? `✓ Valid billing PIN ${billingPinCheckState.result.pincode}${billingPinCheckState.result.city ? ` (${billingPinCheckState.result.city})` : ""}`
                      : `✕ Billing PIN code ${billingPinCheckState.result.pincode} is invalid or not serviceable.`}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Order Summary (Right side - fixed inside viewport while left column scrolls) */}
        <div className="lg:col-span-5 lg:h-full flex flex-col">
          <div className="bg-white rounded-none p-4 border-2 border-black font-display lg:h-full lg:overflow-y-auto flex flex-col justify-between">
            <div>
              <h2 className="font-display text-sm sm:text-base text-black mb-2.5 font-extrabold uppercase tracking-wider">Order Summary</h2>

              {/* Cart Items List */}
              <div className="max-h-32 overflow-y-auto divide-y-2 divide-neutral-100 pr-2 mb-3">
              {cart.items.map((item) => {
                const matchedVariant = item.product?.variants?.find((v) => v.sku === item.variantSku);
                const size = item.size || matchedVariant?.size || "";
                const finish = item.finish || matchedVariant?.finish || "";
                const displayImage = item.variantImage || matchedVariant?.image || matchedVariant?.images?.[0]?.url || item.product?.images?.[0]?.url;

                return (
                  <div key={item._id} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                    {item.product?.slug ? (
                      <Link
                        href={`/products/${item.product.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative w-12 h-12 bg-neutral-100 rounded-none overflow-hidden flex-shrink-0 border border-neutral-200 block hover:opacity-85 transition-opacity cursor-pointer"
                        title="View product in new tab"
                      >
                        {displayImage ? (
                          <ImageWithSkeleton src={displayImage} alt={item.product?.title || "Product"} fill className="object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs">🛍️</div>
                        )}
                      </Link>
                    ) : (
                      <div className="relative w-12 h-12 bg-neutral-100 rounded-none overflow-hidden flex-shrink-0 border border-neutral-200">
                        {displayImage ? (
                          <ImageWithSkeleton src={displayImage} alt={item.product?.title || "Product"} fill className="object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs">🛍️</div>
                        )}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      {item.product?.slug ? (
                        <Link
                          href={`/products/${item.product.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-black hover:text-gold uppercase tracking-wider truncate font-display block transition-colors cursor-pointer"
                          title="View product in new tab"
                        >
                          {item.product?.title}
                        </Link>
                      ) : (
                        <p className="text-xs font-bold text-black uppercase tracking-wider truncate font-display">{item.product?.title}</p>
                      )}
                      {(size || finish) ? (
                        <p className="text-[9.5px] text-neutral-500 font-semibold uppercase tracking-wider truncate">
                          {size && <span>Size: <strong className="text-black font-extrabold">{size}</strong></span>}
                          {size && finish && <span className="mx-1 text-neutral-300">|</span>}
                          {finish && <span>Finish: <strong className="text-black font-extrabold">{finish}</strong></span>}
                        </p>
                      ) : item.variantSku ? (
                        <p className="text-[9.5px] text-neutral-400 font-semibold uppercase tracking-wider truncate">
                          SKU: {item.variantSku}
                        </p>
                      ) : null}
                      <p className="text-[9.5px] text-neutral-500 font-semibold uppercase tracking-wider mt-0.5">Qty: {item.quantity}</p>
                    </div>
                    <p className="text-xs font-extrabold text-black">₹{item.priceAtAdd * item.quantity}</p>
                  </div>
                );
              })}
            </div>

            {/* Coupon Code Form & Available Offers */}
            <div className="mb-4 space-y-2.5">
              {calculations.comboDiscount > 0 ? (
                <div className="bg-amber-50 border-2 border-amber-400 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                      <span>🎁</span> Combo Deal Active (Priority 1)
                    </p>
                    <span className="bg-amber-200 text-amber-950 font-extrabold text-[10px] px-2 py-0.5 uppercase tracking-wider border border-amber-300">
                      -₹{calculations.comboDiscount} OFF
                    </span>
                  </div>
                  <p className="text-[10.5px] text-amber-800 font-medium leading-relaxed">
                    A special Combo Offer is active in your cart. Combo Deals take 1st priority, and additional coupons or special offers cannot be combined with combo orders.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Single Offer Policy Notice */}
                  <div className="bg-neutral-50 border border-neutral-200 p-2 text-[9.5px] text-neutral-500 font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <span>💡</span>
                    <span>1 Offer Policy: Apply a Coupon OR select a Special Offer below.</span>
                  </div>

                  {/* Active Coupon Banner */}
                  {appliedCouponCode && (
                    <div className="bg-green-50 border-2 border-green-600 p-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🎟️</span>
                        <div>
                          <p className="font-extrabold text-green-900 uppercase tracking-wider text-[11px]">
                            Coupon Applied: <span className="bg-green-200 px-1.5 py-0.5 text-green-950 font-mono font-black border border-green-300">{appliedCouponCode}</span>
                          </p>
                          <p className="text-[10px] text-green-700 font-semibold mt-0.5">Discount: -₹{calculations.couponDiscount}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          removeCoupon();
                          setCouponCode("");
                        }}
                        className="bg-white hover:bg-red-50 text-red-600 border border-red-300 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  {/* Active Special Offer Banner */}
                  {calculations.autoOfferDiscount > 0 && calculations.appliedOffers?.length > 0 && (
                    <div className="bg-green-50 border-2 border-green-600 p-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🎉</span>
                        <div>
                          <p className="font-extrabold text-green-900 uppercase tracking-wider text-[11px]">
                            Special Offer Applied: <span className="text-green-950 font-black">{calculations.appliedOffers[0]?.title}</span>
                          </p>
                          <p className="text-[10px] text-green-700 font-semibold mt-0.5">Discount: -₹{calculations.autoOfferDiscount}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          removeSpecialOffer();
                        }}
                        className="bg-white hover:bg-red-50 text-red-600 border border-red-300 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  {/* Promo Code Form */}
                  <form onSubmit={handleApplyCoupon} className="space-y-1">
                    <label className="block text-[9.5px] font-extrabold text-neutral-400 uppercase tracking-widest">Apply Promo/Coupon Code</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. FESTIVE10"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        className="flex-1 px-3 py-2 border-2 border-neutral-200 rounded-none bg-transparent outline-none focus:border-black text-xs font-bold text-black font-mono"
                      />
                      <button
                        type="submit"
                        disabled={couponLoading}
                        className="bg-black hover:bg-gold hover:text-black border-2 border-black text-white px-5 py-2.5 rounded-none text-xs font-extrabold uppercase tracking-widest disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {couponLoading ? "..." : "Apply"}
                      </button>
                    </div>
                    {couponError && <p className="text-red-600 text-xs mt-1 font-semibold">{couponError}</p>}
                  </form>

                  {/* Available Active Coupons & Special Offers in the Same Row */}
                  {(availableCoupons.length > 0 || availableOffers.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {/* Column 1: Available Coupons */}
                      {availableCoupons.length > 0 ? (
                        <div className="bg-neutral-50 p-3 border border-neutral-200 flex flex-col justify-between space-y-2">
                          <div>
                            <p className="text-[9px] font-extrabold uppercase tracking-widest text-neutral-400 mb-2 flex items-center gap-1.5">
                              <span>🎟️</span> Available Coupons
                            </p>
                            <div className="space-y-1.5">
                              {availableCoupons.map((c) => {
                                const isApplied = appliedCouponCode === c.code;
                                return (
                                  <div
                                    key={c.code}
                                    className={`border p-2 text-xs flex items-center justify-between gap-1.5 transition-all ${
                                      isApplied ? "border-green-600 bg-green-50/70" : "border-neutral-200 bg-white hover:border-black/40"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <span className="font-mono font-black text-maroon text-[10.5px] tracking-wider truncate">{c.code}</span>
                                        <span className="text-[9px] font-bold text-neutral-600 shrink-0">
                                          ({c.discountType === "percentage" ? `${c.discountValue}% OFF` : `₹${c.discountValue} OFF`})
                                        </span>
                                      </div>
                                      {c.minOrderValue > 0 && (
                                        <p className="text-[8px] text-neutral-400 font-semibold truncate">Min cart: ₹{c.minOrderValue}</p>
                                      )}
                                    </div>
                                    {isApplied ? (
                                      <button
                                        type="button"
                                        onClick={() => removeCoupon()}
                                        className="text-[8.5px] font-extrabold uppercase text-red-600 hover:underline cursor-pointer shrink-0"
                                      >
                                        Remove
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          setCouponCode(c.code);
                                          setCouponLoading(true);
                                          setCouponError("");
                                          setOfferError("");
                                          const result = await applyCoupon(c.code);
                                          setCouponLoading(false);
                                          if (!result.success) {
                                            setCouponError(result.message);
                                          }
                                        }}
                                        className="bg-black hover:bg-gold hover:text-black text-white text-[8.5px] font-extrabold uppercase px-2.5 py-1 transition-colors cursor-pointer shrink-0"
                                      >
                                        Apply
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Column 2: Available Special Offers */}
                      {availableOffers.length > 0 ? (
                        <div className="bg-gold/10 border border-gold/40 p-3 flex flex-col justify-between space-y-2">
                          <div>
                            <p className="text-[9px] font-extrabold uppercase tracking-widest text-gold-dark mb-2 flex items-center gap-1.5">
                              <span>✨</span> Available Special Offers
                            </p>
                            <div className="space-y-1.5">
                              {availableOffers.map((o) => {
                                const isApplied = appliedOfferId === o._id?.toString() || (calculations.appliedOffers?.some(ao => ao._id === o._id?.toString()));
                                return (
                                  <div
                                    key={o._id}
                                    className={`p-2 border text-xs flex items-center justify-between gap-1.5 transition-all ${
                                      isApplied ? "border-green-600 bg-green-50" : "border-gold/30 bg-white hover:border-gold"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="font-extrabold text-neutral-900 text-[10.5px] truncate">{o.title}</p>
                                      <p className="text-[9px] text-neutral-500 font-semibold truncate">
                                        {o.discountType === "percentage" ? `${o.discountValue}% OFF` : `₹${o.discountValue} OFF`}
                                        {o.minOrderValue > 0 ? ` on ₹${o.minOrderValue}+` : " store-wide"}
                                      </p>
                                    </div>
                                    {isApplied ? (
                                      <button
                                        type="button"
                                        onClick={() => removeSpecialOffer()}
                                        className="text-[8.5px] font-extrabold uppercase text-red-600 hover:underline cursor-pointer shrink-0"
                                      >
                                        Remove
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={offerLoading}
                                        onClick={() => handleApplyOffer(o._id)}
                                        className="bg-black hover:bg-gold hover:text-black text-white text-[8.5px] font-extrabold uppercase px-2.5 py-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                                      >
                                        Apply
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          {offerError && <p className="text-red-600 text-[9px] font-semibold">{offerError}</p>}
                        </div>
                      ) : null}
                    </div>
                  )}

                </div>
              )}
            </div>


            {/* Calculations */}
            <div className="border-t-2 border-neutral-100 pt-3 space-y-1.5 text-xs text-neutral-600 font-semibold">
              <div className="flex justify-between text-neutral-500 font-bold uppercase tracking-wider">
                <span>Subtotal</span>
                <span className="font-extrabold text-black">₹{subtotal}</span>
              </div>

              {calculations.comboDiscount > 0 && (
                <div className="flex justify-between text-green-700 font-bold uppercase tracking-wider text-[10px]">
                  <span className="flex items-center gap-1">
                    🎁 Combo Discount
                    {calculations.appliedCombos?.length > 0 && (
                      <span className="text-[8.5px] bg-green-50 border border-green-200 text-green-800 px-1.5 py-0.5 rounded-none font-extrabold">
                        {calculations.appliedCombos[0].title}
                      </span>
                    )}
                  </span>
                  <span>-₹{calculations.comboDiscount}</span>
                </div>
              )}

              {calculations.autoOfferDiscount > 0 && (
                <div className="flex justify-between text-green-700 font-bold uppercase tracking-wider text-[10px]">
                  <span className="flex items-center gap-1">
                    🎉 Special Offer
                    {calculations.appliedOffers?.length > 0 && (
                      <span className="text-[8.5px] bg-green-50 border border-green-200 text-green-800 px-1.5 py-0.5 rounded-none font-extrabold">
                        {calculations.appliedOffers[0].title}
                      </span>
                    )}
                  </span>
                  <span>-₹{calculations.autoOfferDiscount}</span>
                </div>
              )}

              {calculations.couponDiscount > 0 && (
                <div className="flex justify-between text-green-700 font-bold uppercase tracking-wider text-[10px]">
                  <span>Coupon Discount</span>
                  <span>-₹{calculations.couponDiscount}</span>
                </div>
              )}

              <div className="flex justify-between text-neutral-500 font-bold uppercase tracking-wider">
                <span>Shipping Fee</span>
                <span className="font-extrabold text-black">{shippingFee === 0 ? "FREE" : `₹${shippingFee}`}</span>
              </div>
              <div className="flex justify-between text-neutral-500 font-bold uppercase tracking-wider">
                <span>GST (18% Added)</span>
                <span className="font-extrabold text-black">₹{tax}</span>
              </div>

              <div className="border-t-2 border-black pt-4 flex justify-between font-display text-sm text-black font-extrabold uppercase tracking-wider">
                <span>Total Amount</span>
                <span>₹{totalAmount}</span>
              </div>
            </div>

              {/* Offer Applied Non-Returnable Policy Alert */}
              {hasOfferApplied && (
                <div className="mt-3 p-2.5 bg-amber-50/90 border-2 border-amber-300 text-left">
                  <div className="flex items-center gap-1.5 text-amber-900 font-extrabold text-[10.5px] uppercase tracking-wider">
                    <span>🏷️</span>
                    <span>Offer Applied — Final Sale</span>
                  </div>
                  <p className="text-[10px] text-amber-800 font-semibold mt-0.5 leading-snug">
                    As per MurtiPuja Terms & Conditions, orders placed with promotional offers, discount coupons, or combo deals are <strong>Non-Returnable for a refund</strong>. In case of transit damage, replacement exchange is guaranteed with a mandatory unboxing video.
                  </p>
                </div>
              )}
            </div>

            {/* Place Order Trigger */}
            <div className="mt-3 pt-2">
              {checkoutError && (
                <div className="bg-red-50 border-l-2 border-red-500 text-red-700 text-xs p-2.5 rounded-none mb-3 font-semibold uppercase tracking-wider">
                  {checkoutError}
                </div>
              )}
              <button
                onClick={handlePlaceOrderClick}
                disabled={checkoutLoading}
                className="w-full bg-black hover:bg-gold hover:text-black border-2 border-black text-white py-3.5 rounded-none font-extrabold tracking-widest disabled:opacity-50 text-xs uppercase transition-colors"
              >
                {checkoutLoading ? "Processing Payment..." : "Place Order (Prepaid)"}
              </button>
              <p className="text-[9px] text-neutral-400 text-center mt-2 leading-relaxed font-semibold uppercase tracking-wider">
                🔒 Secured Razorpay gateway. No Cash on Delivery (COD) offered. · 📹 Unboxing video required for transit damage claims.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Mandatory Unboxing Video policy acknowledgement modal */}
      <ReturnPolicyModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCancel={() => setIsModalOpen(false)}
        onConfirm={handleConfirmOrder}
        hasOfferApplied={hasOfferApplied}
      />
    </main>
  );
}
