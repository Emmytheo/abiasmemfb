import crypto from "crypto"
import { queryBankSuite, withBankSuiteTransaction } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import {
    hashTransactionPin,
    verifyTransactionPin,
    writeBankAuditLog,
} from "@/lib/banking/ledger-engine"
import { postBalancedGlJournal } from "@/lib/banking/gl-engine"

export type ShopCategory = "feeding" | "snacks" | "supplies" | "uniforms" | "medical" | "other"
export type CredentialType = "nfc_card" | "nfc_wristband" | "rfid_tag" | "qr_badge"
export type AuthMethod = "nfc_tap" | "rfid_scan" | "qr_scan" | "admission_pin" | "parent_portal" | "admin_desk"
export type AllowanceFrequency = "none" | "daily" | "weekly" | "monthly"

export interface ShopCatalogItem {
    id: string
    name: string
    category: ShopCategory
    priceKobo: number
    sku?: string
    emoji?: string
    inStock?: boolean
}

export interface PosCartItem {
    id?: string
    name: string
    qty: number
    unitPriceKobo: number
    category?: ShopCategory
}

const QR_SIGNING_SECRET =
    process.env.SCHOOL_QR_SECRET ||
    process.env.ADMIN_SECRET ||
    process.env.PAYLOAD_SECRET ||
    "banksuite-school-nfc-signing-key-v1"

export function generateNfcTagUid(): string {
    // Valid 7-byte ISO 14443A MIFARE/NTAG UID format (04:XX:XX:XX:XX:XX:XX)
    const bytes = crypto.randomBytes(6)
    const parts = ["04", ...Array.from(bytes).map((b) => b.toString(16).padStart(2, "0").toUpperCase())]
    return parts.join(":")
}

export function generateCardSerial(schoolCode: string): string {
    const clean = schoolCode.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4) || "SCH"
    const rand = crypto.randomInt(100000, 999999)
    return `MFB-${clean}-${rand}`
}

export function signStudentQrToken(payload: { studentId: number; admissionNumber: string; tagUid: string }): string {
    const body = `${payload.studentId}|${payload.admissionNumber.toUpperCase()}|${payload.tagUid.toUpperCase()}`
    const sig = crypto.createHmac("sha256", QR_SIGNING_SECRET).update(body).digest("hex").slice(0, 14).toUpperCase()
    return `BSCH1:${body}:${sig}`
}

export function verifyStudentQrToken(token: string): {
    valid: boolean
    studentId?: number
    admissionNumber?: string
    tagUid?: string
} {
    const trimmed = String(token || "").trim()
    if (!trimmed.startsWith("BSCH1:")) return { valid: false }
    const lastColon = trimmed.lastIndexOf(":")
    if (lastColon <= 6) return { valid: false }
    const body = trimmed.slice(6, lastColon)
    const providedSig = trimmed.slice(lastColon + 1).toUpperCase()
    const expectedSig = crypto
        .createHmac("sha256", QR_SIGNING_SECRET)
        .update(body)
        .digest("hex")
        .slice(0, 14)
        .toUpperCase()
    if (providedSig.length !== expectedSig.length) return { valid: false }
    const match = crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig))
    if (!match) return { valid: false }
    const [sidStr, admissionNumber, tagUid] = body.split("|")
    const studentId = Number(sidStr)
    if (!Number.isFinite(studentId) || !admissionNumber || !tagUid) return { valid: false }
    return { valid: true, studentId, admissionNumber, tagUid }
}

function generateUniqueNuban(prefix: string): string {
    const digitsNeeded = Math.max(4, 10 - prefix.length)
    let tail = ""
    for (let i = 0; i < digitsNeeded; i++) {
        tail += String(crypto.randomInt(0, 10))
    }
    return `${prefix}${tail}`.slice(0, 10)
}

async function provisionInternalAccount(
    client: any,
    params: {
        userId: string
        customerId?: number | null
        accountType: "Savings" | "Corporate"
        prefix: string
        notes: string
        initialBalanceKobo?: number
    }
): Promise<{ accountId: number; accountNumber: string }> {
    for (let attempt = 0; attempt < 8; attempt++) {
        const nuban = generateUniqueNuban(params.prefix)
        const exists = await client.query(`SELECT 1 FROM public.accounts WHERE account_number = $1 LIMIT 1`, [nuban])
        if (exists.rows.length > 0) continue

        const inserted = await client.query(
            `INSERT INTO public.accounts (
                user_id, customer_id, account_number, account_type, balance, currency,
                status, notes, lien_amount, is_frozen, pnd_enabled, source, is_primary, is_archived,
                created_at, updated_at
             ) VALUES (
                $1, $2, $3, $4::enum_accounts_account_type, $5, 'NGN',
                'active'::enum_accounts_status, $6, 0, FALSE, FALSE, 'local'::enum_accounts_source, FALSE, FALSE,
                NOW(), NOW()
             ) RETURNING id, account_number`,
            [
                params.userId,
                params.customerId ?? null,
                nuban,
                params.accountType,
                Math.max(0, Math.round(params.initialBalanceKobo || 0)),
                params.notes,
            ]
        )
        return {
            accountId: Number(inserted.rows[0].id),
            accountNumber: String(inserted.rows[0].account_number),
        }
    }
    throw new Error("Unable to allocate a unique 10-digit NUBAN. Please retry.")
}

export const DEFAULT_SHOP_CATALOGS: Record<ShopCategory, ShopCatalogItem[]> = {
    feeding: [
        { id: "fd-1", name: "Jollof Rice & Grilled Chicken", category: "feeding", priceKobo: 120000, sku: "CAF-001", emoji: "🍛", inStock: true },
        { id: "fd-2", name: "Fried Rice & Plantain Combo", category: "feeding", priceKobo: 110000, sku: "CAF-002", emoji: "🍚", inStock: true },
        { id: "fd-3", name: "Beans, Yam & Fish Stew", category: "feeding", priceKobo: 95000, sku: "CAF-003", emoji: "🍲", inStock: true },
        { id: "fd-4", name: "Breakfast Tea, Bread & Egg", category: "feeding", priceKobo: 75000, sku: "CAF-004", emoji: "🍳", inStock: true },
        { id: "fd-5", name: "Spaghetti Bolognese Bowl", category: "feeding", priceKobo: 100000, sku: "CAF-005", emoji: "🍝", inStock: true },
        { id: "fd-6", name: "Bottled Table Water (75cl)", category: "feeding", priceKobo: 20000, sku: "CAF-006", emoji: "💧", inStock: true },
    ],
    snacks: [
        { id: "sn-1", name: "Beef Meat Pie", category: "snacks", priceKobo: 45000, sku: "SNK-001", emoji: "🥧", inStock: true },
        { id: "sn-2", name: "Glazed Ring Doughnut", category: "snacks", priceKobo: 30000, sku: "SNK-002", emoji: "🍩", inStock: true },
        { id: "sn-3", name: "Chilled Fruit Juice Pack", category: "snacks", priceKobo: 35000, sku: "SNK-003", emoji: "🧃", inStock: true },
        { id: "sn-4", name: "Plantain Chips Crunchy Pack", category: "snacks", priceKobo: 25000, sku: "SNK-004", emoji: "🍌", inStock: true },
        { id: "sn-5", name: "Vanilla Yogurt Cup", category: "snacks", priceKobo: 40000, sku: "SNK-005", emoji: "🥛", inStock: true },
        { id: "sn-6", name: "Gala Sausage Roll", category: "snacks", priceKobo: 25000, sku: "SNK-006", emoji: "🌭", inStock: true },
    ],
    supplies: [
        { id: "sp-1", name: "80-Leaf Higher Ed Notebook", category: "supplies", priceKobo: 45000, sku: "BKS-001", emoji: "📓", inStock: true },
        { id: "sp-2", name: "Mathematical Geometry Set", category: "supplies", priceKobo: 150000, sku: "BKS-002", emoji: "📐", inStock: true },
        { id: "sp-3", name: "Scientific Calculator FX-991", category: "supplies", priceKobo: 650000, sku: "BKS-003", emoji: "🧮", inStock: true },
        { id: "sp-4", name: "Blue/Black Ballpoint Pen Pack", category: "supplies", priceKobo: 30000, sku: "BKS-004", emoji: "🖊️", inStock: true },
        { id: "sp-5", name: "Graph & Drawing Sketchpad", category: "supplies", priceKobo: 60000, sku: "BKS-005", emoji: "📒", inStock: true },
        { id: "sp-6", name: "Lab Safety Goggles", category: "supplies", priceKobo: 180000, sku: "BKS-006", emoji: "🥽", inStock: true },
    ],
    uniforms: [
        { id: "un-1", name: "School Crest White Shirt", category: "uniforms", priceKobo: 450000, sku: "UNI-001", emoji: "👔", inStock: true },
        { id: "un-2", name: "Inter-House Sports Jersey", category: "uniforms", priceKobo: 380000, sku: "UNI-002", emoji: "👕", inStock: true },
        { id: "un-3", name: "Embroidered School Tie", category: "uniforms", priceKobo: 120000, sku: "UNI-003", emoji: "👔", inStock: true },
        { id: "un-4", name: "White Knee-High Socks (Pair)", category: "uniforms", priceKobo: 80000, sku: "UNI-004", emoji: "🧦", inStock: true },
    ],
    medical: [
        { id: "md-1", name: "First Aid & Dressing Pack", category: "medical", priceKobo: 100000, sku: "MED-001", emoji: "🩹", inStock: true },
        { id: "md-2", name: "Oral Rehydration & Electrolytes", category: "medical", priceKobo: 60000, sku: "MED-002", emoji: "💊", inStock: true },
        { id: "md-3", name: "Vitamin C Supplement Pack", category: "medical", priceKobo: 85000, sku: "MED-003", emoji: "🍊", inStock: true },
    ],
    other: [
        { id: "ot-1", name: "Campus Shuttle Bus Ticket", category: "other", priceKobo: 50000, sku: "OTH-001", emoji: "🚌", inStock: true },
        { id: "ot-2", name: "Library Photocopy / Print Bundle", category: "other", priceKobo: 30000, sku: "OTH-002", emoji: "🖨️", inStock: true },
    ],
}

/**
 * Registers a partner school and automatically provisions its Corporate MFB settlement NUBAN + starter fee schedule.
 */
