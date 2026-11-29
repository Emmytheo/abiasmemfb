"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
    ShieldCheck,
    ShieldAlert,
    ShieldOff,
    Users,
    Lock,
    Check,
    Minus,
    Play,
    Plus,
    RefreshCw,
    Search,
    Building2,
    GraduationCap,
    Store,
    Landmark,
    UserCheck,
    AlertTriangle,
    RotateCcw,
    Trash2,
    Power,
    Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { useScope } from "@/context/scope-context"
import {
    CAPABILITY_CATALOG,
    PERSONA_DEFINITIONS,
    PERSONA_ORDER,
    SERVICE_DOMAINS,
    type CapabilityKey,
    type PersonaRole,
    type PersonaTier,
    type ServiceDomain,
} from "@/lib/auth/access-matrix"
import { toast } from "sonner"

const TIER_FILTERS: Array<{ id: "all" | PersonaTier; label: string }> = [
    { id: "all", label: "All 21 Personas" },
    { id: "bank", label: "Bank Institution (5)" },
    { id: "retail_network", label: "Retail / Coop / Agency (3)" },
    { id: "business", label: "Registered Business Suite (5)" },
    { id: "school_campus", label: "School, Shops, Parent & Kid (8)" },
]

const QUICK_POLICY_SCENARIOS: Array<{
    title: string
    personaRole: PersonaRole
    capability: CapabilityKey
    expected: "ALLOWED" | "DENIED"
}> = [
    { title: "Bank Auditor tries OTC Teller Posting", personaRole: "bank_auditor", capability: "bank.teller.post", expected: "DENIED" },
    { title: "Bank Teller tries Bypassing ₦5M Maker-Checker", personaRole: "bank_teller", capability: "bank.teller.bypass_threshold", expected: "DENIED" },
    { title: "Branch Ops approves Maker-Checker Queue", personaRole: "bank_branch_ops", capability: "bank.approvals.review", expected: "ALLOWED" },
    { title: "Business Cashier tries Bulk HR Payroll", personaRole: "business_cashier", capability: "business.payroll.execute", expected: "DENIED" },
    { title: "Business Finance executes Bulk HR Payroll", personaRole: "business_finance", capability: "business.payroll.execute", expected: "ALLOWED" },
    { title: "Business Finance tries Rotating API Keys", personaRole: "business_finance", capability: "business.api_keys.manage", expected: "DENIED" },
    { title: "Business Developer configures Webhooks", personaRole: "business_developer", capability: "business.webhooks.manage", expected: "ALLOWED" },
    { title: "School Welfare tries Bursary Withdrawal", personaRole: "school_welfare", capability: "school.bursary.payout", expected: "DENIED" },
    { title: "School Bursar withdraws Tuition Settlement", personaRole: "school_bursar", capability: "school.bursary.payout", expected: "ALLOWED" },
    { title: "School Bursar tries Issuing NFC Card", personaRole: "school_bursar", capability: "school.nfc.manage", expected: "DENIED" },
    { title: "Shop Cashier tries Campus POS Refund", personaRole: "shop_cashier", capability: "shop.pos.refund", expected: "DENIED" },
    { title: "Shop Cashier bills Student on Assigned POS", personaRole: "shop_cashier", capability: "shop.pos.charge", expected: "ALLOWED" },
    { title: "Shop Owner edits Menu Catalog & Refunds", personaRole: "shop_owner", capability: "shop.catalog.manage", expected: "ALLOWED" },
    { title: "Student tries Unfreezing Own Card / Raising Cap", personaRole: "student", capability: "parent.controls.manage", expected: "DENIED" },
    { title: "Student triggers Emergency Self-Freeze", personaRole: "student", capability: "student.card.self_freeze", expected: "ALLOWED" },
]

