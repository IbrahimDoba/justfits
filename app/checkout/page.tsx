"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Input, Select } from "@/components/ui/Input";
import { ProductImagePlaceholder } from "@/components/ui/ProductImagePlaceholder";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { formatPrice } from "@/lib/utils/format";
import { flush, track } from "@/lib/analytics/client";
import { getGuoCenters, GUO_CARRIER_NAME } from "@/lib/shipping/guo-locations";
import {
  ArrowLeft,
  Truck,
  CreditCard,
  ShieldCheck,
  Tag,
  X,
  Loader2,
  Check,
  MapPin,
  // Building2,
} from "lucide-react";

const nigerianStates = [
  { value: "", label: "Select State" },
  { value: "lagos", label: "Lagos" },
  { value: "abuja", label: "Abuja (FCT)" },
  { value: "rivers", label: "Rivers" },
  { value: "kano", label: "Kano" },
  { value: "oyo", label: "Oyo" },
  { value: "kaduna", label: "Kaduna" },
  { value: "ogun", label: "Ogun" },
  { value: "enugu", label: "Enugu" },
  { value: "delta", label: "Delta" },
  { value: "anambra", label: "Anambra" },
  { value: "edo", label: "Edo" },
  { value: "imo", label: "Imo" },
  { value: "kwara", label: "Kwara" },
  { value: "osun", label: "Osun" },
  { value: "ondo", label: "Ondo" },
  { value: "akwa-ibom", label: "Akwa Ibom" },
  { value: "cross-river", label: "Cross River" },
  { value: "abia", label: "Abia" },
  { value: "ekiti", label: "Ekiti" },
  { value: "ebonyi", label: "Ebonyi" },
  { value: "plateau", label: "Plateau" },
  { value: "taraba", label: "Taraba" },
  { value: "other", label: "Other" },
];

interface FormData {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
}

interface FormErrors {
  [key: string]: string;
}

type PaymentMethod = "PAYSTACK" | "BANK_TRANSFER";