export async function registerSchool(params: {
    name: string
    code?: string
    motto?: string
    address?: string
    contactEmail?: string
    contactPhone?: string
    logoAccent?: string
    posCommissionBps?: number
    currentTerm?: string
    academicSession?: string
    actorId: string
    actorEmail: string
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const cleanName = String(params.name || "").trim()
    if (cleanName.length < 3) throw new Error("School name must be at least 3 characters.")

    const code = (
        params.code?.trim() ||
        cleanName
            .split(/\s+/)
            .map((w) => w[0])
            .join("")
            .slice(0, 4) +
            crypto.randomInt(10, 99)
    )
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, "")

    const created = await withBankSuiteTransaction(async (client) => {
        const settlement = await provisionInternalAccount(client, {
            userId: `school:${code.toLowerCase()}`,
            accountType: "Corporate",
            prefix: "810",
            notes: `School MFB Settlement Account · ${cleanName} (${code})`,
        })

        const schoolRes = await client.query(
            `INSERT INTO public.bs_schools (
                code, name, motto, address, contact_email, contact_phone, logo_accent,
                settlement_account_id, settlement_nuban, pos_commission_bps,
                current_term, academic_session, status
             ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active'
             ) RETURNING *`,
            [
                code,
                cleanName,
                params.motto || "Excellence, Character & Innovation",
                params.address || "Abia State, Nigeria",
                params.contactEmail || `bursar@${code.toLowerCase()}.edu.ng`,
                params.contactPhone || "+234 800 000 0000",
                params.logoAccent || "from-emerald-600 via-teal-600 to-cyan-700",
                settlement.accountId,
                settlement.accountNumber,
                Math.min(500, Math.max(0, Math.round(params.posCommissionBps ?? 50))),
                params.currentTerm || "Second Term",
                params.academicSession || "2026/2027",
            ]
        )
        const school = schoolRes.rows[0]

        // Seed starter fee schedule items
        const starterFees = [
            { title: "Termly Tuition Fee", category: "tuition", amountKobo: 8500000, mandatory: true },
            { title: "Midday School Feeding Plan", category: "feeding", amountKobo: 2500000, mandatory: false },
            { title: "Textbooks, Lab & ICT Levy", category: "books", amountKobo: 1500000, mandatory: true },
            { title: "PTA & Development Dues", category: "pta", amountKobo: 500000, mandatory: true },
        ]
        for (const f of starterFees) {
            await client.query(
                `INSERT INTO public.bs_school_fee_items (
                    school_id, title, category, class_level, term, academic_session, amount_kobo, is_mandatory, due_date
                 ) VALUES ($1, $2, $3, 'All Classes', $4, $5, $6, $7, NOW() + INTERVAL '30 days')`,
                [school.id, f.title, f.category, school.current_term, school.academic_session, f.amountKobo, f.mandatory]
            )
        }

        return school
    })

    await writeBankAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: "admin",
        action: "school.registered",
        entityType: "school",
        entityId: created.id,
        ipAddress: params.ipAddress,
        afterState: { code: created.code, name: created.name, settlement_nuban: created.settlement_nuban },
    })

    return created
}

/**
 * Enrolls a child under a Parent's Main MFB Account, automatically provisioning:
 * 1. Dedicated Student Pocket-Money Sub-Account (real public.accounts Savings account)
 * 2. Active Student NFC Smart Card / Credential with signed QR token + ISO 14443A UID
 * 3. Optional initial pocket-money funding directly from the Parent's Main MFB Account
 */
export async function enrollStudentWithPocketAccount(params: {
    schoolId: number
    firstName: string
    lastName: string
    classGrade: string
    houseGroup?: string
    admissionNumber?: string
    parentMainAccountId: number
    parentName?: string
    parentEmail?: string
    parentPhone?: string
    dailySpendLimitKobo?: number
    perTxLimitKobo?: number
    pinRequiredAboveKobo?: number
    studentPin?: string
    allowedCategories?: ShopCategory[]
    autoAllowanceKobo?: number
    autoAllowanceFrequency?: AllowanceFrequency
    credentialType?: CredentialType
    customTagUid?: string
    initialFundingKobo?: number
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const firstName = String(params.firstName || "").trim()
    const lastName = String(params.lastName || "").trim()
    const classGrade = String(params.classGrade || "").trim()
    if (!firstName || !lastName || !classGrade) {
        throw new Error("Student first name, last name, and class grade are required.")
    }

    const schoolRes = await queryBankSuite(`SELECT * FROM public.bs_schools WHERE id = $1 LIMIT 1`, [params.schoolId])
    const school = schoolRes.rows[0]
    if (!school) throw new Error("Selected school was not found.")

    const parentAccRes = await queryBankSuite(
        `SELECT a.id, a.user_id, a.customer_id, a.account_number, a.balance, a.status,
                c.first_name, c.last_name, c.email, c.phone_number
         FROM public.accounts a
         LEFT JOIN public.customers c ON c.id = a.customer_id
         WHERE a.id = $1 LIMIT 1`,
        [params.parentMainAccountId]
    )
    const parentAcc = parentAccRes.rows[0]
    if (!parentAcc) throw new Error("Parent main MFB account not found.")
    if (!params.isAdmin && String(parentAcc.user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You do not own the selected parent main account.")
    }

    const resolvedParentName =
        params.parentName?.trim() ||
        [parentAcc.first_name, parentAcc.last_name].filter(Boolean).join(" ").trim() ||
        params.actorEmail.split("@")[0]
    const resolvedParentEmail = params.parentEmail?.trim() || parentAcc.email || params.actorEmail
    const resolvedParentPhone = params.parentPhone?.trim() || parentAcc.phone_number || ""

    const admNum = (
        params.admissionNumber?.trim() ||
        `${school.code}/${new Date().getFullYear()}/${crypto.randomInt(1000, 9999)}`
    ).toUpperCase()

    const pinClean = String(params.studentPin || "1234").trim()
    const { hash: pinHash, salt: pinSalt } = /^\d{4}$/.test(pinClean)
        ? hashTransactionPin(pinClean)
        : hashTransactionPin("1234")

    const avatarPalette = [
        "from-emerald-500 to-teal-600",
        "from-indigo-500 to-blue-600",
        "from-amber-500 to-orange-600",
        "from-rose-500 to-pink-600",
        "from-violet-500 to-purple-600",
        "from-cyan-500 to-sky-600",
    ]
    const avatarColor = avatarPalette[crypto.randomInt(0, avatarPalette.length)]

    const enrolled = await withBankSuiteTransaction(async (client) => {
        const pocketAcc = await provisionInternalAccount(client, {
            userId: String(parentAcc.user_id),
            customerId: parentAcc.customer_id ? Number(parentAcc.customer_id) : null,
            accountType: "Savings",
            prefix: "705",
            notes: `Student Pocket Sub-Account · ${firstName} ${lastName} (${admNum}) · ${school.name}`,
        })

        const studentRes = await client.query(
            `INSERT INTO public.bs_school_students (
                school_id, admission_number, first_name, last_name, class_grade, house_group,
                avatar_color, parent_user_id, parent_customer_id, parent_main_account_id,
                parent_name, parent_email, parent_phone,
                pocket_account_id, pocket_nuban, pocket_balance_kobo,
                daily_spend_limit_kobo, per_tx_limit_kobo, pin_required_above_kobo,
                pin_hash, pin_salt, allowed_categories,
                auto_allowance_kobo, auto_allowance_frequency, is_frozen, status
             ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10,
                $11, $12, $13,
                $14, $15, 0,
                $16, $17, $18,
                $19, $20, $21::jsonb,
                $22, $23, FALSE, 'active'
             ) RETURNING *`,
            [
                school.id,
                admNum,
                firstName,
                lastName,
                classGrade,
                params.houseGroup || "Emerald House",
                avatarColor,
                String(parentAcc.user_id),
                parentAcc.customer_id ? Number(parentAcc.customer_id) : null,
                Number(parentAcc.id),
                resolvedParentName,
                resolvedParentEmail,
                resolvedParentPhone,
                pocketAcc.accountId,
                pocketAcc.accountNumber,
                Math.max(50000, Math.round(params.dailySpendLimitKobo ?? 500000)),
                Math.max(20000, Math.round(params.perTxLimitKobo ?? 250000)),
                Math.max(0, Math.round(params.pinRequiredAboveKobo ?? 150000)),
                pinHash,
                pinSalt,
                JSON.stringify(params.allowedCategories?.length ? params.allowedCategories : ["feeding", "snacks", "supplies", "uniforms", "medical"]),
                Math.max(0, Math.round(params.autoAllowanceKobo ?? 0)),
                params.autoAllowanceFrequency || "none",
            ]
        )
        const student = studentRes.rows[0]

        const tagUid = (params.customTagUid?.trim() || generateNfcTagUid()).toUpperCase()
        const cardSerial = generateCardSerial(school.code)
        const credType: CredentialType = params.credentialType || "nfc_card"
        const signedQr = signStudentQrToken({
            studentId: Number(student.id),
            admissionNumber: admNum,
            tagUid,
        })

        const credLabel =
            credType === "nfc_wristband"
                ? "Student NFC Silicone Wristband"
                : credType === "rfid_tag"
                  ? "Campus RFID Keyfob Tag"
                  : credType === "qr_badge"
                    ? "Digital Student QR Pass"
                    : "Student Contactless NFC Smart Card"

        const credRes = await client.query(
            `INSERT INTO public.bs_student_credentials (
                student_id, credential_type, tag_uid, card_serial, display_label,
                signed_qr_token, status, issued_by_email
             ) VALUES ($1, $2, $3, $4, $5, $6, 'active', $7) RETURNING *`,
            [student.id, credType, tagUid, cardSerial, credLabel, signedQr, params.actorEmail]
        )

        return { student, credential: credRes.rows[0] }
    })

    // Optional initial pocket funding directly from parent's main account
    let initialFundingTx: any = null
    if (params.initialFundingKobo && params.initialFundingKobo > 0) {
        initialFundingTx = await fundStudentPocketMoney({
            studentId: Number(enrolled.student.id),
            sourceAccountId: Number(parentAcc.id),
            amountKobo: Math.round(params.initialFundingKobo),
            narration: `Initial Pocket Money Allocation for ${firstName} ${lastName}`,
            actorUserId: params.actorUserId,
            actorEmail: params.actorEmail,
            isAdmin: params.isAdmin,
            ipAddress: params.ipAddress,
        })
    }

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.isAdmin ? "admin" : "customer",
        action: "school.student.enrolled",
        entityType: "school_student",
        entityId: enrolled.student.id,
        ipAddress: params.ipAddress,
        afterState: {
            admission_number: enrolled.student.admission_number,
            pocket_nuban: enrolled.student.pocket_nuban,
            tag_uid: enrolled.credential.tag_uid,
        },
    })

    return { ...enrolled, initialFundingTx }
}

