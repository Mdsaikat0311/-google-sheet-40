import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Package,
  Boxes,
  Settings,
  LayoutDashboard,
  Plus,
} from 'lucide-react';
import { Order, OrderStatus, Product, StockMovementLog, Sheet3ProductEntry } from '../types';
import {
  fetchListSheetProductNames,
  fetchSheet3DirectStockCells,
  Sheet3DirectStockBox,
  Sheet3StockItem,
} from '../services/sheets';
import {
  CustomProductGroup,
  getCustomProductGroups,
  resolveOrderToProductGroup,
  saveCustomProductGroups,
} from '../services/productConfig';
import { StockManagerHome } from './StockManagerHome';
import { OrderCalendar } from './OrderCalendar';
import { ProductSettingsTab } from './ProductSettingsTab';
import { CalendarDaySnapshot } from '../services/firestoreBackup';

interface DashboardHomeProps {
  orders: Order[];
  onNavigateToOrders: () => void;
  onOpenNewOrder: () => void;
  onSyncSheet: () => void;
  isSyncing: boolean;
  onSelectOrder: (order: Order) => void;
  onUpdateOrderStatus: (order: Order, newStatus: OrderStatus) => void;
  // Stock management & Cancel Return Approval
  products: Product[];
  onUpdateProductStock: (productId: string, newStock: number, reason?: StockMovementLog['reason'], orderId?: string) => void;
  onApproveCancelReturn: (order: Order, restock: boolean) => void;
  stockLogs: StockMovementLog[];
  onAddProduct?: (newProduct: Omit<Product, 'rowIndex'>) => void;
  sheet3Entries?: Sheet3ProductEntry[];
  sheet3StockItems?: Sheet3StockItem[];
  onUpdateSheet3Entry?: (entry: Sheet3ProductEntry) => Promise<void> | void;
  onAddSheet3Entry?: (entry: Omit<Sheet3ProductEntry, 'rowIndex' | 'id'>) => Promise<void> | void;
  onRefreshSheet3?: () => void;
  isRefreshingSheet3?: boolean;
  // Dynamic Realtime Product Names & Custom Product Groups
  spreadsheetId?: string;
  accessToken?: string | null;
  listProductNames?: string[];
  productGroups?: CustomProductGroup[];
  onSaveProductGroups?: (groups: CustomProductGroup[]) => void;
  onResetManualOrder?: (order: Order) => void;
  backedUpCalendarDays?: Record<string, CalendarDaySnapshot>;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  orders,
  onOpenNewOrder,
  onSyncSheet,
  isSyncing,
  onSelectOrder,
  products,
  backedUpCalendarDays,
  onUpdateProductStock,
  onApproveCancelReturn,
  stockLogs,
  onAddProduct,
  sheet3Entries,
  sheet3StockItems,
  onUpdateSheet3Entry,
  onAddSheet3Entry,
  onRefreshSheet3,
  isRefreshingSheet3,
  spreadsheetId,
  accessToken,
  listProductNames,
  productGroups,
  onSaveProductGroups,
  onResetManualOrder,
}) => {
  const [homeSubTab, setHomeSubTab] = useState<'dashboard' | 'settings'>('dashboard');
  const [localGroups, setLocalGroups] = useState<CustomProductGroup[]>(() => getCustomProductGroups());

  const activeGroups = useMemo(() => {
    return productGroups !== undefined ? productGroups : localGroups;
  }, [productGroups, localGroups]);

  const handleSaveGroups = useCallback(
    (next: CustomProductGroup[]) => {
      if (onSaveProductGroups) {
        onSaveProductGroups(next);
      } else {
        const saved = saveCustomProductGroups(next);
        setLocalGroups(saved);
      }
    },
    [onSaveProductGroups]
  );

  // Dynamic product names strictly from user's custom product groups
  const [dynamicProductNames, setDynamicProductNames] = useState<string[]>(() => {
    return getCustomProductGroups().map((g) => g.name);
  });
  const [isLoadingListNames, setIsLoadingListNames] = useState<boolean>(false);

  // Real-time stock strictly read from Sheet 3 cells A3, B3, C3, D3, E3, F3
  const [sheet3StockBoxes, setSheet3StockBoxes] = useState<Sheet3DirectStockBox[]>(() => {
    try {
      const saved = localStorage.getItem('sheet3_direct_stock_boxes');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 6) return parsed;
      }
    } catch (e) {}
    return [
      { colLetter: 'A', cell: 'A3', name: 'Rose 599tk', stock: 179 },
      { colLetter: 'B', cell: 'B3', name: 'Watch 599tk', stock: 54 },
      { colLetter: 'C', cell: 'C3', name: 'Cutting Dispancer', stock: 17 },
      { colLetter: 'D', cell: 'D3', name: 'Porbash Rose 990tk', stock: 142 },
      { colLetter: 'E', cell: 'E3', name: 'Porbash Rose 1350tk', stock: 0 },
      { colLetter: 'F', cell: 'F3', name: 'Doll and toys', stock: 77 },
    ];
  });
  const [isLoadingStockBoxes, setIsLoadingStockBoxes] = useState<boolean>(false);

  // Directly fetch Sheet 3 cells A3..F3 from Google Sheets
  const loadDirectStock = useCallback(async () => {
    setIsLoadingStockBoxes(true);
    try {
      const boxes = await fetchSheet3DirectStockCells(spreadsheetId);
      if (boxes && boxes.length === 6) {
        setSheet3StockBoxes(boxes);
        try {
          localStorage.setItem('sheet3_direct_stock_boxes', JSON.stringify(boxes));
        } catch (e) {}
      }
    } catch (err) {
      console.warn('Failed to load Sheet 3 direct stock cells:', err);
    } finally {
      setIsLoadingStockBoxes(false);
    }
  }, [spreadsheetId]);

  useEffect(() => {
    loadDirectStock();
  }, [loadDirectStock]);

  useEffect(() => {
    if (!isSyncing) {
      loadDirectStock();
    }
  }, [isSyncing, loadDirectStock]);

  // Sync if parent passes updated sheet3StockItems
  useEffect(() => {
    if (sheet3StockItems && sheet3StockItems.length >= 6) {
      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
      const mapped = letters.map((letter) => {
        const found = sheet3StockItems.find(
          (i) => (i.colLetter || '').toUpperCase() === letter || (i.cell || '').toUpperCase() === `${letter}3`
        );
        return {
          colLetter: letter,
          cell: `${letter}3`,
          name: found?.productName || '',
          stock: found?.quantity !== undefined ? found.quantity : 0,
        };
      });
      if (mapped.every((m) => m.name)) {
        setSheet3StockBoxes(mapped);
        try {
          localStorage.setItem('sheet3_direct_stock_boxes', JSON.stringify(mapped));
        } catch (e) {}
      }
    }
  }, [sheet3StockItems]);

  // Sync state when parent provides updated productGroups
  useEffect(() => {
    setDynamicProductNames(activeGroups.map((g) => g.name));
  }, [activeGroups]);

  // Fetch real-time names directly from 'List' sheet Column B (never overwrites user's custom groups)
  const loadListNames = useCallback(async () => {
    if (localStorage.getItem('aibd_custom_product_groups') !== null) {
      return;
    }
    setIsLoadingListNames(true);
    try {
      await fetchListSheetProductNames(spreadsheetId, accessToken);
    } catch (err) {
      console.warn('Failed to load List product names:', err);
    } finally {
      setIsLoadingListNames(false);
    }
  }, [spreadsheetId, accessToken]);

  // Initial load and sync on mount / spreadsheet change
  useEffect(() => {
    loadListNames();
  }, [loadListNames]);

  // When global sync occurs, also refresh the List sheet names
  useEffect(() => {
    if (!isSyncing) {
      loadListNames();
    }
  }, [isSyncing, loadListNames]);

  // Auto-refresh when user switches back to this browser tab (e.g. after editing Google Sheets)
  useEffect(() => {
    const handleFocus = () => {
      loadListNames();
      loadDirectStock();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadListNames, loadDirectStock]);

  // Periodic background refresh every 20 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      loadListNames();
      loadDirectStock();
    }, 20000);
    return () => clearInterval(timer);
  }, [loadListNames, loadDirectStock]);

  // Product cards: strictly render user's custom Main Products and count orders only from connected sub-products
  const displayProductCards = useMemo(() => {
    const countsById: Record<string, number> = {};
    activeGroups.forEach((g) => {
      countsById[g.id] = 0;
    });
    orders.forEach((o) => {
      const matched = resolveOrderToProductGroup(o, activeGroups);
      if (matched) {
        countsById[matched.id] = (countsById[matched.id] || 0) + 1;
      }
    });

    return activeGroups.map((group, idx) => {
      const subCount = group.subNames?.length || 0;
      const orderCount = countsById[group.id] || 0;

      return {
        id: group.id,
        name: group.name,
        cell: `#${idx + 1}`,
        stock: orderCount,
        subCount,
      };
    });
  }, [activeGroups, orders]);

  /**
   * Links each product name from List Sheet Column B to corresponding Sheet 3 stock cell (A3..F3)
   */
  const getStockForListName = useCallback(
    (name: string, index: number): { cell: string; stock: number } => {
      if (!name) return { cell: 'A3', stock: 0 };
      const norm = name.toLowerCase().replace(/[^a-z0-9]/g, '');

      // 1. Try keyword matching against Sheet 3 cell labels
      const match = sheet3StockBoxes.find((c) => {
        const cNorm = (c.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!cNorm) return false;
        if (cNorm === norm || cNorm.includes(norm) || norm.includes(cNorm)) return true;
        if (norm.includes('rose') && norm.includes('599') && cNorm.includes('599')) return true;
        if (norm.includes('watch') && cNorm.includes('watch')) return true;
        if ((norm.includes('doll') || norm.includes('toy')) && (cNorm.includes('doll') || cNorm.includes('toy'))) return true;
        if ((norm.includes('cutting') || norm.includes('disp')) && (cNorm.includes('cutt') || cNorm.includes('disp'))) return true;
        if (norm.includes('990') && cNorm.includes('990')) return true;
        if (norm.includes('1350') && cNorm.includes('1350')) return true;
        return false;
      });

      if (match) {
        return { cell: match.cell, stock: match.stock };
      }

      // 2. Default 1-to-1 List Sheet Row mapping to Sheet 3 cells:
      // Row 1 (Product 1) -> A3
      // Row 2 (Product 2) -> B3
      // Row 3 (Product 3) -> F3 (Doll and toys)
      // Row 4 (Product 4) -> C3 (Cutting Dispancer)
      // Row 5 (Product 5) -> D3 (Porbash Rose 990tk)
      // Row 6 (Product 6) -> E3 (Porbash Rose 1350tk)
      const fallbackCellMap = ['A3', 'B3', 'F3', 'C3', 'D3', 'E3'];
      const targetCell = fallbackCellMap[index] || 'A3';
      const byCell = sheet3StockBoxes.find((c) => c.cell === targetCell);
      return {
        cell: targetCell,
        stock: byCell !== undefined ? byCell.stock : 0,
      };
    },
    [sheet3StockBoxes]
  );

  return (
    <div className="space-y-4 sm:space-y-6 animate-fadeIn pb-20 sm:pb-12">
      {/* Top Header with Dashboard / Product Settings Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-3xl font-bold text-white tracking-tight">
            মাই ব্যবসা ড্যাশবোর্ড
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-0.5">
            আজকের ব্যবসার সামগ্রিক বিক্রয়, পণ্য স্টক ও অর্ডার পরিসংখ্যান
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center bg-[#12151f] border border-[#242b3d] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setHomeSubTab('dashboard')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                homeSubTab === 'dashboard'
                  ? 'bg-pink-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>ড্যাশবোর্ড</span>
            </button>
            <button
              type="button"
              onClick={() => setHomeSubTab('settings')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                homeSubTab === 'settings'
                  ? 'bg-pink-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>প্রোডাক্ট সেটিংস</span>
            </button>
          </div>
        </div>
      </div>

      {homeSubTab === 'settings' ? (
        <ProductSettingsTab
          orders={orders}
          productGroups={activeGroups}
          onSaveProductGroups={handleSaveGroups}
          onSyncOrders={onSyncSheet}
          isSyncing={isSyncing}
          onResetManualOrder={onResetManualOrder}
        />
      ) : (
        <>
          {/* Product Cards Header */}
          <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
            <div className="flex items-center gap-2">
              <Boxes className="w-4 h-4 text-pink-400" />
              <span className="text-xs sm:text-sm font-bold text-white">
                আমার প্রোডাক্ট লিস্ট ({displayProductCards.length} টি প্রোডাক্ট)
              </span>
            </div>
          </div>

          {/* Dynamic Product Cards */}
          {displayProductCards.length === 0 ? (
            <div className="bg-[#12151f] border border-dashed border-[#273047] rounded-2xl p-6 text-center space-y-2">
              <p className="text-xs sm:text-sm text-gray-300 font-semibold">
                এখনো কোনো প্রোডাক্ট যোগ করা হয়নি
              </p>
              <button
                type="button"
                onClick={() => setHomeSubTab('settings')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>প্রোডাক্ট ও সাব প্রোডাক্ট যোগ করুন</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
              {displayProductCards.map((card, idx) => {
                const hasSub = card.subCount > 0;
                const hasOrders = card.stock > 0;
                const isActive = hasSub || hasOrders;

                return (
                  <div
                    key={`dash-card-${card.id}-${idx}-${card.name}`}
                    className={`bg-[#12151f] border rounded-2xl p-3 sm:p-3.5 relative overflow-hidden group transition-all flex flex-col justify-between ${
                      isActive
                        ? 'border-[#1e2436] hover:border-pink-500/40'
                        : 'border-[#1e2436]/80 hover:border-pink-500/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <span
                          className="text-xs font-bold text-white tracking-tight line-clamp-1 group-hover:text-pink-300 transition-colors flex-1"
                          title={card.name}
                        >
                          {card.name}
                        </span>
                        <div className="w-6 h-6 rounded-lg bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400 shrink-0">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                      </div>

                      <div className="mt-2 text-center sm:text-left">
                        <div className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-baseline justify-center sm:justify-start gap-1">
                          <span className={card.stock > 0 ? 'text-pink-500' : 'text-gray-500'}>
                            {card.stock}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-gray-300">অর্ডার</span>
                        </div>

                        <div className="flex items-center justify-center sm:justify-between mt-1 gap-1 flex-wrap sm:flex-nowrap">
                          <p
                            className={`text-[10px] font-semibold flex items-center justify-center gap-1 ${
                              isActive ? 'text-emerald-400' : 'text-gray-400'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            <span>
                              {hasSub
                                ? `${card.subCount}টি সাব যুক্ত`
                                : hasOrders
                                ? 'ম্যানুয়াল অর্ডার'
                                : 'সাব ছাড়াও সক্রিয়'}
                            </span>
                          </p>
                          <span className="text-[9px] font-mono text-pink-400 font-bold bg-pink-500/10 px-1.5 py-0.5 rounded border border-pink-500/20">
                            {card.cell}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="absolute -right-6 -bottom-6 w-16 h-16 bg-pink-500/5 rounded-full blur-xl pointer-events-none" />
                  </div>
                );
              })}
            </div>
          )}

          {/* All Product Order Calendar */}
          <OrderCalendar
            orders={orders}
            onSelectOrder={onSelectOrder}
            listProductNames={dynamicProductNames}
            productGroups={activeGroups}
            backedUpCalendarDays={backedUpCalendarDays}
          />

          {/* Stock Management & Cancel/Return Approval Section */}
          <div className="pt-2">
            <StockManagerHome
              products={products}
              orders={orders}
              onUpdateProductStock={onUpdateProductStock}
              onApproveCancelReturn={onApproveCancelReturn}
              stockLogs={stockLogs}
              onAddProduct={onAddProduct}
              sheet3Entries={sheet3Entries}
              onUpdateSheet3Entry={onUpdateSheet3Entry}
              onAddSheet3Entry={onAddSheet3Entry}
              onRefreshSheet3={onRefreshSheet3}
              isRefreshingSheet3={isRefreshingSheet3}
              listProductNames={dynamicProductNames}
              productGroups={activeGroups}
            />
          </div>
        </>
      )}
    </div>
  );
};
