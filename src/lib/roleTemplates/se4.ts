import type { RoleSet } from "./types";

const SE = "software-engineering";
const LANG_PK: Array<[string, string, number]> = [["English", "Professional", 85], ["Urdu", "Native", 100]];
const LANG_GULF: Array<[string, string, number]> = [["English", "Fluent", 95], ["Urdu", "Native", 100], ["Arabic", "Basic", 30]];

export const ERP_CRM: RoleSet = {
  dept: SE,
  field: "erp-crm-dev",
  role: "ERP / CRM Developer",
  keywords: {
    core: ["ERPNext / Frappe", "Odoo", "Python", "JavaScript", "SQL (MariaDB / PostgreSQL)", "custom modules / DocTypes", "REST API integrations", "reports and print formats", "workflows", "business process analysis", "data migration", "Git"],
    nice: ["Salesforce (Apex, LWC)", "SAP ABAP", "Microsoft Dynamics 365", "ZATCA / FBR e-invoicing", "Docker", "Linux server administration", "Jinja"],
    sources: [
      "https://bearsystems.in/careers/odoo-developer",
      "https://erpnext.com.bd/erpnext_career/erpnext-developer/",
      "https://cutshort.io/job/ERPNext-Frappe-Developer-Hyderabad-Navtech-fLg1duLb",
      "https://odoonex.com/jobs/senior-odoo-developer-8",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for ERPNext, Odoo and Salesforce developers, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Maryam Yousaf",
      title: "Junior ERP Developer | ERPNext / Frappe, Python, MariaDB",
      location: "Lahore, Pakistan",
      email: "maryam.yousaf@email.com",
      phone: "+92 302 1234567",
      linkedin: "linkedin.com/in/maryamyousaf",
      github: "github.com/maryamyousaf",
      summary:
        "Junior ERP developer who customises ERPNext and Frappe apps with Python, JavaScript and MariaDB. Completed a 6-month internship building DocTypes, reports, print formats and workflows for manufacturing and retail clients. Enjoys understanding business processes and turning them into simple, reliable ERP features.",
      skills: [
        ["ERP", ["ERPNext", "Frappe Framework", "Odoo (basics)"]],
        ["Languages", ["Python", "JavaScript", "SQL", "Jinja", "HTML / CSS"]],
        ["Customisation", ["DocTypes", "custom fields", "client and server scripts", "workflows", "print formats", "script reports"]],
        ["Integration", ["REST API", "webhooks", "data import"]],
        ["Tools", ["Git", "bench CLI", "Linux (Ubuntu)", "MariaDB", "Postman"]],
      ],
      experience: [
        ["ERPNext Developer Intern", "Indus ERP Solutions", "Lahore, Pakistan", "Jan 2025", "Jun 2025", [
          "Built 6 custom DocTypes, 8 script reports and 10 print formats for 3 manufacturing and retail clients.",
          "Wrote server scripts and workflows for purchase approvals, cutting manual approval emails by about 70%.",
          "Migrated 25K item, customer and opening-stock records from Excel with data import templates and validation scripts.",
          "Integrated a courier REST API with Sales Invoice so tracking numbers update automatically.",
        ]],
      ],
      projects: [
        ["School fee management app", ["Frappe", "Python", "MariaDB"], "Custom Frappe app with fee schedules, SMS reminders and a parent portal.", "2024"],
        ["POS sales dashboard", ["ERPNext", "SQL", "Frappe Charts"], "Daily sales, margin and stock dashboards for a 4-branch retail chain.", "2024"],
      ],
      education: [["B.S. Information Technology", "University of Central Punjab", "Lahore", "2021", "2025", "Relevant courses: Databases, Web Engineering, Business Process Management."]],
      certifications: [["Frappe Framework Developer course", "Frappe School", "2024"], ["Python for Everybody", "Coursera (University of Michigan)", "2023"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Imran Haider",
      title: "ERP / CRM Developer | ERPNext, Odoo, Python, Integrations",
      location: "Jeddah, Saudi Arabia",
      email: "imran.haider@email.com",
      phone: "+966 54 123 4567",
      linkedin: "linkedin.com/in/imranhaider",
      github: "github.com/imranhaider",
      summary:
        "ERP and CRM developer with 5 years of experience implementing and customising ERPNext and Odoo for trading, manufacturing and services companies in Pakistan and Saudi Arabia. Builds custom apps, integrations and reports, and works with finance and operations users to map processes. Delivered ZATCA e-invoicing and multi-company setups.",
      skills: [
        ["ERP / CRM", ["ERPNext / Frappe", "Odoo 16-17", "Salesforce (basics)", "HubSpot CRM"]],
        ["Languages", ["Python", "JavaScript", "SQL", "Jinja", "XML / QWeb"]],
        ["Modules", ["accounting", "inventory", "manufacturing", "HR and payroll", "CRM", "POS"]],
        ["Integration", ["REST APIs", "webhooks", "payment gateways", "ZATCA e-invoicing", "WhatsApp API"]],
        ["Ops", ["Docker", "Linux servers", "Nginx", "backups", "Git", "CI/CD"]],
      ],
      experience: [
        ["ERP Developer", "Al Noor Trading Group", "Jeddah, Saudi Arabia", "Apr 2023", "Present", [
          "Own the ERPNext platform for 5 companies, 14 branches and 300 users across trading and distribution.",
          "Delivered ZATCA phase 2 e-invoicing integration; 100% of invoices now clear without manual fixes.",
          "Built a custom van-sales app with offline sync, cutting order-to-invoice time from 2 days to same day.",
          "Automated 12 finance and stock reports, saving the finance team about 40 hours a month.",
          "Gather requirements with finance, sales and warehouse managers and train users on new features.",
        ]],
        ["Odoo / ERPNext Developer", "Brightpath Digital", "Lahore, Pakistan", "Jul 2020", "Mar 2023", [
          "Implemented Odoo and ERPNext for 15 SMEs in manufacturing, education and retail.",
          "Developed custom Odoo modules in Python and QWeb for job costing and multi-level BOMs.",
          "Built Shopify and WooCommerce integrations syncing orders and stock every 5 minutes.",
          "Migrated legacy data (QuickBooks, Excel) with validation scripts and reconciliation reports.",
        ]],
      ],
      projects: [
        ["Open-source Frappe app: WhatsApp notifications", ["Frappe", "Python"], "Sends invoice and order updates over the WhatsApp Business API; used by 40+ sites.", "2024"],
      ],
      education: [["B.S. Computer Science", "COMSATS University", "Lahore, Pakistan", "2016", "2020"]],
      certifications: [["Odoo Certification (v16 Functional)", "Odoo S.A.", "2023"], ["Salesforce Certified Platform Developer I (in progress)", "Salesforce", "2025"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Tariq Mehmood",
      title: "Senior ERP / CRM Developer and Solution Lead | ERPNext, Salesforce, Integrations",
      location: "Birmingham, United Kingdom",
      email: "tariq.mehmood@email.com",
      phone: "+44 7700 900321",
      linkedin: "linkedin.com/in/tariqmehmood",
      github: "github.com/tariqmehmood",
      summary:
        "Senior ERP and CRM developer with 10 years of experience leading ERPNext, Odoo and Salesforce implementations for mid-size companies in the UK, the Gulf and Pakistan. Designs solution architecture, integrations and data migration, leads developers and consultants, and works directly with CFOs and operations heads. Known for on-time go-lives and clean, upgrade-safe customisations.",
      skills: [
        ["Platforms", ["ERPNext / Frappe", "Odoo", "Salesforce (Apex, LWC, Flows)", "Microsoft Dynamics 365 BC (basics)"]],
        ["Architecture", ["solution design", "multi-company and multi-currency", "integration architecture", "data migration", "performance tuning"]],
        ["Languages", ["Python", "JavaScript", "Apex", "SQL"]],
        ["Integration", ["REST / SOAP", "middleware (n8n, MuleSoft basics)", "e-commerce", "banking and payment APIs", "e-invoicing (ZATCA, FBR)"]],
        ["Delivery", ["Agile and phased go-lives", "UAT", "user training", "cut-over planning", "support SLAs"]],
        ["Leadership", ["team leadership", "pre-sales and estimates", "stakeholder management", "mentoring"]],
      ],
      experience: [
        ["Senior ERP / CRM Developer (Solution Lead)", "Northgate Business Systems", "Birmingham, UK", "Feb 2021", "Present", [
          "Lead a team of 6 developers and consultants delivering ERPNext and Salesforce projects for 20+ UK clients.",
          "Designed a Salesforce-to-ERPNext order-to-cash integration processing 15K orders a month with 99.9% sync accuracy.",
          "Led go-lives for 3 multi-company, multi-currency rollouts on time and within budget.",
          "Cut ERP page and report load times 60% through query optimisation, indexing and background jobs.",
          "Run pre-sales workshops and estimates; grew recurring support revenue 35%.",
        ]],
        ["ERP Team Lead", "Al Noor Trading Group", "Jeddah, Saudi Arabia", "Jan 2017", "Jan 2021", [
          "Led the in-house ERP team (4 developers) for a group of 7 companies.",
          "Replaced a legacy ERP with ERPNext across finance, inventory and HR for 450 users.",
          "Built supplier and customer portals that reduced email and phone queries by 50%.",
          "Defined coding standards, Git workflow and staging environments for safe upgrades.",
        ]],
        ["Software Developer (ERP)", "Indus ERP Solutions", "Lahore, Pakistan", "Jul 2014", "Dec 2016", [
          "Developed custom ERP modules and reports in Python and SQL for textile and pharma clients.",
          "Built FBR tax reports and payroll customisations.",
          "Trained client users and new developers.",
        ]],
      ],
      achievements: [
        "Frappe community contributor: 20+ merged pull requests to ERPNext and Frappe.",
        "Speaker, Frappe Conference 2024: \"Upgrade-safe ERPNext customisation\".",
      ],
      education: [["B.S. Computer Science", "University of Engineering and Technology (UET)", "Lahore, Pakistan", "2010", "2014"]],
      certifications: [["Salesforce Certified Platform Developer I", "Salesforce", "2022"], ["PRINCE2 Foundation", "AXELOS", "2021"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100], ["Arabic", "Conversational", 50]],
    },
  },
};

export const ARCHITECT: RoleSet = {
  dept: SE,
  field: "architecture",
  role: "Software Architect",
  keywords: {
    core: ["solution architecture", "system design", "cloud architecture (AWS / Azure)", "microservices", "API design", "integration patterns", "security architecture", "scalability", "architecture decision records", "stakeholder management", "technical leadership", "non-functional requirements"],
    nice: ["TOGAF", "domain-driven design", "event-driven architecture", "Kubernetes", "Terraform", "cost optimisation", "C4 model", "data architecture"],
    sources: [
      "https://learn.microsoft.com/en-us/azure/well-architected/architect-role/fundamentals",
      "https://accenture.wd103.myworkdayjobs.com/en-US/AccentureCareers/job/Solution-Architect_ATCI-5810758-S2072203-1",
      "https://understand-digital-data-roles-skills.service.gov.uk/role/solution-architect/",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Software / Solution Architect, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Abdullah Rehman",
      title: "Associate Software Architect | System Design, Cloud, APIs",
      location: "Karachi, Pakistan",
      email: "abdullah.rehman@email.com",
      phone: "+92 322 1234567",
      linkedin: "linkedin.com/in/abdullahrehman",
      github: "github.com/abdullahrehman",
      summary:
        "Associate software architect with 3 years as a backend engineer and 1 year supporting architecture work. Documents designs with C4 diagrams and decision records, reviews APIs, and helps teams meet performance and security requirements on AWS. Growing towards a solution architect role with a strong hands-on coding base.",
      skills: [
        ["Architecture", ["system design", "C4 model", "architecture decision records (ADRs)", "API design (REST, OpenAPI)"]],
        ["Cloud", ["AWS (EC2, ECS, RDS, S3, SQS)", "Docker", "Terraform (basics)"]],
        ["Engineering", ["Java", "Spring Boot", "Node.js", "PostgreSQL", "Redis"]],
        ["Quality", ["load testing (k6)", "OWASP Top 10", "observability basics"]],
        ["Tools", ["Git", "Draw.io / Structurizr", "Jira", "Confluence"]],
      ],
      experience: [
        ["Associate Software Architect", "Northbridge Fintech", "Karachi, Pakistan", "Jul 2024", "Present", [
          "Documented 9 services with C4 diagrams and wrote 14 architecture decision records with senior architects.",
          "Reviewed 30+ API designs against REST and security guidelines before build.",
          "Ran k6 load tests that found 2 database bottlenecks before a launch expecting 3x traffic.",
          "Built a proof of concept for event-driven notifications with SQS and Lambda, now in production.",
        ]],
        ["Software Engineer (Backend)", "Northbridge Fintech", "Karachi, Pakistan", "Jul 2021", "Jun 2024", [
          "Built payment APIs in Java and Spring Boot and moved 4 services to Docker on AWS ECS.",
        ]],
      ],
      projects: [
        ["Reference architecture: multi-tenant SaaS", ["AWS", "Terraform", "C4"], "Personal reference design with tenancy, auth and cost model, shared on GitHub (300 stars).", "2024"],
      ],
      education: [["B.S. Computer Science", "Institute of Business Administration (IBA)", "Karachi", "2017", "2021"]],
      certifications: [["AWS Certified Solutions Architect - Associate", "Amazon Web Services", "2024"], ["iSAQB Certified Professional for Software Architecture - Foundation (in progress)", "iSAQB", "2025"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Shahid Anwar",
      title: "Software Architect | Cloud-Native Systems, Microservices, Integration",
      location: "Dubai, UAE",
      email: "shahid.anwar@email.com",
      phone: "+971 55 123 4567",
      linkedin: "linkedin.com/in/shahidanwar",
      github: "github.com/shahidanwar",
      summary:
        "Software architect with 9 years in engineering, including 3 years designing cloud-native platforms on AWS and Azure for retail and government clients in the Gulf. Turns business goals into clear architectures, guides teams through delivery, and balances scalability, security and cost. Hands-on with Java, .NET, Kubernetes and event-driven integration.",
      skills: [
        ["Architecture", ["solution architecture", "microservices", "event-driven architecture", "domain-driven design", "integration patterns"]],
        ["Cloud", ["AWS", "Azure", "Kubernetes (EKS, AKS)", "Terraform", "API gateways"]],
        ["Engineering", ["Java", ".NET", "Node.js", "Kafka", "PostgreSQL", "Redis"]],
        ["Security", ["identity (OAuth 2.0, OIDC)", "zero trust", "data protection (UAE PDPL)"]],
        ["Governance", ["ADRs", "C4", "architecture reviews", "NFRs", "cost optimisation"]],
      ],
      experience: [
        ["Software Architect", "Gulf Retail Digital", "Dubai, UAE", "Mar 2022", "Present", [
          "Own the architecture of an omnichannel commerce platform serving 120 stores and 3M app users in 4 GCC countries.",
          "Designed the move from a monolith to 18 microservices on EKS with Kafka, enabling 10 teams to deploy independently.",
          "Set non-functional targets and capacity plans that kept 99.95% uptime through peak sales such as White Friday.",
          "Cut cloud spend 24% with reserved capacity, autoscaling and data lifecycle policies.",
          "Run architecture reviews and maintain decision records for all major changes.",
        ]],
        ["Senior Software Engineer / Tech Lead", "Systems Integration Co.", "Abu Dhabi, UAE", "Jan 2019", "Feb 2022", [
          "Led 6 engineers building e-government services in .NET and Azure for 500K residents.",
          "Designed integrations with national identity (UAE PASS) and payment gateways.",
          "Introduced CI/CD and infrastructure as code, cutting environment setup from weeks to hours.",
          "Worked with security teams on penetration test fixes and compliance audits.",
        ]],
        ["Software Engineer", "Indus Software Group", "Lahore, Pakistan", "Jul 2015", "Dec 2018", [
          "Developed Java and .NET applications for banking and telecom clients.",
          "Built shared libraries for logging, auth and messaging used across 8 projects.",
        ]],
      ],
      education: [["B.S. Software Engineering", "FAST National University (NUCES)", "Islamabad, Pakistan", "2011", "2015"]],
      certifications: [["AWS Certified Solutions Architect - Professional", "Amazon Web Services", "2023"], ["Microsoft Certified: Azure Solutions Architect Expert", "Microsoft", "2022"], ["TOGAF 9 Certified", "The Open Group", "2021"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Rehana Qadir",
      title: "Principal Software Architect | Enterprise Architecture, Cloud Strategy, Platforms",
      location: "New York, NY, USA",
      email: "rehana.qadir@email.com",
      phone: "+1 646 555 0164",
      linkedin: "linkedin.com/in/rehanaqadir",
      github: "github.com/rehanaqadir",
      summary:
        "Principal software architect with 15 years of experience leading architecture for large-scale financial and healthcare platforms in the US, the UK and the Gulf. Sets technology strategy and standards, leads architecture boards, and guides multi-team programmes from vision to production. Strong at aligning executives and engineers on trade-offs between speed, risk, security and cost.",
      skills: [
        ["Architecture", ["enterprise and solution architecture", "platform strategy", "domain-driven design", "event-driven systems", "data architecture"]],
        ["Cloud", ["AWS", "Azure", "multi-region resilience", "Kubernetes", "Terraform", "FinOps"]],
        ["Security & compliance", ["zero trust", "threat modelling", "SOC 2", "HIPAA", "PCI DSS"]],
        ["Governance", ["architecture review board", "TOGAF", "ADRs", "technology radar", "NFR frameworks"]],
        ["Engineering", ["Java", "Go", "Python", "Kafka", "PostgreSQL", "API management"]],
        ["Leadership", ["executive communication", "mentoring architects", "vendor evaluation", "budget ownership"]],
      ],
      experience: [
        ["Principal Software Architect", "Meridian Health Systems", "New York, USA", "Jan 2020", "Present", [
          "Lead architecture for a clinical data platform used by 40 hospitals and 9M patients, with HIPAA and SOC 2 controls.",
          "Defined the 3-year platform strategy and reference architectures adopted by 14 engineering teams (180 engineers).",
          "Designed a multi-region active-active setup on AWS with 99.99% availability and 15-minute RPO.",
          "Chair the architecture review board and introduced a technology radar and ADR process.",
          "Led vendor selection and integration for a USD 4M interoperability programme (HL7 FHIR).",
          "Mentor 6 solution architects; 2 promoted to lead architect.",
        ]],
        ["Lead Solution Architect", "Crescent Bank Digital", "Dubai, UAE", "Mar 2015", "Dec 2019", [
          "Owned architecture for digital banking channels serving 2M customers across 3 countries.",
          "Designed an API-first integration layer over core banking, launching 60+ APIs for partners and fintechs.",
          "Led the move of 70% of workloads to the cloud while meeting central bank regulations.",
          "Ran architecture governance for programmes worth USD 25M.",
        ]],
        ["Senior Software Engineer / Architect", "Finsoft Europe", "London, UK", "Jul 2010", "Feb 2015", [
          "Designed trading and risk systems in Java with low-latency messaging.",
          "Led a team of 5 engineers and introduced automated performance testing.",
        ]],
        ["Software Engineer", "Indus Software Group", "Lahore, Pakistan", "Jul 2008", "Jun 2010", [
          "Built enterprise applications in Java and Oracle for banking clients.",
        ]],
      ],
      achievements: [
        "Author of the company's cloud reference architecture, cited in 2 external audits as best practice.",
        "Speaker, O'Reilly Software Architecture Conference 2023: \"Architecture governance that teams like\".",
      ],
      education: [["M.S. Computer Science", "Imperial College London", "London, UK", "2009", "2010"], ["B.S. Computer Science", "LUMS", "Lahore, Pakistan", "2004", "2008"]],
      certifications: [["TOGAF 10 Enterprise Architecture Practitioner", "The Open Group", "2023"], ["AWS Certified Solutions Architect - Professional", "Amazon Web Services", "2022"], ["CISSP", "ISC2", "2021"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100], ["Arabic", "Basic", 30]],
    },
  },
};
