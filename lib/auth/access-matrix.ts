/**
 * BankSuite Unified Access Matrix Registry (RBAC + ABAC + Entity Scoping)
 *
 * Single authoritative source of truth for:
 * - All 21 real banking & sub-ecosystem personas across 4 tiers
 * - All 42 granular operational capabilities across 7 service domains
 * - Route access mapping, scope-type mapping, and human-readable governance metadata
 *
 * Safe to import from BOTH Server Components/API Routes AND Client Components.
 */

export type PersonaTier = "bank" | "retail_network" | "business" | "school_campus"

export type PersonaRole =
    // Tier 1: Bank Institution (Internal MFB Governance & Operations)
    | "bank_superadmin"
    | "bank_branch_ops"
    | "bank_teller"
    | "bank_relationship_officer"
    | "bank_auditor"
    // Tier 2: Retail, Cooperative & Agency Account Holders
    | "retail_customer"
    | "coop_admin"
    | "agency_agent"
    // Tier 3: Registered Business & Merchant Suite (Admin + Delegated Staff)
    | "business_admin"
    | "business_finance"
    | "business_cashier"
    | "business_developer"
    | "business_viewer"
    // Tier 4: School Manager & Campus Cashless Banking Sub-Personas
    | "parent"
    | "school_principal"
    | "school_bursar"
    | "school_registrar"
    | "school_welfare"
    | "shop_owner"
    | "shop_cashier"
    | "student"

export type ServiceDomain =
    | "bank_governance"
    | "bank_operations"
    | "retail_banking"
    | "business_suite"
    | "agency_coop"
    | "school_offices"
    | "campus_pos_family"

export type CapabilityKey =
    // Bank Governance & Platform
    | "bank.dashboard.view"
    | "bank.access_matrix.manage"
    | "bank.whitelabel.manage"
    | "bank.workflows.manage"
    | "bank.audit.view"
    // Bank Core Operations
    | "bank.teller.view"
    | "bank.teller.post"
    | "bank.teller.bypass_threshold"
    | "bank.approvals.view"
    | "bank.approvals.review"
    | "bank.accounts.controls"
    | "bank.customers.manage"
    | "bank.treasury.view"
    | "bank.treasury.post"
    | "bank.eod.view"
    | "bank.eod.run"
    | "bank.copteller.view"
    // Retail Banking
    | "retail.accounts.view"
    | "retail.transfers.execute"
    | "retail.bills.pay"
    | "retail.cards.manage"
    | "retail.loans.manage"
    // Registered Business & Merchant Suite
    | "business.overview.view"
    | "business.invoices.view"
    | "business.invoices.manage"
    | "business.payroll.view"
    | "business.payroll.execute"
    | "business.api_keys.manage"
    | "business.webhooks.manage"
    | "business.team.view"
    | "business.team.manage"
    | "business.transfers.execute"
    // Agency POS & Cooperative / Esusu
    | "coop.cycles.view"
    | "coop.cycles.manage"
    | "agency.pos.view"
    | "agency.pos.transact"
    // School Management & Related Offices
    | "school.console.view"
    | "school.register"
    | "school.office.view"
    | "school.fees.manage"
    | "school.invoices.generate"
    | "school.bursary.payout"
    | "school.students.enroll"
    | "school.nfc.manage"
    | "school.shops.manage"
    | "school.staff.manage"
    | "school.welfare.notes"
    // Campus Shops, POS, Parent & Student Sub-Personas
    | "shop.portal.view"
    | "shop.pos.identify"
    | "shop.pos.charge"
    | "shop.catalog.manage"
    | "shop.pos.refund"
    | "shop.payout.withdraw"
    | "shop.staff.manage"
    | "parent.portal.view"
    | "parent.pocket.fund"
    | "parent.fees.pay"
    | "parent.controls.manage"
    | "student.pass.view"
    | "student.card.self_freeze"

export interface CapabilityDefinition {
    key: CapabilityKey
    label: string
    domain: ServiceDomain
    domainLabel: string
    riskLevel: "read" | "standard" | "high" | "critical"
    description: string
}

export interface PersonaDefinition {
    role: PersonaRole
    label: string
    shortLabel: string
    tier: PersonaTier
    tierLabel: string
    scopeType:
        | "global"
        | "branch"
        | "support"
        | "personal"
        | "business"
        | "coop"
        | "school_office"
        | "campus_vendor"
        | "student"
    entityScopeRule: string
    defaultHref: string
    isBankStaff: boolean
    badgeTone: string
    summary: string
    capabilities: CapabilityKey[]
    explicitDenials: string[]
}

export const SERVICE_DOMAINS: Array<{ id: ServiceDomain; label: string; shortLabel: string }> = [
    { id: "bank_governance", label: "Bank HQ Governance & Platform", shortLabel: "Bank HQ" },
    { id: "bank_operations", label: "Core Banking Ops, GL & Approvals", shortLabel: "Core Ops" },
    { id: "retail_banking", label: "Retail & Personal Banking", shortLabel: "Retail" },
    { id: "business_suite", label: "Registered Business & Merchant Suite", shortLabel: "Business" },
    { id: "agency_coop", label: "POS Agency & Cooperative Esusu", shortLabel: "Agency/Coop" },
    { id: "school_offices", label: "School Management & Offices", shortLabel: "School Offices" },
    { id: "campus_pos_family", label: "Campus Shops, Parent & Student", shortLabel: "Campus & Kids" },
]