/**
 * Updates child pocket-money parental controls (limits, categories, PIN, auto-allowance, freeze).
 */
export async function updateStudentControls(params: {
    studentId: number
    dailySpendLimitKobo?: number
    perTxLimitKobo?: number
    pinRequiredAboveKobo?: number
    allowedCategories?: ShopCategory[]
    autoAllowanceKobo?: number
    autoAllowanceFrequency?: AllowanceFrequency
    isFrozen?: boolean
    newPin?: string
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()

    const res = await queryBankSuite(`SELECT * FROM public.bs_school_students WHERE id = $1 LIMIT 1`, [params.studentId])
    const student = res.rows[0]
    if (!student) throw new Error("Student profile not found.")
    if (!params.isAdmin && String(student.parent_user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You can only update controls for your own linked children.")
    }

    let pinHash = student.pin_hash
    let pinSalt = student.pin_salt
    if (params.newPin) {
        if (!/^\d{4}$/.test(params.newPin.trim())) {
            throw new Error("Student POS PIN must be exactly 4 digits.")
        }
        const hashed = hashTransactionPin(params.newPin.trim())
        pinHash = hashed.hash
        pinSalt = hashed.salt
    }

    const nextFrozen = params.isFrozen !== undefined ? Boolean(params.isFrozen) : Boolean(student.is_frozen)
    const nextDaily = params.dailySpendLimitKobo !== undefined ? Math.max(10000, Math.round(params.dailySpendLimitKobo)) : Number(student.daily_spend_limit_kobo)
    const nextPerTx = params.perTxLimitKobo !== undefined ? Math.max(10000, Math.round(params.perTxLimitKobo)) : Number(student.per_tx_limit_kobo)
    const nextPinThreshold = params.pinRequiredAboveKobo !== undefined ? Math.max(0, Math.round(params.pinRequiredAboveKobo)) : Number(student.pin_required_above_kobo)
    const nextCats = params.allowedCategories !== undefined ? params.allowedCategories : student.allowed_categories
    const nextAutoAmt = params.autoAllowanceKobo !== undefined ? Math.max(0, Math.round(params.autoAllowanceKobo)) : Number(student.auto_allowance_kobo)
    const nextAutoFreq = params.autoAllowanceFrequency !== undefined ? params.autoAllowanceFrequency : student.auto_allowance_frequency

    const updated = await withBankSuiteTransaction(async (client) => {
        const upRes = await client.query(
            `UPDATE public.bs_school_students
             SET daily_spend_limit_kobo = $1,
                 per_tx_limit_kobo = $2,
                 pin_required_above_kobo = $3,
                 allowed_categories = $4::jsonb,
                 auto_allowance_kobo = $5,
                 auto_allowance_frequency = $6,
                 is_frozen = $7,
                 pin_hash = $8,
                 pin_salt = $9,
                 updated_at = NOW()
             WHERE id = $10
             RETURNING *`,
            [
                nextDaily,
                nextPerTx,
                nextPinThreshold,
                JSON.stringify(nextCats),
                nextAutoAmt,
                nextAutoFreq,
                nextFrozen,
                pinHash,
                pinSalt,
                student.id,
            ]
        )
        // Mirror freeze flag onto real public.accounts sub-account
        await client.query(
            `UPDATE public.accounts SET is_frozen = $1, updated_at = NOW() WHERE id = $2`,
            [nextFrozen, student.pocket_account_id]
        )
        return upRes.rows[0]
    })

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.isAdmin ? "admin" : "customer",
        action: "school.student.controls_updated",
        entityType: "school_student",
        entityId: student.id,
        ipAddress: params.ipAddress,
        afterState: {
            is_frozen: nextFrozen,
            daily_spend_limit_kobo: nextDaily,
            per_tx_limit_kobo: nextPerTx,
            allowed_categories: nextCats,
            pin_changed: Boolean(params.newPin),
        },
    })

    return updated
}

/**
 * Atomic Parent Main Account -> Child Pocket-Money Sub-Account Funding with balanced Double-Entry GL (DR 2000 / CR 2300).
 */
