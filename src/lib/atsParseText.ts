/**
 * ATS Checker: turns the plain text of an uploaded resume (PDF or DOCX) into editor-shaped content, so the
 * same /ats/analyze engine that scores CVotter resumes can score it. Heuristic by design: it mirrors how a
 * parser reads a flat file (headings, dated roles, bullets) and never invents content that is not in the text.
 */
import type { ResumeContent, ResumeSection } from "@/shared";

type Kind = "summary" | "experience" | "education" | "skills" | "projects" | "certifications" | "achievements" | "languages" | "other";

const HEADINGS: Array<[Kind, RegExp]> = [
  ["summary", /^(professional |career )?(summary|profile|objective|about( me)?)$/],
  ["experience", /^((professional|work|relevant|employment) )?(experience|history)$|^employment( history)?$|^work experience$/],
  ["education", /^(education|academic background|education (and|&) training|academics)$/],
  ["skills", /^((technical|core|key|professional) )?(skills|competencies)$|^skills (and|&) tools$|^tech(nical)? stack$/],
  ["projects", /^(personal |selected |key )?projects$/],
  ["certifications", /^(certifications?|certificates?|licenses?( (and|&) certifications?)?|courses)$/],
  ["achievements", /^(achievements|accomplishments|awards( (and|&) honou?rs)?|honou?rs)$/],
  ["languages", /^languages$/],
  ["other", /^(interests|hobbies|references|volunteer(ing)?( experience)?|publications|additional information)$/],
];

