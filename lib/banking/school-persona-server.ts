import crypto from "crypto"
import { cookies } from "next/headers"
import { queryBankSuite, withBankSuiteTransaction } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { verifyTransactionPin, writeBankAuditLog } from "@/lib/banking/ledger-engine"
import { postBalancedGlJournal } from "@/lib/banking/gl-engine"
import type { AuthContext } from "@/lib/auth/server-guard"

export const SCHOOL_PERSONA_COOKIE = "bs_school_persona_key"

export type SchoolOfficeRole =
    | "bank_superadmin"
    | "bank_staff"
    | "school_principal"
    | "school_bursar"
    | "school_registrar"
    | "school_welfare"
    | "parent"
    | "student"
    | "shop_owner"
    | "shop_cashier"

export interface SchoolPersonaProfile {
    id: number
    personaKey: string
    userId: string | null
    displayName: string
    email: string | null
    phone: string | null
    officeRole: SchoolOfficeRole
    officeTitle: string
    schoolId: number | null
    schoolName: string | null
    schoolCode: string | null
    shopId: number | null
    shopName: string | null
    studentId: number | null
    studentName: string | null
    permissions: string[]
    portalHref: string
    groupLabel: string
    status: string
    isSimulated: boolean
}

export const ROLE_META: Record<
    SchoolOfficeRole,
    { label: string; group: string; portalHref: string; defaultPermissions: string[] }
> = {
    bank_superadmin: {
        label: "Bank Superadmin",
        group: "Bank Offices",
        portalHref: "/dashboard/schools",
        defaultPermissions: ["*"],
    },
    bank_staff: {
        label: "Bank Staff / Relationship Officer",
        group: "Bank Offices",
        portalHref: "/dashboard/schools",
        defaultPermissions: ["school.view", "student.enroll", "pocket.fund", "fee.collect", "nfc.issue", "shop.register"],
    },
    school_principal: {
        label: "School Principal / Director",
        group: "School Management Offices",
        portalHref: "/school-office?desk=executive",
        defaultPermissions: ["school.view", "school.manage_shops", "school.manage_staff", "bursary.view", "registrar.manage", "welfare.manage"],
    },
    school_bursar: {
        label: "School Bursar / Accounts",
        group: "School Management Offices",
        portalHref: "/school-office?desk=bursar",
        defaultPermissions: ["school.view", "bursary.view", "bursary.fees", "bursary.invoices", "bursary.payout"],
    },
    school_registrar: {
        label: "School Registrar / Admissions",
        group: "School Management Offices",
        portalHref: "/school-office?desk=registrar",
        defaultPermissions: ["school.view", "registrar.manage", "student.enroll", "nfc.issue"],
    },
    school_welfare: {
        label: "School Welfare / Matron Desk",
        group: "School Management Offices",
        portalHref: "/school-office?desk=welfare",
        defaultPermissions: ["school.view", "welfare.manage", "welfare.notes"],
    },
    shop_owner: {
        label: "Campus Shop Owner / Vendor",
        group: "Campus Shops & POS",
        portalHref: "/campus-vendor",
        defaultPermissions: ["shop.view", "shop.catalog", "shop.pos", "shop.refund", "shop.payout", "shop.staff"],
    },
    shop_cashier: {
        label: "Campus Shop POS Cashier",
        group: "Campus Shops & POS",
        portalHref: "/school-pos",
        defaultPermissions: ["shop.pos", "shop.shift_feed"],
    },
    parent: {
        label: "Parent / Guardian",
        group: "Families & Students",
        portalHref: "/school-manager",
        defaultPermissions: ["parent.portal", "pocket.fund", "fee.pay", "child.controls", "nfc.replace"],
    },
    student: {
        label: "Student / Child Pass",
        group: "Families & Students",
        portalHref: "/student-portal",
        defaultPermissions: ["student.pass", "student.self_freeze"],
    },
}

function mapMembershipRow(row: any, isSimulated: boolean): SchoolPersonaProfile {
    const role = (row.office_role || "parent") as SchoolOfficeRole
    const meta = ROLE_META[role] || ROLE_META.parent
    return {
        id: Number(row.id),
        personaKey: row.persona_key,
        userId: row.user_id || null,
        displayName: row.display_name,
        email: row.email || null,
        phone: row.phone || null,
        officeRole: role,
        officeTitle: row.office_title || meta.label,
        schoolId: row.school_id ? Number(row.school_id) : null,
        schoolName: row.school_name || null,
        schoolCode: row.school_code || null,
        shopId: row.shop_id ? Number(row.shop_id) : null,
        shopName: row.shop_name || null,
        studentId: row.student_id ? Number(row.student_id) : null,
        studentName: row.student_name || null,
        permissions: Array.isArray(row.permissions) && row.permissions.length > 0 ? row.permissions : meta.defaultPermissions,
        portalHref: meta.portalHref,
        groupLabel: meta.group,
        status: row.status || "active",
        isSimulated,
    }
}

/**
 * Returns every stakeholder persona the authenticated user is authorized to switch into,
 * plus their currently active persona (persisted in bs_school_persona_key cookie).
 * - Bank Admins can switch across ALL seeded & live stakeholder personas to inspect/operate every office.
 * - Non-admin users ONLY see their own real memberships + their own parent/child profiles (strict RBAC).
 */
