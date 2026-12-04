/** Departments and common positions for the landing role picker.
 *  d / f point at a real library template field (src/lib/resumeLibrary.ts).
 *  x = 1: the library has a template made for this exact role. x = 0: closest existing template (no page is invented). */
const SE = "software-engineering", DO = "devops-cloud-infrastructure", CY = "cybersecurity", DA = "data-ai", QA = "qa-testing";
const IT = "it-support-business-systems", PD = "product-design", PB = "project-business-analysis", SB = "sales-business-development";
const MK = "marketing", CS = "customer-success-support", HR = "human-resources", FA = "finance-accounting", LC = "legal-compliance";
const OP = "operations-supply-chain-admin", ME = "management-executive";

export type Lvl = "junior" | "mid" | "senior";
/** [title, dept slug, field slug, exact (1/0), default level, extra search words] */
type Row = [string, string, string, 0 | 1, Lvl?, string?];
export type Pos = { title: string; dept: string; field: string; exact: boolean; lv?: Lvl; kw: string; group: string };

const DEPARTMENTS: Array<[string, Row[]]> = [
  ["Software Engineering", [
    ["Frontend Developer", SE, "frontend", 1, undefined, "react ui web"],
    ["Backend Developer", SE, "backend", 1, undefined, "api server node java"],
    ["Full Stack Developer", SE, "full-stack", 1, "junior", "fullstack web"],
    ["Mobile App Developer", SE, "mobile", 1, undefined, "android ios flutter"],
    ["Embedded Engineer", SE, "embedded-iot", 1, undefined, "iot firmware"],
    ["Game Developer", SE, "game-dev", 1, undefined, "unity unreal"],
    ["ERP / CRM Developer", SE, "erp-crm-dev", 1, undefined, "erpnext frappe sap odoo salesforce"],
    ["Software Architect", SE, "architecture", 1, "senior", "solution architect"],
  ]],
  ["IT & Support", [
    ["IT Support Engineer", IT, "helpdesk", 1, undefined, "helpdesk help desk"],
    ["Technical Support Engineer", IT, "technical-support-l2-l3", 1, undefined, "l1 l2 l3"],
    ["Desktop Support Technician", IT, "desktop-endpoint", 1, undefined, "endpoint"],
    ["IT Manager", IT, "it-management", 1, "senior", "it officer"],
    ["Implementation Consultant", IT, "implementation-consulting", 1, undefined, "erp onboarding"],
    ["System Administrator", DO, "sysops-sysadmin", 1, undefined, "sysadmin sysops linux windows server"],
  ]],
  ["DevOps & Cloud", [
    ["DevOps Engineer", DO, "devops", 1, "mid", "ci cd pipeline"],
    ["Cloud Engineer", DO, "cloud", 1, undefined, "aws azure gcp"],
    ["Site Reliability Engineer (SRE)", DO, "sre", 1, undefined, "sre reliability"],
    ["Platform Engineer", DO, "platform-engineering", 1, undefined, "kubernetes"],
    ["Release Engineer", DO, "release-ci-cd", 1, undefined, "ci cd release manager"],
    ["Network Engineer", DO, "network", 1, undefined, "cisco networking"],
    ["Database Administrator (DBA)", DO, "database-admin", 1, undefined, "dba sql database"],
    ["Cloud Cost Analyst (FinOps)", DO, "finops", 1, undefined, "finops cloud cost"],
  ]],
  ["Cyber Security", [
    ["SOC Analyst", CY, "soc-blue-team", 1, "mid", "blue team security operations"],
    ["Penetration Tester", CY, "pen-testing-red-team", 1, undefined, "pentester red team ethical hacker"],
    ["Application Security Engineer", CY, "appsec", 1, undefined, "appsec"],
    ["DevSecOps Engineer", CY, "devsecops", 1, undefined, "devsecops"],
    ["Cloud Security Engineer", CY, "cloud-security", 1, undefined, ""],
    ["GRC Analyst", CY, "grc-compliance", 1, undefined, "compliance risk governance"],
    ["Incident Response Analyst", CY, "incident-response-forensics", 1, undefined, "forensics ir"],
  ]],
  ["Data & AI", [
    ["Data Analyst", DA, "data-analysis", 1, undefined, "analytics sql excel"],
    ["BI Developer", DA, "bi-reporting", 1, undefined, "power bi tableau reporting"],
    ["Data Engineer", DA, "data-engineering", 1, undefined, "etl pipeline"],
    ["Data Scientist", DA, "data-science", 1, "mid", "machine learning"],
    ["Machine Learning Engineer", DA, "ml-ai", 1, undefined, "ml ai"],
    ["AI Automation Engineer", DA, "ai-automation", 1, undefined, "llm automation"],
    ["MLOps Engineer", DA, "mlops", 1, undefined, ""],
  ]],
  ["QA & Testing", [
    ["QA Engineer (Manual Tester)", QA, "manual-qa", 1, undefined, "qa tester manual testing"],
    ["Test Automation Engineer (SDET)", QA, "test-automation", 1, "mid", "qa automation sdet selenium playwright"],
    ["Performance Test Engineer", QA, "performance-testing", 1, undefined, "load testing jmeter"],
    ["Mobile App Tester", QA, "manual-qa", 0, undefined, "mobile testing"],
    ["API Tester", QA, "test-automation", 0, undefined, "postman api testing"],
  ]],
  ["Product Management", [
    ["Product Manager", PD, "product-management", 1, undefined, "pm"],
    ["Product Owner", PD, "product-management", 0, undefined, "po scrum"],
    ["Technical Product Manager", PD, "product-management", 0, undefined, "tpm"],
    ["Product Analyst", DA, "data-analysis", 0, undefined, "product analytics"],
  ]],
  ["Project Management", [
    ["Project Manager", PB, "project-management", 1, "mid", "pm project coordinator"],
    ["Business Analyst", PB, "business-analysis", 1, undefined, "ba requirements"],
    ["Program Manager", PB, "program-pmo", 1, undefined, "pmo"],
    ["Scrum Master", PB, "agile", 1, undefined, "agile coach"],
  ]],
  ["UI/UX Design", [
    ["UI/UX Designer", PD, "ui-ux-design", 1, undefined, "ui ux figma"],
    ["UX Researcher", PD, "ux-research", 1, undefined, "user research"],
    ["Product Designer", PD, "ui-ux-design", 0, undefined, "figma"],
    ["Visual / UI Designer", PD, "ui-ux-design", 0, undefined, "graphic web designer"],
  ]],
  ["Marketing", [
    ["Marketing Manager", MK, "digital-marketing", 1, "senior", "marketing executive digital"],
    ["SEO Specialist", MK, "seo-aeo", 1, undefined, "seo search engine"],
    ["Content Strategist", MK, "content-copywriting", 1, undefined, "content writer copywriter"],
    ["Social Media Manager", MK, "social-media", 1, undefined, "instagram facebook"],
    ["Performance Marketer", MK, "performance-ads", 1, undefined, "ads growth ppc"],
    ["Brand Manager", MK, "brand-pr", 1, undefined, "pr public relations"],
    ["Graphic Designer / Video Editor", MK, "graphic-video", 1, undefined, "creative"],
  ]],
  ["Sales & Business Development", [
    ["Sales Executive", SB, "sales", 1, undefined, "account executive sales manager"],
    ["Business Development Manager", SB, "business-development", 1, undefined, "bd bdm"],
    ["Pre-Sales Engineer", SB, "pre-sales", 1, undefined, "presales solutions consultant"],
    ["Account Manager", SB, "account-management", 1, undefined, "key account"],
    ["Sales Operations Analyst", SB, "sales-operations", 1, undefined, "sales ops crm"],
  ]],
  ["Customer Support", [
    ["Customer Support Agent", CS, "customer-support", 1, undefined, "customer service"],
    ["Customer Success Manager", CS, "customer-success", 1, undefined, "csm"],
    ["Call Center Agent", CS, "call-center", 1, undefined, "contact center bpo"],
    ["Technical Support Specialist", IT, "technical-support-l2-l3", 0, undefined, "tech support"],
  ]],
  ["Finance & Accounting", [
    ["Accountant", FA, "accounting", 1, "mid", "controller bookkeeper"],
    ["Financial Analyst", FA, "financial-analysis", 1, undefined, "fp&a finance analyst"],
    ["Accounts Payable / Receivable Officer", FA, "accounts-payable-receivable", 1, undefined, "ap ar clerk"],
    ["Tax Officer", FA, "tax", 1, undefined, "taxation"],
    ["Auditor", FA, "audit", 1, undefined, "internal audit"],
    ["Treasury Analyst", FA, "treasury", 1, undefined, "cash management"],
  ]],
  ["Human Resources", [
    ["Recruiter", HR, "recruitment", 1, undefined, "talent acquisition sourcer hr"],
    ["HR Officer", HR, "hr-operations", 1, undefined, "hr assistant hr manager human resources"],
    ["Payroll Specialist", HR, "payroll-benefits", 1, undefined, "compensation benefits"],
    ["Training & Development Specialist", HR, "ld-training", 1, undefined, "l&d learning"],
    ["HR Business Partner", HR, "employee-relations", 1, undefined, "hrbp employee relations"],
  ]],
  ["Operations & Supply Chain", [
    ["Operations Manager", OP, "operations", 1, undefined, "operations executive"],
    ["Supply Chain Analyst", OP, "supply-chain-logistics", 1, undefined, "supply chain planner"],
    ["Logistics Coordinator", OP, "supply-chain-logistics", 1, undefined, "shipping transport"],
    ["Warehouse / Inventory Controller", OP, "warehouse-inventory", 1, undefined, "store keeper stock"],
    ["Quality Officer", OP, "quality-process", 1, undefined, "qc qa quality inspector"],
  ]],
  ["Admin & Office", [
    ["Admin Officer", OP, "administration", 1, undefined, "administrator admin assistant"],
    ["Office Manager", OP, "administration", 0, "senior", ""],
    ["Executive Assistant", OP, "administration", 0, undefined, "personal assistant secretary"],
    ["Receptionist / Front Desk", OP, "administration", 0, "junior", "front office"],
    ["Data Entry Operator", OP, "administration", 0, "junior", "typing"],
    ["Facilities Officer", OP, "facilities", 1, undefined, "facility maintenance"],
  ]],
  ["Legal & Compliance", [
    ["Legal Counsel", LC, "legal", 1, undefined, "lawyer legal officer advocate"],
    ["Contract Manager", LC, "contracts", 1, undefined, "contracts"],
    ["Compliance Officer", LC, "regulatory-compliance", 1, undefined, "regulatory"],
    ["Risk Manager", LC, "risk-management", 1, undefined, "risk analyst"],
    ["Paralegal", LC, "legal", 0, "junior", "legal assistant"],
  ]],
  ["Healthcare", [
    ["Registered Nurse", CS, "customer-support", 0, undefined, "nursing patient care"],
    ["Medical Office Administrator", OP, "administration", 0, undefined, "medical receptionist clinic"],
    ["Healthcare Operations Manager", OP, "operations", 0, "senior", "hospital manager"],
    ["Medical Lab Technician", OP, "quality-process", 0, undefined, "laboratory"],
    ["Pharmacist", OP, "quality-process", 0, undefined, "pharmacy"],
    ["Patient Care Coordinator", CS, "customer-support", 0, undefined, "patient"],
  ]],
  ["Engineering (Civil, Mechanical, Electrical)", [
    ["Civil Engineer", PB, "project-management", 0, undefined, "construction structural"],
    ["Mechanical Engineer", OP, "operations", 0, undefined, "mechanical"],
    ["Electrical Engineer", SE, "embedded-iot", 0, undefined, "electronics power"],
    ["Site Engineer", PB, "project-management", 0, undefined, "site supervisor"],
    ["QA/QC Engineer", OP, "quality-process", 0, undefined, "quality control inspection"],
  ]],
  ["Manufacturing", [
    ["Production Supervisor", OP, "operations", 0, undefined, "production manager"],
    ["Quality Inspector", OP, "quality-process", 1, undefined, "qc inspector"],
    ["Maintenance Technician", OP, "facilities", 0, undefined, "mechanic"],
    ["Plant Manager", OP, "operations", 0, "senior", "factory"],
    ["Inventory Planner", OP, "warehouse-inventory", 0, undefined, "materials"],
  ]],
  ["Education & Training", [
    ["Trainer / Instructor", HR, "ld-training", 1, undefined, "training coordinator"],
    ["Teacher", HR, "ld-training", 0, undefined, "school lecturer professor"],
    ["Instructional Designer", HR, "ld-training", 0, undefined, "curriculum elearning"],
    ["Academic Coordinator", OP, "administration", 0, undefined, "school administrator"],
    ["Education Counselor", CS, "customer-success", 0, undefined, "student advisor"],
  ]],
  ["Content & Media", [
    ["Content Writer", MK, "content-copywriting", 1, undefined, "copywriter blogger"],
    ["Video Editor", MK, "graphic-video", 1, undefined, "motion videographer"],
    ["Graphic Designer", MK, "graphic-video", 1, undefined, "illustrator creative"],
    ["Technical Writer", PD, "technical-writing", 1, undefined, "documentation"],
    ["Editor / Journalist", MK, "content-copywriting", 0, undefined, "reporter news"],
  ]],
  ["Hospitality & Tourism", [
    ["Hotel Manager", OP, "operations", 0, "senior", "hospitality"],
    ["Front Desk Agent", CS, "customer-support", 0, "junior", "reception hotel"],
    ["Travel Consultant", SB, "sales", 0, undefined, "travel agent tourism"],
    ["Event Coordinator", OP, "administration", 0, undefined, "events planner"],
    ["Restaurant Manager", OP, "operations", 0, undefined, "food beverage"],
  ]],
  ["Retail", [
    ["Store Manager", OP, "operations", 0, "senior", "retail shop"],
    ["Sales Associate", SB, "sales", 0, "junior", "retail cashier"],
    ["Retail Customer Service", CS, "customer-support", 0, undefined, "cashier"],
    ["Inventory Controller", OP, "warehouse-inventory", 1, undefined, "stock"],
    ["Retail Buyer", OP, "procurement", 0, undefined, "merchandising"],
  ]],
  ["Banking & Insurance", [
    ["Customer Service Officer (Bank)", CS, "customer-support", 0, undefined, "bank teller"],
    ["Credit / Loan Officer", FA, "financial-analysis", 0, undefined, "credit analyst loans"],
    ["Relationship Manager", SB, "account-management", 0, undefined, "banking"],
    ["Insurance Underwriter", LC, "risk-management", 0, undefined, "underwriting"],
    ["Claims Officer", LC, "risk-management", 0, undefined, "insurance claims adjuster"],
    ["Financial Advisor", SB, "sales", 0, undefined, "wealth"],
  ]],
  ["Real Estate & Construction", [
    ["Real Estate Agent", SB, "sales", 0, undefined, "property broker"],
    ["Property Manager", OP, "facilities", 0, undefined, "real estate"],
    ["Construction Project Manager", PB, "project-management", 0, "senior", "construction"],
    ["Site Supervisor", OP, "operations", 0, undefined, "foreman"],
    ["Quantity Surveyor / Estimator", FA, "financial-analysis", 0, undefined, "qs cost estimator"],
  ]],
  ["Research & Development", [
    ["Research Scientist", DA, "data-science", 0, "senior", "researcher"],
    ["Machine Learning Researcher", DA, "ml-ai", 0, "senior", "ai research"],
    ["Research Analyst", DA, "data-analysis", 0, undefined, ""],
    ["R&D Engineer", SE, "architecture", 0, undefined, "innovation prototype"],
  ]],
  ["Procurement", [
    ["Procurement Officer", OP, "procurement", 1, undefined, "purchase assistant purchasing"],
    ["Buyer", OP, "procurement", 0, undefined, "purchasing"],
    ["Vendor Manager", OP, "procurement", 0, undefined, "supplier"],
    ["Contract Specialist", LC, "contracts", 0, undefined, "tender"],
    ["Sourcing Analyst", OP, "supply-chain-logistics", 0, undefined, "strategic sourcing"],
  ]],
  ["Government", [
    ["Government Officer", OP, "administration", 0, undefined, "civil servant public sector"],
    ["Policy Analyst", PB, "business-analysis", 0, undefined, "public policy"],
    ["Public Administrator", OP, "administration", 0, "senior", ""],
    ["Compliance Inspector", LC, "regulatory-compliance", 0, undefined, "regulator"],
    ["Program Officer", PB, "program-pmo", 0, undefined, "ngo development"],
  ]],
  ["Executive / C-Level", [
    ["Chief Executive Officer (CEO)", ME, "ceo", 1, undefined, "ceo founder"],
    ["Chief Technology Officer (CTO)", ME, "cto", 1, undefined, "cto"],
    ["Chief Information Officer (CIO)", ME, "cio", 1, undefined, "cio"],
    ["Chief Information Security Officer (CISO)", ME, "ciso", 1, undefined, "ciso"],
    ["Chief Financial Officer (CFO)", ME, "cfo", 1, undefined, "cfo"],
    ["Chief Operating Officer (COO)", ME, "coo", 1, undefined, "coo"],
    ["Chief Marketing Officer (CMO)", ME, "cmo", 1, undefined, "cmo"],
    ["Chief HR Officer (CHRO)", ME, "chro", 1, undefined, "chro"],
    ["VP Engineering", ME, "vp-engineering", 1, undefined, "vice president"],
    ["Engineering Manager", ME, "engineering-manager", 1, undefined, "tech lead manager"],
  ]],
];

export const DEPT_NAMES = DEPARTMENTS.map(([n]) => n);
export const POSITIONS: Pos[] = DEPARTMENTS.flatMap(([group, rows]) =>
  rows.map(([title, dept, field, x, lv, kw]) => ({ title, dept, field, exact: x === 1, lv, kw: kw ?? "", group })),
);