const BULLET = /^\s*[-•●▪■◦‣∙*–—·]\s+/;
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = `(?:${MONTH}\\.?\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}|\\d{4})`;
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now|ongoing)`, "i");
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const URLISH = /(?:https?:\/\/|www\.)\S+|(?:linkedin|github)\.com\/\S+/i;
const DEGREE = /\b(bachelor|master|b\.?\s?sc?|m\.?\s?sc?|b\.?\s?tech|m\.?\s?tech|b\.?a\b|m\.?a\b|bba|mba|ph\.?d|diploma|associate|degree|certificate in)\b/i;
const SCHOOL = /\b(university|college|institute|school|academy|polytechnic)\b/i;

export function normalizeLines(text: string): string[] {
  return String(text ?? "")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => l && !/^(page )?\d+( of \d+)?$/i.test(l));
}

function headingKind(line: string): Kind | null {
  const bare = line.replace(/[:|_*#=\-–—•]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (!bare || bare.length > 44 || /\d{3,}/.test(bare)) return null;
  for (const [kind, re] of HEADINGS) if (re.test(bare)) return kind;
  return null;
}

const strip = (l: string) => l.replace(BULLET, "").trim();
const idGen = (p: string) => {
  let n = 0;
  return () => `${p}-${++n}`;
};

function splitList(s: string): string[] {
  return s
    .split(/[,;|•●▪·]+/)
    .map((x) => x.replace(BULLET, "").trim())
    .filter((x) => x.length > 0 && x.length <= 60);
}

function dateOf(line: string): { start: string; end: string; rest: string } | null {
  const m = RANGE.exec(line);
  if (!m) return null;
  const rest = (line.slice(0, m.index) + " " + line.slice(m.index + m[0].length)).replace(/[|(),–—-]+\s*$/g, "").replace(/^\s*[|(),–—-]+/g, "").replace(/\s+/g, " ").trim();
  return { start: m[1], end: /^(present|current|now|ongoing)$/i.test(m[2]) ? "Present" : m[2], rest };
}

function parseHeader(lines: string[]) {
  const text = lines.join(" \n ");
  const email = EMAIL.exec(text)?.[0];
  const urls = lines.flatMap((l) => l.match(new RegExp(URLISH.source, "gi")) ?? []);
  const linkedin = urls.find((u) => /linkedin\.com/i.test(u));
  const github = urls.find((u) => /github\.com/i.test(u));
  const website = urls.find((u) => !/linkedin\.com|github\.com/i.test(u));
  const phoneSrc = lines.map((l) => l.replace(EMAIL, " ").replace(new RegExp(URLISH.source, "gi"), " ")).join(" \n ");
  const phone = PHONE.exec(phoneSrc)?.[0]?.trim();
  const first = lines[0] ?? "";
  const nameOk = first && first.length <= 48 && first.split(" ").length <= 5 && !EMAIL.test(first) && !/\d/.test(first);
  const fullName = nameOk ? first : "";
  const rest = (nameOk ? lines.slice(1) : lines).filter((l) => !EMAIL.test(l) && !URLISH.test(l));
  const title = rest.find((l) => l.length <= 70 && !/\d{3,}/.test(l) && !/[|·•]/.test(l) && !PHONE.test(l)) ?? "";
  let location = "";
  for (const l of lines) {
    for (const seg of l.split(/[|·•]/).map((x) => x.trim())) {
      if (!seg || EMAIL.test(seg) || URLISH.test(seg) || PHONE.test(seg) || seg === fullName || seg === title) continue;
      if (/^[A-Za-z .'-]+,\s*[A-Za-z .'-]+$/.test(seg) && seg.length <= 40) {
        location = seg;
        break;
      }
    }
    if (location) break;
  }
  return { fullName, title, contact: { email, phone, linkedin, github, website, location } };
}

function parseExperience(lines: string[]) {
  const nid = idGen("exp");
  type Item = { id: string; title: string; company: string; startDate: string; endDate: string; location: string; bullets: string[] };
  const items: Item[] = [];
  let cur: Item | null = null;
  const fresh = (): Item => ({ id: nid(), title: "", company: "", startDate: "", endDate: "", location: "", bullets: [] });
  for (const raw of lines) {
    const isBullet = BULLET.test(raw);
    const line = strip(raw);
    const d = isBullet ? null : dateOf(line);
    const paragraph = !isBullet && !d && line.length > 110;
    if (isBullet || paragraph) {
      if (!cur) cur = fresh(), items.push(cur);
      cur.bullets.push(line);
      continue;
    }
    // a new role starts after bullets, or when a dated line meets a role that already has dates
    if (!cur || cur.bullets.length || (d && cur.startDate)) {
      cur = fresh();
      items.push(cur);
    }
    if (d && cur) {
      cur.startDate = d.start;
      cur.endDate = d.end;
    }
    const text = d ? d.rest : line;
    if (!text || !cur) continue;
    const parts = text.split(/\s+(?:at|@)\s+|\s*[|•·]\s*|\s+[–—-]\s+|,\s+(?=[A-Z])/).map((p) => p.trim()).filter(Boolean);
    if (!cur.title) {
      cur.title = parts[0] ?? text;
      if (parts[1] && !cur.company) cur.company = parts[1];
      if (parts[2] && !cur.location) cur.location = parts[2];
    } else if (!cur.company) {
      cur.company = parts[0] ?? text;
      if (parts[1] && !cur.location) cur.location = parts[1];
    } else if (!cur.location && text.length <= 40) {
      cur.location = text;
    }
  }
  return items.filter((i) => i.title || i.company || i.bullets.length);
}

function parseEducation(lines: string[]) {
  const nid = idGen("edu");
  type Item = { id: string; degree: string; school: string; startDate: string; endDate: string; location: string };
  const items: Item[] = [];
  let cur: Item | null = null;
  const fresh = (): Item => ({ id: nid(), degree: "", school: "", startDate: "", endDate: "", location: "" });
  for (const raw of lines) {
    const line = strip(raw);
    const d = dateOf(line) ?? (() => {
      const y = /\b((?:19|20)\d{2})\b/.exec(line);
      return y ? { start: "", end: y[1], rest: line.replace(y[0], " ").replace(/[|(),–—-]+\s*$/g, "").replace(/\s+/g, " ").trim() } : null;
    })();
    const text = d ? d.rest : line;
    const isDeg = DEGREE.test(text);
    const isSch = SCHOOL.test(text);
    if (!cur || (isDeg && cur.degree) || (isSch && cur.school)) cur = fresh(), items.push(cur);
    if (d) {
      if (d.start) cur.startDate = d.start;
      cur.endDate = d.end;
    }
    if (!text) continue;
    if (isDeg && !cur.degree) cur.degree = text;
    else if (isSch && !cur.school) cur.school = text;
    else if (!cur.degree) cur.degree = text;
    else if (!cur.school) cur.school = text;
    else if (!cur.location && text.length <= 40) cur.location = text;
  }
  return items.filter((i) => i.degree || i.school);
}

function parseSkills(lines: string[]) {
  const nid = idGen("skill");
  const cats: Array<{ id: string; name: string; skills: string[] }> = [];
  const loose: string[] = [];
  for (const raw of lines) {
    const line = strip(raw);
    const m = /^([^:]{2,32}):\s*(.+)$/.exec(line);
    if (m) {
      const skills = splitList(m[2]);
      if (skills.length) cats.push({ id: nid(), name: m[1].trim(), skills });
    } else loose.push(...splitList(line));
  }
  if (loose.length) cats.push({ id: nid(), name: "Skills", skills: loose });
  return cats;
}

export function textToResumeContent(text: string): ResumeContent {
  const lines = normalizeLines(text);
  const head: string[] = [];
  const groups: Array<{ kind: Kind; lines: string[] }> = [];
  let cur: { kind: Kind; lines: string[] } | null = null;
  for (const line of lines) {
    const k = headingKind(line);
    if (k) {
      cur = { kind: k, lines: [] };
      groups.push(cur);
    } else if (cur) cur.lines.push(line);
    else if (head.length < 8) head.push(line);
  }
  const h = parseHeader(head);
  const sections: ResumeSection[] = [
    { type: "header", id: "header", fullName: h.fullName, title: h.title, contact: h.contact },
  ];
  const seen = new Set<string>();
  for (const g of groups) {
    if (g.kind === "other" || !g.lines.length) continue;
    const id = seen.has(g.kind) ? `${g.kind}-${seen.size + 1}` : g.kind;
    seen.add(g.kind);
    switch (g.kind) {
      case "summary":
        sections.push({ type: "summary", id, title: "SUMMARY", content: g.lines.map(strip).join(" ") });
        break;
      case "experience":
        sections.push({ type: "experience", id, title: "EXPERIENCE", items: parseExperience(g.lines) });
        break;
      case "education":
        sections.push({ type: "education", id, title: "EDUCATION", items: parseEducation(g.lines) });
        break;
      case "skills":
        sections.push({ type: "skills", id, title: "SKILLS", categories: parseSkills(g.lines) });
        break;
      case "projects": {
        const n = idGen("proj");
        const items: Array<{ id: string; name: string; description: string }> = [];
        for (const raw of g.lines) {
          const line = strip(raw);
          if (!BULLET.test(raw) && (items.length === 0 || line.length <= 60) && !/[.!?]$/.test(line)) items.push({ id: n(), name: line, description: "" });
          else if (items.length) items[items.length - 1].description = `${items[items.length - 1].description} ${line}`.trim();
          else items.push({ id: n(), name: "", description: line });
        }
        sections.push({ type: "projects", id, title: "PROJECTS", items });
        break;
      }
      case "certifications": {
        const n = idGen("cert");
        sections.push({ type: "certifications", id, title: "CERTIFICATIONS", items: g.lines.map((l) => ({ id: n(), name: strip(l), issuer: "" })) });
        break;
      }
      case "achievements": {
        const n = idGen("ach");
        sections.push({ type: "achievements", id, title: "ACHIEVEMENTS", items: g.lines.map((l) => ({ id: n(), text: strip(l) })) });
        break;
      }
      case "languages": {
        const n = idGen("lang");
        sections.push({ type: "languages", id, title: "LANGUAGES", items: g.lines.flatMap((l) => splitList(l)).map((name) => ({ id: n(), name, level: "", proficiency: 0 })) });
        break;
      }
    }
  }
  const ids = sections.map((s) => s.id);
  return { sections, leftColumnIds: ids.filter((i) => i !== "header"), rightColumnIds: [] };
}
