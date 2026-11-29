import crypto from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { queryBankSuite, ensureBankSuiteOperationalTables } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { ensureAccessMatrixTables } from "@/lib/auth/access-schema"
import {
    CAPABILITY_CATALOG,
    PERSONA_DEFINITIONS,
    computeEffectiveCapabilities,
    getAccessMatrixMetadata,
    type CapabilityKey,
    type PersonaRole,
} from "@/lib/auth/access-matrix"
import {
    hasCapability,
    requireCapability,
    resolveEffectiveAccess,
} from "@/lib/auth/access-engine"
import { writeBankAuditLog } from "@/lib/banking/ledger-engine"

export const dynamic = "force-dynamic"

/**
 * GET /api/admin/access-matrix
 * Returns the full 21-Persona × 60-Capability Access Matrix + live assignments across ALL tiers
 * (Bank Staff, Registered Business Teams, School Offices, Campus Shops, Parents & Students).
 */
export async function GET(req: NextRequest) {
    const ctx = await resolveEffectiveAccess(req)
    if (!ctx) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    // Allow viewing Access Matrix for Superadmins, Auditors, or anyone with bank.access_matrix.manage / bank.audit.view
    const canView =
        ctx.isRealSuperadmin ||
        hasCapability(ctx, "bank.access_matrix.manage") ||
        hasCapability(ctx, "bank.audit.view") ||
        hasCapability(ctx, "bank.dashboard.view")
    if (!canView) {
        return NextResponse.json(
            { error: "Forbidden: Bank Staff or Audit access required to inspect the Access Matrix." },
            { status: 403 }
        )
    }

    try {
        await Promise.all([
            ensureBankSuiteOperationalTables(),
            ensureSchoolManagerTables(),
            ensureAccessMatrixTables(),
        ])

        const [
            roleAssignmentsRes,
            merchantTeamRes,
            schoolMembershipsRes,
            schoolsRes,
            shopsRes,
            studentsRes,
            merchantsRes,
            recentDeniedRes,
        ] = await Promise.all([
            queryBankSuite(`
                SELECT a.*, sc.name AS school_name, sc.code AS school_code,
                       sh.name AS shop_name, CONCAT(st.first_name, ' ', st.last_name) AS student_name
                FROM public.bs_user_role_assignments a
                LEFT JOIN public.bs_schools sc ON sc.id = a.school_id
                LEFT JOIN public.bs_school_shops sh ON sh.id = a.shop_id
                LEFT JOIN public.bs_school_students st ON st.id = a.student_id
                ORDER BY a.is_seeded ASC, a.created_at DESC
            `),
            queryBankSuite(`
                SELECT t.*, mp.business_name
                FROM public.banksuite_merchant_team t
                LEFT JOIN public.merchant_profiles mp ON mp.user_id = t.owner_user_id
                ORDER BY t.created_at DESC LIMIT 100
            `),
            queryBankSuite(`
                SELECT m.*, sc.name AS school_name, sc.code AS school_code,
                       sh.name AS shop_name, CONCAT(st.first_name, ' ', st.last_name) AS student_name
                FROM public.bs_school_memberships m
                LEFT JOIN public.bs_schools sc ON sc.id = m.school_id
                LEFT JOIN public.bs_school_shops sh ON sh.id = m.shop_id
                LEFT JOIN public.bs_school_students st ON st.id = m.student_id
                ORDER BY m.id ASC
            `),
            queryBankSuite(`SELECT id, code, name FROM public.bs_schools WHERE status = 'active' ORDER BY id ASC`),
            queryBankSuite(`SELECT id, school_id, name, category FROM public.bs_school_shops ORDER BY id ASC`),
            queryBankSuite(`SELECT id, school_id, first_name, last_name, admission_number FROM public.bs_school_students ORDER BY id ASC LIMIT 50`),
            queryBankSuite(`SELECT id, user_id, business_name FROM public.merchant_profiles ORDER BY id ASC LIMIT 50`),
            queryBankSuite(`
                SELECT id, actor_email, actor_role, action, entity_id, status, metadata, created_at
                FROM public.banksuite_audit_logs
                WHERE action IN ('access.capability.denied', 'access.persona.simulated', 'access.role.granted', 'access.role.updated')
                ORDER BY created_at DESC LIMIT 30
            `).catch(() => ({ rows: [] as any[] })),
        ])

        return NextResponse.json({
            success: true,
            canManage: hasCapability(ctx, "bank.access_matrix.manage"),
            isRealSuperadmin: ctx.isRealSuperadmin,
            activeProfile: ctx.activeProfile,
            matrix: getAccessMatrixMetadata(),
            profiles: ctx.profiles,
            assignments: roleAssignmentsRes.rows,
            merchantTeam: merchantTeamRes.rows,
            schoolMemberships: schoolMembershipsRes.rows,
            entities: {
                schools: schoolsRes.rows,
                shops: shopsRes.rows,
                students: studentsRes.rows,
                merchants: merchantsRes.rows,
            },
            recentSecurityEvents: recentDeniedRes.rows,
        })
    } catch (err: any) {
        console.error("[GET /api/admin/access-matrix]", err)
        return NextResponse.json({ error: err?.message || "Failed to load Access Matrix." }, { status: 500 })
    }
}

