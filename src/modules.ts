// One entry per CRM module. To add a module: add a line here and a page in src/pages/.
export const MODULES = [
  { path: "dashboard", label: "Dashboard" },
  { path: "customers", label: "Customers" },
  { path: "leads", label: "Leads" },
  { path: "follow-ups", label: "Follow-ups" },
  { path: "quotations", label: "Quotations" },
  { path: "negotiations", label: "Negotiations" },
  { path: "emails", label: "Emails" },
  { path: "payments", label: "Payments" },
  { path: "orders", label: "Hold & Handover" },
  { path: "reports", label: "Reports" },
  { path: "admin", label: "Employees (Admin)" },
] as const;
