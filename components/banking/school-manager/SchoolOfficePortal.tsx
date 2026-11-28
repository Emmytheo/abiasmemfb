"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import {
    Building2,
    Briefcase,
    UserCheck,
    HeartPulse,
    Plus,
    RefreshCw,
    Download,
    Send,
    CheckCircle2,
    AlertTriangle,
    Radio,
    FileSpreadsheet,
    Users,
    Store,
    Wallet,
    GraduationCap,
    Utensils,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { StudentNfcCard, formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { SchoolPersonaBar } from "@/components/banking/school-manager/SchoolPersonaBar"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { getSchoolGradientStyle } from "@/components/banking/school-manager/school-gradients"
import { toast } from "sonner"

type OfficeDesk = "executive" | "bursar" | "registrar" | "welfare"

export function SchoolOfficePortal() {
    const searchParams = useSearchParams()
    const initialDesk = (searchParams?.get("desk") as OfficeDesk) || "executive"

    const [loading, setLoading] = React.useState(true)
    const [data, setData] = React.useState<any>(null)
    const [desk, setDesk] = React.useState<OfficeDesk>(
        ["executive", "bursar", "registrar", "welfare"].includes(initialDesk) ? initialDesk : "executive"
    )
    const [selectedSchoolId, setSelectedSchoolId] = React.useState<string>("")
    const [busy, setBusy] = React.useState<string | null>(null)
    const [studentSearch, setStudentSearch] = React.useState("")

    // Modals
    const [showPayoutModal, setShowPayoutModal] = React.useState(false)
    const [payoutForm, setPayoutForm] = React.useState({
        amountNaira: "50000",
        destinationBank: "First Bank Nigeria",
        destinationAccount: "2034819201",
        destinationName: "",
        narration: "Second Term School Operating Remittance",
    })
    const [showFeeModal, setShowFeeModal] = React.useState(false)
    const [feeForm, setFeeForm] = React.useState({ title: "", category: "tuition", amountNaira: "15000", isMandatory: true })
    const [showWelfareModal, setShowWelfareModal] = React.useState(false)
    const [welfareForm, setWelfareForm] = React.useState({ studentId: "", noteType: "feeding", severity: "info", message: "" })
    const [showStaffModal, setShowStaffModal] = React.useState(false)
    const [staffForm, setStaffForm] = React.useState({
        displayName: "",
        email: "",
        phone: "",
        officeRole: "school_bursar",
        officeTitle: "",
    })
    const [issueNfcStudent, setIssueNfcStudent] = React.useState<any>(null)
    const [nfcType, setNfcType] = React.useState("nfc_card")
    const [nfcUid, setNfcUid] = React.useState("")

    const loadOffice = React.useCallback(async (overrideSid?: string) => {
        setLoading(true)
        try {
            const sid = overrideSid !== undefined ? overrideSid : selectedSchoolId
            const url = sid ? `/api/schools/office?school_id=${encodeURIComponent(sid)}` : "/api/schools/office"
            const res = await fetch(url, { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Unable to load School Management Office")
            setData(json)
            if (json.school?.id) {
                setSelectedSchoolId(String(json.school.id))
                setPayoutForm((p) => (p.destinationName ? p : { ...p, destinationName: `${json.school.name} Operating Account` }))
            }
            if (json.students?.[0]) {
                setWelfareForm((p) => (p.studentId ? p : { ...p, studentId: String(json.students[0].id) }))
            }
            // Auto-focus desk based on active persona office role
            const role = json.activePersona?.officeRole
            if (role === "school_bursar") setDesk("bursar")
            else if (role === "school_registrar") setDesk("registrar")
            else if (role === "school_welfare") setDesk("welfare")
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setLoading(false)
        }
    }, [selectedSchoolId])

    React.useEffect(() => {
        loadOffice()
    }, [loadOffice])

    const school = data?.school
    const schools: any[] = data?.schools || []
    const summary = data?.summary || {}
    const students: any[] = data?.students || []
    const invoices: any[] = data?.invoices || []
    const feeItems: any[] = data?.feeItems || []
    const shops: any[] = data?.shops || []
    const credentials: any[] = data?.credentials || []
    const payouts: any[] = data?.payouts || []
    const welfareNotes: any[] = data?.welfareNotes || []
    const officeStaff: any[] = data?.officeStaff || []
    const classBreakdown: any[] = data?.classBreakdown || []

    const filteredStudents = React.useMemo(() => {
        if (!studentSearch.trim()) return students
        const q = studentSearch.toLowerCase()
        return students.filter(
            (s) =>
                `${s.first_name} ${s.last_name}`.toLowerCase().includes(q) ||
                String(s.admission_number || "").toLowerCase().includes(q) ||
                String(s.class_grade || "").toLowerCase().includes(q)
        )
    }, [students, studentSearch])

    const handleBursaryPayout = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!school) return
        setBusy("payout")
        try {
            const res = await fetch("/api/schools/payouts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    entity_type: "school",
                    school_id: school.id,
                    amount_naira: Number(payoutForm.amountNaira),
                    destination_bank: payoutForm.destinationBank,
                    destination_account: payoutForm.destinationAccount,
                    destination_name: payoutForm.destinationName,
                    narration: payoutForm.narration,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Settled ₦${Number(payoutForm.amountNaira).toLocaleString()} (${json.payout.reference})`)
            setShowPayoutModal(false)
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleCreateFeeItem = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!school) return
        setBusy("fee")
        try {
            const res = await fetch("/api/schools/office", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "create_fee_item",
                    school_id: school.id,
                    title: feeForm.title,
                    category: feeForm.category,
                    amount_naira: Number(feeForm.amountNaira),
                    is_mandatory: feeForm.isMandatory,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Added "${feeForm.title}" to school fee schedule!`)
            setShowFeeModal(false)
            setFeeForm({ title: "", category: "tuition", amountNaira: "15000", isMandatory: true })
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleGenerateInvoices = async () => {
        if (!school) return
        setBusy("gen_inv")
        try {
            const res = await fetch("/api/schools/office", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "generate_invoices", school_id: school.id, include_optional: true }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Generated ${json.generatedCount} new termly fee invoice(s)!`)
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleAddWelfareNote = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!school) return
        setBusy("welfare")
        try {
            const res = await fetch("/api/schools/office", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "add_welfare_note",
                    school_id: school.id,
                    student_id: Number(welfareForm.studentId),
                    note_type: welfareForm.noteType,
                    severity: welfareForm.severity,
                    message: welfareForm.message,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success("Welfare / nutrition note logged and shared with Principal & Parent!")
            setShowWelfareModal(false)
            setWelfareForm((p) => ({ ...p, message: "" }))
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleAssignStaff = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!school) return
        setBusy("staff")
        try {
            const res = await fetch("/api/schools/personas", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    display_name: staffForm.displayName,
                    email: staffForm.email,
                    phone: staffForm.phone,
                    office_role: staffForm.officeRole,
                    office_title: staffForm.officeTitle || undefined,
                    school_id: school.id,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Assigned ${staffForm.displayName} to ${school.name}!`)
            setShowStaffModal(false)
            setStaffForm({ displayName: "", email: "", phone: "", officeRole: "school_bursar", officeTitle: "" })
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleIssueTag = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!issueNfcStudent) return
        setBusy("nfc")
        try {
            const res = await fetch("/api/schools/credentials", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: issueNfcStudent.id,
                    credential_type: nfcType,
                    tag_uid: nfcUid || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Issued ${json.credential.display_label} (${json.credential.tag_uid})`)
            setIssueNfcStudent(null)
            setNfcUid("")
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const handleToggleShop = async (shopId: number, nextStatus: "active" | "suspended") => {
        setBusy(`shop_${shopId}`)
        try {
            const res = await fetch("/api/schools/office", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "toggle_shop_status", shop_id: shopId, status: nextStatus }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Campus vendor marked ${nextStatus.toUpperCase()}`)
            await loadOffice(String(school.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(null)
        }
    }

    const exportBursaryCsv = () => {
        const rows = [
            ["Invoice Ref", "Student", "Admission #", "Class", "Parent", "Total (NGN)", "Paid (NGN)", "Balance (NGN)", "Status"],
            ...invoices.map((i) => [
                i.invoice_ref,
                `${i.first_name} ${i.last_name}`,
                i.admission_number,
                i.class_grade,
                i.parent_name,
                (Number(i.total_amount_kobo) / 100).toFixed(2),
                (Number(i.paid_amount_kobo) / 100).toFixed(2),
                (Math.max(0, Number(i.total_amount_kobo) - Number(i.paid_amount_kobo)) / 100).toFixed(2),
                i.status,
            ]),
        ]
        const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `${school?.code || "school"}-bursary-ledger.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    return (
        <div className="w-full min-w-0 space-y-5">
            <BankPageHeader
                badge="School Management & Related Offices"
                livePill={school ? `${school.code} · ${school.current_term}` : "Institutional Desk"}
                liveTone="emerald"
                title={school ? `${school.name} — Offices` : "School Management Portal"}
                subtitle="Dedicated institutional workspaces for the Principal/Director, Bursar/Accounts Office, Registrar/Smart ID Desk, and School Welfare/Matron Nutrition Desk."
                actions={
                    <>
                        {schools.length > 1 && (
                            <select
                                aria-label="Switch Partner School"
                                value={selectedSchoolId}
                                onChange={(e) => {
                                    setSelectedSchoolId(e.target.value)
                                    loadOffice(e.target.value)
                                }}
                                className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-bold max-w-full sm:max-w-[240px] min-w-0"
                            >
                                {schools.map((sc) => (
                                    <option key={sc.id} value={String(sc.id)}>
                                        {sc.name} ({sc.code})
                                    </option>
                                ))}
                            </select>
                        )}
                        <Button size="sm" variant="outline" onClick={() => loadOffice()} className="h-9 whitespace-nowrap shrink-0">
                            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Sync
                        </Button>
                    </>
                }
            />

            <SchoolPersonaBar onPersonaChanged={() => loadOffice()} />

            {loading || !school ? (
                <div className="rounded-2xl border bg-card p-12 text-center">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
            ) : (
                <>
                    {/* School Settlement Hero Banner */}
                    <div style={getSchoolGradientStyle(school.logo_accent)} className="rounded-2xl p-5 text-white shadow-xl">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-black uppercase tracking-wider">
                                        {school.code} · MFB Corporate Settlement
                                    </span>
                                    <span className="text-xs font-semibold text-white/85">
                                        NUBAN <strong className="font-mono">{school.settlement_nuban}</strong>
                                    </span>
                                </div>
                                <p className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums">
                                    {formatNaira(summary.settlementBalanceKobo)}
                                </p>
                                <p className="text-xs text-white/85">
                                    {school.name} · {summary.feeCollectionPct ?? 0}% Term Fees Collected · Est. POS Commission{" "}
                                    <strong>{formatNaira(summary.schoolCommissionEstKobo)}</strong>
                                </p>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
                                <div className="rounded-xl bg-black/20 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">Students</p>
                                    <p className="text-base font-black">{summary.studentsCount}</p>
                                </div>
                                <div className="rounded-xl bg-black/20 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">Unpaid Inv</p>
                                    <p className="text-base font-black text-amber-200">{summary.unpaidCount}</p>
                                </div>
                                <div className="rounded-xl bg-black/20 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">Fed (24h)</p>
                                    <p className="text-base font-black text-emerald-200">
                                        {summary.studentsFedLast24h}/{summary.studentsCount}
                                    </p>
                                </div>
                                <div className="rounded-xl bg-black/20 border border-white/15 px-3 py-2 text-center">
                                    <p className="text-[10px] uppercase font-bold text-white/75">POS Shops</p>
                                    <p className="text-base font-black">{summary.shopsCount}</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 4 School Management Office Desks */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/80">
                        {[
                            { id: "executive", label: "Principal / Executive", icon: Building2 },
                            { id: "bursar", label: "Bursary & Accounts", icon: Briefcase },
                            { id: "registrar", label: "Registrar & NFC IDs", icon: UserCheck },
                            { id: "welfare", label: "Welfare & Feeding Desk", icon: HeartPulse },
                        ].map((d) => {
                            const Icon = d.icon
                            const active = desk === d.id
                            return (
                                <button
                                    key={d.id}
                                    type="button"
                                    onClick={() => setDesk(d.id as OfficeDesk)}
                                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                                        active
                                            ? "bg-primary text-primary-foreground shadow-sm"
                                            : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                    }`}
                                >
                                    <Icon className="h-3.5 w-3.5 shrink-0" />
                                    {d.label}
                                </button>
                            )
                        })}
                    </div>

                    {/* DESK 1: PRINCIPAL / EXECUTIVE */}
                    {desk === "executive" && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                            <div className="lg:col-span-7 space-y-4">
                                {/* Class-by-class Fee Collection */}
                                <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                    <h3 className="text-sm font-black">Fee Collection Performance by Class</h3>
                                    {classBreakdown.length === 0 ? (
                                        <p className="text-xs text-muted-foreground">No term invoices generated yet.</p>
                                    ) : (
                                        <div className="space-y-3">
                                            {classBreakdown.map((cb) => {
                                                const pct = cb.billedKobo > 0 ? Math.round((cb.paidKobo / cb.billedKobo) * 100) : 0
                                                return (
                                                    <div key={cb.classGrade} className="space-y-1">
                                                        <div className="flex flex-wrap justify-between gap-1 text-xs">
                                                            <span className="font-bold">{cb.classGrade} ({cb.students} inv)</span>
                                                            <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                                {pct}% · {formatNaira(cb.paidKobo)} / {formatNaira(cb.billedKobo)}
                                                            </span>
                                                        </div>
                                                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                                                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Approved On-Campus Vendors */}
                                <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                    <h3 className="text-sm font-black">Approved Campus Shops & POS Vendors</h3>
                                    <div className="space-y-2.5">
                                        {shops.map((sh) => (
                                            <div key={sh.id} className="rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <p className="text-xs font-black truncate">{sh.name}</p>
                                                        <Badge variant="outline" className="text-[9px] uppercase font-bold">{sh.category}</Badge>
                                                    </div>
                                                    <p className="text-[11px] text-muted-foreground truncate">
                                                        {sh.operator_name} · {sh.terminal_id} · Sales {formatNaira(sh.total_sales_kobo)}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <Badge className={sh.status === "active" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px]" : "bg-rose-500/15 text-rose-700 text-[10px]"}>
                                                        {sh.status}
                                                    </Badge>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={busy === `shop_${sh.id}`}
                                                        onClick={() => handleToggleShop(Number(sh.id), sh.status === "active" ? "suspended" : "active")}
                                                        className="h-7 text-[11px] font-bold whitespace-nowrap shrink-0"
                                                    >
                                                        {sh.status === "active" ? "Suspend" : "Approve"}
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* School Office Staff & Access Directory */}
                            <div className="lg:col-span-5 rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-sm font-black">School Office Staff & Access</h3>
                                    <Button size="sm" onClick={() => setShowStaffModal(true)} className="h-8 text-xs font-bold whitespace-nowrap shrink-0">
                                        <Plus className="h-3.5 w-3.5 mr-1" /> Assign Staff
                                    </Button>
                                </div>
                                <div className="space-y-2">
                                    {officeStaff.map((st) => (
                                        <div key={st.id} className="rounded-xl border p-3 bg-muted/20 flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-xs font-black truncate">{st.display_name}</p>
                                                <p className="text-[11px] text-muted-foreground truncate">{st.office_title}</p>
                                                {st.email && <p className="text-[10px] font-mono text-muted-foreground truncate">{st.email}</p>}
                                            </div>
                                            <Badge variant="outline" className="text-[10px] uppercase font-bold whitespace-nowrap shrink-0">
                                                {String(st.office_role).replace("school_", "").replace("shop_", "")}
                                            </Badge>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* DESK 2: BURSARY & ACCOUNTS OFFICE */}
                    {desk === "bursar" && (
                        <div className="space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-base font-black">Bursary Ledger, Defaulters & Bank Settlements</h2>
                                    <p className="text-xs text-muted-foreground">
                                        Manage fee structures, monitor unpaid/partial students, export reconciliation CSV, and remit collected fees to the school&apos;s operating account.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <Button size="sm" variant="outline" onClick={exportBursaryCsv} className="h-9 font-bold whitespace-nowrap shrink-0">
                                        <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setShowFeeModal(true)} className="h-9 font-bold whitespace-nowrap shrink-0">
                                        <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Fee Item
                                    </Button>
                                    <Button size="sm" variant="outline" disabled={busy === "gen_inv"} onClick={handleGenerateInvoices} className="h-9 font-bold whitespace-nowrap shrink-0">
                                        <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" /> Generate Invoices
                                    </Button>
                                    <Button size="sm" onClick={() => setShowPayoutModal(true)} className="h-9 font-bold whitespace-nowrap shrink-0">
                                        <Send className="h-3.5 w-3.5 mr-1.5" /> Withdraw Settlement
                                    </Button>
                                </div>
                            </div>

                            {/* Fee Items Strip */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                {feeItems.map((fi) => (
                                    <div key={fi.id} className="rounded-xl border bg-card p-3.5 shadow-sm flex flex-col justify-between gap-1.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <p className="text-xs font-bold leading-snug">{fi.title}</p>
                                            <Badge variant={fi.is_mandatory ? "default" : "outline"} className="text-[9px] uppercase shrink-0">
                                                {fi.is_mandatory ? "Core" : "Opt"}
                                            </Badge>
                                        </div>
                                        <p className="text-base font-black text-primary tabular-nums">{formatNaira(fi.amount_kobo)}</p>
                                    </div>
                                ))}
                            </div>

                            {/* Invoices Table (Mobile Cards + Desktop Table) */}
                            <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <h3 className="text-sm font-black">Student Term Invoices & Defaulter Watchlist</h3>
                                <div className="lg:hidden space-y-2.5">
                                    {invoices.map((inv) => {
                                        const rem = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
                                        return (
                                            <div key={inv.id} className="rounded-xl border p-3 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-black">{inv.first_name} {inv.last_name} ({inv.class_grade})</span>
                                                    <Badge variant={inv.status === "paid" ? "default" : inv.status === "partial" ? "secondary" : "destructive"} className="text-[9px] uppercase">
                                                        {inv.status}
                                                    </Badge>
                                                </div>
                                                <p className="text-[11px] text-muted-foreground">Parent: {inv.parent_name} · {inv.invoice_ref}</p>
                                                <div className="flex justify-between text-xs font-bold tabular-nums">
                                                    <span className="text-emerald-600">Paid: {formatNaira(inv.paid_amount_kobo)}</span>
                                                    <span className="text-rose-600">Due: {formatNaira(rem)}</span>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                                <div className="hidden lg:block overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="border-b text-[10px] uppercase tracking-wider text-muted-foreground">
                                                <th className="text-left py-2.5 pr-3 font-black whitespace-nowrap">Invoice</th>
                                                <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Student</th>
                                                <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Parent</th>
                                                <th className="text-right py-2.5 px-3 font-black whitespace-nowrap">Billed</th>
                                                <th className="text-right py-2.5 px-3 font-black whitespace-nowrap">Paid</th>
                                                <th className="text-right py-2.5 px-3 font-black whitespace-nowrap">Balance</th>
                                                <th className="text-center py-2.5 pl-3 font-black whitespace-nowrap">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {invoices.map((inv) => {
                                                const rem = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
                                                return (
                                                    <tr key={inv.id} className="hover:bg-muted/30">
                                                        <td className="py-2.5 pr-3 font-mono font-bold whitespace-nowrap">{inv.invoice_ref}</td>
                                                        <td className="py-2.5 px-3 whitespace-nowrap font-bold">{inv.first_name} {inv.last_name} · <span className="text-muted-foreground font-normal">{inv.class_grade}</span></td>
                                                        <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">{inv.parent_name}</td>
                                                        <td className="py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap">{formatNaira(inv.total_amount_kobo)}</td>
                                                        <td className="py-2.5 px-3 text-right font-bold text-emerald-600 tabular-nums whitespace-nowrap">{formatNaira(inv.paid_amount_kobo)}</td>
                                                        <td className="py-2.5 px-3 text-right font-black tabular-nums whitespace-nowrap">{formatNaira(rem)}</td>
                                                        <td className="py-2.5 pl-3 text-center whitespace-nowrap">
                                                            <Badge variant={inv.status === "paid" ? "default" : inv.status === "partial" ? "secondary" : "destructive"} className="text-[10px] uppercase font-black">
                                                                {inv.status}
                                                            </Badge>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* School Payouts History */}
                            {payouts.length > 0 && (
                                <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-2.5">
                                    <h3 className="text-sm font-black">Bursary Bank Remittances & Settlements</h3>
                                    <div className="divide-y divide-border/60">
                                        {payouts.map((po) => (
                                            <div key={po.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                                                <div className="min-w-0">
                                                    <p className="font-black truncate">{po.destination_name} · {po.destination_bank} ({po.destination_account})</p>
                                                    <p className="text-[11px] text-muted-foreground font-mono">{po.reference} · GL {po.gl_journal_ref || "Posted"}</p>
                                                </div>
                                                <span className="font-black text-emerald-600 tabular-nums shrink-0">{formatNaira(po.amount_kobo)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* DESK 3: REGISTRAR & SMART NFC ID DESK */}
                    {desk === "registrar" && (
                        <div className="space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div>
                                    <h2 className="text-base font-black">Student Registry & Contactless NFC / RFID ID Issuance</h2>
                                    <p className="text-xs text-muted-foreground">Verify enrollment, inspect linked parent accounts, and issue or replace student smart cards & wristbands.</p>
                                </div>
                                <Input
                                    value={studentSearch}
                                    onChange={(e) => setStudentSearch(e.target.value)}
                                    placeholder="Search student, class or admission #..."
                                    className="h-9 text-xs sm:w-64"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                                {filteredStudents.map((stu) => {
                                    const cred = credentials.find((c) => Number(c.student_id) === Number(stu.id) && c.status === "active") || credentials.find((c) => Number(c.student_id) === Number(stu.id))
                                    return (
                                        <div key={stu.id} className="space-y-2">
                                            <StudentNfcCard
                                                data={{
                                                    studentId: Number(stu.id),
                                                    fullName: `${stu.first_name} ${stu.last_name}`,
                                                    classGrade: stu.class_grade,
                                                    houseGroup: stu.house_group,
                                                    admissionNumber: stu.admission_number,
                                                    schoolName: school.name,
                                                    schoolCode: school.code,
                                                    schoolAccent: school.logo_accent,
                                                    avatarColor: stu.avatar_color,
                                                    pocketNuban: stu.pocket_nuban,
                                                    balanceKobo: Number(stu.live_pocket_balance_kobo || 0),
                                                    isFrozen: Boolean(stu.is_frozen),
                                                    credential: cred || null,
                                                }}
                                            />
                                            <div className="flex items-center justify-between gap-2 px-1">
                                                <span className="text-[11px] text-muted-foreground truncate">
                                                    Parent: <strong>{stu.parent_name}</strong>
                                                </span>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setIssueNfcStudent(stu)}
                                                    className="h-7 text-[11px] font-bold whitespace-nowrap shrink-0"
                                                >
                                                    <Radio className="h-3 w-3 mr-1" /> Issue / Bind Tag
                                                </Button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {/* DESK 4: SCHOOL WELFARE, FEEDING & HEALTH DESK */}
                    {desk === "welfare" && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                            <div className="lg:col-span-7 rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-sm font-black flex items-center gap-1.5">
                                            <Utensils className="h-4 w-4 text-emerald-600" /> Live 24-Hour Campus Nutrition Monitor
                                        </h3>
                                        <p className="text-xs text-muted-foreground">Auto-tracks which students tapped at dining halls/cafeterias in the last 24 hours.</p>
                                    </div>
                                    <Button size="sm" onClick={() => setShowWelfareModal(true)} className="h-8 text-xs font-bold whitespace-nowrap shrink-0">
                                        <Plus className="h-3.5 w-3.5 mr-1" /> Log Welfare Note
                                    </Button>
                                </div>
                                <div className="space-y-2">
                                    {students.map((stu) => (
                                        <div key={stu.id} className="rounded-xl border p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-xs font-black truncate">{stu.first_name} {stu.last_name} · {stu.class_grade}</p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    Pocket Bal: <strong>{formatNaira(stu.live_pocket_balance_kobo)}</strong> · {stu.admission_number}
                                                </p>
                                            </div>
                                            {stu.fedLast24h ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black whitespace-nowrap shrink-0">
                                                    <CheckCircle2 className="h-3 w-3" /> {stu.mealsLast24h} Meal Tap(s)
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black whitespace-nowrap shrink-0">
                                                    <AlertTriangle className="h-3 w-3" /> No Meal Tap Yet
                                                </span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="lg:col-span-5 rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <h3 className="text-sm font-black flex items-center gap-1.5">
                                    <HeartPulse className="h-4 w-4 text-rose-500" /> Dietary, Sickbay & Parent Alert Logbook
                                </h3>
                                {welfareNotes.length === 0 ? (
                                    <p className="text-xs text-muted-foreground py-6 text-center">No welfare notes recorded yet.</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {welfareNotes.map((w) => (
                                            <div key={w.id} className="rounded-xl border p-3 bg-muted/20 space-y-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-black">{w.student_name} ({w.class_grade})</span>
                                                    <Badge variant={w.severity === "urgent" ? "destructive" : "outline"} className="text-[9px] uppercase">
                                                        {w.note_type}
                                                    </Badge>
                                                </div>
                                                <p className="text-xs leading-snug">{w.message}</p>
                                                <p className="text-[10px] text-muted-foreground">
                                                    By {w.recorded_by_name} · {new Date(w.created_at).toLocaleString()}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* ============ SCHOOL OFFICE MODALS ============ */}
            {showPayoutModal && school && (
                <SchoolModal title="Bursary Settlement Withdrawal" subtitle={`Transfer collected school fees from MFB Settlement NUBAN (${school.settlement_nuban}) to school bank account.`} onClose={() => setShowPayoutModal(false)} maxWidth="md">
                    <form onSubmit={handleBursaryPayout} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Amount (₦) · Available {formatNaira(summary.settlementBalanceKobo)}</label>
                            <Input required type="number" min="500" value={payoutForm.amountNaira} onChange={(e) => setPayoutForm((p) => ({ ...p, amountNaira: e.target.value }))} className="mt-1 h-10 text-base font-black" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Destination Bank *</label>
                                <Input required value={payoutForm.destinationBank} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationBank: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Account Number *</label>
                                <Input required value={payoutForm.destinationAccount} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationAccount: e.target.value }))} className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Beneficiary Account Name *</label>
                            <Input required value={payoutForm.destinationName} onChange={(e) => setPayoutForm((p) => ({ ...p, destinationName: e.target.value }))} className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowPayoutModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "payout"}>{busy === "payout" ? "Settling..." : "Execute Settlement"}</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showFeeModal && school && (
                <SchoolModal title="Add School Fee Schedule Item" subtitle={`Adds a billable tuition or levy line item for ${school.name}.`} onClose={() => setShowFeeModal(false)} maxWidth="md">
                    <form onSubmit={handleCreateFeeItem} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Fee Title *</label>
                            <Input required value={feeForm.title} onChange={(e) => setFeeForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Computer & Coding Lab Levy" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold">Category</label>
                                <select value={feeForm.category} onChange={(e) => setFeeForm((p) => ({ ...p, category: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="tuition">Tuition</option>
                                    <option value="feeding">Feeding Plan</option>
                                    <option value="books">Books & Lab</option>
                                    <option value="pta">PTA / Dues</option>
                                    <option value="exam">Exam Levy</option>
                                    <option value="transport">School Bus</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold">Amount (₦) *</label>
                                <Input required type="number" min="100" value={feeForm.amountNaira} onChange={(e) => setFeeForm((p) => ({ ...p, amountNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowFeeModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "fee"}>Add Fee Item</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showWelfareModal && school && (
                <SchoolModal title="Log Student Welfare / Dietary Note" subtitle="Visible to Principal, Matron Desk, Student & Parent." onClose={() => setShowWelfareModal(false)} maxWidth="md">
                    <form onSubmit={handleAddWelfareNote} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Student *</label>
                            <select required value={welfareForm.studentId} onChange={(e) => setWelfareForm((p) => ({ ...p, studentId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                {students.map((s) => (
                                    <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.class_grade})</option>
                                ))}
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold">Type</label>
                                <select value={welfareForm.noteType} onChange={(e) => setWelfareForm((p) => ({ ...p, noteType: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="feeding">Feeding Check</option>
                                    <option value="dietary">Dietary / Allergy</option>
                                    <option value="health">Sickbay / Health</option>
                                    <option value="parent_alert">Parent Alert</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold">Severity</label>
                                <select value={welfareForm.severity} onChange={(e) => setWelfareForm((p) => ({ ...p, severity: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="info">Info</option>
                                    <option value="caution">Caution</option>
                                    <option value="urgent">Urgent</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-bold">Note / Observation *</label>
                            <Input required value={welfareForm.message} onChange={(e) => setWelfareForm((p) => ({ ...p, message: e.target.value }))} placeholder="e.g. Mild peanut allergy — avoid nut snacks at tuckshop" className="mt-1 h-10 text-xs" />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowWelfareModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "welfare"}>Save Welfare Note</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {showStaffModal && school && (
                <SchoolModal title="Assign School Office Staff" subtitle={`Grant office portal access at ${school.name}.`} onClose={() => setShowStaffModal(false)} maxWidth="md">
                    <form onSubmit={handleAssignStaff} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Full Name *</label>
                            <Input required value={staffForm.displayName} onChange={(e) => setStaffForm((p) => ({ ...p, displayName: e.target.value }))} placeholder="e.g. Mrs. Ngozi Ike" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold">Office Role</label>
                                <select value={staffForm.officeRole} onChange={(e) => setStaffForm((p) => ({ ...p, officeRole: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="school_principal">Principal / Director</option>
                                    <option value="school_bursar">School Bursar / Accounts</option>
                                    <option value="school_registrar">Registrar / Admissions</option>
                                    <option value="school_welfare">Welfare / Matron Desk</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold">Email</label>
                                <Input value={staffForm.email} onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))} placeholder="bursar@school.edu.ng" className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowStaffModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "staff"}>Grant Office Access</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {issueNfcStudent && (
                <SchoolModal title={`Issue NFC / RFID Tag · ${issueNfcStudent.first_name}`} subtitle="Binds a new contactless smart card, wristband, or RFID keyfob to this student's pocket sub-account." onClose={() => setIssueNfcStudent(null)} maxWidth="md">
                    <form onSubmit={handleIssueTag} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Credential Type</label>
                            <select value={nfcType} onChange={(e) => setNfcType(e.target.value)} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                <option value="nfc_card">NFC Smart ID Card</option>
                                <option value="nfc_wristband">NFC Silicone Wristband</option>
                                <option value="rfid_tag">RFID Keyfob Tag</option>
                                <option value="qr_badge">Signed QR Pass</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-bold">Custom Hardware UID (Optional)</label>
                            <Input value={nfcUid} onChange={(e) => setNfcUid(e.target.value)} placeholder="Auto-generated if blank" className="mt-1 h-9 text-xs font-mono" />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setIssueNfcStudent(null)}>Cancel</Button>
                            <Button type="submit" disabled={busy === "nfc"}>Issue Smart Credential</Button>
                        </div>
                    </form>
                </SchoolModal>
            )}
        </div>
    )
}
