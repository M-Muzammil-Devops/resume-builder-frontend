import type { RoleSet } from "./types";

const SE = "software-engineering";
const LANG_PK: Array<[string, string, number]> = [["English", "Professional", 85], ["Urdu", "Native", 100]];
const LANG_GULF: Array<[string, string, number]> = [["English", "Fluent", 95], ["Urdu", "Native", 100], ["Arabic", "Basic", 30]];

export const EMBEDDED: RoleSet = {
  dept: SE,
  field: "embedded-iot",
  role: "Embedded Engineer",
  keywords: {
    core: ["C", "C++", "microcontrollers (ARM Cortex-M, STM32, ESP32)", "RTOS (FreeRTOS)", "embedded Linux", "UART / SPI / I2C", "firmware debugging", "oscilloscope / logic analyser", "Git", "unit testing", "low-power design", "IoT protocols (MQTT, BLE)"],
    nice: ["Yocto", "Zephyr", "OTA updates", "CAN bus", "Python test automation", "MISRA C", "PCB bring-up", "AWS IoT"],
    sources: [
      "https://amazon.jobs/en/jobs/10474496/embedded-software-engineer-ring",
      "https://www.inclimate.com/jobs/828573b7-e941-4733-8b2f-d035e9beb0dd/embedded-software-engineer-iot--biolite-110",
      "https://qareeb.io/careers/senior-embedded-firmware-engineer",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Embedded / Firmware Engineer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Ahmed Shah",
      title: "Junior Embedded Engineer | C, STM32, FreeRTOS, IoT",
      location: "Rawalpindi, Pakistan",
      email: "ahmed.shah@email.com",
      phone: "+92 345 1234567",
      linkedin: "linkedin.com/in/ahmedshah",
      github: "github.com/ahmedshah",
      summary:
        "Junior embedded engineer who writes C firmware for ARM Cortex-M and ESP32 boards and brings up sensors over UART, SPI and I2C. Completed a 6-month firmware internship and an IoT final-year project with FreeRTOS and MQTT. Comfortable debugging with oscilloscopes and logic analysers and eager to learn embedded Linux.",
      skills: [
        ["Languages", ["C", "C++", "Python", "Assembly (basics)"]],
        ["Hardware", ["STM32", "ESP32", "Arduino", "Raspberry Pi"]],
        ["Firmware", ["FreeRTOS", "HAL / LL drivers", "interrupts", "DMA", "low-power modes"]],
        ["Interfaces", ["UART", "SPI", "I2C", "ADC", "PWM", "MQTT", "BLE"]],
        ["Tools", ["STM32CubeIDE", "Git", "oscilloscope", "logic analyser", "Unity test framework"]],
      ],
      experience: [
        ["Embedded Firmware Intern", "VoltEdge Systems", "Islamabad, Pakistan", "Jan 2025", "Jun 2025", [
          "Wrote C drivers for 4 sensors (temperature, humidity, current, GPS) on STM32 over I2C, SPI and UART.",
          "Cut idle current from 18 mA to 2.1 mA with STOP mode and interrupt-driven wake-ups, extending battery life to 9 months.",
          "Added 40 unit tests with Unity and a Python hardware-in-the-loop script for board checks.",
          "Debugged timing issues with an oscilloscope and logic analyser during PCB bring-up of 2 prototype boards.",
        ]],
      ],
      projects: [
        ["Smart energy meter", ["ESP32", "FreeRTOS", "MQTT", "AWS IoT Core"], "Real-time power monitoring with OTA updates and a web dashboard; deployed in 12 campus labs.", "2024"],
        ["Line-following robot", ["STM32", "C", "PID control"], "Motor control with PWM and PID tuning; won 2nd place at a national robotics contest.", "2023"],
      ],
      education: [["B.E. Electrical Engineering (Electronics)", "NUST College of Electrical and Mechanical Engineering", "Rawalpindi", "2021", "2025", "Relevant courses: Microprocessor Systems, Embedded Systems, Digital Logic Design, Control Systems."]],
      certifications: [["Embedded Systems Essentials with Arm", "Arm Education / edX", "2024"], ["Introduction to FreeRTOS", "Udemy", "2024"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Rizwan Ali",
      title: "Embedded Software Engineer | C/C++, Embedded Linux, IoT",
      location: "Abu Dhabi, UAE",
      email: "rizwan.ali@email.com",
      phone: "+971 56 123 4567",
      linkedin: "linkedin.com/in/rizwanali",
      github: "github.com/rizwanali",
      summary:
        "Embedded software engineer with 5 years of experience developing firmware and embedded Linux software for IoT and industrial devices. Writes reliable C/C++ on ARM microcontrollers with FreeRTOS and Zephyr, builds Yocto images, and owns secure OTA updates and connectivity. Works closely with hardware, QA and cloud teams from prototype to production.",
      skills: [
        ["Languages", ["C", "C++17", "Python", "Bash"]],
        ["Platforms", ["ARM Cortex-M/A", "STM32", "nRF52", "i.MX8", "ESP32"]],
        ["OS", ["FreeRTOS", "Zephyr", "embedded Linux", "Yocto", "device drivers"]],
        ["Connectivity", ["BLE", "Wi-Fi", "LTE-M", "MQTT", "Modbus", "CAN"]],
        ["Quality", ["MISRA C", "unit tests (Ceedling, GoogleTest)", "HIL testing", "static analysis", "Git", "Jenkins"]],
      ],
      experience: [
        ["Embedded Software Engineer", "Sahra Smart Utilities", "Abu Dhabi, UAE", "Apr 2023", "Present", [
          "Develop firmware for smart water meters (nRF52, Zephyr, LTE-M) deployed to 150K homes.",
          "Built a secure OTA update system with signed images and rollback; update success rate reached 99.6%.",
          "Reduced average power use 35% through sleep scheduling and radio duty-cycling, meeting a 10-year battery target.",
          "Set up hardware-in-the-loop tests in Jenkins that run on every pull request across 3 board revisions.",
          "Work with hardware engineers on board bring-up and EMC test fixes.",
        ]],
        ["Firmware Engineer", "Pak Electron Labs", "Lahore, Pakistan", "Jul 2020", "Mar 2023", [
          "Wrote C firmware for inverter and solar charge controllers on STM32 with FreeRTOS.",
          "Implemented Modbus RTU and CAN communication with monitoring panels and BMS units.",
          "Built a Yocto-based gateway image on i.MX8 that collected data from 200 field devices.",
          "Brought MISRA C compliance from 60% to 95% with static analysis in CI.",
        ]],
      ],
      projects: [
        ["Open-source Zephyr sensor driver", ["C", "Zephyr"], "Contributed a driver for a humidity sensor accepted upstream.", "2024"],
      ],
      education: [["B.E. Electronic Engineering", "University of Engineering and Technology (UET)", "Lahore, Pakistan", "2016", "2020"]],
      certifications: [["Embedded Linux Development (LFD450 training)", "The Linux Foundation", "2023"], ["Certified LabVIEW Associate Developer", "NI", "2021"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Nadia Iqbal",
      title: "Senior Embedded Systems Engineer | Firmware Architecture, Connected Devices",
      location: "Cambridge, United Kingdom",
      email: "nadia.iqbal@email.com",
      phone: "+44 7700 900789",
      linkedin: "linkedin.com/in/nadiaiqbal",
      github: "github.com/nadiaiqbal",
      summary:
        "Senior embedded systems engineer with 10 years of experience leading firmware for connected consumer and medical devices. Defines firmware architecture, security and test strategy, and leads teams from concept to mass production. Experienced with safety and quality standards (IEC 62304, ISO 13485) and with shipping devices in the millions.",
      skills: [
        ["Languages", ["C", "C++", "Rust (embedded)", "Python"]],
        ["Architecture", ["firmware architecture", "RTOS design", "bootloaders", "power management", "secure boot"]],
        ["Platforms", ["ARM Cortex-M/A", "Nordic", "NXP", "TI", "embedded Linux (Yocto)"]],
        ["Connectivity", ["BLE", "Wi-Fi", "Thread / Matter", "cellular IoT", "AWS IoT"]],
        ["Quality & safety", ["IEC 62304", "ISO 13485", "MISRA C", "fuzzing", "HIL test rigs"]],
        ["Leadership", ["technical leadership", "vendor management", "hiring", "mentoring", "design reviews"]],
      ],
      experience: [
        ["Senior Embedded Systems Engineer", "Pulsewave Medical", "Cambridge, UK", "Jan 2021", "Present", [
          "Lead firmware for a wearable heart monitor (nRF5340, Zephyr, BLE) cleared for the UK and EU markets.",
          "Defined the firmware architecture, secure boot and encrypted OTA pipeline used across 3 product lines.",
          "Led IEC 62304 documentation and verification; passed notified-body audit with zero major findings.",
          "Built automated HIL rigs running 1,200 tests nightly, reducing escaped defects 60%.",
          "Manage 5 firmware engineers and 2 contract partners; run design reviews and hiring.",
        ]],
        ["Embedded Software Lead", "HomeSense IoT", "Dubai, UAE", "Mar 2017", "Dec 2020", [
          "Led a team of 4 building firmware for smart thermostats and sensors sold in 15 countries (1.2M units).",
          "Moved products to Thread and Matter-ready architecture with a shared hardware abstraction layer.",
          "Cut field return rate from 3.1% to 0.8% through better watchdogs, logging and OTA recovery.",
          "Worked with manufacturing partners in China on factory test and provisioning.",
        ]],
        ["Firmware Engineer", "VoltEdge Systems", "Islamabad, Pakistan", "Jul 2014", "Feb 2017", [
          "Developed C firmware for industrial data loggers and GSM telemetry units.",
          "Designed a bootloader with dual-bank updates used in 20K devices.",
          "Mentored 3 graduate engineers.",
        ]],
      ],
      achievements: [
        "Co-inventor on 2 granted patents for low-power wearable sensing.",
        "Speaker, Embedded World 2024: \"Secure OTA for medical wearables\".",
      ],
      education: [["M.Sc. Embedded Systems", "University of Southampton", "Southampton, UK", "2013", "2014"], ["B.E. Electrical Engineering", "NUST", "Islamabad, Pakistan", "2009", "2013"]],
      certifications: [["Certified Embedded Systems Professional (training)", "Barr Group", "2022"], ["ISO 13485 Internal Auditor", "BSI", "2021"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100]],
    },
  },
};

export const GAME_DEV: RoleSet = {
  dept: SE,
  field: "game-dev",
  role: "Game Developer",
  keywords: {
    core: ["Unity", "C#", "Unreal Engine", "C++", "gameplay programming", "physics", "UI", "optimisation / profiling", "mobile games", "Git / Perforce", "multiplayer / networking", "shipping titles"],
    nice: ["Blueprints", "shaders (HLSL)", "Addressables", "Photon / Mirror", "LiveOps", "analytics", "AR/VR", "monetisation"],
    sources: [
      "https://www.themetakey.com/careers/ue-unity-developer",
      "https://kokkugames.factorialhr.com/job_posting/game-developer-mid-sr-talent-pool-289093",
      "https://careers.lanterns-studios.com/job/56",
      "Rozee.pk, Bayt and LinkedIn postings (Pakistan, UAE/KSA, UK/US) for Game Developer, 2025-2026",
    ],
  },
  levels: {
    junior: {
      name: "Hassan Mirza",
      title: "Junior Game Developer | Unity, C#, Mobile Games",
      location: "Karachi, Pakistan",
      email: "hassan.mirza@email.com",
      phone: "+92 312 1234567",
      linkedin: "linkedin.com/in/hassanmirza",
      github: "github.com/hassanmirza",
      summary:
        "Junior game developer who builds gameplay, UI and tools in Unity with C#. Shipped 2 mobile games on Google Play and completed a 6-month internship on a hyper-casual studio team. Enjoys tight game feel, clean code and profiling games to run smoothly on low-end phones.",
      skills: [
        ["Engines", ["Unity", "Unreal Engine 5 (basics)"]],
        ["Programming", ["C#", "C++ (basics)", "object-oriented design", "design patterns"]],
        ["Gameplay", ["physics", "animation (Animator)", "UI (uGUI)", "AI (NavMesh, state machines)"]],
        ["Performance", ["Unity Profiler", "object pooling", "draw-call batching", "Addressables"]],
        ["Tools", ["Git", "Plastic SCM", "Trello / Jira", "Blender (basics)"]],
      ],
      experience: [
        ["Unity Developer Intern", "PixelForge Games", "Karachi, Pakistan", "Jan 2025", "Jun 2025", [
          "Built gameplay features and 15 UI screens in Unity and C# for 2 hyper-casual titles with 500K+ combined installs.",
          "Raised average frame rate on low-end Android phones from 38 to 58 FPS with object pooling and texture atlases.",
          "Integrated ads, in-app purchases and Firebase analytics events used for A/B tests.",
          "Fixed 30+ bugs from QA and playtests within weekly release cycles.",
        ]],
      ],
      projects: [
        ["Rooftop Runner (Google Play)", ["Unity", "C#", "Firebase"], "Endless runner with procedural levels and leaderboards; 10K+ downloads.", "2024"],
        ["Dungeon Duel", ["Unity", "C#", "Mirror networking"], "2-player online arena prototype with matchmaking and lag compensation.", "2024"],
      ],
      education: [["B.S. Computer Science (Game Development track)", "Iqra University", "Karachi", "2021", "2025", "Relevant courses: Computer Graphics, Game Design, Data Structures, Linear Algebra."]],
      certifications: [["Unity Certified User: Programmer", "Unity Technologies", "2024"], ["Game Design and Development", "Coursera (Michigan State University)", "2023"]],
      languages: LANG_PK,
    },
    mid: {
      name: "Faisal Khan",
      title: "Game Developer | Unity, C#, Multiplayer, LiveOps",
      location: "Riyadh, Saudi Arabia",
      email: "faisal.khan@email.com",
      phone: "+966 50 123 4567",
      linkedin: "linkedin.com/in/faisalkhan",
      github: "github.com/faisalkhan",
      summary:
        "Game developer with 5 years of experience building and shipping mobile and PC games in Unity and C#. Owns gameplay systems, multiplayer features and performance, and supports LiveOps with events and analytics. Experience with Saudi and Gulf publishers and Arabic localisation.",
      skills: [
        ["Engines", ["Unity (URP)", "Unreal Engine 5"]],
        ["Programming", ["C#", "C++", "SOLID", "ECS / DOTS (basics)"]],
        ["Multiplayer", ["Photon Fusion", "Netcode for GameObjects", "PlayFab", "dedicated servers"]],
        ["Systems", ["gameplay", "AI", "UI Toolkit", "shaders (Shader Graph)", "save systems"]],
        ["LiveOps", ["Remote Config", "Addressables", "analytics", "A/B testing", "in-app purchases"]],
      ],
      experience: [
        ["Game Developer", "Saqr Interactive", "Riyadh, Saudi Arabia", "Mar 2023", "Present", [
          "Develop gameplay and multiplayer systems for a mobile racing game with 4M installs across MENA.",
          "Built real-time 6-player races with Photon Fusion and client prediction, keeping input delay under 80 ms.",
          "Created a LiveOps event system with Remote Config and Addressables, enabling weekly events without app updates.",
          "Reduced crash rate 50% and memory use 30% through profiling and asset streaming.",
          "Led Arabic localisation and right-to-left UI with the art and QA teams.",
        ]],
        ["Unity Developer", "PixelForge Games", "Karachi, Pakistan", "Jul 2020", "Feb 2023", [
          "Shipped 7 casual and hyper-casual games from prototype to launch; 2 passed 1M downloads.",
          "Built reusable systems (ads, IAP, analytics, level editor) used in every new prototype.",
          "Worked with game designers on level tuning and data-driven difficulty curves.",
          "Mentored 2 junior developers.",
        ]],
      ],
      projects: [
        ["Global Game Jam 2024", ["Unity", "C#"], "Team lead for a 48-hour puzzle game, selected for the regional showcase.", "2024"],
      ],
      education: [["B.S. Computer Science", "SZABIST", "Karachi, Pakistan", "2016", "2020"]],
      certifications: [["Unity Certified Professional: Programmer", "Unity Technologies", "2022"]],
      languages: LANG_GULF,
    },
    senior: {
      name: "Danish Akhtar",
      title: "Senior Game Developer | Unreal Engine, C++, Gameplay Systems",
      location: "Montreal, Canada (UK/US studios)",
      email: "danish.akhtar@email.com",
      phone: "+1 514 555 0133",
      linkedin: "linkedin.com/in/danishakhtar",
      github: "github.com/danishakhtar",
      summary:
        "Senior game developer with 9 years of experience shipping console, PC and mobile titles in Unreal Engine and Unity. Leads gameplay and systems programming, sets technical direction with design and art, and mentors programmers. Shipped 6 titles including 2 AA console games.",
      skills: [
        ["Engines", ["Unreal Engine 4/5", "Unity", "custom engine tools"]],
        ["Programming", ["C++", "C#", "Blueprints", "Python tooling", "multithreading"]],
        ["Systems", ["gameplay ability system", "AI (behaviour trees)", "animation systems", "physics", "networking / replication"]],
        ["Performance", ["CPU/GPU profiling", "memory budgets", "console certification (PS5, Xbox)", "Insights / RenderDoc"]],
        ["Pipeline", ["Perforce", "build automation", "Jenkins", "crash reporting"]],
        ["Leadership", ["technical direction", "mentoring", "code review", "hiring", "cross-discipline collaboration"]],
      ],
      experience: [
        ["Senior Gameplay Programmer", "Northlight Arcade", "Montreal, Canada", "Feb 2021", "Present", [
          "Lead gameplay programming for an AA action game on PS5, Xbox Series X|S and PC (Unreal Engine 5).",
          "Designed the combat and ability framework on GAS used by 12 designers to build 150+ abilities.",
          "Hit a stable 60 FPS on consoles by cutting game-thread time 35% through profiling and multithreading.",
          "Owned replication for 4-player online co-op; desync bugs fell 70% before launch.",
          "Mentor 5 programmers and run technical interviews.",
        ]],
        ["Game Developer (Lead)", "Saqr Interactive", "Riyadh, Saudi Arabia", "Jan 2018", "Jan 2021", [
          "Led a team of 6 on a Unity mobile strategy game with 8M installs.",
          "Built server-authoritative multiplayer with PlayFab and anti-cheat checks.",
          "Set up automated builds and crash reporting, reducing release issues 40%.",
          "Worked with publishers on LiveOps roadmaps and monetisation.",
        ]],
        ["Game Programmer", "PixelForge Games", "Karachi, Pakistan", "Jul 2015", "Dec 2017", [
          "Developed gameplay and tools for 5 mobile games in Unity and C#.",
          "Created an in-house level editor that halved level production time.",
          "Trained 3 junior programmers.",
        ]],
      ],
      achievements: [
        "Shipped titles: 2 AA console games and 4 mobile games (over 12M combined players).",
        "Speaker, Develop:Brighton 2024: \"Building ability systems designers love\".",
      ],
      education: [["B.S. Computer Science", "FAST National University (NUCES)", "Karachi, Pakistan", "2011", "2015"]],
      certifications: [["Unreal Engine 5 C++ Developer", "Epic Games / GameDev.tv", "2021"]],
      languages: [["English", "Fluent", 100], ["Urdu", "Native", 100]],
    },
  },
};