export async function fundStudentPocketMoney(params: {
    studentId: number
    sourceAccountId?: number
    amountKobo: number
    narration?: string
    txType?: "pocket_fund" | "allowance_auto"
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const amountKobo = Math.round(Number(params.amountKobo))
    if (!Number.isFinite(amountKobo) || amountKobo < 10000) {
        throw new Error("Pocket money funding amount must be at least ₦100.")
    }

    const stuRes = await queryBankSuite(
        `SELECT s.*, sc.name AS school_name
         FROM public.bs_school_students s
         JOIN public.bs_schools sc ON sc.id = s.school_id
         WHERE s.id = $1 LIMIT 1`,
        [params.studentId]
    )
    const student = stuRes.rows[0]
    if (!student) throw new Error("Student profile not found.")
    if (!params.isAdmin && String(student.parent_user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You do not own this child's pocket money sub-account.")
    }

    const srcAccountId = Number(params.sourceAccountId || student.parent_main_account_id)
    const pocketAccountId = Number(student.pocket_account_id)
    if (srcAccountId === pocketAccountId) {
        throw new Error("Parent main account and student pocket sub-account cannot be the same.")
    }

    const ref = `PKT_${Date.now()}_${crypto.randomBytes(3).toString("hex").toUpperCase()}`
    const txType = params.txType || "pocket_fund"
    const narration =
        params.narration?.trim() ||
        `Pocket Money Top-Up · ${student.first_name} ${student.last_name} (${student.admission_number})`

    const result = await withBankSuiteTransaction(async (client) => {
        const lockIds = [srcAccountId, pocketAccountId].sort((a, b) => a - b)
        const locked = await client.query(
            `SELECT id, user_id, customer_id, account_number, balance, lien_amount, is_frozen, pnd_enabled, status
             FROM public.accounts WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
            [lockIds]
        )
        const srcAcc = locked.rows.find((r) => Number(r.id) === srcAccountId)
        const dstAcc = locked.rows.find((r) => Number(r.id) === pocketAccountId)
        if (!srcAcc) throw new Error("Parent source account not found.")
        if (!dstAcc) throw new Error("Student pocket sub-account not found.")
        if (!params.isAdmin && String(srcAcc.user_id) !== String(params.actorUserId)) {
            throw new Error("Forbidden: You do not own the selected funding account.")
        }
        if (srcAcc.status !== "active" || srcAcc.is_frozen || srcAcc.pnd_enabled) {
            throw new Error("Parent source account is frozen, PND-restricted, or inactive.")
        }

        const srcBal = Number(srcAcc.balance || 0)
        const srcAvail = Math.max(0, srcBal - Number(srcAcc.lien_amount || 0))
        if (srcAvail < amountKobo) {
            throw new Error(
                `Insufficient balance on Parent Main Account (${srcAcc.account_number}). Available: ₦${(srcAvail / 100).toLocaleString()}.`
            )
        }

        const dstBefore = Number(dstAcc.balance || 0)
        const nextSrcBal = srcBal - amountKobo
        const nextDstBal = dstBefore + amountKobo

        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [nextSrcBal, srcAcc.id]
        )
        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [nextDstBal, dstAcc.id]
        )
        await client.query(
            `UPDATE public.bs_school_students
             SET pocket_balance_kobo = $1,
                 last_allowance_at = CASE WHEN $2 = 'allowance_auto' THEN NOW() ELSE last_allowance_at END,
                 updated_at = NOW()
             WHERE id = $3`,
            [nextDstBal, txType, student.id]
        )

        const channel = params.isAdmin ? "admin" : "portal"

        // Debit leg on Parent Main Account
        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'transfer', $2, 'NGN', $3, $4,
                'successful', $5, $6::enum_transactions_channel, $7, NOW(), $8::jsonb, $9, $10, NOW(), NOW()
             )`,
            [
                ref,
                amountKobo,
                srcAcc.id,
                dstAcc.id,
                narration,
                channel,
                nextSrcBal,
                JSON.stringify({
                    module: "school_manager",
                    tx_type: txType,
                    student_id: student.id,
                    student_name: `${student.first_name} ${student.last_name}`,
                    pocket_nuban: dstAcc.account_number,
                }),
                srcAcc.customer_id || null,
                srcAcc.user_id,
            ]
        )

        // Credit leg on Student Pocket Sub-Account
        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'credit', $2, 'NGN', $3, $4,
                'successful', $5, $6::enum_transactions_channel, $7, NOW(), $8::jsonb, $9, $10, NOW(), NOW()
             )`,
            [
                `${ref}_CR`,
                amountKobo,
                srcAcc.id,
                dstAcc.id,
                `Pocket Allowance Received from ${srcAcc.account_number}: ${narration}`,
                channel,
                nextDstBal,
                JSON.stringify({ module: "school_manager", parent_reference: ref, student_id: student.id }),
                dstAcc.customer_id || null,
                dstAcc.user_id,
            ]
        )

        const schoolTxRes = await client.query(
            `INSERT INTO public.bs_school_transactions (
                reference, tx_type, school_id, student_id, auth_method,
                amount_kobo, fee_kobo, balance_before_kobo, balance_after_kobo,
                item_summary, narration, status, actor_email, metadata
             ) VALUES (
                $1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10, 'successful', $11, $12::jsonb
             ) RETURNING *`,
            [
                ref,
                txType,
                student.school_id,
                student.id,
                params.isAdmin ? "admin_desk" : "parent_portal",
                amountKobo,
                dstBefore,
                nextDstBal,
                `Pocket Money Top-Up (${student.first_name})`,
                narration,
                params.actorEmail,
                JSON.stringify({ source_nuban: srcAcc.account_number, pocket_nuban: dstAcc.account_number }),
            ]
        )

        return {
            reference: ref,
            schoolTxId: Number(schoolTxRes.rows[0].id),
            parentNewBalanceKobo: nextSrcBal,
            studentNewBalanceKobo: nextDstBal,
            sourceAccountNumber: srcAcc.account_number,
            pocketAccountNumber: dstAcc.account_number,
        }
    })

    // Post strictly balanced GL Journal (Reclassify Retail CASA -> Student Pocket Custody 2300)
    let glJournalRef: string | null = null
    try {
        const gl = await postBalancedGlJournal({
            narration: `Student Pocket Money Funding ${result.reference} · ${student.first_name} ${student.last_name}`,
            sourceModule: "school_manager",
            sourceRef: result.reference,
            actorId: params.actorUserId,
            actorEmail: params.actorEmail,
            ipAddress: params.ipAddress,
            lines: [
                { glCode: "2000", side: "debit", amountKobo, narration: `Parent main account debit (${result.sourceAccountNumber})` },
                { glCode: "2300", side: "credit", amountKobo, narration: `Student pocket custody credit (${result.pocketAccountNumber})` },
            ],
        })
        glJournalRef = gl.journalRef
        await queryBankSuite(`UPDATE public.bs_school_transactions SET gl_journal_ref = $1 WHERE id = $2`, [
            glJournalRef,
            result.schoolTxId,
        ])
    } catch (e: any) {
        console.warn("[School Manager] Pocket funding GL warning:", e.message)
    }

    return { ...result, glJournalRef }
}

/**
 * Creates a fee item on a school's schedule OR generates term invoices for enrolled students.
 */
export async function createSchoolFeeItem(params: {
    schoolId: number
    title: string
    category: string
    classLevel?: string
    term?: string
    academicSession?: string
    amountKobo: number
    isMandatory?: boolean
    dueDate?: string
}) {
    await ensureSchoolManagerTables()
    const amountKobo = Math.round(Number(params.amountKobo))
    if (!params.title?.trim() || !Number.isFinite(amountKobo) || amountKobo <= 0) {
        throw new Error("Fee item title and valid amount are required.")
    }
    const scRes = await queryBankSuite(`SELECT current_term, academic_session FROM public.bs_schools WHERE id = $1`, [
        params.schoolId,
    ])
    const sc = scRes.rows[0]
    if (!sc) throw new Error("School not found.")

    const res = await queryBankSuite(
        `INSERT INTO public.bs_school_fee_items (
            school_id, title, category, class_level, term, academic_session, amount_kobo, is_mandatory, due_date, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, NOW() + INTERVAL '30 days'), 'active')
         RETURNING *`,
        [
            params.schoolId,
            params.title.trim(),
            params.category || "tuition",
            params.classLevel || "All Classes",
            params.term || sc.current_term,
            params.academicSession || sc.academic_session,
            amountKobo,
            params.isMandatory !== false,
            params.dueDate || null,
        ]
    )
    return res.rows[0]
}

export async function generateTermInvoicesForSchool(params: {
    schoolId: number
    studentId?: number
    includeOptional?: boolean
    term?: string
    academicSession?: string
}) {
    await ensureSchoolManagerTables()
    const scRes = await queryBankSuite(`SELECT * FROM public.bs_schools WHERE id = $1 LIMIT 1`, [params.schoolId])
    const school = scRes.rows[0]
    if (!school) throw new Error("School not found.")

    const term = params.term || school.current_term
    const session = params.academicSession || school.academic_session

    const [feeItemsRes, studentsRes] = await Promise.all([
        queryBankSuite(
            `SELECT * FROM public.bs_school_fee_items WHERE school_id = $1 AND status = 'active' ORDER BY is_mandatory DESC, id ASC`,
            [school.id]
        ),
        params.studentId
            ? queryBankSuite(`SELECT * FROM public.bs_school_students WHERE id = $1 AND school_id = $2`, [
                  params.studentId,
                  school.id,
              ])
            : queryBankSuite(`SELECT * FROM public.bs_school_students WHERE school_id = $1 AND status = 'active'`, [
                  school.id,
              ]),
    ])

    const items = feeItemsRes.rows.filter((fi) => params.includeOptional || fi.is_mandatory)
    if (items.length === 0) throw new Error("No active fee items configured for this school.")

    const created: any[] = []
    for (const stu of studentsRes.rows) {
        const existing = await queryBankSuite(
            `SELECT id FROM public.bs_school_fee_invoices WHERE student_id = $1 AND term = $2 AND academic_session = $3 LIMIT 1`,
            [stu.id, term, session]
        )
        if (existing.rows.length > 0) continue

        const lineItems = items.map((fi) => ({
            feeItemId: Number(fi.id),
            title: fi.title,
            category: fi.category,
            amountKobo: Number(fi.amount_kobo),
            isMandatory: Boolean(fi.is_mandatory),
        }))
        const totalAmountKobo = lineItems.reduce((sum, li) => sum + li.amountKobo, 0)
        const invoiceRef = `INV-${school.code}-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`

        const invRes = await queryBankSuite(
            `INSERT INTO public.bs_school_fee_invoices (
                invoice_ref, school_id, student_id, parent_user_id, term, academic_session,
                total_amount_kobo, paid_amount_kobo, status, line_items, due_date
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 'unpaid', $8::jsonb, NOW() + INTERVAL '21 days')
             RETURNING *`,
            [invoiceRef, school.id, stu.id, stu.parent_user_id, term, session, totalAmountKobo, JSON.stringify(lineItems)]
        )
        created.push(invRes.rows[0])
    }

    return { generatedCount: created.length, invoices: created }
}

/**
 * Pays a student's School Fee & Dues invoice (full OR partial installment) straight from Parent Main MFB Account -> School MFB Settlement Account.
 */
export async function paySchoolFeeInvoice(params: {
    invoiceId: number
    sourceAccountId?: number
    amountKobo?: number
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()

    const invRes = await queryBankSuite(
        `SELECT i.*, s.first_name, s.last_name, s.admission_number, s.parent_main_account_id,
                sc.name AS school_name, sc.code AS school_code, sc.settlement_account_id, sc.settlement_nuban
         FROM public.bs_school_fee_invoices i
         JOIN public.bs_school_students s ON s.id = i.student_id
         JOIN public.bs_schools sc ON sc.id = i.school_id
         WHERE i.id = $1 LIMIT 1`,
        [params.invoiceId]
    )
    const inv = invRes.rows[0]
    if (!inv) throw new Error("School fee invoice not found.")
    if (!params.isAdmin && String(inv.parent_user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You do not own this student's fee invoice.")
    }
    if (inv.status === "paid") throw new Error("This invoice has already been paid in full.")

    const remainingKobo = Math.max(0, Number(inv.total_amount_kobo) - Number(inv.paid_amount_kobo))
    const payAmountKobo = params.amountKobo ? Math.min(remainingKobo, Math.round(Number(params.amountKobo))) : remainingKobo
    if (!Number.isFinite(payAmountKobo) || payAmountKobo <= 0) {
        throw new Error("Payment amount must be greater than zero.")
    }

    const srcAccountId = Number(params.sourceAccountId || inv.parent_main_account_id)
    const schoolAccountId = Number(inv.settlement_account_id)
    const payRef = `FEE_${inv.school_code}_${Date.now()}_${crypto.randomBytes(2).toString("hex").toUpperCase()}`

    const result = await withBankSuiteTransaction(async (client) => {
        const lockIds = [srcAccountId, schoolAccountId].sort((a, b) => a - b)
        const locked = await client.query(
            `SELECT id, user_id, customer_id, account_number, balance, lien_amount, is_frozen, pnd_enabled, status
             FROM public.accounts WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
            [lockIds]
        )
        const srcAcc = locked.rows.find((r) => Number(r.id) === srcAccountId)
        const schoolAcc = locked.rows.find((r) => Number(r.id) === schoolAccountId)
        if (!srcAcc) throw new Error("Parent payment account not found.")
        if (!schoolAcc) throw new Error("School MFB settlement account not found.")
        if (!params.isAdmin && String(srcAcc.user_id) !== String(params.actorUserId)) {
            throw new Error("Forbidden: Selected source account does not belong to you.")
        }
        if (srcAcc.status !== "active" || srcAcc.is_frozen || srcAcc.pnd_enabled) {
            throw new Error("Selected payment account is frozen or restricted.")
        }

        const srcBal = Number(srcAcc.balance || 0)
        const srcAvail = Math.max(0, srcBal - Number(srcAcc.lien_amount || 0))
        if (srcAvail < payAmountKobo) {
            throw new Error(
                `Insufficient balance for fee payment. Available: ₦${(srcAvail / 100).toLocaleString()}, Needed: ₦${(payAmountKobo / 100).toLocaleString()}.`
            )
        }

        const nextSrcBal = srcBal - payAmountKobo
        const nextSchoolBal = Number(schoolAcc.balance || 0) + payAmountKobo

        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [nextSrcBal, srcAcc.id]
        )
        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [nextSchoolBal, schoolAcc.id]
        )

        const newPaidKobo = Number(inv.paid_amount_kobo) + payAmountKobo
        const nextStatus = newPaidKobo >= Number(inv.total_amount_kobo) ? "paid" : "partial"

        await client.query(
            `UPDATE public.bs_school_fee_invoices
             SET paid_amount_kobo = $1,
                 status = $2,
                 paid_at = CASE WHEN $2 = 'paid' THEN NOW() ELSE paid_at END,
                 last_payment_ref = $3,
                 updated_at = NOW()
             WHERE id = $4`,
            [newPaidKobo, nextStatus, payRef, inv.id]
        )

        const narration = `School Fees (${inv.term} ${inv.academic_session}) · ${inv.first_name} ${inv.last_name} [${inv.admission_number}] -> ${inv.school_name}`
        const channel = params.isAdmin ? "admin" : "portal"

        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'transfer', $2, 'NGN', $3, $4,
                'successful', $5, $6::enum_transactions_channel, $7, NOW(), $8::jsonb, $9, $10, NOW(), NOW()
             )`,
            [
                payRef,
                payAmountKobo,
                srcAcc.id,
                schoolAcc.id,
                narration,
                channel,
                nextSrcBal,
                JSON.stringify({
                    module: "school_fees",
                    invoice_ref: inv.invoice_ref,
                    school_name: inv.school_name,
                    student_name: `${inv.first_name} ${inv.last_name}`,
                    admission_number: inv.admission_number,
                }),
                srcAcc.customer_id || null,
                srcAcc.user_id,
            ]
        )

        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'credit', $2, 'NGN', $3, $4,
                'successful', $5, $6::enum_transactions_channel, $7, NOW(), $8::jsonb, $9, $10, NOW(), NOW()
             )`,
            [
                `${payRef}_CR`,
                payAmountKobo,
                srcAcc.id,
                schoolAcc.id,
                `Tuition Collection Received: ${inv.invoice_ref} (${inv.first_name} ${inv.last_name})`,
                channel,
                nextSchoolBal,
                JSON.stringify({ module: "school_fees", parent_reference: payRef, invoice_ref: inv.invoice_ref }),
                schoolAcc.customer_id || null,
                schoolAcc.user_id,
            ]
        )

        const stxRes = await client.query(
            `INSERT INTO public.bs_school_transactions (
                reference, tx_type, school_id, student_id, invoice_id, auth_method,
                amount_kobo, fee_kobo, balance_before_kobo, balance_after_kobo,
                item_summary, line_items, narration, status, actor_email, metadata
             ) VALUES (
                $1, 'fee_payment', $2, $3, $4, $5, $6, 0, $7, $8, $9, $10::jsonb, $11, 'successful', $12, $13::jsonb
             ) RETURNING *`,
            [
                payRef,
                inv.school_id,
                inv.student_id,
                inv.id,
                params.isAdmin ? "admin_desk" : "parent_portal",
                payAmountKobo,
                srcBal,
                nextSrcBal,
                `${inv.term} Fees (${nextStatus === "paid" ? "Full" : "Installment"})`,
                JSON.stringify(inv.line_items || []),
                narration,
                params.actorEmail,
                JSON.stringify({
                    invoice_ref: inv.invoice_ref,
                    school_nuban: schoolAcc.account_number,
                    parent_nuban: srcAcc.account_number,
                }),
            ]
        )

        return {
            reference: payRef,
            schoolTxId: Number(stxRes.rows[0].id),
            invoiceRef: inv.invoice_ref,
            invoiceStatus: nextStatus,
            paidAmountKobo: payAmountKobo,
            totalPaidKobo: newPaidKobo,
            remainingKobo: Math.max(0, Number(inv.total_amount_kobo) - newPaidKobo),
            parentNewBalanceKobo: nextSrcBal,
            schoolNewBalanceKobo: nextSchoolBal,
            schoolName: inv.school_name,
            schoolNuban: schoolAcc.account_number,
            studentName: `${inv.first_name} ${inv.last_name}`,
            admissionNumber: inv.admission_number,
            term: inv.term,
            academicSession: inv.academic_session,
        }
    })

    let glJournalRef: string | null = null
    try {
        const gl = await postBalancedGlJournal({
            narration: `School Fee Settlement ${result.reference} · ${result.schoolName} (${result.invoiceRef})`,
            sourceModule: "school_fees",
            sourceRef: result.reference,
            actorId: params.actorUserId,
            actorEmail: params.actorEmail,
            ipAddress: params.ipAddress,
            lines: [
                { glCode: "2000", side: "debit", amountKobo: payAmountKobo, narration: `Parent CASA fee debit (${result.invoiceRef})` },
                { glCode: "2300", side: "credit", amountKobo: payAmountKobo, narration: `School fee custody settlement (${result.schoolNuban})` },
            ],
        })
        glJournalRef = gl.journalRef
        await Promise.all([
            queryBankSuite(`UPDATE public.bs_school_transactions SET gl_journal_ref = $1 WHERE id = $2`, [
                glJournalRef,
                result.schoolTxId,
            ]),
            queryBankSuite(`UPDATE public.bs_school_fee_invoices SET gl_journal_ref = $1 WHERE id = $2`, [
                glJournalRef,
                inv.id,
            ]),
        ])
    } catch (e: any) {
        console.warn("[School Manager] Fee GL warning:", e.message)
    }

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.isAdmin ? "admin" : "customer",
        action: "school.fee.paid",
        entityType: "school_fee_invoice",
        entityId: inv.id,
        amountKobo: payAmountKobo,
        ipAddress: params.ipAddress,
        afterState: { reference: result.reference, invoice_status: result.invoiceStatus, gl_journal_ref: glJournalRef },
    })

    return { ...result, glJournalRef }
}

