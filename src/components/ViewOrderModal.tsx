import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Printer,
  Copy,
  Check,
  Phone,
  MapPin,
  Calendar,
  Trash2,
  Edit3,
  User,
  Loader2,
  Package,
  Layers,
  Globe,
  Truck,
  Plus,
  Minus,
  ImageIcon,
  AlertCircle,
  RefreshCw,
  Banknote,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { getOrderImage } from '../utils/orderImage';
import { getStoredListProductNames, getStoredSheetSources, DEFAULT_SHEET_SOURCES } from '../services/sheets';
import {
  isPluginMode,
  SharedCourierHistoryEntry,
  CourierHistoryResult,
  normalizePhoneKey,
} from '../services/plugin';

import {
  CustomProductGroup,
  getCustomProductGroups,
  getOrderCourierInvoice,
  getOrderProductOverride,
  resolveOrderToProductGroup,
} from '../services/productConfig';

interface ViewOrderModalProps {
  order: Order | null;
  orders?: Order[];
  onClose: () => void;
  onUpdateStatus: (order: Order, newStatus: OrderStatus) => void;
  onSendToSteadfast?: (order: Order) => void;
  onToggleSteadfast?: (order: Order, action: 'No Sellect' | 'send to steadfast') => Promise<boolean> | void;
  onUpdateVariant?: (order: Order, newVariant: string) => void;
  onUpdateOrderProduct?: (order: Order, group: CustomProductGroup | null, productName?: string) => void;
  onUpdateSource?: (order: Order, newSource: string) => void;
  onUpdateQuantity?: (order: Order, newQuantity: number) => void;
  onUpdateImage?: (order: Order, newImage: string) => void;
  onDeleteOrder?: (order: Order) => void;
  onDeleteCourierData?: (order: Order) => Promise<boolean | void> | void;
  onUpdateCustomerDetails?: (
    order: Order,
    details: {
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      amount?: number;
      price?: number;
      quantity?: number;
      deliveryAmount?: number;
    }
  ) => Promise<boolean> | void;
  onCheckCourierStatus?: (order: Order) => Promise<Order | null> | void;
  onUpdateCourierStatus?: (order: Order, newCourierStatus: string) => void;
  courierHistoryMap?: Record<string, SharedCourierHistoryEntry>;
  onCheckCourierHistory?: (
    target: Order | string,
    optionalOrder?: Order
  ) => Promise<{ historyRes: CourierHistoryResult | null; checkedOrder: Order | null }>;
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  sheetSources?: string[];
}

const ORDER_STATUS_LIST: OrderStatus[] = [
  'Procecing',
  'Complete',
  'Hold',
  'Cancel',
  'Pending',
  'In Review',
  'Partial',
  'Delivered',
];

