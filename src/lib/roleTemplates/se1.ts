import type { RoleSet } from "./types";

const SE = "software-engineering";
const LANG_PK: Array<[string, string, number]> = [["English", "Professional", 85], ["Urdu", "Native", 100]];
const LANG_GULF: Array<[string, string, number]> = [["English", "Fluent", 95], ["Urdu", "Native", 100], ["Arabic", "Basic", 30]];

export const FULL_STACK: RoleSet = {
  dept: SE,
  field: "full-stack",
  role: "Full Stack Developer",
  keywords: {
    core: ["React", "TypeScript", "JavaScript", "Node.js", "Express / NestJS", "REST APIs", "PostgreSQL", "MongoDB", "Git", "Docker", "CI/CD", "AWS", "unit testing", "Agile / Scrum", "code review", "responsive design"],
    nice: ["Next.js", "GraphQL", "Redis", "Kubernetes", "microservices", "Playwright", "Terraform", "system design"],
    sources: [
      "https://www.toptal.com/developers/full-stack/job-description",
      "https://enzrossi.com/resources/job-descriptions/full-stack-developer",
      "https://beon.tech/blog/full-stack-developer-job-description/",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Full Stack Developer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Ayesha Khan",
      title: "Junior Full Stack Developer | React, Node.js, PostgreSQL",
      location: "Lahore, Pakistan",
      email: "ayesha.khan@email.com",
      phone: "+92 300 1234567",
      linkedin: "linkedin.com/in/ayeshakhan",
      github: "github.com/ayeshakhan",
      summary:
        "Junior full stack developer who builds and ships features end to end with React, TypeScript, Node.js and PostgreSQL. Delivered 3 production-style apps and a 6-month internship with REST APIs, automated tests and CI/CD on GitHub Actions. Looking to join an Agile product team and grow into owning features from ticket to release.",
      skills: [
        ["Front end", ["React", "TypeScript", "JavaScript (ES6+)", "Next.js", "HTML5", "CSS3", "Tailwind CSS"]],
        ["Back end", ["Node.js", "Express", "REST APIs", "JWT / OAuth 2.0"]],
        ["Databases", ["PostgreSQL", "MongoDB", "Prisma"]],
        ["Testing", ["Jest", "React Testing Library", "Playwright", "Postman"]],
        ["DevOps & tools", ["Git", "GitHub Actions (CI/CD)", "Docker", "AWS (EC2, S3)", "Linux"]],
      ],
      experience: [
        ["Full Stack Developer Intern", "Softrix Labs", "Lahore, Pakistan", "Jan 2025", "Jun 2025", [
          "Built 8 React + TypeScript screens and 6 Node.js / Express REST endpoints backed by PostgreSQL for a customer portal used by 1,200 users.",
          "Wrote 45 Jest and React Testing Library tests, raising unit-test coverage on the module from 38% to 72%.",
          "Reduced a slow dashboard query from 2.4 s to 0.6 s by adding indexes and pagination.",
          "Shipped through GitHub Actions CI/CD to AWS EC2 in 2-week Agile sprints and fixed 20+ bugs from code review and QA.",
        ]],
      ],
      projects: [
        ["TaskBoard: team task manager", ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"], "JWT auth, role-based access and drag-and-drop boards, deployed with Docker on AWS; 12 Playwright end-to-end tests cover the main flows.", "2024"],
        ["ShopLite: e-commerce app", ["Next.js", "Express", "MongoDB", "Stripe API"], "Product search, cart and Stripe checkout with a Lighthouse mobile performance score of 94.", "2024"],
      ],
      education: [["B.S. Software Engineering", "University of Engineering and Technology (UET)", "Lahore", "2021", "2025", "CGPA 3.6 / 4.0. Relevant courses: Data Structures, Databases, Web Engineering, Software Testing."]],
      certifications: [["AWS Certified Cloud Practitioner", "Amazon Web Services", "2025"], ["Meta Front-End Developer", "Coursera", "2024"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Hamza Siddiqui",
      title: "Full Stack Developer | React, Node.js, AWS",
      location: "Dubai, UAE",
      email: "hamza.siddiqui@email.com",
      phone: "+971 50 123 4567",
      linkedin: "linkedin.com/in/hamzasiddiqui",
      github: "github.com/hamzasiddiqui",
      summary:
        "Full stack developer with 4+ years of experience building SaaS and e-commerce products with React, TypeScript, Node.js (NestJS) and PostgreSQL on AWS. Owns features from design discussion to production, writes tested and documented APIs, and improves performance and reliability. Comfortable in Agile teams across Pakistan and the Gulf, mentoring junior developers and working closely with product and QA.",
      skills: [
        ["Front end", ["React", "Next.js", "TypeScript", "Redux Toolkit", "React Query", "Tailwind CSS", "Accessibility (WCAG)"]],
        ["Back end", ["Node.js", "NestJS", "Express", "REST", "GraphQL", "WebSockets"]],
        ["Data", ["PostgreSQL", "MongoDB", "Redis", "Prisma", "TypeORM"]],
        ["Cloud & DevOps", ["AWS (EC2, ECS, S3, RDS, Lambda)", "Docker", "GitHub Actions", "Nginx", "Sentry"]],
        ["Quality", ["Jest", "Playwright", "Cypress", "code review", "OpenAPI"]],
      ],
      experience: [
        ["Full Stack Developer", "Souqly Commerce", "Dubai, UAE", "Mar 2023", "Present", [
          "Build and maintain a multi-vendor marketplace (React, NestJS, PostgreSQL) serving 120K monthly users in the UAE and KSA.",
          "Designed a checkout and payments service with Stripe and Checkout.com; payment failures dropped 35% after adding retries and idempotency keys.",
          "Cut average page load from 3.1 s to 1.4 s with Next.js server rendering, image optimisation and Redis caching.",
          "Moved services from EC2 to Docker on AWS ECS with GitHub Actions pipelines, reducing release time from 2 hours to 20 minutes.",
          "Mentor 2 junior developers through pairing and code review; wrote the team's API and testing guidelines.",
        ]],
        ["Software Engineer (Full Stack)", "Pixelbyte Labs", "Lahore, Pakistan", "Jul 2021", "Feb 2023", [
          "Delivered features for a US ed-tech client in React and Node.js across 2-week Scrum sprints with daily stand-ups in English.",
          "Built a GraphQL API layer used by web and mobile clients, replacing 14 ad-hoc REST endpoints.",
          "Raised test coverage from 41% to 78% with Jest and Cypress and added them as required CI checks.",
          "Resolved 60+ production issues using Sentry and logs, keeping the support backlog under 10 open tickets.",
        ]],
        ["Junior Web Developer", "WebCraft Studio", "Lahore, Pakistan", "Aug 2020", "Jun 2021", [
          "Built responsive admin dashboards in React and Express APIs with MongoDB for 4 client projects.",
          "Automated database backups and deployments with shell scripts and PM2.",
        ]],
      ],
      projects: [
        ["Open-source contribution: React form library", ["TypeScript", "React", "Jest"], "Merged 6 pull requests (accessibility fixes, tests and docs) in a library with 3K GitHub stars.", "2024"],
      ],
      education: [["B.S. Computer Science", "FAST National University (NUCES)", "Lahore, Pakistan", "2016", "2020", "Final-year project: real-time ride-sharing app (React Native, Node.js, Socket.io)."]],
      certifications: [["AWS Certified Developer - Associate", "Amazon Web Services", "2024"], ["Professional Scrum Master I (PSM I)", "Scrum.org", "2023"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Omar Farooq",
      title: "Senior Full Stack Engineer | TypeScript, Node.js, Cloud Architecture",
      location: "London, United Kingdom",
      email: "omar.farooq@email.com",
      phone: "+44 7700 900123",
      linkedin: "linkedin.com/in/omarfarooq",
      github: "github.com/omarfarooq",
      summary:
        "Senior full stack engineer with 8+ years of experience designing, building and scaling web platforms in TypeScript, React, Node.js and PostgreSQL on AWS. Leads features and teams from architecture to production, sets engineering standards for testing, observability and security, and partners with product to ship measurable outcomes. Experience across the UK, the Gulf and Pakistan, including remote teams of up to 9 engineers.",
      skills: [
        ["Languages", ["TypeScript", "JavaScript", "Python", "SQL"]],
        ["Front end", ["React", "Next.js", "React Native", "Design systems", "Web performance", "Accessibility (WCAG 2.2)"]],
        ["Back end", ["Node.js", "NestJS", "GraphQL", "REST", "event-driven architecture", "microservices", "Kafka", "RabbitMQ"]],
        ["Data", ["PostgreSQL", "DynamoDB", "Redis", "Elasticsearch"]],
        ["Cloud & DevOps", ["AWS", "Kubernetes (EKS)", "Terraform", "Docker", "GitHub Actions", "Datadog", "OpenTelemetry"]],
        ["Leadership", ["technical leadership", "system design", "mentoring", "hiring", "stakeholder management", "Agile delivery"]],
      ],
      experience: [
        ["Senior Full Stack Engineer", "Finvara", "London, UK", "Feb 2022", "Present", [
          "Lead a team of 6 engineers building a B2B payments platform (React, NestJS, PostgreSQL, Kafka) processing GBP 40M per month.",
          "Designed the move from a monolith to 7 event-driven services on AWS EKS; deployment frequency grew from weekly to 15 times a day.",
          "Introduced contract testing, feature flags and canary releases, cutting change-failure rate from 18% to 4%.",
          "Reduced cloud cost 27% (about GBP 110K a year) through right-sizing, Graviton instances and query tuning.",
          "Set up OpenTelemetry tracing and Datadog SLOs; p95 API latency fell from 850 ms to 240 ms.",
          "Run hiring loops and a mentoring programme; promoted 3 engineers to mid and senior levels.",
        ]],
        ["Full Stack Engineer (Lead)", "Rydo Mobility", "Dubai, UAE", "Jan 2019", "Jan 2022", [
          "Owned the merchant dashboard (React, Node.js, GraphQL) used by 25K restaurants across 10 cities.",
          "Built a real-time order tracking feature with WebSockets and Redis streams, reducing support tickets by 22%.",
          "Defined the front-end architecture and shared component library adopted by 4 product squads.",
          "Partnered with product and design on quarterly roadmaps and A/B tests that lifted merchant retention 9%.",
        ]],
        ["Software Engineer", "Indus Software Group", "Lahore, Pakistan", "Jul 2016", "Dec 2018", [
          "Developed enterprise web applications in Angular, Node.js and SQL Server for banking and telecom clients.",
          "Automated build and release pipelines with Jenkins and Docker, saving about 10 engineer-hours per week.",
          "Mentored 4 interns; 3 joined the company full time.",
        ]],
      ],
      achievements: [
        "Speaker, Node.js meetup London 2024: \"Event-driven Node.js services at scale\".",
        "Filed 1 patent application on reconciliation of real-time payment events (2023).",
      ],
      education: [["M.Sc. Software Engineering", "University of Manchester", "Manchester, UK", "2015", "2016"], ["B.S. Computer Science", "LUMS", "Lahore, Pakistan", "2011", "2015"]],
      certifications: [["AWS Certified Solutions Architect - Professional", "Amazon Web Services", "2024"], ["Certified Kubernetes Application Developer (CKAD)", "CNCF", "2023"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100], ["Arabic", "Conversational", 50]],
    },
  },
};

export const FRONTEND: RoleSet = {
  dept: SE,
  field: "frontend",
  role: "Frontend Developer",
  keywords: {
    core: ["React", "TypeScript", "JavaScript", "HTML5", "CSS3", "responsive design", "REST APIs", "state management", "Git", "unit testing", "accessibility (WCAG)", "web performance", "Figma", "Agile"],
    nice: ["Next.js", "Vue.js", "GraphQL", "Storybook", "Core Web Vitals", "micro-frontends", "Playwright", "design systems"],
    sources: [
      "https://krackit.in/resources/job-descriptions/engineering/frontend-developer",
      "https://job-boards.greenhouse.io/valtech/jobs/5036466101",
      "https://career.starlingglobal.io/jobs/frontend-engineer-react-typescript",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Frontend Developer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Fatima Noor",
      title: "Junior Frontend Developer | React, TypeScript, Tailwind CSS",
      location: "Karachi, Pakistan",
      email: "fatima.noor@email.com",
      phone: "+92 321 1234567",
      linkedin: "linkedin.com/in/fatimanoor",
      github: "github.com/fatimanoor",
      summary:
        "Junior frontend developer who turns Figma designs into fast, accessible and responsive React interfaces. Built 3 portfolio apps and completed a 6-month internship with TypeScript, REST APIs and unit tests. Keen to grow in a product team that cares about clean code, design systems and web performance.",
      skills: [
        ["Core", ["HTML5", "CSS3", "JavaScript (ES6+)", "TypeScript"]],
        ["Frameworks", ["React", "Next.js", "Redux Toolkit", "React Query"]],
        ["Styling", ["Tailwind CSS", "Sass", "CSS Grid / Flexbox", "responsive design"]],
        ["Quality", ["Jest", "React Testing Library", "Lighthouse", "WCAG basics"]],
        ["Tools", ["Git", "GitHub", "Figma", "Vite", "Chrome DevTools"]],
      ],
      experience: [
        ["Frontend Developer Intern", "BlueOrbit Technologies", "Karachi, Pakistan", "Feb 2025", "Jul 2025", [
          "Built 12 reusable React + TypeScript components from Figma for a client dashboard, used across 5 pages.",
          "Connected screens to REST APIs with React Query, adding loading, empty and error states.",
          "Improved the Lighthouse accessibility score from 71 to 96 with semantic HTML, labels and keyboard support.",
          "Wrote 30 unit tests with Jest and React Testing Library and fixed 15 UI bugs found in QA.",
        ]],
      ],
      projects: [
        ["Movie Finder", ["React", "TypeScript", "TMDB API", "Tailwind CSS"], "Search, filters and infinite scroll with debounced API calls; deployed on Vercel with a mobile Lighthouse performance score of 95.", "2024"],
        ["Personal portfolio", ["Next.js", "MDX", "Framer Motion"], "Static site with a blog, dark mode and 100/100 accessibility score.", "2024"],
      ],
      education: [["B.S. Computer Science", "NED University of Engineering and Technology", "Karachi", "2021", "2025", "Relevant courses: Web Development, Human-Computer Interaction, Data Structures."]],
      certifications: [["Meta Front-End Developer", "Coursera", "2024"], ["Responsive Web Design", "freeCodeCamp", "2023"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Bilal Ahmed",
      title: "Frontend Developer | React, Next.js, TypeScript",
      location: "Riyadh, Saudi Arabia",
      email: "bilal.ahmed@email.com",
      phone: "+966 55 123 4567",
      linkedin: "linkedin.com/in/bilalahmed",
      github: "github.com/bilalahmed",
      summary:
        "Frontend developer with 4+ years of experience building fast, accessible web apps in React, Next.js and TypeScript. Translates Figma designs into reusable components, improves Core Web Vitals, and works closely with designers, back-end engineers and QA in Agile teams. Experience with bilingual Arabic/English (RTL) interfaces for Gulf clients.",
      skills: [
        ["Languages", ["TypeScript", "JavaScript", "HTML5", "CSS3"]],
        ["Frameworks", ["React", "Next.js", "Redux Toolkit", "Zustand", "React Query"]],
        ["UI", ["Tailwind CSS", "Styled Components", "Storybook", "design systems", "RTL / i18n"]],
        ["Quality", ["Jest", "Playwright", "Cypress", "WCAG 2.1 AA", "Core Web Vitals"]],
        ["Tools", ["Git", "GitHub Actions", "Figma", "Webpack", "Vite", "Sentry"]],
      ],
      experience: [
        ["Frontend Developer", "PayLater Arabia", "Riyadh, Saudi Arabia", "Apr 2023", "Present", [
          "Build customer and merchant web apps in Next.js and TypeScript used by 2M+ shoppers in KSA and the UAE.",
          "Led the Arabic/English RTL rework of the checkout, raising Arabic-language conversion by 11%.",
          "Improved LCP from 3.4 s to 1.8 s and CLS to under 0.05 through code splitting, image optimisation and caching.",
          "Built 40+ components in a Storybook design system shared by 3 squads, with visual and unit tests.",
          "Review pull requests and pair with back-end engineers on API contracts (REST and GraphQL).",
        ]],
        ["Frontend Engineer", "Codewave Solutions", "Lahore, Pakistan", "Jun 2021", "Mar 2023", [
          "Delivered React dashboards for US healthcare and logistics clients in 2-week Scrum sprints.",
          "Introduced Playwright end-to-end tests in CI, catching 25+ regressions before release.",
          "Fixed accessibility issues to meet WCAG 2.1 AA for a public-sector client audit.",
          "Reduced bundle size 38% by removing unused libraries and lazy loading routes.",
        ]],
        ["Junior Frontend Developer", "Brightpath Digital", "Lahore, Pakistan", "Aug 2020", "May 2021", [
          "Built responsive pages in React and Sass from Figma designs for 6 marketing and admin projects.",
          "Integrated REST APIs and form validation with React Hook Form.",
        ]],
      ],
      projects: [
        ["Open-source: accessible date picker", ["React", "TypeScript"], "Published an npm package with keyboard and screen-reader support; 4K weekly downloads.", "2024"],
      ],
      education: [["B.S. Software Engineering", "COMSATS University", "Islamabad, Pakistan", "2016", "2020"]],
      certifications: [["Professional Scrum Developer (PSD I)", "Scrum.org", "2023"], ["Web Accessibility (WAS) training", "Deque University", "2022"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Sana Malik",
      title: "Senior Frontend Engineer | React, Design Systems, Web Performance",
      location: "Austin, TX, USA (Remote)",
      email: "sana.malik@email.com",
      phone: "+1 512 555 0147",
      linkedin: "linkedin.com/in/sanamalik",
      github: "github.com/sanamalik",
      summary:
        "Senior frontend engineer with 8+ years of experience leading React and TypeScript work on large consumer and SaaS products. Builds design systems, sets front-end architecture and performance budgets, and mentors engineers. Known for turning ambiguous product ideas into accessible, fast and well-tested interfaces in close partnership with design and product.",
      skills: [
        ["Languages", ["TypeScript", "JavaScript", "HTML", "CSS", "Node.js"]],
        ["Architecture", ["React", "Next.js (App Router)", "micro-frontends", "module federation", "server components", "GraphQL (Apollo)"]],
        ["Design systems", ["Storybook", "design tokens", "Radix UI", "theming", "documentation"]],
        ["Quality", ["Jest", "Playwright", "visual regression (Chromatic)", "WCAG 2.2 AA", "Core Web Vitals"]],
        ["Delivery", ["CI/CD", "feature flags", "observability (Sentry, Datadog RUM)", "A/B testing"]],
        ["Leadership", ["technical leadership", "mentoring", "RFCs", "hiring", "cross-team collaboration"]],
      ],
      experience: [
        ["Senior Frontend Engineer", "CareBridge Health", "Remote, USA", "Jan 2022", "Present", [
          "Lead front-end architecture for a patient and clinician platform (Next.js, TypeScript, GraphQL) used by 600K patients.",
          "Built and own a design system of 80+ components with tokens and docs, cutting new-feature UI time by about 40%.",
          "Defined performance budgets and RUM dashboards; 90% of page views now pass Core Web Vitals (up from 52%).",
          "Led a WCAG 2.2 AA programme across 4 teams and closed 300+ accessibility issues ahead of an external audit.",
          "Mentor 5 engineers, run front-end guild sessions and lead hiring interviews.",
        ]],
        ["Frontend Engineer (Lead)", "Bazaar Gulf", "Dubai, UAE", "Mar 2019", "Dec 2021", [
          "Led a squad of 4 front-end engineers on product listing and search pages serving 30M monthly visits.",
          "Moved the storefront to server-side rendering with Next.js, improving organic traffic 18%.",
          "Introduced micro-frontends with module federation so 6 teams could release independently.",
          "Built RTL-first Arabic/English components and experiment tooling for A/B tests.",
        ]],
        ["Software Engineer (Front End)", "LeaseTech Systems", "Lahore, Pakistan", "Jul 2016", "Feb 2019", [
          "Built Angular and React modules for a leasing and finance product used by banks in 20+ countries.",
          "Created shared UI components and unit tests, reducing UI defects in releases by 30%.",
          "Trained 6 new hires on JavaScript, Git and code review.",
        ]],
      ],
      achievements: [
        "Speaker, React Summit 2024 remote track: \"Design tokens that scale across brands\".",
        "Maintainer of an open-source accessibility linting plugin with 1.2K GitHub stars.",
      ],
      education: [["B.S. Computer Science", "LUMS", "Lahore, Pakistan", "2012", "2016"]],
      certifications: [["Certified Professional in Accessibility Core Competencies (CPACC)", "IAAP", "2023"], ["AWS Certified Cloud Practitioner", "Amazon Web Services", "2022"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100]],
    },
  },
};