export const CAPABILITY_CATALOG: CapabilityDefinition[] = [
    // Bank Governance
    { key: "bank.dashboard.view", label: "Bank Admin Console Access", domain: "bank_governance", domainLabel: "Bank HQ Governance", riskLevel: "read", description: "Access institutional /dashboard command center and core banking panels." },
    { key: "bank.access_matrix.manage", label: "Manage Access Matrix & Role Grants", domain: "bank_governance", domainLabel: "Bank HQ Governance", riskLevel: "critical", description: "Assign, override, suspend, or revoke user roles across Bank, Business, and School tiers." },
    { key: "bank.whitelabel.manage", label: "White-Label Bank Profiles", domain: "bank_governance", domainLabel: "Bank HQ Governance", riskLevel: "critical", description: "Swap institutional branding, modules, and global white-label tenant profiles." },
    { key: "bank.workflows.manage", label: "Workflows, API Vault & Secrets", domain: "bank_governance", domainLabel: "Bank HQ Governance", riskLevel: "critical", description: "Configure automation workflows, provider keys, and integration endpoints." },
    { key: "bank.audit.view", label: "Immutable Audit Logs & Export", domain: "bank_governance", domainLabel: "Bank HQ Governance", riskLevel: "read", description: "Inspect and export cryptographic bank audit trail and compliance events." },

    // Bank Operations
    { key: "bank.teller.view", label: "View Teller & Funding Queue", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "read", description: "View customer NUBAN ledgers and pending inbound funding requests." },
    { key: "bank.teller.post", label: "Execute OTC Teller Postings", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "high", description: "Post over-the-counter cash deposits and withdrawals (auto-queued above ₦5M)." },
    { key: "bank.teller.bypass_threshold", label: "Override Maker-Checker Threshold", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "critical", description: "Execute high-value postings without dual-control Maker-Checker queue." },
    { key: "bank.approvals.view", label: "View Maker-Checker Queue", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "read", description: "Inspect pending, approved, and rejected dual-control authorization requests." },
    { key: "bank.approvals.review", label: "Approve / Reject Maker-Checker", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "critical", description: "Authorize or reject another officer's queued transaction (strict maker != checker)." },
    { key: "bank.accounts.controls", label: "Account Freeze / PND / Lien", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "high", description: "Apply or lift compliance holds, Post-No-Debit flags, and account liens." },
    { key: "bank.customers.manage", label: "Customer 360 & KYC Onboarding", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "standard", description: "Manage customer KYC tiers, BVN profiles, and relationship assignments." },
    { key: "bank.treasury.view", label: "View GL & Treasury Trial Balance", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "read", description: "Inspect double-entry General Ledger balances, float custody, and variance." },
    { key: "bank.treasury.post", label: "Post Manual GL Treasury Journals", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "critical", description: "Post direct balanced debit/credit manual General Ledger adjustments." },
    { key: "bank.eod.view", label: "View EOD Runs & Sub-Ledger Sync", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "read", description: "Review End-of-Day batch logs and GL sub-ledger reconciliation status." },
    { key: "bank.eod.run", label: "Execute EOD Batch & GL Sync", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "critical", description: "Trigger End-of-Day interest/reconciliation runs and GL control sync." },
    { key: "bank.copteller.view", label: "Copteller Custody & Bridge", domain: "bank_operations", domainLabel: "Core Banking Ops", riskLevel: "read", description: "Monitor Copteller escrow custody, cooperative pools, and regulatory exports." },

    // Retail Banking
    { key: "retail.accounts.view", label: "View Own Retail Accounts", domain: "retail_banking", domainLabel: "Retail Banking", riskLevel: "read", description: "View personal Savings/Current NUBAN accounts, balances, and statements." },
    { key: "retail.transfers.execute", label: "Execute Personal Fund Transfers", domain: "retail_banking", domainLabel: "Retail Banking", riskLevel: "high", description: "Send intra-bank and NIP interbank fund transfers from own accounts." },
    { key: "retail.bills.pay", label: "Pay Utility Bills & Airtime", domain: "retail_banking", domainLabel: "Retail Banking", riskLevel: "standard", description: "Purchase electricity tokens, airtime/data, cable TV, and state levies." },
    { key: "retail.cards.manage", label: "Manage Personal Smart Cards", domain: "retail_banking", domainLabel: "Retail Banking", riskLevel: "standard", description: "Request virtual/debit cards, freeze/unfreeze, set limits, and reset PIN." },
    { key: "retail.loans.manage", label: "Personal Loans & Repayments", domain: "retail_banking", domainLabel: "Retail Banking", riskLevel: "standard", description: "Apply for personal loans, view schedules, and execute repayments." },

    // Business & Merchant Suite
    { key: "business.overview.view", label: "Business Suite Overview & Accounts", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "read", description: "View registered company's corporate accounts, settlement volume, and ledger." },
    { key: "business.invoices.view", label: "View SME Invoices", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "read", description: "View customer billing invoices and collection payment statuses." },
    { key: "business.invoices.manage", label: "Create & Settle SME Invoices", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "standard", description: "Issue SME invoices and update invoice paid/void statuses." },
    { key: "business.payroll.view", label: "View HR Payroll History", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "read", description: "Inspect past bulk salary disbursement batches and employee items." },
    { key: "business.payroll.execute", label: "Execute Bulk HR Payroll", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "critical", description: "Debit corporate settlement account to disburse bulk employee salaries." },
    { key: "business.api_keys.manage", label: "Generate / Rotate Merchant API Keys", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "critical", description: "Mint and rotate live public/secret gateway keys for payment integration." },
    { key: "business.webhooks.manage", label: "Configure Merchant Webhooks", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "high", description: "Update HTTPS webhook callback URLs and inspect delivery retries." },
    { key: "business.team.view", label: "View Business Team Directory", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "read", description: "View company staff personnel and their assigned Business Suite roles." },
    { key: "business.team.manage", label: "Manage Business Staff & Roles", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "high", description: "Invite, promote, suspend, or remove Business Finance, Cashier, and Dev staff." },
    { key: "business.transfers.execute", label: "Execute Corporate Transfers", domain: "business_suite", domainLabel: "Business Suite", riskLevel: "high", description: "Initiate outbound transfers from the registered business corporate account." },

    // Agency & Cooperative
    { key: "coop.cycles.view", label: "View Esusu & Thrift Cycles", domain: "agency_coop", domainLabel: "Agency & Coop", riskLevel: "read", description: "View rotational savings cycles, member rosters, and vault balances." },
    { key: "coop.cycles.manage", label: "Administer Cooperatives & Cycles", domain: "agency_coop", domainLabel: "Agency & Coop", riskLevel: "high", description: "Create cooperative unions, configure rotational cycles, and run collections." },
    { key: "agency.pos.view", label: "View Assigned POS Terminals", domain: "agency_coop", domainLabel: "Agency & Coop", riskLevel: "read", description: "Inspect assigned agency POS terminals and commission statements." },
    { key: "agency.pos.transact", label: "Execute Agency POS Cash-Out", domain: "agency_coop", domainLabel: "Agency & Coop", riskLevel: "high", description: "Process cardholder POS cash-out withdrawals and Copteller cash-in." },

    // School Management & Offices
    { key: "school.console.view", label: "Bank School Manager Console", domain: "school_offices", domainLabel: "School Offices", riskLevel: "read", description: "View all partner schools, GL 2300 pocket float, and campus ecosystem metrics." },
    { key: "school.register", label: "Onboard New Partner School", domain: "school_offices", domainLabel: "School Offices", riskLevel: "high", description: "Register a partner school and provision its segregated 810... settlement NUBAN." },
    { key: "school.office.view", label: "Access Assigned School Office", domain: "school_offices", domainLabel: "School Offices", riskLevel: "read", description: "Access Principal, Bursar, Registrar, or Welfare desk for assigned school." },
    { key: "school.fees.manage", label: "Create / Edit Fee Schedule", domain: "school_offices", domainLabel: "School Offices", riskLevel: "standard", description: "Define termly tuition, PTA, exam, and boarding fee schedule items." },
    { key: "school.invoices.generate", label: "Generate Batch Term Invoices", domain: "school_offices", domainLabel: "School Offices", riskLevel: "standard", description: "Bill enrolled students across classes for current term fees & dues." },
    { key: "school.bursary.payout", label: "Withdraw School Settlement Funds", domain: "school_offices", domainLabel: "School Offices", riskLevel: "critical", description: "Disburse settled tuition funds from school 810... NUBAN to approved bank." },
    { key: "school.students.enroll", label: "Enroll Students & Open Pockets", domain: "school_offices", domainLabel: "School Offices", riskLevel: "standard", description: "Enroll student profiles and provision GL 2300 pocket-money sub-accounts." },
    { key: "school.nfc.manage", label: "Issue / Replace / Revoke NFC Tags", domain: "school_offices", domainLabel: "School Offices", riskLevel: "high", description: "Provision contactless NFC cards, RFID wristbands, and signed QR credentials." },
    { key: "school.shops.manage", label: "Register / Suspend Campus Shops", domain: "school_offices", domainLabel: "School Offices", riskLevel: "high", description: "Approve, onboard, or suspend registered campus cafeterias and tuckshops." },
    { key: "school.staff.manage", label: "Manage School Office Personnel", domain: "school_offices", domainLabel: "School Offices", riskLevel: "high", description: "Assign or suspend Bursars, Registrars, Matrons, and campus staff." },
    { key: "school.welfare.notes", label: "Log Feeding & Welfare Notes", domain: "school_offices", domainLabel: "School Offices", riskLevel: "standard", description: "Monitor 24h feeding status and post dietary/health/matron notes to parents." },

    // Campus Shops, POS, Parent & Student
    { key: "shop.portal.view", label: "Campus Vendor Merchant Portal", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "read", description: "View assigned campus shop sales feed, commission stats, and terminal info." },
    { key: "shop.pos.identify", label: "Identify Student via NFC/RFID/QR", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "read", description: "Tap/scan student credentials at assigned campus shop POS to verify limits." },
    { key: "shop.pos.charge", label: "Bill Student Pocket on Campus POS", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "high", description: "Debit student pocket sub-account for feeding, snacks, or supplies at own shop." },
    { key: "shop.catalog.manage", label: "Edit Shop Menu, Prices & Stock", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "standard", description: "Add/edit campus shop food/book catalog items, Naira prices, and availability." },
    { key: "shop.pos.refund", label: "Issue Atomic Campus POS Refunds", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "high", description: "Reverse settled POS purchase back from shop float into student pocket." },
    { key: "shop.payout.withdraw", label: "Withdraw Shop Settlement Float", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "critical", description: "Transfer settled shop 820... NUBAN revenue to vendor external account." },
    { key: "shop.staff.manage", label: "Assign Campus Shop Cashiers", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "standard", description: "Grant or revoke cashier POS access for the vendor's registered campus shop." },
    { key: "parent.portal.view", label: "Parent Family & School Hub", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "read", description: "View own linked children's pocket balances, spending history, and term invoices." },
    { key: "parent.pocket.fund", label: "Fund Child Pocket Sub-Accounts", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "high", description: "Transfer pocket allowance from Parent Main NUBAN to own children's sub-accounts." },
    { key: "parent.fees.pay", label: "Pay School Fees & Termly Dues", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "high", description: "Pay full or installment school fee invoices from Parent Main NUBAN." },
    { key: "parent.controls.manage", label: "Set Child Limits, Blocks & Unfreeze", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "standard", description: "Configure daily/per-tx caps, allowed shop categories, PIN rules, and freeze/unfreeze." },
    { key: "student.pass.view", label: "Student Pocket Pass & Balance", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "read", description: "View own pocket balance, daily cap remaining, signed QR/NFC pass, and receipts." },
    { key: "student.card.self_freeze", label: "Student Emergency Self-Freeze", domain: "campus_pos_family", domainLabel: "Campus & Kids", riskLevel: "standard", description: "One-way emergency lock when card is lost (strictly cannot self-unfreeze)." },
]

