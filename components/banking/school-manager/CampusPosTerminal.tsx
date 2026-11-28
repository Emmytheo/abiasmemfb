"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
    Wifi,
    Store,
    ShoppingCart,
    Plus,
    Minus,
    Trash2,
    QrCode,
    Radio,
    Search,
    CheckCircle2,
    XCircle,
    ShieldCheck,
    ShieldAlert,
    Printer,
    RefreshCw,
    KeyRound,
    Sparkles,
    Receipt,
    CreditCard,
    Usb,
    Utensils,
    Cookie,
    BookOpen,
    Shirt,
    HeartPulse,
    Tag,
    X,
    ArrowDown,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import { formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { getAvatarGradientStyle } from "@/components/banking/school-manager/school-gradients"

interface ShopRecord {
    id: number
    school_id: number
    school_name: string
    school_code: string
    school_accent?: string
    shop_code: string
    name: string
    category: string
    location_label?: string
    operator_name: string
    terminal_id: string
    settlement_nuban: string
    total_sales_kobo: number
    tx_count: number
    live_settlement_balance_kobo?: number
    catalog: Array<{
        id: string
        name: string
        category: string
        priceKobo: number
        sku?: string
        emoji?: string
        inStock?: boolean
    }>
    status: string
}

interface QuickTapCard {
    credential_id: number
    credential_type: string
    tag_uid: string
    card_serial: string
    signed_qr_token: string
    credential_status: string
    display_label: string
    student_id: number
    school_id: number
    first_name: string
    last_name: string
    admission_number: string
    class_grade: string
    avatar_color?: string
    is_frozen: boolean
    allowed_categories: string[]
    balance_kobo: number
    school_name: string
    school_code?: string
}

interface CartEntry {
    id: string
    name: string
    unitPriceKobo: number
    qty: number
    category?: string
    emoji?: string
}

const CATEGORY_META: Record<string, { label: string; icon: any; badge: string }> = {
    feeding: { label: "Cafeteria / Feeding", icon: Utensils, badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25" },
    snacks: { label: "Tuckshop / Snacks", icon: Cookie, badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25" },
    supplies: { label: "Books & Supplies", icon: BookOpen, badge: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25" },
    uniforms: { label: "School Uniforms", icon: Shirt, badge: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25" },
    medical: { label: "Campus Sickbay", icon: HeartPulse, badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25" },
    other: { label: "Campus Services", icon: Tag, badge: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25" },
}

export function CampusPosTerminal({
    initialShopId,
    initialTapIdentifier,
    lockedShop = false,
    onSaleComplete,
}: {
    initialShopId?: number
    initialTapIdentifier?: string
    lockedShop?: boolean
    onSaleComplete?: () => void
}) {
    const [loading, setLoading] = React.useState(true)
    const [shops, setShops] = React.useState<ShopRecord[]>([])
    const [quickTapCards, setQuickTapCards] = React.useState<QuickTapCard[]>([])
    const [recentSales, setRecentSales] = React.useState<any[]>([])

    const [selectedShopId, setSelectedShopId] = React.useState<number | null>(initialShopId || null)
    const autoTappedRef = React.useRef<string>("")
    const [catalogSearch, setCatalogSearch] = React.useState("")
    const [customItemName, setCustomItemName] = React.useState("")
    const [customItemNaira, setCustomItemNaira] = React.useState("")

    const [cart, setCart] = React.useState<CartEntry[]>([])

    // Student Identification & NFC / USB RFID state
    const [idMode, setIdMode] = React.useState<"nfc" | "usb" | "manual">("nfc")
    const [identifierInput, setIdentifierInput] = React.useState("")
    const [nfcScanning, setNfcScanning] = React.useState(false)
    const [nfcSupported, setNfcSupported] = React.useState(false)
    const [lookingUp, setLookingUp] = React.useState(false)
    const [identified, setIdentified] = React.useState<any>(null)
    const [studentPin, setStudentPin] = React.useState("")
    const [charging, setCharging] = React.useState(false)
    const [receipt, setReceipt] = React.useState<any>(null)

    // Keyboard-wedge USB RFID scanner buffer
    const scanBufferRef = React.useRef("")
    const scanTimerRef = React.useRef<any>(null)

    const loadPosData = React.useCallback(async () => {
        try {
            const res = await fetch("/api/schools/shops", { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Failed to load campus POS shops")
            const list: ShopRecord[] = json.shops || []
            setShops(list)
            setQuickTapCards(json.quickTapCards || [])
            setRecentSales(json.recentPosTransactions || [])
            setSelectedShopId((prev) => {
                if (prev && list.some((s) => Number(s.id) === Number(prev))) return prev
                return list[0] ? Number(list[0].id) : null
            })
        } catch (err: any) {
            toast.error(err.message || "Unable to load campus POS terminals")
        } finally {
            setLoading(false)
        }
    }, [])

    React.useEffect(() => {
        loadPosData()
        setNfcSupported(typeof window !== "undefined" && "NDEFReader" in window)
    }, [loadPosData])

    // Sync shop switcher when parent passes a specific shop ID
    React.useEffect(() => {
        if (initialShopId && shops.some((s) => Number(s.id) === Number(initialShopId))) {
            setSelectedShopId(Number(initialShopId))
        }
    }, [initialShopId, shops])

    const activeShop = React.useMemo(
        () => shops.find((s) => Number(s.id) === Number(selectedShopId)) || shops[0] || null,
        [shops, selectedShopId]
    )

    const cartTotalKobo = React.useMemo(
        () => cart.reduce((sum, item) => sum + item.unitPriceKobo * item.qty, 0),
        [cart]
    )

    // Re-evaluate student eligibility whenever cart total or shop changes
    const identifyStudent = React.useCallback(
        async (rawId: string, overrideShopId?: number, overrideCartTotal?: number) => {
            const cleaned = String(rawId || "").trim()
            if (!cleaned) return
            const shopIdToUse = overrideShopId ?? activeShop?.id
            setLookingUp(true)
            setIdentifierInput(cleaned)
            try {
                const res = await fetch("/api/schools/pos/identify", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        identifier: cleaned,
                        shop_id: shopIdToUse,
                        cart_total_kobo: overrideCartTotal ?? cartTotalKobo,
                    }),
                })
                const json = await res.json()
                if (!res.ok) throw new Error(json.error || "Student not recognized")
                setIdentified(json)
                if (!json.eligible && json.blockReasons?.length) {
                    toast.warning(json.blockReasons[0])
                } else {
                    toast.success(`Identified ${json.student.fullName} (${json.student.classGrade})`)
                }
            } catch (err: any) {
                setIdentified(null)
                toast.error(err.message)
            } finally {
                setLookingUp(false)
            }
        },
        [activeShop?.id, cartTotalKobo]
    )

    // Auto-identify when a parent or admin launches POS directly from a specific student NFC card
    React.useEffect(() => {
        if (!initialTapIdentifier || shops.length === 0) return
        if (autoTappedRef.current === initialTapIdentifier) return
        autoTappedRef.current = initialTapIdentifier
        const matchingCard = quickTapCards.find(
            (c) =>
                c.tag_uid.toUpperCase() === initialTapIdentifier.toUpperCase() ||
                c.admission_number.toUpperCase() === initialTapIdentifier.toUpperCase()
        )
        let shopIdToUse = activeShop?.id
        if (matchingCard) {
            const sameSchoolShop = shops.find((s) => Number(s.school_id) === Number(matchingCard.school_id))
            if (sameSchoolShop) {
                setSelectedShopId(Number(sameSchoolShop.id))
                shopIdToUse = Number(sameSchoolShop.id)
            }
        }
        identifyStudent(initialTapIdentifier, shopIdToUse)
    }, [initialTapIdentifier, shops, quickTapCards, activeShop?.id, identifyStudent])

    // Refresh checks if student is already identified and cart total changes
    React.useEffect(() => {
        if (identified?.student && identifierInput && activeShop) {
            const t = setTimeout(() => {
                fetch("/api/schools/pos/identify", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        identifier: identifierInput,
                        shop_id: activeShop.id,
                        cart_total_kobo: cartTotalKobo,
                    }),
                })
                    .then((r) => r.json())
                    .then((j) => {
                        if (j.success) setIdentified(j)
                    })
                    .catch(() => {})
            }, 180)
            return () => clearTimeout(t)
        }
    }, [cartTotalKobo, activeShop?.id])

    // Keyboard-wedge USB RFID/NFC reader auto-capture when in USB mode
    React.useEffect(() => {
        if (idMode !== "usb") return
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
            if (e.key === "Enter") {
                const scanned = scanBufferRef.current.trim()
                scanBufferRef.current = ""
                if (scanned.length >= 4) {
                    identifyStudent(scanned)
                }
                return
            }
            if (e.key.length === 1) {
                scanBufferRef.current += e.key
                clearTimeout(scanTimerRef.current)
                scanTimerRef.current = setTimeout(() => {
                    scanBufferRef.current = ""
                }, 400)
            }
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [idMode, identifyStudent])

    // Native Web NFC Reader (Android Chrome / compatible devices)
    const startWebNfcScan = async () => {
        const NDEFReaderCtor = (window as any).NDEFReader
        if (!NDEFReaderCtor) {
            toast.info("Live Web NFC requires Android Chrome. Tap any Student NFC Card below to test instantly!")
            return
        }
        setNfcScanning(true)
        try {
            const ndef = new NDEFReaderCtor()
            await ndef.scan()
            toast.info("NFC Reader Active — hold Student Smart Card or Wristband near device...")
            ndef.onreading = (event: any) => {
                let extracted = ""
                try {
                    const decoder = new TextDecoder()
                    for (const record of event.message?.records || []) {
                        if (record.recordType === "text") {
                            const txt = decoder.decode(record.data)
                            if (txt.startsWith("BSCH1:") || txt.includes(":")) {
                                extracted = txt
                                break
                            }
                        }
                    }
                } catch {}
                const finalId = extracted || String(event.serialNumber || "").toUpperCase()
                if (finalId) {
                    setNfcScanning(false)
                    identifyStudent(finalId)
                }
            }
            ndef.onreadingerror = () => {
                toast.error("Could not read NFC tag. Hold tag steadily and retry.")
            }
        } catch (err: any) {
            setNfcScanning(false)
            toast.error(err?.message || "NFC permission denied or unavailable.")
        }
    }

    const addToCart = (item: { id: string; name: string; priceKobo: number; category?: string; emoji?: string }) => {
        setCart((prev) => {
            const idx = prev.findIndex((c) => c.id === item.id)
            if (idx >= 0) {
                const copy = [...prev]
                copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 }
                return copy
            }
            return [...prev, { id: item.id, name: item.name, unitPriceKobo: item.priceKobo, qty: 1, category: item.category, emoji: item.emoji }]
        })
    }

    const adjustQty = (id: string, delta: number) => {
        setCart((prev) =>
            prev
                .map((c) => (c.id === id ? { ...c, qty: c.qty + delta } : c))
                .filter((c) => c.qty > 0)
        )
    }

    const handleAddCustomItem = (e: React.FormEvent) => {
        e.preventDefault()
        const amtNaira = Number(customItemNaira)
        if (!amtNaira || amtNaira <= 0) {
            toast.error("Enter a valid custom amount in Naira")
            return
        }
        addToCart({
            id: `custom-${Date.now()}`,
            name: customItemName.trim() || `${activeShop?.name || "Campus"} Purchase`,
            priceKobo: Math.round(amtNaira * 100),
            category: activeShop?.category,
            emoji: "🧾",
        })
        setCustomItemName("")
        setCustomItemNaira("")
    }

    const handleChargeStudent = async () => {
        if (!activeShop) return
        if (cart.length === 0) {
            toast.error("Add items to the cart first.")
            return
        }
        if (!identified?.student) {
            toast.error("Tap a student's NFC card/tag or enter their Admission ID first.")
            return
        }
        if (!identified.eligible) {
            toast.error(identified.blockReasons?.[0] || "Student cannot be billed for this order.")
            return
        }
        if (identified.pinRequired && studentPin.length !== 4) {
            toast.error("Enter the student's 4-digit PIN to authorize this purchase.")
            return
        }

        setCharging(true)
        try {
            const res = await fetch("/api/schools/pos/charge", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    shop_id: activeShop.id,
                    identifier: identifierInput,
                    items: cart.map((c) => ({
                        id: c.id,
                        name: c.name,
                        qty: c.qty,
                        unitPriceKobo: c.unitPriceKobo,
                        category: c.category || activeShop.category,
                    })),
                    student_pin: studentPin || undefined,
                    auth_method:
                        idMode === "nfc"
                            ? identified.detectedMethod || "nfc_tap"
                            : idMode === "usb"
                              ? "rfid_scan"
                              : "admission_pin",
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Transaction declined")
            setReceipt(json.receipt)
            setCart([])
            setStudentPin("")
            setIdentified(null)
            setIdentifierInput("")
            toast.success(`Approved! Billed ${formatNaira(json.receipt.totalAmountKobo)} from ${json.receipt.student.fullName}`)
            await loadPosData()
            onSaleComplete?.()
        } catch (err: any) {
            toast.error(err.message || "Campus POS transaction declined")
        } finally {
            setCharging(false)
        }
    }

    const shopCards = React.useMemo(() => {
        if (!activeShop) return quickTapCards
        const sameSchool = quickTapCards.filter((c) => Number(c.school_id) === Number(activeShop.school_id))
        const otherSchool = quickTapCards.filter((c) => Number(c.school_id) !== Number(activeShop.school_id))
        return [...sameSchool, ...otherSchool.slice(0, 2)]
    }, [quickTapCards, activeShop])

    const filteredCatalog = React.useMemo(() => {
        const items = Array.isArray(activeShop?.catalog) ? activeShop.catalog : []
        if (!catalogSearch.trim()) return items
        const q = catalogSearch.toLowerCase()
        return items.filter(
            (i) => i.name.toLowerCase().includes(q) || (i.sku || "").toLowerCase().includes(q)
        )
    }, [activeShop, catalogSearch])

    if (loading) {
        return (
            <div className="rounded-2xl border bg-card p-10 text-center space-y-3">
                <RefreshCw className="h-6 w-6 animate-spin mx-auto text-primary" />
                <p className="text-sm font-semibold text-muted-foreground">Booting Campus Cashless POS Terminal...</p>
            </div>
        )
    }

    if (!activeShop) {
        return (
            <div className="rounded-2xl border bg-card p-10 text-center space-y-2">
                <Store className="h-8 w-8 mx-auto text-muted-foreground" />
                <p className="font-bold">No Campus Shops Registered Yet</p>
                <p className="text-xs text-muted-foreground">Register a school shop (Cafeteria, Tuckshop, Bookshop) to activate cashless POS billing.</p>
            </div>
        )
    }

    const catInfo = CATEGORY_META[activeShop.category] || CATEGORY_META.other
    const CatIcon = catInfo.icon

    return (
        <div className="w-full min-w-0 space-y-5">
            {/* Terminal Switcher Header */}
            <div className="rounded-2xl border bg-card/90 backdrop-blur-sm p-4 shadow-sm space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                            <CatIcon className="h-5 w-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-base sm:text-lg font-black tracking-tight truncate">
                                    {activeShop.name}
                                </h2>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase whitespace-nowrap shrink-0 ${catInfo.badge}`}>
                                    {catInfo.label}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 text-[10px] font-black whitespace-nowrap shrink-0">
                                    <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    {activeShop.terminal_id}
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                                {activeShop.school_name} · Settlement NUBAN{" "}
                                <span className="font-mono font-bold text-foreground">{activeShop.settlement_nuban}</span> ·
                                Shop Float:{" "}
                                <strong className="text-emerald-600 dark:text-emerald-400">
                                    {formatNaira(activeShop.live_settlement_balance_kobo ?? activeShop.total_sales_kobo)}
                                </strong>
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                        {!lockedShop && (
                            <select
                                aria-label="Select Campus Shop POS Terminal"
                                value={activeShop.id}
                                onChange={(e) => {
                                    const nextId = Number(e.target.value)
                                    setSelectedShopId(nextId)
                                    setCart([])
                                    setIdentified(null)
                                    setIdentifierInput("")
                                }}
                                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold flex-1 sm:flex-none w-full sm:w-auto sm:max-w-[320px] min-w-0"
                            >
                                {shops.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.school_code} · {s.category})
                                    </option>
                                ))}
                            </select>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={loadPosData}
                            className="h-9 whitespace-nowrap shrink-0"
                        >
                            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Sync
                        </Button>
                    </div>
                </div>
            </div>

            {/* Main 2-Column Tactile POS Workspace */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* LEFT (7 cols): Quick-Tap Product Catalog & Custom Billing */}
                <div className="xl:col-span-7 space-y-4 min-w-0">
                    <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-black uppercase tracking-wider text-foreground">
                                    Quick-Tap Campus Catalog
                                </h3>
                                <p className="text-xs text-muted-foreground">
                                    Tap items to build student order · Instant sub-account billing
                                </p>
                            </div>
                            <div className="relative w-full sm:w-56">
                                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={catalogSearch}
                                    onChange={(e) => setCatalogSearch(e.target.value)}
                                    placeholder="Search meal, snack, book..."
                                    className="h-8 pl-8 text-xs rounded-xl"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                            {filteredCatalog.map((item) => {
                                const inCart = cart.find((c) => c.id === item.id)
                                return (
                                    <motion.button
                                        key={item.id}
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        onClick={() => addToCart(item)}
                                        className={`relative text-left rounded-2xl border p-3 sm:p-3.5 transition-all hover:shadow-md ${
                                            inCart
                                                ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                                                : "border-border/80 bg-background/60 hover:border-primary/40"
                                        }`}
                                    >
                                        {inCart && (
                                            <span className="absolute -top-2 -right-2 h-6 min-w-6 px-1.5 rounded-full bg-primary text-primary-foreground text-[11px] font-black flex items-center justify-center shadow">
                                                {inCart.qty}
                                            </span>
                                        )}
                                        <div className="flex items-start justify-between gap-2 mb-2">
                                            <span className="text-2xl leading-none">{item.emoji || "🛍️"}</span>
                                            {item.sku && (
                                                <span className="text-[9px] font-mono text-muted-foreground uppercase">
                                                    {item.sku}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs font-bold leading-snug line-clamp-2 min-h-[32px]">
                                            {item.name}
                                        </p>
                                        <p className="text-sm font-black text-primary mt-1.5 tabular-nums">
                                            {formatNaira(item.priceKobo)}
                                        </p>
                                    </motion.button>
                                )
                            })}
                        </div>

                        {/* Custom Item Entry */}
                        <form
                            onSubmit={handleAddCustomItem}
                            className="pt-3 border-t border-border/70 flex flex-col sm:flex-row gap-2"
                        >
                            <Input
                                value={customItemName}
                                onChange={(e) => setCustomItemName(e.target.value)}
                                placeholder="Custom item description (e.g. Lab Manual)"
                                className="h-9 text-xs rounded-xl flex-1"
                            />
                            <Input
                                type="number"
                                min="50"
                                step="50"
                                value={customItemNaira}
                                onChange={(e) => setCustomItemNaira(e.target.value)}
                                placeholder="Amount (₦)"
                                className="h-9 text-xs rounded-xl sm:w-32"
                            />
                            <Button type="submit" size="sm" variant="secondary" className="h-9 text-xs font-bold whitespace-nowrap shrink-0">
                                <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
                            </Button>
                        </form>
                    </div>

                    {/* Quick-Tap Student NFC Smart Cards / Tags Simulator Drawer */}
                    <div className="rounded-2xl border bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-4 sm:p-5 shadow-lg space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <div className="h-8 w-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                                    <Wifi className="h-4 w-4 text-emerald-300 rotate-90" />
                                </div>
                                <div>
                                    <h3 className="text-xs sm:text-sm font-black tracking-tight">
                                        Quick-Tap Student NFC Cards & Wristbands
                                    </h3>
                                    <p className="text-[11px] text-white/65">
                                        Tap any enrolled student badge below to simulate an instant contactless NFC/RFID tap
                                    </p>
                                </div>
                            </div>
                            <Badge className="bg-amber-400/20 text-amber-200 border-amber-400/30 text-[10px] font-bold whitespace-nowrap shrink-0">
                                Demo PIN: 1234
                            </Badge>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {shopCards.map((card) => {
                                const isSameSchool = Number(card.school_id) === Number(activeShop.school_id)
                                const isSelected = identified?.student?.id === Number(card.student_id)
                                const catBlocked =
                                    Array.isArray(card.allowed_categories) &&
                                    card.allowed_categories.length > 0 &&
                                    !card.allowed_categories.includes(activeShop.category)

                                return (
                                    <button
                                        key={card.credential_id}
                                        type="button"
                                        onClick={() => identifyStudent(card.tag_uid)}
                                        className={`text-left rounded-xl p-3 border transition-all active:scale-95 ${
                                            isSelected
                                                ? "bg-emerald-500/25 border-emerald-400 ring-1 ring-emerald-400"
                                                : "bg-white/5 hover:bg-white/10 border-white/10"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1.5 mb-1">
                                            <span className="text-xs font-black truncate">
                                                {card.first_name} {card.last_name}
                                            </span>
                                            {card.is_frozen ? (
                                                <span className="px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200 text-[9px] font-black uppercase shrink-0">
                                                    Frozen
                                                </span>
                                            ) : !isSameSchool ? (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-500/30 text-amber-200 text-[9px] font-black uppercase shrink-0">
                                                    Other School
                                                </span>
                                            ) : catBlocked ? (
                                                <span className="px-1.5 py-0.5 rounded bg-orange-500/30 text-orange-200 text-[9px] font-black uppercase shrink-0">
                                                    Cat Blocked
                                                </span>
                                            ) : (
                                                <Wifi className="h-3.5 w-3.5 text-emerald-300 rotate-90 shrink-0" />
                                            )}
                                        </div>
                                        <p className="text-[10px] text-white/70 truncate">
                                            {card.class_grade} · {card.school_code} ·{" "}
                                            <span className="text-emerald-300 font-bold">{formatNaira(card.balance_kobo)}</span>
                                        </p>
                                        <p className="text-[9px] font-mono text-white/50 mt-1 truncate">
                                            {card.credential_type.replace("_", " ").toUpperCase()} · {card.tag_uid}
                                        </p>
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                </div>

                {/* RIGHT (5 cols): Active Cart, 4-Mode NFC/RFID/QR Tap Pad, PIN & Atomic Checkout */}
                <div id="campus-pos-checkout" className="xl:col-span-5 space-y-4 min-w-0 scroll-mt-20">
                    <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-md space-y-4">
                        {/* Order Cart */}
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <ShoppingCart className="h-4 w-4 text-primary" />
                                <h3 className="text-sm font-black uppercase tracking-wider">Active Order</h3>
                            </div>
                            {cart.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setCart([])}
                                    className="text-[11px] font-bold text-rose-500 hover:underline whitespace-nowrap shrink-0"
                                >
                                    Clear Cart
                                </button>
                            )}
                        </div>

                        {cart.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                                Tap items from the catalog on the left to start billing.
                            </div>
                        ) : (
                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                {cart.map((item) => (
                                    <div
                                        key={item.id}
                                        className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 border border-border/60 px-3 py-2"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-bold truncate">
                                                {item.emoji ? `${item.emoji} ` : ""}
                                                {item.name}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground tabular-nums">
                                                {formatNaira(item.unitPriceKobo)} × {item.qty}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => adjustQty(item.id, -1)}
                                                className="h-6 w-6 rounded-lg border bg-background hover:bg-muted flex items-center justify-center"
                                            >
                                                <Minus className="h-3 w-3" />
                                            </button>
                                            <span className="w-5 text-center text-xs font-black tabular-nums">{item.qty}</span>
                                            <button
                                                type="button"
                                                onClick={() => adjustQty(item.id, 1)}
                                                className="h-6 w-6 rounded-lg border bg-background hover:bg-muted flex items-center justify-center"
                                            >
                                                <Plus className="h-3 w-3" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => adjustQty(item.id, -item.qty)}
                                                className="h-6 w-6 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center ml-0.5"
                                            >
                                                <Trash2 className="h-3 w-3" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center justify-between rounded-xl bg-primary/5 border border-primary/20 px-4 py-3">
                            <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                                Total Due
                            </span>
                            <span className="text-2xl font-black text-primary tabular-nums">
                                {formatNaira(cartTotalKobo)}
                            </span>
                        </div>

                        {/* Student Identification Mode Switcher */}
                        <div className="space-y-3 pt-2 border-t border-border/70">
                            <div className="grid grid-cols-3 gap-1.5 bg-muted/60 p-1 rounded-xl">
                                {[
                                    { id: "nfc", label: "NFC Tap", icon: Radio },
                                    { id: "usb", label: "USB RFID", icon: Usb },
                                    { id: "manual", label: "ID / QR", icon: QrCode },
                                ].map((m) => {
                                    const Icon = m.icon
                                    const active = idMode === m.id
                                    return (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => setIdMode(m.id as any)}
                                            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                                                active
                                                    ? "bg-background text-foreground shadow-sm"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            <Icon className="h-3.5 w-3.5 shrink-0" />
                                            {m.label}
                                        </button>
                                    )
                                })}
                            </div>

                            {idMode === "nfc" && (
                                <button
                                    type="button"
                                    onClick={startWebNfcScan}
                                    className={`w-full rounded-2xl border-2 border-dashed p-4 text-center transition-all ${
                                        nfcScanning
                                            ? "border-emerald-500 bg-emerald-500/10"
                                            : "border-primary/35 bg-primary/5 hover:border-primary/60"
                                    }`}
                                >
                                    <div className="relative mx-auto h-12 w-12 rounded-full bg-primary/15 flex items-center justify-center mb-2">
                                        <Wifi className={`h-6 w-6 text-primary rotate-90 ${nfcScanning ? "animate-ping" : ""}`} />
                                    </div>
                                    <p className="text-xs font-black text-foreground">
                                        {nfcScanning
                                            ? "Listening for Student NFC Card / Wristband..."
                                            : nfcSupported
                                              ? "Tap to Activate Live Web NFC Reader"
                                              : "Ready for Contactless NFC Tap"}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                        {nfcSupported
                                            ? "Hold physical NTAG/MIFARE student card behind phone"
                                            : "Use a Quick-Tap Student NFC Card on the left or switch to USB RFID / ID mode"}
                                    </p>
                                </button>
                            )}

                            {idMode === "usb" && (
                                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                        <Usb className="h-4 w-4 shrink-0" />
                                        <span className="text-xs font-black">USB RFID / Barcode Wedge Armed</span>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                        Tap card on any USB HID RFID reader (13.56MHz / 125kHz) — UID auto-captures on Enter, or paste below:
                                    </p>
                                    <div className="flex gap-2">
                                        <Input
                                            value={identifierInput}
                                            onChange={(e) => setIdentifierInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                    e.preventDefault()
                                                    identifyStudent(identifierInput)
                                                }
                                            }}
                                            placeholder="04:A8:3F:2B:91:5C:80"
                                            className="h-8 text-xs font-mono"
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={lookingUp}
                                            onClick={() => identifyStudent(identifierInput)}
                                            className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                        >
                                            Scan
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {idMode === "manual" && (
                                <div className="flex gap-2">
                                    <Input
                                        value={identifierInput}
                                        onChange={(e) => setIdentifierInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault()
                                                identifyStudent(identifierInput)
                                            }
                                        }}
                                        placeholder="Admission #, Card Serial, Pocket NUBAN, or BSCH1 QR..."
                                        className="h-9 text-xs"
                                    />
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={lookingUp}
                                        onClick={() => identifyStudent(identifierInput)}
                                        className="h-9 text-xs font-bold whitespace-nowrap shrink-0"
                                    >
                                        {lookingUp ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : "Verify"}
                                    </Button>
                                </div>
                            )}

                            {/* Live Identified Student Validation Card */}
                            <AnimatePresence mode="wait">
                                {identified?.student && (
                                    <motion.div
                                        key={identified.student.id}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -6 }}
                                        className={`rounded-2xl border p-3.5 space-y-3 ${
                                            identified.eligible
                                                ? "border-emerald-500/40 bg-emerald-500/5"
                                                : "border-rose-500/40 bg-rose-500/5"
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div
                                                    style={getAvatarGradientStyle(identified.student.avatarColor)}
                                                    className="h-10 w-10 rounded-xl text-white font-black text-xs flex items-center justify-center shrink-0 shadow"
                                                >
                                                    {identified.student.firstName[0]}
                                                    {identified.student.lastName[0]}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-black truncate">{identified.student.fullName}</p>
                                                    <p className="text-[11px] text-muted-foreground truncate">
                                                        {identified.student.classGrade} · {identified.student.admissionNumber}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {identified.eligible ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase whitespace-nowrap shrink-0">
                                                        <ShieldCheck className="h-3 w-3" /> Verified
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black uppercase whitespace-nowrap shrink-0">
                                                        <ShieldAlert className="h-3 w-3" /> Blocked
                                                    </span>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setIdentified(null)
                                                        setIdentifierInput("")
                                                        setStudentPin("")
                                                    }}
                                                    title="Clear tapped student"
                                                    className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2 text-xs">
                                            <div className="rounded-xl bg-background/80 border px-2.5 py-2">
                                                <p className="text-[10px] text-muted-foreground font-semibold">Pocket Balance</p>
                                                <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                    {formatNaira(identified.student.balanceKobo)}
                                                </p>
                                            </div>
                                            <div className="rounded-xl bg-background/80 border px-2.5 py-2">
                                                <p className="text-[10px] text-muted-foreground font-semibold">Daily Cap Left</p>
                                                <p className="text-sm font-black tabular-nums">
                                                    {formatNaira(identified.student.remainingDailyKobo)}
                                                </p>
                                            </div>
                                        </div>

                                        {!identified.eligible && identified.blockReasons?.length > 0 && (
                                            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5 space-y-1">
                                                {identified.blockReasons.map((reason: string, idx: number) => (
                                                    <p key={idx} className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-start gap-1.5">
                                                        <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                                        <span>{reason}</span>
                                                    </p>
                                                ))}
                                            </div>
                                        )}

                                        {/* 4-Digit Student PIN Prompt + Touch Keypad when above contactless threshold or manual ID */}
                                        {identified.eligible && identified.pinRequired && (
                                            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-[11px] font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                                        <KeyRound className="h-3.5 w-3.5" /> Student 4-Digit PIN Required
                                                    </span>
                                                    <span className="text-[10px] text-muted-foreground">Demo: 1234</span>
                                                </div>
                                                <Input
                                                    type="password"
                                                    inputMode="numeric"
                                                    maxLength={4}
                                                    value={studentPin}
                                                    onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                                                    placeholder="••••"
                                                    className="h-10 text-center text-lg font-black tracking-[0.6em] bg-background"
                                                />
                                                <div className="grid grid-cols-3 gap-1.5">
                                                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "⌫"].map((key) => (
                                                        <button
                                                            key={key}
                                                            type="button"
                                                            onClick={() => {
                                                                if (key === "CLR") setStudentPin("")
                                                                else if (key === "⌫") setStudentPin((p) => p.slice(0, -1))
                                                                else setStudentPin((p) => (p.length < 4 ? p + key : p))
                                                            }}
                                                            className="h-9 rounded-lg border border-border bg-background hover:bg-muted active:scale-95 text-xs font-black transition-all"
                                                        >
                                                            {key}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Primary Bill Pocket Sub-Account CTA */}
                            <Button
                                type="button"
                                size="lg"
                                disabled={charging || cart.length === 0 || !identified?.eligible}
                                onClick={handleChargeStudent}
                                className="w-full h-12 rounded-xl font-black text-sm shadow-lg"
                            >
                                {charging ? (
                                    <>
                                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" /> Authorizing & Settling...
                                    </>
                                ) : (
                                    <>
                                        <CreditCard className="h-4 w-4 mr-2" />
                                        Bill Pocket Sub-Account · {formatNaira(cartTotalKobo)}
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Printable Instant POS Receipt Banner */}
            <AnimatePresence>
                {receipt && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        className="rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/5 p-5 shadow-xl space-y-4"
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow">
                                    <CheckCircle2 className="h-6 w-6" />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                                        Campus POS Approved & Settled
                                    </p>
                                    <h4 className="text-base font-black">
                                        {receipt.shop.name} · {formatNaira(receipt.totalAmountKobo)}
                                    </h4>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => window.print()}
                                    className="whitespace-nowrap shrink-0"
                                >
                                    <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Receipt
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setReceipt(null)}
                                    className="whitespace-nowrap shrink-0"
                                >
                                    Dismiss
                                </Button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            <div className="rounded-xl bg-background border p-3 space-y-1">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground">Student & Tag</p>
                                <p className="font-black">{receipt.student.fullName}</p>
                                <p className="text-muted-foreground">{receipt.student.admissionNumber} · {receipt.student.classGrade}</p>
                                <p className="font-mono text-[11px]">New Pocket Bal: <strong className="text-emerald-600">{formatNaira(receipt.studentBalanceAfterKobo)}</strong></p>
                            </div>
                            <div className="rounded-xl bg-background border p-3 space-y-1">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground">Itemized Consumption</p>
                                {(receipt.items || []).map((it: any, idx: number) => (
                                    <div key={idx} className="flex justify-between gap-2">
                                        <span className="truncate">{it.qty}× {it.name}</span>
                                        <span className="font-mono font-bold shrink-0">{formatNaira(it.subtotalKobo)}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="rounded-xl bg-background border p-3 space-y-1">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground">Atomic Settlement & GL</p>
                                <p className="font-mono text-[11px] truncate">Ref: <strong>{receipt.reference}</strong></p>
                                <p className="font-mono text-[11px] truncate">GL: <strong>{receipt.glJournalRef || "Posted"}</strong></p>
                                <p className="text-[11px] text-muted-foreground">
                                    Vendor Net: <strong>{formatNaira(receipt.shopNetKobo)}</strong> (Fee {formatNaira(receipt.feeKobo)})
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Recent Campus POS Sales Stream */}
            {recentSales.length > 0 && (
                <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Receipt className="h-4 w-4 text-primary" />
                            <h3 className="text-sm font-black">Live Campus POS Feed</h3>
                        </div>
                        <span className="text-[11px] text-muted-foreground font-semibold">
                            Last {recentSales.length} contactless sales
                        </span>
                    </div>

                    {/* Mobile Cards */}
                    <div className="lg:hidden space-y-2.5">
                        {recentSales.slice(0, 8).map((tx) => (
                            <div key={tx.id} className="rounded-xl border p-3 bg-background/60 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-black truncate">{tx.student_name || "Student"}</span>
                                    <span className="text-xs font-black text-emerald-600 tabular-nums shrink-0">
                                        {formatNaira(tx.amount_kobo)}
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground truncate">{tx.item_summary || tx.narration}</p>
                                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                    <span>{tx.shop_name} · {tx.auth_method}</span>
                                    <span className="font-mono">{new Date(tx.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden lg:block overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b text-[10px] uppercase tracking-wider text-muted-foreground">
                                    <th className="text-left py-2 pr-3 font-black whitespace-nowrap">Reference</th>
                                    <th className="text-left py-2 px-3 font-black whitespace-nowrap">Student</th>
                                    <th className="text-left py-2 px-3 font-black whitespace-nowrap">Campus Shop</th>
                                    <th className="text-left py-2 px-3 font-black whitespace-nowrap">Items Purchased</th>
                                    <th className="text-left py-2 px-3 font-black whitespace-nowrap">Validation</th>
                                    <th className="text-right py-2 pl-3 font-black whitespace-nowrap">Amount</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {recentSales.slice(0, 10).map((tx) => (
                                    <tr key={tx.id} className="hover:bg-muted/30">
                                        <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap">{tx.reference}</td>
                                        <td className="py-2.5 px-3 font-bold whitespace-nowrap">{tx.student_name}</td>
                                        <td className="py-2.5 px-3 whitespace-nowrap">{tx.shop_name}</td>
                                        <td className="py-2.5 px-3 max-w-[260px] truncate text-muted-foreground">{tx.item_summary}</td>
                                        <td className="py-2.5 px-3 whitespace-nowrap">
                                            <Badge variant="outline" className="text-[10px] uppercase font-bold whitespace-nowrap">
                                                {String(tx.auth_method || "nfc_tap").replace("_", " ")}
                                            </Badge>
                                        </td>
                                        <td className="py-2.5 pl-3 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                            {formatNaira(tx.amount_kobo)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Mobile/Tablet Floating Cart Checkout Jump Pill */}
            {cart.length > 0 && (
                <button
                    type="button"
                    onClick={() =>
                        document.getElementById("campus-pos-checkout")?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                    className="xl:hidden fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2.5 text-xs font-black shadow-2xl border border-white/20 active:scale-95 transition-transform"
                >
                    <ShoppingCart className="h-4 w-4 shrink-0" />
                    <span>
                        {cart.reduce((s, i) => s + i.qty, 0)} item{cart.reduce((s, i) => s + i.qty, 0) === 1 ? "" : "s"} ·{" "}
                        {formatNaira(cartTotalKobo)}
                    </span>
                    <ArrowDown className="h-3.5 w-3.5 shrink-0" />
                </button>
            )}
        </div>
    )
}