export async function resolveUserSchoolPersonas(auth: AuthContext, explicitKey?: string | null) {
    await ensureSchoolManagerTables()

    const cookieStore = await cookies()
    const cookieKey = explicitKey || cookieStore.get(SCHOOL_PERSONA_COOKIE)?.value || null

    const membershipQuery = auth.isAdmin
        ? queryBankSuite(`
            SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                   sh.name AS shop_name,
                   CONCAT(st.first_name, ' ', st.last_name) AS student_name
            FROM public.bs_school_memberships m
            LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
            LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
            LEFT JOIN public.bs_school_students st ON st.id = m.student_id
            WHERE m.status = 'active'
            ORDER BY CASE m.office_role
                WHEN 'bank_superadmin' THEN 1
                WHEN 'bank_staff' THEN 2
                WHEN 'school_principal' THEN 3
                WHEN 'school_bursar' THEN 4
                WHEN 'school_registrar' THEN 5
                WHEN 'school_welfare' THEN 6
                WHEN 'shop_owner' THEN 7
                WHEN 'shop_cashier' THEN 8
                WHEN 'parent' THEN 9
                WHEN 'student' THEN 10
                ELSE 99 END, m.id ASC
        `)
        : queryBankSuite(
              `
            SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                   sh.name AS shop_name,
                   CONCAT(st.first_name, ' ', st.last_name) AS student_name
            FROM public.bs_school_memberships m
            LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
            LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
            LEFT JOIN public.bs_school_students st ON st.id = m.student_id
            WHERE m.status = 'active'
              AND (
                  m.user_id = $1
                  OR LOWER(COALESCE(m.email, '')) = LOWER($2)
                  OR (m.student_id IS NOT NULL AND st.parent_user_id = $1)
              )
            ORDER BY m.id ASC
        `,
              [auth.userId, auth.email]
          )

    const [memRes, ownKidsRes] = await Promise.all([
        membershipQuery,
        queryBankSuite(
            `SELECT s.id, s.first_name, s.last_name, s.class_grade, s.school_id, sc.name AS school_name, sc.code AS school_code
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             WHERE s.parent_user_id = $1 AND s.status = 'active'`,
            [auth.userId]
        ),
    ])

    const personas: SchoolPersonaProfile[] = memRes.rows.map((r) =>
        mapMembershipRow(r, auth.isAdmin && r.user_id !== auth.userId)
    )

    // Ensure authenticated parent with children always has a direct Parent profile even if not in bs_school_memberships
    if (!auth.isAdmin && ownKidsRes.rows.length > 0 && !personas.some((p) => p.officeRole === "parent")) {
        personas.unshift({
            id: 0,
            personaKey: `self-parent:${auth.userId}`,
            userId: auth.userId,
            displayName: auth.fullName,
            email: auth.email,
            phone: null,
            officeRole: "parent",
            officeTitle: `Parent (${ownKidsRes.rows.length} child${ownKidsRes.rows.length === 1 ? "" : "ren"})`,
            schoolId: Number(ownKidsRes.rows[0].school_id),
            schoolName: ownKidsRes.rows[0].school_name,
            schoolCode: ownKidsRes.rows[0].school_code,
            shopId: null,
            shopName: null,
            studentId: null,
            studentName: null,
            permissions: ROLE_META.parent.defaultPermissions,
            portalHref: "/school-manager",
            groupLabel: "Families & Students",
            status: "active",
            isSimulated: false,
        })
    }

    const activePersona =
        (cookieKey && personas.find((p) => p.personaKey === cookieKey)) ||
        personas[0] ||
        null

    return { activePersona, personas }
}

/**
 * School Management & Related Offices Snapshot (Principal, Bursar, Registrar, Welfare/Matron).
 */
