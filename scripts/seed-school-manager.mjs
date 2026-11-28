import crypto from "crypto"
import { createRequire } from "module"

const require = createRequire(import.meta.url)
const { Pool } = require("pg")

const connString = process.env.DATABASE_URI || process.env.POSTGRES_URL
if (!connString) {
    console.error("DATABASE_URI or POSTGRES_URL not set.")
    process.exit(1)
}

const isLocal = connString.includes("localhost") || connString.includes("127.0.0.1")
const pool = new Pool({
    connectionString: connString,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
})

const QR_SECRET =
    process.env.SCHOOL_QR_SECRET ||
    process.env.ADMIN_SECRET ||
    process.env.PAYLOAD_SECRET ||
    "banksuite-school-nfc-signing-key-v1"

function hashPin(pin) {
    const salt = crypto.randomBytes(16).toString("hex")
    const hash = crypto.scryptSync(pin, salt, 64).toString("hex")
    return { hash, salt }
}

function signQr(studentId, admissionNumber, tagUid) {
    const body = `${studentId}|${admissionNumber.toUpperCase()}|${tagUid.toUpperCase()}`
    const sig = crypto.createHmac("sha256", QR_SECRET).update(body).digest("hex").slice(0, 14).toUpperCase()
    return `BSCH1:${body}:${sig}`
}

async function ensureSchema(client) {
    await client.query(`
        INSERT INTO public.banksuite_gl_accounts (code, name, category, normal_side, balance_kobo, description)
        VALUES (
            '2300',
            'School Fee Custody & Student Pocket Sub-Accounts',
            'liability',
            'credit',
            0,
            'Ring-fenced student pocket-money sub-accounts and school tuition custody balances'
        )
        ON CONFLICT (code) DO NOTHING;

        CREATE TABLE IF NOT EXISTS public.bs_schools (
            id BIGSERIAL PRIMARY KEY,
            code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            motto TEXT,
            address TEXT,
            contact_email TEXT,
            contact_phone TEXT,
            logo_accent TEXT NOT NULL DEFAULT 'from-emerald-600 via-teal-600 to-cyan-700',
            settlement_account_id INTEGER,
            settlement_nuban TEXT NOT NULL UNIQUE,
            pos_commission_bps INTEGER NOT NULL DEFAULT 50,
            current_term TEXT NOT NULL DEFAULT 'Second Term',
            academic_session TEXT NOT NULL DEFAULT '2026/2027',
            status TEXT NOT NULL DEFAULT 'active',
            metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_fee_items (
            id BIGSERIAL PRIMARY KEY,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'tuition',
            class_level TEXT NOT NULL DEFAULT 'All Classes',
            term TEXT NOT NULL DEFAULT 'Second Term',
            academic_session TEXT NOT NULL DEFAULT '2026/2027',
            amount_kobo BIGINT NOT NULL,
            is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
            due_date TIMESTAMPTZ,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_students (
            id BIGSERIAL PRIMARY KEY,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            admission_number TEXT NOT NULL UNIQUE,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            class_grade TEXT NOT NULL,
            house_group TEXT,
            avatar_color TEXT NOT NULL DEFAULT 'from-indigo-500 to-blue-600',
            date_of_birth TEXT,
            parent_user_id TEXT NOT NULL,
            parent_customer_id INTEGER,
            parent_main_account_id INTEGER NOT NULL,
            parent_name TEXT NOT NULL,
            parent_email TEXT,
            parent_phone TEXT,
            pocket_account_id INTEGER NOT NULL,
            pocket_nuban TEXT NOT NULL UNIQUE,
            pocket_balance_kobo BIGINT NOT NULL DEFAULT 0,
            daily_spend_limit_kobo BIGINT NOT NULL DEFAULT 500000,
            per_tx_limit_kobo BIGINT NOT NULL DEFAULT 250000,
            pin_required_above_kobo BIGINT NOT NULL DEFAULT 150000,
            pin_hash TEXT,
            pin_salt TEXT,
            allowed_categories JSONB NOT NULL DEFAULT '["feeding","snacks","supplies","uniforms","medical"]'::jsonb,
            auto_allowance_kobo BIGINT NOT NULL DEFAULT 0,
            auto_allowance_frequency TEXT NOT NULL DEFAULT 'none',
            last_allowance_at TIMESTAMPTZ,
            is_frozen BOOLEAN NOT NULL DEFAULT FALSE,
            status TEXT NOT NULL DEFAULT 'active',
            metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_student_credentials (
            id BIGSERIAL PRIMARY KEY,
            student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
            credential_type TEXT NOT NULL DEFAULT 'nfc_card',
            tag_uid TEXT NOT NULL UNIQUE,
            card_serial TEXT NOT NULL UNIQUE,
            display_label TEXT NOT NULL DEFAULT 'Student Smart NFC Card',
            signed_qr_token TEXT NOT NULL UNIQUE,
            tap_count INTEGER NOT NULL DEFAULT 0,
            last_tapped_at TIMESTAMPTZ,
            status TEXT NOT NULL DEFAULT 'active',
            issued_by_email TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_fee_invoices (
            id BIGSERIAL PRIMARY KEY,
            invoice_ref TEXT NOT NULL UNIQUE,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
            parent_user_id TEXT NOT NULL,
            term TEXT NOT NULL DEFAULT 'Second Term',
            academic_session TEXT NOT NULL DEFAULT '2026/2027',
            total_amount_kobo BIGINT NOT NULL,
            paid_amount_kobo BIGINT NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'unpaid',
            line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
            due_date TIMESTAMPTZ,
            paid_at TIMESTAMPTZ,
            last_payment_ref TEXT,
            gl_journal_ref TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_shops (
            id BIGSERIAL PRIMARY KEY,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            shop_code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'feeding',
            location_label TEXT,
            operator_name TEXT NOT NULL,
            operator_phone TEXT,
            terminal_id TEXT NOT NULL UNIQUE,
            settlement_account_id INTEGER NOT NULL,
            settlement_nuban TEXT NOT NULL UNIQUE,
            total_sales_kobo BIGINT NOT NULL DEFAULT 0,
            tx_count INTEGER NOT NULL DEFAULT 0,
            catalog JSONB NOT NULL DEFAULT '[]'::jsonb,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_transactions (
            id BIGSERIAL PRIMARY KEY,
            reference TEXT NOT NULL UNIQUE,
            tx_type TEXT NOT NULL,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            student_id BIGINT REFERENCES public.bs_school_students(id) ON DELETE SET NULL,
            shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE SET NULL,
            invoice_id BIGINT REFERENCES public.bs_school_fee_invoices(id) ON DELETE SET NULL,
            credential_id BIGINT REFERENCES public.bs_student_credentials(id) ON DELETE SET NULL,
            auth_method TEXT NOT NULL DEFAULT 'parent_portal',
            amount_kobo BIGINT NOT NULL,
            fee_kobo BIGINT NOT NULL DEFAULT 0,
            balance_before_kobo BIGINT,
            balance_after_kobo BIGINT,
            item_summary TEXT,
            line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
            narration TEXT,
            gl_journal_ref TEXT,
            status TEXT NOT NULL DEFAULT 'successful',
            actor_email TEXT,
            metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_memberships (
            id BIGSERIAL PRIMARY KEY,
            persona_key TEXT NOT NULL UNIQUE,
            user_id TEXT,
            display_name TEXT NOT NULL,
            email TEXT,
            phone TEXT,
            office_role TEXT NOT NULL,
            office_title TEXT NOT NULL,
            school_id BIGINT REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE CASCADE,
            student_id BIGINT REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
            permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
            is_demo_persona BOOLEAN NOT NULL DEFAULT FALSE,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_school_payouts (
            id BIGSERIAL PRIMARY KEY,
            reference TEXT NOT NULL UNIQUE,
            entity_type TEXT NOT NULL,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            shop_id BIGINT REFERENCES public.bs_school_shops(id) ON DELETE SET NULL,
            source_account_id INTEGER NOT NULL,
            source_nuban TEXT NOT NULL,
            destination_bank TEXT NOT NULL,
            destination_account TEXT NOT NULL,
            destination_name TEXT NOT NULL,
            amount_kobo BIGINT NOT NULL,
            narration TEXT,
            gl_journal_ref TEXT,
            status TEXT NOT NULL DEFAULT 'settled',
            requested_by_name TEXT,
            requested_by_email TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.bs_student_welfare_notes (
            id BIGSERIAL PRIMARY KEY,
            school_id BIGINT NOT NULL REFERENCES public.bs_schools(id) ON DELETE CASCADE,
            student_id BIGINT NOT NULL REFERENCES public.bs_school_students(id) ON DELETE CASCADE,
            note_type TEXT NOT NULL DEFAULT 'feeding',
            severity TEXT NOT NULL DEFAULT 'info',
            message TEXT NOT NULL,
            recorded_by_name TEXT NOT NULL,
            recorded_by_role TEXT NOT NULL DEFAULT 'school_welfare',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `)
}

