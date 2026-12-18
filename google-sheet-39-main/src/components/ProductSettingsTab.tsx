import React, { useState, useMemo, useRef } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  Package,
  ChevronDown,
  ChevronUp,
  Check,
  AlertTriangle,
  Save,
  Edit3,
  X,
  FileText,
} from 'lucide-react';
import { Order } from '../types';
import {
  CustomProductGroup,
  clearOrderProductOverride,
  extractDistinctOrderProducts,
  getManualAssignedOrdersForGroup,
  resolveOrderToProductGroup,
} from '../services/productConfig';

interface ProductSettingsTabProps {
  orders: Order[];
  productGroups: CustomProductGroup[];
  onSaveProductGroups: (groups: CustomProductGroup[]) => void;
  onSyncOrders: () => void;
  isSyncing: boolean;
  onResetManualOrder?: (order: Order) => void;
}

export const ProductSettingsTab: React.FC<ProductSettingsTabProps> = ({
  orders,
  productGroups,
  onSaveProductGroups,
  onResetManualOrder,
}) => {
  const [newProductName, setNewProductName] = useState('');
  const [newProductInvoice, setNewProductInvoice] = useState('');
  const [expandedPickerGroupId, setExpandedPickerGroupId] = useState<string | null>(null);
  const [expandedManualGroupId, setExpandedManualGroupId] = useState<string | null>(null);
  const [draftSubNames, setDraftSubNames] = useState<string[]>([]);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState<string>('');
  const [editingGroupInvoice, setEditingGroupInvoice] = useState<string>('');
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<CustomProductGroup | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2400);
  };

  // Distinct product names grouped by identical name from unassigned orders (excludes manually added/changed orders)
  const groupedOrderProducts = useMemo(() => {
    return extractDistinctOrderProducts(orders, productGroups);
  }, [orders, productGroups]);

  // Manually added / manually reassigned orders grouped per Main Product
  const manualOrdersByGroupId = useMemo(() => {
    const map: Record<string, Order[]> = {};
    productGroups.forEach((g) => {
      map[g.id] = getManualAssignedOrdersForGroup(orders, g, productGroups);
    });
    return map;
  }, [orders, productGroups]);

  // Find which Main Product already owns a sub-product name (strict 1-to-1 exclusivity)
  const getOwnerGroup = (orderProdName: string): CustomProductGroup | null => {
    const lower = orderProdName.trim().toLowerCase();
    for (const g of productGroups) {
      if (g.subNames.some((s) => s.trim().toLowerCase() === lower)) {
        return g;
      }
    }
    return null;
  };

  // Add a new custom Main Product
  const handleAddMainProduct = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newProductName.trim();
    const cleanInvoice = newProductInvoice.trim();
    if (!clean) {
      inputRef.current?.focus();
      return;
    }
    if (productGroups.some((g) => g.name.trim().toLowerCase() === clean.toLowerCase())) {
      showNotice('এই নামের প্রোডাক্ট ইতিমধ্যেই লিস্টে আছে');
      return;
    }

    const newId = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: CustomProductGroup[] = [
      ...productGroups,
      {
        id: newId,
        name: clean,
        invoice: cleanInvoice || undefined,
        subNames: [],
      },
    ];
    onSaveProductGroups(next);
    setNewProductName('');
    setNewProductInvoice('');
    setExpandedPickerGroupId(newId);
    setDraftSubNames([]);
    showNotice(`"${clean}" প্রোডাক্ট লিস্টে যুক্ত হয়েছে`);
  };

  // Start / Save / Cancel explicit edit of a Main Product name & invoice via Edit icon
  const handleStartEditName = (group: CustomProductGroup) => {
    setEditingGroupId(group.id);
    setEditingGroupName(group.name);
    setEditingGroupInvoice(group.invoice || '');
  };

  const handleSaveEditName = (groupId: string) => {
    const clean = editingGroupName.trim();
    const cleanInvoice = editingGroupInvoice.trim();
    if (!clean) {
      showNotice('প্রোডাক্টের নাম খালি রাখা যাবে না');
      return;
    }
    const duplicate = productGroups.some(
      (g) => g.id !== groupId && g.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      showNotice('এই নামের প্রোডাক্ট ইতিমধ্যেই আছে');
      return;
    }
    const next = productGroups.map((g) =>
      g.id === groupId
        ? { ...g, name: clean, invoice: cleanInvoice || undefined }
        : g
    );
    onSaveProductGroups(next);
    setEditingGroupId(null);
    setEditingGroupName('');
    setEditingGroupInvoice('');
    showNotice('প্রোডাক্ট ও ইনভয়েস আপডেট হয়েছে');
  };

  // Confirm delete a Main Product after warning dialog
  const handleConfirmDeleteGroup = () => {
    if (!pendingDeleteGroup) return;
    const deletedName = pendingDeleteGroup.name;
    const next = productGroups.filter((g) => g.id !== pendingDeleteGroup.id);
    onSaveProductGroups(next);
    if (expandedPickerGroupId === pendingDeleteGroup.id) {
      setExpandedPickerGroupId(null);
      setDraftSubNames([]);
    }
    if (editingGroupId === pendingDeleteGroup.id) {
      setEditingGroupId(null);
      setEditingGroupName('');
      setEditingGroupInvoice('');
    }
    setPendingDeleteGroup(null);
    showNotice(`"${deletedName}" প্রোডাক্টটি ডিলিট করা হয়েছে`);
  };

  // Open/Close sub-product picker and load draft selections for that group
  const handleTogglePicker = (group: CustomProductGroup) => {
    setExpandedManualGroupId(null);
    if (expandedPickerGroupId === group.id) {
      setExpandedPickerGroupId(null);
      setDraftSubNames([]);
    } else {
      setExpandedPickerGroupId(group.id);
      setDraftSubNames([...group.subNames]);
    }
  };

  // Open/Close Manually Added orders panel for a Main Product
  const handleToggleManualList = (group: CustomProductGroup) => {
    setExpandedPickerGroupId(null);
    setDraftSubNames([]);
    setExpandedManualGroupId((prev) => (prev === group.id ? null : group.id));
  };

  // Toggle a sub-product inside the local draft (only saved when user clicks সেভ করুন)
  const handleToggleDraftSub = (groupId: string, orderProdName: string) => {
    const clean = orderProdName.trim();
    const lower = clean.toLowerCase();
    const owner = getOwnerGroup(clean);

    if (owner && owner.id !== groupId) {
      showNotice(`"${clean}" ইতিমধ্যেই "${owner.name}"-এ ব্যবহার করা হয়েছে`);
      return;
    }

    setDraftSubNames((prev) => {
      const exists = prev.some((s) => s.trim().toLowerCase() === lower);
      if (exists) {
        return prev.filter((s) => s.trim().toLowerCase() !== lower);
      }
      return [...prev, clean];
    });
  };

  // Save draft sub-product selections to the Main Product
  const handleSavePickerSelections = (groupId: string) => {
    const next = productGroups.map((g) => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        subNames: draftSubNames,
      };
    });
    onSaveProductGroups(next);
    setExpandedPickerGroupId(null);
    setDraftSubNames([]);
    showNotice('সাব প্রোডাক্ট সেভ হয়েছে!');
  };

  // Count ALL orders (including cancelled) per Main Product + total connected vs remaining
  const { orderCountsByGroupId, totalConnectedOrders, remainingUnassignedOrders } = useMemo(() => {
    const counts: Record<string, number> = {};
    productGroups.forEach((g) => {
      counts[g.id] = 0;
    });
    let connected = 0;
    orders.forEach((o) => {
      const matched = resolveOrderToProductGroup(o, productGroups);
      if (matched) {
        counts[matched.id] = (counts[matched.id] || 0) + 1;
        connected++;
      }
    });
    return {
      orderCountsByGroupId: counts,
      totalConnectedOrders: connected,
      remainingUnassignedOrders: Math.max(0, orders.length - connected),
    };
  }, [orders, productGroups]);

  return (
    <div className="space-y-4 animate-fadeIn max-w-4xl">
      {statusNotice && (
        <div className="p-2.5 px-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      <div className="bg-[#12151f] border border-[#1e2436] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 flex-wrap">
              <Package className="w-4 h-4 text-pink-400" />
              <span>আমার প্রোডাক্ট লিস্ট ({productGroups.length} টি)</span>
              <span className="text-[11px] font-mono bg-[#181e2d] border border-[#28324d] text-gray-300 px-2 py-0.5 rounded-md">
                মোট অর্ডার: {orders.length} • যুক্ত: {totalConnectedOrders}
                {remainingUnassignedOrders > 0 ? ` • No Sellect: ${remainingUnassignedOrders}` : ''}
              </span>
            </h3>
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/40 text-pink-300 text-xs font-bold cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন প্রোডাক্ট যোগ</span>
          </button>
        </div>

        {/* Add New Main Product Input + Invoice Input + Plus Button */}
        <form onSubmit={handleAddMainProduct} className="flex flex-col sm:flex-row gap-2">
          <input
            ref={inputRef}
            type="text"
            value={newProductName}
            onChange={(e) => setNewProductName(e.target.value)}
            placeholder="আপনার প্রোডাক্টের নাম লিখুন (যেমন: Rose 599)..."
            className="flex-1 bg-[#0c0e16] border border-[#262f44] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-pink-500"
          />
          <input
            type="text"
            value={newProductInvoice}
            onChange={(e) => setNewProductInvoice(e.target.value)}
            placeholder="ইনভয়েস (যেমন: ROSE-599)..."
            className="sm:w-52 bg-[#0c0e16] border border-[#262f44] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-cyan-200 placeholder-gray-500 focus:outline-none focus:border-cyan-500 font-mono"
          />
          <button
            type="submit"
            disabled={!newProductName.trim()}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>যোগ করুন</span>
          </button>
        </form>

        {/* Main Product Cards */}
        {productGroups.length === 0 ? (
          <div className="py-10 text-center bg-[#0c0e16] rounded-xl border border-dashed border-[#273047]">
            <Package className="w-8 h-8 text-gray-600 mx-auto mb-2" />
            <p className="text-xs sm:text-sm text-gray-300 font-semibold">
              এখনো কোনো প্রোডাক্ট যোগ করা হয়নি
            </p>
            <p className="text-[11px] text-gray-500 mt-1">
              উপরের ঘরে আপনার প্রোডাক্টের নাম লিখে + যোগ করুন বাটনে ক্লিক করুন
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {productGroups.map((group, idx) => {
              const matchedOrders = orderCountsByGroupId[group.id] || 0;
              const manualList = manualOrdersByGroupId[group.id] || [];
              const isPickerOpen = expandedPickerGroupId === group.id;
              const isManualOpen = expandedManualGroupId === group.id;
              const isEditingThis = editingGroupId === group.id;

              return (
                <div
                  key={group.id}
                  className="p-2.5 sm:p-3.5 rounded-xl bg-[#0e111a] border border-[#232a3d] space-y-2.5"
                >
                  {/* Main Product Row (1-line on mobile when read-only) */}
                  <div
                    className={`flex gap-1.5 sm:gap-2 ${
                      isEditingThis
                        ? 'items-start sm:items-center flex-wrap'
                        : 'items-center flex-nowrap'
                    }`}
                  >
                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-pink-500/15 text-pink-300 border border-pink-500/30 font-mono text-[10px] sm:text-[11px] font-bold shrink-0">
                      #{idx + 1}
                    </span>

                    {isEditingThis ? (
                      <div className="flex-1 min-w-[220px] flex flex-col sm:flex-row sm:items-center gap-1.5">
                        <input
                          type="text"
                          value={editingGroupName}
                          onChange={(e) => setEditingGroupName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEditName(group.id);
                            } else if (e.key === 'Escape') {
                              setEditingGroupId(null);
                              setEditingGroupName('');
                              setEditingGroupInvoice('');
                            }
                          }}
                          placeholder="প্রোডাক্টের নাম"
                          autoFocus
                          className="flex-1 min-w-0 bg-[#141825] border border-pink-500/60 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-bold text-white focus:outline-none"
                        />
                        <input
                          type="text"
                          value={editingGroupInvoice}
                          onChange={(e) => setEditingGroupInvoice(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEditName(group.id);
                            } else if (e.key === 'Escape') {
                              setEditingGroupId(null);
                              setEditingGroupName('');
                              setEditingGroupInvoice('');
                            }
                          }}
                          placeholder="ইনভয়েস (যেমন: ROSE-599)"
                          className="sm:w-44 bg-[#141825] border border-cyan-500/60 rounded-lg px-2.5 py-1.5 text-xs font-mono text-cyan-200 placeholder-gray-500 focus:outline-none"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSaveEditName(group.id)}
                            className="p-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 cursor-pointer shrink-0"
                            title="নাম ও ইনভয়েস সেভ করুন"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroupId(null);
                              setEditingGroupName('');
                              setEditingGroupInvoice('');
                            }}
                            className="p-1.5 rounded-lg bg-[#181e2d] hover:bg-[#222a3f] text-gray-300 cursor-pointer shrink-0"
                            title="বাতিল"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 min-w-0 flex items-center gap-1 sm:gap-2 flex-nowrap overflow-hidden">
                        <span
                          className="text-xs sm:text-sm font-bold text-white truncate select-none min-w-0"
                          title={group.name}
                        >
                          {group.name}
                        </span>
                        {group.invoice ? (
                          <span
                            className="inline-flex items-center gap-0.5 sm:gap-1 text-[10px] sm:text-[11px] font-mono font-semibold px-1.5 sm:px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/35 shrink-0 max-w-[85px] sm:max-w-none truncate"
                            title={`কুরিয়ারে পাঠানোর ইনভয়েস: ${group.invoice}`}
                          >
                            <FileText className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                            <span className="truncate">{group.invoice}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEditName(group)}
                            className="inline-flex items-center gap-0.5 sm:gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#161b2a] hover:bg-[#1f263b] text-gray-400 hover:text-cyan-300 border border-[#232a3d] cursor-pointer shrink-0 whitespace-nowrap"
                            title="ইনভয়েস যোগ করতে ক্লিক করুন"
                          >
                            <FileText className="w-2.5 h-2.5 shrink-0" />
                            <span>+ ইনভয়েস</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-1 sm:gap-1.5 ml-auto shrink-0">
                      <span
                        className={`text-[10px] sm:text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 px-1.5 sm:px-2 py-0.5 rounded-md ${
                          group.subNames.length > 0 || manualList.length > 0 || matchedOrders > 0
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-[#161b2a] text-gray-400 border border-[#232a3d]'
                        }`}
                      >
                        {matchedOrders} অর্ডার
                      </span>

                      {!isEditingThis && (
                        <button
                          type="button"
                          onClick={() => handleStartEditName(group)}
                          className="p-1 sm:p-1.5 rounded-lg text-gray-400 hover:text-pink-300 hover:bg-pink-500/10 transition-colors cursor-pointer shrink-0"
                          title="প্রোডাক্টের নাম ও ইনভয়েস এডিট করুন"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPendingDeleteGroup(group)}
                        className="p-1 sm:p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                        title="প্রোডাক্ট মুছুন"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Sub-Product Picker + Manually Added Orders Part */}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTogglePicker(group)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161b2a] hover:bg-[#1e2539] border border-[#2a334d] text-xs font-semibold text-gray-200 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-pink-400" />
                        <span>সাব প্রোডাক্ট সিলেক্ট করুন</span>
                        {group.subNames.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-mono">
                            {group.subNames.length}
                          </span>
                        )}
                        {isPickerOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleManualList(group)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          manualList.length > 0
                            ? 'bg-emerald-500/12 hover:bg-emerald-500/20 border-emerald-500/35 text-emerald-200'
                            : 'bg-[#121622] hover:bg-[#1a2032] border-[#252d44] text-gray-300'
                        }`}
                        title="নতুন অর্ডার বা অর্ডার ট্যাব থেকে পরিবর্তন করে যুক্ত হওয়া অর্ডারগুলো"
                      >
                        <span>ম্যানুয়ালি অ্যাড</span>
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                            manualList.length > 0
                              ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                              : 'bg-[#181e2d] text-gray-400 border border-[#28324d]'
                          }`}
                        >
                          {manualList.length}টি
                        </span>
                        {isManualOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                        )}
                      </button>
                    </div>

                    {isManualOpen && (
                      <div className="mt-2 rounded-xl bg-[#090b12] border border-emerald-500/30 overflow-hidden">
                        <div className="px-3 py-2 bg-emerald-950/20 border-b border-emerald-500/20 flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold text-emerald-300">
                            ম্যানুয়ালি অ্যাড ও পরিবর্তনকৃত অর্ডার ({manualList.length} টি)
                          </span>
                          <span className="text-[10px] text-emerald-200/70">
                            নতুন অর্ডার বা অর্ডার ট্যাব থেকে এই প্রোডাক্টে আনলে অটো এখানে যুক্ত হয় (আলাদা সাব লাগবে না)
                          </span>
                        </div>
                        <div className="p-2.5 space-y-1.5 max-h-56 overflow-y-auto">
                          {manualList.length === 0 ? (
                            <p className="text-[11px] text-gray-400 py-3 text-center">
                              এই প্রোডাক্টে এখনো কোনো ম্যানুয়ালি অ্যাড বা পরিবর্তনকৃত অর্ডার নেই।
                            </p>
                          ) : (
                            manualList.map((mo) => (
                              <div
                                key={`${mo.pluginSiteId || 'main'}::${mo.id}::${mo.rowIndex || ''}`}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#121622] border border-[#22293d] text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono font-bold text-pink-300">#{mo.id}</span>
                                    <span className="text-white font-medium truncate">
                                      {mo.customerName || 'গ্রাহক'}
                                    </span>
                                    <span className="text-[10px] font-mono text-gray-400">
                                      ({Number(mo.quantity) || 1} Qty)
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-gray-400 truncate mt-0.5">
                                    {mo.product || group.name} • {mo.status || 'Complete'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onResetManualOrder) {
                                      onResetManualOrder(mo);
                                    } else {
                                      clearOrderProductOverride(mo);
                                    }
                                    showNotice(`অর্ডার #${mo.id} অটো তালিকায় ফেরানো হয়েছে`);
                                  }}
                                  className="px-2 py-1 rounded-md bg-[#181e2d] hover:bg-amber-500/20 border border-[#2a334d] hover:border-amber-500/40 text-[10px] text-gray-300 hover:text-amber-300 cursor-pointer shrink-0"
                                  title="ম্যানুয়াল সংযোগ সরিয়ে অটো-তে নিন"
                                >
                                  সরান
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {isPickerOpen && (() => {
                      const availableSubProducts = groupedOrderProducts.filter((item) => {
                        const owner = getOwnerGroup(item.name);
                        return !owner || owner.id === group.id;
                      });

                      return (
                        <div className="mt-2 rounded-xl bg-[#090b12] border border-[#252d44] overflow-hidden">
                          <div className="p-2.5 space-y-1.5 max-h-60 overflow-y-auto">
                            {groupedOrderProducts.length === 0 ? (
                              <p className="text-[11px] text-gray-400 py-3 text-center">
                                অর্ডারে এখনো কোনো প্রোডাক্টের নাম পাওয়া যায়নি।
                              </p>
                            ) : availableSubProducts.length === 0 ? (
                              <p className="text-[11px] text-gray-400 py-3 text-center">
                                অবশিষ্ট কোনো সাব প্রোডাক্ট নেই (সবগুলো ইতিমধ্যেই অন্য প্রোডাক্টে যুক্ত হয়েছে)।
                              </p>
                            ) : (
                              availableSubProducts.map((item) => {
                                const lower = item.name.trim().toLowerCase();
                                const isCheckedInDraft = draftSubNames.some(
                                  (s) => s.trim().toLowerCase() === lower
                                );

                                return (
                                  <button
                                    key={item.name}
                                    type="button"
                                    onClick={() => handleToggleDraftSub(group.id, item.name)}
                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                                      isCheckedInDraft
                                        ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-200'
                                        : 'bg-[#121622] hover:bg-[#191f30] border border-[#22293d] text-gray-200'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                          isCheckedInDraft
                                            ? 'bg-emerald-500 border-emerald-400 text-white'
                                            : 'border-gray-600'
                                        }`}
                                      >
                                        {isCheckedInDraft ? <Check className="w-3 h-3" /> : null}
                                      </span>
                                      <span className="truncate font-medium">{item.name}</span>
                                    </div>
                                    <span className="text-[10px] font-mono text-gray-400 bg-[#0d1018] px-1.5 py-0.5 rounded shrink-0">
                                      {item.count}টি
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </div>

                        {/* Save & Cancel Bar */}
                        <div className="px-3 py-2 bg-[#0d1019] border-t border-[#1e2436] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-gray-400">
                            সিলেক্ট করা হয়েছে: <strong className="text-white">{draftSubNames.length} টি</strong>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedPickerGroupId(null);
                                setDraftSubNames([]);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#181e2d] hover:bg-[#222a3f] text-gray-300 text-xs font-semibold cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSavePickerSelections(group.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold cursor-pointer shadow-sm"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>সেভ করুন</span>
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Auto No Sellect Summary for Unconnected Order Products */}
        {(() => {
          const unassignedSubProducts = groupedOrderProducts.filter(
            (item) => !getOwnerGroup(item.name)
          );
          if (remainingUnassignedOrders === 0 && unassignedSubProducts.length === 0) return null;
          return (
            <div className="p-3 rounded-xl bg-amber-950/15 border border-amber-500/25 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 font-mono text-[11px]">
                    No Sellect
                  </span>
                  <span>অসংযুক্ত অর্ডার ({remainingUnassignedOrders} টি)</span>
                </span>
                <span className="text-[11px] text-amber-200/75">
                  কোনো প্রোডাক্টের সাথে যুক্ত না করা পর্যন্ত অটোমেটিক্যালি No Sellect হিসেবে থাকবে
                </span>
              </div>
              {unassignedSubProducts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {unassignedSubProducts.map((item) => (
                    <span
                      key={item.name}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#121622] border border-amber-500/25 text-[11px] text-gray-300"
                    >
                      <span className="truncate max-w-[180px]">{item.name}</span>
                      <span className="text-[10px] font-mono text-amber-300">({item.count})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Delete Warning Confirmation Modal */}
      {pendingDeleteGroup && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#12151f] border border-rose-500/40 rounded-2xl p-5 shadow-2xl space-y-4 animate-fadeIn">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-white">
                  প্রোডাক্ট ডিলিট সতর্কবার্তা
                </h4>
                <p className="text-xs text-gray-300 leading-relaxed">
                  আপনি কি নিশ্চিত যে <strong className="text-rose-300">"{pendingDeleteGroup.name}"</strong> প্রোডাক্টটি ডিলিট করতে চান? ডিলিট করলে এর সাথে যুক্ত সাব প্রোডাক্ট ও অর্ডার কাউন্ট মুছে যাবে।
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteGroup(null)}
                className="px-4 py-2 rounded-xl bg-[#1a2030] hover:bg-[#232b40] border border-[#2c3650] text-gray-200 text-xs font-semibold cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteGroup}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-bold cursor-pointer shadow-md"
              >
                ওকে, ডিলিট করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