export async function getSchoolOfficeSnapshot(params: {
    auth: AuthContext
    requestedSchoolId?: number
    effectiveAccess?: {
        activeRole: string
        isEffectiveBankStaff: boolean
        effectiveSchoolId: number | null
        activeProfile: {
            profileKey: string
            displayName: string
            roleTitle: string
            email: string | null
            schoolId: number | null
            schoolName: string | null
            schoolCode: string | null
            capabilities: string[]
            isSimulated: boolean
        }
    }
}) {
    await ensureSchoolManagerTables()
    const eff = params.effectiveAccess
    const { activePersona: resolvedLegacyPersona, personas } = eff
        ? { activePersona: null, personas: [] as SchoolPersonaProfile[] }
        : await resolveUserSchoolPersonas(params.auth)

    const activePersona: SchoolPersonaProfile | null = eff
        ? {
              id: 0,
              personaKey: eff.activeProfile.profileKey,
              userId: params.auth.userId,
              displayName: eff.activeProfile.displayName,
              email: eff.activeProfile.email,
              phone: null,
              officeRole: (eff.activeRole === "bank_relationship_officer" || eff.activeRole === "bank_branch_ops" || eff.activeRole === "bank_auditor"
                  ? "bank_staff"
                  : eff.activeRole) as SchoolOfficeRole,
              officeTitle: eff.activeProfile.roleTitle,
              schoolId: eff.effectiveSchoolId,
              schoolName: eff.activeProfile.schoolName,
              schoolCode: eff.activeProfile.schoolCode,
              shopId: null,
              shopName: null,
              studentId: null,
              studentName: null,
              permissions: eff.activeProfile.capabilities,
              portalHref: "/school-office",
              groupLabel: "School Management Offices",
              status: "active",
              isSimulated: eff.activeProfile.isSimulated,
          }
        : resolvedLegacyPersona

    const allowedRoles: SchoolOfficeRole[] = [
        "bank_superadmin",
        "bank_staff",
        "school_principal",
        "school_bursar",
        "school_registrar",
        "school_welfare",
    ]
    const isBankWide = eff ? eff.isEffectiveBankStaff : params.auth.isAdmin
    const hasOfficeAccess =
        Boolean(eff) ||
        params.auth.isAdmin ||
        personas.some((p) => allowedRoles.includes(p.officeRole))

    if (!hasOfficeAccess) {
        throw new Error("Forbidden: School Management Office credentials required.")
    }

    const schoolsRes = await queryBankSuite(`
        SELECT sc.*, COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
        FROM public.bs_schools sc
        LEFT JOIN public.accounts a ON a.id = sc.settlement_account_id
        WHERE sc.status = 'active'
        ORDER BY sc.id ASC
    `)

    const targetSchoolId =
        params.requestedSchoolId ||
        activePersona?.schoolId ||
        (schoolsRes.rows[0] ? Number(schoolsRes.rows[0].id) : null)

    if (!targetSchoolId) {
        throw new Error("No active partner schools registered yet.")
    }

    // Non-bank school staff are strictly locked to their assigned school(s)
    if (!isBankWide) {
        const mySchoolIds = eff?.effectiveSchoolId
            ? [Number(eff.effectiveSchoolId)]
            : personas
                  .filter((p) => allowedRoles.includes(p.officeRole) && p.schoolId)
                  .map((p) => Number(p.schoolId))
        if (mySchoolIds.length > 0 && !mySchoolIds.includes(Number(targetSchoolId))) {
            throw new Error("Forbidden: You can only view offices for your assigned school.")
        }
    }

    const activeSchool = schoolsRes.rows.find((s) => Number(s.id) === Number(targetSchoolId)) || schoolsRes.rows[0]
    const sid = Number(activeSchool.id)

    const [
        studentsRes,
        feeItemsRes,
        invoicesRes,
        shopsRes,
        credsRes,
        txRes,
        payoutsRes,
        welfareRes,
        staffRes,
        fedTodayRes,
    ] = await Promise.all([
        queryBankSuite(
            `SELECT s.*, COALESCE(a.balance, s.pocket_balance_kobo)::bigint AS live_pocket_balance_kobo,
                    pa.account_number AS parent_main_nuban
             FROM public.bs_school_students s
             LEFT JOIN public.accounts a ON a.id = s.pocket_account_id
             LEFT JOIN public.accounts pa ON pa.id = s.parent_main_account_id
             WHERE s.school_id = $1
             ORDER BY s.class_grade ASC, s.first_name ASC`,
            [sid]
        ),
        queryBankSuite(`SELECT * FROM public.bs_school_fee_items WHERE school_id = $1 ORDER BY is_mandatory DESC, id ASC`, [sid]),
        queryBankSuite(
            `SELECT i.*, s.first_name, s.last_name, s.admission_number, s.class_grade, s.parent_name, s.parent_phone
             FROM public.bs_school_fee_invoices i
             JOIN public.bs_school_students s ON s.id = i.student_id
             WHERE i.school_id = $1
             ORDER BY CASE WHEN i.status = 'unpaid' THEN 0 WHEN i.status = 'partial' THEN 1 ELSE 2 END, i.created_at DESC`,
            [sid]
        ),
        queryBankSuite(
            `SELECT sh.*, COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
             FROM public.bs_school_shops sh
             LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
             WHERE sh.school_id = $1
             ORDER BY sh.id ASC`,
            [sid]
        ),
        queryBankSuite(
            `SELECT c.*, s.first_name, s.last_name, s.admission_number, s.class_grade, s.pocket_nuban, s.avatar_color, s.is_frozen,
                    sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent
             FROM public.bs_student_credentials c
             JOIN public.bs_school_students s ON s.id = c.student_id
             JOIN public.bs_schools sc ON sc.id = s.school_id
             WHERE s.school_id = $1
             ORDER BY c.created_at DESC`,
            [sid]
        ),
        queryBankSuite(
            `SELECT t.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number, s.class_grade,
                    sh.name AS shop_name, sh.category AS shop_category
             FROM public.bs_school_transactions t
             LEFT JOIN public.bs_school_students s ON s.id = t.student_id
             LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
             WHERE t.school_id = $1
             ORDER BY t.created_at DESC
             LIMIT 50`,
            [sid]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_school_payouts WHERE school_id = $1 AND entity_type = 'school' ORDER BY created_at DESC LIMIT 20`,
            [sid]
        ),
        queryBankSuite(
            `SELECT w.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number, s.class_grade
             FROM public.bs_student_welfare_notes w
             JOIN public.bs_school_students s ON s.id = w.student_id
             WHERE w.school_id = $1
             ORDER BY w.created_at DESC
             LIMIT 40`,
            [sid]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_school_memberships
             WHERE school_id = $1 AND office_role IN ('school_principal','school_bursar','school_registrar','school_welfare','shop_owner','shop_cashier')
             ORDER BY id ASC`,
            [sid]
        ),
        queryBankSuite(
            `SELECT DISTINCT t.student_id, MAX(t.created_at) AS last_meal_at, COUNT(*)::int AS meals_count
             FROM public.bs_school_transactions t
             JOIN public.bs_school_shops sh ON sh.id = t.shop_id
             WHERE t.school_id = $1
               AND t.tx_type = 'pos_purchase'
               AND t.status = 'successful'
               AND sh.category IN ('feeding', 'snacks')
               AND t.created_at >= NOW() - INTERVAL '24 hours'
             GROUP BY t.student_id`,
            [sid]
        ),
    ])

    const fedMap = new Map<number, { lastMealAt: string; mealsCount: number }>()
    for (const f of fedTodayRes.rows) {
        fedMap.set(Number(f.student_id), { lastMealAt: f.last_meal_at, mealsCount: Number(f.meals_count) })
    }

    const totalFeesBilledKobo = invoicesRes.rows.reduce((s, i) => s + Number(i.total_amount_kobo || 0), 0)
    const totalFeesCollectedKobo = invoicesRes.rows.reduce((s, i) => s + Number(i.paid_amount_kobo || 0), 0)
    const totalPocketFloatKobo = studentsRes.rows.reduce((s, st) => s + Number(st.live_pocket_balance_kobo || 0), 0)
    const totalCampusSalesKobo = shopsRes.rows.reduce((s, sh) => s + Number(sh.total_sales_kobo || 0), 0)
    const schoolCommissionEstKobo = Math.round((totalCampusSalesKobo * Number(activeSchool.pos_commission_bps || 50)) / 10000)

    // Class-level collection breakdown for Principal & Bursar
    const classBreakdownMap = new Map<string, { classGrade: string; students: number; billedKobo: number; paidKobo: number }>()
    for (const inv of invoicesRes.rows) {
        const key = inv.class_grade || "General"
        if (!classBreakdownMap.has(key)) {
            classBreakdownMap.set(key, { classGrade: key, students: 0, billedKobo: 0, paidKobo: 0 })
        }
        const entry = classBreakdownMap.get(key)!
        entry.students += 1
        entry.billedKobo += Number(inv.total_amount_kobo || 0)
        entry.paidKobo += Number(inv.paid_amount_kobo || 0)
    }

    return {
        activePersona,
        school: activeSchool,
        schools: isBankWide ? schoolsRes.rows : [activeSchool],
        summary: {
            studentsCount: studentsRes.rows.length,
            shopsCount: shopsRes.rows.length,
            activeNfcCount: credsRes.rows.filter((c) => c.status === "active").length,
            settlementBalanceKobo: Number(activeSchool.live_settlement_balance_kobo || 0),
            totalFeesBilledKobo,
            totalFeesCollectedKobo,
            feeCollectionPct: totalFeesBilledKobo > 0 ? Math.round((totalFeesCollectedKobo / totalFeesBilledKobo) * 100) : 0,
            unpaidCount: invoicesRes.rows.filter((i) => i.status !== "paid").length,
            totalPocketFloatKobo,
            totalCampusSalesKobo,
            schoolCommissionEstKobo,
            studentsFedLast24h: fedMap.size,
        },
        classBreakdown: Array.from(classBreakdownMap.values()),
        students: studentsRes.rows.map((st) => ({
            ...st,
            fedLast24h: fedMap.has(Number(st.id)),
            lastMealAt: fedMap.get(Number(st.id))?.lastMealAt || null,
            mealsLast24h: fedMap.get(Number(st.id))?.mealsCount || 0,
        })),
        feeItems: feeItemsRes.rows,
        invoices: invoicesRes.rows,
        shops: shopsRes.rows,
        credentials: credsRes.rows,
        transactions: txRes.rows,
        payouts: payoutsRes.rows,
        welfareNotes: welfareRes.rows,
        officeStaff: staffRes.rows,
    }
}