export default function CheckoutPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const isGuest = !session?.user;
  const { items, totalItems, totalPrice, clearCart } = useCart();
  const { showToast } = useToast();
  const [isProcessing, setIsProcessing] = useState(false);
  const [paystackLoaded, setPaystackLoaded] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    email: "",
    firstName: "",
    lastName: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("PAYSTACK");

  // Reward code state
  const [rewardCode, setRewardCode] = useState("");
  const [isValidatingReward, setIsValidatingReward] = useState(false);
  const [appliedReward, setAppliedReward] = useState<{
    code: string;
    discountPercent: number;
  } | null>(null);

  // Bank transfer states
  const [bankDetails, setBankDetails] = useState<{
    bankName: string;
    bankAccountName: string;
    bankAccountNumber: string;
  } | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Shipping rate from zone config
  const [shippingRate, setShippingRate] = useState<{
    price: number;
    freeShippingThreshold: number | null;
  }>({ price: 3500, freeShippingThreshold: null });
  const [isFetchingRate, setIsFetchingRate] = useState(false);

  // Live payments are paused — checkout hands the order off to WhatsApp instead.
  // The store's WhatsApp number is resolved from settings (same source as the
  // shop's Order buttons), with a safe fallback.
  const [whatsappNumber, setWhatsappNumber] = useState("2348149113328");

  const shippingCost =
    shippingRate.freeShippingThreshold != null && totalPrice >= shippingRate.freeShippingThreshold
      ? 0
      : shippingRate.price;
  const discountAmount = appliedReward
    ? Math.round((totalPrice * appliedReward.discountPercent) / 100)
    : 0;
  const orderTotal = totalPrice - discountAmount + shippingCost;

  // Fetch bank details for bank transfer
  useEffect(() => {
    const fetchBankDetails = async () => {
      try {
        const response = await fetch("/api/admin/settings");
        if (response.ok) {
          const data = await response.json();
          setBankDetails({
            bankName: data.bankName,
            bankAccountName: data.bankAccountName,
            bankAccountNumber: data.bankAccountNumber,
          });
        }
      } catch (error) {
        console.error("Error fetching bank details:", error);
      }
    };
    if (paymentMethod === "BANK_TRANSFER") {
      fetchBankDetails();
    }
  }, [paymentMethod]);

  // Fetch shipping rate whenever the customer picks a state
  useEffect(() => {
    if (!formData.state) return;
    setIsFetchingRate(true);
    fetch(`/api/shipping/rate?state=${formData.state}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.price !== undefined) {
          setShippingRate({
            price: data.price,
            freeShippingThreshold: data.freeShippingThreshold,
          });
        }
      })
      .catch(() => {})
      .finally(() => setIsFetchingRate(false));
  }, [formData.state]);

  // Analytics: a checkout session started (once per visit to this page).
  const hasItems = items.length > 0;
  useEffect(() => {
    if (hasItems) {
      track("checkout_start", { value: totalPrice, label: `${totalItems} items` });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasItems]);

  // Resolve the store's WhatsApp number once on mount.
  useEffect(() => {
    fetch("/api/catalogue")
      .then((r) => r.json())
      .then((d) => {
        if (d.whatsapp) setWhatsappNumber(d.whatsapp);
      })
      .catch(() => {});
  }, []);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.email) {
      newErrors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "Please enter a valid email";
    }

    if (!formData.firstName) newErrors.firstName = "First name is required";
    if (!formData.lastName) newErrors.lastName = "Last name is required";

    if (!formData.phone) {
      newErrors.phone = "Phone number is required";
    } else if (
      !/^(\+234|0)[0-9]{10}$/.test(formData.phone.replace(/\s/g, ""))
    ) {
      newErrors.phone = "Please enter a valid Nigerian phone number";
    }

    if (!formData.address) newErrors.address = "Address is required";
    if (!formData.city) newErrors.city = "City is required";
    if (!formData.state) newErrors.state = "State is required";

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const applyRewardCode = async () => {
    if (!rewardCode.trim()) {
      showToast("Please enter a reward code", "error");
      return;
    }

    setIsValidatingReward(true);
    try {
      const response = await fetch("/api/rewards/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: rewardCode.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        showToast(data.error || "Invalid reward code", "error");
        return;
      }

      setAppliedReward({
        code: data.reward.code,
        discountPercent: data.reward.discountPercent,
      });
      showToast(`${data.reward.discountPercent}% discount applied!`, "success");
    } catch (error) {
      console.error("Error validating reward:", error);
      showToast("Failed to validate reward code", "error");
    } finally {
      setIsValidatingReward(false);
    }
  };

  const removeRewardCode = () => {
    setAppliedReward(null);
    setRewardCode("");
    showToast("Reward code removed", "success");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const timestamp = Math.round(new Date().getTime() / 1000);
      const paramsToSign = {
        timestamp,
        folder: "receipts",
      };

      const signResponse = await fetch("/api/admin/upload/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paramsToSign }),
      });

      const { signature } = await signResponse.json();

      const formDataUpload = new FormData();
      formDataUpload.append("file", file);
      formDataUpload.append(
        "api_key",
        process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY || ""
      );
      formDataUpload.append("timestamp", timestamp.toString());
      formDataUpload.append("signature", signature);
      formDataUpload.append("folder", "receipts");

      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload`,
        {
          method: "POST",
          body: formDataUpload,
        }
      );

      const uploadData = await uploadResponse.json();
      if (uploadResponse.ok) {
        setReceiptUrl(uploadData.secure_url);
        showToast("Receipt uploaded successfully", "success");
      } else {
        throw new Error(uploadData.error?.message || "Upload failed");
      }
    } catch (error) {
      console.error("Upload error:", error);
      showToast("Failed to upload receipt", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const handlePaystackPayment = async () => {
    if (!validateForm()) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (items.length === 0) {
      showToast("Your cart is empty", "error");
      return;
    }

    setIsProcessing(true);

    try {
      // Step 1: Initialize payment with backend
      const initResponse = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.email,
          amount: orderTotal,
          metadata: {
            firstName: formData.firstName,
            lastName: formData.lastName,
            phone: formData.phone,
            address: formData.address,
            city: formData.city,
            state: formData.state,
            postalCode: formData.postalCode,
            items: items.map((item) => ({
              productSlug: item.product.slug,
              productName: item.product.name,
              size: item.size,
              quantity: item.quantity,
              price: item.product.price,
            })),
            subtotal: totalPrice,
            shippingCost: shippingCost,
            rewardCode: appliedReward?.code || null,
            discount: appliedReward?.discountPercent || null,
          },
        }),
      });

      const initData = await initResponse.json();

      if (!initResponse.ok || !initData.success) {
        throw new Error(initData.error || "Failed to initialize payment");
      }

      const { access_code, reference } = initData.data;

      // Step 2: Create order with PENDING status
      const orderData = {
        email: formData.email,
        phone: formData.phone,
        firstName: formData.firstName,
        lastName: formData.lastName,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        postalCode: formData.postalCode,
        items: items.map((item) => ({
          productSlug: item.product.slug,
          productName: item.product.name,
          size: item.size,
          quantity: item.quantity,
          price: item.product.price,
        })),
        subtotal: totalPrice,
        shippingCost: shippingCost,
        total: orderTotal,
        rewardCode: appliedReward?.code || null,
        discount: appliedReward?.discountPercent || null,
        paymentMethod: "PAYSTACK",
        transactionRef: reference,
      };

      const orderResponse = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderData),
      });

      const orderResult = await orderResponse.json();

      if (!orderResponse.ok) {
        throw new Error(orderResult.error || "Failed to create order");
      }

      // Step 3: Open Paystack popup
      if (typeof window !== "undefined" && (window as any).PaystackPop) {
        const PaystackPop = (window as any).PaystackPop;
        const popup = PaystackPop.setup({
          key: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY,
          email: formData.email,
          amount: orderTotal * 100, // Convert to kobo
          currency: "NGN",
          ref: reference,
          onClose: function () {
            setIsProcessing(false);
            showToast("Payment cancelled", "error");
          },
          callback: function (response: any) {
            // Payment successful
            clearCart();
            showToast("Payment successful!", "success");
            router.push(`/checkout/verify?reference=${response.reference}`);
          },
        });

        popup.openIframe();
      } else {
        throw new Error("Paystack failed to load");
      }
    } catch (error) {
      console.error("Payment error:", error);
      showToast(
        error instanceof Error ? error.message : "Payment failed. Please try again.",
        "error"
      );
      setIsProcessing(false);
    }
  };

  const handleBankTransferPayment = async () => {
    if (!validateForm()) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (!receiptUrl) {
      showToast("Please upload your payment receipt", "error");
      return;
    }

    if (items.length === 0) {
      showToast("Your cart is empty", "error");
      return;
    }

    setIsProcessing(true);

    try {
      const orderData = {
        email: formData.email,
        phone: formData.phone,
        firstName: formData.firstName,
        lastName: formData.lastName,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        postalCode: formData.postalCode,
        items: items.map((item) => ({
          productSlug: item.product.slug,
          productName: item.product.name,
          size: item.size,
          quantity: item.quantity,
          price: item.product.price,
        })),
        subtotal: totalPrice,
        shippingCost: shippingCost,
        total: orderTotal,
        rewardCode: appliedReward?.code || null,
        discount: appliedReward?.discountPercent || null,
        receiptUrl: receiptUrl,
        paymentMethod: "BANK_TRANSFER",
      };

      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to place order");
      }

      clearCart();
      showToast("Order placed successfully!", "success");
      router.push(`/checkout/success?order=${data.order.orderNumber}`);
    } catch (error) {
      console.error("Checkout error:", error);
      showToast(
        error instanceof Error
          ? error.message
          : "Payment failed. Please try again.",
        "error"
      );
    } finally {
      setIsProcessing(false);
    }
  };

  // Compose a WhatsApp-friendly summary of the order + the customer's details.
  const buildWhatsAppMessage = (): string => {
    const stateLabel =
      nigerianStates.find((s) => s.value === formData.state)?.label ||
      formData.state;

    const lines: string[] = [
      "Hi JUSTFITS! I'd like to place an order.",
      "",
      "*My order*",
      ...items.map(
        (item) =>
          `- ${item.product.name}${
            item.size ? ` (Size: ${item.size})` : ""
          } x${item.quantity} = ${formatPrice(
            item.product.price * item.quantity
          )}`
      ),
      "",
      `Subtotal: ${formatPrice(totalPrice)}`,
    ];

    if (appliedReward) {
      lines.push(
        `Discount (${appliedReward.discountPercent}%): -${formatPrice(
          discountAmount
        )}`
      );
    }

    lines.push(
      `Shipping: ${shippingCost === 0 ? "Free" : formatPrice(shippingCost)}`,
      `*Total: ${formatPrice(orderTotal)}*`,
      "",
      "*My details*",
      `Name: ${formData.firstName} ${formData.lastName}`,
      `Phone: ${formData.phone}`,
      `Email: ${formData.email}`,
      `Address: ${formData.address}, ${formData.city}, ${stateLabel}`
    );

    if (formData.postalCode) lines.push(`Postal code: ${formData.postalCode}`);
    if (appliedReward) lines.push("", `Reward code: ${appliedReward.code}`);

    return lines.join("\n");
  };

  const handleWhatsAppOrder = () => {
    if (!validateForm()) {
      showToast("Please fill in all required fields", "error");
      return;
    }

    if (items.length === 0) {
      showToast("Your cart is empty", "error");
      return;
    }

    const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
      buildWhatsAppMessage()
    )}`;
    // Analytics: the conversion. Flush now since WhatsApp takes focus next.
    track("whatsapp_order", {
      value: orderTotal,
      label: items.map((i) => i.product.name).join(", ").slice(0, 120),
    });
    flush();

    // Open WhatsApp in a new tab so the customer keeps their cart if they return.
    window.open(url, "_blank", "noopener,noreferrer");
    showToast("Opening WhatsApp to confirm your order…", "success");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    handleWhatsAppOrder();
  };

  // Redirect if cart is empty
  if (items.length === 0 && typeof window !== "undefined") {
    return (
      <main className="min-h-screen bg-gray-50">
        <Navbar />
        <div className="pt-32 pb-20">
          <div className="container mx-auto px-6 text-center">
            <h1 className="font-display text-4xl text-black mb-4">
              Your cart is empty
            </h1>
            <p className="text-gray-600 mb-8">
              Add some items to your cart to checkout
            </p>
            <Link
              href="/shop"
              className="inline-block bg-black text-white px-8 py-4 rounded-full font-medium hover:bg-gray-800 transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
        <Footer />
      </main>
    );
  }

  return (
    <>
      <Script
        src="https://js.paystack.co/v1/inline.js"
        onLoad={() => setPaystackLoaded(true)}
        strategy="lazyOnload"
      />

      <main className="min-h-screen bg-gray-50">
        <Navbar />

        {/* Header */}
        <div className="pt-24 pb-4 bg-white border-b border-gray-100">
          <div className="container mx-auto px-6">
            <Link
              href="/cart"
              className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-black transition-colors"
            >
              <ArrowLeft size={16} />
              Back to Cart
            </Link>
          </div>
        </div>

        {/* Checkout Content */}
        <section className="py-12">
          <div className="container mx-auto px-6">
            <div className="grid lg:grid-cols-2 gap-12 lg:gap-16">
              {/* Left Column - Form */}
              <div>
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                >
                  <h1 className="font-display text-3xl md:text-4xl text-black mb-8">
                    CHECKOUT
                  </h1>

                  <form
                    id="checkout-form"
                    onSubmit={handleSubmit}
                    className="space-y-8"
                  >
                    {/* Contact Information */}
                    <div>
                      <h2 className="font-heading font-semibold text-lg text-black mb-4 flex items-center gap-2">
                        <span className="w-7 h-7 bg-black text-white text-sm rounded-full flex items-center justify-center">
                          1
                        </span>
                        Contact Information
                      </h2>
                      <div className="bg-white rounded-2xl p-6 shadow-sm space-y-4">
                        <Input
                          label="Email Address"
                          type="email"
                          name="email"
                          placeholder="your@email.com"
                          value={formData.email}
                          onChange={handleInputChange}
                          error={errors.email}
                          required
                        />
                        <Input
                          label="Phone Number"
                          type="tel"
                          name="phone"
                          placeholder="+234 800 000 0000"
                          value={formData.phone}
                          onChange={handleInputChange}
                          error={errors.phone}
                          helperText="We'll send order updates via SMS"
                          required
                        />
                      </div>
                    </div>

                    {/* Shipping Information */}
                    <div>
                      <h2 className="font-heading font-semibold text-lg text-black mb-4 flex items-center gap-2">
                        <span className="w-7 h-7 bg-black text-white text-sm rounded-full flex items-center justify-center">
                          2
                        </span>
                        Shipping Address
                      </h2>
                      <div className="bg-white rounded-2xl p-6 shadow-sm space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <Input
                            label="First Name"
                            name="firstName"
                            placeholder="John"
                            value={formData.firstName}
                            onChange={handleInputChange}
                            error={errors.firstName}
                            required
                          />
                          <Input
                            label="Last Name"
                            name="lastName"
                            placeholder="Doe"
                            value={formData.lastName}
                            onChange={handleInputChange}
                            error={errors.lastName}
                            required
                          />
                        </div>
                        <Input
                          label="Street Address"
                          name="address"
                          placeholder="123 Main Street, Apartment 4B"
                          value={formData.address}
                          onChange={handleInputChange}
                          error={errors.address}
                          required
                        />
                        <div className="grid grid-cols-2 gap-4">
                          <Input
                            label="City"
                            name="city"
                            placeholder="Lagos"
                            value={formData.city}
                            onChange={handleInputChange}
                            error={errors.city}
                            required
                          />
                          <Select
                            label="State"
                            name="state"
                            options={nigerianStates}
                            value={formData.state}
                            onChange={handleInputChange}
                            error={errors.state}
                            required
                          />
                        </div>
                        {getGuoCenters(formData.state).length > 0 && (
                          <div className="bg-gray-50 rounded-xl p-4">
                            <div className="flex items-center gap-2 mb-3">
                              <MapPin size={16} className="text-black" />
                              <p className="text-sm font-medium text-black">
                                {GUO_CARRIER_NAME} pickup centers in{" "}
                                {
                                  nigerianStates.find(
                                    (s) => s.value === formData.state
                                  )?.label
                                }
                              </p>
                            </div>
                            <p className="text-xs text-gray-500 mb-3">
                              We ship interstate orders with {GUO_CARRIER_NAME}.
                              You can pick up your order from any of these
                              centers:
                            </p>
                            <ul className="space-y-3 max-h-48 overflow-y-auto pr-2">
                              {getGuoCenters(formData.state).map((center) => (
                                <li key={center.branch} className="text-sm">
                                  <p className="font-medium text-black">
                                    {center.branch}
                                  </p>
                                  <p className="text-gray-600">
                                    {center.address}
                                    {center.phones.length > 0 && (
                                      <>
                                        {" · "}
                                        <span className="whitespace-nowrap">
                                          {center.phones.join(", ")}
                                        </span>
                                      </>
                                    )}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <Input
                          label="Postal Code"
                          name="postalCode"
                          placeholder="100001"
                          value={formData.postalCode}
                          onChange={handleInputChange}
                          error={errors.postalCode}
                          helperText="Optional"
                        />
                      </div>
                    </div>

                    {/* Payment Section */}
                    <div>
                      <h2 className="font-heading font-semibold text-lg text-black mb-4 flex items-center gap-2">
                        <span className="w-7 h-7 bg-black text-white text-sm rounded-full flex items-center justify-center">
                          3
                        </span>
                        Confirm on WhatsApp
                      </h2>

                      {/* Payment Method Selector */}
                      <div className="bg-white rounded-2xl p-6 shadow-sm space-y-6">
                        {/* <div className="grid grid-cols-2 gap-4">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("PAYSTACK")}
                            className={`
                              p-4 rounded-xl border-2 transition-all
                              ${
                                paymentMethod === "PAYSTACK"
                                  ? "border-black bg-gray-50"
                                  : "border-gray-200 hover:border-gray-300"
                              }
                            `}
                          >
                            <CreditCard
                              className={`mx-auto mb-2 ${
                                paymentMethod === "PAYSTACK"
                                  ? "text-black"
                                  : "text-gray-400"
                              }`}
                            />
                            <p
                              className={`text-sm font-medium ${
                                paymentMethod === "PAYSTACK"
                                  ? "text-black"
                                  : "text-gray-600"
                              }`}
                            >
                              Card / Bank
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                              Instant Payment
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaymentMethod("BANK_TRANSFER")}
                            className={`
                              p-4 rounded-xl border-2 transition-all
                              ${
                                paymentMethod === "BANK_TRANSFER"
                                  ? "border-black bg-gray-50"
                                  : "border-gray-200 hover:border-gray-300"
                              }
                            `}
                          >
                            <Building2
                              className={`mx-auto mb-2 ${
                                paymentMethod === "BANK_TRANSFER"
                                  ? "text-black"
                                  : "text-gray-400"
                              }`}
                            />
                            <p
                              className={`text-sm font-medium ${
                                paymentMethod === "BANK_TRANSFER"
                                  ? "text-black"
                                  : "text-gray-600"
                              }`}
                            >
                              Bank Transfer
                            </p>
                            <p className="text-xs text-gray-500 mt-1">
                              Manual Verification
                            </p>
                          </button>
                        </div> */}

                        {/* Bank Transfer Details */}
                        {/* {paymentMethod === "BANK_TRANSFER" && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="space-y-4"
                          >
                            <div className="p-5 bg-gray-50 rounded-2xl border border-gray-100">
                              <h3 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                                <CreditCard size={16} />
                                Transfer to:
                              </h3>
                              <div className="space-y-2">
                                <div className="flex justify-between text-sm">
                                  <span className="text-gray-500">
                                    Bank Name
                                  </span>
                                  <span className="font-medium text-black">
                                    {bankDetails?.bankName || "Loading..."}
                                  </span>
                                </div>
                                <div className="flex justify-between text-sm">
                                  <span className="text-gray-500">
                                    Account Name
                                  </span>
                                  <span className="font-medium text-black">
                                    {bankDetails?.bankAccountName ||
                                      "Loading..."}
                                  </span>
                                </div>
                                <div className="flex justify-between text-sm">
                                  <span className="text-gray-500">
                                    Account Number
                                  </span>
                                  <span className="font-mono font-bold text-black tracking-wider">
                                    {bankDetails?.bankAccountNumber ||
                                      "Loading..."}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Upload Payment Receipt
                              </label>
                              <div className="relative">
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleFileUpload}
                                  className="hidden"
                                  id="receipt-upload"
                                  disabled={isUploading}
                                />
                                <label
                                  htmlFor="receipt-upload"
                                  className={`
                                    flex flex-col items-center justify-center w-full h-32 px-4 transition bg-white border-2 border-gray-200 border-dashed rounded-2xl appearance-none cursor-pointer hover:border-black focus:outline-none
                                    ${
                                      receiptUrl
                                        ? "border-green-500 bg-green-50"
                                        : ""
                                    }
                                    ${
                                      isUploading
                                        ? "opacity-50 cursor-not-allowed"
                                        : ""
                                    }
                                  `}
                                >
                                  {isUploading ? (
                                    <div className="flex flex-col items-center gap-2">
                                      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
                                      <span className="text-sm text-gray-500">
                                        Uploading...
                                      </span>
                                    </div>
                                  ) : receiptUrl ? (
                                    <div className="flex flex-col items-center gap-2">
                                      <Check className="w-8 h-8 text-green-500" />
                                      <span className="text-sm font-medium text-green-700">
                                        Receipt Uploaded
                                      </span>
                                      <span className="text-xs text-green-600 underline">
                                        Change file
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                      <Truck className="w-8 h-8" />
                                      <span className="text-sm">
                                        Click to upload receipt image
                                      </span>
                                      <span className="text-xs">
                                        PNG, JPG up to 5MB
                                      </span>
                                    </div>
                                  )}
                                </label>
                              </div>
                            </div>
                          </motion.div>
                        )} */}

                        <p className="text-sm text-gray-600">
                          Tap the button below and we&apos;ll open WhatsApp with
                          your order details ready to send. We&apos;ll confirm
                          your items, delivery and payment with you directly in
                          the chat.
                        </p>
                      </div>
                    </div>

                    {/* Submit Button - Mobile */}
                    <div className="lg:hidden">
                      <button
                        type="submit"
                        disabled={isProcessing || isUploading}
                        className={`
                          w-full py-4 px-6 rounded-full font-medium text-base transition-all
                          flex items-center justify-center gap-3
                          ${
                            isProcessing || isUploading
                              ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                              : "bg-black text-white hover:bg-gray-800"
                          }
                        `}
                      >
                        {isProcessing ? (
                          <>
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                                ease: "linear",
                              }}
                              className="w-5 h-5 border-2 border-white border-t-transparent rounded-full"
                            />
                            Processing...
                          </>
                        ) : (
                          <>
                            <WhatsAppIcon />
                            Order on WhatsApp
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>

              {/* Right Column - Order Summary */}
              <div>
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.2 }}
                  className="lg:sticky lg:top-28"
                >
                  <div className="bg-white rounded-2xl p-6 shadow-sm">
                    <h2 className="font-heading font-semibold text-lg text-black mb-6">
                      Order Summary
                    </h2>

                    {/* Cart Items */}
                    <div className="space-y-4 mb-6 max-h-[300px] overflow-y-auto">
                      {items.map((item) => (
                        <div key={item.id} className="flex gap-4">
                          <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-gray-100 shrink-0">
                            {item.product.images && item.product.images[0] ? (
                              <img
                                src={item.product.images[0]}
                                alt={item.product.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ProductImagePlaceholder
                                variant={item.product.variant}
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-black text-sm truncate">
                              {item.product.name}
                            </p>
                            {item.size && (
                              <p className="text-xs text-gray-500">
                                Size: {item.size}
                              </p>
                            )}
                          </div>
                          <p className="font-mono text-sm text-black">
                            {formatPrice(item.product.price * item.quantity)}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Reward Code Section — logged-in users only */}
                    {!isGuest && <div className="border-t border-gray-100 pt-4 mb-4">
                      <div className="flex items-center gap-2 mb-3">
                        <Tag size={16} className="text-gray-500" />
                        <span className="text-sm font-medium text-gray-700">
                          Reward Code
                        </span>
                      </div>
                      {appliedReward ? (
                        <div className="flex items-center justify-between p-3 bg-green-50 rounded-xl border border-green-100">
                          <div className="flex items-center gap-2">
                            <Check size={16} className="text-green-600" />
                            <div>
                              <p className="text-sm font-medium text-green-800">
                                {appliedReward.discountPercent}% OFF Applied
                              </p>
                              <p className="text-xs text-green-600 font-mono">
                                {appliedReward.code}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={removeRewardCode}
                            className="p-1 text-green-600 hover:text-green-800 transition-colors"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Enter reward code"
                            value={rewardCode}
                            onChange={(e) =>
                              setRewardCode(e.target.value.toUpperCase())
                            }
                            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent text-gray-900 placeholder:text-gray-400 font-mono"
                          />
                          <button
                            type="button"
                            onClick={applyRewardCode}
                            disabled={isValidatingReward || !rewardCode.trim()}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                              isValidatingReward || !rewardCode.trim()
                                ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                : "bg-black text-white hover:bg-gray-800"
                            }`}
                          >
                            {isValidatingReward ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : (
                              "Apply"
                            )}
                          </button>
                        </div>
                      )}
                    </div>}

                    {/* Price Summary */}
                    <div className="border-t border-gray-100 pt-4 space-y-3">
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">
                          Subtotal ({totalItems} items)
                        </span>
                        <span className="font-mono text-black">
                          {formatPrice(totalPrice)}
                        </span>
                      </div>
                      {appliedReward && (
                        <div className="flex justify-between text-sm">
                          <span className="text-green-600">
                            Discount ({appliedReward.discountPercent}%)
                          </span>
                          <span className="font-mono text-green-600">
                            -{formatPrice(discountAmount)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">
                          Shipping
                          {!formData.state && (
                            <span className="text-gray-400 font-normal"> (select state)</span>
                          )}
                        </span>
                        <span className="font-mono text-black">
                          {isFetchingRate ? (
                            <Loader2 size={14} className="animate-spin text-gray-400" />
                          ) : shippingCost === 0 ? (
                            <span className="text-green-600">Free</span>
                          ) : (
                            formatPrice(shippingCost)
                          )}
                        </span>
                      </div>
                      <div className="border-t border-gray-100 pt-3 flex justify-between">
                        <span className="font-semibold text-black">Total</span>
                        <span className="font-mono text-xl font-semibold text-black">
                          {formatPrice(orderTotal)}
                        </span>
                      </div>
                    </div>

                    {/* Free Shipping Progress */}
                    {shippingCost > 0 && formData.state && shippingRate.freeShippingThreshold != null && (
                      <div className="mt-4 p-3 bg-amber-50 rounded-xl">
                        <p className="text-xs text-amber-800">
                          Add {formatPrice(shippingRate.freeShippingThreshold - totalPrice)} more for free shipping
                        </p>
                      </div>
                    )}

                    {/* Submit Button - Desktop */}
                    <div className="hidden lg:block mt-6">
                      <button
                        type="submit"
                        form="checkout-form"
                        disabled={isProcessing || isUploading}
                        className={`
                          w-full py-4 px-6 rounded-full font-medium text-base transition-all
                          flex items-center justify-center gap-3
                          ${
                            isProcessing || isUploading
                              ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                              : "bg-black text-white hover:bg-gray-800"
                          }
                        `}
                      >
                        {isProcessing ? (
                          <>
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{
                                duration: 1,
                                repeat: Infinity,
                                ease: "linear",
                              }}
                              className="w-5 h-5 border-2 border-white border-t-transparent rounded-full"
                            />
                            Processing...
                          </>
                        ) : (
                          <>
                            <WhatsAppIcon />
                            Order on WhatsApp
                          </>
                        )}
                      </button>
                    </div>

                    {/* Trust Badges */}
                    <div className="mt-6 pt-6 border-t border-gray-100 space-y-3">
                      <div className="flex items-center gap-3 text-sm text-gray-600">
                        <ShieldCheck size={18} className="text-green-600" />
                        <span>Secure checkout</span>
                      </div>
                      <div className="flex items-center gap-3 text-sm text-gray-600">
                        <Truck size={18} className="text-black" />
                        <span>Delivery within 3-5 business days</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        <Footer />
      </main>
    </>
  );
}

function WhatsAppIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12 2a10 10 0 00-8.6 15.06L2 22l5.06-1.33A10 10 0 1012 2z" />
    </svg>
  );
}