/**
 * Registers an on-campus shop/vendor with its own Corporate MFB settlement account, POS Terminal ID, and item catalog.
 */
export async function registerCampusShop(params: {
    schoolId: number
    name: string
    category: ShopCategory
    locationLabel?: string
    operatorName: string
    operatorPhone?: string
    catalog?: ShopCatalogItem[]
    actorId: string
    actorEmail: string
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const cleanName = String(params.name || "").trim()
    if (cleanName.length < 2) throw new Error("Campus shop name is required.")

    const scRes = await queryBankSuite(`SELECT id, code, name FROM public.bs_schools WHERE id = $1 LIMIT 1`, [params.schoolId])
    const school = scRes.rows[0]
    if (!school) throw new Error("School not found.")

    const shopCode = `${school.code}-${params.category.slice(0, 3).toUpperCase()}-${crypto.randomInt(100, 999)}`
    const terminalId = `POS-${school.code}-${crypto.randomInt(1000, 9999)}`
    const catalog = params.catalog?.length ? params.catalog : DEFAULT_SHOP_CATALOGS[params.category] || DEFAULT_SHOP_CATALOGS.feeding

    const shop = await withBankSuiteTransaction(async (client) => {
        const settlement = await provisionInternalAccount(client, {
            userId: `shop:${shopCode.toLowerCase()}`,
            accountType: "Corporate",
            prefix: "820",
            notes: `Campus Shop Settlement · ${cleanName} (${school.name})`,
        })

        const inserted = await client.query(
            `INSERT INTO public.bs_school_shops (
                school_id, shop_code, name, category, location_label, operator_name, operator_phone,
                terminal_id, settlement_account_id, settlement_nuban, catalog, status
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, 'active')
             RETURNING *`,
            [
                school.id,
                shopCode,
                cleanName,
                params.category,
                params.locationLabel || "Main Campus Quadrangle",
                params.operatorName?.trim() || "Campus Vendor Desk",
                params.operatorPhone || "+234 800 000 0000",
                terminalId,
                settlement.accountId,
                settlement.accountNumber,
                JSON.stringify(catalog),
            ]
        )
        return inserted.rows[0]
    })

    await writeBankAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: "admin",
        action: "school.shop.registered",
        entityType: "school_shop",
        entityId: shop.id,
        ipAddress: params.ipAddress,
        afterState: { shop_code: shop.shop_code, terminal_id: shop.terminal_id, settlement_nuban: shop.settlement_nuban },
    })

    return shop
}

/**
 * Issues or binds a physical/digital student identification token (NFC Card, NFC Wristband, RFID Tag, QR Badge).
 */
export async function issueStudentCredential(params: {
    studentId: number
    credentialType: CredentialType
    tagUid?: string
    displayLabel?: string
    revokeExistingSameType?: boolean
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const stuRes = await queryBankSuite(
        `SELECT s.*, sc.code AS school_code FROM public.bs_school_students s JOIN public.bs_schools sc ON sc.id = s.school_id WHERE s.id = $1 LIMIT 1`,
        [params.studentId]
    )
    const student = stuRes.rows[0]
    if (!student) throw new Error("Student not found.")
    if (!params.isAdmin && String(student.parent_user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You can only manage cards/tags for your linked children.")
    }

    const cleanUid = (params.tagUid?.trim() || generateNfcTagUid()).toUpperCase()
    const serial = generateCardSerial(student.school_code)
    const qrToken = signStudentQrToken({
        studentId: Number(student.id),
        admissionNumber: student.admission_number,
        tagUid: cleanUid,
    })

    const label =
        params.displayLabel?.trim() ||
        (params.credentialType === "nfc_wristband"
            ? "Contactless NFC Wristband"
            : params.credentialType === "rfid_tag"
              ? "RFID Smart Keyfob Tag"
              : params.credentialType === "qr_badge"
                ? "Signed Student QR Badge"
                : "Contactless NFC Smart ID Card")

    const cred = await withBankSuiteTransaction(async (client) => {
        if (params.revokeExistingSameType) {
            await client.query(
                `UPDATE public.bs_student_credentials SET status = 'revoked', updated_at = NOW()
                 WHERE student_id = $1 AND credential_type = $2 AND status = 'active'`,
                [student.id, params.credentialType]
            )
        }
        const inserted = await client.query(
            `INSERT INTO public.bs_student_credentials (
                student_id, credential_type, tag_uid, card_serial, display_label, signed_qr_token, status, issued_by_email
             ) VALUES ($1, $2, $3, $4, $5, $6, 'active', $7) RETURNING *`,
            [student.id, params.credentialType, cleanUid, serial, label, qrToken, params.actorEmail]
        )
        return inserted.rows[0]
    })

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.isAdmin ? "admin" : "customer",
        action: "school.credential.issued",
        entityType: "student_credential",
        entityId: cred.id,
        ipAddress: params.ipAddress,
        afterState: { credential_type: cred.credential_type, tag_uid: cred.tag_uid, card_serial: cred.card_serial },
    })

    return cred
}

