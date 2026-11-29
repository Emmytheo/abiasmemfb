import { CapabilityGate } from "@/components/access/CapabilityGate"
import { CampusVendorPortal } from "@/components/banking/school-manager/CampusVendorPortal"

export const dynamic = "force-dynamic"

export default function ClientCampusVendorPage() {
    return (
        <CapabilityGate require="shop.portal.view" title="Campus Shop Merchant Portal Restricted">
            <CampusVendorPortal />
        </CapabilityGate>
    )
}
