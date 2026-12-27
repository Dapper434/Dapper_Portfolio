import Image from "next/image";
import Drawer from "@/components/Drawer";
import Stage from "@/components/Stage";
import { contact, projects, toolkit } from "@/lib/content";

export default function Night() {
  return (
    <div className="night">
      <noscript><style>{".n-opening{display:none!important}.n-hello,.n-down{opacity:1!important}"}</style></noscript>
      <a className="n-jump" href="#inside">skip to content</a>
      <Stage />

      <header className="n-bar">
        <a className="n-mark" href="#gate">kevin</a>
        <nav className="n-menu" aria-label="Main">
          <a href="#about">about</a>
          <a href="#work">work</a>
          <a href="#resume">résumé</a>
          <a href="#contact">contact</a>
        </nav>
        <span className="n-clock" id="n-clock" aria-hidden="true">2:00 am</span>
      </header>

      <main>
        <section id="gate" className="n-gate">
          <div className="n-hello">
            <h1>Kevin Ongaro</h1>
            <p>Full-stack developer in Nairobi. I turn 2am ideas into things that actually work.</p>
          </div>
          <a href="#inside" className="n-down">step inside <span aria-hidden="true">↓</span></a>
        </section>

        <div id="enter" className="n-enter" aria-hidden="true" />

        <section id="inside" className="n-sec">
          <div className="n-copy">
            <h2 className="n-big">Good software should feel inevitable. That&apos;s what I build.</h2>
            <p>
              I&apos;m obsessed with crafting clean, efficient code and pushing the boundaries of what is possible with web
              technology. Powered by curiosity and chaotic ambition.
            </p>
            <div className="n-acts">
              <a className="n-btn" href={`mailto:${contact.email}`}>let&apos;s build something</a>
              <a className="n-link" href="#work">see the work</a>
            </div>
          </div>
        </section>

        <section id="about" className="n-sec">
          <div className="n-copy">
            <h2>A little about me</h2>
            <p>
              Software Engineer with a creativity-driven urge fueled by curiosity to discover and design functional systems.
              I&apos;m also a bibliophile, sports enthusiast and an e-sports gamer, which centers how I enhance my craft; sharp
              and stylish, aiming to solve problems in front of me.
            </p>
            <p>
              I&apos;ve shipped two hackathon platforms: <strong>The Exodus, 1st place</strong> at the Jitume Hackathon, and{" "}
              <strong>Clinvia, 3rd place</strong> at the Moringa Hackathon. I bring the same care to a Row-Level security
              policy as I do to the API design around it.
            </p>
          </div>
        </section>

        <section id="work" className="n-work" aria-label="Projects">
          <div className="n-pin">
            <h2 className="n-sr">Stuff I&apos;ve actually shipped</h2>
            <div className="n-stack">
              {projects.map((p, i) => (
                <article className="n-proj" key={p.n}>
                  <Image src={p.shot} alt={p.shotAlt} width={2560} height={1280} quality={90} sizes="(max-width: 860px) 100vw, 50vw" />
                  <div className="n-hud">
                    <span>LEVEL {p.n}/{String(projects.length).padStart(2, "0")}</span>
                    <span className="n-pips" aria-hidden="true">{projects.map((q, k) => <i key={q.n} className={k <= i ? "on" : undefined} />)}</span>
                  </div>
                  {p.award && <p className="n-award">{p.award}</p>}
                  <h3>{p.name}</h3>
                  <p>{p.blurb}</p>
                  <ul className="n-tags">{p.tags.map((t) => <li key={t}>{t.toLowerCase()}</li>)}</ul>
                  <div className="n-acts">
                    <a className="n-btn" href={p.href} target="_blank" rel="noopener noreferrer">open it<span className="n-sr">, {p.name} live site</span></a>
                    <a className="n-link" href={p.code} target="_blank" rel="noopener noreferrer">view code<span className="n-sr"> for {p.name} on GitHub</span></a>
                  </div>
                </article>
              ))}
            </div>
            <div className="n-picks" role="group" aria-label="Jump to a project">
              {projects.map((p) => <button type="button" className="n-pick" key={p.n}>{p.name}</button>)}
            </div>
          </div>
        </section>

        <section id="toolkit" className="n-sec">
          <div className="n-copy">
            <h2>What&apos;s in the toolkit</h2>
            <ul className="n-kit">
              {toolkit.map((t) => <li key={t.name} className={t.core ? "core" : undefined}>{t.name}</li>)}
            </ul>
          </div>
        </section>

        <section id="resume" className="n-sec n-resume">
          <div className="n-paper">
            <div>
              <h2>Want the paper version?</h2>
              <p>Same story, fewer sticky notes.</p>
            </div>
            <a className="n-btn" href="/Kevin_Ongaro_CV.pdf" download="Kevin_Ongaro_CV.pdf">download résumé</a>
          </div>
        </section>

        <section id="contact" className="n-sec">
          <div className="n-copy">
            <h2 className="n-big">Wanna work together?</h2>
            <p>I&apos;ve got room for new freelance work. Drop a line and let&apos;s talk about what you&apos;re building.</p>
            <div className="n-acts">
              <a className="n-btn" href={`mailto:${contact.email}`}>{contact.email}</a>
              <a className="n-link" href={contact.github} target="_blank" rel="noopener noreferrer">github</a>
              <a className="n-link" href={contact.linkedin} target="_blank" rel="noopener noreferrer">linkedin</a>
            </div>
            <Drawer />
          </div>
        </section>
      </main>
    </div>
  );
}
