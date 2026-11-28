"use client"

import * as React from "react"
import Link from "next/link"
import { motion, AnimatePresence } from "framer-motion"
import {
    GraduationCap,
    Users,
    Wallet,
    Receipt,
    Store,
    Radio,
    Plus,
    RefreshCw,
    Send,
    ShieldCheck,
    SlidersHorizontal,
    CheckCircle2,
    Lock,
    Unlock,
    CreditCard,
    Sparkles,
    Building2,
    ArrowUpRight,
    FileSpreadsheet,
    X,
    KeyRound,
    Wifi,
    AlertTriangle,
    Printer,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { StudentNfcCard, formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { CampusPosTerminal } from "@/components/banking/school-manager/CampusPosTerminal"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { SchoolPersonaBar } from "@/components/banking/school-manager/SchoolPersonaBar"
import {
    SCHOOL_ACCENT_PRESETS,
    getSchoolGradientStyle,
    getAvatarGradientStyle,
} from "@/components/banking/school-manager/school-gradients"
import { toast } from "sonner"

type TabId = "overview" | "families" | "fees" | "shops" | "nfc" | "offices"

const ALL_CATEGORIES = [
    { id: "feeding", label: "Feeding / Cafeteria" },
    { id: "snacks", label: "Snacks / Tuckshop" },
    { id: "supplies", label: "Books & Supplies" },
    { id: "uniforms", label: "Uniforms" },
    { id: "medical", label: "Sickbay / Medical" },
    { id: "other", label: "Other Campus" },
] as const

export function SchoolManagerConsole() {
    const [loading, setLoading] = React.useState(true)
    const [data, setData] = React.useState<any>(null)
    const [tab, setTab] = React.useState<TabId>("overview")
    const [busyId, setBusyId] = React.useState<string | null>(null)
    const [selectedSchoolFilter, setSelectedSchoolFilter] = React.useState<string>("all")

    // Modals
    const [showSchoolModal, setShowSchoolModal] = React.useState(false)
    const [showEnrollModal, setShowEnrollModal] = React.useState(false)
    const [showShopModal, setShowShopModal] = React.useState(false)
    const [showFeeItemModal, setShowFeeItemModal] = React.useState(false)
    const [showMemberModal, setShowMemberModal] = React.useState(false)
    const [memberForm, setMemberForm] = React.useState({
        displayName: "",
        email: "",
        phone: "",
        officeRole: "bank_staff",
        officeTitle: "",
        schoolId: "",
        shopId: "",
    })
    const [fundTarget, setFundTarget] = React.useState<any>(null)
    const [controlTarget, setControlTarget] = React.useState<any>(null)
    const [issueCredTarget, setIssueCredTarget] = React.useState<any>(null)
    const [payInvoiceTarget, setPayInvoiceTarget] = React.useState<any>(null)
    const [feeReceipt, setFeeReceipt] = React.useState<any>(null)
    const [showLivePos, setShowLivePos] = React.useState(false)
    const [activePosShopId, setActivePosShopId] = React.useState<number | undefined>(undefined)

    // Form states
    const [schoolForm, setSchoolForm] = React.useState({
        name: "",
        code: "",
        motto: "",
        address: "",
        contactEmail: "",
        contactPhone: "",
        posCommissionBps: "50",
        logoAccent: "from-emerald-600 via-teal-600 to-cyan-700",
    })
    const [enrollForm, setEnrollForm] = React.useState({
        schoolId: "",
        parentMainAccountId: "",
        firstName: "",
        lastName: "",
        classGrade: "JSS 2",
        houseGroup: "Sapphire House",
        dailyLimitNaira: "5000",
        perTxLimitNaira: "2500",
        pinThresholdNaira: "1500",
        studentPin: "1234",
        initialFundingNaira: "5000",
        credentialType: "nfc_card",
        customTagUid: "",
    })
    const [shopForm, setShopForm] = React.useState({
        schoolId: "",
        name: "",
        category: "feeding",
        locationLabel: "Main Dining Block",
        operatorName: "",
        operatorPhone: "",
    })
    const [feeForm, setFeeForm] = React.useState({
        schoolId: "",
        title: "",
        category: "tuition",
        classLevel: "All Classes",
        amountNaira: "25000",
        isMandatory: true,
    })
    const [fundAmountNaira, setFundAmountNaira] = React.useState("5000")
    const [fundNarration, setFundNarration] = React.useState("")
    const [payAmountNaira, setPayAmountNaira] = React.useState("")

    const [ctrlForm, setCtrlForm] = React.useState({
        dailyLimitNaira: "5000",
        perTxLimitNaira: "2500",
        pinThresholdNaira: "1500",
        allowedCategories: ["feeding", "snacks", "supplies", "uniforms", "medical"] as string[],
        autoAllowanceNaira: "0",
        autoAllowanceFrequency: "none",
        newPin: "",
    })

    const [credForm, setCredForm] = React.useState({
        credentialType: "nfc_wristband",
        tagUid: "",
        displayLabel: "",
        revokeExistingSameType: false,
    })

    const loadSnapshot = React.useCallback(async () => {
        try {
            const res = await fetch("/api/schools", { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Failed to load School Manager")
            setData(json)
            if (json.schools?.[0]) {
                const defaultSid = String(json.schools[0].id)
                setEnrollForm((p) => (p.schoolId ? p : { ...p, schoolId: defaultSid }))
                setShopForm((p) => (p.schoolId ? p : { ...p, schoolId: defaultSid }))
                setFeeForm((p) => (p.schoolId ? p : { ...p, schoolId: defaultSid }))
            }
            if (json.parentAccounts?.[0]) {
                setEnrollForm((p) =>
                    p.parentMainAccountId ? p : { ...p, parentMainAccountId: String(json.parentAccounts[0].id) }
                )
            }
        } catch (err: any) {
            toast.error(err.message || "Error loading School Manager console")
        } finally {
            setLoading(false)
        }
    }, [])

    React.useEffect(() => {
        loadSnapshot()
    }, [loadSnapshot])

    // Filter helpers
    const schools: any[] = data?.schools || []
    const students: any[] = (data?.students || []).filter(
        (s: any) => selectedSchoolFilter === "all" || String(s.school_id) === selectedSchoolFilter
    )
    const credentials: any[] = (data?.credentials || []).filter(
        (c: any) => selectedSchoolFilter === "all" || String(c.school_code) === schools.find((sc) => String(sc.id) === selectedSchoolFilter)?.code
    )
    const invoices: any[] = (data?.invoices || []).filter(
        (i: any) => selectedSchoolFilter === "all" || String(i.school_id) === selectedSchoolFilter
    )
    const shops: any[] = (data?.shops || []).filter(
        (sh: any) => selectedSchoolFilter === "all" || String(sh.school_id) === selectedSchoolFilter
    )
    const transactions: any[] = (data?.transactions || []).filter(
        (tx: any) => selectedSchoolFilter === "all" || String(tx.school_id) === selectedSchoolFilter
    )

    // Group students by Parent Main Account for hierarchical Parent -> Children tree view
    const families = React.useMemo(() => {
        const map = new Map<string, { parentKey: string; parentName: string; parentEmail: string; mainNuban: string; mainBalanceKobo: number; mainAccountId: number; children: any[] }>()
        for (const s of students) {
            const key = `${s.parent_user_id}:${s.parent_main_account_id}`
            if (!map.has(key)) {
                map.set(key, {
                    parentKey: key,
                    parentName: s.parent_name || "Parent Account",
                    parentEmail: s.parent_email || "",
                    mainNuban: s.parent_main_nuban || "—",
                    mainBalanceKobo: Number(s.parent_main_balance_kobo || 0),
                    mainAccountId: Number(s.parent_main_account_id),
                    children: [],
                })
            }
            map.get(key)!.children.push(s)
        }
        return Array.from(map.values())
    }, [students])

    // Actions
    const handleRegisterSchool = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusyId("register_school")
        try {
            const res = await fetch("/api/schools", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: schoolForm.name,
                    code: schoolForm.code || undefined,
                    motto: schoolForm.motto || undefined,
                    address: schoolForm.address || undefined,
                    contact_email: schoolForm.contactEmail || undefined,
                    contact_phone: schoolForm.contactPhone || undefined,
                    pos_commission_bps: Number(schoolForm.posCommissionBps || 50),
                    logo_accent: schoolForm.logoAccent,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Registered ${json.school.name} · Settlement NUBAN ${json.school.settlement_nuban}`)
            setShowSchoolModal(false)
            setSchoolForm({ name: "", code: "", motto: "", address: "", contactEmail: "", contactPhone: "", posCommissionBps: "50", logoAccent: "from-emerald-600 via-teal-600 to-cyan-700" })
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleEnrollStudent = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusyId("enroll_student")
        try {
            const res = await fetch("/api/schools/students", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    school_id: Number(enrollForm.schoolId),
                    parent_main_account_id: Number(enrollForm.parentMainAccountId),
                    first_name: enrollForm.firstName,
                    last_name: enrollForm.lastName,
                    class_grade: enrollForm.classGrade,
                    house_group: enrollForm.houseGroup,
                    daily_spend_limit_naira: Number(enrollForm.dailyLimitNaira || 5000),
                    per_tx_limit_naira: Number(enrollForm.perTxLimitNaira || 2500),
                    pin_required_above_naira: Number(enrollForm.pinThresholdNaira || 1500),
                    student_pin: enrollForm.studentPin || "1234",
                    initial_funding_naira: Number(enrollForm.initialFundingNaira || 0),
                    credential_type: enrollForm.credentialType,
                    custom_tag_uid: enrollForm.customTagUid || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Enrolled ${json.student.first_name} · Pocket NUBAN ${json.student.pocket_nuban} & NFC Card issued!`)
            setShowEnrollModal(false)
            setEnrollForm((p) => ({ ...p, firstName: "", lastName: "", customTagUid: "" }))
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleFundPocket = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!fundTarget) return
        setBusyId(`fund_${fundTarget.id}`)
        try {
            const res = await fetch("/api/schools/pocket/fund", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: fundTarget.id,
                    source_account_id: fundTarget.parent_main_account_id,
                    amount_naira: Number(fundAmountNaira),
                    narration: fundNarration || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Funded ${fundTarget.first_name}'s pocket sub-account! New balance: ${formatNaira(json.studentNewBalanceKobo)}`)
            setFundTarget(null)
            setFundNarration("")
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const openControls = (stu: any) => {
        setControlTarget(stu)
        setCtrlForm({
            dailyLimitNaira: String(Math.round(Number(stu.daily_spend_limit_kobo || 500000) / 100)),
            perTxLimitNaira: String(Math.round(Number(stu.per_tx_limit_kobo || 250000) / 100)),
            pinThresholdNaira: String(Math.round(Number(stu.pin_required_above_kobo || 150000) / 100)),
            allowedCategories: Array.isArray(stu.allowed_categories) ? stu.allowed_categories : ["feeding", "snacks", "supplies"],
            autoAllowanceNaira: String(Math.round(Number(stu.auto_allowance_kobo || 0) / 100)),
            autoAllowanceFrequency: stu.auto_allowance_frequency || "none",
            newPin: "",
        })
    }

    const handleSaveControls = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!controlTarget) return
        setBusyId(`ctrl_${controlTarget.id}`)
        try {
            const res = await fetch("/api/schools/students", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: controlTarget.id,
                    daily_spend_limit_naira: Number(ctrlForm.dailyLimitNaira),
                    per_tx_limit_naira: Number(ctrlForm.perTxLimitNaira),
                    pin_required_above_naira: Number(ctrlForm.pinThresholdNaira),
                    allowed_categories: ctrlForm.allowedCategories,
                    auto_allowance_naira: Number(ctrlForm.autoAllowanceNaira || 0),
                    auto_allowance_frequency: ctrlForm.autoAllowanceFrequency,
                    new_pin: ctrlForm.newPin || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Updated spending controls for ${controlTarget.first_name}`)
            setControlTarget(null)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleFreeze = async (studentId: number, nextFrozen: boolean) => {
        setBusyId(`freeze_${studentId}`)
        try {
            const res = await fetch("/api/schools/students", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ student_id: studentId, is_frozen: nextFrozen }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(nextFrozen ? "Student pocket sub-account frozen immediately" : "Student pocket sub-account unfrozen")
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleRegisterShop = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusyId("register_shop")
        try {
            const res = await fetch("/api/schools/shops", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    school_id: Number(shopForm.schoolId),
                    name: shopForm.name,
                    category: shopForm.category,
                    location_label: shopForm.locationLabel,
                    operator_name: shopForm.operatorName,
                    operator_phone: shopForm.operatorPhone,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Registered ${json.shop.name} · Terminal ${json.shop.terminal_id}`)
            setShowShopModal(false)
            setShopForm((p) => ({ ...p, name: "", operatorName: "", operatorPhone: "" }))
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleGenerateInvoices = async (schoolId: number) => {
        setBusyId(`gen_inv_${schoolId}`)
        try {
            const res = await fetch("/api/schools/fees", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "generate_invoices", school_id: schoolId, include_optional: true }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Generated ${json.generatedCount} new term fee invoice(s)!`)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleCreateFeeItem = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusyId("create_fee_item")
        try {
            const res = await fetch("/api/schools/fees", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "create_item",
                    school_id: Number(feeForm.schoolId),
                    title: feeForm.title,
                    category: feeForm.category,
                    class_level: feeForm.classLevel,
                    amount_naira: Number(feeForm.amountNaira),
                    is_mandatory: feeForm.isMandatory,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Added fee item "${json.feeItem.title}"`)
            setShowFeeItemModal(false)
            setFeeForm((p) => ({ ...p, title: "" }))
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handlePayInvoice = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!payInvoiceTarget) return
        setBusyId(`pay_inv_${payInvoiceTarget.id}`)
        try {
            const res = await fetch("/api/schools/fees", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    invoice_id: payInvoiceTarget.id,
                    source_account_id: payInvoiceTarget.parent_main_account_id,
                    amount_naira: payAmountNaira ? Number(payAmountNaira) : undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            setFeeReceipt(json.receipt)
            setPayInvoiceTarget(null)
            toast.success(`Settled ${formatNaira(json.receipt.paidAmountKobo)} to ${json.receipt.schoolName}!`)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleIssueCredential = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!issueCredTarget) return
        setBusyId(`cred_${issueCredTarget.id}`)
        try {
            const res = await fetch("/api/schools/credentials", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    student_id: issueCredTarget.id,
                    credential_type: credForm.credentialType,
                    tag_uid: credForm.tagUid || undefined,
                    display_label: credForm.displayLabel || undefined,
                    revoke_existing_same_type: credForm.revokeExistingSameType,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Issued ${json.credential.display_label} (UID ${json.credential.tag_uid})`)
            setIssueCredTarget(null)
            setCredForm({ credentialType: "nfc_wristband", tagUid: "", displayLabel: "", revokeExistingSameType: false })
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleCredentialStatus = async (credentialId: number, status: "active" | "frozen" | "lost" | "revoked") => {
        setBusyId(`cred_status_${credentialId}`)
        try {
            const res = await fetch("/api/schools/credentials", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ credential_id: credentialId, status }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Tag marked ${status.toUpperCase()}`)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleShopStatus = async (shopId: number, nextStatus: "active" | "suspended") => {
        setBusyId(`shop_status_${shopId}`)
        try {
            const res = await fetch("/api/schools/shops", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ shop_id: shopId, status: nextStatus }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Campus shop marked ${nextStatus.toUpperCase()}`)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const feeItems: any[] = (data?.feeItems || []).filter(
        (fi: any) => selectedSchoolFilter === "all" || String(fi.school_id) === selectedSchoolFilter
    )
    const memberships: any[] = (data?.memberships || []).filter(
        (m: any) => selectedSchoolFilter === "all" || !m.school_id || String(m.school_id) === selectedSchoolFilter
    )

    const handleCreateMembership = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusyId("create_member")
        try {
            const res = await fetch("/api/schools/personas", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    display_name: memberForm.displayName,
                    email: memberForm.email || undefined,
                    phone: memberForm.phone || undefined,
                    office_role: memberForm.officeRole,
                    office_title: memberForm.officeTitle || undefined,
                    school_id: memberForm.schoolId ? Number(memberForm.schoolId) : undefined,
                    shop_id: memberForm.shopId ? Number(memberForm.shopId) : undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Granted ${memberForm.officeRole.replace("_", " ")} access to ${memberForm.displayName}!`)
            setShowMemberModal(false)
            setMemberForm({ displayName: "", email: "", phone: "", officeRole: "bank_staff", officeTitle: "", schoolId: "", shopId: "" })
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleMembership = async (membershipId: number, nextStatus: "active" | "suspended") => {
        setBusyId(`mem_${membershipId}`)
        try {
            const res = await fetch("/api/schools/personas", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "toggle_status", membership_id: membershipId, status: nextStatus }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Office profile marked ${nextStatus.toUpperCase()}`)
            await loadSnapshot()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusyId(null)
        }
    }

    const summary = data?.summary || {}

    return (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 w-full min-w-0 space-y-6">
            <BankPageHeader
                badge="Campus Cashless Banking · GL 2300"
                livePill="NFC · RFID · QR POS Active"
                liveTone="emerald"
                title="School Manager & Campus Banking"
                subtitle="Manage partner schools, Parent Main → Children pocket-money sub-accounts, termly school fees & dues billing, registered campus shop POS terminals, and contactless student NFC/RFID smart credentials."
                actions={
                    <>
                        <select
                            aria-label="Filter by Partner School"
                            value={selectedSchoolFilter}
                            onChange={(e) => setSelectedSchoolFilter(e.target.value)}
                            className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-bold max-w-full sm:max-w-[240px] min-w-0"
                        >
                            <option value="all">All Schools ({schools.length})</option>
                            {schools.map((sc) => (
                                <option key={sc.id} value={String(sc.id)}>
                                    {sc.name}
                                </option>
                            ))}
                        </select>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={loadSnapshot}
                            className="h-9 whitespace-nowrap shrink-0"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh
                        </Button>
                        <Button
                            size="sm"
                            asChild
                            variant="outline"
                            className="h-9 whitespace-nowrap shrink-0 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                        >
                            <Link href="/dashboard/schools/pos">
                                <Wifi className="h-3.5 w-3.5 mr-1.5 rotate-90" /> Open Campus POS
                            </Link>
                        </Button>
                        <Button
                            size="sm"
                            onClick={() => setShowEnrollModal(true)}
                            className="h-9 whitespace-nowrap shrink-0 font-bold"
                        >
                            <Plus className="h-3.5 w-3.5 mr-1.5" /> Enroll Student
                        </Button>
                    </>
                }
            />

            {/* Multi-Stakeholder Persona & Office Switcher */}
            <SchoolPersonaBar onPersonaChanged={() => loadSnapshot()} />

            {/* Executive KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                {[
                    {
                        label: "Partner Schools",
                        value: String(summary.schoolsCount ?? 0),
                        sub: `${summary.shopsCount ?? 0} campus POS shops`,
                        icon: Building2,
                        accent: "from-emerald-500/15 to-teal-500/5 border-emerald-500/25 text-emerald-700 dark:text-emerald-400",
                    },
                    {
                        label: "Student Sub-Accounts",
                        value: String(summary.studentsCount ?? 0),
                        sub: `${summary.activeNfcCount ?? 0} active NFC/RFID tags`,
                        icon: Users,
                        accent: "from-blue-500/15 to-indigo-500/5 border-blue-500/25 text-blue-700 dark:text-blue-400",
                    },
                    {
                        label: "Pocket Money Float",
                        value: formatNaira(summary.totalPocketFloatKobo),
                        sub: "Custodied in GL 2300",
                        icon: Wallet,
                        accent: "from-violet-500/15 to-purple-500/5 border-violet-500/25 text-violet-700 dark:text-violet-400",
                    },
                    {
                        label: "School Fees Collected",
                        value: formatNaira(summary.totalFeesCollectedKobo),
                        sub: `${summary.feeCollectionRatePct ?? 0}% of ${formatNaira(summary.totalFeesBilledKobo)}`,
                        icon: GraduationCap,
                        accent: "from-amber-500/15 to-orange-500/5 border-amber-500/25 text-amber-700 dark:text-amber-400",
                    },
                    {
                        label: "Campus POS Volume",
                        value: formatNaira(summary.totalPosVolumeKobo),
                        sub: `Last 24h: ${formatNaira(summary.todayPosVolumeKobo)}`,
                        icon: Store,
                        accent: "from-rose-500/15 to-pink-500/5 border-rose-500/25 text-rose-700 dark:text-rose-400 col-span-2 lg:col-span-1",
                    },
                ].map((kpi) => {
                    const Icon = kpi.icon
                    return (
                        <div
                            key={kpi.label}
                            className={`rounded-2xl border bg-gradient-to-br p-4 shadow-sm min-w-0 ${kpi.accent}`}
                        >
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-[10px] font-black uppercase tracking-wider opacity-85 truncate">
                                    {kpi.label}
                                </span>
                                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                            </div>
                            <p className="text-lg sm:text-xl font-black tracking-tight text-foreground tabular-nums truncate">
                                {kpi.value}
                            </p>
                            <p className="text-[11px] text-muted-foreground font-medium mt-0.5 truncate">{kpi.sub}</p>
                        </div>
                    )
                })}
            </div>

            {/* Internal Workspace Tabs (No redundant page nav!) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/80">
                {[
                    { id: "overview", label: "Schools & Directory", icon: Building2 },
                    { id: "families", label: `Parent → Children (${students.length})`, icon: Users },
                    { id: "fees", label: `Fees & Dues (${invoices.length})`, icon: Receipt },
                    { id: "shops", label: `Campus Shops & POS (${shops.length})`, icon: Store },
                    { id: "nfc", label: `NFC Cards & Ledger (${credentials.length})`, icon: Radio },
                    { id: "offices", label: `Stakeholder Offices (${memberships.length})`, icon: ShieldCheck },
                ].map((t) => {
                    const Icon = t.icon
                    const active = tab === t.id
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id as TabId)}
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

            {/* Fee Payment E-Receipt Banner */}
            <AnimatePresence>
                {feeReceipt && (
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
                                    School Fee Receipt · {feeReceipt.reference}
                                </p>
                                <p className="text-xs sm:text-sm font-bold leading-snug">
                                    {feeReceipt.studentName} ({feeReceipt.admissionNumber}) · Settled{" "}
                                    <strong>{formatNaira(feeReceipt.paidAmountKobo)}</strong> to {feeReceipt.schoolName} (GL{" "}
                                    {feeReceipt.glJournalRef || "Posted"})
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <Button size="sm" variant="outline" onClick={() => window.print()} className="whitespace-nowrap shrink-0">
                                <Printer className="h-3.5 w-3.5 mr-1" /> Print
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setFeeReceipt(null)} className="whitespace-nowrap shrink-0">
                                Close
                            </Button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* TAB 1: PARTNER SCHOOLS OVERVIEW */}
            {tab === "overview" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">Partner School Profiles & MFB Settlement Accounts</h2>
                            <p className="text-xs text-muted-foreground">
                                Each school holds a segregated MFB Corporate settlement NUBAN for tuition, dues, and campus POS commission sharing.
                            </p>
                        </div>
                        <Button size="sm" onClick={() => setShowSchoolModal(true)} className="whitespace-nowrap shrink-0 font-bold">
                            <Plus className="h-3.5 w-3.5 mr-1.5" /> Register Partner School
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {schools.map((sc) => {
                            const scStudents = (data?.students || []).filter((s: any) => Number(s.school_id) === Number(sc.id))
                            const scShops = (data?.shops || []).filter((sh: any) => Number(sh.school_id) === Number(sc.id))
                            const scInvoices = (data?.invoices || []).filter((i: any) => Number(i.school_id) === Number(sc.id))
                            const billed = scInvoices.reduce((a: number, i: any) => a + Number(i.total_amount_kobo || 0), 0)
                            const paid = scInvoices.reduce((a: number, i: any) => a + Number(i.paid_amount_kobo || 0), 0)
                            const pct = billed > 0 ? Math.round((paid / billed) * 100) : 0

                            return (
                                <div key={sc.id} className="rounded-2xl border bg-card overflow-hidden shadow-sm">
                                    <div style={getSchoolGradientStyle(sc.logo_accent)} className="p-4 sm:p-5 text-white">
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-black uppercase tracking-wider">
                                                        {sc.code}
                                                    </span>
                                                    <span className="text-[11px] font-semibold text-white/90">
                                                        {sc.current_term} · {sc.academic_session}
                                                    </span>
                                                </div>
                                                <h3 className="text-lg font-black mt-1.5 leading-tight">{sc.name}</h3>
                                                <p className="text-xs text-white/85 italic mt-0.5">{sc.motto}</p>
                                            </div>
                                            <div className="text-left sm:text-right shrink-0 pt-2 sm:pt-0 border-t border-white/15 sm:border-t-0">
                                                <p className="text-[10px] uppercase tracking-wider text-white/80 font-bold">MFB Settlement NUBAN</p>
                                                <p className="text-sm font-mono font-black tracking-wider">{sc.settlement_nuban}</p>
                                                <p className="text-xs font-bold text-amber-200 mt-0.5">
                                                    {formatNaira(sc.live_settlement_balance_kobo)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="p-4 sm:p-5 space-y-4">
                                        <div className="grid grid-cols-3 gap-2.5 text-center">
                                            <div className="rounded-xl bg-muted/40 border p-2.5">
                                                <p className="text-lg font-black">{scStudents.length}</p>
                                                <p className="text-[10px] font-bold uppercase text-muted-foreground">Students</p>
                                            </div>
                                            <div className="rounded-xl bg-muted/40 border p-2.5">
                                                <p className="text-lg font-black">{scShops.length}</p>
                                                <p className="text-[10px] font-bold uppercase text-muted-foreground">POS Shops</p>
                                            </div>
                                            <div className="rounded-xl bg-muted/40 border p-2.5">
                                                <p className="text-lg font-black">{(Number(sc.pos_commission_bps || 0) / 100).toFixed(2)}%</p>
                                                <p className="text-[10px] font-bold uppercase text-muted-foreground">POS Fee</p>
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                                                <span className="font-bold text-muted-foreground">Term Fee Collection Progress</span>
                                                <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{pct}% ({formatNaira(paid)} / {formatNaira(billed)})</span>
                                            </div>
                                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                                                    style={{ width: `${Math.min(100, pct)}%` }}
                                                />
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                disabled={busyId === `gen_inv_${sc.id}`}
                                                onClick={() => handleGenerateInvoices(Number(sc.id))}
                                                className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                            >
                                                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" /> Generate Term Invoices
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    setSelectedSchoolFilter(String(sc.id))
                                                    setTab("families")
                                                }}
                                                className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                            >
                                                View Students <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* TAB 2: PARENT MAIN -> MULTIPLE CHILDREN SUB-ACCOUNTS HIERARCHY */}
            {tab === "families" && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">Parent Main Account → Multiple Children Sub-Accounts</h2>
                            <p className="text-xs text-muted-foreground">
                                Every child gets a ring-fenced pocket-money sub-account with live parental spending caps, category filters, and contactless NFC card.
                            </p>
                        </div>
                        <Button size="sm" onClick={() => setShowEnrollModal(true)} className="whitespace-nowrap shrink-0 font-bold">
                            <Plus className="h-3.5 w-3.5 mr-1.5" /> Link Child Sub-Account
                        </Button>
                    </div>

                    {families.map((fam) => (
                        <div key={fam.parentKey} className="rounded-2xl border bg-card shadow-sm overflow-hidden">
                            {/* Parent Main Account Banner */}
                            <div className="bg-muted/40 border-b px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="h-10 w-10 rounded-xl bg-primary text-primary-foreground font-black text-xs flex items-center justify-center shrink-0">
                                        {fam.parentName
                                            .split(/\s+/)
                                            .map((w) => w[0])
                                            .join("")
                                            .slice(0, 2)
                                            .toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-sm font-black truncate">{fam.parentName}</h3>
                                            <Badge variant="outline" className="text-[10px] font-bold whitespace-nowrap">
                                                Main MFB Account · {fam.mainNuban}
                                            </Badge>
                                        </div>
                                        <p className="text-xs text-muted-foreground truncate">
                                            {fam.parentEmail || "MFB Retail Parent"} · {fam.children.length} linked child sub-account(s)
                                        </p>
                                    </div>
                                </div>
                                <div className="text-left sm:text-right shrink-0">
                                    <p className="text-[10px] uppercase font-bold text-muted-foreground">Parent Main Balance</p>
                                    <p className="text-base font-black text-primary tabular-nums">
                                        {formatNaira(fam.mainBalanceKobo)}
                                    </p>
                                </div>
                            </div>

                            {/* Children Sub-Accounts Grid */}
                            <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {fam.children.map((stu) => {
                                    const bal = Number(stu.live_pocket_balance_kobo || 0)
                                    const dailyCap = Number(stu.daily_spend_limit_kobo || 1)
                                    const spentToday = Number(stu.spent_today_kobo || 0)
                                    const pctUsed = Math.min(100, Math.round((spentToday / dailyCap) * 100))
                                    const cats: string[] = Array.isArray(stu.allowed_categories) ? stu.allowed_categories : []
                                    const activeCred = (data?.credentials || []).find(
                                        (c: any) => Number(c.student_id) === Number(stu.id) && c.status === "active"
                                    )

                                    return (
                                        <div
                                            key={stu.id}
                                            className={`rounded-2xl border p-4 space-y-3 transition-all ${
                                                stu.is_frozen
                                                    ? "border-rose-500/40 bg-rose-500/5"
                                                    : "border-border/80 bg-background/60 hover:border-primary/40"
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div
                                                        style={getAvatarGradientStyle(stu.avatar_color)}
                                                        className="h-10 w-10 rounded-xl text-white font-black text-xs flex items-center justify-center shrink-0 shadow-sm"
                                                    >
                                                        {stu.first_name[0]}
                                                        {stu.last_name[0]}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-black truncate">
                                                            {stu.first_name} {stu.last_name}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate">
                                                            {stu.class_grade} · {stu.school_code} · {stu.admission_number}
                                                        </p>
                                                    </div>
                                                </div>
                                                {stu.is_frozen ? (
                                                    <Badge variant="destructive" className="text-[10px] font-black whitespace-nowrap shrink-0">
                                                        FROZEN
                                                    </Badge>
                                                ) : (
                                                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-black whitespace-nowrap shrink-0">
                                                        ACTIVE
                                                    </Badge>
                                                )}
                                            </div>

                                            <div className="flex items-baseline justify-between rounded-xl bg-muted/40 px-3 py-2">
                                                <div>
                                                    <p className="text-[10px] uppercase font-bold text-muted-foreground">Pocket Sub-Account</p>
                                                    <p className="text-xs font-mono font-bold">{stu.pocket_nuban}</p>
                                                </div>
                                                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                    {formatNaira(bal)}
                                                </p>
                                            </div>

                                            {/* Daily Cap Meter */}
                                            <div className="space-y-1">
                                                <div className="flex justify-between text-[11px]">
                                                    <span className="text-muted-foreground font-semibold">Today&apos;s Spend</span>
                                                    <span className="font-bold tabular-nums">
                                                        {formatNaira(spentToday)} / {formatNaira(dailyCap)}
                                                    </span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${pctUsed > 85 ? "bg-rose-500" : "bg-primary"}`}
                                                        style={{ width: `${pctUsed}%` }}
                                                    />
                                                </div>
                                            </div>

                                            {/* Category Pills & NFC Status */}
                                            <div className="flex flex-wrap gap-1">
                                                {cats.map((c) => (
                                                    <span
                                                        key={c}
                                                        className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold capitalize whitespace-nowrap"
                                                    >
                                                        {c}
                                                    </span>
                                                ))}
                                                {activeCred && (
                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-mono font-bold whitespace-nowrap">
                                                        NFC {activeCred.tag_uid.slice(0, 11)}…
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                <Button
                                                    size="sm"
                                                    onClick={() => {
                                                        setFundTarget(stu)
                                                        setFundAmountNaira("5000")
                                                    }}
                                                    className="h-8 text-xs font-bold flex-1 whitespace-nowrap shrink-0"
                                                >
                                                    <Send className="h-3 w-3 mr-1" /> Fund Pocket
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => openControls(stu)}
                                                    className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                                >
                                                    <SlidersHorizontal className="h-3 w-3 mr-1" /> Limits
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={busyId === `freeze_${stu.id}`}
                                                    onClick={() => handleToggleFreeze(Number(stu.id), !stu.is_frozen)}
                                                    className="h-8 px-2.5 text-xs font-bold whitespace-nowrap shrink-0"
                                                    title={stu.is_frozen ? "Unfreeze sub-account" : "Freeze sub-account"}
                                                >
                                                    {stu.is_frozen ? (
                                                        <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                                                    ) : (
                                                        <Lock className="h-3.5 w-3.5 text-rose-500" />
                                                    )}
                                                </Button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* TAB 3: SCHOOL FEES & DUES BILLING */}
            {tab === "fees" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">School Fees, Tuition & Institutional Dues</h2>
                            <p className="text-xs text-muted-foreground">
                                Direct atomic collection from Parent Main MFB Account → School MFB Settlement NUBAN with full or partial installments.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setShowFeeItemModal(true)}
                                className="h-9 whitespace-nowrap shrink-0 font-bold"
                            >
                                <Plus className="h-3.5 w-3.5 mr-1.5" /> Add Fee Item
                            </Button>
                            {schools[0] && (
                                <Button
                                    size="sm"
                                    disabled={busyId !== null}
                                    onClick={() =>
                                        handleGenerateInvoices(
                                            selectedSchoolFilter !== "all" ? Number(selectedSchoolFilter) : Number(schools[0].id)
                                        )
                                    }
                                    className="h-9 whitespace-nowrap shrink-0 font-bold"
                                >
                                    <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" /> Generate Term Invoices
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Active Fee Schedule Catalog Strip */}
                    {feeItems.length > 0 && (
                        <div className="rounded-2xl border bg-card p-4 shadow-sm space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                                    Configured Term Fee Schedule ({feeItems.length} items)
                                </h3>
                                <span className="text-[11px] text-muted-foreground">Included when generating invoices</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                {feeItems.map((fi) => (
                                    <div key={fi.id} className="rounded-xl border bg-muted/30 p-3 flex flex-col justify-between gap-1.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <span className="text-xs font-bold leading-snug">{fi.title}</span>
                                            <Badge variant={fi.is_mandatory ? "default" : "outline"} className="text-[9px] uppercase font-black whitespace-nowrap shrink-0">
                                                {fi.is_mandatory ? "Mandatory" : "Optional"}
                                            </Badge>
                                        </div>
                                        <div className="flex items-center justify-between gap-2 text-[11px]">
                                            <span className="text-muted-foreground truncate">{fi.school_name}</span>
                                            <span className="font-black text-primary tabular-nums shrink-0">{formatNaira(fi.amount_kobo)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Mobile Cards */}
                    <div className="lg:hidden space-y-3">
                        {invoices.map((inv) => {
                            const rem = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
                            return (
                                <div key={inv.id} className="rounded-2xl border bg-card p-4 space-y-2.5 shadow-sm">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-sm font-black truncate">
                                                {inv.first_name} {inv.last_name}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground truncate">
                                                {inv.school_name} · {inv.term} ({inv.invoice_ref})
                                            </p>
                                        </div>
                                        <Badge
                                            variant={inv.status === "paid" ? "default" : inv.status === "partial" ? "secondary" : "destructive"}
                                            className="uppercase text-[10px] font-black whitespace-nowrap shrink-0"
                                        >
                                            {inv.status}
                                        </Badge>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        <div>
                                            <span className="text-muted-foreground">Total Billed:</span>{" "}
                                            <strong className="tabular-nums">{formatNaira(inv.total_amount_kobo)}</strong>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-muted-foreground">Remaining:</span>{" "}
                                            <strong className="text-rose-600 tabular-nums">{formatNaira(rem)}</strong>
                                        </div>
                                    </div>
                                    {inv.status !== "paid" && (
                                        <Button
                                            size="sm"
                                            onClick={() => {
                                                setPayInvoiceTarget(inv)
                                                setPayAmountNaira(String(Math.round(rem / 100)))
                                            }}
                                            className="w-full h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                        >
                                            Pay from Parent Main Account ({formatNaira(rem)})
                                        </Button>
                                    )}
                                </div>
                            )
                        })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden lg:block rounded-2xl border bg-card shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                                    <th className="text-left py-3 px-4 font-black whitespace-nowrap">Invoice Ref</th>
                                    <th className="text-left py-3 px-3 font-black whitespace-nowrap">Student & Class</th>
                                    <th className="text-left py-3 px-3 font-black whitespace-nowrap">School / Term</th>
                                    <th className="text-right py-3 px-3 font-black whitespace-nowrap">Total Billed</th>
                                    <th className="text-right py-3 px-3 font-black whitespace-nowrap">Paid</th>
                                    <th className="text-right py-3 px-3 font-black whitespace-nowrap">Balance</th>
                                    <th className="text-center py-3 px-3 font-black whitespace-nowrap">Status</th>
                                    <th className="text-right py-3 px-4 font-black whitespace-nowrap">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {invoices.map((inv) => {
                                    const rem = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
                                    return (
                                        <tr key={inv.id} className="hover:bg-muted/30">
                                            <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">{inv.invoice_ref}</td>
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <p className="font-bold">
                                                    {inv.first_name} {inv.last_name}
                                                </p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {inv.admission_number} · {inv.class_grade}
                                                </p>
                                            </td>
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <p className="font-semibold">{inv.school_name}</p>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {inv.term} · {inv.academic_session}
                                                </p>
                                            </td>
                                            <td className="py-3 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                                                {formatNaira(inv.total_amount_kobo)}
                                            </td>
                                            <td className="py-3 px-3 text-right font-bold text-emerald-600 tabular-nums whitespace-nowrap">
                                                {formatNaira(inv.paid_amount_kobo)}
                                            </td>
                                            <td className="py-3 px-3 text-right font-black tabular-nums whitespace-nowrap">
                                                {formatNaira(rem)}
                                            </td>
                                            <td className="py-3 px-3 text-center whitespace-nowrap">
                                                <Badge
                                                    variant={
                                                        inv.status === "paid"
                                                            ? "default"
                                                            : inv.status === "partial"
                                                              ? "secondary"
                                                              : "destructive"
                                                    }
                                                    className="uppercase text-[10px] font-black whitespace-nowrap"
                                                >
                                                    {inv.status}
                                                </Badge>
                                            </td>
                                            <td className="py-3 px-4 text-right whitespace-nowrap">
                                                {inv.status === "paid" ? (
                                                    <span className="text-[11px] font-bold text-emerald-600 inline-flex items-center gap-1">
                                                        <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                                                    </span>
                                                ) : (
                                                    <Button
                                                        size="sm"
                                                        onClick={() => {
                                                            setPayInvoiceTarget(inv)
                                                            setPayAmountNaira(String(Math.round(rem / 100)))
                                                        }}
                                                        className="h-7 text-xs font-bold whitespace-nowrap shrink-0"
                                                    >
                                                        Pay Fees
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 4: CAMPUS SHOPS & LIVE POS TERMINAL */}
            {tab === "shops" && (
                <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">Registered Campus Shops & Cashless POS Terminals</h2>
                            <p className="text-xs text-muted-foreground">
                                Feeding halls, snack tuckshops, and bookshops bill student pocket sub-accounts directly with instant vendor MFB settlement.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                                size="sm"
                                variant={showLivePos ? "default" : "outline"}
                                onClick={() => setShowLivePos((v) => !v)}
                                className="h-9 font-bold whitespace-nowrap shrink-0"
                            >
                                <Wifi className="h-3.5 w-3.5 mr-1.5 rotate-90" />
                                {showLivePos ? "Hide Embedded POS" : "Launch Live POS Desk"}
                            </Button>
                            <Button
                                size="sm"
                                onClick={() => setShowShopModal(true)}
                                className="h-9 font-bold whitespace-nowrap shrink-0"
                            >
                                <Plus className="h-3.5 w-3.5 mr-1.5" /> Register Campus Shop
                            </Button>
                        </div>
                    </div>

                    {showLivePos && (
                        <div id="embedded-campus-pos" className="rounded-2xl border-2 border-primary/30 bg-muted/20 p-3 sm:p-5 scroll-mt-20">
                            <CampusPosTerminal initialShopId={activePosShopId} onSaleComplete={loadSnapshot} />
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {shops.map((sh) => (
                            <div key={sh.id} className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                            <Badge variant="outline" className="text-[10px] uppercase font-black whitespace-nowrap">
                                                {sh.category}
                                            </Badge>
                                            <span className="text-[10px] font-mono text-muted-foreground">{sh.terminal_id}</span>
                                        </div>
                                        <h3 className="text-base font-black mt-1 truncate">{sh.name}</h3>
                                        <p className="text-xs text-muted-foreground truncate">
                                            {sh.school_name} · {sh.location_label}
                                        </p>
                                    </div>
                                    <Badge
                                        className={`text-[10px] font-black uppercase whitespace-nowrap shrink-0 ${
                                            sh.status === "active"
                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                                                : "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30"
                                        }`}
                                    >
                                        {sh.status}
                                    </Badge>
                                </div>

                                <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-3 text-xs">
                                    <div>
                                        <p className="text-[10px] text-muted-foreground font-bold uppercase">Settlement NUBAN</p>
                                        <p className="font-mono font-black">{sh.settlement_nuban}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px] text-muted-foreground font-bold uppercase">Total POS Sales</p>
                                        <p className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                            {formatNaira(sh.total_sales_kobo)}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                    <span className="truncate">Operator: <strong className="text-foreground">{sh.operator_name}</strong></span>
                                    <span className="shrink-0">{(sh.catalog || []).length} items · {sh.tx_count} taps</span>
                                </div>

                                <div className="flex items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            setActivePosShopId(Number(sh.id))
                                            setShowLivePos(true)
                                            setTimeout(() => {
                                                document.getElementById("embedded-campus-pos")?.scrollIntoView({ behavior: "smooth", block: "start" })
                                            }, 60)
                                        }}
                                        className="flex-1 h-8 text-xs font-bold whitespace-nowrap shrink-0"
                                    >
                                        <Wifi className="h-3.5 w-3.5 mr-1.5 rotate-90 text-emerald-600" /> Open POS Billing
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={busyId === `shop_status_${sh.id}`}
                                        onClick={() => handleToggleShopStatus(Number(sh.id), sh.status === "active" ? "suspended" : "active")}
                                        className={`h-8 px-2.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                                            sh.status === "active" ? "text-rose-600 hover:text-rose-700" : "text-emerald-600 hover:text-emerald-700"
                                        }`}
                                    >
                                        {sh.status === "active" ? "Suspend" : "Activate"}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* TAB 5: NFC CARDS, TAGS & UNIFIED LEDGER */}
            {tab === "nfc" && (
                <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">Issued Student NFC Smart Cards, Wristbands & RFID Tags</h2>
                            <p className="text-xs text-muted-foreground">
                                Click the QR icon on any card to inspect its HMAC-signed campus QR pass, write to a physical Web NFC tag, or revoke a lost tag.
                            </p>
                        </div>
                        {students[0] && (
                            <Button
                                size="sm"
                                onClick={() => setIssueCredTarget(students[0])}
                                className="h-9 font-bold whitespace-nowrap shrink-0"
                            >
                                <Radio className="h-3.5 w-3.5 mr-1.5" /> Issue / Bind New NFC Tag
                            </Button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                        {credentials.map((cred) => {
                            const stu = (data?.students || []).find((s: any) => Number(s.id) === Number(cred.student_id))
                            return (
                                <div key={cred.id} className="space-y-2">
                                    <StudentNfcCard
                                        data={{
                                            studentId: Number(cred.student_id),
                                            fullName: `${cred.first_name} ${cred.last_name}`,
                                            classGrade: cred.class_grade,
                                            houseGroup: stu?.house_group,
                                            admissionNumber: cred.admission_number,
                                            schoolName: cred.school_name,
                                            schoolCode: cred.school_code,
                                            schoolAccent: cred.school_accent,
                                            avatarColor: cred.avatar_color,
                                            pocketNuban: cred.pocket_nuban,
                                            balanceKobo: Number(stu?.live_pocket_balance_kobo || 0),
                                            isFrozen: Boolean(stu?.is_frozen),
                                            credential: cred,
                                        }}
                                        onToggleFreeze={
                                            stu ? (next) => handleToggleFreeze(Number(stu.id), next) : undefined
                                        }
                                        busy={busyId === `freeze_${cred.student_id}`}
                                    />
                                    <div className="flex items-center justify-between gap-2 px-1">
                                        <span className="text-[11px] font-mono text-muted-foreground truncate">
                                            {cred.card_serial} · {cred.tap_count || 0} taps
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {cred.status === "active" ? (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={busyId === `cred_status_${cred.id}`}
                                                    onClick={() => handleCredentialStatus(Number(cred.id), "lost")}
                                                    className="h-7 px-2 text-[11px] font-bold text-rose-600 hover:text-rose-700 whitespace-nowrap shrink-0"
                                                >
                                                    Mark Lost
                                                </Button>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={busyId === `cred_status_${cred.id}`}
                                                    onClick={() => handleCredentialStatus(Number(cred.id), "active")}
                                                    className="h-7 px-2 text-[11px] font-bold text-emerald-600 whitespace-nowrap shrink-0"
                                                >
                                                    Reactivate
                                                </Button>
                                            )}
                                            {stu && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setIssueCredTarget(stu)}
                                                    className="h-7 px-2 text-[11px] font-bold whitespace-nowrap shrink-0"
                                                >
                                                    + Add Tag
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>

                    {/* Unified School & Campus POS Audit Ledger */}
                    <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                        <h3 className="text-sm font-black">Unified School & Campus POS Ledger (Double-Entry GL 2300)</h3>

                        {/* Mobile cards */}
                        <div className="lg:hidden space-y-2.5">
                            {transactions.slice(0, 15).map((tx) => (
                                <div key={tx.id} className="rounded-xl border p-3 bg-background/60 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-black truncate">{tx.student_name || tx.school_name}</span>
                                        <span className="text-xs font-black tabular-nums shrink-0">{formatNaira(tx.amount_kobo)}</span>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground truncate">{tx.item_summary || tx.narration}</p>
                                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                        <span className="uppercase font-bold">{String(tx.tx_type).replace("_", " ")}</span>
                                        <span className="font-mono">{tx.gl_journal_ref || tx.reference}</span>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Desktop table */}
                        <div className="hidden lg:block overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="border-b text-[10px] uppercase tracking-wider text-muted-foreground">
                                        <th className="text-left py-2.5 pr-3 font-black whitespace-nowrap">Reference / GL</th>
                                        <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Type</th>
                                        <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Student / School</th>
                                        <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Details</th>
                                        <th className="text-left py-2.5 px-3 font-black whitespace-nowrap">Channel</th>
                                        <th className="text-right py-2.5 pl-3 font-black whitespace-nowrap">Amount</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {transactions.slice(0, 25).map((tx) => (
                                        <tr key={tx.id} className="hover:bg-muted/30">
                                            <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap">
                                                <p className="font-bold">{tx.reference}</p>
                                                {tx.gl_journal_ref && (
                                                    <p className="text-[10px] text-emerald-600">{tx.gl_journal_ref}</p>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                <Badge variant="outline" className="text-[10px] uppercase font-bold whitespace-nowrap">
                                                    {String(tx.tx_type).replace("_", " ")}
                                                </Badge>
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                <p className="font-bold">{tx.student_name || "—"}</p>
                                                <p className="text-[11px] text-muted-foreground">{tx.shop_name || tx.school_name}</p>
                                            </td>
                                            <td className="py-2.5 px-3 max-w-[260px] truncate text-muted-foreground">
                                                {tx.item_summary || tx.narration}
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap text-[11px] capitalize">
                                                {String(tx.auth_method || "portal").replace("_", " ")}
                                            </td>
                                            <td className="py-2.5 pl-3 text-right font-black tabular-nums whitespace-nowrap">
                                                {formatNaira(tx.amount_kobo)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 6: STAKEHOLDER OFFICES & ROLE ACCESS REGISTRY */}
            {tab === "offices" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-black">Stakeholder Offices, Bank Staff & Multi-Profile Access</h2>
                            <p className="text-xs text-muted-foreground">
                                Manage access for Bank Staff, School Principals, Bursars, Registrars, Welfare Matrons, Campus Shop Owners, Cashiers, Parents & Students.
                            </p>
                        </div>
                        <Button size="sm" onClick={() => setShowMemberModal(true)} className="h-9 font-bold whitespace-nowrap shrink-0">
                            <Plus className="h-3.5 w-3.5 mr-1.5" /> Assign Stakeholder Role
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                        {memberships.map((m) => (
                            <div key={m.id} className="rounded-2xl border bg-card p-4 shadow-sm space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-sm font-black truncate">{m.display_name}</p>
                                        <p className="text-xs font-semibold text-primary truncate">{m.office_title}</p>
                                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                            {m.shop_name
                                                ? `${m.shop_name} (${m.school_code || "Campus"})`
                                                : m.school_name || "All Partner Schools"}
                                        </p>
                                    </div>
                                    <Badge
                                        variant={m.status === "active" ? "default" : "destructive"}
                                        className="text-[9px] uppercase font-black whitespace-nowrap shrink-0"
                                    >
                                        {m.status}
                                    </Badge>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-2 border-t text-[11px]">
                                    <span className="font-mono text-muted-foreground truncate">{m.email || m.persona_key}</span>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={busyId === `mem_${m.id}`}
                                        onClick={() => handleToggleMembership(Number(m.id), m.status === "active" ? "suspended" : "active")}
                                        className={`h-7 px-2 text-[11px] font-bold whitespace-nowrap shrink-0 ${
                                            m.status === "active" ? "text-rose-600" : "text-emerald-600"
                                        }`}
                                    >
                                        {m.status === "active" ? "Suspend" : "Restore"}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ============ MODALS ============ */}
            {showMemberModal && (
                <ModalShell
                    title="Assign Stakeholder Office Role"
                    subtitle="Grants real role-scoped access to Bank Staff, School Management Offices, or Campus Shop Operators."
                    onClose={() => setShowMemberModal(false)}
                >
                    <form onSubmit={handleCreateMembership} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Full Name *</label>
                                <Input required value={memberForm.displayName} onChange={(e) => setMemberForm((p) => ({ ...p, displayName: e.target.value }))} placeholder="e.g. Mrs. Amaka Osei" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Office Role *</label>
                                <select value={memberForm.officeRole} onChange={(e) => setMemberForm((p) => ({ ...p, officeRole: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="bank_staff">Bank Relationship Officer / Staff</option>
                                    <option value="bank_superadmin">Bank Superadmin</option>
                                    <option value="school_principal">School Principal / Director</option>
                                    <option value="school_bursar">School Bursar / Accounts</option>
                                    <option value="school_registrar">School Registrar / Admissions</option>
                                    <option value="school_welfare">School Welfare / Matron Desk</option>
                                    <option value="shop_owner">Campus Shop Owner</option>
                                    <option value="shop_cashier">Campus Shop Cashier</option>
                                </select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">School Scope (Optional)</label>
                                <select value={memberForm.schoolId} onChange={(e) => setMemberForm((p) => ({ ...p, schoolId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="">All Schools / Bank-Wide</option>
                                    {schools.map((sc) => (
                                        <option key={sc.id} value={sc.id}>{sc.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Campus Shop (If Vendor/Cashier)</label>
                                <select value={memberForm.shopId} onChange={(e) => setMemberForm((p) => ({ ...p, shopId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="">None</option>
                                    {shops.map((sh) => (
                                        <option key={sh.id} value={sh.id}>{sh.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Email</label>
                                <Input value={memberForm.email} onChange={(e) => setMemberForm((p) => ({ ...p, email: e.target.value }))} placeholder="staff@banksuite.mfb" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Custom Title (Optional)</label>
                                <Input value={memberForm.officeTitle} onChange={(e) => setMemberForm((p) => ({ ...p, officeTitle: e.target.value }))} placeholder="e.g. Senior School Bursar" className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setShowMemberModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "create_member"}>Save Office Profile</Button>
                        </div>
                    </form>
                </ModalShell>
            )}
            {/* 1. Register Partner School Modal */}
            {showSchoolModal && (
                <ModalShell title="Register Partner School" subtitle="Automatically provisions a Corporate MFB settlement NUBAN and starter fee schedule." onClose={() => setShowSchoolModal(false)}>
                    <form onSubmit={handleRegisterSchool} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                                <label className="text-[11px] font-bold">School Name *</label>
                                <Input required value={schoolForm.name} onChange={(e) => setSchoolForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Royal Scholars Academy" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Short Code</label>
                                <Input value={schoolForm.code} onChange={(e) => setSchoolForm((p) => ({ ...p, code: e.target.value }))} placeholder="RSA" className="mt-1 h-9 text-xs uppercase" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">School Motto</label>
                            <Input value={schoolForm.motto} onChange={(e) => setSchoolForm((p) => ({ ...p, motto: e.target.value }))} placeholder="Knowledge, Character & Service" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Bursar Email</label>
                                <Input value={schoolForm.contactEmail} onChange={(e) => setSchoolForm((p) => ({ ...p, contactEmail: e.target.value }))} placeholder="bursar@school.edu.ng" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">POS Commission (bps, 50 = 0.5%)</label>
                                <Input type="number" min="0" max="500" value={schoolForm.posCommissionBps} onChange={(e) => setSchoolForm((p) => ({ ...p, posCommissionBps: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold block mb-1.5">School Crest & NFC Card Theme</label>
                            <div className="grid grid-cols-3 gap-2">
                                {SCHOOL_ACCENT_PRESETS.map((preset) => {
                                    const active = schoolForm.logoAccent === preset.tailwindKey
                                    return (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => setSchoolForm((p) => ({ ...p, logoAccent: preset.tailwindKey }))}
                                            style={{ backgroundImage: preset.gradient }}
                                            className={`h-9 rounded-xl text-white text-[11px] font-black px-2 shadow-sm transition-all ${
                                                active ? "ring-2 ring-offset-2 ring-primary scale-[1.02]" : "opacity-85 hover:opacity-100"
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setShowSchoolModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "register_school"}>
                                {busyId === "register_school" ? "Provisioning..." : "Create School & MFB NUBAN"}
                            </Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 2. Enroll Student & Provision Pocket Sub-Account + NFC Card Modal */}
            {showEnrollModal && (
                <ModalShell title="Enroll Student & Link Pocket Sub-Account" subtitle="Links a child sub-account to a Parent Main MFB Account and auto-issues an active NFC Smart Card." onClose={() => setShowEnrollModal(false)}>
                    <form onSubmit={handleEnrollStudent} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Partner School *</label>
                                <select required value={enrollForm.schoolId} onChange={(e) => setEnrollForm((p) => ({ ...p, schoolId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2.5 text-xs font-semibold">
                                    {schools.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Parent Main MFB Account *</label>
                                <select required value={enrollForm.parentMainAccountId} onChange={(e) => setEnrollForm((p) => ({ ...p, parentMainAccountId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2.5 text-xs font-semibold">
                                    {(data?.parentAccounts || []).map((a: any) => (
                                        <option key={a.id} value={a.id}>
                                            {a.holder_name} · {a.account_number} ({formatNaira(a.balance)})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Child First Name *</label>
                                <Input required value={enrollForm.firstName} onChange={(e) => setEnrollForm((p) => ({ ...p, firstName: e.target.value }))} placeholder="e.g. Chidera" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Child Last Name *</label>
                                <Input required value={enrollForm.lastName} onChange={(e) => setEnrollForm((p) => ({ ...p, lastName: e.target.value }))} placeholder="e.g. Okafor" className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Class / Grade *</label>
                                <Input required value={enrollForm.classGrade} onChange={(e) => setEnrollForm((p) => ({ ...p, classGrade: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Daily Cap (₦)</label>
                                <Input type="number" value={enrollForm.dailyLimitNaira} onChange={(e) => setEnrollForm((p) => ({ ...p, dailyLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Initial Top-Up (₦)</label>
                                <Input type="number" value={enrollForm.initialFundingNaira} onChange={(e) => setEnrollForm((p) => ({ ...p, initialFundingNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">NFC / Tag Form Factor</label>
                                <select value={enrollForm.credentialType} onChange={(e) => setEnrollForm((p) => ({ ...p, credentialType: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="nfc_card">NFC Smart ID Card</option>
                                    <option value="nfc_wristband">NFC Silicone Wristband</option>
                                    <option value="rfid_tag">RFID Keyfob Tag</option>
                                    <option value="qr_badge">Signed QR Badge</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">4-Digit POS PIN</label>
                                <Input maxLength={4} value={enrollForm.studentPin} onChange={(e) => setEnrollForm((p) => ({ ...p, studentPin: e.target.value.replace(/\D/g, "").slice(0, 4) }))} className="mt-1 h-9 text-xs font-mono" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Hardware UID (Optional)</label>
                                <Input value={enrollForm.customTagUid} onChange={(e) => setEnrollForm((p) => ({ ...p, customTagUid: e.target.value }))} placeholder="Auto-generated" className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setShowEnrollModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "enroll_student"}>
                                {busyId === "enroll_student" ? "Enrolling..." : "Create Sub-Account & Issue NFC"}
                            </Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 3. Fund Pocket Money Modal */}
            {fundTarget && (
                <ModalShell title={`Fund ${fundTarget.first_name}'s Pocket Sub-Account`} subtitle={`Atomic transfer from Parent Main NUBAN (${fundTarget.parent_main_nuban}) → Pocket NUBAN (${fundTarget.pocket_nuban}).`} onClose={() => setFundTarget(null)}>
                    <form onSubmit={handleFundPocket} className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                            {["2000", "5000", "10000", "20000"].map((amt) => (
                                <button
                                    key={amt}
                                    type="button"
                                    onClick={() => setFundAmountNaira(amt)}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-black ${
                                        fundAmountNaira === amt ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40"
                                    }`}
                                >
                                    ₦{Number(amt).toLocaleString()}
                                </button>
                            ))}
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Amount (₦) *</label>
                            <Input required type="number" min="100" value={fundAmountNaira} onChange={(e) => setFundAmountNaira(e.target.value)} className="mt-1 h-10 text-base font-black" />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Narration</label>
                            <Input value={fundNarration} onChange={(e) => setFundNarration(e.target.value)} placeholder="Weekly feeding & snacks allowance" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setFundTarget(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Transfer Pocket Money</Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 4. Parental Spending Controls Modal */}
            {controlTarget && (
                <ModalShell title={`Spending Controls · ${controlTarget.first_name} ${controlTarget.last_name}`} subtitle="Configure daily spending caps, allowed campus shop categories, and 4-digit PIN rules." onClose={() => setControlTarget(null)}>
                    <form onSubmit={handleSaveControls} className="space-y-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Daily Limit (₦)</label>
                                <Input type="number" value={ctrlForm.dailyLimitNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, dailyLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Per-Tx Cap (₦)</label>
                                <Input type="number" value={ctrlForm.perTxLimitNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, perTxLimitNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">PIN Above (₦)</label>
                                <Input type="number" value={ctrlForm.pinThresholdNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, pinThresholdNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold block mb-1.5">Allowed Campus Shop Categories</label>
                            <div className="grid grid-cols-2 gap-2">
                                {ALL_CATEGORIES.map((cat) => {
                                    const checked = ctrlForm.allowedCategories.includes(cat.id)
                                    return (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() =>
                                                setCtrlForm((p) => ({
                                                    ...p,
                                                    allowedCategories: checked
                                                        ? p.allowedCategories.filter((x) => x !== cat.id)
                                                        : [...p.allowedCategories, cat.id],
                                                }))
                                            }
                                            className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-all ${
                                                checked
                                                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                                    : "border-border bg-muted/30 text-muted-foreground"
                                            }`}
                                        >
                                            {checked ? "✓ " : "✕ "} {cat.label}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Auto-Allowance (₦)</label>
                                <Input type="number" value={ctrlForm.autoAllowanceNaira} onChange={(e) => setCtrlForm((p) => ({ ...p, autoAllowanceNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Schedule</label>
                                <select value={ctrlForm.autoAllowanceFrequency} onChange={(e) => setCtrlForm((p) => ({ ...p, autoAllowanceFrequency: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="none">Manual Only</option>
                                    <option value="daily">Daily</option>
                                    <option value="weekly">Weekly</option>
                                    <option value="monthly">Monthly</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Reset 4-Digit PIN</label>
                                <Input maxLength={4} value={ctrlForm.newPin} onChange={(e) => setCtrlForm((p) => ({ ...p, newPin: e.target.value.replace(/\D/g, "").slice(0, 4) }))} placeholder="Optional" className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setControlTarget(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Save Controls</Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 5. Register Campus Shop Modal */}
            {showShopModal && (
                <ModalShell title="Register Campus Shop & POS Terminal" subtitle="Provisions an MFB Corporate vendor settlement NUBAN, POS Terminal ID, and starter product catalog." onClose={() => setShowShopModal(false)}>
                    <form onSubmit={handleRegisterShop} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Partner School *</label>
                                <select required value={shopForm.schoolId} onChange={(e) => setShopForm((p) => ({ ...p, schoolId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    {schools.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Shop Category *</label>
                                <select value={shopForm.category} onChange={(e) => setShopForm((p) => ({ ...p, category: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    {ALL_CATEGORIES.map((c) => (
                                        <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Campus Shop Name *</label>
                            <Input required value={shopForm.name} onChange={(e) => setShopForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Emerald Cafeteria & Kitchen" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Campus Location</label>
                                <Input value={shopForm.locationLabel} onChange={(e) => setShopForm((p) => ({ ...p, locationLabel: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Vendor / Cashier Name *</label>
                                <Input required value={shopForm.operatorName} onChange={(e) => setShopForm((p) => ({ ...p, operatorName: e.target.value }))} placeholder="Mrs. Ngozi Okoro" className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setShowShopModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "register_shop"}>Provision Shop & POS ID</Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 6. Create Fee Schedule Item Modal */}
            {showFeeItemModal && (
                <ModalShell title="Add School Fee Schedule Item" subtitle="Add tuition, feeding, PTA, lab, or transport dues to a school's billing catalog." onClose={() => setShowFeeItemModal(false)}>
                    <form onSubmit={handleCreateFeeItem} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">School *</label>
                                <select required value={feeForm.schoolId} onChange={(e) => setFeeForm((p) => ({ ...p, schoolId: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    {schools.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Category</label>
                                <select value={feeForm.category} onChange={(e) => setFeeForm((p) => ({ ...p, category: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="tuition">Tuition</option>
                                    <option value="feeding">Feeding Plan</option>
                                    <option value="books">Books & Supplies</option>
                                    <option value="pta">PTA & Dues</option>
                                    <option value="uniform">Uniforms</option>
                                    <option value="transport">School Bus / Transport</option>
                                    <option value="exam">Exam Levy</option>
                                </select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Fee Title *</label>
                                <Input required value={feeForm.title} onChange={(e) => setFeeForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Robotics & Coding Lab Levy" className="mt-1 h-9 text-xs" />
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Amount (₦) *</label>
                                <Input required type="number" min="100" value={feeForm.amountNaira} onChange={(e) => setFeeForm((p) => ({ ...p, amountNaira: e.target.value }))} className="mt-1 h-9 text-xs" />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setShowFeeItemModal(false)}>Cancel</Button>
                            <Button type="submit" disabled={busyId === "create_fee_item"}>Add Fee Item</Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 7. Pay School Fee Invoice Modal */}
            {payInvoiceTarget && (
                <ModalShell title={`Settle School Fees · ${payInvoiceTarget.invoice_ref}`} subtitle={`Direct MFB transfer from Parent Main Account → ${payInvoiceTarget.school_name} (${payInvoiceTarget.settlement_nuban}).`} onClose={() => setPayInvoiceTarget(null)}>
                    <form onSubmit={handlePayInvoice} className="space-y-3">
                        <div className="rounded-xl bg-muted/40 border p-3 space-y-1 text-xs">
                            <p className="font-black">{payInvoiceTarget.first_name} {payInvoiceTarget.last_name} ({payInvoiceTarget.class_grade})</p>
                            {(payInvoiceTarget.line_items || []).map((li: any, idx: number) => (
                                <div key={idx} className="flex justify-between">
                                    <span className="text-muted-foreground">{li.title}</span>
                                    <span className="font-mono font-bold">{formatNaira(li.amountKobo)}</span>
                                </div>
                            ))}
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Payment Amount (₦ — full or installment)</label>
                            <Input required type="number" min="100" value={payAmountNaira} onChange={(e) => setPayAmountNaira(e.target.value)} className="mt-1 h-10 text-base font-black" />
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setPayInvoiceTarget(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Debit Parent & Settle School</Button>
                        </div>
                    </form>
                </ModalShell>
            )}

            {/* 8. Issue / Bind NFC Card, Wristband or RFID Tag Modal */}
            {issueCredTarget && (
                <ModalShell title="Issue / Bind Student NFC Card or Tag" subtitle={`Bind a physical ISO 14443A NFC card, wristband, or RFID keyfob to ${issueCredTarget.first_name} ${issueCredTarget.last_name}.`} onClose={() => setIssueCredTarget(null)}>
                    <form onSubmit={handleIssueCredential} className="space-y-3">
                        <div>
                            <label className="text-[11px] font-bold">Student</label>
                            <select value={issueCredTarget.id} onChange={(e) => {
                                const found = students.find((s) => Number(s.id) === Number(e.target.value))
                                if (found) setIssueCredTarget(found)
                            }} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                {students.map((s) => (
                                    <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.admission_number})</option>
                                ))}
                            </select>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-[11px] font-bold">Credential Type</label>
                                <select value={credForm.credentialType} onChange={(e) => setCredForm((p) => ({ ...p, credentialType: e.target.value }))} className="mt-1 w-full h-9 rounded-lg border bg-background px-2 text-xs font-semibold">
                                    <option value="nfc_card">Contactless NFC Smart Card</option>
                                    <option value="nfc_wristband">NFC Silicone Wristband</option>
                                    <option value="rfid_tag">RFID Keyfob Tag</option>
                                    <option value="qr_badge">Signed Digital QR Badge</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold">Custom Hardware UID (Optional)</label>
                                <Input value={credForm.tagUid} onChange={(e) => setCredForm((p) => ({ ...p, tagUid: e.target.value }))} placeholder="04:A8:... or leave blank" className="mt-1 h-9 text-xs font-mono" />
                            </div>
                        </div>
                        <div>
                            <label className="text-[11px] font-bold">Label</label>
                            <Input value={credForm.displayLabel} onChange={(e) => setCredForm((p) => ({ ...p, displayLabel: e.target.value }))} placeholder="e.g. Term 2 Backup Wristband" className="mt-1 h-9 text-xs" />
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => setIssueCredTarget(null)}>Cancel</Button>
                            <Button type="submit" disabled={busyId !== null}>Issue & Sign Credential</Button>
                        </div>
                    </form>
                </ModalShell>
            )}
        </div>
    )
}

function ModalShell({
    title,
    subtitle,
    onClose,
    children,
}: {
    title: string
    subtitle?: string
    onClose: () => void
    children: React.ReactNode
}) {
    return (
        <SchoolModal title={title} subtitle={subtitle} onClose={onClose} maxWidth="lg">
            {children}
        </SchoolModal>
    )
}