export const ALL_CAPABILITY_KEYS: CapabilityKey[] = CAPABILITY_CATALOG.map((c) => c.key)

export const PERSONA_DEFINITIONS: Record<PersonaRole, PersonaDefinition> = {
    // ── TIER 1: BANK INSTITUTION ──────────────────────────────────────────────
    bank_superadmin: {
        role: "bank_superadmin",
        label: "Bank Superadmin (Global HQ)",
        shortLabel: "Superadmin",
        tier: "bank",
        tierLabel: "Bank Institution",
        scopeType: "global",
        entityScopeRule: "Global Bank Institution (All Accounts, Schools, Merchants & Governance)",
        defaultHref: "/dashboard",
        isBankStaff: true,
        badgeTone: "bg-indigo-600 text-white",
        summary: "Unrestricted institutional master role: white-label profiles, RBAC governance, GL/EOD, Maker-Checker, and full sandbox testing across all personas.",
        capabilities: ALL_CAPABILITY_KEYS,
        explicitDenials: [],
    },
    bank_branch_ops: {
        role: "bank_branch_ops",
        label: "Branch Operations Manager",
        shortLabel: "Branch Ops",
        tier: "bank",
        tierLabel: "Bank Institution",
        scopeType: "branch",
        entityScopeRule: "Assigned Branch & Institutional Operations (Maker != Checker enforced)",
        defaultHref: "/dashboard/operations",
        isBankStaff: true,
        badgeTone: "bg-sky-600 text-white",
        summary: "Approves Maker-Checker postings from tellers, manages compliance freezes/PND/liens, verifies inbound funding, and oversees partner school & merchant ops.",
        capabilities: [
            "bank.dashboard.view",
            "bank.audit.view",
            "bank.teller.view",
            "bank.teller.post",
            "bank.approvals.view",
            "bank.approvals.review",
            "bank.accounts.controls",
            "bank.customers.manage",
            "bank.treasury.view",
            "bank.eod.view",
            "bank.copteller.view",
            "school.console.view",
            "school.register",
            "school.office.view",
            "school.fees.manage",
            "school.invoices.generate",
            "school.students.enroll",
            "school.nfc.manage",
            "school.shops.manage",
            "shop.portal.view",
            "shop.pos.refund",
            "parent.portal.view",
            "parent.pocket.fund",
            "parent.fees.pay",
            "parent.controls.manage",
        ],
        explicitDenials: [
            "Cannot swap or delete global White-Label profiles",
            "Cannot post manual GL Treasury adjustments or trigger EOD batch",
            "Cannot approve own Maker-Checker requests",
            "Cannot edit Workflows/Secrets or Access Matrix superadmin grants",
        ],
    },
    bank_teller: {
        role: "bank_teller",
        label: "OTC Bank Teller / Cash Officer",
        shortLabel: "Bank Teller",
        tier: "bank",
        tierLabel: "Bank Institution",
        scopeType: "branch",
        entityScopeRule: "OTC Cash Desk (Postings >= ₦5M auto-queued for Branch Ops approval)",
        defaultHref: "/dashboard/operations",
        isBankStaff: true,
        badgeTone: "bg-cyan-600 text-white",
        summary: "Handles over-the-counter deposits/withdrawals within threshold, OTC parent school fee & pocket top-ups, and student NFC issuance.",
        capabilities: [
            "bank.dashboard.view",
            "bank.teller.view",
            "bank.teller.post",
            "bank.approvals.view",
            "school.console.view",
            "school.students.enroll",
            "school.nfc.manage",
            "parent.pocket.fund",
            "parent.fees.pay",
        ],
        explicitDenials: [
            "Cannot bypass ₦5M Maker-Checker threshold or approve queued requests",
            "Cannot freeze accounts, place liens, or set Post-No-Debit",
            "Cannot access GL Treasury posting, EOD batch, Audit Logs, or White-Label settings",
            "Cannot register schools/shops or issue campus POS refunds",
        ],
    },
    bank_relationship_officer: {
        role: "bank_relationship_officer",
        label: "Relationship & School Desk Officer",
        shortLabel: "School Desk",
        tier: "bank",
        tierLabel: "Bank Institution",
        scopeType: "branch",
        entityScopeRule: "Partner Schools, Merchants & Assigned KYC Customer Portfolio",
        defaultHref: "/dashboard/schools",
        isBankStaff: true,
        badgeTone: "bg-blue-600 text-white",
        summary: "Onboards customers, partner schools, students, and campus shops; issues NFC smart IDs and assists families with collections.",
        capabilities: [
            "bank.dashboard.view",
            "bank.customers.manage",
            "bank.copteller.view",
            "school.console.view",
            "school.register",
            "school.office.view",
            "school.students.enroll",
            "school.nfc.manage",
            "school.shops.manage",
            "shop.portal.view",
            "parent.portal.view",
            "parent.pocket.fund",
            "parent.fees.pay",
            "parent.controls.manage",
        ],
        explicitDenials: [
            "Cannot execute OTC Teller vault cash postings or Maker-Checker approvals",
            "Cannot freeze accounts, post GL journals, or run EOD",
            "Cannot change White-Label profiles or Access Matrix roles",
        ],
    },
    bank_auditor: {
        role: "bank_auditor",
        label: "Compliance & Internal Auditor",
        shortLabel: "Auditor (RO)",
        tier: "bank",
        tierLabel: "Bank Institution",
        scopeType: "support",
        entityScopeRule: "Strictly Read-Only Across All Ledgers, Audit Logs & Custody Sub-Ledgers",
        defaultHref: "/dashboard/operations",
        isBankStaff: true,
        badgeTone: "bg-slate-700 text-white",
        summary: "Zero-write institutional assurance role: inspects immutable audit logs, GL trial balance, EOD reconciliation, approvals, and school/Copteller custody.",
        capabilities: [
            "bank.dashboard.view",
            "bank.audit.view",
            "bank.teller.view",
            "bank.approvals.view",
            "bank.treasury.view",
            "bank.eod.view",
            "bank.copteller.view",
            "school.console.view",
            "school.office.view",
            "shop.portal.view",
        ],
        explicitDenials: [
            "STRICTLY ZERO MONEY MOVEMENT OR WRITE PERMISSIONS",
            "Cannot execute Teller postings, Approvals, GL journals, or EOD runs",
            "Cannot modify Accounts, Students, Fees, Shops, or White-Label settings",
        ],
    },

    // ── TIER 2: RETAIL, COOPERATIVE & AGENCY ACCOUNT HOLDERS ──────────────────
    retail_customer: {
        role: "retail_customer",
        label: "Retail Account Holder",
        shortLabel: "Retail Holder",
        tier: "retail_network",
        tierLabel: "Retail & Network",
        scopeType: "personal",
        entityScopeRule: "Strictly Own user_id Accounts, Cards, Loans & Transactions",
        defaultHref: "/client-dashboard",
        isBankStaff: false,
        badgeTone: "bg-emerald-600 text-white",
        summary: "Standard personal MFB account holder with transfers, bills/airtime, smart cards, savings vaults, and personal loans strictly scoped to own NUBANs.",
        capabilities: [
            "retail.accounts.view",
            "retail.transfers.execute",
            "retail.bills.pay",
            "retail.cards.manage",
            "retail.loans.manage",
            "coop.cycles.view",
        ],
        explicitDenials: [
            "Cannot access Bank Admin consoles or other customers' accounts",
            "Cannot access Business Suite, School Offices, or Campus Shop POS unless granted membership",
        ],
    },
    coop_admin: {
        role: "coop_admin",
        label: "Cooperative / Esusu Union Leader",
        shortLabel: "Coop Leader",
        tier: "retail_network",
        tierLabel: "Retail & Network",
        scopeType: "coop",
        entityScopeRule: "Own Retail Accounts + Managed Cooperative Unions & Esusu Cycles",
        defaultHref: "/esusu",
        isBankStaff: false,
        badgeTone: "bg-orange-600 text-white",
        summary: "Creates and administers rotational Esusu thrift groups, member payout slots, and scheduled union collections.",
        capabilities: [
            "retail.accounts.view",
            "retail.transfers.execute",
            "retail.bills.pay",
            "retail.cards.manage",
            "coop.cycles.view",
            "coop.cycles.manage",
        ],
        explicitDenials: [
            "Cannot access Bank Admin, Business Payroll/API Keys, or School Management Offices",
        ],
    },
    agency_agent: {
        role: "agency_agent",
        label: "Registered POS Agency Partner",
        shortLabel: "POS Agent",
        tier: "retail_network",
        tierLabel: "Retail & Network",
        scopeType: "personal",
        entityScopeRule: "Own Float Account + Assigned agency_terminals Only",
        defaultHref: "/agent/dashboard",
        isBankStaff: false,
        badgeTone: "bg-amber-600 text-white",
        summary: "Operates assigned MFB agency POS terminals for customer cash-out, Copteller cash-in, and real-time 70/30 commission statements.",
        capabilities: [
            "retail.accounts.view",
            "retail.transfers.execute",
            "retail.bills.pay",
            "agency.pos.view",
            "agency.pos.transact",
        ],
        explicitDenials: [
            "Cannot transact on another agent's POS terminal",
            "Cannot access Bank Admin, Business HR Payroll, or School Offices",
        ],
    },

    // ── TIER 3: REGISTERED BUSINESS & MERCHANT SUITE ──────────────────────────
    business_admin: {
        role: "business_admin",
        label: "Business Suite Admin / Director",
        shortLabel: "Biz Admin",
        tier: "business",
        tierLabel: "Registered Business",
        scopeType: "business",
        entityScopeRule: "Registered Company Corporate Accounts, Merchant Profile & Staff Team",
        defaultHref: "/client-dashboard",
        isBankStaff: false,
        badgeTone: "bg-violet-600 text-white",
        summary: "Full executive owner of a registered Business Suite: corporate transfers, SME invoicing, bulk HR payroll, developer API keys, webhooks, and staff delegation.",
        capabilities: [
            "retail.accounts.view",
            "retail.transfers.execute",
            "retail.bills.pay",
            "retail.cards.manage",
            "retail.loans.manage",
            "business.overview.view",
            "business.invoices.view",
            "business.invoices.manage",
            "business.payroll.view",
            "business.payroll.execute",
            "business.api_keys.manage",
            "business.webhooks.manage",
            "business.team.view",
            "business.team.manage",
            "business.transfers.execute",
            "agency.pos.view",
        ],
        explicitDenials: [
            "Cannot access Bank Admin consoles or other registered businesses",
            "Cannot access School Offices unless explicitly assigned",
        ],
    },
    business_finance: {
        role: "business_finance",
        label: "Business Finance / Accountant",
        shortLabel: "Biz Finance",
        tier: "business",
        tierLabel: "Registered Business",
        scopeType: "business",
        entityScopeRule: "Delegated to Employer Business (via banksuite_merchant_team)",
        defaultHref: "/merchant/payroll",
        isBankStaff: false,
        badgeTone: "bg-purple-600 text-white",
        summary: "Operates company accounting, SME invoicing, bulk HR payroll disbursement, and corporate utility/vendor payments on behalf of the Business Admin.",
        capabilities: [
            "business.overview.view",
            "business.invoices.view",
            "business.invoices.manage",
            "business.payroll.view",
            "business.payroll.execute",
            "business.transfers.execute",
            "business.team.view",
            "retail.bills.pay",
        ],
        explicitDenials: [
            "Cannot generate or rotate Merchant API keys or edit Webhook URLs",
            "Cannot invite, promote, or remove Business Team members",
            "Cannot access Bank Admin or School/Campus portals",
        ],
    },
    business_cashier: {
        role: "business_cashier",
        label: "Business Cashier / Collections",
        shortLabel: "Biz Cashier",
        tier: "business",
        tierLabel: "Registered Business",
        scopeType: "business",
        entityScopeRule: "Delegated to Employer Business (Collections & Invoicing Only)",
        defaultHref: "/client-dashboard/invoices",
        isBankStaff: false,
        badgeTone: "bg-fuchsia-600 text-white",
        summary: "Front-desk business personnel who create and collect SME customer invoices and view sales receipts without access to payroll or API secrets.",
        capabilities: [
            "business.overview.view",
            "business.invoices.view",
            "business.invoices.manage",
        ],
        explicitDenials: [
            "Cannot execute Bulk HR Payroll or Corporate Outbound Transfers",
            "Cannot pay utility bills from corporate accounts",
            "Cannot rotate Merchant API keys, webhooks, or edit Team permissions",
        ],
    },
    business_developer: {
        role: "business_developer",
        label: "Business Developer / Integrator",
        shortLabel: "Biz Dev",
        tier: "business",
        tierLabel: "Registered Business",
        scopeType: "business",
        entityScopeRule: "Delegated to Employer Business (Merchant API & Webhooks Only)",
        defaultHref: "/merchant",
        isBankStaff: false,
        badgeTone: "bg-indigo-500 text-white",
        summary: "Technical integrator managing Merchant API keys, HTTPS webhooks, checkout initialization, and delivery logs without touching company funds or payroll.",
        capabilities: [
            "business.overview.view",
            "business.api_keys.manage",
            "business.webhooks.manage",
        ],
        explicitDenials: [
            "Cannot execute Bulk HR Payroll, Corporate Transfers, or Bill Payments",
            "Cannot create/void SME Invoices or manage Business Team members",
        ],
    },
    business_viewer: {
        role: "business_viewer",
        label: "Business Read-Only Analyst",
        shortLabel: "Biz Viewer",
        tier: "business",
        tierLabel: "Registered Business",
        scopeType: "business",
        entityScopeRule: "Delegated Read-Only View of Employer Business Suite",
        defaultHref: "/client-dashboard",
        isBankStaff: false,
        badgeTone: "bg-zinc-600 text-white",
        summary: "Zero-write financial observer who can inspect company overview, invoices, payroll history, and team roster.",
        capabilities: [
            "business.overview.view",
            "business.invoices.view",
            "business.payroll.view",
            "business.team.view",
        ],
        explicitDenials: [
            "STRICTLY READ-ONLY across all Business & Banking endpoints",
        ],
    },

    // ── TIER 4: SCHOOL MANAGER & CAMPUS CASHLESS BANKING SUB-PERSONAS ─────────
    parent: {
        role: "parent",
        label: "Parent / Guardian (Main Account)",
        shortLabel: "Parent",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "personal",
        entityScopeRule: "Own Retail Main NUBAN + Strictly Own Linked Children Only",
        defaultHref: "/school-manager",
        isBankStaff: false,
        badgeTone: "bg-emerald-700 text-white",
        summary: "Links Main MFB Account to children's pocket-money sub-accounts, funds allowances, pays termly school fees, configures daily/category spend limits, and manages NFC cards.",
        capabilities: [
            "retail.accounts.view",
            "retail.transfers.execute",
            "retail.bills.pay",
            "retail.cards.manage",
            "retail.loans.manage",
            "parent.portal.view",
            "parent.pocket.fund",
            "parent.fees.pay",
            "parent.controls.manage",
            "school.nfc.manage",
            "student.pass.view",
            "student.card.self_freeze",
        ],
        explicitDenials: [
            "Cannot view or fund another family's child",
            "Cannot access School Bursary/Principal Offices or Campus Shop POS terminals",
            "Cannot withdraw school tuition settlement funds",
        ],
    },
    school_principal: {
        role: "school_principal",
        label: "School Principal / Director",
        shortLabel: "Principal",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "school_office",
        entityScopeRule: "Strictly Assigned schoolId Only",
        defaultHref: "/school-office?desk=executive",
        isBankStaff: false,
        badgeTone: "bg-teal-700 text-white",
        summary: "Executive head of partner school: oversees fee collection analytics, approves/suspends campus shops, manages school office staff, bursary payouts, and admissions/welfare oversight.",
        capabilities: [
            "school.office.view",
            "school.fees.manage",
            "school.invoices.generate",
            "school.bursary.payout",
            "school.students.enroll",
            "school.nfc.manage",
            "school.shops.manage",
            "school.staff.manage",
            "school.welfare.notes",
            "shop.portal.view",
            "shop.pos.refund",
        ],
        explicitDenials: [
            "Cannot access or modify another partner school",
            "Cannot touch Parent Main MFB accounts or Bank Core GL/Teller",
            "Cannot withdraw a campus vendor's private 820... shop settlement float",
        ],
    },
    school_bursar: {
        role: "school_bursar",
        label: "School Bursar / Accounts Office",
        shortLabel: "Bursar",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "school_office",
        entityScopeRule: "Strictly Assigned schoolId (Bursary & Tuition Ledger Only)",
        defaultHref: "/school-office?desk=bursar",
        isBankStaff: false,
        badgeTone: "bg-teal-600 text-white",
        summary: "Manages school settlement NUBAN (810...), defines termly fee schedules, generates batch student invoices, tracks defaulters, and requests approved bursary payouts.",
        capabilities: [
            "school.office.view",
            "school.fees.manage",
            "school.invoices.generate",
            "school.bursary.payout",
        ],
        explicitDenials: [
            "Cannot enroll students or issue/revoke NFC cards (Registrar duty)",
            "Cannot approve/suspend campus shops or edit shop menus",
            "Cannot post Matron/Welfare notes or manage school office staff",
            "Cannot bill student pockets on Campus POS or touch Parent Main accounts",
        ],
    },
    school_registrar: {
        role: "school_registrar",
        label: "School Registrar / Smart ID Office",
        shortLabel: "Registrar",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "school_office",
        entityScopeRule: "Strictly Assigned schoolId (Admissions & NFC/RFID Issuance Only)",
        defaultHref: "/school-office?desk=registrar",
        isBankStaff: false,
        badgeTone: "bg-cyan-700 text-white",
        summary: "Enrolls students into the school roster, links pocket sub-accounts, and issues, replaces, or revokes physical NFC cards, RFID wristbands, and signed QR passes.",
        capabilities: [
            "school.office.view",
            "school.students.enroll",
            "school.nfc.manage",
        ],
        explicitDenials: [
            "Cannot withdraw school settlement funds or alter termly fee schedules",
            "Cannot suspend campus shops, issue POS refunds, or post welfare notes",
            "Cannot execute any fund transfers or bill payments",
        ],
    },
    school_welfare: {
        role: "school_welfare",
        label: "School Welfare / Matron / Sickbay",
        shortLabel: "Welfare Desk",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "school_office",
        entityScopeRule: "Strictly Assigned schoolId (Zero Money Movement — Feeding & Care Only)",
        defaultHref: "/school-office?desk=welfare",
        isBankStaff: false,
        badgeTone: "bg-rose-600 text-white",
        summary: "Monitors 24-hour student feeding coverage across campus cafeterias and logs dietary, allergy, nutrition, or sickbay notes directly to parents.",
        capabilities: [
            "school.office.view",
            "school.welfare.notes",
        ],
        explicitDenials: [
            "STRICTLY ZERO FINANCIAL, FEE, PAYOUT, OR CREDENTIAL PERMISSIONS",
            "Cannot withdraw funds, generate invoices, enroll students, issue NFC tags, or touch Campus POS",
        ],
    },
    shop_owner: {
        role: "shop_owner",
        label: "Campus Shop Owner / Vendor",
        shortLabel: "Shop Owner",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "campus_vendor",
        entityScopeRule: "Strictly Assigned shopId Only (Own Terminal, Catalog & 820... Settlement)",
        defaultHref: "/campus-vendor",
        isBankStaff: false,
        badgeTone: "bg-amber-600 text-white",
        summary: "Operates registered campus shop POS, edits live menu catalog/prices/stock, issues atomic POS refunds back to student pocket, assigns cashiers, and withdraws own shop float.",
        capabilities: [
            "shop.portal.view",
            "shop.pos.identify",
            "shop.pos.charge",
            "shop.catalog.manage",
            "shop.pos.refund",
            "shop.payout.withdraw",
            "shop.staff.manage",
        ],
        explicitDenials: [
            "Cannot access or modify ANY other campus shop or terminal",
            "Cannot access School Principal/Bursary/Registrar offices or Parent Main accounts",
            "Cannot execute Bank Admin or Business Suite Payroll actions",
        ],
    },
    shop_cashier: {
        role: "shop_cashier",
        label: "Campus Shop POS Cashier",
        shortLabel: "Shop Cashier",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "campus_vendor",
        entityScopeRule: "Strictly Locked to Assigned shopId Live POS Terminal Only",
        defaultHref: "/school-pos",
        isBankStaff: false,
        badgeTone: "bg-amber-500 text-slate-950",
        summary: "Front-counter shop clerk locked strictly to their shop's live POS terminal to tap student NFC/RFID/QR credentials, bill orders, and view shift sales.",
        capabilities: [
            "shop.portal.view",
            "shop.pos.identify",
            "shop.pos.charge",
        ],
        explicitDenials: [
            "Cannot edit shop menu items, prices, or inventory availability",
            "Cannot issue POS refunds or withdraw shop settlement funds",
            "Cannot charge students on any other shop's POS terminal",
            "Cannot access School Offices, Parent accounts, Retail Transfers, or Bank Admin",
        ],
    },
    student: {
        role: "student",
        label: "Student / Child Pocket Pass",
        shortLabel: "Student Pass",
        tier: "school_campus",
        tierLabel: "School & Campus",
        scopeType: "student",
        entityScopeRule: "Strictly Own studentId Only (Kid-Safe Isolated Pass — Zero Fund Outflow)",
        defaultHref: "/student-portal",
        isBankStaff: false,
        badgeTone: "bg-pink-600 text-white",
        summary: "Kid-safe pocket companion (direct Admission # + 4-digit PIN sign-in): view pocket balance, remaining daily cap, flippable signed QR/NFC pass, allowed shops, and one-way Emergency Self-Freeze.",
        capabilities: [
            "student.pass.view",
            "student.card.self_freeze",
        ],
        explicitDenials: [
            "Cannot unfreeze own card once locked (Parent or Bank required)",
            "Cannot raise daily/per-tx limits or unblock restricted shop categories",
            "Cannot view Parent's Main MFB account balance or initiate transfers/bills",
            "Cannot operate Campus POS, School Offices, Business Suite, or Bank Admin",
        ],
    },
}

