import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import {
    createSchoolFeeItem,
    generateTermInvoicesForSchool,
} from "@/lib/banking/school-manager-engine"
import { getSchoolOfficeSnapshot } from "@/lib/banking/school-persona-server"
import type { CapabilityKey } from "@/lib/auth/access-matrix"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "school.office.view")
    if (ctx instanceof NextResponse) return ctx

    try {
        const sidParam = req.nextUrl.searchParams.get("school_id")
        const requestedSchoolId = sidParam ? Number(sidParam) : ctx.effectiveSchoolId || undefined

        const scopeErr = assertSchoolEntityScope(ctx, requestedSchoolId)
        if (scopeErr) return scopeErr

        const snapshot = await getSchoolOfficeSnapshot({
            auth: {
                ...ctx.auth,
                isAdmin: ctx.isEffectiveBankStaff,
            },
            requestedSchoolId,
            effectiveAccess: ctx,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 500
        return NextResponse.json({ error: err.message || "Failed to load School Office portal." }, { status })
    }
}

/**
 * POST /api/schools/office -> Executes strictly capability-gated School Office desk actions:
 * - add_welfare_note   -> requires `school.welfare.notes`
 * - create_fee_item    -> requires `school.fees.manage`
 * - generate_invoices  -> requires `school.invoices.generate`
 * - toggle_shop_status -> requires `school.shops.manage`
 */
export async function POST(req: NextRequest) {
    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const action = String(body.action || "")

        const actionCapMap: Record<string, CapabilityKey> = {
            add_welfare_note: "school.welfare.notes",
            create_fee_item: "school.fees.manage",
            generate_invoices: "school.invoices.generate",
            toggle_shop_status: "school.shops.manage",
        }

        const requiredCap = actionCapMap[action]
        if (!requiredCap) {
            return NextResponse.json({ error: `Unsupported school office action "${action}".` }, { status: 400 })
        }

        const ctx = await requireCapability(req, requiredCap)
        if (ctx instanceof NextResponse) return ctx

        if (action === "add_welfare_note") {
            const schoolId = Number(body.school_id || ctx.effectiveSchoolId)
            const studentId = Number(body.student_id)
            const message = String(body.message || "").trim()
            if (!schoolId || !studentId || !message) {
                return NextResponse.json({ error: "school_id, student_id, and message are required." }, { status: 400 })
            }
            const scopeErr = assertSchoolEntityScope(ctx, schoolId)
            if (scopeErr) return scopeErr

            const ins = await queryBankSuite(
                `INSERT INTO public.bs_student_welfare_notes (
                    school_id, student_id, note_type, severity, message, recorded_by_name, recorded_by_role
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
                [
                    schoolId,
                    studentId,
                    body.note_type || "feeding",
                    body.severity || "info",
                    message,
                    ctx.activeProfile.displayName || ctx.realFullName,
                    ctx.activeRole,
                ]
            )
            return NextResponse.json({ success: true, note: ins.rows[0] }, { status: 201 })
        }

        if (action === "create_fee_item") {
            const schoolId = Number(body.school_id || ctx.effectiveSchoolId)
            const scopeErr = assertSchoolEntityScope(ctx, schoolId)
            if (scopeErr) return scopeErr

            const item = await createSchoolFeeItem({
                schoolId,
                title: body.title,
                category: body.category || "tuition",
                classLevel: body.class_level || "All Classes",
                amountKobo: Math.round(Number(body.amount_naira || 0) * 100),
                isMandatory: body.is_mandatory !== false,
            })
            return NextResponse.json({ success: true, feeItem: item }, { status: 201 })
        }

        if (action === "generate_invoices") {
            const schoolId = Number(body.school_id || ctx.effectiveSchoolId)
            const scopeErr = assertSchoolEntityScope(ctx, schoolId)
            if (scopeErr) return scopeErr

            const res = await generateTermInvoicesForSchool({
                schoolId,
                includeOptional: Boolean(body.include_optional),
            })
            return NextResponse.json({ success: true, ...res })
        }

        if (action === "toggle_shop_status") {
            const shopId = Number(body.shop_id)
            if (!shopId) return NextResponse.json({ error: "shop_id is required." }, { status: 400 })
            const shopLookup = await queryBankSuite(
                `SELECT school_id FROM public.bs_school_shops WHERE id = $1 LIMIT 1`,
                [shopId]
            )
            if (!shopLookup.rows[0]) {
                return NextResponse.json({ error: "Campus shop not found." }, { status: 404 })
            }
            const scopeErr = assertSchoolEntityScope(ctx, shopLookup.rows[0].school_id)
            if (scopeErr) return scopeErr

            const status = body.status === "suspended" ? "suspended" : "active"
            const up = await queryBankSuite(
                `UPDATE public.bs_school_shops SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
                [status, shopId]
            )
            return NextResponse.json({ success: true, shop: up.rows[0] })
        }

        return NextResponse.json({ error: `Unsupported school office action "${action}".` }, { status: 400 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "School Office operation failed." }, { status: 400 })
    }
}