/**
 * Campus Shop Owner & Cashier Merchant Portal Snapshot.
 */
export async function getCampusVendorSnapshot(params: {
    auth: AuthContext
    requestedShopId?: number
    effectiveAccess?: {
        activeRole: string
        isEffectiveBankStaff: boolean
        effectiveSchoolId: number | null
        effectiveShopId: number | null
        activeProfile: {
            profileKey: string
            displayName: string
            roleTitle: string
            email: string | null
            schoolId: number | null
            schoolName: string | null
            schoolCode: string | null
            shopId: number | null
            shopName: string | null
            capabilities: string[]
            isSimulated: boolean
        }
    }
}) {
    await ensureSchoolManagerTables()
    const eff = params.effectiveAccess
    const { activePersona: resolvedLegacy, personas } = eff
        ? { activePersona: null, personas: [] as SchoolPersonaProfile[] }
        : await resolveUserSchoolPersonas(params.auth)

    const activePersona: SchoolPersonaProfile | null = eff
        ? {
              id: 0,
              personaKey: eff.activeProfile.profileKey,
              userId: params.auth.userId,
              displayName: eff.activeProfile.displayName,
              email: eff.activeProfile.email,
              phone: null,
              officeRole: (eff.activeRole === "bank_relationship_officer" || eff.activeRole === "bank_branch_ops" || eff.activeRole === "bank_auditor"
                  ? "bank_staff"
                  : eff.activeRole) as SchoolOfficeRole,
              officeTitle: eff.activeProfile.roleTitle,
              schoolId: eff.effectiveSchoolId,
              schoolName: eff.activeProfile.schoolName,
              schoolCode: eff.activeProfile.schoolCode,
              shopId: eff.effectiveShopId,
              shopName: eff.activeProfile.shopName,
              studentId: null,
              studentName: null,
              permissions: eff.activeProfile.capabilities,
              portalHref: "/campus-vendor",
              groupLabel: "Campus Shops & POS",
              status: "active",
              isSimulated: eff.activeProfile.isSimulated,
          }
        : resolvedLegacy

    const allowedRoles: SchoolOfficeRole[] = ["bank_superadmin", "bank_staff", "school_principal", "shop_owner", "shop_cashier"]
    const isBankWide = eff ? eff.isEffectiveBankStaff : params.auth.isAdmin
    const hasAccess = Boolean(eff) || params.auth.isAdmin || personas.some((p) => allowedRoles.includes(p.officeRole))
    if (!hasAccess) {
        throw new Error("Forbidden: Campus Shop Owner or Cashier access required.")
    }

    const shopsRes = await queryBankSuite(`
        SELECT sh.*, sc.name AS school_name, sc.code AS school_code, sc.pos_commission_bps,
               COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
        FROM public.bs_school_shops sh
        JOIN public.bs_schools sc ON sc.id = sh.school_id
        LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
        ORDER BY sh.id ASC
    `)

    const targetShopId =
        params.requestedShopId ||
        activePersona?.shopId ||
        (shopsRes.rows[0] ? Number(shopsRes.rows[0].id) : null)

    if (!targetShopId) throw new Error("No campus shops available.")

    if (!isBankWide) {
        const myShopIds = eff?.effectiveShopId
            ? [Number(eff.effectiveShopId)]
            : personas.filter((p) => p.shopId).map((p) => Number(p.shopId))
        if (myShopIds.length > 0 && !myShopIds.includes(Number(targetShopId))) {
            throw new Error("Forbidden: You are only assigned to your registered campus shop.")
        }
    }

    const activeShop = shopsRes.rows.find((s) => Number(s.id) === Number(targetShopId)) || shopsRes.rows[0]
    const shId = Number(activeShop.id)

    const [salesRes, payoutsRes, staffRes] = await Promise.all([
        queryBankSuite(
            `SELECT t.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number, s.class_grade
             FROM public.bs_school_transactions t
             LEFT JOIN public.bs_school_students s ON s.id = t.student_id
             WHERE t.shop_id = $1
             ORDER BY t.created_at DESC
             LIMIT 40`,
            [shId]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_school_payouts WHERE shop_id = $1 AND entity_type = 'shop' ORDER BY created_at DESC LIMIT 20`,
            [shId]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_school_memberships WHERE shop_id = $1 AND status = 'active' ORDER BY id ASC`,
            [shId]
        ),
    ])

    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000
    const sales24h = salesRes.rows
        .filter((t) => t.tx_type === "pos_purchase" && t.status === "successful" && new Date(t.created_at).getTime() >= cutoff24h)
        .reduce((s, t) => s + Number(t.amount_kobo || 0), 0)
    const feesTotal = salesRes.rows
        .filter((t) => t.tx_type === "pos_purchase" && t.status === "successful")
        .reduce((s, t) => s + Number(t.fee_kobo || 0), 0)

    return {
        activePersona,
        isCashierOnly: activePersona?.officeRole === "shop_cashier",
        shop: activeShop,
        shops: isBankWide ? shopsRes.rows : [activeShop],
        summary: {
            settlementBalanceKobo: Number(activeShop.live_settlement_balance_kobo || 0),
            totalSalesKobo: Number(activeShop.total_sales_kobo || 0),
            sales24hKobo: sales24h,
            txCount: Number(activeShop.tx_count || 0),
            commissionBps: Number(activeShop.pos_commission_bps || 50),
            recentFeesKobo: feesTotal,
        },
        sales: salesRes.rows,
        payouts: payoutsRes.rows,
        staff: staffRes.rows,
    }
}