export const PERSONA_ORDER: PersonaRole[] = [
    // Tier 1: Bank
    "bank_superadmin",
    "bank_branch_ops",
    "bank_teller",
    "bank_relationship_officer",
    "bank_auditor",
    // Tier 2: Retail / Coop / Agency
    "retail_customer",
    "coop_admin",
    "agency_agent",
    // Tier 3: Registered Business Suite
    "business_admin",
    "business_finance",
    "business_cashier",
    "business_developer",
    "business_viewer",
    // Tier 4: School & Campus Sub-Personas
    "parent",
    "school_principal",
    "school_bursar",
    "school_registrar",
    "school_welfare",
    "shop_owner",
    "shop_cashier",
    "student",
]

/** Maps banksuite_merchant_team.role strings into canonical Business PersonaRoles */
export function normalizeBusinessTeamRole(rawRole: string | null | undefined): PersonaRole {
    const r = String(rawRole || "").trim().toLowerCase()
    if (r === "admin" || r === "owner" || r === "director" || r === "business_admin") return "business_admin"
    if (r === "finance" || r === "accountant" || r === "cfo" || r === "payroll" || r === "business_finance") return "business_finance"
    if (r === "developer" || r === "engineer" || r === "tech" || r === "integrator" || r === "business_developer") return "business_developer"
    if (r === "viewer" || r === "auditor" || r === "read-only" || r === "readonly" || r === "business_viewer") return "business_viewer"
    return "business_cashier"
}