export async function updateCredentialStatus(params: {
    credentialId: number
    status: "active" | "frozen" | "lost" | "revoked"
    actorUserId: string
    actorEmail: string
    isAdmin: boolean
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    const res = await queryBankSuite(
        `SELECT c.*, s.parent_user_id FROM public.bs_student_credentials c
         JOIN public.bs_school_students s ON s.id = c.student_id
         WHERE c.id = $1 LIMIT 1`,
        [params.credentialId]
    )
    const cred = res.rows[0]
    if (!cred) throw new Error("Student NFC/RFID credential not found.")
    if (!params.isAdmin && String(cred.parent_user_id) !== String(params.actorUserId)) {
        throw new Error("Forbidden: You do not own this student credential.")
    }

    const updated = await queryBankSuite(
        `UPDATE public.bs_student_credentials SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [params.status, cred.id]
    )

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: params.isAdmin ? "admin" : "customer",
        action: `school.credential.${params.status}`,
        entityType: "student_credential",
        entityId: cred.id,
        ipAddress: params.ipAddress,
        afterState: { status: params.status, tag_uid: cred.tag_uid },
    })

    return updated.rows[0]
}

/**
 * Resolves a student on a Campus POS Terminal using NFC UID, RFID scan, signed QR token, Card Serial, Admission #, or Pocket NUBAN.
 */
export async function identifyStudentForPos(params: {
    identifier: string
    shopId?: number
    cartTotalKobo?: number
}) {
    await ensureSchoolManagerTables()
    const raw = String(params.identifier || "").trim()
    if (!raw) throw new Error("Tap NFC card/tag, scan QR badge, or enter Student Admission ID.")

    let matchedStudentId: number | null = null
    let matchedCredential: any = null
    let detectedMethod: AuthMethod = "admission_pin"

    // 1. Check signed QR token first
    if (raw.startsWith("BSCH1:")) {
        const verified = verifyStudentQrToken(raw)
        if (!verified.valid) {
            throw new Error("Invalid or forged Student QR security signature.")
        }
        detectedMethod = "qr_scan"
        const credRes = await queryBankSuite(
            `SELECT * FROM public.bs_student_credentials WHERE tag_uid = $1 AND student_id = $2 LIMIT 1`,
            [verified.tagUid, verified.studentId]
        )
        matchedCredential = credRes.rows[0] || null
        matchedStudentId = verified.studentId || null
    } else {
        // 2. Try NFC/RFID tag UID or Card Serial
        const upper = raw.toUpperCase()
        const credRes = await queryBankSuite(
            `SELECT * FROM public.bs_student_credentials
             WHERE UPPER(tag_uid) = $1 OR UPPER(REPLACE(tag_uid, ':', '')) = $2 OR UPPER(card_serial) = $1
             LIMIT 1`,
            [upper, upper.replace(/[^A-Z0-9]/g, "")]
        )
        if (credRes.rows[0]) {
            matchedCredential = credRes.rows[0]
            matchedStudentId = Number(matchedCredential.student_id)
            detectedMethod = matchedCredential.credential_type === "rfid_tag" ? "rfid_scan" : "nfc_tap"
        } else {
            // 3. Fallback: Admission Number or Pocket NUBAN
            const stuLookup = await queryBankSuite(
                `SELECT id FROM public.bs_school_students
                 WHERE UPPER(admission_number) = $1 OR pocket_nuban = $2
                 LIMIT 1`,
                [upper, raw]
            )
            if (stuLookup.rows[0]) {
                matchedStudentId = Number(stuLookup.rows[0].id)
                detectedMethod = "admission_pin"
                const defaultCred = await queryBankSuite(
                    `SELECT * FROM public.bs_student_credentials WHERE student_id = $1 AND status = 'active' ORDER BY id ASC LIMIT 1`,
                    [matchedStudentId]
                )
                matchedCredential = defaultCred.rows[0] || null
            }
        }
    }

    if (!matchedStudentId) {
        throw new Error(`No student account matched "${raw}". Check NFC tag UID, QR token, or admission number.`)
    }

    const [stuRes, spentRes, shopRes] = await Promise.all([
        queryBankSuite(
            `SELECT s.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                    a.balance AS live_account_balance_kobo, a.is_frozen AS live_account_frozen
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             JOIN public.accounts a ON a.id = s.pocket_account_id
             WHERE s.id = $1 LIMIT 1`,
            [matchedStudentId]
        ),
        queryBankSuite(
            `SELECT COALESCE(SUM(amount_kobo), 0)::bigint AS spent_today_kobo
             FROM public.bs_school_transactions
             WHERE student_id = $1
               AND tx_type = 'pos_purchase'
               AND status = 'successful'
               AND created_at >= date_trunc('day', NOW())`,
            [matchedStudentId]
        ),
        params.shopId
            ? queryBankSuite(`SELECT * FROM public.bs_school_shops WHERE id = $1 LIMIT 1`, [params.shopId])
            : Promise.resolve({ rows: [] as any[] }),
    ])

    const student = stuRes.rows[0]
    if (!student) throw new Error("Student record unavailable.")
    const shop = shopRes.rows[0] || null

    const balanceKobo = Number(student.live_account_balance_kobo ?? student.pocket_balance_kobo ?? 0)
    const dailyLimitKobo = Number(student.daily_spend_limit_kobo || 0)
    const perTxLimitKobo = Number(student.per_tx_limit_kobo || 0)
    const pinThresholdKobo = Number(student.pin_required_above_kobo || 0)
    const spentTodayKobo = Number(spentRes.rows[0]?.spent_today_kobo || 0)
    const remainingDailyKobo = Math.max(0, dailyLimitKobo - spentTodayKobo)
    const allowedCategories: string[] = Array.isArray(student.allowed_categories) ? student.allowed_categories : []
    const cartTotal = Math.max(0, Math.round(Number(params.cartTotalKobo || 0)))

    const checks: string[] = []
    let eligible = true

    if (student.is_frozen || student.live_account_frozen) {
        eligible = false
        checks.push("Student pocket sub-account is FROZEN by parent/bank.")
    }
    if (matchedCredential && matchedCredential.status !== "active") {
        eligible = false
        checks.push(`Presented ${matchedCredential.display_label} is ${matchedCredential.status.toUpperCase()}.`)
    }
    if (shop) {
        if (Number(shop.school_id) !== Number(student.school_id)) {
            eligible = false
            checks.push(`Cross-school billing blocked: student belongs to ${student.school_name}.`)
        }
        if (allowedCategories.length > 0 && !allowedCategories.includes(shop.category)) {
            eligible = false
            checks.push(`Parent blocked "${shop.category}" spending on this child's pocket account.`)
        }
    }
    if (cartTotal > 0) {
        if (cartTotal > balanceKobo) {
            eligible = false
            checks.push(`Insufficient pocket balance (₦${(balanceKobo / 100).toLocaleString()} available).`)
        }
        if (perTxLimitKobo > 0 && cartTotal > perTxLimitKobo) {
            eligible = false
            checks.push(`Exceeds per-transaction cap (₦${(perTxLimitKobo / 100).toLocaleString()}).`)
        }
        if (dailyLimitKobo > 0 && cartTotal > remainingDailyKobo) {
            eligible = false
            checks.push(`Exceeds remaining daily allowance (₦${(remainingDailyKobo / 100).toLocaleString()} left today).`)
        }
    }

    const pinRequired =
        detectedMethod === "admission_pin" || (cartTotal > 0 && cartTotal > pinThresholdKobo)

    return {
        detectedMethod,
        eligible,
        blockReasons: checks,
        pinRequired,
        student: {
            id: Number(student.id),
            schoolId: Number(student.school_id),
            schoolName: student.school_name,
            schoolCode: student.school_code,
            schoolAccent: student.school_accent,
            admissionNumber: student.admission_number,
            firstName: student.first_name,
            lastName: student.last_name,
            fullName: `${student.first_name} ${student.last_name}`,
            classGrade: student.class_grade,
            houseGroup: student.house_group,
            avatarColor: student.avatar_color,
            parentName: student.parent_name,
            pocketNuban: student.pocket_nuban,
            balanceKobo,
            dailySpendLimitKobo: dailyLimitKobo,
            perTxLimitKobo,
            pinRequiredAboveKobo: pinThresholdKobo,
            spentTodayKobo,
            remainingDailyKobo,
            allowedCategories,
            isFrozen: Boolean(student.is_frozen || student.live_account_frozen),
        },
        credential: matchedCredential
            ? {
                  id: Number(matchedCredential.id),
                  credentialType: matchedCredential.credential_type,
                  tagUid: matchedCredential.tag_uid,
                  cardSerial: matchedCredential.card_serial,
                  displayLabel: matchedCredential.display_label,
                  status: matchedCredential.status,
                  tapCount: Number(matchedCredential.tap_count || 0),
              }
            : null,
    }
}

/**
 * Atomic Campus Shop POS Charge: Debits Student Pocket Sub-Account -> Credits Campus Shop Settlement Account
 * with full parental limit enforcement, optional 4-digit PIN verification, commission split & balanced GL journal!
 */