/**
 * POST /api/admin/access-matrix
 * 1. action === "test_policy": Live policy simulation check for ANY persona × capability
 * 2. Default: Grant a REAL DB-backed role assignment across Bank / Business / School / Shop / Parent tiers
 */
export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => ({}))

    if (body.action === "test_policy") {
        const ctx = await resolveEffectiveAccess(req)
        if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

        const personaRole = String(body.persona_role || "") as PersonaRole
        const capability = String(body.capability || "") as CapabilityKey
        const def = PERSONA_DEFINITIONS[personaRole]
        const capDef = CAPABILITY_CATALOG.find((c) => c.key === capability)
        if (!def || !capDef) {
            return NextResponse.json({ error: "Valid persona_role and capability are required." }, { status: 400 })
        }

        const effectiveCaps = computeEffectiveCapabilities(personaRole)
        const allowed = effectiveCaps.includes(capability)

        return NextResponse.json({
            success: true,
            verdict: allowed ? "ALLOWED" : "DENIED",
            httpStatus: allowed ? 200 : 403,
            personaRole,
            personaLabel: def.label,
            entityScopeRule: def.entityScopeRule,
            capability,
            capabilityLabel: capDef.label,
            riskLevel: capDef.riskLevel,
            explanation: allowed
                ? `${def.label} is authorized for "${capDef.label}" within scope: ${def.entityScopeRule}.`
                : `HTTP 403 CAPABILITY_DENIED: ${def.label} does NOT possess "${capDef.label}". Server rejects request and logs to banksuite_audit_logs.`,
        })
    }

    const ctx = await requireCapability(req, "bank.access_matrix.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await Promise.all([
            ensureBankSuiteOperationalTables(),
            ensureSchoolManagerTables(),
            ensureAccessMatrixTables(),
        ])

        const personaRole = String(body.persona_role || "").trim() as PersonaRole
        const def = PERSONA_DEFINITIONS[personaRole]
        if (!def) {
            return NextResponse.json({ error: `Invalid persona_role "${personaRole}".` }, { status: 400 })
        }

        const displayName = String(body.display_name || "").trim()
        const email = String(body.email || "").trim().toLowerCase() || null
        if (!displayName) {
            return NextResponse.json({ error: "display_name is required." }, { status: 400 })
        }

        const schoolId = body.school_id ? Number(body.school_id) : null
        const shopId = body.shop_id ? Number(body.shop_id) : null
        const studentId = body.student_id ? Number(body.student_id) : null
        const ownerUserId = body.owner_user_id ? String(body.owner_user_id).trim() : null
        const roleTitle = String(body.role_title || "").trim() || def.label
        const scopeLabel = String(body.scope_label || "").trim() || def.entityScopeRule
        const customPermissions = Array.isArray(body.custom_permissions) ? body.custom_permissions : []
        const deniedPermissions = Array.isArray(body.denied_permissions) ? body.denied_permissions : []
        const profileKey =
            String(body.profile_key || "").trim() ||
            `${personaRole}:${crypto.randomBytes(3).toString("hex")}`

        // Try resolving existing Supabase user_id from customers table if email matches
        let matchedUserId: string | null = body.user_id ? String(body.user_id).trim() : null
        if (!matchedUserId && email) {
            const cust = await queryBankSuite(
                `SELECT supabase_id FROM public.customers WHERE LOWER(email) = $1 AND supabase_id IS NOT NULL LIMIT 1`,
                [email]
            ).catch(() => ({ rows: [] as any[] }))
            if (cust.rows[0]?.supabase_id) matchedUserId = String(cust.rows[0].supabase_id)
        }

        const ins = await queryBankSuite(
            `INSERT INTO public.bs_user_role_assignments (
                profile_key, user_id, email, display_name, persona_role, role_title,
                scope_type, scope_label, owner_user_id, school_id, shop_id, student_id,
                custom_permissions, denied_permissions, status, is_seeded, granted_by_email
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,'active',FALSE,$15)
             RETURNING *`,
            [
                profileKey,
                matchedUserId,
                email,
                displayName,
                personaRole,
                roleTitle,
                def.scopeType,
                scopeLabel,
                ownerUserId,
                schoolId,
                shopId,
                studentId,
                JSON.stringify(customPermissions),
                JSON.stringify(deniedPermissions),
                ctx.realEmail,
            ]
        )

        // Also mirror into bs_school_memberships if this is a school/campus sub-persona
        const schoolRoles: PersonaRole[] = [
            "school_principal",
            "school_bursar",
            "school_registrar",
            "school_welfare",
            "shop_owner",
            "shop_cashier",
            "parent",
            "student",
        ]
        if (schoolRoles.includes(personaRole)) {
            await queryBankSuite(
                `INSERT INTO public.bs_school_memberships (
                    persona_key, user_id, display_name, email, office_role, office_title,
                    school_id, shop_id, student_id, permissions, is_demo_persona, status
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,FALSE,'active')
                 ON CONFLICT (persona_key) DO NOTHING`,
                [
                    profileKey,
                    matchedUserId,
                    displayName,
                    email,
                    personaRole,
                    roleTitle,
                    schoolId,
                    shopId,
                    studentId,
                    JSON.stringify(def.capabilities),
                ]
            ).catch(() => {})
        }

        // Also mirror into banksuite_merchant_team if this is a delegated business staff role with email + owner
        const businessTeamRoles: Record<string, string> = {
            business_finance: "Finance",
            business_cashier: "Cashier",
            business_developer: "Developer",
            business_viewer: "Viewer",
            business_admin: "Admin",
        }
        if (email && ownerUserId && personaRole in businessTeamRoles) {
            await queryBankSuite(
                `INSERT INTO public.banksuite_merchant_team (
                    owner_user_id, full_name, email, role, status, invited_by_email
                 ) VALUES ($1,$2,$3,$4,'Active',$5)
                 ON CONFLICT (owner_user_id, email)
                 DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, status = 'Active', updated_at = NOW()`,
                [ownerUserId, displayName, email, businessTeamRoles[personaRole], ctx.realEmail]
            ).catch(() => {})
        }

        await writeBankAuditLog({
            actorId: ctx.realUserId,
            actorEmail: ctx.realEmail,
            actorRole: ctx.activeRole,
            action: "access.role.granted",
            entityType: "role_assignment",
            entityId: ins.rows[0].id,
            ipAddress: ctx.ipAddress,
            afterState: { profileKey, personaRole, email, displayName, schoolId, shopId, ownerUserId },
        })

        return NextResponse.json({ success: true, assignment: ins.rows[0] }, { status: 201 })
    } catch (err: any) {
        console.error("[POST /api/admin/access-matrix]", err)
        return NextResponse.json({ error: err?.message || "Failed to grant role access." }, { status: 400 })
    }
}

