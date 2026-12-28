// Everything the page says lives here, so the 3D scene and the HTML read
// from the same list. The order of `projects` is the order the panels of the
// puzzle box slide out: 01 leaves first, 05 last.

export type Project = {
  n: string;
  name: string;
  href: string;
  /** public repository */
  code: string;
  /** 2560×1280 capture of the live site; scripts/shoot-projects.mjs makes it and its smaller versions */
  shot: string;
  shotAlt: string;
  award?: string;
  blurb: string;
  tags: string[];
  /** accent used for the card shadow and the panel's callout */
  accent: "shu" | "ai" | "gold" | "ink" | "shu-deep";
  /** which panel of the box carries this project */
  panel: "lid" | "front" | "right" | "back" | "left";
};

export const projects: Project[] = [
  {
    n: "01",
    name: "The Exodus",
    href: "https://the-exodus-delta.vercel.app/",
    code: "https://github.com/Dapper434/The-Exodus",
    shot: "/projects/exodus.webp",
    shotAlt: "The Exodus sign-in page, listing its steps: transcript upload, brief generation, proposal draft and approval",
    award: "1st place, Jitume Hackathon",
    blurb:
      "Two AI agents that write client proposals from a meeting transcript, so I don't have to pretend I enjoy writing them.",
    tags: ["FLASK", "REACT", "AI AGENTS"],
    accent: "shu",
    panel: "lid",
  },
  {
    n: "02",
    name: "Clinvia",
    href: "https://clinvia-indol.vercel.app/",
    code: "https://github.com/Dapper434/Clinvia",
    shot: "/projects/clinvia.webp",
    shotAlt: "Clinvia welcome page with a TB dose calendar showing taken and missed doses",
    award: "3rd place, Moringa Hackathon",
    blurb:
      "A hospital platform built around TB care: patient records, daily treatment-adherence tracking and a live case map. Built in a hackathon weekend. It didn't break. We placed 3rd.",
    tags: ["REACT", "FLASK", "POSTGRESQL"],
    accent: "ai",
    panel: "front",
  },
  {
    n: "03",
    name: "SokoCredit",
    href: "https://soko-credit-client.vercel.app/",
    code: "https://github.com/Dapper434/SokoCredit_Client",
    shot: "/projects/sokocredit.webp",
    shotAlt: "SokoCredit start page with customer and lender portals",
    blurb:
      "Loans for market traders, sized by a savings gate and a credit tier. I built the analytics module and the scoring logic.",
    tags: ["REACT", "FLASK", "JWT", "SUPABASE"],
    accent: "gold",
    panel: "right",
  },
  {
    n: "04",
    name: "Sokolink",
    href: "https://sokolink-frontend.vercel.app/",
    code: "https://github.com/Dapper434/Sokolink-Client",
    shot: "/projects/sokolink.webp",
    shotAlt: "Sokolink start page asking whether you are buying or selling",
    blurb:
      "A marketplace for buyers and sellers, integrated with M-Pesa. Built solo because delegating is scary.",
    tags: ["REACT", "FLASK", "M-PESA"],
    accent: "ink",
    panel: "back",
  },
  {
    n: "05",
    name: "CAELUM",
    href: "https://caelum-facility.vercel.app/",
    code: "https://github.com/Dapper434/CAELUM",
    shot: "/projects/caelum.webp",
    shotAlt: "CAELUM home page: “Blood, where it’s needed. On time.” beside a blood bag and a stethoscope",
    blurb:
      "One hospital runs out of blood while another watches the same units expire. CAELUM forecasts demand for each blood group and routes near-expiry blood to where it's needed, courier and cold chain included.",
    tags: ["REACT", "FLASK", "SUPABASE", "FORECASTING"],
    accent: "shu-deep",
    panel: "left",
  },
];

export const toolkit: { name: string; core?: boolean }[] = [
  { name: "JavaScript", core: true },
  { name: "Python", core: true },
  { name: "React", core: true },
  { name: "Flask", core: true },
  { name: "Bootstrap" },
  { name: "SQLite" },
  { name: "SQLAlchemy" },
  { name: "PostgreSQL" },
  { name: "Supabase", core: true },
  { name: "Git" },
  { name: "Linux" },
];

export const contact = {
  email: "ongarokevin16@gmail.com",
  github: "https://github.com/Dapper434",
  linkedin: "https://www.linkedin.com/in/kevin-ongaro",
};

/** The note in the hidden drawer. `draft: true` puts a warning label on it. */
export const note = {
  draft: false,
  title: "You opened every single project",
  text: [
    "Nobody does that. People agree to terms and conditions with less reading.",
    "There was going to be a prize, but the budget went on the trees. So here is some free wisdom instead: hardware is the part you can kick, software is the part you shout at, and this drawer worked first time. One of those is a lie.",
    "If you have a bug, an idea or a frightening deadline, write to me. I'll be up. It's always 2am somewhere.",
  ],
};
