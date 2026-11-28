"use client"

import * as React from "react"
import {
    Store,
    Wifi,
    ShoppingBag,
    Receipt,
    Send,
    Plus,
    Trash2,
    RotateCcw,
    RefreshCw,
    Users,
    CheckCircle2,
    Save,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { CampusPosTerminal } from "@/components/banking/school-manager/CampusPosTerminal"
import { SchoolPersonaBar } from "@/components/banking/school-manager/SchoolPersonaBar"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { toast } from "sonner"

type VendorTab = "pos" | "catalog" | "sales" | "settlements"

export function CampusVendorPortal() {
    const [loading, setLoading] = React.useState(true)
    const [data, setData] = React.useState<any>(null)
    const [tab, setTab] = React.useState<VendorTab>("pos")
    const [selectedShopId, setSelectedShopId] = React.useState<string>("")
    const [busy, setBusy] = React.useState<string | null>(null)

    // Catalog editing state
    const [catalogDraft, setCatalogDraft] = React.useState<any[]>([])
    const [newItem, setNewItem] = React.useState({ name: "", priceNaira: "500", sku: "", emoji: "🍱" })

    // Payout & cashier modals
    const [showPayoutModal, setShowPayoutModal] = React.useState(false)
    const [payoutForm, setPayoutForm] = React.useState({
        amountNaira: "10000",
        destinationBank: "GTBank",
        destinationAccount: "0128394810",
        destinationName: "",
    })
    const [showCashierModal, setShowCashierModal] = React.useState(false)
    const [cashierForm, setCashierForm] = React.useState({ displayName: "", email: "", phone: "" })

    const loadVendor = React.useCallback(async (overrideShopId?: string) => {
        setLoading(true)
        try {
            const sid = overrideShopId !== undefined ? overrideShopId : selectedShopId
            const url = sid ? `/api/schools/vendor?shop_id=${encodeURIComponent(sid)}` : "/api/schools/vendor"
            const res = await fetch(url, { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Unable to load Campus Shop Portal")
            setData(json)
            if (json.shop?.id) {
                setSelectedShopId(String(json.shop.id))
                setCatalogDraft(Array.isArray(json.shop.catalog) ? json.shop.catalog : [])
                setPayoutForm((p) => (p.destinationName ? p : { ...p, destinationName: json.shop.operator_name || json.shop.name }))
            }
            if (json.isCashierOnly && tab !== "pos" && tab !== "sales") {
                setTab("pos")
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setLoading(false)
        }
    }, [selectedShopId])

    React.useEffect(() => {
        loadVendor()
    }, [loadVendor])

    const shop = data?.shop
    const shops: any[] = data?.shops || []
    const summary = data?.summary || {}
    const sales: any[] = data?.sales || []
    const payouts: any[] = data?.payouts || []
    const staff: any[] = data?.staff || []
    const isCashierOnly = Boolean(data?.isCashierOnly)

    const handleSaveCatalog = async (nextCatalog: any[]) => {
        if (!shop) return
        setBusy("catalog")
        try {
            const res = await fetch("/api/schools/vendor", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ shop_id: shop.id, catalog: nextCatalog }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            setCatalogDraft(json.shop.catalog || nextCatalog)
            toast.success("Shop menu & prices updated live on POS terminal!")
            await loadVendor(String(shop.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleAddMenuItem = (e: React.FormEvent) => {
        e.preventDefault()
        if (!newItem.name.trim() || Number(newItem.priceNaira) <= 0) return
        const next = [
            ...catalogDraft,
            {
                id: `itm-${Date.now()}`,
                name: newItem.name.trim(),
                category: shop?.category || "feeding",
                priceKobo: Math.round(Number(newItem.priceNaira) * 100),
                sku: newItem.sku.trim().toUpperCase() || `ITM-${catalogDraft.length + 1}`,
                emoji: newItem.emoji || "🛍️",
                inStock: true,
            },
        ]
        setNewItem({ name: "", priceNaira: "500", sku: "", emoji: "🍱" })
        handleSaveCatalog(next)
    }

    const handleRefundSale = async (tx: any) => {
        setBusy(`refund_${tx.id}`)
        try {
            const res = await fetch("/api/schools/pos/refund", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ school_tx_id: tx.id, reason: `Vendor POS refund at ${shop?.name}` }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Refunded ${formatNaira(tx.amount_kobo)} back to ${tx.student_name}'s pocket sub-account!`)
            await loadVendor(String(shop.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleVendorPayout = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!shop) return
        setBusy("payout")
        try {
            const res = await fetch("/api/schools/payouts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    entity_type: "shop",
                    school_id: shop.school_id,
                    shop_id: shop.id,
                    amount_naira: Number(payoutForm.amountNaira),
                    destination_bank: payoutForm.destinationBank,
                    destination_account: payoutForm.destinationAccount,
                    destination_name: payoutForm.destinationName,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Settled ₦${Number(payoutForm.amountNaira).toLocaleString()} to ${payoutForm.destinationBank}!`)
            setShowPayoutModal(false)
            await loadVendor(String(shop.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleAddCashier = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!shop) return
        setBusy("cashier")
        try {
            const res = await fetch("/api/schools/personas", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    display_name: cashierForm.displayName,
                    email: cashierForm.email,
                    phone: cashierForm.phone,
                    office_role: "shop_cashier",
                    office_title: `POS Cashier · ${shop.name}`,
                    school_id: shop.school_id,
                    shop_id: shop.id,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Added cashier ${cashierForm.displayName} to ${shop.name}!`)
            setShowCashierModal(false)
            setCashierForm({ displayName: "", email: "", phone: "" })
            await loadVendor(String(shop.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="w-full min-w-0 space-y-5">
            <BankPageHeader
                badge={isCashierOnly ? "Campus POS Cashier Shift Desk" : "Campus Shop Owner & Merchant Portal"}
                livePill={shop ? `${shop.terminal_id} · ${shop.category}` : "Vendor Hub"}
                liveTone="emerald"
                title={shop ? shop.name : "Campus Shop Merchant Hub"}
                subtitle={
                    isCashierOnly
                        ? "POS Cashier view locked to your assigned shop terminal and live shift sales."
                        : "Accept contactless student NFC/RFID/QR payments, manage live menu items & prices, process atomic refunds, and withdraw vendor earnings from your MFB settlement NUBAN."
                }
                actions={
                    <>
                        {shops.length > 1 && !isCashierOnly && (
                            <select
                                aria-label="Switch Campus Shop"
                                value={selectedShopId}
                                onChange={(e) => {
                                    setSelectedShopId(e.target.value)
                                    loadVendor(e.target.value)
                                }}
                                className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-bold max-w-full sm:max-w-[260px] min-w-0"
                            >
                                {shops.map((s) => (
                                    <option key={s.id} value={String(s.id)}>
                                        {s.name} ({s.school_code})
                                    </option>
                                ))}
                            </select>
                        )}
                        {!isCashierOnly && (
                            <Button size="sm" onClick={() => setShowPayoutModal(true)} className="h-9 font-bold whitespace-nowrap shrink-0">
                                <Send className="h-3.5 w-3.5 mr-1.5" /> Withdraw Settlement
                            </Button>
                        )}
                    </>
                }
            />

            <SchoolPersonaBar onPersonaChanged={() => loadVendor()} />

            {loading || !shop ? (
                <div className="rounded-2xl border bg-card p-12 text-center">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
            ) : (
                <>
                    {/* Shop Settlement Hero Banner */}
                    <div
                        style={{ backgroundImage: "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #78350f 100%)" }}
                        className="rounded-2xl p-5 text-white shadow-xl"
                    >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/30 text-[10px] font-black uppercase">
                                        {shop.school_name}
                                    </span>
                                    <span className="text-xs font-mono text-white/80">
                                        Settlement NUBAN <strong>{shop.settlement_nuban}</strong>
                                    </span>
                                </div>
                                <p className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums">
                                    {formatNaira(summary.settlementBalanceKobo)}
                                </p>
                                <p className="text-xs text-white/80">
                                    Available Shop Settlement Float · Operator: <strong>{shop.operator_name}</strong> · Commission{" "}
                                    {(Number(summary.commissionBps || 50) / 100).toFixed(2)}%
                                </p>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5 shrink-0">
                                <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">24h Sales</p>
                                    <p className="text-sm sm:text-base font-black text-emerald-300 tabular-nums">
                                        {formatNaira(summary.sales24hKobo)}
                                    </p>
                                </div>
                                <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">All-Time</p>
                                    <p className="text-sm sm:text-base font-black text-amber-200 tabular-nums">
                                        {formatNaira(summary.totalSalesKobo)}
                                    </p>
                                </div>
                                <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">NFC Taps</p>
                                    <p className="text-sm sm:text-base font-black text-sky-300">{summary.txCount}</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Vendor Tabs */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/80">
                        {[
                            { id: "pos", label: "Live Shop POS", icon: Wifi, hidden: false },
                            { id: "catalog", label: `Menu & Inventory (${catalogDraft.length})`, icon: ShoppingBag, hidden: isCashierOnly },
                            { id: "sales", label: `Sales & Refunds (${sales.length})`, icon: Receipt, hidden: false },
                            { id: "settlements", label: `Payouts & Cashiers (${staff.length})`, icon: Users, hidden: isCashierOnly },
                        ]
                            .filter((t) => !t.hidden)
                            .map((t) => {
                                const Icon = t.icon
                                const active = tab === t.id
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setTab(t.id as VendorTab)}
                                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                                            active
                                                ? "bg-primary text-primary-foreground shadow-sm"
                                                : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                        }`}
                                    >
                                        <Icon className="h-3.5 w-3.5 shrink-0" />
                                        {t.label}
                                    </button>
                                )
                            })}
                    </div>

                    {/* TAB 1: LOCKED LIVE POS */}
                    {tab === "pos" && (
                        <CampusPosTerminal initialShopId={Number(shop.id)} lockedShop onSaleComplete={() => loadVendor(String(shop.id))} />
                    )}

                    {/* TAB 2: LIVE MENU & INVENTORY MANAGER */}
                    {tab === "catalog" && !isCashierOnly && (
                        <div className="space-y-4">
                            <form onSubmit={handleAddMenuItem} className="rounded-2xl border bg-card p-4 shadow-sm flex flex-col sm:flex-row gap-2.5">
                                <Input value={newItem.emoji} onChange={(e) => setNewItem((p) => ({ ...p, emoji: e.target.value }))} className="h-9 text-center sm:w-14" placeholder="🍱" />
                                <Input required value={newItem.name} onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))} placeholder="New menu / supply item name" className="h-9 text-xs flex-1" />
                                <Input required type="number" min="50" value={newItem.priceNaira} onChange={(e) => setNewItem((p) => ({ ...p, priceNaira: e.target.value }))} placeholder="Price (₦)" className="h-9 text-xs sm:w-28" />
                                <Input value={newItem.sku} onChange={(e) => setNewItem((p) => ({ ...p, sku: e.target.value }))} placeholder="SKU (opt)" className="h-9 text-xs sm:w-24 font-mono uppercase" />
                                <Button type="submit" size="sm" disabled={busy === "catalog"} className="h-9 font-bold whitespace-nowrap shrink-0">
                                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
                                </Button>
                            </form>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {catalogDraft.map((item, idx) => (
                                    <div key={item.id || idx} className="rounded-2xl border bg-card p-4 shadow-sm space-y-2.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="text-2xl">{item.emoji || "🛍️"}</span>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-black truncate">{item.name}</p>
                                                    <p className="text-[10px] font-mono text-muted-foreground">{item.sku}</p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleSaveCatalog(catalogDraft.filter((_, i) => i !== idx))}
                                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                                                title="Remove item"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-black text-primary tabular-nums">{formatNaira(item.priceKobo)}</span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const next = catalogDraft.map((it, i) =>
                                                        i === idx ? { ...it, inStock: it.inStock === false ? true : false } : it
                                                    )
                                                    handleSaveCatalog(next)
                                                }}
                                                className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border ${
                                                    item.inStock !== false
                                                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                                                        : "bg-rose-500/10 text-rose-600 border-rose-500/30"
                                                }`}
                                            >
                                                {item.inStock !== false ? "In Stock" : "Sold Out"}
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* TAB 3: SALES LEDGER & ATOMIC REFUNDS */}
                    {tab === "sales" && (
                        <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                            <h3 className="text-sm font-black">Contactless POS Sales & Atomic Student Refunds</h3>
                            {sales.length === 0 ? (
                                <p className="text-xs text-muted-foreground py-8 text-center">No sales recorded at this terminal yet.</p>
                            ) : (
                                <div className="divide-y divide-border/60">
                                    {sales.map((tx) => (
                                        <div key={tx.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="text-xs font-black">{tx.student_name}</span>
                                                    <Badge variant={tx.status === "reversed" ? "destructive" : "outline"} className="text-[9px] uppercase">
                                                        {tx.status === "reversed" ? "Refunded" : tx.tx_type.replace("_", " ")}
                                                    </Badge>
                                                    <span className="text-[10px] font-mono text-muted-foreground">{tx.reference}</span>
                                                </div>
                                                <p className="text-xs text-muted-foreground truncate mt-0.5">{tx.item_summary || tx.narration}</p>
                                            </div>
                                            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                                                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                    {formatNaira(tx.amount_kobo)}
                                                </span>
                                                {!isCashierOnly && tx.tx_type === "pos_purchase" && tx.status === "successful" && (
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy === `refund_${tx.id}`}
                                                        onClick={() => handleRefundSale(tx)}
                                                        className="h-7 text-[11px] font-bold text-rose-600 border-rose-500/30 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                                                    >
                                                        <RotateCcw className="h-3 w-3 mr-1" /> Refund
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 4: VENDOR SETTLEMENTS & CASHIERS */}
                    {tab === "settlements" && !isCashierOnly && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-sm font-black">Vendor Bank Settlements</h3>
                                    <Button size="sm" onClick={() => setShowPayoutModal(true)} className="h-8 text-xs font-bold whitespace-nowrap shrink-0">
                                        <Send className="h-3 w-3 mr-1" /> Withdraw
                                    </Button>
                                </div>
                                {payouts.length === 0 ? (
                                    <p className="text-xs text-muted-foreground py-6 text-center">No withdrawals made yet. Your earnings accumulate live in {shop.settlement_nuban}.</p>
                                ) : (
                                    <div className="divide-y divide-border/60">
                                        {payouts.map((po) => (
                                            <div key={po.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                                                <div className="min-w-0">
                                                    <p className="font-bold truncate">{po.destination_bank} · {po.destination_account}</p>
                                                    <p className="text-[10px] font-mono text-muted-foreground">{po.reference}</p>
                                                </div>
                                                <span className="font-black text-emerald-600 tabular-nums shrink-0">{formatNaira(po.amount_kobo)}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-sm font-black">Shop Staff & POS Cashiers</h3>
                                    <Button size="sm" variant="outline" onClick={() => setShowCashierModal(true)} className="h-8 text-xs font-bold whitespace-nowrap shrink-0">
                                        <Plus className="h-3 w-3 mr-1" /> Add Cashier
                                    </Button>
                                </div>
                                <div className="space-y-2">
                                    {staff.map((st) => (
                                        <div key={st.id} className="rounded-xl border p-3 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-xs font-black truncate">{st.display_name}</p>
                                                <p className="text-[11px] text-muted-foreground truncate">{st.office_title}</p>
                                            </div>
                                            <Badge variant="outline" className="text-[10px] uppercase shrink-0">{st.office_role.replace("shop_", "")}</Badge>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}

            {showPayoutModal && shop && (
                <SchoolModal title="Withdraw Shop Settlement Float" subtitle={`Debits ${shop.name} MFB Settlement NUBAN (${shop.settlement_nuban}).`} onClose={() => setShowPayoutModal(false)} maxWidth="md">
                    <form onSubmit={handleVendorPayout} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Amount (₦) · Available {formatNaira(summary.settlementBalanceKobo)}</label>
                            <Input required type="number" min="500" value={payoutForm.amountNaira} onChange={(e) => setPayoutForm((p) => ({ ...p, amountNaira: e.target.value }))} className="mt-1 h-10 text-base font-black" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Bank *</label>
                                <Input required value={payoutForm.destinationBank} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationBank: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Account # *</label>
                                <Input required value={payoutForm.destinationAccount} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationAccount: e.target.value }))} className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Account Name *</label>
                            <Input required value={payoutForm.destinationName} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationName: e.target.value }))} className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowPayoutModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "payout"}>Withdraw Earnings</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showCashierModal && shop && (
                <SchoolModal title={`Add POS Cashier · ${shop.name}`} subtitle="Cashiers can run the shop POS terminal and view shift sales without refund or payout permissions." onClose={() => setShowCashierModal(false)} maxWidth="md">
                    <form onSubmit={handleAddCashier} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Cashier Name *</label>
                            <Input required value={cashierForm.displayName} onChange={(e) => setCashierForm((p) => ({ ...p, displayName: e.target.value }))} placeholder="e.g. Chinedu Eze" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold">Email</label>
                                <Input value={cashierForm.email} onChange={(e) => setCashierForm((p) => ({ ...p, email: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-xs font-bold">Phone</label>
                                <Input value={cashierForm.phone} onChange={(e) => setCashierForm((p) => ({ ...p, phone: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowCashierModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "cashier"}>Assign Cashier</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}
        </div>
    )
}