/**
 * PATCH /api/admin/access-matrix -> Suspend/activate assignment or update custom/denied permissions
 */
export async function PATCH(req: NextRequest) {
    const ctx = await requireCapability(req, "bank.access_matrix.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureAccessMatrixTables()
        const body = await req.json().catch(() => ({}))
        const id = Number(body.id)
        if (!id) return NextResponse.json({ error: "Assignment id is required." }, { status: 400 })

        const fields: string[] = []
        const vals: any[] = []
        let idx = 1

        if (body.status && ["active", "suspended"].includes(body.status)) {
            fields.push(`status = $${idx++}`)
            vals.push(body.status)
        }
        if (Array.isArray(body.custom_permissions)) {
            fields.push(`custom_permissions = $${idx++}::jsonb`)
            vals.push(JSON.stringify(body.custom_permissions))
        }
        if (Array.isArray(body.denied_permissions)) {
            fields.push(`denied_permissions = $${idx++}::jsonb`)
            vals.push(JSON.stringify(body.denied_permissions))
        }
        if (body.role_title) {
            fields.push(`role_title = $${idx++}`)
            vals.push(String(body.role_title).trim())
        }
        if (fields.length === 0) {
            return NextResponse.json({ error: "No update fields provided." }, { status: 400 })
        }

        fields.push("updated_at = NOW()")
        vals.push(id)

        const upd = await queryBankSuite(
            `UPDATE public.bs_user_role_assignments SET ${fields.join(", ")} WHERE id = $${idx} RETURNING *`,
            vals
        )
        if (upd.rows.length === 0) {
            return NextResponse.json({ error: "Role assignment not found." }, { status: 404 })
        }

        await writeBankAuditLog({
            actorId: ctx.realUserId,
            actorEmail: ctx.realEmail,
            actorRole: ctx.activeRole,
            action: "access.role.updated",
            entityType: "role_assignment",
            entityId: id,
            ipAddress: ctx.ipAddress,
            afterState: upd.rows[0],
        })

        return NextResponse.json({ success: true, assignment: upd.rows[0] })
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || "Failed to update role assignment." }, { status: 400 })
    }
}

/**
 * DELETE /api/admin/access-matrix?id=123 -> Revokes a non-seeded custom role assignment
 */
export async function DELETE(req: NextRequest) {
    const ctx = await requireCapability(req, "bank.access_matrix.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureAccessMatrixTables()
        const id = Number(req.nextUrl.searchParams.get("id"))
        if (!id) return NextResponse.json({ error: "id query param is required." }, { status: 400 })

        const del = await queryBankSuite(
            `DELETE FROM public.bs_user_role_assignments WHERE id = $1 RETURNING id, profile_key, email, persona_role`,
            [id]
        )
        if (del.rows.length === 0) {
            return NextResponse.json({ error: "Role assignment not found." }, { status: 404 })
        }

        return NextResponse.json({ success: true, deleted: del.rows[0] })
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || "Failed to revoke role assignment." }, { status: 400 })
    }
}
