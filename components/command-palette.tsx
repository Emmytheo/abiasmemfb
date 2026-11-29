"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
    Search,
    LayoutDashboard,
    Landmark,
    Globe,
    CreditCard,
    Users,
    Briefcase,
    Receipt,
    Send,
    Wallet,
    FileText,
    ShieldCheck,
    Sliders,
    Workflow,
    Building2,
    Settings,
    RefreshCw,
    ArrowRight,
    Sparkles,
    X,
    GraduationCap,
    Store,
} from "lucide-react"
import { useBankProfile } from "@/context/bank-profile-context"
import { useScope } from "@/context/scope-context"
import type { ModuleKey } from "@/lib/banking/bank-profiles"
import type { CapabilityKey } from "@/lib/auth/access-matrix"

interface CommandItem {
    id: string
    label: string
    hint: string
    href: string
    group: string
    icon: React.ElementType
    moduleKey?: ModuleKey
    requiredCapabilities?: CapabilityKey[]
    keywords?: string
}

const ADMIN_COMMANDS: CommandItem[] = [
    { id: "adm-home", label: "Central Command Dashboard", hint: "Live KPIs, deposits, loan book & health", href: "/dashboard", group: "Command & Ops", icon: LayoutDashboard, requiredCapabilities: ["bank.dashboard.view"], keywords: "home overview kpi" },
    { id: "adm-rbac", label: "Access Matrix & Role Governance", hint: "21 personas × 60 capabilities, RBAC & live role tester", href: "/dashboard/access-matrix", group: "Command & Ops", icon: ShieldCheck, requiredCapabilities: ["bank.dashboard.view", "bank.audit.view", "bank.access_matrix.manage"], keywords: "rbac access matrix roles permissions security" },
    { id: "adm-teller", label: "Teller Cash-In / Cash-Out Desk", hint: "Post live atomic deposits, withdrawals & PND", href: "/dashboard/operations", group: "Command & Ops", icon: Landmark, requiredCapabilities: ["bank.teller.view", "bank.teller.post"], keywords: "teller deposit withdrawal freeze pnd" },
    { id: "adm-approvals", label: "Maker-Checker Approvals Queue", hint: "Review dual-control items & funding requests", href: "/dashboard/operations?tab=approvals", group: "Command & Ops", icon: ShieldCheck, requiredCapabilities: ["bank.approvals.view"], keywords: "approve checker funding verify" },
    { id: "adm-recon", label: "Trial Balance & Reconciliation", hint: "Run live SQL asset vs liability checks", href: "/dashboard/operations?tab=reconciliation", group: "Command & Ops", icon: RefreshCw, requiredCapabilities: ["bank.treasury.view", "bank.eod.view"], keywords: "balance ledger trial recon" },
    { id: "adm-audit", label: "Immutable Audit Trail (CSV)", hint: "Inspect & export all admin mutations", href: "/dashboard/operations?tab=audit", group: "Command & Ops", icon: FileText, requiredCapabilities: ["bank.audit.view"], keywords: "logs security compliance cbn" },
    { id: "adm-schools", label: "School Manager & Campus Banking", hint: "Schools, parent-child pocket sub-accounts, tuition & NFC tags", href: "/dashboard/schools", group: "Digital Hub", icon: GraduationCap, moduleKey: "schoolCollections", requiredCapabilities: ["school.console.view"], keywords: "school student pocket money tuition fees nfc rfid" },
    { id: "adm-school-pos", label: "Campus Shop POS Terminal", hint: "Contactless NFC/RFID billing for school cafeterias & shops", href: "/dashboard/schools/pos", group: "Digital Hub", icon: Store, moduleKey: "schoolCollections", requiredCapabilities: ["shop.pos.charge", "school.console.view"], keywords: "campus pos cafeteria tuckshop snacks nfc tap" },
    { id: "adm-copteller", label: "Copteller Cooperative Bridge", hint: "Live cooperatives, HP loans & CBN returns", href: "/dashboard/copteller", group: "Digital Hub", icon: Globe, moduleKey: "coptellerBridge", requiredCapabilities: ["bank.copteller.view"], keywords: "coop union copteller hire purchase" },
    { id: "adm-esusu", label: "Esusu Cooperatives Admin", hint: "Manage rotational thrift cycles & payouts", href: "/dashboard/esusu", group: "Digital Hub", icon: Users, moduleKey: "cooperativeEsusu", requiredCapabilities: ["bank.dashboard.view"], keywords: "ajo thrift savings" },
    { id: "adm-agency", label: "POS Agency Fleet & Commissions", hint: "Approve POS terminals & agent splits", href: "/dashboard/agency", group: "Digital Hub", icon: Landmark, moduleKey: "agencyPos", requiredCapabilities: ["bank.dashboard.view"], keywords: "pos terminal agent" },
    { id: "adm-cards", label: "Smart Cards Registry", hint: "Freeze/unfreeze & monitor issued debit cards", href: "/dashboard/cards", group: "Digital Hub", icon: CreditCard, moduleKey: "smartCards", requiredCapabilities: ["bank.customers.manage", "bank.audit.view"], keywords: "verve visa mastercard" },
    { id: "adm-merchant", label: "Merchant KYB & Settlements", hint: "Verify SME merchants & API gateways", href: "/dashboard/merchant", group: "Digital Hub", icon: Briefcase, moduleKey: "merchantApiAndPayroll", requiredCapabilities: ["bank.customers.manage", "bank.audit.view"], keywords: "sme checkout webhook" },
    { id: "adm-accounts", label: "Customer Accounts Directory", hint: "Inspect NUBAN ledgers & statuses", href: "/products/accounts", group: "Core Ledger", icon: Wallet, requiredCapabilities: ["bank.teller.view", "bank.customers.manage", "bank.audit.view"], keywords: "nuban savings current" },
    { id: "adm-loans", label: "Loan Book & Facilities", hint: "Manage active & pending credit lines", href: "/products/loans", group: "Core Ledger", icon: CreditCard, requiredCapabilities: ["bank.customers.manage", "bank.audit.view"], keywords: "credit facility interest" },
    { id: "adm-apps", label: "Product Applications", hint: "Approve or reject customer applications", href: "/products/applications", group: "Core Ledger", icon: FileText, requiredCapabilities: ["bank.customers.manage", "bank.approvals.view"], keywords: "onboarding request" },
    { id: "adm-customers", label: "Customer Registry & KYC", hint: "Customer profiles, BVN & risk tiers", href: "/customers", group: "Core Ledger", icon: Users, requiredCapabilities: ["bank.customers.manage", "bank.audit.view"], keywords: "bvn kyc users" },
    { id: "adm-profiles", label: "White-Label Bank Profile Studio", hint: "Swap active bank, palette & modules globally", href: "/settings/bank-profiles", group: "Configuration", icon: Building2, requiredCapabilities: ["bank.whitelabel.manage"], keywords: "whitelabel template maxitrust navy abia" },
    { id: "adm-workflows", label: "Workflow Orchestration Engine", hint: "Qore endpoints, SDL & scheduled jobs", href: "/workflows", group: "Configuration", icon: Workflow, moduleKey: "workflowEngine", requiredCapabilities: ["bank.workflows.manage"], keywords: "automation cron qore" },
]

