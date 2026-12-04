import type { RoleSet } from "./types";

const SE = "software-engineering";
const LANG_PK: Array<[string, string, number]> = [["English", "Professional", 85], ["Urdu", "Native", 100]];
const LANG_GULF: Array<[string, string, number]> = [["English", "Fluent", 95], ["Urdu", "Native", 100], ["Arabic", "Basic", 30]];

export const BACKEND: RoleSet = {
  dept: SE,
  field: "backend",
  role: "Backend Developer",
  keywords: {
    core: ["REST APIs", "Node.js / Java / Python / Go", "SQL", "PostgreSQL", "MySQL", "microservices", "Docker", "CI/CD", "Git", "unit testing", "authentication", "caching (Redis)", "message queues", "cloud (AWS / Azure)"],
    nice: ["Kubernetes", "Kafka", "gRPC", "GraphQL", "event-driven architecture", "observability", "Terraform", "system design"],
    sources: [
      "https://jobs.ashbyhq.com/quo/bd7daa98-0de4-402a-ba44-db953221bc58",
      "https://jobs.a16z.com/jobs/jeeves/75cb18c2-fb97-4469-b000-2df1b7d73ce9--senior-backend-engineer",
      "https://resources.workable.com/senior-backend-engineer-job-description",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Backend Developer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Usman Tariq",
      title: "Junior Backend Developer | Node.js, Python, PostgreSQL",
      location: "Islamabad, Pakistan",
      email: "usman.tariq@email.com",
      phone: "+92 333 1234567",
      linkedin: "linkedin.com/in/usmantariq",
      github: "github.com/usmantariq",
      summary:
        "Junior backend developer who builds secure, tested REST APIs with Node.js, Python and PostgreSQL. Completed a 6-month internship on a payments API and 3 backend projects with Docker, Redis and CI/CD. Wants to grow in a team that values clean code, code review and reliable systems.",
      skills: [
        ["Languages", ["JavaScript / TypeScript", "Python", "SQL"]],
        ["Frameworks", ["Node.js", "Express", "NestJS", "FastAPI"]],
        ["Data", ["PostgreSQL", "MySQL", "Redis", "Prisma"]],
        ["APIs & security", ["REST", "OpenAPI / Swagger", "JWT", "OAuth 2.0", "input validation"]],
        ["Tools", ["Git", "Docker", "GitHub Actions", "Postman", "Linux", "Jest", "Pytest"]],
      ],
      experience: [
        ["Backend Developer Intern", "PayNest Technologies", "Islamabad, Pakistan", "Jan 2025", "Jun 2025", [
          "Built 9 REST endpoints in NestJS and PostgreSQL for a wallet top-up feature handling 3K transactions a day.",
          "Added Redis caching to the balance lookup, cutting response time from 420 ms to 90 ms.",
          "Wrote 50 unit and integration tests with Jest and Supertest and documented the API in Swagger.",
          "Fixed 18 bugs from code review and QA and joined on-call shadowing with the platform team.",
        ]],
      ],
      projects: [
        ["URL shortener API", ["FastAPI", "PostgreSQL", "Redis", "Docker"], "Rate-limited API with analytics; handles 1K requests per second in a local k6 load test.", "2024"],
        ["Library management system", ["Node.js", "Express", "MySQL"], "Role-based access, background email jobs with BullMQ and a CI pipeline on GitHub Actions.", "2024"],
      ],
      education: [["B.S. Computer Science", "National University of Sciences and Technology (NUST)", "Islamabad", "2021", "2025", "Relevant courses: Databases, Operating Systems, Computer Networks, Software Construction."]],
      certifications: [["AWS Certified Cloud Practitioner", "Amazon Web Services", "2025"], ["MongoDB Associate Developer", "MongoDB University", "2024"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Ali Raza",
      title: "Backend Developer | Java, Spring Boot, Microservices",
      location: "Dubai, UAE",
      email: "ali.raza@email.com",
      phone: "+971 52 123 4567",
      linkedin: "linkedin.com/in/aliraza",
      github: "github.com/aliraza",
      summary:
        "Backend developer with 5 years of experience building high-traffic APIs and microservices in Java (Spring Boot) and Node.js on AWS. Designs data models, improves performance and reliability, and ships with automated tests and CI/CD. Experience in fintech and logistics across Pakistan and the UAE.",
      skills: [
        ["Languages", ["Java 17", "TypeScript", "Python", "SQL"]],
        ["Frameworks", ["Spring Boot", "Spring Cloud", "Node.js", "NestJS"]],
        ["Data & messaging", ["PostgreSQL", "MySQL", "MongoDB", "Redis", "Kafka", "RabbitMQ"]],
        ["Cloud & DevOps", ["AWS (ECS, RDS, SQS, Lambda)", "Docker", "Kubernetes", "Jenkins", "GitHub Actions"]],
        ["Practices", ["microservices", "REST", "gRPC", "TDD", "observability (Prometheus, Grafana)"]],
      ],
      experience: [
        ["Backend Developer", "FleetLink Logistics", "Dubai, UAE", "May 2023", "Present", [
          "Build Spring Boot microservices for shipment tracking and billing, handling 2M API calls a day across the GCC.",
          "Designed an event-driven pipeline with Kafka that reduced tracking update delay from 5 minutes to under 10 seconds.",
          "Cut p95 latency of the pricing API from 900 ms to 180 ms with query tuning, indexes and Redis caching.",
          "Raised integration-test coverage to 80% with Testcontainers and added contract tests to the CI pipeline.",
          "Join the on-call rotation; wrote runbooks that cut mean time to recovery from 70 to 25 minutes.",
        ]],
        ["Software Engineer (Backend)", "Northbridge Fintech", "Karachi, Pakistan", "Jul 2020", "Apr 2023", [
          "Developed payment and KYC APIs in Java and Spring Boot integrated with 4 local banks and 1Link.",
          "Built a reconciliation service that matched 500K transactions nightly and flagged mismatches automatically.",
          "Containerised 6 services with Docker and moved them to Kubernetes with Jenkins pipelines.",
          "Worked with security on OWASP fixes and PCI DSS audit evidence.",
        ]],
      ],
      projects: [
        ["Rate limiter library", ["Java", "Redis"], "Open-source token-bucket rate limiter for Spring Boot used in 3 internal services.", "2023"],
      ],
      education: [["B.E. Software Engineering", "Mehran University of Engineering and Technology", "Jamshoro, Pakistan", "2016", "2020"]],
      certifications: [["Oracle Certified Professional: Java SE 17 Developer", "Oracle", "2023"], ["AWS Certified Developer - Associate", "Amazon Web Services", "2024"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Zainab Hussain",
      title: "Senior Backend Engineer | Distributed Systems, Go, AWS",
      location: "Toronto, Canada (Remote, US/UK teams)",
      email: "zainab.hussain@email.com",
      phone: "+1 416 555 0182",
      linkedin: "linkedin.com/in/zainabhussain",
      github: "github.com/zainabhussain",
      summary:
        "Senior backend engineer with 9 years of experience designing distributed systems and APIs in Go, Java and Python. Leads architecture for high-scale services, sets reliability and security standards, and mentors engineers across time zones. Track record of cutting latency and cost while keeping 99.95%+ availability.",
      skills: [
        ["Languages", ["Go", "Java", "Python", "SQL"]],
        ["Architecture", ["distributed systems", "microservices", "event-driven design", "domain-driven design", "API design (REST, gRPC)"]],
        ["Data", ["PostgreSQL", "DynamoDB", "Cassandra", "Redis", "Kafka", "Elasticsearch"]],
        ["Cloud & reliability", ["AWS", "Kubernetes", "Terraform", "SLOs", "incident management", "OpenTelemetry"]],
        ["Security", ["OAuth 2.0 / OIDC", "secrets management", "threat modelling", "SOC 2 controls"]],
        ["Leadership", ["technical leadership", "design reviews", "mentoring", "hiring", "roadmap planning"]],
      ],
      experience: [
        ["Senior Backend Engineer", "Ledgerly", "Remote (US)", "Mar 2021", "Present", [
          "Tech lead for the core ledger platform (Go, PostgreSQL, Kafka) recording USD 2B in payments a year at 99.97% availability.",
          "Led the redesign of the posting engine into an event-sourced service, increasing throughput 6x with exactly-once processing.",
          "Defined SLOs, alerting and incident reviews for 12 services; customer-facing incidents fell 45% year over year.",
          "Cut AWS spend 31% through autoscaling, storage tiering and removing idle resources.",
          "Run design reviews and mentor 6 engineers; 2 promoted to senior.",
        ]],
        ["Backend Engineer (Lead)", "Wasla Telecom", "Riyadh, Saudi Arabia", "Jan 2018", "Feb 2021", [
          "Led 5 engineers building billing and subscriber APIs in Java and Spring Boot for 8M subscribers.",
          "Moved batch billing to streaming with Kafka, shortening the billing cycle from 3 days to 6 hours.",
          "Introduced API gateway, rate limiting and OAuth 2.0 across 30+ partner integrations.",
          "Worked with compliance teams on data residency and audit requirements.",
        ]],
        ["Software Engineer", "Indus Software Group", "Lahore, Pakistan", "Jul 2015", "Dec 2017", [
          "Built backend services in Java and Python for banking and telecom clients.",
          "Automated deployments with Jenkins and Ansible, reducing release effort by about 60%.",
          "Mentored 5 graduate engineers in code review and testing practices.",
        ]],
      ],
      achievements: [
        "Speaker, GopherCon EU 2024 lightning talk: \"Exactly-once ledgers in Go\".",
        "Author of an internal reliability handbook adopted by 4 engineering teams.",
      ],
      education: [["M.S. Computer Science", "University of Toronto", "Toronto, Canada", "2013", "2015"], ["B.S. Computer Science", "FAST National University (NUCES)", "Karachi, Pakistan", "2009", "2013"]],
      certifications: [["AWS Certified Solutions Architect - Professional", "Amazon Web Services", "2023"], ["Certified Kubernetes Administrator (CKA)", "CNCF", "2022"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100]],
    },
  },
};

export const MOBILE: RoleSet = {
  dept: SE,
  field: "mobile",
  role: "Mobile App Developer",
  keywords: {
    core: ["Android (Kotlin)", "iOS (Swift)", "Flutter / React Native", "REST APIs", "Firebase", "Git", "app store release", "MVVM / clean architecture", "unit testing", "push notifications", "offline storage", "performance"],
    nice: ["Jetpack Compose", "SwiftUI", "GraphQL", "CI/CD (Fastlane)", "analytics", "accessibility", "app security"],
    sources: [
      "https://mtb.wd5.myworkdayjobs.com/en-US/MTB/job/Senior-Mobile-Developer---Android-iOS_R90795",
      "https://job-boards.greenhouse.io/gleanwork/jobs/4746685005",
      "https://resources.rework.com/libraries/job-description-templates/mobile-developer",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Mobile App Developer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Hira Aslam",
      title: "Junior Mobile App Developer | Flutter, Kotlin, Firebase",
      location: "Lahore, Pakistan",
      email: "hira.aslam@email.com",
      phone: "+92 301 1234567",
      linkedin: "linkedin.com/in/hiraaslam",
      github: "github.com/hiraaslam",
      summary:
        "Junior mobile developer who builds cross-platform apps with Flutter and native Android with Kotlin. Published 2 apps on Google Play and completed a 6-month internship with REST APIs, Firebase and automated tests. Looking to grow in a team that ships polished, reliable mobile products.",
      skills: [
        ["Mobile", ["Flutter", "Dart", "Kotlin", "Jetpack Compose", "React Native (basics)"]],
        ["Architecture", ["MVVM", "BLoC", "Provider", "clean architecture"]],
        ["Backend services", ["Firebase (Auth, Firestore, FCM)", "REST APIs", "SQLite / Hive"]],
        ["Quality", ["unit and widget tests", "Firebase Crashlytics", "Android Studio profiler"]],
        ["Tools", ["Git", "GitHub Actions", "Figma", "Google Play Console"]],
      ],
      experience: [
        ["Mobile Developer Intern", "AppVerse Studio", "Lahore, Pakistan", "Feb 2025", "Jul 2025", [
          "Built 10 Flutter screens for a food-delivery app connected to REST APIs, used by 5K beta testers.",
          "Added push notifications with Firebase Cloud Messaging and deep links for order updates.",
          "Cut app start time from 3.2 s to 1.6 s by lazy loading and caching images.",
          "Wrote 35 unit and widget tests and fixed 20 bugs reported in Crashlytics and QA.",
        ]],
      ],
      projects: [
        ["Budget Buddy (Google Play)", ["Flutter", "Hive", "Firebase Auth"], "Offline-first expense tracker with charts and monthly reports; 1K+ downloads and 4.6-star rating.", "2024"],
        ["Campus Connect", ["Kotlin", "Jetpack Compose", "Firestore"], "University events app with sign-in, RSVPs and reminders.", "2024"],
      ],
      education: [["B.S. Computer Science", "University of the Punjab (PUCIT)", "Lahore", "2021", "2025", "Relevant courses: Mobile Application Development, Databases, Software Engineering."]],
      certifications: [["Associate Android Developer (training track)", "Google Developers", "2024"], ["Flutter & Dart: The Complete Guide", "Udemy", "2023"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Saad Qureshi",
      title: "Mobile App Developer | iOS (Swift), Android (Kotlin), Flutter",
      location: "Doha, Qatar",
      email: "saad.qureshi@email.com",
      phone: "+974 5512 3456",
      linkedin: "linkedin.com/in/saadqureshi",
      github: "github.com/saadqureshi",
      summary:
        "Mobile app developer with 5 years of experience building and releasing iOS, Android and Flutter apps for fintech and retail. Writes clean, tested code with MVVM and clean architecture, improves app performance and stability, and owns releases on the App Store and Google Play. Experience with Arabic/English (RTL) apps for Gulf markets.",
      skills: [
        ["Native", ["Swift", "SwiftUI", "UIKit", "Kotlin", "Jetpack Compose"]],
        ["Cross-platform", ["Flutter", "Dart", "React Native"]],
        ["Architecture", ["MVVM", "clean architecture", "Combine", "Coroutines / Flow", "dependency injection"]],
        ["Services", ["REST", "GraphQL", "Firebase", "push notifications", "in-app payments", "Core Data / Room"]],
        ["Delivery", ["Fastlane", "Bitrise", "GitHub Actions", "XCTest", "Espresso", "Crashlytics"]],
      ],
      experience: [
        ["Mobile App Developer", "Rayyan Bank Digital", "Doha, Qatar", "Jun 2023", "Present", [
          "Build features for the bank's iOS and Android apps (Swift, Kotlin) used by 400K customers.",
          "Delivered biometric login, card controls and Apple Pay / Google Pay; digital card usage grew 28%.",
          "Raised crash-free sessions from 98.1% to 99.7% by fixing memory leaks and threading issues.",
          "Automated builds and store releases with Fastlane and Bitrise, cutting release prep from a day to 1 hour.",
          "Implemented Arabic/English RTL layouts and accessibility labels across 60+ screens.",
        ]],
        ["Flutter Developer", "Brightpath Digital", "Lahore, Pakistan", "Jul 2020", "May 2023", [
          "Built 6 Flutter apps for retail and healthcare clients in the US and UAE, from design to store release.",
          "Created a shared Flutter component package used across projects, saving about 3 weeks per app.",
          "Integrated payments (Stripe, PayTabs), maps and offline sync with SQLite.",
          "Mentored 2 junior developers and reviewed pull requests.",
        ]],
      ],
      projects: [
        ["Prayer Times & Qibla app", ["Flutter", "Riverpod"], "Personal app with 50K+ downloads and widgets for iOS and Android.", "2022"],
      ],
      education: [["B.S. Software Engineering", "University of Engineering and Technology (UET)", "Taxila, Pakistan", "2016", "2020"]],
      certifications: [["Google Associate Android Developer", "Google", "2022"], ["Professional Scrum Developer (PSD I)", "Scrum.org", "2023"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Kamran Javed",
      title: "Senior Mobile Engineer | iOS, Android, Mobile Architecture",
      location: "Manchester, United Kingdom",
      email: "kamran.javed@email.com",
      phone: "+44 7700 900456",
      linkedin: "linkedin.com/in/kamranjaved",
      github: "github.com/kamranjaved",
      summary:
        "Senior mobile engineer with 9 years of experience leading iOS and Android development for consumer apps with millions of users. Sets mobile architecture, release and quality standards, and leads cross-functional squads with product and design. Focused on performance, accessibility and safe, frequent releases.",
      skills: [
        ["Native", ["Swift", "SwiftUI", "Kotlin", "Jetpack Compose", "Kotlin Multiplatform"]],
        ["Architecture", ["modular architecture", "MVVM / MVI", "offline-first", "feature flags", "server-driven UI"]],
        ["Quality", ["XCTest", "Espresso", "snapshot testing", "performance profiling", "accessibility"]],
        ["Delivery", ["CI/CD (Fastlane, GitHub Actions)", "phased rollouts", "Crashlytics", "analytics", "A/B testing"]],
        ["Security", ["OWASP MASVS", "certificate pinning", "secure storage", "GDPR"]],
        ["Leadership", ["technical leadership", "mentoring", "hiring", "roadmap planning"]],
      ],
      experience: [
        ["Senior Mobile Engineer", "Cartwise", "Manchester, UK", "Apr 2021", "Present", [
          "Lead a squad of 7 iOS and Android engineers on a grocery app with 3M monthly users and a 4.8-star rating.",
          "Split the iOS and Android apps into 40 feature modules, cutting build times 55% and letting 4 teams release independently.",
          "Introduced phased rollouts, feature flags and crash budgets; crash-free users stay above 99.8%.",
          "Led checkout redesign with product and design that lifted mobile conversion 12%.",
          "Mentor engineers and run hiring for mobile roles; grew the team from 3 to 9.",
        ]],
        ["Lead iOS Developer", "Rydo Mobility", "Dubai, UAE", "Feb 2018", "Mar 2021", [
          "Led iOS development of a ride and delivery app serving 6 Gulf countries.",
          "Rebuilt the ordering flow in SwiftUI and Combine, reducing UI bugs 40%.",
          "Cut app size 30% and cold start from 2.8 s to 1.2 s.",
          "Worked with backend teams on GraphQL schema design for mobile.",
        ]],
        ["Mobile Developer", "WebCraft Studio", "Karachi, Pakistan", "Jul 2015", "Jan 2018", [
          "Built 10+ native iOS and Android apps for local and international clients.",
          "Set up the company's first mobile CI pipeline and code review process.",
          "Trained 4 junior developers.",
        ]],
      ],
      achievements: [
        "Speaker, iOS Dev UK 2024: \"Modular apps without the pain\".",
        "Open-source maintainer of a Swift networking library with 2K GitHub stars.",
      ],
      education: [["B.S. Computer Science", "Institute of Business Administration (IBA)", "Karachi, Pakistan", "2011", "2015"]],
      certifications: [["Certified ScrumMaster (CSM)", "Scrum Alliance", "2021"], ["AWS Certified Cloud Practitioner", "Amazon Web Services", "2022"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100]],
    },
  },
};