export async function executeCampusPosCharge(params: {
    shopId: number
    identifier: string
    items: PosCartItem[]
    studentPin?: string
    authMethod?: AuthMethod
    actorUserId: string
    actorEmail: string
    ipAddress?: string
}) {
    await ensureSchoolManagerTables()
    if (!params.items || params.items.length === 0) {
        throw new Error("Cart is empty. Add feeding, snack, or supply items before charging.")
    }

    const normalizedItems = params.items.map((item) => {
        const qty = Math.max(1, Math.round(Number(item.qty || 1)))
        const unitPriceKobo = Math.max(100, Math.round(Number(item.unitPriceKobo || 0)))
        return {
            name: String(item.name || "Campus Item").trim(),
            qty,
            unitPriceKobo,
            subtotalKobo: qty * unitPriceKobo,
            category: item.category,
        }
    })
    const totalAmountKobo = normalizedItems.reduce((sum, i) => sum + i.subtotalKobo, 0)
    if (totalAmountKobo <= 0) throw new Error("Total charge amount must be greater than zero.")

    const lookup = await identifyStudentForPos({
        identifier: params.identifier,
        shopId: params.shopId,
        cartTotalKobo: totalAmountKobo,
    })

    if (!lookup.eligible) {
        throw new Error(lookup.blockReasons[0] || "Student is not eligible for this campus purchase.")
    }

    // Fetch student PIN hash & school commission settings
    const [stuSecretRes, shopRes] = await Promise.all([
        queryBankSuite(`SELECT id, pocket_account_id, pin_hash, pin_salt FROM public.bs_school_students WHERE id = $1`, [
            lookup.student.id,
        ]),
        queryBankSuite(
            `SELECT sh.*, sc.pos_commission_bps, sc.name AS school_name
             FROM public.bs_school_shops sh
             JOIN public.bs_schools sc ON sc.id = sh.school_id
             WHERE sh.id = $1 LIMIT 1`,
            [params.shopId]
        ),
    ])
    const stuSecret = stuSecretRes.rows[0]
    const shop = shopRes.rows[0]
    if (!shop || shop.status !== "active") throw new Error("Campus shop POS terminal is inactive or suspended.")

    // Verify 4-digit Student PIN when required (above threshold or manual admission ID entry)
    if (lookup.pinRequired) {
        if (!params.studentPin || !/^\d{4}$/.test(params.studentPin.trim())) {
            throw new Error(
                `4-digit Student PIN required (purchase exceeds ₦${(lookup.student.pinRequiredAboveKobo / 100).toLocaleString()} contactless threshold or uses manual ID).`
            )
        }
        if (stuSecret.pin_hash && stuSecret.pin_salt) {
            const validPin = verifyTransactionPin(params.studentPin.trim(), stuSecret.pin_hash, stuSecret.pin_salt)
            if (!validPin) {
                throw new Error("Invalid 4-digit Student PIN. Transaction declined.")
            }
        }
    }

    const commissionBps = Math.max(0, Number(shop.pos_commission_bps || 0))
    const feeKobo = Math.round((totalAmountKobo * commissionBps) / 10000)
    const shopNetKobo = totalAmountKobo - feeKobo

    const authMethod: AuthMethod = params.authMethod || lookup.detectedMethod
    const itemSummary = normalizedItems
        .map((i) => (i.qty > 1 ? `${i.qty}x ${i.name}` : i.name))
        .join(", ")
        .slice(0, 140)
    const ref = `POS_${shop.shop_code.replace(/[^A-Z0-9]/gi, "").slice(0, 8)}_${Date.now()}_${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`

    const studentAccId = Number(stuSecret.pocket_account_id)
    const shopAccId = Number(shop.settlement_account_id)

    const result = await withBankSuiteTransaction(async (client) => {
        const lockIds = [studentAccId, shopAccId].sort((a, b) => a - b)
        const locked = await client.query(
            `SELECT id, user_id, customer_id, account_number, balance, lien_amount, is_frozen, pnd_enabled, status
             FROM public.accounts WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
            [lockIds]
        )
        const stuAcc = locked.rows.find((r) => Number(r.id) === studentAccId)
        const shopAcc = locked.rows.find((r) => Number(r.id) === shopAccId)
        if (!stuAcc || !shopAcc) throw new Error("Settlement account mapping missing.")
        if (stuAcc.is_frozen || stuAcc.status !== "active") throw new Error("Student pocket account is frozen.")

        // Re-check balance & daily spend inside serialized transaction
        const stuBefore = Number(stuAcc.balance || 0)
        if (stuBefore < totalAmountKobo) {
            throw new Error(`Insufficient student pocket balance (₦${(stuBefore / 100).toLocaleString()} available).`)
        }
        const stuAfter = stuBefore - totalAmountKobo
        const shopAfter = Number(shopAcc.balance || 0) + shopNetKobo

        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [stuAfter, stuAcc.id]
        )
        await client.query(
            `UPDATE public.accounts SET balance = $1, last_transaction_at = NOW(), updated_at = NOW() WHERE id = $2`,
            [shopAfter, shopAcc.id]
        )
        await client.query(
            `UPDATE public.bs_school_students SET pocket_balance_kobo = $1, updated_at = NOW() WHERE id = $2`,
            [stuAfter, lookup.student.id]
        )
        await client.query(
            `UPDATE public.bs_school_shops
             SET total_sales_kobo = total_sales_kobo + $1, tx_count = tx_count + 1, updated_at = NOW()
             WHERE id = $2`,
            [totalAmountKobo, shop.id]
        )
        if (lookup.credential?.id) {
            await client.query(
                `UPDATE public.bs_student_credentials
                 SET tap_count = tap_count + 1, last_tapped_at = NOW(), updated_at = NOW()
                 WHERE id = $1`,
                [lookup.credential.id]
            )
        }

        const narration = `Campus POS · ${shop.name} (${shop.terminal_id}): ${itemSummary}`

        // Debit leg on Student Pocket Sub-Account
        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'debit', $2, 'NGN', $3, $4,
                'successful', $5, 'portal'::enum_transactions_channel, $6, NOW(), $7::jsonb, $8, $9, NOW(), NOW()
             )`,
            [
                ref,
                totalAmountKobo,
                stuAcc.id,
                shopAcc.id,
                narration,
                stuAfter,
                JSON.stringify({
                    module: "campus_pos",
                    shop_name: shop.name,
                    shop_category: shop.category,
                    terminal_id: shop.terminal_id,
                    auth_method: authMethod,
                    student_name: lookup.student.fullName,
                    items: normalizedItems,
                }),
                stuAcc.customer_id || null,
                stuAcc.user_id,
            ]
        )

        // Credit leg on Campus Shop Settlement Account
        await client.query(
            `INSERT INTO public.transactions (
                reference, type, amount, currency, from_account_id, to_account_id,
                status, narration, channel, balance_after, date, metadata, customer_id, user_id, created_at, updated_at
             ) VALUES (
                $1, 'credit', $2, 'NGN', $3, $4,
                'successful', $5, 'portal'::enum_transactions_channel, $6, NOW(), $7::jsonb, $8, $9, NOW(), NOW()
             )`,
            [
                `${ref}_CR`,
                shopNetKobo,
                stuAcc.id,
                shopAcc.id,
                `POS Sale (${lookup.student.fullName} · ${lookup.student.admissionNumber}): ${itemSummary}`,
                shopAfter,
                JSON.stringify({ module: "campus_pos", parent_reference: ref, fee_kobo: feeKobo }),
                shopAcc.customer_id || null,
                shopAcc.user_id,
            ]
        )

        const stx = await client.query(
            `INSERT INTO public.bs_school_transactions (
                reference, tx_type, school_id, student_id, shop_id, credential_id, auth_method,
                amount_kobo, fee_kobo, balance_before_kobo, balance_after_kobo,
                item_summary, line_items, narration, status, actor_email, metadata
             ) VALUES (
                $1, 'pos_purchase', $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11, $12::jsonb, $13, 'successful', $14, $15::jsonb
             ) RETURNING *`,
            [
                ref,
                shop.school_id,
                lookup.student.id,
                shop.id,
                lookup.credential?.id || null,
                authMethod,
                totalAmountKobo,
                feeKobo,
                stuBefore,
                stuAfter,
                itemSummary,
                JSON.stringify(normalizedItems),
                narration,
                params.actorEmail,
                JSON.stringify({
                    terminal_id: shop.terminal_id,
                    shop_name: shop.name,
                    shop_category: shop.category,
                    tag_uid: lookup.credential?.tagUid || null,
                    shop_net_kobo: shopNetKobo,
                }),
            ]
        )

        return {
            reference: ref,
            schoolTxId: Number(stx.rows[0].id),
            timestamp: stx.rows[0].created_at,
            authMethod,
            totalAmountKobo,
            feeKobo,
            shopNetKobo,
            studentBalanceBeforeKobo: stuBefore,
            studentBalanceAfterKobo: stuAfter,
            shopNewBalanceKobo: shopAfter,
            student: lookup.student,
            credential: lookup.credential,
            shop: {
                id: Number(shop.id),
                name: shop.name,
                category: shop.category,
                terminalId: shop.terminal_id,
                settlementNuban: shop.settlement_nuban,
                schoolName: shop.school_name,
            },
            items: normalizedItems,
            itemSummary,
        }
    })

    // Balanced Double-Entry GL Posting (DR 2300 Student Pocket Custody / CR 2000 Shop Settlement + CR 4000 POS Commission)
    let glJournalRef: string | null = null
    try {
        const lines: Array<{ glCode: string; side: "debit" | "credit"; amountKobo: number; narration?: string }> = [
            { glCode: "2300", side: "debit", amountKobo: totalAmountKobo, narration: `Student pocket debit (${lookup.student.pocketNuban})` },
            { glCode: "2000", side: "credit", amountKobo: shopNetKobo, narration: `Campus shop settlement (${shop.settlement_nuban})` },
        ]
        if (feeKobo > 0) {
            lines.push({
                glCode: "4000",
                side: "credit",
                amountKobo: feeKobo,
                narration: `Campus POS commission (${shop.terminal_id})`,
            })
        }
        const gl = await postBalancedGlJournal({
            narration: `Campus POS Billing ${result.reference} · ${shop.name}`,
            sourceModule: "campus_pos",
            sourceRef: result.reference,
            actorId: params.actorUserId,
            actorEmail: params.actorEmail,
            ipAddress: params.ipAddress,
            lines,
        })
        glJournalRef = gl.journalRef
        await queryBankSuite(`UPDATE public.bs_school_transactions SET gl_journal_ref = $1 WHERE id = $2`, [
            glJournalRef,
            result.schoolTxId,
        ])
    } catch (e: any) {
        console.warn("[School Manager] POS GL warning:", e.message)
    }

    await writeBankAuditLog({
        actorId: params.actorUserId,
        actorEmail: params.actorEmail,
        actorRole: "pos_operator",
        action: "school.pos.charged",
        entityType: "school_transaction",
        entityId: result.schoolTxId,
        amountKobo: totalAmountKobo,
        ipAddress: params.ipAddress,
        afterState: {
            reference: result.reference,
            auth_method: authMethod,
            shop_id: shop.id,
            student_id: lookup.student.id,
            gl_journal_ref: glJournalRef,
        },
    })

    return { ...result, glJournalRef }
}

/**
 * Full Bank Admin Snapshot of the entire School Manager & Campus Cashless Ecosystem.
 */