async function ensureAccount(client, { userId, customerId, accountNumber, accountType, balanceKobo, notes, isFrozen = false }) {
    const existing = await client.query(`SELECT id, account_number FROM public.accounts WHERE account_number = $1 LIMIT 1`, [accountNumber])
    if (existing.rows[0]) {
        return { id: Number(existing.rows[0].id), accountNumber }
    }
    const ins = await client.query(
        `INSERT INTO public.accounts (
            user_id, customer_id, account_number, account_type, balance, currency,
            status, notes, lien_amount, is_frozen, pnd_enabled, source, is_primary, is_archived, created_at, updated_at
         ) VALUES (
            $1, $2, $3, $4::enum_accounts_account_type, $5, 'NGN',
            'active'::enum_accounts_status, $6, 0, $7, FALSE, 'local'::enum_accounts_source, FALSE, FALSE, NOW(), NOW()
         ) RETURNING id`,
        [userId, customerId || null, accountNumber, accountType, balanceKobo, notes, isFrozen]
    )
    return { id: Number(ins.rows[0].id), accountNumber }
}

async function run() {
    const client = await pool.connect()
    try {
        await client.query("BEGIN")
        await ensureSchema(client)

        // Find real parent accounts already in live DB so logged-in users immediately see linked children!
        const parentAccRes = await client.query(`
            SELECT a.id, a.user_id, a.customer_id, a.account_number, a.balance,
                   COALESCE(NULLIF(TRIM(CONCAT(c.first_name, ' ', c.last_name)), ''), a.user_id) AS holder_name,
                   c.email, c.phone_number
            FROM public.accounts a
            LEFT JOIN public.customers c ON c.id = a.customer_id
            WHERE a.status = 'active'
              AND COALESCE(a.is_archived, FALSE) = FALSE
              AND a.user_id NOT LIKE 'school:%'
              AND a.user_id NOT LIKE 'shop:%'
              AND COALESCE(a.notes, '') NOT LIKE 'Student Pocket Sub-Account%'
            ORDER BY CASE WHEN a.account_number = '3000392981' THEN 0 WHEN a.account_number = '1100321535' THEN 1 ELSE 2 END, a.balance DESC, a.id ASC
            LIMIT 6
        `)
        if (parentAccRes.rows.length === 0) {
            throw new Error("No active parent customer accounts exist in public.accounts to link students to.")
        }
        const p1 = parentAccRes.rows[0] // Chidi Mgbara (3000392981)
        const p2 = parentAccRes.rows.find((r) => r.user_id !== p1.user_id) || p1
        const p3 = parentAccRes.rows.find((r) => r.user_id !== p1.user_id && r.user_id !== p2.user_id) || p2

        // 1. Seed 2 Flagship Partner Schools
        const schoolsSpec = [
            {
                code: "AMIA",
                name: "Abia Model International Academy",
                motto: "Excellence, Integrity & Innovation",
                address: "Plot 12 Government Station Layout, Umuahia, Abia State",
                email: "bursar@abiamodel.edu.ng",
                phone: "+234 803 550 1920",
                accent: "from-emerald-600 via-teal-600 to-cyan-700",
                nuban: "8104400101",
                balKobo: 29500000,
                bps: 50,
            },
            {
                code: "NCSS",
                name: "Naval Command Secondary School",
                motto: "Discipline, Knowledge & Honour",
                address: "Admiralty Education District, Garki II, Abuja",
                email: "bursary@navalcommandss.edu.ng",
                phone: "+234 903 091 8125",
                accent: "from-indigo-700 via-blue-700 to-sky-700",
                nuban: "8104400202",
                balKobo: 18500000,
                bps: 50,
            },
        ]

        const schoolIds = {}
        for (const sc of schoolsSpec) {
            const acc = await ensureAccount(client, {
                userId: `school:${sc.code.toLowerCase()}`,
                accountNumber: sc.nuban,
                accountType: "Corporate",
                balanceKobo: sc.balKobo,
                notes: `School MFB Settlement Account · ${sc.name} (${sc.code})`,
            })
            const res = await client.query(
                `INSERT INTO public.bs_schools (
                    code, name, motto, address, contact_email, contact_phone, logo_accent,
                    settlement_account_id, settlement_nuban, pos_commission_bps, current_term, academic_session, status
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Second Term','2026/2027','active')
                 ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
                 RETURNING id`,
                [sc.code, sc.name, sc.motto, sc.address, sc.email, sc.phone, sc.accent, acc.id, acc.accountNumber, sc.bps]
            )
            schoolIds[sc.code] = Number(res.rows[0].id)

            // Seed fee items idempotently
            const existingItems = await client.query(`SELECT COUNT(*)::int AS c FROM public.bs_school_fee_items WHERE school_id = $1`, [schoolIds[sc.code]])
            if (existingItems.rows[0].c === 0) {
                const items =
                    sc.code === "AMIA"
                        ? [
                              ["Second Term Tuition Fee", "tuition", 2500000, true],
                              ["Midday Nutrition & Feeding Plan", "feeding", 850000, false],
                              ["STEM Lab, Textbooks & ICT Dues", "books", 650000, true],
                              ["PTA & Sports Development Levy", "pta", 300000, true],
                          ]
                        : [
                              ["Second Term Tuition Fee", "tuition", 3000000, true],
                              ["Boarding & Mess Hall Feeding", "feeding", 1200000, true],
                              ["Naval Cadet Uniform & Kit Levy", "uniform", 450000, false],
                              ["Examination & Library Dues", "exam", 350000, true],
                          ]
                for (const [title, cat, amt, mand] of items) {
                    await client.query(
                        `INSERT INTO public.bs_school_fee_items (school_id, title, category, class_level, term, academic_session, amount_kobo, is_mandatory, due_date)
                         VALUES ($1,$2,$3,'All Classes','Second Term','2026/2027',$4,$5, NOW() + INTERVAL '25 days')`,
                        [schoolIds[sc.code], title, cat, amt, mand]
                    )
                }
            }
        }

        // 2. Seed 6 Students across 3 Parent Families with real Pocket Sub-Accounts + NFC/Wristband/RFID Credentials
        const defaultPin = hashPin("1234")
        const studentsSpec = [
            {
                schoolCode: "AMIA",
                adm: "AMIA/2026/1041",
                first: "Chisom",
                last: "Mgbara",
                grade: "JSS 2",
                house: "Emerald House",
                color: "from-emerald-500 to-teal-600",
                parent: p1,
                nuban: "7051104101",
                balKobo: 1850000,
                dailyKobo: 500000,
                perTxKobo: 250000,
                pinAboveKobo: 150000,
                cats: ["feeding", "snacks", "supplies", "uniforms", "medical"],
                autoKobo: 1000000,
                autoFreq: "weekly",
                frozen: false,
                credType: "nfc_card",
                tagUid: "04:A8:3F:2B:91:5C:80",
                serial: "MFB-AMIA-884101",
                credLabel: "Student Contactless NFC Smart Card",
                taps: 14,
            },
            {
                schoolCode: "AMIA",
                adm: "AMIA/2026/1042",
                first: "Kamsi",
                last: "Mgbara",
                grade: "Primary 5",
                house: "Gold House",
                color: "from-amber-500 to-orange-600",
                parent: p1,
                nuban: "7051104202",
                balKobo: 1240000,
                dailyKobo: 300000,
                perTxKobo: 150000,
                pinAboveKobo: 100000,
                // NOTE: Snacks intentionally blocked by parent so CrunchBox POS demonstrates live parental block!
                cats: ["feeding", "supplies", "medical"],
                autoKobo: 750000,
                autoFreq: "weekly",
                frozen: false,
                credType: "nfc_wristband",
                tagUid: "04:C2:9E:44:7A:18:22",
                serial: "MFB-AMIA-884102",
                credLabel: "NFC Silicone Wristband (No Snacks)",
                taps: 9,
            },
            {
                schoolCode: "NCSS",
                adm: "NCSS/2026/2088",
                first: "Somto",
                last: "Mgbara",
                grade: "SS 1",
                house: "Admiralty House",
                color: "from-indigo-500 to-blue-600",
                parent: p1,
                nuban: "7052208803",
                balKobo: 2200000,
                dailyKobo: 600000,
                perTxKobo: 350000,
                pinAboveKobo: 200000,
                cats: ["feeding", "snacks", "supplies", "uniforms", "medical"],
                autoKobo: 1500000,
                autoFreq: "weekly",
                frozen: false,
                credType: "rfid_tag",
                tagUid: "04:7B:11:E9:30:AA:51",
                serial: "MFB-NCSS-992088",
                credLabel: "Campus RFID Keyfob Tag",
                taps: 11,
            },
            {
                schoolCode: "AMIA",
                adm: "AMIA/2026/1109",
                first: "Zainab",
                last: "Barma",
                grade: "JSS 3",
                house: "Sapphire House",
                color: "from-violet-500 to-purple-600",
                parent: p2,
                nuban: "7051110904",
                balKobo: 1620000,
                dailyKobo: 450000,
                perTxKobo: 250000,
                pinAboveKobo: 150000,
                cats: ["feeding", "snacks", "supplies", "uniforms"],
                autoKobo: 1000000,
                autoFreq: "weekly",
                frozen: false,
                credType: "nfc_card",
                tagUid: "04:D5:60:19:8F:02:C4",
                serial: "MFB-AMIA-884109",
                credLabel: "Student Contactless NFC Smart Card",
                taps: 7,
            },
            {
                schoolCode: "AMIA",
                adm: "AMIA/2026/1115",
                first: "Ibrahim",
                last: "Barma",
                grade: "Primary 6",
                house: "Ruby House",
                color: "from-rose-500 to-pink-600",
                parent: p2,
                nuban: "7051111505",
                balKobo: 880000,
                dailyKobo: 300000,
                perTxKobo: 150000,
                pinAboveKobo: 100000,
                cats: ["feeding", "supplies"],
                autoKobo: 0,
                autoFreq: "none",
                // Frozen card to demonstrate instant POS rejection of frozen sub-accounts!
                frozen: true,
                credType: "nfc_card",
                tagUid: "04:E1:09:FA:4D:67:93",
                serial: "MFB-AMIA-884115",
                credLabel: "Student NFC Smart Card (Frozen Demo)",
                taps: 3,
            },
            {
                schoolCode: "NCSS",
                adm: "NCSS/2026/2104",
                first: "Adaeze",
                last: "Nwosu",
                grade: "SS 2",
                house: "Trident House",
                color: "from-cyan-500 to-sky-600",
                parent: p3,
                nuban: "7052210406",
                balKobo: 2750000,
                dailyKobo: 750000,
                perTxKobo: 400000,
                pinAboveKobo: 200000,
                cats: ["feeding", "snacks", "supplies", "uniforms", "medical"],
                autoKobo: 2000000,
                autoFreq: "weekly",
                frozen: false,
                credType: "nfc_card",
                tagUid: "04:99:2A:55:B0:1E:77",
                serial: "MFB-NCSS-992104",
                credLabel: "Student Contactless NFC Smart Card",
                taps: 19,
            },
        ]

        const studentMap = {}
        const credMap = {}
        for (const st of studentsSpec) {
            const pAcc = await ensureAccount(client, {
                userId: String(st.parent.user_id),
                customerId: st.parent.customer_id ? Number(st.parent.customer_id) : null,
                accountNumber: st.nuban,
                accountType: "Savings",
                balanceKobo: st.balKobo,
                notes: `Student Pocket Sub-Account · ${st.first} ${st.last} (${st.adm})`,
                isFrozen: st.frozen,
            })

            const stuRes = await client.query(
                `INSERT INTO public.bs_school_students (
                    school_id, admission_number, first_name, last_name, class_grade, house_group, avatar_color,
                    parent_user_id, parent_customer_id, parent_main_account_id, parent_name, parent_email, parent_phone,
                    pocket_account_id, pocket_nuban, pocket_balance_kobo,
                    daily_spend_limit_kobo, per_tx_limit_kobo, pin_required_above_kobo,
                    pin_hash, pin_salt, allowed_categories, auto_allowance_kobo, auto_allowance_frequency, is_frozen, status
                 ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,
                    $8,$9,$10,$11,$12,$13,
                    $14,$15,$16,
                    $17,$18,$19,
                    $20,$21,$22::jsonb,$23,$24,$25,'active'
                 )
                 ON CONFLICT (admission_number) DO UPDATE SET updated_at = NOW()
                 RETURNING id`,
                [
                    schoolIds[st.schoolCode],
                    st.adm,
                    st.first,
                    st.last,
                    st.grade,
                    st.house,
                    st.color,
                    String(st.parent.user_id),
                    st.parent.customer_id ? Number(st.parent.customer_id) : null,
                    Number(st.parent.id),
                    st.parent.holder_name || "Parent",
                    st.parent.email || "",
                    st.parent.phone_number || "",
                    pAcc.id,
                    pAcc.accountNumber,
                    st.balKobo,
                    st.dailyKobo,
                    st.perTxKobo,
                    st.pinAboveKobo,
                    defaultPin.hash,
                    defaultPin.salt,
                    JSON.stringify(st.cats),
                    st.autoKobo,
                    st.autoFreq,
                    st.frozen,
                ]
            )
            const sid = Number(stuRes.rows[0].id)
            studentMap[st.adm] = { id: sid, schoolId: schoolIds[st.schoolCode], ...st }

            const qrToken = signQr(sid, st.adm, st.tagUid)
            const credRes = await client.query(
                `INSERT INTO public.bs_student_credentials (
                    student_id, credential_type, tag_uid, card_serial, display_label, signed_qr_token,
                    tap_count, last_tapped_at, status, issued_by_email
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7, NOW() - INTERVAL '2 hours', 'active', 'admin@banksuite.mfb')
                 ON CONFLICT (tag_uid) DO UPDATE SET updated_at = NOW()
                 RETURNING id`,
                [sid, st.credType, st.tagUid, st.serial, st.credLabel, qrToken, st.taps]
            )
            credMap[st.adm] = Number(credRes.rows[0].id)
        }

        // 3. Seed 5 Registered Campus Shops & POS Terminals with full Catalogs
        const shopsSpec = [
            {
                schoolCode: "AMIA",
                code: "AMIA-FED-101",
                name: "Emerald Dining Hall & Kitchen",
                category: "feeding",
                location: "Central Refectory Block A",
                operator: "Mrs. Ngozi Okafor",
                phone: "+234 803 710 2231",
                terminalId: "POS-AMIA-4001",
                nuban: "8205501001",
                salesKobo: 4850000,
                txCount: 42,
                catalog: [
                    { id: "am-f1", name: "Jollof Rice & Grilled Chicken", category: "feeding", priceKobo: 120000, sku: "CAF-01", emoji: "🍛", inStock: true },
                    { id: "am-f2", name: "Fried Rice & Plantain Combo", category: "feeding", priceKobo: 110000, sku: "CAF-02", emoji: "🍚", inStock: true },
                    { id: "am-f3", name: "Beans, Yam & Fish Stew", category: "feeding", priceKobo: 95000, sku: "CAF-03", emoji: "🍲", inStock: true },
                    { id: "am-f4", name: "Spaghetti & Beef Sauce", category: "feeding", priceKobo: 100000, sku: "CAF-04", emoji: "🍝", inStock: true },
                    { id: "am-f5", name: "Morning Tea, Bread & Omelette", category: "feeding", priceKobo: 75000, sku: "CAF-05", emoji: "🍳", inStock: true },
                    { id: "am-f6", name: "Bottled Table Water (75cl)", category: "feeding", priceKobo: 20000, sku: "CAF-06", emoji: "💧", inStock: true },
                ],
            },
            {
                schoolCode: "AMIA",
                code: "AMIA-SNK-102",
                name: "CrunchBox Campus Tuckshop",
                category: "snacks",
                location: "Sports Pavilion Arcade",
                operator: "Mr. Emeka Nwankwo",
                phone: "+234 806 234 8810",
                terminalId: "POS-AMIA-4002",
                nuban: "8205501002",
                salesKobo: 2640000,
                txCount: 68,
                catalog: [
                    { id: "am-s1", name: "Oven-Fresh Beef Meat Pie", category: "snacks", priceKobo: 45000, sku: "SNK-01", emoji: "🥧", inStock: true },
                    { id: "am-s2", name: "Glazed Ring Doughnut", category: "snacks", priceKobo: 30000, sku: "SNK-02", emoji: "🍩", inStock: true },
                    { id: "am-s3", name: "Chilled Fruit Juice Pack", category: "snacks", priceKobo: 35000, sku: "SNK-03", emoji: "🧃", inStock: true },
                    { id: "am-s4", name: "Crispy Plantain Chips", category: "snacks", priceKobo: 25000, sku: "SNK-04", emoji: "🍌", inStock: true },
                    { id: "am-s5", name: "Vanilla Yogurt Cup", category: "snacks", priceKobo: 40000, sku: "SNK-05", emoji: "🥛", inStock: true },
                    { id: "am-s6", name: "Sausage Roll", category: "snacks", priceKobo: 25000, sku: "SNK-06", emoji: "🌭", inStock: true },
                ],
            },
            {
                schoolCode: "AMIA",
                code: "AMIA-SUP-103",
                name: "Scholars Bookshop & Stationery",
                category: "supplies",
                location: "Library Wing Ground Floor",
                operator: "Miss Chidinma Uche",
                phone: "+234 810 442 9901",
                terminalId: "POS-AMIA-4003",
                nuban: "8205501003",
                salesKobo: 3120000,
                txCount: 29,
                catalog: [
                    { id: "am-b1", name: "80-Leaf Higher Ed Notebook", category: "supplies", priceKobo: 45000, sku: "BKS-01", emoji: "📓", inStock: true },
                    { id: "am-b2", name: "Mathematical Geometry Set", category: "supplies", priceKobo: 150000, sku: "BKS-02", emoji: "📐", inStock: true },
                    { id: "am-b3", name: "Scientific Calculator FX-991", category: "supplies", priceKobo: 650000, sku: "BKS-03", emoji: "🧮", inStock: true },
                    { id: "am-b4", name: "Ballpoint Pen Pack (Blue/Black)", category: "supplies", priceKobo: 30000, sku: "BKS-04", emoji: "🖊️", inStock: true },
                    { id: "am-b5", name: "Graph & Technical Drawing Pad", category: "supplies", priceKobo: 60000, sku: "BKS-05", emoji: "📒", inStock: true },
                    { id: "am-b6", name: "Chemistry Lab Safety Goggles", category: "supplies", priceKobo: 180000, sku: "BKS-06", emoji: "🥽", inStock: true },
                ],
            },
            {
                schoolCode: "NCSS",
                code: "NCSS-FED-201",
                name: "Admiralty Cadet Mess Hall",
                category: "feeding",
                location: "Command Parade Square",
                operator: "PO Musa Abdullahi",
                phone: "+234 903 884 1020",
                terminalId: "POS-NCSS-5001",
                nuban: "8205502001",
                salesKobo: 3920000,
                txCount: 35,
                catalog: [
                    { id: "nc-f1", name: "Cadet Special Rice & Turkey", category: "feeding", priceKobo: 140000, sku: "MES-01", emoji: "🍛", inStock: true },
                    { id: "nc-f2", name: "Yam Pottage & Grilled Fish", category: "feeding", priceKobo: 110000, sku: "MES-02", emoji: "🍲", inStock: true },
                    { id: "nc-f3", name: "Semovita & Egusi Soup", category: "feeding", priceKobo: 125000, sku: "MES-03", emoji: "🥣", inStock: true },
                    { id: "nc-f4", name: "Fruit Salad & Bottled Water", category: "feeding", priceKobo: 55000, sku: "MES-04", emoji: "🥗", inStock: true },
                ],
            },
            {
                schoolCode: "NCSS",
                code: "NCSS-UNI-202",
                name: "Trident Uniforms & Supplies Depot",
                category: "uniforms",
                location: "Admin Quartermaster Wing",
                operator: "Mrs. Funke Adeyemi",
                phone: "+234 809 321 4411",
                terminalId: "POS-NCSS-5002",
                nuban: "8205502002",
                salesKobo: 2150000,
                txCount: 14,
                catalog: [
                    { id: "nc-u1", name: "Crisp White Naval Shirt", category: "uniforms", priceKobo: 450000, sku: "UNI-01", emoji: "👔", inStock: true },
                    { id: "nc-u2", name: "Inter-House Sports Jersey", category: "uniforms", priceKobo: 380000, sku: "UNI-02", emoji: "👕", inStock: true },
                    { id: "nc-u3", name: "Crested School Tie", category: "uniforms", priceKobo: 120000, sku: "UNI-03", emoji: "👔", inStock: true },
                    { id: "nc-u4", name: "White Knee-High Socks (Pair)", category: "uniforms", priceKobo: 80000, sku: "UNI-04", emoji: "🧦", inStock: true },
                ],
            },
        ]

        const shopMap = {}
        for (const sh of shopsSpec) {
            const acc = await ensureAccount(client, {
                userId: `shop:${sh.code.toLowerCase()}`,
                accountNumber: sh.nuban,
                accountType: "Corporate",
                balanceKobo: sh.salesKobo,
                notes: `Campus Shop Settlement · ${sh.name}`,
            })
            const res = await client.query(
                `INSERT INTO public.bs_school_shops (
                    school_id, shop_code, name, category, location_label, operator_name, operator_phone,
                    terminal_id, settlement_account_id, settlement_nuban, total_sales_kobo, tx_count, catalog, status
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,'active')
                 ON CONFLICT (shop_code) DO UPDATE SET catalog = EXCLUDED.catalog, updated_at = NOW()
                 RETURNING id`,
                [
                    schoolIds[sh.schoolCode],
                    sh.code,
                    sh.name,
                    sh.category,
                    sh.location,
                    sh.operator,
                    sh.phone,
                    sh.terminalId,
                    acc.id,
                    acc.accountNumber,
                    sh.salesKobo,
                    sh.txCount,
                    JSON.stringify(sh.catalog),
                ]
            )
            shopMap[sh.code] = Number(res.rows[0].id)
        }

        // 4. Seed Termly School Fee Invoices (mix of paid, partial, unpaid — affordable against parent live balance!)
        const invoicesSpec = [
            {
                ref: "INV-AMIA-2026-1041",
                adm: "AMIA/2026/1041",
                total: 3450000,
                paid: 3450000,
                status: "paid",
                lines: [
                    { title: "Second Term Tuition Fee", category: "tuition", amountKobo: 2500000 },
                    { title: "STEM Lab, Textbooks & ICT Dues", category: "books", amountKobo: 650000 },
                    { title: "PTA & Sports Development Levy", category: "pta", amountKobo: 300000 },
                ],
            },
            {
                ref: "INV-AMIA-2026-1042",
                adm: "AMIA/2026/1042",
                total: 3450000,
                paid: 1500000,
                status: "partial",
                lines: [
                    { title: "Second Term Tuition Fee", category: "tuition", amountKobo: 2500000 },
                    { title: "STEM Lab, Textbooks & ICT Dues", category: "books", amountKobo: 650000 },
                    { title: "PTA & Sports Development Levy", category: "pta", amountKobo: 300000 },
                ],
            },
            {
                ref: "INV-NCSS-2026-2088",
                adm: "NCSS/2026/2088",
                total: 3350000,
                paid: 0,
                status: "unpaid",
                lines: [
                    { title: "Second Term Tuition Fee", category: "tuition", amountKobo: 3000000 },
                    { title: "Examination & Library Dues", category: "exam", amountKobo: 350000 },
                ],
            },
            {
                ref: "INV-AMIA-2026-1109",
                adm: "AMIA/2026/1109",
                total: 4300000,
                paid: 4300000,
                status: "paid",
                lines: [
                    { title: "Second Term Tuition Fee", category: "tuition", amountKobo: 2500000 },
                    { title: "Midday Nutrition & Feeding Plan", category: "feeding", amountKobo: 850000 },
                    { title: "STEM Lab, Textbooks & ICT Dues", category: "books", amountKobo: 650000 },
                    { title: "PTA & Sports Development Levy", category: "pta", amountKobo: 300000 },
                ],
            },
            {
                ref: "INV-NCSS-2026-2104",
                adm: "NCSS/2026/2104",
                total: 4550000,
                paid: 2000000,
                status: "partial",
                lines: [
                    { title: "Second Term Tuition Fee", category: "tuition", amountKobo: 3000000 },
                    { title: "Boarding & Mess Hall Feeding", category: "feeding", amountKobo: 1200000 },
                    { title: "Examination & Library Dues", category: "exam", amountKobo: 350000 },
                ],
            },
        ]

        for (const inv of invoicesSpec) {
            const st = studentMap[inv.adm]
            await client.query(
                `INSERT INTO public.bs_school_fee_invoices (
                    invoice_ref, school_id, student_id, parent_user_id, term, academic_session,
                    total_amount_kobo, paid_amount_kobo, status, line_items, due_date,
                    paid_at, last_payment_ref, gl_journal_ref
                 ) VALUES (
                    $1::text,$2::bigint,$3::bigint,$4::text,'Second Term','2026/2027',$5::bigint,$6::bigint,$7::text,$8::jsonb, NOW() + INTERVAL '18 days',
                    CASE WHEN $7::text = 'paid' THEN NOW() - INTERVAL '3 days' ELSE NULL END,
                    CASE WHEN $6::bigint > 0 THEN 'FEE_' || $1::text ELSE NULL END,
                    CASE WHEN $6::bigint > 0 THEN 'GL_SEED_' || $1::text ELSE NULL END
                 )
                 ON CONFLICT (invoice_ref) DO NOTHING`,
                [inv.ref, st.schoolId, st.id, String(st.parent.user_id), inv.total, inv.paid, inv.status, JSON.stringify(inv.lines)]
            )
        }

        // 5. Seed Sample Campus POS & Pocket Funding Transactions
        const seedTxs = [
            {
                ref: "POS_SEED_AMIA_001",
                type: "pos_purchase",
                adm: "AMIA/2026/1041",
                shop: "AMIA-FED-101",
                auth: "nfc_tap",
                amt: 140000,
                fee: 700,
                before: 1990000,
                after: 1850000,
                summary: "Jollof Rice & Grilled Chicken, Bottled Table Water (75cl)",
                hoursAgo: 2,
            },
            {
                ref: "POS_SEED_AMIA_002",
                type: "pos_purchase",
                adm: "AMIA/2026/1042",
                shop: "AMIA-FED-101",
                auth: "nfc_tap",
                amt: 110000,
                fee: 550,
                before: 1350000,
                after: 1240000,
                summary: "Fried Rice & Plantain Combo",
                hoursAgo: 3,
            },
            {
                ref: "POS_SEED_AMIA_003",
                type: "pos_purchase",
                adm: "AMIA/2026/1041",
                shop: "AMIA-SUP-103",
                auth: "nfc_tap",
                amt: 195000,
                fee: 975,
                before: 2185000,
                after: 1990000,
                summary: "Mathematical Geometry Set, 80-Leaf Higher Ed Notebook",
                hoursAgo: 18,
            },
            {
                ref: "POS_SEED_NCSS_004",
                type: "pos_purchase",
                adm: "NCSS/2026/2088",
                shop: "NCSS-FED-201",
                auth: "rfid_scan",
                amt: 140000,
                fee: 700,
                before: 2340000,
                after: 2200000,
                summary: "Cadet Special Rice & Turkey",
                hoursAgo: 4,
            },
            {
                ref: "PKT_SEED_FAM_005",
                type: "pocket_fund",
                adm: "AMIA/2026/1041",
                shop: null,
                auth: "parent_portal",
                amt: 1000000,
                fee: 0,
                before: 1185000,
                after: 2185000,
                summary: "Weekly Family Allowance Top-Up (Chisom)",
                hoursAgo: 36,
            },
            {
                ref: "FEE_SEED_AMIA_006",
                type: "fee_payment",
                adm: "AMIA/2026/1041",
                shop: null,
                auth: "parent_portal",
                amt: 3450000,
                fee: 0,
                before: 9787500,
                after: 6337500,
                summary: "Second Term Fees (Full Settlement · AMIA)",
                hoursAgo: 72,
            },
        ]

        for (const tx of seedTxs) {
            const st = studentMap[tx.adm]
            await client.query(
                `INSERT INTO public.bs_school_transactions (
                    reference, tx_type, school_id, student_id, shop_id, credential_id, auth_method,
                    amount_kobo, fee_kobo, balance_before_kobo, balance_after_kobo,
                    item_summary, narration, gl_journal_ref, status, actor_email, created_at
                 ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'successful','seed@banksuite.mfb',
                    NOW() - ($15 || ' hours')::interval
                 )
                 ON CONFLICT (reference) DO NOTHING`,
                [
                    tx.ref,
                    tx.type,
                    st.schoolId,
                    st.id,
                    tx.shop ? shopMap[tx.shop] : null,
                    credMap[tx.adm] || null,
                    tx.auth,
                    tx.amt,
                    tx.fee,
                    tx.before,
                    tx.after,
                    tx.summary,
                    tx.summary,
                    `GL_${tx.ref}`,
                    String(tx.hoursAgo),
                ]
            )
        }

        // Sync GL 2300 balanced seed journal once if not already present
        const glCheck = await client.query(`SELECT 1 FROM public.banksuite_gl_entries WHERE journal_ref = 'GL_SEED_SCHOOL_CUSTODY_INIT' LIMIT 1`)
        if (glCheck.rows.length === 0) {
            const floatRes = await client.query(`SELECT COALESCE(SUM(pocket_balance_kobo), 0)::bigint AS f FROM public.bs_school_students`)
            const totalFloat = Number(floatRes.rows[0].f || 0)
            if (totalFloat > 0) {
                await client.query(`UPDATE public.banksuite_gl_accounts SET balance_kobo = balance_kobo + $1, updated_at = NOW() WHERE code = '1000'`, [totalFloat])
                await client.query(`UPDATE public.banksuite_gl_accounts SET balance_kobo = balance_kobo + $1, updated_at = NOW() WHERE code = '2300'`, [totalFloat])
                await client.query(
                    `INSERT INTO public.banksuite_gl_entries (journal_ref, gl_code, side, amount_kobo, narration, source_module, source_ref, actor_email)
                     VALUES
                       ('GL_SEED_SCHOOL_CUSTODY_INIT', '1000', 'debit', $1, 'School pocket-money sub-account initial custody float', 'school_manager', 'SEED_INIT', 'seed@banksuite.mfb'),
                       ('GL_SEED_SCHOOL_CUSTODY_INIT', '2300', 'credit', $1, 'Student pocket-money custody liability (GL 2300)', 'school_manager', 'SEED_INIT', 'seed@banksuite.mfb')`,
                    [totalFloat]
                )
            }
        }

        // 6. Seed 14 Multi-Stakeholder Office Personas across EVERY role (Bank Superadmin, Bank Staff, Principal, Bursar, Registrar, Welfare Matron, Shop Owners, Cashiers, Parents, Students)
        const personasSpec = [
            // Bank Offices
            { key: "bank_superadmin_hq", userId: null, name: "Bank Superadmin (HQ)", email: "superadmin@banksuite.mfb", role: "bank_superadmin", title: "Head of Institutional Banking", school: null, shop: null, student: null },
            { key: "bank_staff_amaka", userId: null, name: "Mrs. Amaka Osei", email: "amaka.osei@banksuite.mfb", role: "bank_staff", title: "School Relationship Officer (MFB Staff)", school: "AMIA", shop: null, student: null },
            // School Management & Related Offices (AMIA & NCSS)
            { key: "amia_principal", userId: null, name: "Dr. Emeka Eze", email: "principal@abiamodel.edu.ng", role: "school_principal", title: "Principal / School Director", school: "AMIA", shop: null, student: null },
            { key: "amia_bursar", userId: null, name: "Mr. Chibuzo Nwankwo", email: "bursar@abiamodel.edu.ng", role: "school_bursar", title: "Chief School Bursar", school: "AMIA", shop: null, student: null },
            { key: "amia_registrar", userId: null, name: "Mrs. Obiageli Umeh", email: "registrar@abiamodel.edu.ng", role: "school_registrar", title: "Academic Registrar & Smart ID Desk", school: "AMIA", shop: null, student: null },
            { key: "amia_welfare", userId: null, name: "Matron Grace Okonkwo", email: "welfare@abiamodel.edu.ng", role: "school_welfare", title: "School Matron · Nutrition & Sickbay", school: "AMIA", shop: null, student: null },
            { key: "ncss_bursar", userId: null, name: "Cdr. B. Danjuma", email: "bursary@navalcommandss.edu.ng", role: "school_bursar", title: "Command Bursar & Paymaster", school: "NCSS", shop: null, student: null },
            // Campus Shop Owners & POS Cashiers
            { key: "shop_owner_dining", userId: null, name: "Mrs. Ngozi Okafor", email: "dining@abiamodel.edu.ng", role: "shop_owner", title: "Proprietor · Emerald Dining Hall", school: "AMIA", shop: "AMIA-FED-101", student: null },
            { key: "shop_owner_snacks", userId: null, name: "Mr. Emeka Nwankwo", email: "crunchbox@abiamodel.edu.ng", role: "shop_owner", title: "Owner · CrunchBox Tuckshop", school: "AMIA", shop: "AMIA-SNK-102", student: null },
            { key: "shop_cashier_dining", userId: null, name: "Chinedu Ibe", email: "cashier1@abiamodel.edu.ng", role: "shop_cashier", title: "POS Shift Cashier · Dining Hall", school: "AMIA", shop: "AMIA-FED-101", student: null },
            // Parents & Students
            { key: "parent_chidi", userId: String(p1.user_id), name: p1.holder_name || "Chidi Mgbara", email: p1.email || "chidi.mgbara@gmail.com", role: "parent", title: "Parent / Guardian (3 Children)", school: "AMIA", shop: null, student: null },
            { key: "student_chisom", userId: null, name: "Chisom Mgbara", email: null, role: "student", title: "Student · JSS 2 (AMIA)", school: "AMIA", shop: null, student: "AMIA/2026/1041" },
            { key: "student_kamsi", userId: null, name: "Kamsi Mgbara", email: null, role: "student", title: "Student · Primary 5 (Snacks Blocked)", school: "AMIA", shop: null, student: "AMIA/2026/1042" },
            { key: "student_somto", userId: null, name: "Somto Mgbara", email: null, role: "student", title: "Student · SS 1 (NCSS)", school: "NCSS", shop: null, student: "NCSS/2026/2088" },
        ]

        for (const pr of personasSpec) {
            await client.query(
                `INSERT INTO public.bs_school_memberships (
                    persona_key, user_id, display_name, email, office_role, office_title,
                    school_id, shop_id, student_id, is_demo_persona, status
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,'active')
                 ON CONFLICT (persona_key) DO UPDATE SET display_name = EXCLUDED.display_name, office_title = EXCLUDED.office_title, updated_at = NOW()`,
                [
                    pr.key,
                    pr.userId,
                    pr.name,
                    pr.email,
                    pr.role,
                    pr.title,
                    pr.school ? schoolIds[pr.school] : null,
                    pr.shop ? shopMap[pr.shop] : null,
                    pr.student ? studentMap[pr.student]?.id || null : null,
                ]
            )
        }

        // 7. Seed School Welfare / Nutrition / Dietary Notes
        const existingNotes = await client.query(`SELECT COUNT(*)::int AS c FROM public.bs_student_welfare_notes`)
        if (existingNotes.rows[0].c === 0) {
            const notes = [
                { adm: "AMIA/2026/1042", type: "dietary", sev: "caution", msg: "Parent requested zero sugary snacks during school hours — CrunchBox category blocked on NFC wristband.", by: "Matron Grace Okonkwo" },
                { adm: "AMIA/2026/1041", type: "feeding", sev: "info", msg: "Balanced lunch confirmed at Emerald Dining Hall (Jollof Rice & Grilled Chicken + water).", by: "Matron Grace Okonkwo" },
                { adm: "AMIA/2026/1115", type: "parent_alert", sev: "urgent", msg: "Student reported misplaced NFC card at assembly; card frozen pending parent reissue.", by: "Mrs. Obiageli Umeh" },
                { adm: "NCSS/2026/2088", type: "health", sev: "info", msg: "Routine midday hydration check completed after inter-house track practice.", by: "Sickbay Nurse Desk" },
            ]
            for (const n of notes) {
                const st = studentMap[n.adm]
                if (!st) continue
                await client.query(
                    `INSERT INTO public.bs_student_welfare_notes (school_id, student_id, note_type, severity, message, recorded_by_name, recorded_by_role)
                     VALUES ($1,$2,$3,$4,$5,$6,'school_welfare')`,
                    [st.schoolId, st.id, n.type, n.sev, n.msg, n.by]
                )
            }
        }

        await client.query("COMMIT")

        // Print verification counts
        const counts = await pool.query(`
            SELECT
                (SELECT COUNT(*)::int FROM public.bs_schools) AS schools,
                (SELECT COUNT(*)::int FROM public.bs_school_fee_items) AS fee_items,
                (SELECT COUNT(*)::int FROM public.bs_school_students) AS students,
                (SELECT COUNT(*)::int FROM public.bs_student_credentials) AS nfc_credentials,
                (SELECT COUNT(*)::int FROM public.bs_school_fee_invoices) AS fee_invoices,
                (SELECT COUNT(*)::int FROM public.bs_school_shops) AS campus_shops,
                (SELECT COUNT(*)::int FROM public.bs_school_transactions) AS school_transactions,
                (SELECT COUNT(*)::int FROM public.bs_school_memberships) AS stakeholder_personas,
                (SELECT COUNT(*)::int FROM public.bs_student_welfare_notes) AS welfare_notes
        `)
        console.log("✅ School Manager live DB seeded successfully!")
        console.log("Row counts:", JSON.stringify(counts.rows[0], null, 2))
        console.log("Primary Parent Linked:", `${p1.holder_name} (${p1.account_number})`)
    } catch (err) {
        await client.query("ROLLBACK")
        console.error("❌ Seeding failed:", err)
        process.exit(1)
    } finally {
        client.release()
        await pool.end()
    }
}

run()
