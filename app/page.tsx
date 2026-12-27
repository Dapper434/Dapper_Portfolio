import type { CSSProperties } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import Stage from "@/components/Stage";
import PixelTrail from "@/components/PixelTrail";
import SettingSun from "@/components/SettingSun";
import { contact, projects, toolkit, type Project } from "@/lib/content";

const panelName: Record<Project["panel"], string> = {
  lid: "LID",
  front: "FRONT",
  right: "RIGHT SIDE",
  back: "BACK",
  left: "LEFT SIDE",
};

const dither: Record<Project["accent"], string> = {
  shu: "dither-shu",
  ai: "dither-ai",
  gold: "dither-gold",
  ink: "dither",
  "shu-deep": "dither-shu-deep",
};

// the pixel icons from the original cards, plus a blood drop for CAELUM
function Icon({ n }: { n: string }) {
  const ink = "var(--ink)";
  const paper = "var(--paper-2)";
  const cells: Record<string, [number, number, number, number, string][]> = {
    "01": [[0, 1, 6, 4, ink], [1, 2, 4, 1, paper], [1, 5, 1, 1, ink], [4, 5, 6, 4, ink], [5, 6, 4, 1, paper], [8, 4, 1, 1, ink]],
    "02": [[4, 1, 2, 8, ink], [1, 4, 8, 2, ink], [4, 2, 1, 1, paper]],
    "03": [[1, 2, 8, 6, ink], [2, 3, 6, 4, paper], [3, 4, 4, 1, ink], [3, 6, 2, 1, ink]],
    "04": [[1, 3, 8, 1, ink], [2, 4, 6, 4, ink], [3, 5, 4, 2, paper], [3, 1, 1, 2, ink], [6, 1, 1, 2, ink]],
    "05": [[4, 1, 2, 1, ink], [3, 2, 4, 2, ink], [2, 4, 6, 4, ink], [3, 8, 4, 1, ink], [3, 5, 1, 2, paper]],
  };
  return (
    <svg width="20" height="20" viewBox="0 0 10 10" shapeRendering="crispEdges" aria-hidden="true">
      {cells[n].map(([x, y, w, h, f], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} style={{ fill: f }} />
      ))}
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <div className="grain" aria-hidden="true" />
      <SettingSun />
      <Stage />
      <PixelTrail />

      <div className="rail" aria-hidden="true">
        <span>NAIROBI / UTC+3 / OPEN FOR WORK</span>
      </div>

      <div className="shell">
        <header className="bar">
          <a className="mark" href="#top">
            <i aria-hidden="true" /> kevin
          </a>
          <nav className="menu">
            <a href="#about">about</a>
            <a href="#work">work</a>
            <a href="#resume">resume</a>
            <a href="#contact">contact</a>
          </nav>
          <div className="bar-end">
            <ThemeToggle />
            <a className="hi" href="mailto:ongarokevin16@gmail.com">
              say hi
            </a>
          </div>
        </header>

        <main id="top">
          {/* ================= hero: the original page, no box yet ================= */}
          <section className="hero" id="hero">
            <div className="hero-copy">
              <h1 className="lines" aria-label="Good software should feel inevitable. That's what I build.">
                <span className="ln" aria-hidden="true"><span style={{ "--i": 0 } as CSSProperties}>Good software</span></span>
                <span className="ln" aria-hidden="true"><span style={{ "--i": 1 } as CSSProperties}>should feel</span></span>
                <span className="ln" aria-hidden="true"><span style={{ "--i": 2 } as CSSProperties}><span className="pixel-mark">inevitable.</span> That&apos;s</span></span>
                <span className="ln" aria-hidden="true"><span style={{ "--i": 3 } as CSSProperties}>what I build.</span></span>
              </h1>
              <p className="lede enter enter-2">I turn 2am ideas into things that actually work.</p>
              <p className="note enter enter-2">
                Full-stack developer based in Nairobi, obsessed with crafting clean, efficient code and pushing the
                boundaries of what is possible with web technology. Powered by curiosity and chaotic ambition.
              </p>
              <div className="acts enter enter-3">
                <a className="btn" href={`mailto:${contact.email}`}>
                  let&apos;s build something
                </a>
                <a className="btn-quiet" href="#work">
                  peek at the work
                </a>
              </div>
              <p className="aside-line enter enter-4">
                <svg width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
                  <rect x="1" y="1" width="6" height="6" style={{ fill: "var(--gold)" }} />
                  <rect x="2" y="2" width="4" height="1" style={{ fill: "var(--ink)" }} />
                  <rect x="2" y="4" width="4" height="1" style={{ fill: "var(--ink)" }} />
                  <rect x="2" y="6" width="3" height="1" style={{ fill: "var(--ink)" }} />
                </svg>
                yes, i really did build a CLI library system for fun
              </p>
            </div>
            <div className="dialogue enter enter-3">
              <div className="dlg-bar">
                <span className="bit">STATUS</span>
                <span className="dlg-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="dlg-body">
                <svg width="28" height="28" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
                  <rect x="2" y="4" width="8" height="7" style={{ fill: "var(--ink)" }} />
                  <rect x="3" y="5" width="6" height="5" style={{ fill: "var(--paper-2)" }} />
                  <rect x="10" y="6" width="2" height="1" style={{ fill: "var(--ink)" }} />
                  <rect x="12" y="7" width="1" height="2" style={{ fill: "var(--ink)" }} />
                  <rect x="10" y="9" width="2" height="1" style={{ fill: "var(--ink)" }} />
                  <rect x="4" y="1" width="1" height="2" style={{ fill: "var(--shu)" }} />
                  <rect x="7" y="1" width="1" height="2" style={{ fill: "var(--shu)" }} />
                  <rect x="2" y="11" width="8" height="1" style={{ fill: "var(--ink)" }} />
                </svg>
                <p>
                  currently: renaming variables until they finally make sense
                  <span className="caret" aria-hidden="true" />
                </p>
              </div>
              <div className="dlg-foot">
                <span className="bit">NAIROBI</span>
                <span className="bit">UTC+3</span>
              </div>
            </div>
          </section>

          {/* ================= about: still the original page ================= */}
          <section className="band split" id="about">
            <h2 data-reveal>
              <em>PROFILE</em>a little about me
            </h2>
            <div className="prose" data-reveal>
              <p>
                Software Engineer with a creativity-driven urge fueled by curiosity to discover and design functional
                systems. I&apos;m also a bibliophile, sports enthusiast and an e-sports gamer, which centers how I enhance
                my craft; sharp and stylish, aiming to solve problems in front of me.
              </p>
              <p>
                My expertise is in full-stack development, with firsthand experience shipping two hackathon platforms:{" "}
                <strong>The Exodus, 1st place</strong> at the Jitume Hackathon, and <strong>Clinvia, 3rd place</strong> at
                the Moringa Hackathon. Both show skill in Git workflows and a growing foundation in AI and Machine Learning. I bring the same care to a Row-Level security policy as I do to
                the API design around it.
              </p>
            </div>
          </section>

          {/* ================= work: the box appears here ================= */}
          <section className="band" id="work">
            <div className="col plate" id="work-intro">
              <h2 className="h2" data-reveal>
                <em>SELECT</em>stuff i&apos;ve actually shipped
              </h2>
              <p className="sub" data-reveal>
                no filler projects, promise. each one is a panel of the box.
              </p>
            </div>

            <div id="work-steps">
              {projects.map((p) => (
                <div className="step" key={p.n}>
                  <article className={`proj accent-${p.accent}`} data-reveal>
                    <div className={`proj-top ${dither[p.accent]}`}>
                      <span className="bit">
                        {p.n} · {panelName[p.panel]}
                      </span>
                      <Icon n={p.n} />
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="proj-shot" src={p.shot} alt={p.shotAlt} width={960} height={480} loading="lazy" decoding="async" />
                    <div className="proj-body">
                      {p.award && <p className="award">{p.award}</p>}
                      <h3>{p.name}</h3>
                      <p>{p.blurb}</p>
                      <div className="tag-row">
                        {p.tags.map((t) => (
                          <span className="tag" key={t}>
                            {t}
                          </span>
                        ))}
                      </div>
                      <div className="proj-foot">
                        <a className="code" href={p.code} target="_blank" rel="noopener noreferrer" aria-label={`${p.name}, code on GitHub`}>
                          view code
                        </a>
                        {/* stretched over the card, so the whole card still opens the site */}
                        <a className="open" href={p.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.name}, live site`}>
                          open &#9656;
                        </a>
                      </div>
                    </div>
                  </article>
                </div>
              ))}
            </div>
          </section>

          {/* ================= toolkit: orbit the open box ================= */}
          <section className="band" id="toolkit">
            <div className="col plate">
              <h2 className="h2" data-reveal>
                <em>INVENTORY</em>what&apos;s in the toolkit
              </h2>
              <div className="inventory" data-reveal>
                {toolkit.map((t) => (
                  <div className={`inv-cell${t.core ? " core" : ""}`} key={t.name}>
                    <i aria-hidden="true" /> {t.name}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ================= resume: the box closes ================= */}
          <section className="band" id="resume">
            <div className="resume" data-reveal>
              <div>
                <h2>want the paper version?</h2>
                <p>Same story, fewer sticky notes.</p>
              </div>
              <a className="btn-light" href="/Kevin_Ongaro_CV.pdf" download="Kevin_Ongaro_CV.pdf">
                download résumé
              </a>
            </div>
          </section>

          {/* ================= contact: back together ================= */}
          <section className="band" id="contact">
            <div className="col plate">
              <h2 className="h2" data-reveal>
                <em>CONTACT</em>wanna work together?
              </h2>
              <p className="prose-line" data-reveal>
                I&apos;ve got room for new freelance work. Drop a line and let&apos;s talk about what you&apos;re building.
              </p>
              <div className="contact-row" data-reveal>
                <a className="btn" href={`mailto:${contact.email}`}>
                  {contact.email}
                </a>
                <a className="btn-line" href={contact.github} target="_blank" rel="noopener noreferrer">
                  github
                </a>
                <a className="btn-line" href={contact.linkedin} target="_blank" rel="noopener noreferrer">
                  linkedin
                </a>
              </div>
            </div>
          </section>
        </main>

        <footer className="foot">
          <span className="bit">KEVIN ONGARO</span>
          <nav className="foot-links">
            <a href="#work">work</a>
            <a href="#resume">resume</a>
            <a href="#contact">contact</a>
          </nav>
        </footer>
        <div className="statusbar">
          <span className="bit">&copy; 2026</span>
        </div>
      </div>
    </>
  );
}