/** Maps bs_school_memberships.office_role strings into canonical PersonaRoles */
export function normalizeSchoolOfficeRole(rawRole: string | null | undefined): PersonaRole {
    const r = String(rawRole || "").trim().toLowerCase()
    if (r === "bank_superadmin") return "bank_superadmin"
    if (r === "bank_staff") return "bank_relationship_officer"
    if (r in PERSONA_DEFINITIONS) return r as PersonaRole
    return "parent"
}

export function isBankStaffRole(role: PersonaRole): boolean {
    return Boolean(PERSONA_DEFINITIONS[role]?.isBankStaff)
}

export function getPersonaDefaultCapabilities(role: PersonaRole): CapabilityKey[] {
    return PERSONA_DEFINITIONS[role]?.capabilities || []
}

export function computeEffectiveCapabilities(
    role: PersonaRole,
    customPermissions?: string[] | null,
    deniedPermissions?: string[] | null
): CapabilityKey[] {
    const base = new Set<CapabilityKey>(getPersonaDefaultCapabilities(role))
    if (Array.isArray(customPermissions)) {
        for (const cap of customPermissions) {
            if (cap === "*") {
                ALL_CAPABILITY_KEYS.forEach((k) => base.add(k))
            } else if (ALL_CAPABILITY_KEYS.includes(cap as CapabilityKey)) {
                base.add(cap as CapabilityKey)
            }
        }
    }
    if (Array.isArray(deniedPermissions)) {
        for (const cap of deniedPermissions) {
            base.delete(cap as CapabilityKey)
        }
    }
    return Array.from(base)
}

/** Client-safe summary of all persona roles & capability catalog */
export function getAccessMatrixMetadata() {
    return {
        domains: SERVICE_DOMAINS,
        capabilities: CAPABILITY_CATALOG,
        personas: PERSONA_ORDER.map((r) => PERSONA_DEFINITIONS[r]),
    }
}
