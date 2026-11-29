import { NextRequest, NextResponse } from "next/server"
import { requireCapability } from "@/lib/auth/access-engine"
import { ensureBankSuiteOperationalTables, queryBankSuite } from "@/lib/banking/db-pool"
import { writeBankAuditLog } from "@/lib/banking/ledger-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "business.team.view")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureBankSuiteOperationalTables()
        const res = await queryBankSuite(
            `SELECT * FROM public.banksuite_merchant_team WHERE owner_user_id = $1 ORDER BY created_at DESC`,
            [ctx.effectiveOwnerUserId]
        )
        return NextResponse.json({ success: true, members: res.rows })
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 })
    }
}

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "business.team.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureBankSuiteOperationalTables()
        const body = await req.json().catch(() => ({}))
        const email = String(body.email || "").trim().toLowerCase()
        const fullName = String(body.full_name || email.split("@")[0] || "Team Member").trim()
        const role = String(body.role || "Cashier").trim()
        const status = body.status === "Pending" ? "Pending" : "Active"

        if (!email || !email.includes("@")) {
            return NextResponse.json({ error: "Valid email address is required." }, { status: 400 })
        }

        const merchRes = await queryBankSuite(
            `SELECT id FROM public.merchant_profiles WHERE user_id = $1 LIMIT 1`,
            [ctx.effectiveOwnerUserId]
        )

        const ins = await queryBankSuite(
            `INSERT INTO public.banksuite_merchant_team (owner_user_id, merchant_id, full_name, email, role, status, invited_by_email)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (owner_user_id, email)
             DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, status = EXCLUDED.status, updated_at = NOW()
             RETURNING *`,
            [ctx.effectiveOwnerUserId, merchRes.rows[0]?.id || null, fullName, email, role, status, ctx.realEmail]
        )

        await writeBankAuditLog({
            actorId: ctx.realUserId,
            actorEmail: ctx.realEmail,
            actorRole: ctx.activeRole,
            action: "merchant.team.invited",
            entityType: "merchant_team",
            entityId: ins.rows[0].id,
            ipAddress: ctx.ipAddress,
            afterState: { email, role, status, ownerUserId: ctx.effectiveOwnerUserId },
        })

        return NextResponse.json({ success: true, member: ins.rows[0] }, { status: 201 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 400 })
    }
}

export async function PATCH(req: NextRequest) {
    const ctx = await requireCapability(req, "business.team.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureBankSuiteOperationalTables()
        const body = await req.json().catch(() => ({}))
        const { id, role, status } = body
        if (!id) return NextResponse.json({ error: "Member id is required" }, { status: 400 })

        const upd = await queryBankSuite(
            `UPDATE public.banksuite_merchant_team
             SET role = COALESCE($1, role), status = COALESCE($2, status), updated_at = NOW()
             WHERE id = $3 AND owner_user_id = $4 RETURNING *`,
            [role || null, status || null, Number(id), ctx.effectiveOwnerUserId]
        )
        if (upd.rows.length === 0) return NextResponse.json({ error: "Team member not found" }, { status: 404 })
        return NextResponse.json({ success: true, member: upd.rows[0] })
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 400 })
    }
}

export async function DELETE(req: NextRequest) {
    const ctx = await requireCapability(req, "business.team.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureBankSuiteOperationalTables()
        const id = req.nextUrl.searchParams.get("id")
        if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 })

        await queryBankSuite(
            `DELETE FROM public.banksuite_merchant_team WHERE id = $1 AND owner_user_id = $2`,
            [Number(id), ctx.effectiveOwnerUserId]
        )
        return NextResponse.json({ success: true })
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 400 })
    }
}
