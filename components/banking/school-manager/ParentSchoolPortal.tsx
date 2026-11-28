"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
    GraduationCap,
    Receipt,
    Wifi,
    Plus,
    RefreshCw,
    Send,
    SlidersHorizontal,
    CheckCircle2,
    Printer,
    X,
    Users,
    Activity,
    ShieldCheck,
    Landmark,
    Eye,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { StudentNfcCard, formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { CampusPosTerminal } from "@/components/banking/school-manager/CampusPosTerminal"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { SchoolPersonaBar } from "@/components/banking/school-manager/SchoolPersonaBar"
import { toast } from "sonner"

type ParentTab = "children" | "fees" | "activity" | "pos"

const SHOP_CATEGORIES = [
    { id: "feeding", label: "Feeding", emoji: "🍛" },
    { id: "snacks", label: "Snacks", emoji: "🥧" },
    { id: "supplies", label: "Supplies", emoji: "📚" },
    { id: "uniforms", label: "Uniforms", emoji: "👔" },
    { id: "medical", label: "Sickbay", emoji: "🩹" },
]

export function ParentSchoolPortal() {
    const [loading, setLoading] = React.useState(true)
    const [data, setData] = React.useState<any>(null)
    const [tab, setTab] = React.useState<ParentTab>("children")
    const [selectedMainAccountId, setSelectedMainAccountId] = React.useState<string>("")
    const [previewParentId, setPreviewParentId] = React.useState<string>("")
    const [busyId, setBusyId] = React.useState<string | null>(null)

    // Modals & interactive flows
    const [fundChild, setFundChild] = React.useState<any>(null)
    const [fundNaira, setFundNaira] = React.useState("3000")
    const [showBulkFund, setShowBulkFund] = React.useState(false)
    const [bulkPerChildNaira, setBulkPerChildNaira] = React.useState("2500")
    const [showAddChild, setShowAddChild] = React.useState(false)
    const [addChildForm, setAddChildForm] = React.useState({
        schoolId: "",
        firstName: "",
        lastName: "",
        classGrade: "Primary 5",
        dailyLimitNaira: "3000",
        initialFundingNaira: "5000",
        studentPin: "1234",
        credentialType: "nfc_card",
    })
    const [controlChild, setControlChild] = React.useState<any>(null)
    const [ctrlForm, setCtrlForm] = React.useState({
        dailyLimitNaira: "5000",
        perTxLimitNaira: "2500",
        pinThresholdNaira: "1500",
        autoAllowanceNaira: "0",
        autoAllowanceFrequency: "none",
        newPin: "",
    })
    const [payInvoice, setPayInvoice] = React.useState<any>(null)
    const [payNaira, setPayNaira] = React.useState("")
    const [receipt, setReceipt] = React.useState<any>(null)
    const [pendingTapUid, setPendingTapUid] = React.useState<string | undefined>(undefined)
    const [replaceTagChild, setReplaceTagChild] = React.useState<any>(null)
    const [replaceTagType, setReplaceTagType] = React.useState("nfc_card")
    const [replaceTagUid, setReplaceTagUid] = React.useState("")

    const loadPortal = React.useCallback(async (overrideParent?: string) => {
        try {
            const targetParent = overrideParent !== undefined ? overrideParent : previewParentId
            const url = targetParent
                ? `/api/schools/parent-portal?parent_user_id=${encodeURIComponent(targetParent)}`
                : "/api/schools/parent-portal"
            const res = await fetch(url, { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Unable to load Family School Portal")
            setData(json)
            if (json.mainAccounts?.[0]) {
                setSelectedMainAccountId(String(json.mainAccounts[0].id))
            } else {
                setSelectedMainAccountId("")
            }
            if (json.activeParentUserId && !previewParentId) {
                setPreviewParentId(String(json.activeParentUserId))
            }
            if (json.schools?.[0]) {
                setAddChildForm((p) => (p.schoolId ? p : { ...p, schoolId: String(json.schools[0].id) }))
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setLoading(false)
        }
    }, [previewParentId])

    React.useEffect(() => {
        loadPortal()
    }, [loadPortal])

    // Close modals on Escape key
    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            setFundChild(null)
            setShowBulkFund(false)
            setShowAddChild(false)
            setControlChild(null)
            setPayInvoice(null)
            setReplaceTagChild(null)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [])

    const mainAccounts: any[] = data?.mainAccounts || []
    const children: any[] = data?.children || []
    const credentials: any[] = data?.credentials || []
    const invoices: any[] = data?.invoices || []
    const transactions: any[] = data?.transactions || []
    const schools: any[] = data?.schools || []
    const availableFamilies: any[] = data?.availableFamilies || []
    const summary = data?.summary || {}

    const activeMainAcc = mainAccounts.find((a) => String(a.id) === selectedMainAccountId) || mainAccounts[0]

    const handleFundSingle = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!fundChild || !activeMainAcc) return
        setBusyId(`fund_${fundChild.id}`)
        try {
            const res = await fetch("/api/schools/pocket/fund", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: fundChild.id,
                    source_account_id: activeMainAcc.id,
                    amount_naira: Number(fundNaira),
                    narration: `Parent Pocket Top-Up for ${fundChild.first_name}`,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Sent ₦${Number(fundNaira).toLocaleString()} to ${fundChild.first_name}'s Pocket Card!`)
            setFundChild(null)
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleBulkFundAll = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!activeMainAcc || children.length === 0) return
        setBusyId("bulk_fund")
        try {
            const res = await fetch("/api/schools/pocket/fund", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    source_account_id: activeMainAcc.id,
                    narration: "Weekly Family Allowance Run",
                    allocations: children.map((c) => ({
                        student_id: c.id,
                        amount_naira: Number(bulkPerChildNaira),
                    })),
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Disbursed ₦${Number(bulkPerChildNaira).toLocaleString()} each to ${json.fundedCount} child sub-account(s)!`)
            setShowBulkFund(false)
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleCategory = async (child: any, categoryId: string) => {
        const current: string[] = Array.isArray(child.allowed_categories) ? child.allowed_categories : []
        const next = current.includes(categoryId)
            ? current.filter((c) => c !== categoryId)
            : [...current, categoryId]
        setBusyId(`cat_${child.id}_${categoryId}`)
        try {
            const res = await fetch("/api/schools/students", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ student_id: child.id, allowed_categories: next }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`${categoryId.toUpperCase()} ${next.includes(categoryId) ? "enabled" : "blocked"} for ${child.first_name}`)
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleFreeze = async (childId: number, nextFrozen: boolean) => {
        setBusyId(`freeze_${childId}`)
        try {
            const res = await fetch("/api/schools/students", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ student_id: childId, is_frozen: nextFrozen }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(nextFrozen ? "Pocket card frozen instantly!" : "Pocket card active again!")
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleSaveControls = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!controlChild) return
        setBusyId(`ctrl_${controlChild.id}`)
        try {
            const res = await fetch("/api/schools/students", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: controlChild.id,
                    daily_spend_limit_naira: Number(ctrlForm.dailyLimitNaira),
                    per_tx_limit_naira: Number(ctrlForm.perTxLimitNaira),
                    pin_required_above_naira: Number(ctrlForm.pinThresholdNaira),
                    auto_allowance_naira: Number(ctrlForm.autoAllowanceNaira || 0),
                    auto_allowance_frequency: ctrlForm.autoAllowanceFrequency,
                    new_pin: ctrlForm.newPin || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Saved controls for ${controlChild.first_name}`)
            setControlChild(null)
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleAddChild = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!activeMainAcc) {
            toast.error("An active main MFB account is required first.")
            return
        }
        setBusyId("add_child")
        try {
            const res = await fetch("/api/schools/students", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    school_id: Number(addChildForm.schoolId),
                    parent_main_account_id: activeMainAcc.id,
                    first_name: addChildForm.firstName,
                    last_name: addChildForm.lastName,
                    class_grade: addChildForm.classGrade,
                    daily_spend_limit_naira: Number(addChildForm.dailyLimitNaira || 3000),
                    initial_funding_naira: Number(addChildForm.initialFundingNaira || 0),
                    student_pin: addChildForm.studentPin || "1234",
                    credential_type: addChildForm.credentialType,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Created pocket sub-account & NFC Smart Card for ${json.student.first_name}!`)
            setShowAddChild(false)
            setAddChildForm((p) => ({ ...p, firstName: "", lastName: "" }))
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handlePayFee = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!payInvoice || !activeMainAcc) return
        setBusyId(`pay_${payInvoice.id}`)
        try {
            const res = await fetch("/api/schools/fees", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    invoice_id: payInvoice.id,
                    source_account_id: activeMainAcc.id,
                    amount_naira: payNaira ? Number(payNaira) : undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            setReceipt(json.receipt)
            setPayInvoice(null)
            toast.success(`School fees paid! Receipt ${json.receipt.reference}`)
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleReplaceChildTag = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!replaceTagChild) return
        setBusyId(`replace_tag_${replaceTagChild.id}`)
        try {
            const res = await fetch("/api/schools/credentials", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: replaceTagChild.id,
                    credential_type: replaceTagType,
                    tag_uid: replaceTagUid || undefined,
                    revoke_existing_same_type: true,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Issued new ${json.credential.display_label} (${json.credential.tag_uid}) & revoked previous tag!`)
            setReplaceTagChild(null)
            setReplaceTagUid("")
            await loadPortal()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    return (
        <div className="w-full min-w-0 space-y-6">
            <BankPageHeader
                badge="Family & School Banking Hub"
                livePill={`${children.length} Child Sub-Account${children.length === 1 ? "" : "s"}`}
                liveTone="emerald"
                title="School Manager & Kids Pocket Accounts"
                subtitle="Fund your children's contactless NFC pocket sub-accounts from your main MFB account, control what campus shops they can spend at, and settle termly school fees & dues in one click."
                actions={
                    <>
                        {children.length > 0 && (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setShowBulkFund(true)}
                                className="h-9 font-bold whitespace-nowrap shrink-0"
                            >
                                <Send className="h-3.5 w-3.5 mr-1.5" /> Fund All Kids
                            </Button>
                        )}
                        <Button
                            size="sm"
                            onClick={() => setShowAddChild(true)}
                            className="h-9 font-bold whitespace-nowrap shrink-0"
                        >
                            <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Child Profile
                        </Button>
                    </>
                }
            />

            {/* Multi-Stakeholder Persona Switcher */}
            <SchoolPersonaBar onPersonaChanged={() => loadPortal()} />

            {/* Admin Family Preview Bar (only shown to Bank Admins previewing parent experience) */}
            {data?.adminPreviewMode && availableFamilies.length > 0 && (
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 min-w-0">
                        <Eye className="h-4 w-4 shrink-0" />
                        <span className="font-bold leading-snug">
                            Admin Family Preview Mode — Inspecting live Parent Banking view for an enrolled family
                        </span>
                    </div>
                    <select
                        aria-label="Switch Previewed Parent Family"
                        value={previewParentId}
                        onChange={(e) => {
                            const nextId = e.target.value
                            setPreviewParentId(nextId)
                            setLoading(true)
                            loadPortal(nextId)
                        }}
                        className="h-8 rounded-lg border border-amber-500/40 bg-background px-2.5 text-xs font-bold max-w-full sm:max-w-[260px] min-w-0"
                    >
                        {availableFamilies.map((f) => (
                            <option key={f.parent_user_id} value={f.parent_user_id}>
                                {f.parent_name} ({f.children_count} kids)
                            </option>
                        ))}
                    </select>
                </div>
            )}

            {/* Parent Main Account Control Strip */}
            <div className="rounded-2xl border bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 text-white p-4 sm:p-5 shadow-xl overflow-hidden">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2">
                            <Landmark className="h-4 w-4 text-emerald-300 shrink-0" />
                            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-300">
                                Parent Primary Funding Account
                            </span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
                            <p className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums">
                                {formatNaira(activeMainAcc?.balance ?? summary.totalMainBalanceKobo)}
                            </p>
                            {mainAccounts.length > 0 && (
                                <select
                                    aria-label="Select Parent Main MFB Account"
                                    value={selectedMainAccountId}
                                    onChange={(e) => setSelectedMainAccountId(e.target.value)}
                                    className="h-8 rounded-lg bg-white/10 border border-white/20 px-2.5 text-xs font-bold text-white max-w-full min-w-0 truncate"
                                >
                                    {mainAccounts.map((acc) => (
                                        <option key={acc.id} value={String(acc.id)} className="text-slate-900">
                                            {acc.account_type} · {acc.account_number} ({formatNaira(acc.balance)})
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                        <p className="text-xs text-white/75 leading-relaxed">
                            Powers instant pocket-money sub-account transfers AND direct school tuition settlements with zero teller queues.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 shrink-0">
                        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 flex sm:flex-col items-center justify-between sm:justify-center text-center min-w-0">
                            <p className="text-[10px] uppercase font-bold text-white/75">Kids Float</p>
                            <p className="text-sm sm:text-base font-black text-emerald-300 tabular-nums truncate">
                                {formatNaira(summary.totalChildrenPocketKobo)}
                            </p>
                        </div>
                        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 flex sm:flex-col items-center justify-between sm:justify-center text-center min-w-0">
                            <p className="text-[10px] uppercase font-bold text-white/75">Fees Due</p>
                            <p className="text-sm sm:text-base font-black text-amber-300 tabular-nums truncate">
                                {formatNaira(summary.totalPendingFeesKobo)}
                            </p>
                        </div>
                        <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 flex sm:flex-col items-center justify-between sm:justify-center text-center min-w-0">
                            <p className="text-[10px] uppercase font-bold text-white/75">NFC Tags</p>
                            <p className="text-sm sm:text-base font-black text-sky-300 tabular-nums truncate">
                                {summary.activeTagsCount ?? 0} Active
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Fee Payment E-Receipt */}
            <AnimatePresence>
                {receipt && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">
                                    Verified School Fee E-Receipt · {receipt.reference}
                                </p>
                                <p className="text-xs sm:text-sm font-bold leading-snug">
                                    Paid <strong>{formatNaira(receipt.paidAmountKobo)}</strong> for {receipt.studentName} to{" "}
                                    {receipt.schoolName} ({receipt.schoolNuban})
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <Button size="sm" variant="outline" onClick={() => window.print()} className="whitespace-nowrap shrink-0">
                                <Printer className="h-3.5 w-3.5 mr-1" /> Print Receipt
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setReceipt(null)} className="whitespace-nowrap shrink-0">
                                Dismiss
                            </Button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Parent Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/80">
                {[
                    { id: "children", label: `Children & NFC Cards (${children.length})`, icon: Users },
                    { id: "fees", label: `School Fees & Dues (${invoices.length})`, icon: Receipt },
                    { id: "activity", label: "Live Campus Spend", icon: Activity },
                    { id: "pos", label: "Test Campus POS Tap", icon: Wifi },
                ].map((t) => {
                    const Icon = t.icon
                    const active = tab === t.id
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id as ParentTab)}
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

            {loading ? (
                <div className="p-12 text-center">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
            ) : (
                <>
                    {/* TAB 1: CHILDREN POCKET SUB-ACCOUNTS & NFC CARDS */}
                    {tab === "children" && (
                        children.length === 0 ? (
                            <div className="rounded-2xl border bg-card p-10 text-center space-y-3">
                                <GraduationCap className="h-10 w-10 mx-auto text-primary/70" />
                                <h3 className="text-base font-black">No Children Linked Yet</h3>
                                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                                    Link your child&apos;s school profile to open a ring-fenced pocket-money sub-account with an instant NFC Smart Card & parental spending limits.
                                </p>
                                <Button onClick={() => setShowAddChild(true)} className="font-bold">
                                    <Plus className="h-4 w-4 mr-1.5" /> Enroll First Child
                                </Button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {children.map((child) => {
                                    const cred =
                                        credentials.find((c) => Number(c.student_id) === Number(child.id) && c.status === "active") ||
                                        credentials.find((c) => Number(c.student_id) === Number(child.id))
                                    const dailyCap = Number(child.daily_spend_limit_kobo || 1)
                                    const spentToday = Number(child.spent_today_kobo || 0)
                                    const pct = Math.min(100, Math.round((spentToday / dailyCap) * 100))
                                    const allowedCats: string[] = Array.isArray(child.allowed_categories) ? child.allowed_categories : []

                                    return (
                                        <div key={child.id} className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-4">
                                            <StudentNfcCard
                                                data={{
                                                    studentId: Number(child.id),
                                                    fullName: `${child.first_name} ${child.last_name}`,
                                                    classGrade: child.class_grade,
                                                    houseGroup: child.house_group,
                                                    admissionNumber: child.admission_number,
                                                    schoolName: child.school_name,
                                                    schoolCode: child.school_code,
                                                    schoolAccent: child.school_accent,
                                                    avatarColor: child.avatar_color,
                                                    pocketNuban: child.pocket_nuban,
                                                    balanceKobo: Number(child.live_pocket_balance_kobo || 0),
                                                    isFrozen: Boolean(child.is_frozen),
                                                    credential: cred || null,
                                                }}
                                                onFundClick={() => {
                                                    setFundChild(child)
                                                    setFundNaira("3000")
                                                }}
                                                onToggleFreeze={(next) => handleToggleFreeze(Number(child.id), next)}
                                                onSimulateTap={(uid) => {
                                                    setPendingTapUid(uid)
                                                    setTab("pos")
                                                }}
                                                busy={busyId === `freeze_${child.id}`}
                                            />

                                            {/* Daily Cap Progress + Limits & Lost Tag Actions */}
                                            <div className="rounded-xl bg-muted/40 border p-3 space-y-2">
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <span className="font-bold text-muted-foreground">Daily Campus Spend</span>
                                                    <span className="font-black tabular-nums">
                                                        {formatNaira(spentToday)} / {formatNaira(dailyCap)}
                                                    </span>
                                                </div>
                                                <div className="h-2 rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full transition-all ${pct > 85 ? "bg-rose-500" : "bg-emerald-500"}`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                                    <span>PIN above {formatNaira(child.pin_required_above_kobo)}</span>
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setReplaceTagChild(child)
                                                                setReplaceTagType(cred?.credential_type || "nfc_card")
                                                                setReplaceTagUid("")
                                                            }}
                                                            className="text-amber-600 dark:text-amber-400 font-bold hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                                                        >
                                                            <Wifi className="h-3 w-3 rotate-90" /> Replace NFC Tag
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setControlChild(child)
                                                                setCtrlForm({
                                                                    dailyLimitNaira: String(Math.round(Number(child.daily_spend_limit_kobo || 500000) / 100)),
                                                                    perTxLimitNaira: String(Math.round(Number(child.per_tx_limit_kobo || 250000) / 100)),
                                                                    pinThresholdNaira: String(Math.round(Number(child.pin_required_above_kobo || 150000) / 100)),
                                                                    autoAllowanceNaira: String(Math.round(Number(child.auto_allowance_kobo || 0) / 100)),
                                                                    autoAllowanceFrequency: child.auto_allowance_frequency || "none",
                                                                    newPin: "",
                                                                })
                                                            }}
                                                            className="text-primary font-bold hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                                                        >
                                                            <SlidersHorizontal className="h-3 w-3" /> Limits & PIN
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Live One-Tap Campus Category Switches */}
                                            <div className="space-y-1.5">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                                    Allowed Campus Shops (Tap to Toggle)
                                                </p>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {SHOP_CATEGORIES.map((cat) => {
                                                        const on = allowedCats.includes(cat.id)
                                                        return (
                                                            <button
                                                                key={cat.id}
                                                                type="button"
                                                                disabled={busyId === `cat_${child.id}_${cat.id}`}
                                                                onClick={() => handleToggleCategory(child, cat.id)}
                                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-all whitespace-nowrap shrink-0 ${
                                                                    on
                                                                        ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-400"
                                                                        : "bg-muted/40 border-border text-muted-foreground line-through opacity-75"
                                                                }`}
                                                            >
                                                                <span>{cat.emoji}</span> {cat.label}
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )
                    )}

                    {/* TAB 2: SCHOOL FEES & DUES */}
                    {tab === "fees" && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {invoices.length === 0 ? (
                                <div className="lg:col-span-2 rounded-2xl border bg-card p-10 text-center text-xs text-muted-foreground">
                                    No school fee invoices pending right now.
                                </div>
                            ) : (
                                invoices.map((inv) => {
                                    const rem = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
                                    return (
                                        <div key={inv.id} className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="text-[11px] font-mono text-muted-foreground">{inv.invoice_ref}</p>
                                                    <h3 className="text-base font-black truncate">
                                                        {inv.first_name} {inv.last_name} · {inv.term}
                                                    </h3>
                                                    <p className="text-xs text-muted-foreground truncate">
                                                        {inv.school_name} ({inv.class_grade}) · NUBAN {inv.settlement_nuban}
                                                    </p>
                                                </div>
                                                <Badge
                                                    variant={inv.status === "paid" ? "default" : inv.status === "partial" ? "secondary" : "destructive"}
                                                    className="uppercase text-[10px] font-black whitespace-nowrap shrink-0"
                                                >
                                                    {inv.status}
                                                </Badge>
                                            </div>

                                            <div className="rounded-xl bg-muted/40 border p-3 space-y-1.5 text-xs">
                                                {(inv.line_items || []).map((li: any, idx: number) => (
                                                    <div key={idx} className="flex items-center justify-between gap-2">
                                                        <span className="truncate">{li.title}</span>
                                                        <span className="font-mono font-bold shrink-0">{formatNaira(li.amountKobo)}</span>
                                                    </div>
                                                ))}
                                                <div className="border-t pt-1.5 flex flex-wrap items-center justify-between gap-1 font-black">
                                                    <span>Total / Paid</span>
                                                    <span className="tabular-nums">
                                                        {formatNaira(inv.total_amount_kobo)} ·{" "}
                                                        <span className="text-emerald-600 dark:text-emerald-400">
                                                            {formatNaira(inv.paid_amount_kobo)} paid
                                                        </span>
                                                    </span>
                                                </div>
                                            </div>

                                            {inv.status !== "paid" ? (
                                                <Button
                                                    onClick={() => {
                                                        setPayInvoice(inv)
                                                        setPayNaira(String(Math.round(rem / 100)))
                                                    }}
                                                    className="w-full h-10 font-black whitespace-nowrap shrink-0"
                                                >
                                                    Pay {formatNaira(rem)} from Main Account
                                                </Button>
                                            ) : (
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-500/10 rounded-xl px-3 py-2">
                                                    <span className="flex items-center gap-1.5">
                                                        <ShieldCheck className="h-4 w-4 shrink-0" /> Paid in Full
                                                    </span>
                                                    <span className="font-mono text-[11px] truncate">{inv.last_payment_ref}</span>
                                                </div>
                                            )}
                                        </div>
                                    )
                                })
                            )}
                        </div>
                    )}

                    {/* TAB 3: LIVE CAMPUS SPEND FEED */}
                    {tab === "activity" && (
                        <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                            <h3 className="text-sm font-black">Real-Time Children Spend & Allowance Timeline</h3>
                            {transactions.length === 0 ? (
                                <p className="text-xs text-muted-foreground py-8 text-center">No campus transactions recorded yet.</p>
                            ) : (
                                <div className="divide-y divide-border/60">
                                    {transactions.map((tx) => {
                                        const isDebit = tx.tx_type === "pos_purchase" || tx.tx_type === "fee_payment"
                                        return (
                                            <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-xs font-black">{tx.student_name}</span>
                                                        <Badge variant="outline" className="text-[10px] uppercase font-bold whitespace-nowrap">
                                                            {String(tx.tx_type).replace("_", " ")}
                                                        </Badge>
                                                        {tx.shop_name && (
                                                            <span className="text-[11px] font-semibold text-primary truncate">{tx.shop_name}</span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground line-clamp-2 sm:truncate mt-0.5">
                                                        {tx.item_summary || tx.narration}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground font-mono">
                                                        {new Date(tx.created_at).toLocaleString()} · {String(tx.auth_method || "").replace("_", " ")}
                                                    </p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className={`text-sm font-black tabular-nums ${isDebit ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                        {isDebit ? "-" : "+"}
                                                        {formatNaira(tx.amount_kobo)}
                                                    </p>
                                                    {tx.balance_after_kobo !== null && (
                                                        <p className="text-[10px] text-muted-foreground font-mono">
                                                            Bal: {formatNaira(tx.balance_after_kobo)}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 4: LIVE CAMPUS POS TAP TEST */}
                    {tab === "pos" && (
                        <CampusPosTerminal initialTapIdentifier={pendingTapUid} onSaleComplete={loadPortal} />
                    )}
                </>
            )}

            {/* ============ PARENT MODALS (Full-Viewport Portal Backdrops) ============ */}
            {fundChild && (
                <SchoolModal
                    title={`Top Up ${fundChild.first_name}'s Pocket Card`}
                    subtitle={`Debits Main NUBAN ${activeMainAcc?.account_number || "—"} → Pocket ${fundChild.pocket_nuban}`}
                    onClose={() => setFundChild(null)}
                    maxWidth="md"
                >
                    <form onSubmit={handleFundSingle} className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                            {["1000", "2500", "5000", "10000"].map((v) => (
                                <button
                                    key={v}
                                    type="button"
                                    onClick={() => setFundNaira(v)}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-black ${
                                        fundNaira === v ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40"
                                    }`}
                                >
                                    ₦{Number(v).toLocaleString()}
                                </button>
                            ))}
                        </div>
                        <Input required type="number" min="100" value={fundNaira} onChange={(e) => setFundNaira(e.target.value)} className="h-11 text-lg font-black" />
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setFundChild(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Send Pocket Money</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showBulkFund && (
                <SchoolModal
                    title={`Bulk Fund All ${children.length} Children`}
                    subtitle="Send equal pocket money allowance to all linked children in one step."
                    onClose={() => setShowBulkFund(false)}
                    maxWidth="md"
                >
                    <form onSubmit={handleBulkFundAll} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Amount Per Child (₦)</label>
                            <Input required type="number" min="100" value={bulkPerChildNaira} onChange={(e) => setBulkPerChildNaira(e.target.value)} className="mt-1 h-10 text-base font-black" />
                            <p className="text-[11px] text-muted-foreground mt-1">
                                Total debit from {activeMainAcc?.account_number}:{" "}
                                <strong>₦{(Number(bulkPerChildNaira || 0) * children.length).toLocaleString()}</strong>
                            </p>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowBulkFund(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "bulk_fund"}>Disburse Allowances</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {controlChild && (
                <SchoolModal
                    title={`Limits & PIN · ${controlChild.first_name}`}
                    subtitle="Protect campus taps with daily limits & 4-digit PIN rules."
                    onClose={() => setControlChild(null)}
                    maxWidth="md"
                >
                    <form onSubmit={handleSaveControls} className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Daily Spend Cap (₦)</label>
                                <Input type="number" value={ctrlForm.dailyLimitNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, dailyLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Per-Purchase Cap (₦)</label>
                                <Input type="number" value={ctrlForm.perTxLimitNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, perTxLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Require PIN Above (₦)</label>
                                <Input type="number" value={ctrlForm.pinThresholdNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, pinThresholdNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">New 4-Digit PIN</label>
                                <Input maxLength={4} value={ctrlForm.newPin} onChange={(e) => setCtrlForm((p) => ({ ...p, newPin: e.target.value.replace(/\D/g, "").slice(0, 4) }))} placeholder="Keep current" className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setControlChild(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Save Controls</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {payInvoice && (
                <SchoolModal
                    title={`Pay School Fees · ${payInvoice.first_name}`}
                    subtitle={`${payInvoice.school_name} · Direct MFB Settlement (${payInvoice.settlement_nuban})`}
                    onClose={() => setPayInvoice(null)}
                    maxWidth="md"
                >
                    <form onSubmit={handlePayFee} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Amount to Pay Now (₦ — full or installment)</label>
                            <Input required type="number" min="100" value={payNaira} onChange={(e) => setPayNaira(e.target.value)} className="mt-1 h-11 text-lg font-black" />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setPayInvoice(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Confirm Fee Payment</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showAddChild && (
                <SchoolModal
                    title="Enroll Child & Issue NFC Pocket Card"
                    subtitle="Opens a dedicated student sub-account linked to your main MFB account."
                    onClose={() => setShowAddChild(false)}
                    maxWidth="md"
                >
                    <form onSubmit={handleAddChild} className="space-y-3">
                        <div>
                            <label className="text-[11px] font-bold">School *</label>
                            <select required value={addChildForm.schoolId} onChange={(e) => setAddChildForm((p) => ({ ...p, schoolId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                {schools.map((s) => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">First Name *</label>
                                <Input required value={addChildForm.firstName} onChange={(e) => setAddChildForm((p) => ({ ...p, firstName: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Last Name *</label>
                                <Input required value={addChildForm.lastName} onChange={(e) => setAddChildForm((p) => ({ ...p, lastName: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                            <div>
                                <label className="text-[11px] font-bold">Class</label>
                                <Input required value={addChildForm.classGrade} onChange={(e) => setAddChildForm((p) => ({ ...p, classGrade: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Daily Cap (₦)</label>
                                <Input type="number" value={addChildForm.dailyLimitNaira} onChange={(e) => setAddChildForm((p) => ({ ...p, dailyLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Start Fund (₦)</label>
                                <Input type="number" value={addChildForm.initialFundingNaira} onChange={(e) => setAddChildForm((p) => ({ ...p, initialFundingNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowAddChild(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "add_child"}>Open Sub-Account & NFC Card</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {replaceTagChild && (
                <SchoolModal
                    title={`Replace NFC Card / Tag · ${replaceTagChild.first_name}`}
                    subtitle="Revokes the lost tag of the same type and immediately issues a signed replacement."
                    onClose={() => setReplaceTagChild(null)}
                    maxWidth="md"
                >
                    <form onSubmit={handleReplaceChildTag} className="space-y-3">
                        <div>
                            <label className="text-[11px] font-bold">Replacement Form Factor</label>
                            <select
                                value={replaceTagType}
                                onChange={(e) => setReplaceTagType(e.target.value)}
                                className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold"
                            >
                                <option value="nfc_card">Contactless NFC Smart Card</option>
                                <option value="nfc_wristband">NFC Silicone Wristband</option>
                                <option value="rfid_tag">RFID Keyfob Tag</option>
                                <option value="qr_badge">Signed Digital QR Badge</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Custom Hardware UID (Optional)</label>
                            <Input
                                value={replaceTagUid}
                                onChange={(e) => setReplaceTagUid(e.target.value)}
                                placeholder="Leave blank to auto-generate ISO 14443A UID"
                                className="mt-1 h-9 text-xs font-mono"
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setReplaceTagChild(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Revoke Old & Issue New Tag</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}
        </div>
    )
}
