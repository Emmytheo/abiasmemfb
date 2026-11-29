import crypto from "crypto"
import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { createClient as createServerSupabase } from "@/lib/supabase/server"
import { queryBankSuite, ensureBankSuiteOperationalTables } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { ensureAccessMatrixTables } from "@/lib/auth/access-schema"
import {
    CAPABILITY_CATALOG,
    PERSONA_DEFINITIONS,
    PERSONA_ORDER,
    computeEffectiveCapabilities,
    isBankStaffRole,
    normalizeBusinessTeamRole,
    normalizeSchoolOfficeRole,
    type CapabilityKey,
    type PersonaRole,
    type PersonaTier,
} from "@/lib/auth/access-matrix"
import { extractClientIp, timingSafeSecretMatch, type AuthContext } from "@/lib/auth/server-guard"
import { writeBankAuditLog } from "@/lib/banking/ledger-engine"

export const ACTIVE_ACCESS_PROFILE_COOKIE = "bs_active_access_profile"
export const LEGACY_SCHOOL_PERSONA_COOKIE = "bs_school_persona_key"
export const STUDENT_SESSION_COOKIE = "bs_student_session"

export interface AccessProfile {
    profileKey: string
    source:
        | "system"
        | "bank_assignment"
        | "retail_self"
        | "business_owner"
        | "business_team"
        | "coop_self"
        | "agency_self"
        | "school_membership"
        | "parent_self"
        | "student_session"
    personaRole: PersonaRole
    tier: PersonaTier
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
    displayName: string
    roleTitle: string
    email: string | null
    ownerUserId: string | null
    merchantId: number | null
    merchantName: string | null
    schoolId: number | null
    schoolName: string | null
    schoolCode: string | null
    shopId: number | null
    shopName: string | null
    studentId: number | null
    studentName: string | null
    scopeLabel: string
    defaultHref: string
    capabilities: CapabilityKey[]
    isBankStaff: boolean
    isSimulated: boolean
    isDelegated: boolean
    schoolPersonaKey?: string | null
}

export interface EffectiveAccessContext {
    /** Real authenticated Supabase user (or synthetic user for student kiosk / internal secret) */
    realUserId: string
    realEmail: string
    realFullName: string
    realRole: string
    isRealSuperadmin: boolean
    isRealBankStaff: boolean
    isStudentSessionOnly: boolean
    ipAddress: string

    /** Active enforced profile (selected via cookie or highest-priority real profile) */
    activeProfile: AccessProfile
    activeRole: PersonaRole
    capabilities: CapabilityKey[]
    capabilitySet: Set<CapabilityKey>
    isSimulated: boolean
    isDelegated: boolean

    /** Effective identity & entity boundaries enforced by EVERY API route */
    isEffectiveSuperadmin: boolean
    isEffectiveBankStaff: boolean
    effectiveOwnerUserId: string
    effectiveSchoolId: number | null
    effectiveShopId: number | null
    effectiveStudentId: number | null
    effectiveMerchantId: number | null

    /** All profiles this authenticated caller is authorized to switch between */
    profiles: AccessProfile[]

    /** Backward-compatible AuthContext projection for legacy helpers */
    auth: AuthContext
}

// ── Signed Student Kiosk Session Token (HMAC-SHA256) ──────────────────────────
function getStudentSessionSecret(): string {
    return (
        process.env.ADMIN_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.PAYLOAD_SECRET ||
        "banksuite-student-kiosk-hmac-key-v1"
    )
}

export interface StudentSessionPayload {
    studentId: number
    schoolId: number
    admissionNumber: string
    fullName: string
    exp: number
}

export function signStudentSessionToken(payload: Omit<StudentSessionPayload, "exp">, ttlSeconds = 60 * 60 * 12): string {
    const body: StudentSessionPayload = {
        ...payload,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }
    const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url")
    const sig = crypto.createHmac("sha256", getStudentSessionSecret()).update(encoded).digest("base64url")
    return `${encoded}.${sig}`
}