const CLIENT_COMMANDS: CommandItem[] = [
    { id: "cli-home", label: "Banking Overview", hint: "Portfolio value, accounts & recent activity", href: "/client-dashboard", group: "Banking", icon: LayoutDashboard, requiredCapabilities: ["retail.accounts.view", "business.overview.view"], keywords: "home balance portfolio" },
    { id: "cli-fund", label: "Fund Account", hint: "NUBAN deposit, Paystack or Teller verification", href: "/pay/fund", group: "Banking", icon: Wallet, requiredCapabilities: ["retail.accounts.view"], keywords: "deposit topup paystack" },
    { id: "cli-transfer", label: "Transfer Funds", hint: "Instant intra-bank & inter-bank transfers", href: "/client-dashboard/transfers", group: "Banking", icon: Send, requiredCapabilities: ["retail.transfers.execute", "business.transfers.execute"], keywords: "send money nip" },
    { id: "cli-txs", label: "Transaction History", hint: "Receipts & statement audit log", href: "/client-dashboard/transactions", group: "Banking", icon: Receipt, requiredCapabilities: ["retail.accounts.view", "business.overview.view"], keywords: "history statement" },
    { id: "cli-standing", label: "Standing Orders", hint: "Automated recurring transfers", href: "/client-dashboard/standing-orders", group: "Banking", icon: RefreshCw, requiredCapabilities: ["retail.transfers.execute"], keywords: "recurring schedule" },
    { id: "cli-schools", label: "Family & School Manager", hint: "Kids pocket sub-accounts, NFC cards & school fees", href: "/school-manager", group: "Digital Hub", icon: GraduationCap, moduleKey: "schoolCollections", requiredCapabilities: ["parent.portal.view"], keywords: "school children pocket money allowance fees nfc" },
    { id: "cli-school-office", label: "School Management & Offices", hint: "Principal, Bursar, Registrar & Welfare/Feeding desks", href: "/school-office", group: "Digital Hub", icon: Building2, moduleKey: "schoolCollections", requiredCapabilities: ["school.office.view"], keywords: "principal bursar registrar matron welfare school office" },
    { id: "cli-campus-vendor", label: "Campus Shop Owner Portal", hint: "Shop settlement NUBAN, live menu catalog, refunds & cashiers", href: "/campus-vendor", group: "Digital Hub", icon: Store, moduleKey: "schoolCollections", requiredCapabilities: ["shop.portal.view"], keywords: "vendor cafeteria tuckshop bookshop catalog refund" },
    { id: "cli-student-pass", label: "Student Pocket Companion", hint: "Kid-safe digital QR/NFC pass, allowance meter & self-freeze", href: "/student-portal", group: "Digital Hub", icon: GraduationCap, moduleKey: "schoolCollections", requiredCapabilities: ["student.pass.view"], keywords: "student child pass qr balance pin freeze" },
    { id: "cli-school-pos", label: "Campus Shop POS", hint: "Tap student NFC card or QR pass at school shops", href: "/school-pos", group: "Digital Hub", icon: Store, moduleKey: "schoolCollections", requiredCapabilities: ["shop.pos.charge"], keywords: "campus shop pos cafeteria snacks nfc" },
    { id: "cli-cards", label: "Smart Cards", hint: "Issue virtual cards, freeze & daily caps", href: "/my-cards", group: "Digital Hub", icon: CreditCard, moduleKey: "smartCards", requiredCapabilities: ["retail.cards.manage"], keywords: "atm pos visa verve pin" },
    { id: "cli-esusu", label: "Digital Esusu & Savings Vaults", hint: "Personal Ajo goals & cooperative rotations", href: "/esusu", group: "Digital Hub", icon: Users, moduleKey: "cooperativeEsusu", requiredCapabilities: ["coop.cycles.view"], keywords: "ajo thrift savings" },
    { id: "cli-invoices", label: "SME Invoices & Billing", hint: "Create, share & settle business invoices", href: "/client-dashboard/invoices", group: "Business & Merchant", icon: Receipt, moduleKey: "merchantApiAndPayroll", requiredCapabilities: ["business.invoices.view"], keywords: "billing client invoice" },
    { id: "cli-merchant", label: "Merchant API & Webhooks", hint: "Cryptographic keys & signed webhook logs", href: "/merchant", group: "Business & Merchant", icon: Briefcase, moduleKey: "merchantApiAndPayroll", requiredCapabilities: ["business.api_keys.manage", "business.webhooks.manage"], keywords: "api key checkout" },
    { id: "cli-payroll", label: "Bulk HR Payroll", hint: "Upload CSV & disburse staff salaries", href: "/merchant/payroll", group: "Business & Merchant", icon: Users, moduleKey: "merchantApiAndPayroll", requiredCapabilities: ["business.payroll.view"], keywords: "salary csv batch" },
    { id: "cli-team", label: "Team Directory", hint: "Manage business staff roles & access", href: "/merchant/team", group: "Business & Merchant", icon: Building2, moduleKey: "merchantApiAndPayroll", requiredCapabilities: ["business.team.view"], keywords: "staff members" },
    { id: "cli-agency", label: "Agency Banking POS", hint: "POS cash-out & 70/30 commission journal", href: "/agency", group: "Digital Hub", icon: Landmark, moduleKey: "agencyPos", requiredCapabilities: ["agency.pos.view"], keywords: "pos cashout float" },
    { id: "cli-settings", label: "Security, PIN & Preferences", hint: "Set 4-digit transaction PIN & alerts", href: "/settings", group: "Account", icon: Settings, requiredCapabilities: ["retail.accounts.view", "business.overview.view"], keywords: "pin security notification" },
]