export const ViewOrderModal: React.FC<ViewOrderModalProps> = ({
  order,
  orders = [],
  onClose,
  onUpdateStatus,
  onSendToSteadfast,
  onToggleSteadfast,
  onUpdateVariant,
  onUpdateOrderProduct,
  onUpdateSource,
  onUpdateQuantity,
  onUpdateImage,
  onDeleteOrder,
  onDeleteCourierData,
  onUpdateCustomerDetails,
  onCheckCourierStatus,
  courierHistoryMap,
  onCheckCourierHistory,
  listProductNames,
  productGroups,
  sheetSources,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingDeleteAction, setPendingDeleteAction] = useState<'courier_only' | 'full_order' | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [isDeletingCourierData, setIsDeletingCourierData] = useState(false);
  const [isCheckingCourier, setIsCheckingCourier] = useState(false);
  const [historySearchPhone, setHistorySearchPhone] = useState(order?.customerPhone || '');
  const [isCheckingHistory, setIsCheckingHistory] = useState(false);
  const pluginActive = isPluginMode();

  // Order source options
  const availableSources = useMemo(() => {
    return sheetSources && sheetSources.length > 0 ? sheetSources : getStoredSheetSources();
  }, [sheetSources]);

  // All user-defined Main Products from Dashboard Product Settings (no legacy hardcoded fallback)
  const activeGroups = useMemo<CustomProductGroup[]>(() => {
    return productGroups !== undefined ? productGroups : getCustomProductGroups();
  }, [productGroups]);

  // Customer & Price Editing State
  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [name, setName] = useState(order?.customerName || '');
  const [phone, setPhone] = useState(order?.customerPhone || '');
  const [address, setAddress] = useState(order?.customerAddress || '');
  const [price, setPrice] = useState<number | string>(order?.total || order?.amount || 599);
  const [editQuantity, setEditQuantity] = useState<number>(order?.quantity || 1);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [customerValidationError, setCustomerValidationError] = useState<string | null>(null);

  // Image editing state
  const [isEditingImage, setIsEditingImage] = useState(false);
  const [customImageUrl, setCustomImageUrl] = useState(order?.image || '');

  useEffect(() => {
    if (order) {
      setName(order.customerName || '');
      setPhone(order.customerPhone || '');
      setAddress(order.customerAddress || '');
      setPrice(order.total || order.amount || 599);
      setEditQuantity(order.quantity || 1);
      setCustomImageUrl(order.image || '');
      setHistorySearchPhone(order.customerPhone || '');
      setCustomerValidationError(null);
      setIsEditingCustomer(false);
      setIsEditingImage(false);
      setConfirmDelete(false);
      setPendingDeleteAction(null);
      setIsDeletingOrder(false);
      setIsDeletingCourierData(false);
    }
  }, [order?.id, order?.customerName, order?.customerPhone, order?.customerAddress, order?.total, order?.amount, order?.quantity, order?.image]);

  if (!order) return null;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDelete = async () => {
    if (!onDeleteOrder || isDeletingOrder) return;
    setIsDeletingOrder(true);
    try {
      await onDeleteOrder(order);
      setPendingDeleteAction(null);
      setConfirmDelete(false);
      onClose();
    } finally {
      setIsDeletingOrder(false);
    }
  };

  const handleDeleteCourierOnly = async () => {
    if (!onDeleteCourierData || isDeletingCourierData) return;
    setIsDeletingCourierData(true);
    try {
      const ok = await onDeleteCourierData(order);
      if (ok !== false) {
        setPendingDeleteAction(null);
        setConfirmDelete(false);
        onClose();
      }
    } finally {
      setIsDeletingCourierData(false);
    }
  };

  const handleCancelCustomerEdit = () => {
    setName(order.customerName || '');
    setPhone(order.customerPhone || '');
    setAddress(order.customerAddress || '');
    setPrice(order.total || order.amount || 599);
    setEditQuantity(order.quantity || 1);
    setCustomerValidationError(null);
    setIsEditingCustomer(false);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setCustomerValidationError('গ্রাহকের নাম লিখুন');
      return;
    }
    if (!phone.trim()) {
      setCustomerValidationError('ফোন নম্বর লিখুন');
      return;
    }
    const numPrice = Number(price);
    if (isNaN(numPrice) || numPrice < 0) {
      setCustomerValidationError('সঠিক অর্ডারের মূল্য (Price) লিখুন');
      return;
    }
    setCustomerValidationError(null);
    const numQty = Math.max(1, Number(editQuantity) || 1);

    setIsSavingCustomer(true);
    try {
      if (onUpdateCustomerDetails) {
        const ok = await onUpdateCustomerDetails(order, {
          customerName: name.trim(),
          customerPhone: phone.trim(),
          customerAddress: address.trim(),
          amount: numPrice,
          price: numPrice,
          quantity: numQty,
        });
        if (ok === false) {
          setCustomerValidationError('WooCommerce-এ তথ্য আপডেট করা যায়নি, প্লাগইন সংযোগ চেক করুন');
          return;
        }
      }
      setIsEditingCustomer(false);
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const handleSaveImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateImage && customImageUrl.trim()) {
      onUpdateImage(order, customImageUrl.trim());
    }
    setIsEditingImage(false);
  };

  const mStatusLower = String(order.steadfastStatus || '').toLowerCase().trim();
  const isSteadfastSent =
    /^send(?:t)?\s+to\s+/i.test(mStatusLower) ||
    mStatusLower === 'sent' ||
    order.steadfastStatus === 'Sent to Steadfast';

  const hasValidTracking = Boolean(
    order.trackingCode &&
      String(order.trackingCode).trim() !== '' &&
      !/^(no[\s_-]*sel+|none|n\/a|-|--|0)$/i.test(String(order.trackingCode).trim())
  );
  const hasValidCourierStatus = Boolean(
    order.courierStatus &&
      String(order.courierStatus).trim() !== '' &&
      !/^(no[\s_-]*sel+|none|n\/a|-|--)$/i.test(String(order.courierStatus).trim())
  );
  const hasValidCourierName = Boolean(
    order.courierName &&
      String(order.courierName).trim() !== '' &&
      !/^(no[\s_-]*sel+|none|n\/a|-|--)$/i.test(String(order.courierName).trim())
  );
  const hasCourierEntry = Boolean(
    isSteadfastSent ||
      hasValidTracking ||
      hasValidCourierStatus ||
      order.courierTab === 'today_entry' ||
      hasValidCourierName
  );

  const orderImage = getOrderImage(order);
  const courierInvoiceValue = getOrderCourierInvoice(order, activeGroups);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-[#121520] border border-[#22293d] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#1c2232] flex items-center justify-between bg-[#0e111a]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-pink-500" />
            <h3 className="text-sm sm:text-base font-bold text-white font-mono">
              ইনভয়েস {order.id.startsWith('#') ? order.id : `#${order.id}`}
            </h3>
            {order.rowIndex && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1c2232] text-gray-400 font-mono border border-[#293247]">
                {pluginActive ? `Woo #${order.rowIndex}` : `Row #${order.rowIndex}`}
              </span>
            )}
            <span className="text-[11px] px-2 py-0.5 rounded bg-pink-500/15 text-pink-400 border border-pink-500/30">
              {order.source || 'Website'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              title="প্রিন্ট ইনভয়েস"
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[#1c2232] transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-[#1c2232] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5">
          {/* Product Picture & Info Card */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-[#232b3e]">
            <div className="flex items-start gap-3.5">
              {/* Product Picture */}
              <div className="relative group shrink-0">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-[#2d374f] bg-[#0c0e15] shadow-md">
                  <img
                    src={orderImage}
                    alt={order.product || 'Product'}
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&auto=format&fit=crop&q=80';
                    }}
                  />
                </div>
                {onUpdateImage && (
                  <button
                    type="button"
                    onClick={() => setIsEditingImage(!isEditingImage)}
                    className="absolute -bottom-1.5 -right-1.5 p-1 rounded-full bg-[#1e2536] hover:bg-pink-600 text-gray-300 hover:text-white border border-[#303a52] text-[10px] shadow-sm transition-colors cursor-pointer"
                    title="ছবি পরিবর্তন করুন"
                  >
                    <ImageIcon className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Product details & Price */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-pink-400">পণ্য বিবরণ (Col E)</span>
                    <h4 className="text-sm sm:text-base font-bold text-white tracking-tight leading-snug">
                      {order.product || 'Golden Watch Combo'}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-gray-400 font-medium block">মোট মূল্য (Col D)</span>
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="font-mono font-bold text-base sm:text-lg text-emerald-400">
                        ৳{order.total || order.amount || 599}
                      </span>
                      {!isEditingCustomer && (
                        <button
                          type="button"
                          onClick={() => setIsEditingCustomer(true)}
                          className="p-1 rounded text-gray-400 hover:text-pink-400 hover:bg-[#1f2536] transition-colors cursor-pointer"
                          title="মূল্য ও তথ্য এডিট করুন"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stepper for Quantity (Col N) inside modal */}
                <div className="mt-3 pt-2.5 border-t border-[#202738] flex items-center justify-between">
                  <span className="text-xs text-gray-300 font-semibold flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-pink-400" />
                    অর্ডার পরিমাণ (Column N):
                  </span>
                  <div className="flex items-center gap-2 bg-[#0e111a] border border-[#273046] rounded-lg px-2 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        const current = order.quantity || 1;
                        if (current > 1 && onUpdateQuantity) {
                          onUpdateQuantity(order, current - 1);
                        }
                      }}
                      disabled={(order.quantity || 1) <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center bg-[#1d2334] hover:bg-[#2b354d] text-gray-200 disabled:opacity-30 text-xs font-bold transition-colors cursor-pointer"
                      title="পরিমাণ কমান"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono font-bold text-xs text-emerald-300 min-w-[28px] text-center">
                      {order.quantity || 1} টি
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const current = order.quantity || 1;
                        if (onUpdateQuantity) {
                          onUpdateQuantity(order, current + 1);
                        }
                      }}
                      className="w-5 h-5 rounded flex items-center justify-center bg-[#1d2334] hover:bg-[#2b354d] text-gray-200 text-xs font-bold transition-colors cursor-pointer"
                      title="পরিমাণ বাড়ান"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Image URL editor accordion */}
            {isEditingImage && (
              <form onSubmit={handleSaveImage} className="mt-3 pt-3 border-t border-[#222a3d] flex gap-2">
                <input
                  type="url"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="https://... ছবির সরাসরি URL দিন"
                  className="flex-1 bg-[#0c0e15] border border-[#2a3449] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-gray-500 outline-none focus:border-pink-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-pink-600 hover:bg-pink-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  সেভ
                </button>
              </form>
            )}
          </div>

          {/* TRANSFERRED CONTROL 1: Main Product Selector (Permanent Per-Order Override) */}
          {(() => {
            const resolvedGroup = resolveOrderToProductGroup(order, activeGroups);
            const manualOverride = getOrderProductOverride(order);
            return (
              <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-[#232b3e] space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-gray-300 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-pink-400" />
                    প্রোডাক্ট নির্বাচন (ম্যানুয়াল পরিবর্তন):
                  </span>
                  <div className="flex items-center gap-1.5">
                    {manualOverride && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onUpdateOrderProduct) {
                            onUpdateOrderProduct(order, null);
                          } else if (onUpdateVariant) {
                            onUpdateVariant(order, 'No Sellect');
                          }
                        }}
                        className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 cursor-pointer"
                        title="সেটিংসের অটো সিলেকশনে ফিরিয়ে নিন"
                      >
                        অটো-তে ফিরুন
                      </button>
                    )}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1e2536] text-pink-300 border border-pink-500/30">
                      {resolvedGroup ? resolvedGroup.name : 'No Sellect'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (onUpdateOrderProduct) {
                        onUpdateOrderProduct(order, null);
                      } else if (onUpdateVariant) {
                        onUpdateVariant(order, 'No Sellect');
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left truncate transition-all cursor-pointer flex items-center justify-between ${
                      !resolvedGroup
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-xs font-bold'
                        : 'bg-[#0f121b] text-gray-400 border-[#232a3d] hover:bg-[#1a1f30] hover:text-gray-200'
                    }`}
                    title="No Sellect"
                  >
                    <span className="truncate">No Sellect</span>
                    {!resolvedGroup && <Check className="w-3 h-3 text-amber-400 shrink-0 ml-1" />}
                  </button>
                  {activeGroups.map((g) => {
                    const isSelected = resolvedGroup?.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          if (onUpdateOrderProduct) {
                            onUpdateOrderProduct(order, g, g.name);
                          } else if (onUpdateVariant) {
                            onUpdateVariant(order, g.name);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left truncate transition-all cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-pink-600/20 text-pink-300 border-pink-500/60 shadow-xs font-bold'
                            : 'bg-[#0f121b] text-gray-400 border-[#232a3d] hover:bg-[#1a1f30] hover:text-gray-200'
                        }`}
                        title={g.name}
                      >
                        <span className="truncate">{g.name}</span>
                        {isSelected && <Check className="w-3 h-3 text-pink-400 shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* TRANSFERRED CONTROL 2: Source Selector (Column I) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-[#232b3e] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-300 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-blue-400" />
                অর্ডার সোর্স নির্বাচন (Column I):
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1e2536] text-blue-300 border border-blue-500/30">
                {order.source || 'Website'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 pt-1">
              {availableSources.map((src) => {
                const isSelected = (order.source || 'Website') === src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => {
                      if (onUpdateSource) {
                        onUpdateSource(order, src);
                      }
                    }}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border text-center truncate transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/20 text-blue-300 border-blue-500/60 shadow-xs'
                        : 'bg-[#0f121b] text-gray-400 border-[#232a3d] hover:bg-[#1a1f30] hover:text-gray-200'
                    }`}
                    title={src}
                  >
                    {src}
                  </button>
                );
              })}
            </div>
          </div>

          {/* TRANSFERRED CONTROL 3: Steadfast Action, Courier Status Check & Delivery Amount */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-purple-950/20 border border-purple-800/40 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-purple-400" />
                {order.courierName ? `${order.courierName} কুরিয়ার ও ডেলিভারি` : 'কুরিয়ার ও ডেলিভারি'}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[11px] px-2 py-0.5 rounded font-mono border capitalize ${
                    /deliv/i.test(order.courierStatus || '') && !/partial/i.test(order.courierStatus || '')
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : /partial/i.test(order.courierStatus || '')
                      ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                      : /cancel/i.test(order.courierStatus || '')
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                  }`}
                >
                  {order.courierStatus || (isSteadfastSent ? 'in_review' : 'pending')}
                </span>

                {onCheckCourierStatus && (
                  <button
                    type="button"
                    disabled={isCheckingCourier}
                    onClick={async () => {
                      setIsCheckingCourier(true);
                      try {
                        await onCheckCourierStatus(order);
                      } finally {
                        setIsCheckingCourier(false);
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40 text-[11px] font-semibold transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                    title="প্লাগইন থেকে কুরিয়ার স্ট্যাটাস ও ডেলিভারি অ্যামাউন্ট চেক করুন"
                  >
                    <RefreshCw className={`w-3 h-3 ${isCheckingCourier ? 'animate-spin' : ''}`} />
                    <span>{isCheckingCourier ? 'চেক হচ্ছে...' : 'স্ট্যাটাস চেক'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Delivery Amount & Delivery Charge from Plugin / Sheet */}
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-[#111420] p-2.5 rounded-lg border border-emerald-800/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] text-gray-400 block">ডেলিভারি অ্যামাউন্ট</span>
                  {order.deliveryAmount !== undefined && order.deliveryAmount !== null ? (
                    <span className="font-mono font-bold text-sm text-emerald-400">
                      ৳{order.deliveryAmount}
                    </span>
                  ) : (
                    <span className="text-[11px] text-amber-300/80 font-medium">আপডেট হয়নি</span>
                  )}
                </div>
                <Banknote className="w-4 h-4 text-emerald-400/80 shrink-0" />
              </div>

              <div className="bg-[#111420] p-2.5 rounded-lg border border-purple-800/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] text-gray-400 block">ডেলিভারি চার্জ</span>
                  <span className="font-mono font-bold text-sm text-purple-200">
                    {order.deliveryCharge !== undefined && order.deliveryCharge !== null
                      ? `৳${order.deliveryCharge}`
                      : '—'}
                  </span>
                </div>
                <Truck className="w-4 h-4 text-purple-400/70 shrink-0" />
              </div>
            </div>

            {/* Courier details (inside the card): COD, delivered amount, charge, net, last update */}
            {(order.courierName ||
              courierInvoiceValue ||
              order.codSent !== undefined ||
              order.trackingMsg ||
              order.sfUpdated ||
              (order.deliveryAmount !== undefined && order.deliveryCharge !== undefined)) && (
              <div className="bg-[#111420] p-2.5 rounded-lg border border-[#23283b] space-y-1.5 text-[11px]">
                {order.courierName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-400">কুরিয়ার</span>
                    <strong className="text-purple-200">{order.courierName}</strong>
                  </div>
                )}
                {courierInvoiceValue && (
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-400">কুরিয়ার ইনভয়েস</span>
                    <strong className="font-mono text-cyan-300">{courierInvoiceValue}</strong>
                  </div>
                )}
                {order.codSent !== undefined && order.codSent > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-400">কুরিয়ারে পাঠানো COD</span>
                    <strong className="font-mono text-gray-100">৳{order.codSent}</strong>
                  </div>
                )}
                {order.deliveryAmount !== undefined && order.deliveryCharge !== undefined && (
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-400">নেট (ডেলিভারি − চার্জ)</span>
                    <strong className="font-mono text-emerald-300">
                      ৳{Number(order.deliveryAmount) - Number(order.deliveryCharge)}
                    </strong>
                  </div>
                )}
                {order.trackingMsg && (
                  <div className="text-gray-300 leading-snug">
                    <span className="text-gray-400">কুরিয়ার মেসেজ: </span>
                    {order.trackingMsg}
                  </div>
                )}
                {order.sfUpdated && (
                  <div className="text-gray-500 font-mono">সর্বশেষ আপডেট: {order.sfUpdated}</div>
                )}
              </div>
            )}

            {/* Courier Status - Entry via Courier tab selection */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="text-xs text-gray-300">
                <span className="text-gray-400">{pluginActive ? 'কুরিয়ার: ' : 'কলাম M: '}</span>
                <strong className={isSteadfastSent ? 'text-emerald-400' : 'text-gray-400'}>
                  {order.steadfastStatus || 'No Sellect'}
                </strong>
              </div>
              <span className="text-[11px] text-gray-400 font-medium">
                {isSteadfastSent
                  ? `✅ ${order.courierName || 'কুরিয়ারে'} প্রেরিত`
                  : 'কুরিয়ার ট্যাব থেকে পাঠান'}
              </span>
            </div>

            {/* Tracking Code (Column K) */}
            {order.trackingCode ? (
              <div className="flex items-center justify-between bg-[#111420] p-2.5 rounded-lg border border-purple-800/30">
                <span className="text-xs font-mono text-gray-200">
                  {pluginActive ? 'ট্র্যাকিং কোড: ' : 'K: ট্র্যাকিং কোড: '}
                  <strong className="text-cyan-300">{order.trackingCode}</strong>
                </span>
                <button
                  onClick={() => handleCopy(order.trackingCode!)}
                  className="p-1 text-gray-400 hover:text-white cursor-pointer"
                  title="কপি করুন"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            ) : isSteadfastSent ? (
              <div className="p-2 rounded-lg bg-[#111420] text-cyan-300 text-xs font-mono flex items-center gap-2 border border-cyan-900/30">
                <Truck className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                <span>
                  {pluginActive
                    ? 'কুরিয়ার থেকে ট্র্যাকিং কোড আপডেটের অপেক্ষায়...'
                    : 'K: গুগল শিট থেকে অটো-ট্র্যাকিং কোড আসার অপেক্ষায়...'}
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-gray-500 italic">
                {pluginActive
                  ? 'কোনো ট্র্যাকিং কোড নেই (কুরিয়ার ট্যাব থেকে পাঠালে অটোমেটিক আসবে)'
                  : 'K: কোনো ট্র্যাকিং কোড নেই (কুরিয়ার ট্যাব থেকে পাঠালে অটোমেটিক আসবে)'}
              </div>
            )}
          </div>

          {/* TRANSFERRED CONTROL 3B: Synced Courier History & Phone Fraud Check Search */}
          {(() => {
            const activePhone = (historySearchPhone || order.customerPhone || '').trim();
            const phoneKey = normalizePhoneKey(activePhone);
            const fallbackOrderKey = `order::${order.pluginSiteId || 'main'}::${order.id}`;
            const historyEntry =
              (phoneKey ? courierHistoryMap?.[phoneKey] : undefined) ||
              (normalizePhoneKey(order.customerPhone) === phoneKey ? courierHistoryMap?.[fallbackOrderKey] : undefined);
            const hData = historyEntry?.data;
            const isLoadingHist = isCheckingHistory || historyEntry?.status === 'loading';

            const matchingOrders = phoneKey
              ? (orders.length > 0 ? orders : [order]).filter(
                  (o) => normalizePhoneKey(o.customerPhone) === phoneKey
                )
              : [order];

            const localDelivered = matchingOrders.filter(
              (o) =>
                /deliv|comp/i.test(String(o.courierStatus || o.status || '')) &&
                !/partial/i.test(String(o.courierStatus || ''))
            ).length;
            const localCancelled = matchingOrders.filter((o) =>
              /cancel/i.test(String(o.courierStatus || o.status || ''))
            ).length;

            const usePluginHist =
              Boolean(hData?.fromPlugin) &&
              ((hData?.totalParcels ?? 0) > 0 || (hData?.couriers?.length ?? 0) > 0);
            const totalParcels = usePluginHist
              ? hData!.totalParcels
              : hData?.fromPlugin
              ? 0
              : historyEntry?.status === 'loaded'
              ? matchingOrders.length
              : 0;
            const deliveredParcels = usePluginHist
              ? hData!.deliveredParcels
              : hData?.fromPlugin
              ? 0
              : historyEntry?.status === 'loaded'
              ? localDelivered
              : 0;
            const cancelledParcels = usePluginHist
              ? hData!.cancelledParcels
              : hData?.fromPlugin
              ? 0
              : historyEntry?.status === 'loaded'
              ? localCancelled
              : 0;
            const successRate = usePluginHist
              ? hData!.successRate ??
                (totalParcels > 0 ? Math.round((deliveredParcels / totalParcels) * 100) : 0)
              : totalParcels > 0
              ? Math.round((deliveredParcels / totalParcels) * 100)
              : null;

            const handleSearchHistory = async (e?: React.FormEvent) => {
              if (e) e.preventDefault();
              if (!onCheckCourierHistory || !activePhone) return;
              setIsCheckingHistory(true);
              try {
                const isSamePhone =
                  normalizePhoneKey(activePhone) === normalizePhoneKey(order.customerPhone);
                await onCheckCourierHistory(activePhone, isSamePhone ? order : undefined);
              } finally {
                setIsCheckingHistory(false);
              }
            };

            return (
              <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-indigo-800/40 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-400" />
                    কুরিয়ার হিস্ট্রি ও নাম্বার সার্চ
                  </span>
                  {historyEntry?.status === 'loaded' && successRate !== null && (
                    <span
                      className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                        successRate >= 70
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : successRate >= 40
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      }`}
                    >
                      সাকসেস: {successRate}% ({deliveredParcels}✓ {cancelledParcels}✕)
                    </span>
                  )}
                </div>

                {/* Search Input + Check Button */}
                <form onSubmit={handleSearchHistory} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      value={historySearchPhone}
                      onChange={(e) => setHistorySearchPhone(e.target.value)}
                      placeholder="ফোন নম্বর দিয়ে কুরিয়ার হিস্ট্রি সার্চ করুন..."
                      className="w-full bg-[#0e111a] border border-[#283147] focus:border-indigo-500 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoadingHist || !activePhone}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 shrink-0"
                  >
                    {isLoadingHist ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>{isLoadingHist ? 'চেক হচ্ছে...' : historyEntry?.status === 'loaded' ? 'রিফ্রেশ' : 'চেক / সার্চ'}</span>
                  </button>
                </form>

                {/* Checked Stats Summary (Synced with Orders Card & Steadfast Tab) */}
                {historyEntry?.status === 'loaded' ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="bg-[#10131e] rounded-lg p-2 border border-[#232a3d]">
                        <span className="text-[10px] text-gray-400 block">মোট</span>
                        <span className="text-xs font-mono font-bold text-white">{totalParcels}</span>
                      </div>
                      <div className="bg-[#10131e] rounded-lg p-2 border border-emerald-800/30">
                        <span className="text-[10px] text-gray-400 block">ডেলিভারড</span>
                        <span className="text-xs font-mono font-bold text-emerald-400">{deliveredParcels}</span>
                      </div>
                      <div className="bg-[#10131e] rounded-lg p-2 border border-rose-800/30">
                        <span className="text-[10px] text-gray-400 block">ক্যান্সেল</span>
                        <span className="text-xs font-mono font-bold text-rose-400">{cancelledParcels}</span>
                      </div>
                      <div className="bg-[#10131e] rounded-lg p-2 border border-indigo-800/30">
                        <span className="text-[10px] text-gray-400 block">রেট</span>
                        <span className="text-xs font-mono font-bold text-indigo-300">
                          {successRate !== null ? `${successRate}%` : '০%'}
                        </span>
                      </div>
                    </div>

                    {hData?.couriers && hData.couriers.length > 0 && (
                      <div className="space-y-1.5">
                        {hData.couriers.map((c, idx) => {
                          const cRate =
                            c.successRate !== undefined
                              ? Math.round(c.successRate)
                              : c.total > 0
                              ? Math.round((c.delivered / c.total) * 100)
                              : 0;
                          return (
                            <div
                              key={`${c.courier}-${idx}`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#10131e] border border-[#22293e] flex items-center justify-between text-[11px]"
                            >
                              <span className="font-semibold text-gray-200 capitalize">{c.courier}</span>
                              <div className="flex items-center gap-2 font-mono">
                                <span className="text-gray-400">মোট: {c.total}</span>
                                <span className="text-emerald-400">{c.delivered}✓</span>
                                <span className="text-rose-400">{c.cancelled}✕</span>
                                <span className="font-bold text-indigo-300">{cRate}%</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="text-[11px] text-gray-400 flex items-center justify-between pt-1 border-t border-[#202738]">
                      <span>এই নম্বরের অ্যাপ অর্ডার: {matchingOrders.length} টি</span>
                      <span className="font-mono text-gray-300">
                        ডেলি: <strong className="text-emerald-400">{localDelivered}</strong> • বাতিল:{' '}
                        <strong className="text-rose-400">{localCancelled}</strong>
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-gray-400 flex items-center justify-between">
                    <span>এই নম্বরের অ্যাপ অর্ডার: {matchingOrders.length} টি</span>
                    <span>উপরে “চেক / সার্চ” দিন — দুই জায়গায়ই সিঙ্ক হয়ে দেখাবে</span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Customer Card: View & Edit Customer Name, Phone, Address, Price */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-[#232b3e] space-y-3">
            <div className="flex items-center justify-between pb-1 border-b border-[#202738]/60">
              <span className="text-xs font-semibold text-gray-400 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-pink-400" />
                গ্রাহকের তথ্য ও মূল্য (Columns F, C, B, D)
              </span>
              {!isEditingCustomer ? (
                <button
                  type="button"
                  onClick={() => setIsEditingCustomer(true)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/10 hover:bg-pink-500/20 text-pink-400 text-xs font-semibold border border-pink-500/30 transition-all cursor-pointer"
                  title="নাম, ফোন, ঠিকানা ও মূল্য এডিট করুন"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>এডিট করুন</span>
                </button>
              ) : (
                <span className="text-[11px] text-pink-400 font-medium">তথ্য ও মূল্য সংশোধন মুড</span>
              )}
            </div>

            {isEditingCustomer ? (
              /* Customer & Price Edit Form */
              <form onSubmit={handleSaveCustomer} className="space-y-3 pt-1">
                {customerValidationError && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs animate-shake">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{customerValidationError}</span>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                    গ্রাহকের নাম (Column F):
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="গ্রাহকের নাম লিখুন"
                      className="w-full bg-[#0d1017] border border-[#263147] focus:border-pink-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                    মোবাইল নম্বর (Column C):
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full bg-[#0d1017] border border-[#263147] focus:border-pink-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none font-mono transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                    ঠিকানা (Column B):
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2.5" />
                    <textarea
                      rows={2}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="সম্পূর্ণ ঠিকানা লিখুন"
                      className="w-full bg-[#0d1017] border border-[#263147] focus:border-pink-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none resize-none transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                      মূল্য / COD (Col D):
                    </label>
                    <div className="relative">
                      <span className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2 font-bold text-xs">৳</span>
                      <input
                        type="number"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        placeholder="599"
                        min="0"
                        step="any"
                        className="w-full bg-[#0d1017] border border-[#263147] focus:border-pink-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none font-mono transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                      পরিমাণ (Col N):
                    </label>
                    <div className="relative">
                      <Package className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2" />
                      <input
                        type="number"
                        value={editQuantity}
                        onChange={(e) => setEditQuantity(Math.max(1, Number(e.target.value)))}
                        placeholder="1"
                        min="1"
                        className="w-full bg-[#0d1017] border border-[#263147] focus:border-pink-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none font-mono font-bold transition-colors"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={isSavingCustomer}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold shadow-md shadow-pink-900/50 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingCustomer ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>{isSavingCustomer ? 'আপডেট হচ্ছে...' : 'আপডেট করুন'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelCustomerEdit}
                    disabled={isSavingCustomer}
                    className="py-1.5 px-3 rounded-lg bg-[#1e2536] hover:bg-[#28324a] text-gray-300 text-xs font-medium transition-colors cursor-pointer"
                  >
                    বাতিল
                  </button>
                </div>
              </form>
            ) : (
              /* Normal Customer View */
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-gray-100 text-sm">
                      {order.customerName || 'গ্রাহকের নাম নেই'}
                      {courierInvoiceValue &&
                        !String(order.customerName || '')
                          .trim()
                          .toLowerCase()
                          .endsWith(`(${courierInvoiceValue.toLowerCase()})`) && (
                          <span className="text-cyan-300 font-mono ml-1.5 font-semibold">
                            ({courierInvoiceValue})
                          </span>
                        )}
                    </h4>
                    <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      <span>{order.customerAddress || 'ঢাকা'}</span>
                    </p>
                  </div>

                  <a
                    href={`tel:${order.customerPhone}`}
                    className="flex items-center gap-1.5 text-xs text-pink-400 hover:underline font-mono bg-pink-500/10 px-2.5 py-1.5 rounded-lg border border-pink-500/20 shrink-0 active:scale-95"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{order.customerPhone || 'ফোন নম্বর নেই'}</span>
                  </a>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-gray-400 font-medium">অর্ডারের মূল্য (Col D):</span>
                  <span className="font-mono font-bold text-emerald-400">
                    ৳{order.total || order.amount || 599}.00 BDT
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#202738] text-[11px] text-gray-400">
              <span className="flex items-center gap-1 font-mono">
                <Calendar className="w-3 h-3 text-gray-500" />
                তারিখ: {order.date || '08/09/26'}
              </span>
              {order.rowIndex && (
                <span className="text-gray-500 font-mono">
                  {pluginActive ? `WooCommerce অর্ডার: #${order.rowIndex}` : `গুগল শিট সারি: #${order.rowIndex}`}
                </span>
              )}
            </div>
          </div>

          {/* TRANSFERRED CONTROL 4: Order Status Changer (Column J) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-[#161a26] border border-[#232b3e] space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-gray-300">
                J: অর্ডার স্ট্যাটাস আপডেট করুন:
              </label>
              <span className="text-[11px] font-bold text-pink-400">
                বর্তমান: {order.status}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {ORDER_STATUS_LIST.map((st) => {
                const isActive = order.status.toLowerCase() === st.toLowerCase();
                return (
                  <button
                    key={st}
                    onClick={() => onUpdateStatus(order, st)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center justify-between ${
                      isActive
                        ? 'bg-pink-600 text-white border-pink-500 shadow-lg shadow-pink-600/30'
                        : 'bg-[#0f121b] text-gray-400 border-[#262f44] hover:bg-[#1c2234] hover:text-gray-200'
                    }`}
                  >
                    <span>{st}</span>
                    {isActive && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {order.notes && (
            <div className="p-3 bg-[#161a26] border border-[#232b3e] rounded-xl text-xs text-gray-300">
              <span className="text-gray-500 font-semibold block mb-1">নোট:</span>
              {order.notes}
            </div>
          )}
        </div>

        {/* Footer with Delete and Close */}
        <div className="p-3.5 sm:p-4 border-t border-[#1c2232] bg-[#0e111a] flex items-center justify-between gap-2.5 flex-wrap">
          {(onDeleteOrder || (onDeleteCourierData && hasCourierEntry)) && (
            <div className={confirmDelete ? 'w-full sm:w-auto flex-1' : ''}>
              {confirmDelete ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-[11px] text-amber-300 font-semibold shrink-0">
                    {onDeleteCourierData && hasCourierEntry ? 'কোনটি ডিলিট করবেন?' : 'অর্ডারটি ডিলিট করবেন?'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {onDeleteCourierData && hasCourierEntry && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteAction('courier_only')}
                        disabled={isDeletingCourierData || isDeletingOrder}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        title="শুধু কুরিয়ার ডাটা ডিলিট হবে, মূল অর্ডারটি থাকবে"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>শুধু কুরিয়ার ডাটা ডিলিট</span>
                      </button>
                    )}
                    {onDeleteOrder && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteAction('full_order')}
                        disabled={isDeletingCourierData || isDeletingOrder}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                        title="অর্ডার এবং কুরিয়ার ডাটা সহ সবকিছুই ডিলিট করুন"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>অর্ডার ডিলিট</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(false);
                        setPendingDeleteAction(null);
                      }}
                      disabled={isDeletingCourierData || isDeletingOrder}
                      className="px-2.5 py-1.5 rounded-xl bg-[#1d2334] text-gray-300 text-xs font-medium cursor-pointer"
                    >
                      না
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 border border-rose-900/40 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ডিলিট</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ml-auto px-4 py-2 rounded-xl bg-[#1d2334] text-gray-200 text-xs font-semibold hover:bg-[#283149] transition-colors cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>

      {/* Confirmation Alert Dialog (ওকে দিলে ডিলিট হবে) */}
      {pendingDeleteAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-fadeIn"
          onClick={() => {
            if (!isDeletingCourierData && !isDeletingOrder) setPendingDeleteAction(null);
          }}
        >
          <div
            className={`w-full max-w-sm rounded-2xl bg-[#151926] border p-5 shadow-2xl space-y-4 ${
              pendingDeleteAction === 'courier_only'
                ? 'border-amber-500/50'
                : 'border-rose-500/50'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  pendingDeleteAction === 'courier_only'
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h4 className="text-sm font-bold text-white">
                  {pendingDeleteAction === 'courier_only'
                    ? 'শুধু কুরিয়ার ডাটা ডিলিট করবেন?'
                    : 'সম্পূর্ণ অর্ডারটি ডিলিট করবেন?'}
                </h4>
                <p className="text-xs text-gray-300 leading-relaxed">
                  {pendingDeleteAction === 'courier_only'
                    ? `অর্ডার ${order.id.startsWith('#') ? order.id : `#${order.id}`} এর শুধু কুরিয়ার ডাটা (ট্র্যাকিং কোড ও কুরিয়ার এন্ট্রি তথ্য) ডিলিট হবে। মূল অর্ডারটি অ্যাপে থাকবে।`
                    : `সতর্কতা: অর্ডার ${order.id.startsWith('#') ? order.id : `#${order.id}`} ডিলিট করলে এর কুরিয়ার ডাটা ও অর্ডারসহ সবকিছুই ডিলিট হয়ে যাবে।`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeletingCourierData || isDeletingOrder}
                onClick={() => setPendingDeleteAction(null)}
                className="px-4 py-2 rounded-xl bg-[#1e2436] hover:bg-[#273047] text-gray-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={isDeletingCourierData || isDeletingOrder}
                onClick={() => {
                  if (pendingDeleteAction === 'courier_only') {
                    handleDeleteCourierOnly();
                  } else {
                    handleDelete();
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                  pendingDeleteAction === 'courier_only'
                    ? 'bg-amber-600 hover:bg-amber-500 shadow-md shadow-amber-900/40'
                    : 'bg-rose-600 hover:bg-rose-700 shadow-md shadow-rose-900/40'
                }`}
              >
                {(isDeletingCourierData || isDeletingOrder) && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>ওকে (ডিলিট করুন)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