export function verifyStudentSessionToken(token: string | undefined | null): StudentSessionPayload | null {
    if (!token || !token.includes(".")) return null
    try {
        const [encoded, sig] = token.split(".")
        if (!encoded || !sig) return null
        const expected = crypto.createHmac("sha256", getStudentSessionSecret()).update(encoded).digest("base64url")
        const a = Buffer.from(sig, "utf8")
        const b = Buffer.from(expected, "utf8")
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
        const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as StudentSessionPayload
        if (!parsed.studentId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null
        return parsed
    } catch {
        return null
    }
}

function buildProfile(params: {
    profileKey: string
    source: AccessProfile["source"]
    personaRole: PersonaRole
    displayName: string
    roleTitle?: string | null
    email?: string | null
    ownerUserId?: string | null
    merchantId?: number | null
    merchantName?: string | null
    schoolId?: number | null
    schoolName?: string | null
    schoolCode?: string | null
    shopId?: number | null
    shopName?: string | null
    studentId?: number | null
    studentName?: string | null
    scopeLabel?: string | null
    customPermissions?: string[] | null
    deniedPermissions?: string[] | null
    isSimulated?: boolean
    isDelegated?: boolean
    schoolPersonaKey?: string | null
}): AccessProfile {
    const def = PERSONA_DEFINITIONS[params.personaRole] || PERSONA_DEFINITIONS.retail_customer
    const capabilities = computeEffectiveCapabilities(
        def.role,
        params.customPermissions,
        params.deniedPermissions
    )

    const computedScopeLabel =
        params.scopeLabel ||
        (params.shopName
            ? `${params.shopName}${params.schoolCode ? ` (${params.schoolCode})` : ""}`
            : params.studentName
              ? `${params.studentName}${params.schoolCode ? ` · ${params.schoolCode}` : ""}`
              : params.schoolName
                ? `${params.schoolName}${params.schoolCode ? ` (${params.schoolCode})` : ""}`
                : params.merchantName
                  ? params.merchantName
                  : def.entityScopeRule)

    return {
        profileKey: params.profileKey,
        source: params.source,
        personaRole: def.role,
        tier: def.tier,
        scopeType: def.scopeType,
        displayName: params.displayName,
        roleTitle: params.roleTitle || def.label,
        email: params.email || null,
        ownerUserId: params.ownerUserId || null,
        merchantId: params.merchantId ?? null,
        merchantName: params.merchantName || null,
        schoolId: params.schoolId ?? null,
        schoolName: params.schoolName || null,
        schoolCode: params.schoolCode || null,
        shopId: params.shopId ?? null,
        shopName: params.shopName || null,
        studentId: params.studentId ?? null,
        studentName: params.studentName || null,
        scopeLabel: computedScopeLabel,
        defaultHref: def.defaultHref,
        capabilities,
        isBankStaff: def.isBankStaff,
        isSimulated: Boolean(params.isSimulated),
        isDelegated: Boolean(params.isDelegated),
        schoolPersonaKey: params.schoolPersonaKey || null,
    }
}

/**
 * Fast server helper used by DashboardLayout and proxy-assisted guards to check
 * whether a real Supabase user holds ANY active Bank Staff role (Superadmin, Branch Ops, Teller, RO, Auditor).
 */
export async function checkUserHasBankStaffRole(userId: string, email: string | null | undefined, metadataRole?: string): Promise<boolean> {
    const meta = String(metadataRole || "").toLowerCase()
    if (meta === "admin" || meta === "superadmin" || meta === "bank_staff" || meta === "bank_teller" || meta === "bank_auditor" || meta === "bank_branch_ops") {
        return true
    }
    try {
        await ensureAccessMatrixTables()
        const res = await queryBankSuite(
            `SELECT persona_role FROM public.bs_user_role_assignments
             WHERE status = 'active' AND is_seeded = FALSE
               AND (user_id = $1 OR (email IS NOT NULL AND LOWER(email) = LOWER($2)))
             LIMIT 10`,
            [userId, email || ""]
        )
        return res.rows.some((r) => isBankStaffRole(r.persona_role as PersonaRole))
    } catch {
        return false
    }
}

/**
 * Resolves the caller's complete Unified Effective Access Context from:
 * 1. Internal system/cron secret headers
 * 2. Supabase authenticated session + ALL real DB role/business/school/shop memberships
 * 3. Standalone signed Student Kiosk cookie (bs_student_session)
 *
 * CRITICAL SECURITY INVARIANT:
 * - Non-superadmins can ONLY activate profiles they genuinely own/hold in Postgres.
 * - Superadmins can activate ANY profile in simulation mode, and ALL capability checks
 *   strictly enforce the ACTIVE profile's real capabilities (no silent isAdmin bypass!).
 */
export async function resolveEffectiveAccess(
    req?: Request | NextRequest,
    options?: { explicitProfileKey?: string | null; allowStudentSession?: boolean }
): Promise<EffectiveAccessContext | null> {
    const ipAddress = extractClientIp(req)

    // 1. Internal Server-to-Server Secret / Cron Bearer
    if (req) {
        const internalSecret = req.headers.get("x-internal-secret") || req.headers.get("x-admin-secret")
        const authHeader = req.headers.get("authorization") || ""
        const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null
        if (
            timingSafeSecretMatch(internalSecret, process.env.ADMIN_SECRET) ||
            timingSafeSecretMatch(bearerToken, process.env.CRON_SECRET) ||
            timingSafeSecretMatch(bearerToken, process.env.ADMIN_SECRET)
        ) {
            const sysProfile = buildProfile({
                profileKey: "bank_superadmin:system",
                source: "system",
                personaRole: "bank_superadmin",
                displayName: "System Administrator",
                roleTitle: "BankSuite System Automation",
                email: "system@banksuite.internal",
                ownerUserId: "system-admin",
            })
            return {
                realUserId: "system-admin",
                realEmail: "system@banksuite.internal",
                realFullName: "System Administrator",
                realRole: "admin",
                isRealSuperadmin: true,
                isRealBankStaff: true,
                isStudentSessionOnly: false,
                ipAddress,
                activeProfile: sysProfile,
                activeRole: "bank_superadmin",
                capabilities: sysProfile.capabilities,
                capabilitySet: new Set(sysProfile.capabilities),
                isSimulated: false,
                isDelegated: false,
                isEffectiveSuperadmin: true,
                isEffectiveBankStaff: true,
                effectiveOwnerUserId: "system-admin",
                effectiveSchoolId: null,
                effectiveShopId: null,
                effectiveStudentId: null,
                effectiveMerchantId: null,
                profiles: [sysProfile],
                auth: {
                    user: { id: "system-admin", email: "system@banksuite.internal", user_metadata: { role: "admin" } } as any,
                    userId: "system-admin",
                    email: "system@banksuite.internal",
                    fullName: "System Administrator",
                    role: "admin",
                    isAdmin: true,
                    ipAddress,
                },
            }
        }
    }

    const cookieStore = await cookies()

    // 2. Supabase User Session
    let user: any = null
    try {
        const supabase = await createServerSupabase()
        const { data } = await supabase.auth.getUser()
        user = data?.user || null
    } catch {
        user = null
    }

    // 3. Fallback: Standalone Kid / Student Signed Kiosk Session (no full bank account needed!)
    if (!user) {
        if (options?.allowStudentSession !== false) {
            const studentToken = cookieStore.get(STUDENT_SESSION_COOKIE)?.value
            const session = verifyStudentSessionToken(studentToken)
            if (session) {
                const stuProfile = buildProfile({
                    profileKey: `student:session:${session.studentId}`,
                    source: "student_session",
                    personaRole: "student",
                    displayName: session.fullName,
                    roleTitle: `Student Pass (${session.admissionNumber})`,
                    email: null,
                    ownerUserId: `student:${session.studentId}`,
                    schoolId: session.schoolId,
                    studentId: session.studentId,
                    studentName: session.fullName,
                    scopeLabel: `${session.fullName} · ${session.admissionNumber}`,
                })
                return {
                    realUserId: `student:${session.studentId}`,
                    realEmail: `${session.admissionNumber.toLowerCase()}@student.campus.local`,
                    realFullName: session.fullName,
                    realRole: "student",
                    isRealSuperadmin: false,
                    isRealBankStaff: false,
                    isStudentSessionOnly: true,
                    ipAddress,
                    activeProfile: stuProfile,
                    activeRole: "student",
                    capabilities: stuProfile.capabilities,
                    capabilitySet: new Set(stuProfile.capabilities),
                    isSimulated: false,
                    isDelegated: false,
                    isEffectiveSuperadmin: false,
                    isEffectiveBankStaff: false,
                    effectiveOwnerUserId: `student:${session.studentId}`,
                    effectiveSchoolId: session.schoolId,
                    effectiveShopId: null,
                    effectiveStudentId: session.studentId,
                    effectiveMerchantId: null,
                    profiles: [stuProfile],
                    auth: {
                        user: { id: `student:${session.studentId}`, email: "", user_metadata: { role: "student" } } as any,
                        userId: `student:${session.studentId}`,
                        email: `${session.admissionNumber.toLowerCase()}@student.campus.local`,
                        fullName: session.fullName,
                        role: "student",
                        isAdmin: false,
                        ipAddress,
                    },
                }
            }
        }
        return null
    }

    // Ensure required tables exist (cached booleans — zero overhead after first run)
    await Promise.all([
        ensureBankSuiteOperationalTables(),
        ensureSchoolManagerTables(),
        ensureAccessMatrixTables(),
    ])

    const realUserId = String(user.id)
    const realEmail = String(user.email || "").trim().toLowerCase()
    const realFullName = String(
        user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            realEmail.split("@")[0] ||
            "User"
    )
    const rawMetaRole = String(user.user_metadata?.role || "user").toLowerCase()
    const isMetaSuperadmin = rawMetaRole === "admin" || rawMetaRole === "superadmin"

    // Query ALL real memberships in parallel
    const [
        ownAssignmentsRes,
        allSeededAssignmentsRes,
        ownAccountsRes,
        ownMerchantRes,
        merchantTeamRes,
        allDemoTeamRes,
        ownCoopsRes,
        ownTerminalsRes,
        schoolMembershipsRes,
        ownKidsRes,
    ] = await Promise.all([
        queryBankSuite(
            `SELECT a.*, sc.name AS school_name, sc.code AS school_code, sh.name AS shop_name,
                    CONCAT(st.first_name, ' ', st.last_name) AS student_name
             FROM public.bs_user_role_assignments a
             LEFT JOIN public.bs_schools sc ON sc.id = a.school_id
             LEFT JOIN public.bs_school_shops sh ON sh.id = a.shop_id
             LEFT JOIN public.bs_school_students st ON st.id = a.student_id
             WHERE a.status = 'active'
               AND (a.user_id = $1 OR (a.email IS NOT NULL AND LOWER(a.email) = $2))
             ORDER BY a.id ASC`,
            [realUserId, realEmail]
        ),
        isMetaSuperadmin
            ? queryBankSuite(
                  `SELECT a.*, sc.name AS school_name, sc.code AS school_code, sh.name AS shop_name,
                          CONCAT(st.first_name, ' ', st.last_name) AS student_name
                   FROM public.bs_user_role_assignments a
                   LEFT JOIN public.bs_schools sc ON sc.id = a.school_id
                   LEFT JOIN public.bs_school_shops sh ON sh.id = a.shop_id
                   LEFT JOIN public.bs_school_students st ON st.id = a.student_id
                   WHERE a.status = 'active'
                   ORDER BY a.id ASC`
              )
            : Promise.resolve({ rows: [] as any[] }),
        queryBankSuite(
            `SELECT id, account_number, account_type FROM public.accounts WHERE user_id = $1 AND status = 'active' LIMIT 5`,
            [realUserId]
        ).catch(() => ({ rows: [] as any[] })),
        queryBankSuite(
            `SELECT id, business_name, user_id FROM public.merchant_profiles WHERE user_id = $1 LIMIT 1`,
            [realUserId]
        ).catch(() => ({ rows: [] as any[] })),
        queryBankSuite(
            `SELECT t.*, mp.business_name, mp.id AS resolved_merchant_id
             FROM public.banksuite_merchant_team t
             LEFT JOIN public.merchant_profiles mp ON mp.user_id = t.owner_user_id
             WHERE LOWER(t.email) = $1 AND LOWER(t.status) = 'active'
             ORDER BY t.id ASC`,
            [realEmail]
        ).catch(() => ({ rows: [] as any[] })),
        isMetaSuperadmin
            ? queryBankSuite(
                  `SELECT t.*, mp.business_name, mp.id AS resolved_merchant_id
                   FROM public.banksuite_merchant_team t
                   LEFT JOIN public.merchant_profiles mp ON mp.user_id = t.owner_user_id
                   WHERE LOWER(t.status) = 'active'
                   ORDER BY t.id ASC LIMIT 25`
              ).catch(() => ({ rows: [] as any[] }))
            : Promise.resolve({ rows: [] as any[] }),
        queryBankSuite(
            `SELECT c.id, c.name FROM public.cooperatives c
             LEFT JOIN public.customers cust ON cust.id = c.union_leader_id
             WHERE cust.supabase_id = $1 LIMIT 5`,
            [realUserId]
        ).catch(() => ({ rows: [] as any[] })),
        queryBankSuite(
            `SELECT id, serial_number FROM public.agency_terminals WHERE user_id = $1 AND status IN ('active','assigned') LIMIT 5`,
            [realUserId]
        ).catch(() => ({ rows: [] as any[] })),
        isMetaSuperadmin
            ? queryBankSuite(
                  `SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                          sh.name AS shop_name,
                          CONCAT(st.first_name, ' ', st.last_name) AS student_name,
                          st.parent_user_id AS student_parent_user_id
                   FROM public.bs_school_memberships m
                   LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
                   LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
                   LEFT JOIN public.bs_school_students st ON st.id = m.student_id
                   WHERE m.status = 'active'
                   ORDER BY m.id ASC`
              )
            : queryBankSuite(
                  `SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                          sh.name AS shop_name,
                          CONCAT(st.first_name, ' ', st.last_name) AS student_name,
                          st.parent_user_id AS student_parent_user_id
                   FROM public.bs_school_memberships m
                   LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
                   LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
                   LEFT JOIN public.bs_school_students st ON st.id = m.student_id
                   WHERE m.status = 'active'
                     AND (
                         m.user_id = $1
                         OR (m.email IS NOT NULL AND LOWER(m.email) = $2)
                         OR (m.student_id IS NOT NULL AND st.parent_user_id = $1)
                     )
                   ORDER BY m.id ASC`,
                  [realUserId, realEmail]
              ),
        queryBankSuite(
            `SELECT s.id, s.first_name, s.last_name, s.school_id, sc.name AS school_name, sc.code AS school_code
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             WHERE s.parent_user_id = $1 AND s.status = 'active'`,
            [realUserId]
        ).catch(() => ({ rows: [] as any[] })),
    ])

    const isRealSuperadmin =
        isMetaSuperadmin ||
        ownAssignmentsRes.rows.some((r) => r.persona_role === "bank_superadmin")

    const profileMap = new Map<string, AccessProfile>()
    const addProfile = (p: AccessProfile) => {
        if (!profileMap.has(p.profileKey)) {
            profileMap.set(p.profileKey, p)
        }
    }

    // A. Primary Bank Superadmin profile if user is real superadmin
    if (isRealSuperadmin) {
        addProfile(
            buildProfile({
                profileKey: "bank_superadmin:self",
                source: "bank_assignment",
                personaRole: "bank_superadmin",
                displayName: realFullName,
                roleTitle: "Bank Superadmin (Global HQ)",
                email: realEmail,
                ownerUserId: realUserId,
                scopeLabel: "Global HQ · Full Institutional Authority",
                isSimulated: false,
            })
        )
    }

    // B. Explicit DB Role Assignments owned by this user
    for (const row of ownAssignmentsRes.rows) {
        const role = (row.persona_role in PERSONA_DEFINITIONS
            ? row.persona_role
            : "retail_customer") as PersonaRole
        addProfile(
            buildProfile({
                profileKey: row.profile_key,
                source: "bank_assignment",
                personaRole: role,
                displayName: row.display_name || realFullName,
                roleTitle: row.role_title || undefined,
                email: row.email || realEmail,
                ownerUserId: row.owner_user_id || row.user_id || realUserId,
                schoolId: row.school_id ? Number(row.school_id) : null,
                schoolName: row.school_name || null,
                schoolCode: row.school_code || null,
                shopId: row.shop_id ? Number(row.shop_id) : null,
                shopName: row.shop_name || null,
                studentId: row.student_id ? Number(row.student_id) : null,
                studentName: row.student_name || null,
                scopeLabel: row.scope_label || undefined,
                customPermissions: Array.isArray(row.custom_permissions) ? row.custom_permissions : [],
                deniedPermissions: Array.isArray(row.denied_permissions) ? row.denied_permissions : [],
                isSimulated: false,
                isDelegated: Boolean(row.owner_user_id && row.owner_user_id !== realUserId),
            })
        )
    }

    // C. Real Registered Business Owner profile (merchant_profiles)
    if (ownMerchantRes.rows[0]) {
        const mp = ownMerchantRes.rows[0]
        addProfile(
            buildProfile({
                profileKey: `business_admin:owner:${mp.id}`,
                source: "business_owner",
                personaRole: "business_admin",
                displayName: realFullName,
                roleTitle: `Business Admin · ${mp.business_name}`,
                email: realEmail,
                ownerUserId: realUserId,
                merchantId: Number(mp.id),
                merchantName: mp.business_name,
                scopeLabel: `${mp.business_name} (Owner)`,
                isSimulated: false,
            })
        )
    }

    // D. REAL Delegated Business Staff Profiles (from public.banksuite_merchant_team!)
    for (const team of merchantTeamRes.rows) {
        const mappedRole = normalizeBusinessTeamRole(team.role)
        const bizName = team.business_name || "Registered Business Suite"
        addProfile(
            buildProfile({
                profileKey: `business_team:${team.id}`,
                source: "business_team",
                personaRole: mappedRole,
                displayName: team.full_name || realFullName,
                roleTitle: `${PERSONA_DEFINITIONS[mappedRole].shortLabel} · ${bizName}`,
                email: team.email || realEmail,
                ownerUserId: String(team.owner_user_id),
                merchantId: team.resolved_merchant_id ? Number(team.resolved_merchant_id) : team.merchant_id ? Number(team.merchant_id) : null,
                merchantName: bizName,
                scopeLabel: `${bizName} (Delegated ${team.role})`,
                isSimulated: false,
                isDelegated: String(team.owner_user_id) !== realUserId,
            })
        )
    }

    // E. Own Retail / Parent / Coop / Agency Profiles
    if (ownKidsRes.rows.length > 0) {
        addProfile(
            buildProfile({
                profileKey: `parent:self:${realUserId}`,
                source: "parent_self",
                personaRole: "parent",
                displayName: realFullName,
                roleTitle: `Parent / Guardian (${ownKidsRes.rows.length} child${ownKidsRes.rows.length === 1 ? "" : "ren"})`,
                email: realEmail,
                ownerUserId: realUserId,
                schoolId: Number(ownKidsRes.rows[0].school_id),
                schoolName: ownKidsRes.rows[0].school_name,
                schoolCode: ownKidsRes.rows[0].school_code,
                scopeLabel: `${realFullName} · Family Main & Pocket Accounts`,
                isSimulated: false,
            })
        )
    }

    if (ownCoopsRes.rows.length > 0) {
        addProfile(
            buildProfile({
                profileKey: `coop_admin:self:${realUserId}`,
                source: "coop_self",
                personaRole: "coop_admin",
                displayName: realFullName,
                roleTitle: `Cooperative Leader · ${ownCoopsRes.rows[0].name}`,
                email: realEmail,
                ownerUserId: realUserId,
                scopeLabel: ownCoopsRes.rows[0].name,
                isSimulated: false,
            })
        )
    }

    if (ownTerminalsRes.rows.length > 0) {
        addProfile(
            buildProfile({
                profileKey: `agency_agent:self:${realUserId}`,
                source: "agency_self",
                personaRole: "agency_agent",
                displayName: realFullName,
                roleTitle: `POS Agent (${ownTerminalsRes.rows.length} terminal${ownTerminalsRes.rows.length === 1 ? "" : "s"})`,
                email: realEmail,
                ownerUserId: realUserId,
                scopeLabel: `POS Terminal ${ownTerminalsRes.rows[0].serial_number}`,
                isSimulated: false,
            })
        )
    }

    // Always include Retail Account Holder for authenticated bank customers (or anyone with accounts or no other profile)
    if (ownAccountsRes.rows.length > 0 || (!isRealSuperadmin && profileMap.size === 0)) {
        addProfile(
            buildProfile({
                profileKey: `retail_customer:self:${realUserId}`,
                source: "retail_self",
                personaRole: "retail_customer",
                displayName: realFullName,
                roleTitle: "Personal Account Holder",
                email: realEmail,
                ownerUserId: realUserId,
                scopeLabel: ownAccountsRes.rows[0]?.account_number
                    ? `Personal NUBAN ${ownAccountsRes.rows[0].account_number}`
                    : `${realFullName} · Personal Banking`,
                isSimulated: false,
            })
        )
    }

    // F. School & Campus Memberships (real for user, plus sandbox/simulated for Superadmin)
    for (const m of schoolMembershipsRes.rows) {
        const role = normalizeSchoolOfficeRole(m.office_role)
        // Skip duplicating bank_superadmin if already added
        if (role === "bank_superadmin" && isRealSuperadmin) continue
        const belongsToRealUser =
            String(m.user_id || "") === realUserId ||
            (m.email && String(m.email).toLowerCase() === realEmail) ||
            (m.student_id && String(m.student_parent_user_id || "") === realUserId)
        const isSim = isRealSuperadmin && !belongsToRealUser
        const effectiveOwner =
            role === "parent"
                ? m.user_id || realUserId
                : role === "student"
                  ? m.student_parent_user_id || m.user_id || realUserId
                  : m.user_id || realUserId

        addProfile(
            buildProfile({
                profileKey: `school:${m.persona_key}`,
                source: "school_membership",
                personaRole: role,
                displayName: m.display_name,
                roleTitle: m.office_title || PERSONA_DEFINITIONS[role].label,
                email: m.email || null,
                ownerUserId: effectiveOwner,
                schoolId: m.school_id ? Number(m.school_id) : null,
                schoolName: m.school_name || null,
                schoolCode: m.school_code || null,
                shopId: m.shop_id ? Number(m.shop_id) : null,
                shopName: m.shop_name || null,
                studentId: m.student_id ? Number(m.student_id) : null,
                studentName: m.student_name || null,
                isSimulated: isSim,
                isDelegated: !belongsToRealUser && !isSim,
                schoolPersonaKey: m.persona_key,
            })
        )
    }

    // G. For Superadmins: append all other seeded/live Role Assignments & Merchant Team roles for full 21-persona Live Enforced Testing!
    if (isRealSuperadmin) {
        for (const row of allSeededAssignmentsRes.rows) {
            if (profileMap.has(row.profile_key)) continue
            const role = (row.persona_role in PERSONA_DEFINITIONS
                ? row.persona_role
                : "retail_customer") as PersonaRole
            if (role === "bank_superadmin") continue
            const belongsToMe = String(row.user_id || "") === realUserId || (row.email && String(row.email).toLowerCase() === realEmail)
            addProfile(
                buildProfile({
                    profileKey: row.profile_key,
                    source: "bank_assignment",
                    personaRole: role,
                    displayName: row.display_name,
                    roleTitle: row.role_title || undefined,
                    email: row.email || null,
                    ownerUserId: row.owner_user_id || row.user_id || realUserId,
                    schoolId: row.school_id ? Number(row.school_id) : null,
                    schoolName: row.school_name || null,
                    schoolCode: row.school_code || null,
                    shopId: row.shop_id ? Number(row.shop_id) : null,
                    shopName: row.shop_name || null,
                    studentId: row.student_id ? Number(row.student_id) : null,
                    studentName: row.student_name || null,
                    scopeLabel: row.scope_label || undefined,
                    customPermissions: Array.isArray(row.custom_permissions) ? row.custom_permissions : [],
                    deniedPermissions: Array.isArray(row.denied_permissions) ? row.denied_permissions : [],
                    isSimulated: !belongsToMe,
                    isDelegated: Boolean(row.owner_user_id && row.owner_user_id !== realUserId),
                })
            )
        }

        for (const team of allDemoTeamRes.rows) {
            const key = `business_team:${team.id}`
            if (profileMap.has(key)) continue
            const mappedRole = normalizeBusinessTeamRole(team.role)
            const bizName = team.business_name || "Registered Business Suite"
            addProfile(
                buildProfile({
                    profileKey: key,
                    source: "business_team",
                    personaRole: mappedRole,
                    displayName: team.full_name || team.email,
                    roleTitle: `${PERSONA_DEFINITIONS[mappedRole].shortLabel} · ${bizName}`,
                    email: team.email,
                    ownerUserId: String(team.owner_user_id),
                    merchantId: team.resolved_merchant_id ? Number(team.resolved_merchant_id) : team.merchant_id ? Number(team.merchant_id) : null,
                    merchantName: bizName,
                    scopeLabel: `${bizName} (${team.role})`,
                    isSimulated: true,
                    isDelegated: true,
                })
            )
        }
    }

    // Sort profiles cleanly by canonical tier & persona order (real profiles before simulated within same role)
    const profiles = Array.from(profileMap.values()).sort((a, b) => {
        if (a.isSimulated !== b.isSimulated) return a.isSimulated ? 1 : -1
        const ia = PERSONA_ORDER.indexOf(a.personaRole)
        const ib = PERSONA_ORDER.indexOf(b.personaRole)
        if (ia !== ib) return ia - ib
        return a.displayName.localeCompare(b.displayName)
    })

    // Resolve Active Profile from explicit override, unified cookie, or legacy school persona cookie
    const requestedKey =
        options?.explicitProfileKey ||
        cookieStore.get(ACTIVE_ACCESS_PROFILE_COOKIE)?.value ||
        null
    const legacySchoolKey = cookieStore.get(LEGACY_SCHOOL_PERSONA_COOKIE)?.value || null

    let activeProfile: AccessProfile | undefined
    if (requestedKey) {
        activeProfile =
            profiles.find((p) => p.profileKey === requestedKey) ||
            profiles.find((p) => p.schoolPersonaKey === requestedKey)
    }
    if (!activeProfile && legacySchoolKey) {
        activeProfile = profiles.find(
            (p) => p.schoolPersonaKey === legacySchoolKey || p.profileKey === `school:${legacySchoolKey}`
        )
    }
    if (!activeProfile) {
        activeProfile = profiles[0]
    }
    if (!activeProfile) {
        activeProfile = buildProfile({
            profileKey: `retail_customer:self:${realUserId}`,
            source: "retail_self",
            personaRole: "retail_customer",
            displayName: realFullName,
            email: realEmail,
            ownerUserId: realUserId,
        })
        profiles.push(activeProfile)
    }

    const isRealBankStaff =
        isRealSuperadmin || profiles.some((p) => !p.isSimulated && p.isBankStaff)
    const isEffectiveSuperadmin = activeProfile.personaRole === "bank_superadmin"
    const isEffectiveBankStaff = activeProfile.isBankStaff
    const capabilitySet = new Set<CapabilityKey>(activeProfile.capabilities)

    return {
        realUserId,
        realEmail,
        realFullName,
        realRole: rawMetaRole,
        isRealSuperadmin,
        isRealBankStaff,
        isStudentSessionOnly: false,
        ipAddress,
        activeProfile,
        activeRole: activeProfile.personaRole,
        capabilities: activeProfile.capabilities,
        capabilitySet,
        isSimulated: activeProfile.isSimulated,
        isDelegated: activeProfile.isDelegated,
        isEffectiveSuperadmin,
        isEffectiveBankStaff,
        effectiveOwnerUserId: activeProfile.ownerUserId || realUserId,
        effectiveSchoolId: activeProfile.schoolId,
        effectiveShopId: activeProfile.shopId,
        effectiveStudentId: activeProfile.studentId,
        effectiveMerchantId: activeProfile.merchantId,
        profiles,
        auth: {
            user,
            userId: realUserId,
            email: realEmail,
            fullName: realFullName,
            role: activeProfile.personaRole,
            // IMPORTANT: isAdmin now reflects the EFFECTIVE active bank superadmin/staff state, NOT silent bypass!
            isAdmin: isEffectiveSuperadmin,
            ipAddress,
        },
    }
}

export function hasCapability(ctx: EffectiveAccessContext, cap: CapabilityKey): boolean {
    return ctx.capabilitySet.has(cap)
}

function buildCapabilityDeniedResponse(
    ctx: EffectiveAccessContext,
    required: CapabilityKey | CapabilityKey[],
    customReason?: string
): NextResponse {
    const reqList = Array.isArray(required) ? required : [required]
    const labels = reqList.map(
        (k) => CAPABILITY_CATALOG.find((c) => c.key === k)?.label || k
    )
    const roleMeta = PERSONA_DEFINITIONS[ctx.activeRole]

    // Fire-and-forget audit log for denied access attempt (real banking compliance trail)
    writeBankAuditLog({
        actorId: ctx.realUserId,
        actorEmail: ctx.realEmail,
        actorRole: ctx.activeRole,
        action: "access.capability.denied",
        entityType: "access_policy",
        entityId: reqList.join(","),
        status: "rejected",
        ipAddress: ctx.ipAddress,
        metadata: {
            requiredCapabilities: reqList,
            activeProfileKey: ctx.activeProfile.profileKey,
            activeProfileName: ctx.activeProfile.displayName,
            isSimulated: ctx.isSimulated,
            reason: customReason || null,
        },
    }).catch(() => {})

    return NextResponse.json(
        {
            error:
                customReason ||
                `Access Denied (${roleMeta?.label || ctx.activeRole}): Your active role does not include "${labels.join(" or ")}".`,
            code: "CAPABILITY_DENIED",
            requiredCapabilities: reqList,
            activeRole: ctx.activeRole,
            activeRoleLabel: roleMeta?.label || ctx.activeRole,
            activeProfileKey: ctx.activeProfile.profileKey,
            activeProfileName: ctx.activeProfile.displayName,
            isSimulated: ctx.isSimulated,
        },
        { status: 403 }
    )
}

/**
 * Primary Server-Side Enforcement Guard for ALL BankSuite APIs.
 * Enforces authentication + exact CapabilityKey of the ACTIVE persona (zero silent isAdmin bypass!).
 */
export async function requireCapability(
    req: Request | NextRequest,
    capability: CapabilityKey | CapabilityKey[],
    options?: { allowStudentSession?: boolean; customDenialMessage?: string }
): Promise<EffectiveAccessContext | NextResponse> {
    const ctx = await resolveEffectiveAccess(req, {
        allowStudentSession: options?.allowStudentSession,
    })
    if (!ctx) {
        return NextResponse.json(
            { error: "Unauthorized. Active authenticated session required.", code: "UNAUTHENTICATED" },
            { status: 401 }
        )
    }

    const reqList = Array.isArray(capability) ? capability : [capability]
    const allowed = reqList.some((cap) => ctx.capabilitySet.has(cap))
    if (!allowed) {
        return buildCapabilityDeniedResponse(ctx, reqList, options?.customDenialMessage)
    }

    return ctx
}

/**
 * Enforces that a school-scoped persona (Principal, Bursar, Registrar, Welfare)
 * can ONLY operate on their assigned schoolId.
 */
export function assertSchoolEntityScope(
    ctx: EffectiveAccessContext,
    targetSchoolId: number | null | undefined
): NextResponse | null {
    if (ctx.isEffectiveBankStaff) return null
    if (!ctx.effectiveSchoolId) return null
    if (targetSchoolId && Number(targetSchoolId) !== Number(ctx.effectiveSchoolId)) {
        return NextResponse.json(
            {
                error: `Scope Denied: ${ctx.activeProfile.roleTitle} is strictly locked to ${ctx.activeProfile.schoolName || `School #${ctx.effectiveSchoolId}`}.`,
                code: "ENTITY_SCOPE_DENIED",
                activeRole: ctx.activeRole,
            },
            { status: 403 }
        )
    }
    return null
}

/**
 * Enforces that a shop-scoped persona (Shop Owner, Shop Cashier)
 * can ONLY operate on their assigned shopId.
 */
export function assertShopEntityScope(
    ctx: EffectiveAccessContext,
    targetShopId: number | null | undefined
): NextResponse | null {
    if (ctx.isEffectiveBankStaff) return null
    if (ctx.activeRole === "school_principal" && ctx.effectiveSchoolId) {
        return null // Principal shop ownership verified by schoolId check in route
    }
    if (ctx.effectiveShopId && targetShopId && Number(targetShopId) !== Number(ctx.effectiveShopId)) {
        return NextResponse.json(
            {
                error: `Scope Denied: ${ctx.activeProfile.roleTitle} is strictly locked to ${ctx.activeProfile.shopName || `Shop #${ctx.effectiveShopId}`}.`,
                code: "ENTITY_SCOPE_DENIED",
                activeRole: ctx.activeRole,
            },
            { status: 403 }
        )
    }
    return null
}

/**
 * Enforces that a student-scoped persona can ONLY operate on their own studentId.
 */
export function assertStudentEntityScope(
    ctx: EffectiveAccessContext,
    targetStudentId: number | null | undefined
): NextResponse | null {
    if (ctx.activeRole === "student" && ctx.effectiveStudentId && targetStudentId) {
        if (Number(targetStudentId) !== Number(ctx.effectiveStudentId)) {
            return NextResponse.json(
                {
                    error: "Scope Denied: Students can only access their own Pocket Pass.",
                    code: "ENTITY_SCOPE_DENIED",
                    activeRole: ctx.activeRole,
                },
                { status: 403 }
            )
        }
    }
    return null
}
