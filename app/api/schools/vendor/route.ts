import { NextRequest, NextResponse } from "next/server"
import {
    assertShopEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { getCampusVendorSnapshot } from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "shop.portal.view")
    if (ctx instanceof NextResponse) return ctx

    try {
        const shopIdParam = req.nextUrl.searchParams.get("shop_id")
        const requestedShopId = shopIdParam ? Number(shopIdParam) : ctx.effectiveShopId || undefined
        const scopeErr = assertShopEntityScope(ctx, requestedShopId)
        if (scopeErr) return scopeErr

        const snapshot = await getCampusVendorSnapshot({
            auth: { ...ctx.auth, isAdmin: ctx.isEffectiveBankStaff },
            requestedShopId,
            effectiveAccess: ctx,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 500
        return NextResponse.json({ error: err.message || "Failed to load Campus Vendor Portal." }, { status })
    }
}

/**
 * PATCH /api/schools/vendor -> Shop Owner live catalog management (add/edit items, prices, stock toggles).
 * Strictly requires `shop.catalog.manage` AND enforces shopId entity scope!
 */
export async function PATCH(req: NextRequest) {
    const ctx = await requireCapability(req, "shop.catalog.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const shopId = Number(body.shop_id || body.shopId || ctx.effectiveShopId)
        if (!shopId || !Array.isArray(body.catalog)) {
            return NextResponse.json({ error: "shop_id and catalog array are required." }, { status: 400 })
        }

        const scopeErr = assertShopEntityScope(ctx, shopId)
        if (scopeErr) return scopeErr

        const sanitized = body.catalog.map((item: any, idx: number) => ({
            id: String(item.id || `item-${Date.now()}-${idx}`),
            name: String(item.name || "Item").trim(),
            category: String(item.category || "feeding"),
            priceKobo: Math.max(1000, Math.round(Number(item.priceKobo || 0))),
            sku: item.sku ? String(item.sku).trim().toUpperCase() : `SKU-${idx + 1}`,
            emoji: item.emoji ? String(item.emoji).slice(0, 4) : "🛍️",
            inStock: item.inStock !== false,
        }))

        const up = await queryBankSuite(
            `UPDATE public.bs_school_shops SET catalog = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *`,
            [JSON.stringify(sanitized), shopId]
        )

        return NextResponse.json({ success: true, shop: up.rows[0] })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to update shop menu catalog." }, { status: 400 })
    }
}
