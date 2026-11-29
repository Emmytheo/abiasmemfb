import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { registerCampusShop } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

/**
 * GET /api/schools/shops -> Returns active campus shops + quick-tap demo student cards for Campus POS terminal.
 * Strictly scopes returned shops to effectiveShopId (for Shop Owner/Cashier) or effectiveSchoolId (for School Office)!
 */
export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, [
        "shop.pos.identify",
        "shop.portal.view",
        "school.office.view",
        "school.console.view",
    ])
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureSchoolManagerTables()
        const isLockedToShop = !ctx.isEffectiveBankStaff && Boolean(ctx.effectiveShopId)
        const isLockedToSchool = !ctx.isEffectiveBankStaff && !isLockedToShop && Boolean(ctx.effectiveSchoolId)

        const [shopsRes, schoolsRes, demoTagsRes, recentPosRes] = await Promise.all([
            isLockedToShop
                ? queryBankSuite(
                      `SELECT sh.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                              COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
                       FROM public.bs_school_shops sh
                       JOIN public.bs_schools sc ON sc.id = sh.school_id
                       LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
                       WHERE sh.id = $1`,
                      [ctx.effectiveShopId]
                  )
                : isLockedToSchool
                  ? queryBankSuite(
                        `SELECT sh.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                                COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
                         FROM public.bs_school_shops sh
                         JOIN public.bs_schools sc ON sc.id = sh.school_id
                         LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
                         WHERE sh.school_id = $1
                         ORDER BY sh.id ASC`,
                        [ctx.effectiveSchoolId]
                    )
                  : queryBankSuite(`
                        SELECT sh.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                               COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
                        FROM public.bs_school_shops sh
                        JOIN public.bs_schools sc ON sc.id = sh.school_id
                        LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
                        ORDER BY sh.school_id ASC, sh.id ASC
                    `),
            queryBankSuite(`SELECT id, code, name, logo_accent FROM public.bs_schools WHERE status = 'active' ORDER BY id ASC`),
            queryBankSuite(`
                SELECT c.id AS credential_id, c.credential_type, c.tag_uid, c.card_serial, c.signed_qr_token,
                       c.status AS credential_status, c.display_label,
                       s.id AS student_id, s.school_id, s.first_name, s.last_name, s.admission_number,
                       s.class_grade, s.avatar_color, s.is_frozen, s.allowed_categories,
                       s.daily_spend_limit_kobo, s.pin_required_above_kobo,
                       COALESCE(a.balance, s.pocket_balance_kobo)::bigint AS balance_kobo,
                       sc.name AS school_name, sc.code AS school_code
                FROM public.bs_student_credentials c
                JOIN public.bs_school_students s ON s.id = c.student_id
                JOIN public.bs_schools sc ON sc.id = s.school_id
                LEFT JOIN public.accounts a ON a.id = s.pocket_account_id
                WHERE c.status IN ('active', 'frozen')
                ORDER BY s.id ASC, c.id ASC
                LIMIT 24
            `),
            isLockedToShop
                ? queryBankSuite(
                      `SELECT t.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number,
                              sh.name AS shop_name, sh.category AS shop_category, sh.terminal_id
                       FROM public.bs_school_transactions t
                       LEFT JOIN public.bs_school_students s ON s.id = t.student_id
                       LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
                       WHERE t.tx_type = 'pos_purchase' AND t.shop_id = $1
                       ORDER BY t.created_at DESC
                       LIMIT 20`,
                      [ctx.effectiveShopId]
                  )
                : queryBankSuite(`
                      SELECT t.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number,
                             sh.name AS shop_name, sh.category AS shop_category, sh.terminal_id
                      FROM public.bs_school_transactions t
                      LEFT JOIN public.bs_school_students s ON s.id = t.student_id
                      LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
                      WHERE t.tx_type = 'pos_purchase'
                      ORDER BY t.created_at DESC
                      LIMIT 20
                  `),
        ])

        return NextResponse.json({
            success: true,
            shops: shopsRes.rows,
            schools: schoolsRes.rows,
            quickTapCards: demoTagsRes.rows,
            recentPosTransactions: recentPosRes.rows,
            lockedShopId: isLockedToShop ? ctx.effectiveShopId : null,
        })
    } catch (err: any) {
        console.error("[GET /api/schools/shops]", err)
        return NextResponse.json({ error: err.message || "Failed to load campus shops." }, { status: 500 })
    }
}

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "school.shops.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const schoolId = Number(body.school_id || body.schoolId || ctx.effectiveSchoolId)
        const scopeErr = assertSchoolEntityScope(ctx, schoolId)
        if (scopeErr) return scopeErr

        const shop = await registerCampusShop({
            schoolId,
            name: body.name,
            category: body.category || "feeding",
            locationLabel: body.location_label || body.locationLabel,
            operatorName: body.operator_name || body.operatorName,
            operatorPhone: body.operator_phone || body.operatorPhone,
            catalog: Array.isArray(body.catalog) ? body.catalog : undefined,
            actorId: ctx.realUserId,
            actorEmail: ctx.realEmail,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, shop }, { status: 201 })
    } catch (err: any) {
        console.error("[POST /api/schools/shops]", err)
        return NextResponse.json({ error: err.message || "Failed to register campus shop." }, { status: 400 })
    }
}

export async function PATCH(req: NextRequest) {
    const ctx = await requireCapability(req, "school.shops.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const shopId = Number(body.shop_id || body.shopId)
        if (!shopId) return NextResponse.json({ error: "shop_id is required." }, { status: 400 })

        const shopLookup = await queryBankSuite(`SELECT school_id FROM public.bs_school_shops WHERE id = $1 LIMIT 1`, [shopId])
        if (shopLookup.rows[0]) {
            const scopeErr = assertSchoolEntityScope(ctx, shopLookup.rows[0].school_id)
            if (scopeErr) return scopeErr
        }

        const fields: string[] = []
        const vals: any[] = []
        let idx = 1

        if (body.status && ["active", "suspended"].includes(body.status)) {
            fields.push(`status = $${idx++}`)
            vals.push(body.status)
        }
        if (Array.isArray(body.catalog)) {
            fields.push(`catalog = $${idx++}::jsonb`)
            vals.push(JSON.stringify(body.catalog))
        }
        if (body.name) {
            fields.push(`name = $${idx++}`)
            vals.push(String(body.name).trim())
        }
        if (fields.length === 0) return NextResponse.json({ error: "Nothing to update." }, { status: 400 })
        fields.push("updated_at = NOW()")
        vals.push(shopId)

        const updated = await queryBankSuite(
            `UPDATE public.bs_school_shops SET ${fields.join(", ")} WHERE id = $${idx} RETURNING *`,
            vals
        )
        return NextResponse.json({ success: true, shop: updated.rows[0] })
    } catch (err: any) {
        console.error("[PATCH /api/schools/shops]", err)
        return NextResponse.json({ error: err.message || "Failed to update shop." }, { status: 400 })
    }
}