export function CommandPalette({ role = "admin" }: { role?: "admin" | "client" }) {
    const router = useRouter()
    const { activeProfile } = useBankProfile()
    const { accessContext, hasAnyCapability } = useScope()
    const [open, setOpen] = React.useState(false)
    const [query, setQuery] = React.useState("")
    const [selectedIdx, setSelectedIdx] = React.useState(0)
    const inputRef = React.useRef<HTMLInputElement>(null)

    const items = React.useMemo(() => {
        const source = role === "admin" ? ADMIN_COMMANDS : CLIENT_COMMANDS
        const mods = activeProfile.enabledModules
        return source.filter((item) => {
            if (item.moduleKey && !mods[item.moduleKey]) return false
            if (accessContext && item.requiredCapabilities && item.requiredCapabilities.length > 0) {
                return hasAnyCapability(item.requiredCapabilities)
            }
            return true
        })
    }, [role, activeProfile.enabledModules, accessContext, hasAnyCapability])

    const filtered = React.useMemo(() => {
        const q = query.trim().toLowerCase()
        if (!q) return items
        return items.filter(
            (i) =>
                i.label.toLowerCase().includes(q) ||
                i.hint.toLowerCase().includes(q) ||
                i.group.toLowerCase().includes(q) ||
                (i.keywords || "").toLowerCase().includes(q)
        )
    }, [items, query])

    React.useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault()
                setOpen((prev) => !prev)
            } else if (e.key === "Escape") {
                setOpen(false)
            }
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [])

    React.useEffect(() => {
        if (open) {
            setQuery("")
            setSelectedIdx(0)
            setTimeout(() => inputRef.current?.focus(), 40)
        }
    }, [open])

    React.useEffect(() => {
        setSelectedIdx(0)
    }, [query])

    const handleSelect = (href: string) => {
        setOpen(false)
        router.push(href)
    }

    const handleKeyNav = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown") {
            e.preventDefault()
            setSelectedIdx((prev) => Math.min(filtered.length - 1, prev + 1))
        } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setSelectedIdx((prev) => Math.max(0, prev - 1))
        } else if (e.key === "Enter" && filtered[selectedIdx]) {
            e.preventDefault()
            handleSelect(filtered[selectedIdx].href)
        }
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="group inline-flex items-center gap-2 h-9 px-3 rounded-full border border-border/80 bg-muted/40 hover:bg-muted/80 hover:border-primary/30 text-muted-foreground hover:text-foreground transition-all text-xs font-medium"
                aria-label="Open Command Palette"
            >
                <Search className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                <span className="hidden lg:inline">Quick jump...</span>
                <kbd className="hidden md:inline-flex items-center gap-0.5 rounded-md bg-background border border-border px-1.5 py-0.5 text-[10px] font-mono font-bold text-muted-foreground">
                    ⌘K
                </kbd>
            </button>

            {open && (
                <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] px-4">
                    <div
                        className="fixed inset-0 bg-background/70 backdrop-blur-md animate-in fade-in duration-150"
                        onClick={() => setOpen(false)}
                    />
                    <div
                        onKeyDown={handleKeyNav}
                        className="relative z-10 w-full max-w-xl rounded-2xl border border-border/90 bg-card/95 backdrop-blur-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                    >
                        <div className="flex items-center gap-3 px-4 h-14 border-b border-border/70">
                            <Search className="h-4 w-4 text-primary shrink-0" />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder={`Search ${activeProfile.shortName} ${role === "admin" ? "operations, ledgers & tools" : "accounts, transfers & modules"}...`}
                                className="flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground/70"
                            />
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
                            {filtered.length === 0 ? (
                                <div className="py-10 text-center text-xs text-muted-foreground">
                                    No matching views or actions for &ldquo;{query}&rdquo;.
                                </div>
                            ) : (
                                filtered.map((item, idx) => {
                                    const Icon = item.icon
                                    const isSel = idx === selectedIdx
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onMouseEnter={() => setSelectedIdx(idx)}
                                            onClick={() => handleSelect(item.href)}
                                            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                                                isSel
                                                    ? "bg-primary/10 text-foreground"
                                                    : "text-muted-foreground hover:bg-muted/60"
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    className={`size-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                                        isSel
                                                            ? "bg-primary text-primary-foreground border-primary"
                                                            : "bg-background border-border text-muted-foreground"
                                                    }`}
                                                >
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className={`text-xs font-bold truncate ${isSel ? "text-foreground" : "text-foreground/90"}`}>
                                                        {item.label}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground truncate">{item.hint}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="hidden sm:inline text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                                                    {item.group}
                                                </span>
                                                <ArrowRight className={`h-3.5 w-3.5 transition-transform ${isSel ? "text-primary translate-x-0.5" : "opacity-30"}`} />
                                            </div>
                                        </button>
                                    )
                                })
                            )}
                        </div>

                        <div className="flex items-center justify-between px-4 py-2.5 border-t border-border/70 bg-muted/30 text-[10px] text-muted-foreground font-medium">
                            <span className="flex items-center gap-1.5">
                                <Sparkles className="h-3 w-3 text-primary" /> {activeProfile.legalName}
                            </span>
                            <span className="hidden sm:inline font-mono">↑↓ navigate · ↵ open · esc close</span>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