/**
 * Kid-Safe Student / Child Pocket Companion Snapshot.
 * Accessible by:
 * 1. Authenticated Admin/Parent previewing their child via persona or student_id
 * 2. Direct Student Pass lookup via Admission Number + 4-Digit Student PIN!
 */
export async function getStudentCompanionSnapshot(params: {
    auth?: AuthContext | null
    studentId?: number
    admissionNumber?: string
    studentPin?: string
}) {
    await ensureSchoolManagerTables()

    let resolvedStudentId: number | null = params.studentId ? Number(params.studentId) : null

    if (params.admissionNumber && params.studentPin) {
        const stuCheck = await queryBankSuite(
            `SELECT id, pin_hash, pin_salt FROM public.bs_school_students WHERE UPPER(admission_number) = $1 LIMIT 1`,
            [params.admissionNumber.trim().toUpperCase()]
        )
        const row = stuCheck.rows[0]
        if (!row) throw new Error("Student admission number not found.")
        if (row.pin_hash && row.pin_salt) {
            const ok = verifyTransactionPin(params.studentPin.trim(), row.pin_hash, row.pin_salt)
            if (!ok) throw new Error("Incorrect 4-digit Student PIN.")
        }
        resolvedStudentId = Number(row.id)
    } else if (params.auth) {
        const { activePersona, personas } = await resolveUserSchoolPersonas(params.auth)
        if (!resolvedStudentId) {
            if (activePersona?.studentId) {
                resolvedStudentId = activePersona.studentId
            } else {
                const firstStu = personas.find((p) => p.studentId)
                if (firstStu?.studentId) resolvedStudentId = firstStu.studentId
            }
        }
        if (!resolvedStudentId) {
            const fallback = params.auth.isAdmin
                ? await queryBankSuite(`SELECT id FROM public.bs_school_students ORDER BY id ASC LIMIT 1`)
                : await queryBankSuite(`SELECT id FROM public.bs_school_students WHERE parent_user_id = $1 ORDER BY id ASC LIMIT 1`, [params.auth.userId])
            resolvedStudentId = fallback.rows[0] ? Number(fallback.rows[0].id) : null
        }

        // Strict ownership check for non-admin callers
        if (resolvedStudentId && !params.auth.isAdmin) {
            const ownCheck = await queryBankSuite(
                `SELECT parent_user_id FROM public.bs_school_students WHERE id = $1 LIMIT 1`,
                [resolvedStudentId]
            )
            const isOwner = ownCheck.rows[0] && String(ownCheck.rows[0].parent_user_id) === String(params.auth.userId)
            const isAssigned = personas.some((p) => Number(p.studentId) === Number(resolvedStudentId))
            if (!isOwner && !isAssigned) {
                throw new Error("Forbidden: You do not have access to this student's pocket portal.")
            }
        }
    }

    if (!resolvedStudentId) {
        return { student: null, credential: null, transactions: [], campusShops: [], welfareNotes: [], selectableStudents: [] }
    }

    const [stuRes, credRes, txRes, spentRes, welfareRes, allSelectable] = await Promise.all([
        queryBankSuite(
            `SELECT s.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                    sc.current_term, sc.academic_session,
                    COALESCE(a.balance, s.pocket_balance_kobo)::bigint AS live_pocket_balance_kobo,
                    COALESCE(a.is_frozen, s.is_frozen) AS live_frozen
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             LEFT JOIN public.accounts a ON a.id = s.pocket_account_id
             WHERE s.id = $1 LIMIT 1`,
            [resolvedStudentId]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_student_credentials WHERE student_id = $1 ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, created_at DESC LIMIT 1`,
            [resolvedStudentId]
        ),
        queryBankSuite(
            `SELECT t.*, sh.name AS shop_name, sh.category AS shop_category
             FROM public.bs_school_transactions t
             LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
             WHERE t.student_id = $1
             ORDER BY t.created_at DESC
             LIMIT 25`,
            [resolvedStudentId]
        ),
        queryBankSuite(
            `SELECT COALESCE(SUM(amount_kobo), 0)::bigint AS spent_today_kobo
             FROM public.bs_school_transactions
             WHERE student_id = $1 AND tx_type = 'pos_purchase' AND status = 'successful'
               AND created_at >= date_trunc('day', NOW())`,
            [resolvedStudentId]
        ),
        queryBankSuite(
            `SELECT * FROM public.bs_student_welfare_notes WHERE student_id = $1 ORDER BY created_at DESC LIMIT 10`,
            [resolvedStudentId]
        ),
        params.auth?.isAdmin
            ? queryBankSuite(`SELECT id, first_name, last_name, admission_number, class_grade FROM public.bs_school_students ORDER BY id ASC`)
            : params.auth
              ? queryBankSuite(`SELECT id, first_name, last_name, admission_number, class_grade FROM public.bs_school_students WHERE parent_user_id = $1 ORDER BY id ASC`, [params.auth.userId])
              : Promise.resolve({ rows: [] as any[] }),
    ])

    const stu = stuRes.rows[0]
    if (!stu) throw new Error("Student record not found.")

    const shopsRes = await queryBankSuite(
        `SELECT id, name, category, location_label, terminal_id FROM public.bs_school_shops WHERE school_id = $1 AND status = 'active' ORDER BY id ASC`,
        [stu.school_id]
    )

    const spentTodayKobo = Number(spentRes.rows[0]?.spent_today_kobo || 0)
    const dailyLimitKobo = Number(stu.daily_spend_limit_kobo || 500000)

    return {
        student: {
            id: Number(stu.id),
            schoolId: Number(stu.school_id),
            schoolName: stu.school_name,
            schoolCode: stu.school_code,
            schoolAccent: stu.school_accent,
            currentTerm: stu.current_term,
            academicSession: stu.academic_session,
            admissionNumber: stu.admission_number,
            firstName: stu.first_name,
            lastName: stu.last_name,
            fullName: `${stu.first_name} ${stu.last_name}`,
            classGrade: stu.class_grade,
            houseGroup: stu.house_group,
            avatarColor: stu.avatar_color,
            parentName: stu.parent_name,
            pocketNuban: stu.pocket_nuban,
            balanceKobo: Number(stu.live_pocket_balance_kobo || 0),
            dailyLimitKobo,
            perTxLimitKobo: Number(stu.per_tx_limit_kobo || 0),
            pinRequiredAboveKobo: Number(stu.pin_required_above_kobo || 0),
            spentTodayKobo,
            remainingDailyKobo: Math.max(0, dailyLimitKobo - spentTodayKobo),
            allowedCategories: Array.isArray(stu.allowed_categories) ? stu.allowed_categories : [],
            isFrozen: Boolean(stu.live_frozen),
        },
        credential: credRes.rows[0] || null,
        transactions: txRes.rows,
        campusShops: shopsRes.rows,
        welfareNotes: welfareRes.rows,
        selectableStudents: allSelectable.rows,
    }
}

/**
 * Atomic Campus POS Refund: Returns a settled POS purchase back from Shop Settlement Account -> Student Pocket Sub-Account.
 */
export async function refundCampusPosSale(params: {
    schoolTxId: number
    reason?: string
    actorId: string
    actorEmail: string
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const reason = String(params.reason || "Vendor POS refund").trim()

    const txRes = await queryBankSuite(
        `SELECT t.*, s.pocket_account_id, s.pocket_nuban, s.first_name, s.last_name,
                sh.settlement_account_id, sh.settlement_nuban, sh.name AS shop_name
         FROM public.bs_school_transactions t
         JOIN public.bs_school_students s ON s.id = t.student_id
         JOIN public.bs_school_shops sh ON sh.id = t.shop_id
         WHERE t.id = $1 LIMIT 1`,
        [params.schoolTxId]
    )
    const tx = txRes.rows[0]
    if (!tx) throw new Error("POS transaction not found.")
    if (tx.tx_type !== "pos_purchase") throw new Error("Only campus POS purchases can be refunded.")
    if (tx.status === "reversed") throw new Error("This sale has already been refunded.")

    const totalKobo = Number(tx.amount_kobo)
    const feeKobo = Number(tx.fee_kobo || 0)
    const shopNetKobo = Math.max(0, totalKobo - feeKobo)
    const refundRef = `RFD_${tx.reference}_${crypto.randomBytes(2).toString("hex").toUpperCase()}`

    const res = await withBankSuiteTransaction(async (client) => {
        const lockIds = [Number(tx.pocket_account_id), Number(tx.settlement_account_id)].sort((a, b) => a - b)
        const locked = await client.query(
            `SELECT id, user_id, customer_id, account_number, balance FROM public.accounts WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
            [lockIds]
        )
        const stuAcc = locked.rows.find((r) => Number(r.id) === Number(tx.pocket_account_id))
        const shopAcc = locked.rows.find((r) => Number(r.id) === Number(tx.settlement_account_id))
        if (!stuAcc || !shopAcc) throw new Error("Account ledger mapping missing.")

        const shopBal = Number(shopAcc.balance || 0)
        if (shopBal < shopNetKobo) {
            throw new Error(`Insufficient shop settlement balance to refund ₦${(shopNetKobo / 100).toLocaleString()}.`)
        }
        const stuBefore = Number(stuAcc.balance || 0)
        const stuAfter = stuBefore + totalKobo
        const shopAfter = shopBal - shopNetKobo

        await client.query(`UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`, [stuAfter, stuAcc.id])
        await client.query(`UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`, [shopAfter, shopAcc.id])
        await client.query(`UPDATE public.bs_school_students SET pocket_balance_kobo = $1, updated_at = NOW() WHERE id = $2`, [stuAfter, tx.student_id])
        await client.query(`UPDATE public.bs_school_shops SET total_sales_kobo = GREATEST(0, total_sales_kobo - $1), updated_at = NOW() WHERE id = $2`, [totalKobo, tx.shop_id])
        await client.query(`UPDATE public.bs_school_transactions SET status = 'reversed' WHERE id = $1`, [tx.id])

        const rfdInsert = await client.query(
            `INSERT INTO public.bs_school_transactions (
                reference, tx_type, school_id, student_id, shop_id, auth_method,
                amount_kobo, fee_kobo, balance_before_kobo, balance_after_kobo,
                item_summary, narration, status, actor_email
             ) VALUES ($1, 'pos_refund', $2, $3, $4, 'admin_desk', $5, $6, $7, $8, $9, $10, 'successful', $11)
             RETURNING id`,
            [
                refundRef,
                tx.school_id,
                tx.student_id,
                tx.shop_id,
                totalKobo,
                feeKobo,
                stuBefore,
                stuAfter,
                `Refund: ${tx.item_summary || tx.reference}`,
                `POS Refund (${tx.reference}): ${reason}`,
                params.actorEmail,
            ]
        )

        return { refundRef, refundTxId: Number(rfdInsert.rows[0].id), stuAfter, shopAfter, totalKobo, shopNetKobo, feeKobo }
    })

    try {
        const lines: Array<{ glCode: string; side: "debit" | "credit"; amountKobo: number; narration?: string }> = [
            { glCode: "2000", side: "debit", amountKobo: res.shopNetKobo, narration: `Shop refund debit (${tx.settlement_nuban})` },
            { glCode: "2300", side: "credit", amountKobo: res.totalKobo, narration: `Student pocket refund (${tx.pocket_nuban})` },
        ]
        if (res.feeKobo > 0) {
            lines.push({ glCode: "4000", side: "debit", amountKobo: res.feeKobo, narration: `Commission reversal (${tx.reference})` })
        }
        const gl = await postBalancedGlJournal({
            narration: `Campus POS Refund ${res.refundRef} (${tx.shop_name})`,
            sourceModule: "campus_pos",
            sourceRef: res.refundRef,
            actorId: params.actorId,
            actorEmail: params.actorEmail,
            ipAddress: params.ipAddress,
            lines,
        })
        await queryBankSuite(`UPDATE public.bs_school_transactions SET gl_journal_ref = $1 WHERE id = $2`, [gl.journalRef, res.refundTxId])
    } catch (e: any) {
        console.warn("[School Refund] GL warning:", e.message)
    }

    await writeBankAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: "shop_owner",
        action: "school.pos.refunded",
        entityType: "school_transaction",
        entityId: tx.id,
        amountKobo: totalKobo,
        ipAddress: params.ipAddress,
        metadata: { refundRef, reason },
    })

    return res
}

