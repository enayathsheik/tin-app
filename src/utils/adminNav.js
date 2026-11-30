// Admin panel menu (L5, TIN Jobs only). Items with a `flag` show only when
// that flag in src/data/features.js is on; their screens stay in the code.
// `superOnly` items need the TIN super admin (src/lib/superAdmin.js).
// `reports` opens Jobs Review on its Reports tab (job reports live there).
export const ADMIN_NAV = [
  { id: "tinjobs", icon: "🧭", label: "TIN Jobs Admin", superOnly: true },
  { id: "jobs", icon: "💼", label: "Jobs Review" },
  { id: "reports", icon: "⚑", label: "Reports" },
  { id: "claims", icon: "🏷", label: "Business Claims" },
  { id: "users", icon: "👥", label: "User Management" },
  { id: "pricing", icon: "💰", label: "Pricing" },
  { id: "launch", icon: "🚀", label: "Launch tools" },
  // Off for the Jobs-only site:
  { id: "dashboard", icon: "📊", label: "Dashboard", flag: "oldAdmin" },
  { id: "validation", icon: "✅", label: "Market Champion Validation", flag: "oldAdmin" },
  { id: "duplicates", icon: "🔗", label: "Duplicate Manager", flag: "oldAdmin" },
  { id: "enrichment", icon: "✨", label: "Enrichment Queue", flag: "oldAdmin" },
  { id: "suggestions", icon: "✏️", label: "Suggest Edits", flag: "oldAdmin" },
  { id: "inspi", icon: "🖼", label: "Inspi Review", flag: "inspi" },
  { id: "members", icon: "🤝", label: "Member Provisioning", flag: "oldAdmin" },
  { id: "records", icon: "🗂", label: "All Records", flag: "oldAdmin" },
  { id: "bulk", icon: "📤", label: "Bulk Upload", flag: "oldAdmin" },
];

export const adminNavItems = ({ superAdmin, features }) =>
  ADMIN_NAV.filter(n => (!n.superOnly || superAdmin) && (!n.flag || features[n.flag] === true));

// The section the panel opens on: TIN Jobs Admin for the super admin.
export const defaultAdminSection = (items) => items[0]?.id || "jobs";