export function AccessMatrixConsole() {
    const router = useRouter()
    const { accessContext, switchProfile, resetToPrimaryRole } = useScope()

    const [loading, setLoading] = React.useState(true)
    const [data, setData] = React.useState<any>(null)
    const [tab, setTab] = React.useState<"matrix" | "directory" | "tester" | "audit">("matrix")
    const [tierFilter, setTierFilter] = React.useState<"all" | PersonaTier>("all")
    const [domainFilter, setDomainFilter] = React.useState<"all" | ServiceDomain>("all")
    const [search, setSearch] = React.useState("")
    const [switchingKey, setSwitchingKey] = React.useState<string | null>(null)

    // Grant Role Modal state
    const [showGrantModal, setShowGrantModal] = React.useState(false)
    const [grantBusy, setGrantBusy] = React.useState(false)
    const [grantForm, setGrantForm] = React.useState({
        display_name: "",
        email: "",
        persona_role: "bank_teller" as PersonaRole,
        role_title: "",
        school_id: "",
        shop_id: "",
        student_id: "",
        owner_user_id: "",
    })

    // Live Policy Tester state
    const [testRole, setTestRole] = React.useState<PersonaRole>("shop_cashier")
    const [testCap, setTestCap] = React.useState<CapabilityKey>("shop.pos.refund")
    const [testResult, setTestResult] = React.useState<any>(null)
    const [testing, setTesting] = React.useState(false)

    const loadData = React.useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch("/api/admin/access-matrix", { cache: "no-store" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Unable to load Access Matrix")
            setData(json)
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setLoading(false)
        }
    }, [])

    React.useEffect(() => {
        loadData()
    }, [loadData])

    const filteredPersonas = React.useMemo(() => {
        return PERSONA_ORDER.map((r) => PERSONA_DEFINITIONS[r]).filter((p) => {
            if (tierFilter !== "all" && p.tier !== tierFilter) return false
            if (search.trim()) {
                const q = search.toLowerCase()
                return (
                    p.label.toLowerCase().includes(q) ||
                    p.role.toLowerCase().includes(q) ||
                    p.summary.toLowerCase().includes(q) ||
                    p.entityScopeRule.toLowerCase().includes(q)
                )
            }
            return true
        })
    }, [tierFilter, search])

    const filteredCapabilities = React.useMemo(() => {
        return CAPABILITY_CATALOG.filter((c) => {
            if (domainFilter !== "all" && c.domain !== domainFilter) return false
            if (search.trim()) {
                const q = search.toLowerCase()
                if (
                    c.label.toLowerCase().includes(q) ||
                    c.key.toLowerCase().includes(q) ||
                    c.description.toLowerCase().includes(q)
                ) {
                    return true
                }
                // Keep all caps visible if user searched a persona name
                if (filteredPersonas.length < PERSONA_ORDER.length) return true
                return false
            }
            return true
        })
    }, [domainFilter, search, filteredPersonas.length])

    const findMatchingProfileForRole = React.useCallback(
        (role: PersonaRole) => {
            const list: any[] = data?.profiles || accessContext?.profiles || []
            return list.find((p) => p.personaRole === role)
        },
        [data?.profiles, accessContext?.profiles]
    )

    const handleLaunchRole = async (profileKey: string, fallbackHref?: string) => {
        setSwitchingKey(profileKey)
        try {
            const res = await switchProfile(profileKey)
            if (!res.ok) {
                toast.error(res.error || "Unable to switch into role")
                return
            }
            toast.success("Switched active role with real server-side enforcement!")
            router.push(res.defaultHref || fallbackHref || "/client-dashboard")
            router.refresh()
        } finally {
            setSwitchingKey(null)
        }
    }

    const handleGrantRole = async (e: React.FormEvent) => {
        e.preventDefault()
        setGrantBusy(true)
        try {
            const res = await fetch("/api/admin/access-matrix", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    display_name: grantForm.display_name,
                    email: grantForm.email || undefined,
                    persona_role: grantForm.persona_role,
                    role_title: grantForm.role_title || undefined,
                    school_id: grantForm.school_id ? Number(grantForm.school_id) : undefined,
                    shop_id: grantForm.shop_id ? Number(grantForm.shop_id) : undefined,
                    student_id: grantForm.student_id ? Number(grantForm.student_id) : undefined,
                    owner_user_id: grantForm.owner_user_id || undefined,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Failed to grant role access")
            toast.success(`Granted ${PERSONA_DEFINITIONS[grantForm.persona_role].label} to ${grantForm.display_name}!`)
            setShowGrantModal(false)
            setGrantForm({
                display_name: "",
                email: "",
                persona_role: "bank_teller",
                role_title: "",
                school_id: "",
                shop_id: "",
                student_id: "",
                owner_user_id: "",
            })
            await loadData()
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setGrantBusy(false)
        }
    }

    const handleToggleAssignment = async (id: number, currentStatus: string) => {
        try {
            const nextStatus = currentStatus === "active" ? "suspended" : "active"
            const res = await fetch("/api/admin/access-matrix", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, status: nextStatus }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(`Role assignment marked ${nextStatus}.`)
            await loadData()
        } catch (err: any) {
            toast.error(err.message)
        }
    }

    const handleDeleteAssignment = async (id: number) => {
        try {
            const res = await fetch(`/api/admin/access-matrix?id=${id}`, { method: "DELETE" })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success("Role assignment revoked.")
            await loadData()
        } catch (err: any) {
            toast.error(err.message)
        }
    }

    const runPolicyTest = async (role: PersonaRole, cap: CapabilityKey) => {
        setTestRole(role)
        setTestCap(cap)
        setTesting(true)
        try {
            const res = await fetch("/api/admin/access-matrix", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "test_policy", persona_role: role, capability: cap }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            setTestResult(json)
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setTesting(false)
        }
    }

    const assignments: any[] = data?.assignments || []
    const merchantTeam: any[] = data?.merchantTeam || []
    const schoolMemberships: any[] = data?.schoolMemberships || []
    const securityEvents: any[] = data?.recentSecurityEvents || []
    const totalDirectoryCount = assignments.length + merchantTeam.length + schoolMemberships.length

    const needsSchoolSelect = ["school_principal", "school_bursar", "school_registrar", "school_welfare", "shop_owner", "shop_cashier", "parent", "student"].includes(grantForm.persona_role)
    const needsShopSelect = ["shop_owner", "shop_cashier"].includes(grantForm.persona_role)
    const needsMerchantOwner = ["business_admin", "business_finance", "business_cashier", "business_developer", "business_viewer"].includes(grantForm.persona_role)
    const needsStudentSelect = grantForm.persona_role === "student"

    return (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 w-full min-w-0">
            <BankPageHeader
                badge="Unified Banking IAM · RBAC + ABAC + Entity Scoping"
                livePill={accessContext?.isSimulated ? `Enforcing: ${PERSONA_DEFINITIONS[accessContext.activeRole]?.shortLabel}` : "Server-Enforced RBAC"}
                liveTone={accessContext?.isSimulated ? "amber" : "emerald"}
                title="BankSuite Access Matrix & Role Governance"
                subtitle="Authoritative view, capability, and entity-scope enforcement matrix across Bank HQ Staff, Retail/Coop/Agency Account Holders, Registered Business Suite Personnel, School Offices, Campus Shops, Parents, and Students."
                actions={
                    <>
                        {accessContext?.isSimulated && (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                    const href = await resetToPrimaryRole()
                                    router.push(href || "/dashboard/access-matrix")
                                    router.refresh()
                                }}
                                className="h-9 font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 whitespace-nowrap shrink-0"
                            >
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                Exit Simulation
                            </Button>
                        )}
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={loadData}
                            disabled={loading}
                            className="h-9 font-bold whitespace-nowrap shrink-0"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                            Sync
                        </Button>
                        {data?.canManage && (
                            <Button
                                size="sm"
                                onClick={() => setShowGrantModal(true)}
                                className="h-9 font-black whitespace-nowrap shrink-0"
                            >
                                <Plus className="h-3.5 w-3.5 mr-1.5" />
                                Grant Real Role Access
                            </Button>
                        )}
                    </>
                }
            />

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/8 p-4 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        <span>Defined Personas</span>
                        <Users className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="text-2xl font-black tracking-tight">{PERSONA_ORDER.length}</p>
                    <p className="text-[11px] text-muted-foreground">4 Tiers · Bank → Kids</p>
                </div>
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/8 p-4 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        <span>Capability Keys</span>
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="text-2xl font-black tracking-tight">{CAPABILITY_CATALOG.length}</p>
                    <p className="text-[11px] text-muted-foreground">7 Service Domains</p>
                </div>
                <div className="rounded-2xl border border-violet-500/20 bg-violet-500/8 p-4 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-300">
                        <span>Live Assignments</span>
                        <UserCheck className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="text-2xl font-black tracking-tight">{totalDirectoryCount}</p>
                    <p className="text-[11px] text-muted-foreground">DB-Backed Profiles</p>
                </div>
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/8 p-4 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        <span>Active Enforcement</span>
                        <Lock className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="text-base sm:text-lg font-black tracking-tight truncate">
                        {accessContext ? PERSONA_DEFINITIONS[accessContext.activeRole]?.shortLabel : "Loading..."}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                        {accessContext?.capabilities.length ?? 0} caps active · Zero bypass
                    </p>
                </div>
                <div className="col-span-2 lg:col-span-1 rounded-2xl border border-rose-500/20 bg-rose-500/8 p-4 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                        <span>Security Events</span>
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="text-2xl font-black tracking-tight">{securityEvents.length}</p>
                    <p className="text-[11px] text-muted-foreground">Audited Denials & Grants</p>
                </div>
            </div>

            {/* Primary Tab Strip */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {[
                    { id: "matrix", label: "Role × Capability Matrix", icon: ShieldCheck },
                    { id: "directory", label: `Live Role Directory (${totalDirectoryCount})`, icon: Users },
                    { id: "tester", label: "Interactive Policy Verifier", icon: Play },
                    { id: "audit", label: `RBAC Security Logs (${securityEvents.length})`, icon: ShieldAlert },
                ].map((t) => {
                    const Icon = t.icon
                    const active = tab === t.id
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id as any)}
                            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                    ? "bg-primary text-primary-foreground shadow-md"
                                    : "bg-card border border-border/80 text-muted-foreground hover:text-foreground hover:border-primary/35"
                            }`}
                        >
                            <Icon className="h-3.5 w-3.5" />
                            {t.label}
                        </button>
                    )
                })}
            </div>

            {/* ── TAB 1: VISUAL ACCESS MATRIX + PERSONA LAUNCHER ── */}
            {tab === "matrix" && (
                <div className="space-y-6">
                    {/* Filters */}
                    <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3">
                        <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
                            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                                {TIER_FILTERS.map((f) => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => setTierFilter(f.id)}
                                        className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                            tierFilter === f.id
                                                ? "bg-primary text-primary-foreground"
                                                : "bg-muted/60 text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    aria-label="Filter Service Domain"
                                    value={domainFilter}
                                    onChange={(e) => setDomainFilter(e.target.value as any)}
                                    className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                                >
                                    <option value="all">All 7 Service Domains</option>
                                    {SERVICE_DOMAINS.map((d) => (
                                        <option key={d.id} value={d.id}>
                                            {d.label}
                                        </option>
                                    ))}
                                </select>
                                <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                                    <Input
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search role or capability..."
                                        className="h-9 pl-8 text-xs"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Desktop Sticky Matrix Table */}
                    <div className="hidden lg:block rounded-2xl border border-border/80 bg-card shadow-sm overflow-hidden">
                        <div className="overflow-x-auto max-h-[620px]">
                            <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-md border-b border-border">
                                    <tr>
                                        <th className="sticky left-0 z-30 bg-muted/95 px-4 py-3 text-[11px] font-black uppercase tracking-wider text-muted-foreground min-w-[280px] border-r border-border">
                                            Capability / Operation ({filteredCapabilities.length})
                                        </th>
                                        {filteredPersonas.map((p) => {
                                            const matched = findMatchingProfileForRole(p.role)
                                            const isCurrent = accessContext?.activeRole === p.role
                                            return (
                                                <th
                                                    key={p.role}
                                                    className={`px-2.5 py-2.5 text-center align-bottom min-w-[104px] border-r border-border/50 last:border-r-0 ${
                                                        isCurrent ? "bg-amber-500/15" : ""
                                                    }`}
                                                >
                                                    <div className="flex flex-col items-center gap-1.5">
                                                        <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-black whitespace-nowrap ${p.badgeTone}`}>
                                                            {p.shortLabel}
                                                        </span>
                                                        <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-tight">
                                                            {p.capabilities.length} caps
                                                        </span>
                                                        {matched && accessContext?.realUser.isRealSuperadmin && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleLaunchRole(matched.profileKey, p.defaultHref)}
                                                                disabled={switchingKey === matched.profileKey}
                                                                className="rounded-md border border-border bg-background hover:bg-primary hover:text-primary-foreground px-1.5 py-0.5 text-[9px] font-black transition-colors whitespace-nowrap cursor-pointer"
                                                            >
                                                                {isCurrent ? "Active" : "Test Live"}
                                                            </button>
                                                        )}
                                                    </div>
                                                </th>
                                            )
                                        })}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60 text-xs">
                                    {filteredCapabilities.map((cap) => (
                                        <tr key={cap.key} className="hover:bg-muted/35 transition-colors">
                                            <td className="sticky left-0 z-10 bg-card px-4 py-2.5 border-r border-border">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-foreground leading-tight">{cap.label}</p>
                                                        <p className="text-[10px] font-mono text-muted-foreground truncate">
                                                            {cap.key} · {cap.domainLabel}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                                            cap.riskLevel === "critical"
                                                                ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                                                : cap.riskLevel === "high"
                                                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                                                  : cap.riskLevel === "standard"
                                                                    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                                                    : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
                                                        }`}
                                                    >
                                                        {cap.riskLevel}
                                                    </span>
                                                </div>
                                            </td>
                                            {filteredPersonas.map((p) => {
                                                const allowed = p.capabilities.includes(cap.key)
                                                return (
                                                    <td
                                                        key={`${cap.key}-${p.role}`}
                                                        title={`${p.label} — ${cap.label}: ${allowed ? "ALLOWED" : "DENIED (403)"}`}
                                                        className={`px-2 py-2 text-center border-r border-border/40 last:border-r-0 ${
                                                            allowed ? "bg-emerald-500/[0.04]" : ""
                                                        }`}
                                                    >
                                                        {allowed ? (
                                                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                                                <Check className="h-3.5 w-3.5 stroke-[3]" />
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground/30">
                                                                <Minus className="h-3 w-3" />
                                                            </span>
                                                        )}
                                                    </td>
                                                )
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Persona Scope & Explicit Denials Cards (All Screens + Mobile Primary View) */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-black tracking-tight">
                                Detailed Persona Scope & Hard Security Boundaries ({filteredPersonas.length})
                            </h3>
                            <span className="text-xs text-muted-foreground hidden sm:inline">
                                Click &quot;Switch & Test Live&quot; on any persona to experience real server-enforced access
                            </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {filteredPersonas.map((p) => {
                                const matched = findMatchingProfileForRole(p.role)
                                const isCurrent = accessContext?.activeRole === p.role
                                return (
                                    <div
                                        key={p.role}
                                        className={`rounded-2xl border bg-card p-5 flex flex-col justify-between gap-4 shadow-sm transition-all ${
                                            isCurrent ? "border-amber-500 ring-2 ring-amber-500/20" : "border-border/80"
                                        }`}
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="space-y-1 min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-black whitespace-nowrap ${p.badgeTone}`}>
                                                            {p.tierLabel}
                                                        </span>
                                                        <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                                                            {p.capabilities.length} / {CAPABILITY_CATALOG.length} caps
                                                        </span>
                                                    </div>
                                                    <h4 className="font-black text-sm text-foreground leading-snug">
                                                        {p.label}
                                                    </h4>
                                                </div>
                                            </div>

                                            <p className="text-xs text-muted-foreground leading-relaxed">{p.summary}</p>

                                            <div className="rounded-xl bg-muted/50 border border-border/60 p-2.5 text-[11px]">
                                                <span className="font-black uppercase tracking-wider text-[9px] text-muted-foreground block mb-0.5">
                                                    Entity & Data Scope Boundary
                                                </span>
                                                <span className="font-semibold text-foreground">{p.entityScopeRule}</span>
                                            </div>

                                            {p.explicitDenials.length > 0 && (
                                                <div className="rounded-xl bg-rose-500/8 border border-rose-500/20 p-2.5 space-y-1">
                                                    <span className="font-black uppercase tracking-wider text-[9px] text-rose-600 dark:text-rose-400 flex items-center gap-1">
                                                        <ShieldOff className="h-3 w-3" /> Enforced Hard Denials (HTTP 403)
                                                    </span>
                                                    <ul className="space-y-0.5 text-[11px] text-rose-800 dark:text-rose-200/90 list-disc pl-4">
                                                        {p.explicitDenials.map((d, i) => (
                                                            <li key={i}>{d}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                                            <span className="text-[11px] font-mono text-muted-foreground truncate">
                                                {p.defaultHref}
                                            </span>
                                            {matched && accessContext?.realUser.isRealSuperadmin ? (
                                                <Button
                                                    size="sm"
                                                    variant={isCurrent ? "outline" : "default"}
                                                    disabled={switchingKey === matched.profileKey}
                                                    onClick={() => handleLaunchRole(matched.profileKey, p.defaultHref)}
                                                    className="h-8 text-[11px] font-black whitespace-nowrap shrink-0"
                                                >
                                                    <Play className="h-3 w-3 mr-1" />
                                                    {isCurrent ? "Currently Active" : "Switch & Test Live"}
                                                </Button>
                                            ) : (
                                                <Badge variant="outline" className="text-[10px]">
                                                    Policy Active
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* ── TAB 2: LIVE ROLE ASSIGNMENT DIRECTORY ── */}
            {tab === "directory" && (
                <div className="space-y-6">
                    {/* Table A: Unified Role Assignments (Bank Staff & Custom Cross-Tier Grants) */}
                    <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-black flex items-center gap-2">
                                    <Landmark className="h-4 w-4 text-primary" />
                                    Bank Staff & Unified Role Assignments ({assignments.length})
                                </h3>
                                <p className="text-xs text-muted-foreground">
                                    Real DB-backed role bindings in <code className="font-mono">public.bs_user_role_assignments</code> matched by Supabase user_id or login email.
                                </p>
                            </div>
                            {data?.canManage && (
                                <Button size="sm" onClick={() => setShowGrantModal(true)} className="h-8 text-xs font-black">
                                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Assignment
                                </Button>
                            )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                            {assignments.map((a) => {
                                const def = PERSONA_DEFINITIONS[a.persona_role as PersonaRole]
                                return (
                                    <div key={a.id} className="rounded-xl border border-border/80 bg-background/60 p-4 space-y-2.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="font-black text-sm truncate">{a.display_name}</p>
                                                <p className="text-[11px] text-muted-foreground truncate">{a.email || "No email bound"}</p>
                                            </div>
                                            <Badge variant={a.status === "active" ? "default" : "destructive"} className="text-[10px] shrink-0">
                                                {a.status}
                                            </Badge>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className={`rounded-md px-2 py-0.5 text-[10px] font-black ${def?.badgeTone || "bg-slate-600 text-white"}`}>
                                                {def?.label || a.persona_role}
                                            </span>
                                            {a.is_seeded && (
                                                <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                                                    Seeded Demo
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-muted-foreground truncate">
                                            Scope: {a.scope_label || a.school_name || a.shop_name || def?.entityScopeRule}
                                        </p>
                                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                                            {accessContext?.realUser.isRealSuperadmin && a.status === "active" ? (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => handleLaunchRole(a.profile_key, def?.defaultHref)}
                                                    className="h-7 text-[11px] font-bold"
                                                >
                                                    <Play className="h-3 w-3 mr-1" /> Test Live
                                                </Button>
                                            ) : <span />}
                                            {data?.canManage && (
                                                <div className="flex items-center gap-1">
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => handleToggleAssignment(a.id, a.status)}
                                                        className="h-7 px-2 text-[11px]"
                                                        title={a.status === "active" ? "Suspend" : "Activate"}
                                                    >
                                                        <Power className="h-3.5 w-3.5" />
                                                    </Button>
                                                    {!a.is_seeded && (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => handleDeleteAssignment(a.id)}
                                                            className="h-7 px-2 text-rose-600 hover:text-rose-700"
                                                            title="Revoke"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Table B: Registered Business Suite Personnel */}
                    <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                        <div>
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <Building2 className="h-4 w-4 text-violet-600" />
                                Registered Business Suite Delegated Personnel ({merchantTeam.length})
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Active staff in <code className="font-mono">public.banksuite_merchant_team</code> automatically inherit their employer&apos;s <code className="font-mono">owner_user_id</code> strictly bounded by their Finance / Cashier / Developer / Viewer capabilities.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                            {merchantTeam.map((t) => (
                                <div key={t.id} className="rounded-xl border border-violet-500/20 bg-violet-500/[0.04] p-3.5 space-y-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-black text-xs truncate">{t.full_name}</p>
                                            <p className="text-[11px] text-muted-foreground truncate">{t.email}</p>
                                        </div>
                                        <Badge variant={t.status === "Active" ? "default" : "secondary"} className="text-[10px]">
                                            {t.status}
                                        </Badge>
                                    </div>
                                    <p className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                                        {t.role} · {t.business_name || "Registered Business"}
                                    </p>
                                    {accessContext?.realUser.isRealSuperadmin && t.status === "Active" && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleLaunchRole(`business_team:${t.id}`)}
                                            className="w-full h-7 text-[11px] font-bold"
                                        >
                                            <Play className="h-3 w-3 mr-1" /> Test as {t.role}
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Table C: School Management Offices, Campus Shops, Parents & Students */}
                    <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                        <div>
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <GraduationCap className="h-4 w-4 text-teal-600" />
                                School Offices, Campus Vendors, Parents & Students ({schoolMemberships.length})
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Entity-scoped stakeholder accounts in <code className="font-mono">public.bs_school_memberships</code>.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                            {schoolMemberships.map((m) => (
                                <div key={m.id} className="rounded-xl border border-border/80 bg-background/60 p-3.5 space-y-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-black text-xs truncate">{m.display_name}</p>
                                            <p className="text-[10px] text-muted-foreground truncate">{m.office_title}</p>
                                        </div>
                                        <Badge variant={m.status === "active" ? "outline" : "destructive"} className="text-[9px]">
                                            {m.office_role}
                                        </Badge>
                                    </div>
                                    <p className="text-[10px] text-muted-foreground truncate">
                                        {m.shop_name || m.student_name || m.school_name || "Institution-wide"}
                                    </p>
                                    {accessContext?.realUser.isRealSuperadmin && m.status === "active" && m.office_role !== "bank_superadmin" && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleLaunchRole(`school:${m.persona_key}`)}
                                            className="w-full h-7 text-[11px] font-bold"
                                        >
                                            <Play className="h-3 w-3 mr-1" /> Test Live
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* ── TAB 3: INTERACTIVE LIVE POLICY VERIFIER ── */}
            {tab === "tester" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5 rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                        <div className="space-y-1">
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-primary" />
                                Live Policy Decision Engine
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Query the server policy engine for ANY Persona × Capability pair to inspect its exact HTTP verdict and entity scope.
                            </p>
                        </div>

                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold">Select Persona (21 Total)</label>
                                <select
                                    value={testRole}
                                    onChange={(e) => setTestRole(e.target.value as PersonaRole)}
                                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                                >
                                    {PERSONA_ORDER.map((r) => (
                                        <option key={r} value={r}>
                                            [{PERSONA_DEFINITIONS[r].tierLabel}] {PERSONA_DEFINITIONS[r].label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold">Select Capability / Protected Endpoint Action</label>
                                <select
                                    value={testCap}
                                    onChange={(e) => setTestCap(e.target.value as CapabilityKey)}
                                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                                >
                                    {CAPABILITY_CATALOG.map((c) => (
                                        <option key={c.key} value={c.key}>
                                            [{c.domainLabel}] {c.label} ({c.key})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <Button
                                onClick={() => runPolicyTest(testRole, testCap)}
                                disabled={testing}
                                className="w-full h-10 font-black"
                            >
                                <Play className="h-3.5 w-3.5 mr-1.5" />
                                {testing ? "Evaluating Policy..." : "Evaluate Server Policy"}
                            </Button>
                        </div>

                        {testResult && (
                            <div
                                className={`rounded-2xl border p-4 space-y-2 ${
                                    testResult.verdict === "ALLOWED"
                                        ? "border-emerald-500/35 bg-emerald-500/10"
                                        : "border-rose-500/35 bg-rose-500/10"
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span
                                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                                            testResult.verdict === "ALLOWED"
                                                ? "bg-emerald-600 text-white"
                                                : "bg-rose-600 text-white"
                                        }`}
                                    >
                                        {testResult.verdict === "ALLOWED" ? (
                                            <ShieldCheck className="h-3.5 w-3.5" />
                                        ) : (
                                            <ShieldOff className="h-3.5 w-3.5" />
                                        )}
                                        HTTP {testResult.httpStatus} · {testResult.verdict}
                                    </span>
                                    <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
                                        Risk: {testResult.riskLevel}
                                    </span>
                                </div>
                                <p className="text-xs font-bold text-foreground">{testResult.explanation}</p>
                                <p className="text-[11px] text-muted-foreground">
                                    Scope Rule: <span className="font-semibold text-foreground">{testResult.entityScopeRule}</span>
                                </p>
                            </div>
                        )}
                    </div>

                    <div className="lg:col-span-7 rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                        <div className="space-y-1">
                            <h3 className="text-sm font-black">1-Click Security Boundary Scenarios (15 Real Checks)</h3>
                            <p className="text-xs text-muted-foreground">
                                Click any real-world attack or separation-of-duties scenario below to verify live enforcement.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {QUICK_POLICY_SCENARIOS.map((sc, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => runPolicyTest(sc.personaRole, sc.capability)}
                                    className="text-left rounded-xl border border-border/80 hover:border-primary/45 bg-background/70 hover:bg-muted/40 p-3 transition-all cursor-pointer space-y-1"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-black text-foreground leading-snug">{sc.title}</span>
                                        <span
                                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black ${
                                                sc.expected === "ALLOWED"
                                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                    : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                            }`}
                                        >
                                            {sc.expected === "ALLOWED" ? "200 ALLOW" : "403 DENY"}
                                        </span>
                                    </div>
                                    <p className="text-[10px] font-mono text-muted-foreground truncate">
                                        {sc.personaRole} → {sc.capability}
                                    </p>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* ── TAB 4: RBAC SECURITY & DENIAL AUDIT LOGS ── */}
            {tab === "audit" && (
                <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <AlertTriangle className="h-4 w-4 text-rose-500" />
                                Real-Time RBAC Denials, Persona Switches & Role Grants
                            </h3>
                            <p className="text-xs text-muted-foreground">
                                Every blocked HTTP 403 attempt and every role grant/simulation is written immutably to <code className="font-mono">public.banksuite_audit_logs</code>.
                            </p>
                        </div>
                    </div>
                    {securityEvents.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                            No RBAC security events logged yet. Try switching into a restricted role (like Shop Cashier or Bank Auditor) and attempting a blocked action to watch live 403 audit entries appear here!
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-border text-[10px] font-black uppercase text-muted-foreground">
                                    <tr>
                                        <th className="py-2 pr-3">Timestamp</th>
                                        <th className="py-2 pr-3">Actor</th>
                                        <th className="py-2 pr-3">Active Role</th>
                                        <th className="py-2 pr-3">Event</th>
                                        <th className="py-2 pr-3">Target / Required Cap</th>
                                        <th className="py-2">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {securityEvents.map((ev) => (
                                        <tr key={ev.id}>
                                            <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">
                                                {new Date(ev.created_at).toLocaleString()}
                                            </td>
                                            <td className="py-2.5 pr-3 font-bold">{ev.actor_email || "—"}</td>
                                            <td className="py-2.5 pr-3 font-mono text-[11px]">{ev.actor_role}</td>
                                            <td className="py-2.5 pr-3 font-mono text-[11px]">{ev.action}</td>
                                            <td className="py-2.5 pr-3 font-mono text-[11px] text-muted-foreground">
                                                {ev.entity_id || "—"}
                                            </td>
                                            <td className="py-2.5">
                                                <Badge variant={ev.status === "rejected" || ev.status === "denied" ? "destructive" : "outline"} className="text-[10px]">
                                                    {ev.status}
                                                </Badge>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ── GRANT REAL ROLE MODAL (Portal z-[200]) ── */}
            {showGrantModal && (
                <SchoolModal
                    onClose={() => setShowGrantModal(false)}
                    title="Grant Real DB-Backed Role Access"
                    subtitle="Bind a real login email or staff member to ANY Bank, Business, School Office, Campus Shop, or Family role."
                >
                <form onSubmit={handleGrantRole} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Full Name *</label>
                            <Input
                                value={grantForm.display_name}
                                onChange={(e) => setGrantForm((f) => ({ ...f, display_name: e.target.value }))}
                                placeholder="e.g. Chinedu Okafor"
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Login Email (matches Supabase login)</label>
                            <Input
                                type="email"
                                value={grantForm.email}
                                onChange={(e) => setGrantForm((f) => ({ ...f, email: e.target.value }))}
                                placeholder="staff@abiasmemfb.com"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold">Target Persona Role (21 Enforced Roles) *</label>
                        <select
                            value={grantForm.persona_role}
                            onChange={(e) => setGrantForm((f) => ({ ...f, persona_role: e.target.value as PersonaRole }))}
                            className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                        >
                            {PERSONA_ORDER.map((r) => (
                                <option key={r} value={r}>
                                    [{PERSONA_DEFINITIONS[r].tierLabel}] {PERSONA_DEFINITIONS[r].label} ({PERSONA_DEFINITIONS[r].capabilities.length} caps)
                                </option>
                            ))}
                        </select>
                        <p className="text-[11px] text-muted-foreground">
                            {PERSONA_DEFINITIONS[grantForm.persona_role].summary}
                        </p>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold">Custom Job / Office Title (optional)</label>
                        <Input
                            value={grantForm.role_title}
                            onChange={(e) => setGrantForm((f) => ({ ...f, role_title: e.target.value }))}
                            placeholder={PERSONA_DEFINITIONS[grantForm.persona_role].label}
                        />
                    </div>

                    {needsMerchantOwner && (data?.entities?.merchants || []).length > 0 && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Bind to Registered Business Suite</label>
                            <select
                                value={grantForm.owner_user_id}
                                onChange={(e) => setGrantForm((f) => ({ ...f, owner_user_id: e.target.value }))}
                                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                            >
                                <option value="">Select Registered Business...</option>
                                {(data?.entities?.merchants || []).map((m: any) => (
                                    <option key={m.id} value={m.user_id}>
                                        {m.business_name} (Owner: {String(m.user_id).slice(0, 8)}...)
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {needsSchoolSelect && (data?.entities?.schools || []).length > 0 && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Lock to Partner School</label>
                            <select
                                value={grantForm.school_id}
                                onChange={(e) => setGrantForm((f) => ({ ...f, school_id: e.target.value }))}
                                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                            >
                                <option value="">Select Partner School...</option>
                                {(data?.entities?.schools || []).map((s: any) => (
                                    <option key={s.id} value={String(s.id)}>
                                        {s.name} ({s.code})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {needsShopSelect && (data?.entities?.shops || []).length > 0 && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Lock to Registered Campus Shop</label>
                            <select
                                value={grantForm.shop_id}
                                onChange={(e) => setGrantForm((f) => ({ ...f, shop_id: e.target.value }))}
                                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                            >
                                <option value="">Select Campus Shop...</option>
                                {(data?.entities?.shops || []).map((sh: any) => (
                                    <option key={sh.id} value={String(sh.id)}>
                                        {sh.name} ({sh.category})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {needsStudentSelect && (data?.entities?.students || []).length > 0 && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold">Lock to Student Profile</label>
                            <select
                                value={grantForm.student_id}
                                onChange={(e) => setGrantForm((f) => ({ ...f, student_id: e.target.value }))}
                                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                            >
                                <option value="">Select Student...</option>
                                {(data?.entities?.students || []).map((st: any) => (
                                    <option key={st.id} value={String(st.id)}>
                                        {st.first_name} {st.last_name} ({st.admission_number})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setShowGrantModal(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={grantBusy} className="font-black">
                            {grantBusy ? "Granting..." : "Grant Real Access"}
                        </Button>
                    </div>
                </form>
                </SchoolModal>
            )}
        </div>
    )
}