/**
 * Atomic School Bursary OR Campus Shop Vendor Settlement Payout from Corporate MFB Account -> Bank Account.
 */
export async function executeSchoolOrShopPayout(params: {
    entityType: "school" | "shop"
    schoolId: number
    shopId?: number
    amountKobo: number
    destinationBank: string
    destinationAccount: string
    destinationName: string
    narration?: string
    requestedByName: string
    requestedByEmail: string
    actorId: string
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const amountKobo = Math.round(Number(params.amountKobo))
    if (!Number.isFinite(amountKobo) || amountKobo < 50000) {
        throw new Error("Minimum settlement payout is ₦500.")
    }

    let sourceAccountId: number
    let sourceNuban: string
    let sourceLabel: string

    if (params.entityType === "shop") {
        if (!params.shopId) throw new Error("shop_id is required for vendor payout.")
        const sh = (await queryBankSuite(`SELECT * FROM public.bs_school_shops WHERE id = $1 LIMIT 1`, [params.shopId])).rows[0]
        if (!sh) throw new Error("Campus shop not found.")
        sourceAccountId = Number(sh.settlement_account_id)
        sourceNuban = sh.settlement_nuban
        sourceLabel = sh.name
    } else {
        const sc = (await queryBankSuite(`SELECT * FROM public.bs_schools WHERE id = $1 LIMIT 1`, [params.schoolId])).rows[0]
        if (!sc) throw new Error("School not found.")
        sourceAccountId = Number(sc.settlement_account_id)
        sourceNuban = sc.settlement_nuban
        sourceLabel = sc.name
    }

    const ref = `STL_${params.entityType.toUpperCase()}_${Date.now()}_${crypto.randomBytes(2).toString("hex").toUpperCase()}`

    const payout = await withBankSuiteTransaction(async (client) => {
        const acc = (
            await client.query(`SELECT id, user_id, customer_id, account_number, balance FROM public.accounts WHERE id = $1 FOR UPDATE`, [
                sourceAccountId,
            ])
        ).rows[0]
        if (!acc) throw new Error("Settlement account not found.")
        const bal = Number(acc.balance || 0)
        if (bal < amountKobo) {
            throw new Error(`Insufficient settlement balance. Available: ₦${(bal / 100).toLocaleString()}.`)
        }
        const nextBal = bal - amountKobo
        await client.query(`UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`, [
            nextBal,
            acc.id,
        ])

        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, status, narration, channel, balance_after, date, metadata, user_id, created_at, updated_at
             ) VALUES ($1, 'debit', $2, 'NGN', $3, 'successful', $4, 'portal'::enum_transactions_channel, $5, NOW(), $6::jsonb, $7, NOW(), NOW())`,
            [
                ref,
                amountKobo,
                acc.id,
                params.narration || `Settlement Payout -> ${params.destinationName} (${params.destinationBank} · ${params.destinationAccount})`,
                nextBal,
                JSON.stringify({ entity_type: params.entityType, destination_bank: params.destinationBank, destination_account: params.destinationAccount }),
                acc.user_id,
            ]
        )

        const ins = await client.query(
            `INSERT INTO public.bs_school_payouts (
                reference, entity_type, school_id, shop_id, source_account_id, source_nuban,
                destination_bank, destination_account, destination_name, amount_kobo, narration,
                status, requested_by_name, requested_by_email
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'settled',$12,$13) RETURNING *`,
            [
                ref,
                params.entityType,
                params.schoolId,
                params.shopId || null,
                sourceAccountId,
                sourceNuban,
                params.destinationBank,
                params.destinationAccount,
                params.destinationName,
                amountKobo,
                params.narration || `${sourceLabel} MFB Settlement Withdrawal`,
                params.requestedByName,
                params.requestedByEmail,
            ]
        )
        return { payout: ins.rows[0], nextBal }
    })

    let glRef: string | null = null
    try {
        const gl = await postBalancedGlJournal({
            narration: `${params.entityType === "school" ? "School Bursary" : "Campus Vendor"} Settlement ${ref} -> ${params.destinationName}`,
            sourceModule: "school_settlement",
            sourceRef: ref,
            actorId: params.actorId,
            actorEmail: params.requestedByEmail,
            ipAddress: params.ipAddress,
            lines: [
                { glCode: params.entityType === "school" ? "2300" : "2000", side: "debit", amountKobo, narration: `${sourceLabel} settlement payout (${sourceNuban})` },
                { glCode: "1000", side: "credit", amountKobo, narration: `Outward settlement clearing (${params.destinationBank} ${params.destinationAccount})` },
            ],
        })
        glRef = gl.journalRef
        await queryBankSuite(`UPDATE public.bs_school_payouts SET gl_journal_ref = $1 WHERE id = $2`, [glRef, payout.payout.id])
    } catch (e: any) {
        console.warn("[School Payout] GL warning:", e.message)
    }

    return { ...payout.payout, gl_journal_ref: glRef, newSettlementBalanceKobo: payout.nextBal }
}