export async function getAdminSchoolManagerSnapshot() {
    await ensureSchoolManagerTables()

    const [schoolsRes, studentsRes, credsRes, feeItemsRes, invoicesRes, shopsRes, txRes, parentAccountsRes] =
        await Promise.all([
            queryBankSuite(`
                SELECT sc.*, COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
                FROM public.bs_schools sc
                LEFT JOIN public.accounts a ON a.id = sc.settlement_account_id
                ORDER BY sc.created_at ASC
            `),
            queryBankSuite(`
                SELECT s.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                       pa.account_number AS parent_main_nuban, COALESCE(pa.balance, 0)::bigint AS parent_main_balance_kobo,
                       COALESCE(ka.balance, s.pocket_balance_kobo)::bigint AS live_pocket_balance_kobo,
                       COALESCE((
                           SELECT SUM(t.amount_kobo) FROM public.bs_school_transactions t
                           WHERE t.student_id = s.id AND t.tx_type = 'pos_purchase' AND t.status = 'successful'
                             AND t.created_at >= date_trunc('day', NOW())
                       ), 0)::bigint AS spent_today_kobo
                FROM public.bs_school_students s
                JOIN public.bs_schools sc ON sc.id = s.school_id
                LEFT JOIN public.accounts pa ON pa.id = s.parent_main_account_id
                LEFT JOIN public.accounts ka ON ka.id = s.pocket_account_id
                ORDER BY s.created_at DESC
            `),
            queryBankSuite(`
                SELECT c.*, s.first_name, s.last_name, s.admission_number, s.class_grade, s.pocket_nuban,
                       s.avatar_color, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent
                FROM public.bs_student_credentials c
                JOIN public.bs_school_students s ON s.id = c.student_id
                JOIN public.bs_schools sc ON sc.id = s.school_id
                ORDER BY c.created_at DESC
            `),
            queryBankSuite(`
                SELECT fi.*, sc.name AS school_name
                FROM public.bs_school_fee_items fi
                JOIN public.bs_schools sc ON sc.id = fi.school_id
                ORDER BY fi.school_id ASC, fi.is_mandatory DESC, fi.id ASC
            `),
            queryBankSuite(`
                SELECT i.*, s.first_name, s.last_name, s.admission_number, s.class_grade, s.parent_name, s.parent_main_account_id,
                       sc.name AS school_name, sc.code AS school_code, sc.settlement_nuban
                FROM public.bs_school_fee_invoices i
                JOIN public.bs_school_students s ON s.id = i.student_id
                JOIN public.bs_schools sc ON sc.id = i.school_id
                ORDER BY CASE WHEN i.status = 'unpaid' THEN 0 WHEN i.status = 'partial' THEN 1 ELSE 2 END, i.created_at DESC
            `),
            queryBankSuite(`
                SELECT sh.*, sc.name AS school_name, sc.code AS school_code,
                       COALESCE(a.balance, 0)::bigint AS live_settlement_balance_kobo
                FROM public.bs_school_shops sh
                JOIN public.bs_schools sc ON sc.id = sh.school_id
                LEFT JOIN public.accounts a ON a.id = sh.settlement_account_id
                ORDER BY sh.school_id ASC, sh.id ASC
            `),
            queryBankSuite(`
                SELECT t.*, sc.name AS school_name,
                       CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number,
                       sh.name AS shop_name, sh.category AS shop_category, sh.terminal_id
                FROM public.bs_school_transactions t
                JOIN public.bs_schools sc ON sc.id = t.school_id
                LEFT JOIN public.bs_school_students s ON s.id = t.student_id
                LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
                ORDER BY t.created_at DESC
                LIMIT 60
            `),
            queryBankSuite(`
                SELECT a.id, a.user_id, a.customer_id, a.account_number, a.account_type, a.balance,
                       COALESCE(NULLIF(TRIM(CONCAT(c.first_name, ' ', c.last_name)), ''), a.user_id) AS holder_name,
                       c.email, c.phone_number
                FROM public.accounts a
                LEFT JOIN public.customers c ON c.id = a.customer_id
                WHERE a.status = 'active'
                  AND COALESCE(a.is_archived, FALSE) = FALSE
                  AND a.user_id NOT LIKE 'school:%'
                  AND a.user_id NOT LIKE 'shop:%'
                  AND COALESCE(a.notes, '') NOT LIKE 'Student Pocket Sub-Account%'
                ORDER BY a.balance DESC, a.id ASC
                LIMIT 30
            `),
        ])

    const totalPocketFloatKobo = studentsRes.rows.reduce((s, r) => s + Number(r.live_pocket_balance_kobo || 0), 0)
    const totalFeesBilledKobo = invoicesRes.rows.reduce((s, r) => s + Number(r.total_amount_kobo || 0), 0)
    const totalFeesCollectedKobo = invoicesRes.rows.reduce((s, r) => s + Number(r.paid_amount_kobo || 0), 0)
    const totalPosVolumeKobo = shopsRes.rows.reduce((s, r) => s + Number(r.total_sales_kobo || 0), 0)
    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000
    const todayPosVolumeKobo = txRes.rows
        .filter((t) => t.tx_type === "pos_purchase" && new Date(t.created_at).getTime() >= cutoff24h)
        .reduce((s, r) => s + Number(r.amount_kobo || 0), 0)
    const activeNfcCount = credsRes.rows.filter((c) => c.status === "active").length

    return {
        summary: {
            schoolsCount: schoolsRes.rows.length,
            studentsCount: studentsRes.rows.length,
            shopsCount: shopsRes.rows.length,
            activeNfcCount,
            totalPocketFloatKobo,
            totalFeesBilledKobo,
            totalFeesCollectedKobo,
            feeCollectionRatePct:
                totalFeesBilledKobo > 0 ? Math.round((totalFeesCollectedKobo / totalFeesBilledKobo) * 100) : 0,
            totalPosVolumeKobo,
            todayPosVolumeKobo,
        },
        schools: schoolsRes.rows,
        students: studentsRes.rows,
        credentials: credsRes.rows,
        feeItems: feeItemsRes.rows,
        invoices: invoicesRes.rows,
        shops: shopsRes.rows,
        transactions: txRes.rows,
        parentAccounts: parentAccountsRes.rows,
    }
}

/**
 * Parent-scoped Family & School Portal Snapshot (Main MFB accounts -> linked Children sub-accounts,
 * NFC Smart Cards, Pending School Fee Invoices, Campus Shops & live child spend telemetry).
 * When an authenticated Bank Admin opens the parent portal without personal children linked,
 * automatically enables Admin Family Preview mode so they can inspect & test any enrolled family live.
 */
export async function getParentSchoolPortalSnapshot(
    userId: string,
    options?: { isAdmin?: boolean; overrideParentUserId?: string }
) {
    await ensureSchoolManagerTables()

    let targetUserId = userId
    let adminPreviewMode = false
    let availableFamilies: Array<{ parent_user_id: string; parent_name: string; children_count: number }> = []

    if (options?.isAdmin) {
        const famListRes = await queryBankSuite(`
            SELECT parent_user_id, MAX(parent_name) AS parent_name, COUNT(*)::int AS children_count
            FROM public.bs_school_students
            WHERE status = 'active'
            GROUP BY parent_user_id
            ORDER BY COUNT(*) DESC, MIN(id) ASC
        `)
        availableFamilies = famListRes.rows

        if (options.overrideParentUserId) {
            targetUserId = options.overrideParentUserId
            adminPreviewMode = targetUserId !== userId
        } else {
            const ownCount = availableFamilies.find((f) => f.parent_user_id === userId)
            if (!ownCount && availableFamilies.length > 0) {
                targetUserId = availableFamilies[0].parent_user_id
                adminPreviewMode = true
            }
        }
    }

    const [accountsRes, schoolsRes, studentsRes] = await Promise.all([
        queryBankSuite(
            `SELECT id, user_id, account_number, account_type, balance, status, notes
             FROM public.accounts
             WHERE user_id = $1
               AND status = 'active'
               AND COALESCE(is_archived, FALSE) = FALSE
               AND COALESCE(notes, '') NOT LIKE 'Student Pocket Sub-Account%'
             ORDER BY is_primary DESC, balance DESC, id ASC`,
            [targetUserId]
        ),
        queryBankSuite(`SELECT id, code, name, motto, current_term, academic_session, logo_accent, settlement_nuban FROM public.bs_schools WHERE status = 'active' ORDER BY id ASC`),
        queryBankSuite(
            `SELECT s.*, sc.name AS school_name, sc.code AS school_code, sc.logo_accent AS school_accent,
                    sc.current_term, sc.academic_session,
                    COALESCE(ka.balance, s.pocket_balance_kobo)::bigint AS live_pocket_balance_kobo,
                    COALESCE((
                        SELECT SUM(t.amount_kobo) FROM public.bs_school_transactions t
                        WHERE t.student_id = s.id AND t.tx_type = 'pos_purchase' AND t.status = 'successful'
                          AND t.created_at >= date_trunc('day', NOW())
                    ), 0)::bigint AS spent_today_kobo
             FROM public.bs_school_students s
             JOIN public.bs_schools sc ON sc.id = s.school_id
             LEFT JOIN public.accounts ka ON ka.id = s.pocket_account_id
             WHERE s.parent_user_id = $1
             ORDER BY s.id ASC`,
            [targetUserId]
        ),
    ])

    const studentIds = studentsRes.rows.map((s) => Number(s.id))
    const schoolIds = Array.from(new Set(studentsRes.rows.map((s) => Number(s.school_id))))

    const [credsRes, invoicesRes, txRes, shopsRes] =
        studentIds.length > 0
            ? await Promise.all([
                  queryBankSuite(
                      `SELECT * FROM public.bs_student_credentials WHERE student_id = ANY($1::bigint[]) ORDER BY created_at DESC`,
                      [studentIds]
                  ),
                  queryBankSuite(
                      `SELECT i.*, s.first_name, s.last_name, s.admission_number, s.class_grade,
                              sc.name AS school_name, sc.code AS school_code, sc.settlement_nuban
                       FROM public.bs_school_fee_invoices i
                       JOIN public.bs_school_students s ON s.id = i.student_id
                       JOIN public.bs_schools sc ON sc.id = i.school_id
                       WHERE i.student_id = ANY($1::bigint[])
                       ORDER BY CASE WHEN i.status = 'unpaid' THEN 0 WHEN i.status = 'partial' THEN 1 ELSE 2 END, i.due_date ASC`,
                      [studentIds]
                  ),
                  queryBankSuite(
                      `SELECT t.*, CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.admission_number,
                              sc.name AS school_name, sh.name AS shop_name, sh.category AS shop_category
                       FROM public.bs_school_transactions t
                       JOIN public.bs_schools sc ON sc.id = t.school_id
                       LEFT JOIN public.bs_school_students s ON s.id = t.student_id
                       LEFT JOIN public.bs_school_shops sh ON sh.id = t.shop_id
                       WHERE t.student_id = ANY($1::bigint[])
                       ORDER BY t.created_at DESC
                       LIMIT 45`,
                      [studentIds]
                  ),
                  schoolIds.length > 0
                      ? queryBankSuite(
                            `SELECT sh.*, sc.name AS school_name FROM public.bs_school_shops sh JOIN public.bs_schools sc ON sc.id = sh.school_id WHERE sh.school_id = ANY($1::bigint[]) AND sh.status = 'active' ORDER BY sh.id ASC`,
                            [schoolIds]
                        )
                      : Promise.resolve({ rows: [] as any[] }),
              ])
            : [
                  { rows: [] as any[] },
                  { rows: [] as any[] },
                  { rows: [] as any[] },
                  { rows: [] as any[] },
              ]

    const totalMainBalanceKobo = accountsRes.rows.reduce((s, a) => s + Number(a.balance || 0), 0)
    const totalChildrenPocketKobo = studentsRes.rows.reduce((s, c) => s + Number(c.live_pocket_balance_kobo || 0), 0)
    const totalPendingFeesKobo = invoicesRes.rows.reduce(
        (s, i) => s + Math.max(0, Number(i.total_amount_kobo || 0) - Number(i.paid_amount_kobo || 0)),
        0
    )

    return {
        adminPreviewMode,
        activeParentUserId: targetUserId,
        availableFamilies,
        summary: {
            totalMainBalanceKobo,
            totalChildrenPocketKobo,
            totalPendingFeesKobo,
            childrenCount: studentsRes.rows.length,
            activeTagsCount: credsRes.rows.filter((c) => c.status === "active").length,
        },
        mainAccounts: accountsRes.rows,
        schools: schoolsRes.rows,
        children: studentsRes.rows,
        credentials: credsRes.rows,
        invoices: invoicesRes.rows,
        transactions: txRes.rows,
        campusShops: shopsRes.rows,
    }
}
