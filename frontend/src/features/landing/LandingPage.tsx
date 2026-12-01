import { useRef } from "react";
import { bootstrap } from "@/lib/bootstrap";
import { useHero } from "./useHero";
import { GlassLink } from "@/components/ui/GlassLink";
import "./landing.css";
import "./hero.css";
export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  useHero(root);
  const cta = bootstrap.authenticated ? "/dashboard/" : bootstrap.urls.login;
  return (
    <div ref={root} className="landing-page-body">
      <div className="page-shell">
        <div>
          <section className="section hero-section" id="hero">
            <div className="hero-glass-stage">
              <canvas id="gl" className="hero-glass-canvas"></canvas>
              <div id="fallback" className="hero-glass-fallback">
                WEBGL NOT SUPPORTED
              </div>

              <div id="stage">
                <svg
                  className="curved curved--desktop"
                  viewBox="0 0 1980 1060"
                  fill="none"
                  aria-hidden="true"
                >
                  <defs>
                    <path
                      id="arcWho-d"
                      d="M 716.76,93.24 A 261.1,261.1 0 0 1 969.4,235.2"
                    />
                    <path
                      id="arcWhat-d"
                      d="M 325.3,526 L 325.3,692 A 218.7,218.7 0 0 0 376.5,832.6 L 405.4,867.1"
                    />
                  </defs>
                  <text id="textWho-d" className="ct">
                    <textPath
                      id="tpWho-d"
                      href="#arcWho-d"
                      xlinkHref="#arcWho-d"
                      startOffset="4"
                    >
                      Who You Are
                    </textPath>
                  </text>
                  <text id="textWhat-d" className="ct">
                    <textPath
                      id="tpWhat-d"
                      href="#arcWhat-d"
                      xlinkHref="#arcWhat-d"
                      startOffset="4"
                    >
                      What They Need
                    </textPath>
                  </text>
                </svg>

                <svg
                  className="curved curved--mobile"
                  viewBox="0 0 1060 1980"
                  fill="none"
                  aria-hidden="true"
                >
                  <defs>
                    <path
                      id="arcWho-m"
                      d="M 589.7,256.7 A 338.5,338.5 0 0 1 928.3,476.0"
                    />
                    <path
                      id="arcWhat-m"
                      d="M 57,782 L 57,1040 C 57,1160 95,1262 192,1282"
                    />
                  </defs>
                  <text id="textWho-m" className="ct">
                    <textPath
                      id="tpWho-m"
                      href="#arcWho-m"
                      xlinkHref="#arcWho-m"
                      startOffset="4"
                    >
                      Who You Are
                    </textPath>
                  </text>
                  <text id="textWhat-m" className="ct">
                    <textPath
                      id="tpWhat-m"
                      href="#arcWhat-m"
                      xlinkHref="#arcWhat-m"
                      startOffset="4"
                    >
                      What They Need
                    </textPath>
                  </text>
                </svg>

                <div className="headline headline--desktop">
                  <span className="pre">
                    <span className="w">We</span>{" "}
                    <span className="w">Will</span>{" "}
                    <span className="w">Find</span>
                  </span>
                  <span className="big">
                    <span className="w">Where</span>{" "}
                    <span className="w">You</span>{" "}
                    <span className="w">are</span>{" "}
                    <span className="w">Needed</span>
                  </span>
                </div>
                <div className="headline headline--mobile">
                  <div className="pre">
                    <span className="w">We</span>{" "}
                    <span className="w">Will</span>{" "}
                    <span className="w">Find</span>
                  </div>
                  <div className="big">
                    <div className="ln">
                      <span className="w">Where</span>
                    </div>
                    <div className="ln">
                      <span className="w">You</span>{" "}
                      <span className="w">are</span>
                    </div>
                    <div className="ln">
                      <span className="w">Needed</span>
                    </div>
                  </div>
                </div>

                <p className="para para--desktop">
                  <span className="jl">
                    Prof analyzes your background, continuously hunts
                    executive-grade
                  </span>
                  <span className="jl">
                    roles, and delivers bespoke application packages — tailored
                  </span>
                  <span className="jl">
                    resume, cover letter, and a direct path to the hiring
                    manager —
                  </span>
                  <span className="ln">
                    while you focus on your actual work.
                  </span>
                </p>
                <div className="mobile-copy">
                  <div className="cta-wrap">
                    <a href={cta} className="cta blue-glass">
                      Get Your First Match Free
                    </a>
                  </div>
                  <p className="para para--mobile">
                    Prof analyzes your background, continuously hunts
                    executive-grade roles, and delivers bespoke application
                    packages — tailored resume, cover letter, and a direct path
                    to the hiring manager — while you focus on your actual work.
                  </p>
                </div>
              </div>
            </div>

            <a
              href="#problem"
              className="hero-scroll-indicator"
              aria-label="Read more"
            >
              <span className="hero-scroll-indicator__text">
                Read more
                <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
              </span>
            </a>
          </section>

          <section className="section problem-section" id="problem">
            <div className="section-inner">
              <h2 className="section-title">
                Every Day You Apply Manually,
                <br />
                Someone Else Gets the Interview.
              </h2>

              <p className="section-body">
                Modern hiring is a volume war fought with algorithms. Companies
                use ATS filters to reject over 75% of applications before a
                human ever sees them. The roles that actually fit your caliber?
                They are never posted publicly, or they disappear within 48
                hours. And writing a genuinely tailored cover letter for every
                position - then researching the hiring manager, crafting a cold
                outreach message, and following up - takes north of three hours
                per role.
              </p>

              <p className="section-body">
                That is three hours you do not have. And that is three hours
                your competition is spending with a tool like Prof.
              </p>

              <div className="stat-strip">
                <div className="stat-card glass card_container container_standard_6xl">
                  <span className="stat-number">75%</span>
                  <span className="stat-label">
                    of resumes rejected by ATS before a human reads them
                  </span>
                </div>
                <div className="stat-card glass card_container container_standard_6xl">
                  <span className="stat-number">48hrs</span>
                  <span className="stat-label">
                    average window before a competitive role is filled
                  </span>
                </div>
                <div className="stat-card glass card_container container_standard_6xl">
                  <span className="stat-number">3+ hours</span>
                  <span className="stat-label">
                    wasted per manual application attempt
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="section solution-section" id="solution">
            <div className="section-inner">
              <h2 className="section-title">
                Your Private Executive Recruitment Firm.
                <br />
                On Demand. Fully Automated.
              </h2>

              <p className="section-body">
                Prof acts as your personal, AI-native career partner. You
                provide one thing: your master resume. Prof reads between the
                lines - extracting your name, location, years of experience,
                seniority level, and core competencies - then checks every
                inference with you before deploying a live sourcing agent on
                your behalf.
              </p>

              <p className="section-body">
                From that moment forward, Prof handles the entire pipeline:
                discovering roles you would never find manually, scoring each
                one against your unique profile, generating flawless application
                documents, and charting a direct networking path to the
                decision-maker inside every target company.
              </p>
              <h3 className="section-subtitle">
                One upload. One confirmation. Then Prof takes over.
              </h3>

              <div className="steps-grid">
                <div className="step-card glass card_container container_standard_6xl">
                  <span className="step-number">01</span>
                  <h3 className="step-title">Upload Your Blueprint</h3>
                  <p className="step-body">
                    Drop your existing resume into Prof. That is the only thing
                    we ask you to do manually. Our intelligence layer reads your
                    document and automatically extracts everything we need: your
                    name, professional title, location, skills, years of
                    experience, education, and industry positioning.
                  </p>
                </div>

                <div className="step-card glass card_container container_standard_6xl">
                  <span className="step-number">02</span>
                  <h3 className="step-title">Confirm Your Profile</h3>
                  <p className="step-body">
                    Before anything is deployed, Prof surfaces a clean summary
                    of what it learned about you and asks you to confirm or
                    correct. Add strategic overrides - tell us to emphasize your
                    system architecture work or de-emphasize your early-career
                    roles. Then approve, and your agent goes live.
                  </p>
                </div>

                <div className="step-card glass card_container container_standard_6xl">
                  <span className="step-number">03</span>
                  <h3 className="step-title">Receive Your First Match Free</h3>
                  <p className="step-body">
                    Prof delivers your first high-fit job opportunity with a
                    full application package: a tailored ATS-optimized resume, a
                    persuasive cover letter, and a ready-to-send outreach
                    message to the exact hiring manager. Review it. If it is
                    exactly what executive-grade looks like, you purchase that
                    package. Everything after that runs on your terms.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="section features-section" id="features">
            <div className="section-inner">
              <h2 className="section-title">
                Four Systems. One Outcome:
                <br />
                The Interview.
              </h2>

              <div className="features-grid">
                <article className="feature-card glass card_container container_standard_6xl">
                  <div className="feature-icon">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="8"></circle>
                      <path d="m21 21-4.3-4.3"></path>
                    </svg>
                  </div>
                  <h3 className="feature-title">
                    Only Roles That Actually Fit You.
                  </h3>
                  <p className="feature-body">
                    Prof's background agents continuously scan enterprise job
                    boards and source directly from LinkedIn, parsing job
                    descriptions in real-time. Every role is scored
                    algorithmically against your career profile. Your dashboard
                    only shows signal - never noise.
                  </p>
                  <span className="feature-tag">
                    No more irrelevant applications
                  </span>
                </article>

                <article className="feature-card glass card_container container_standard_6xl">
                  <div className="feature-icon">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                      <polyline points="14 2 14 8 20 8"></polyline>
                    </svg>
                  </div>
                  <h3 className="feature-title">
                    Documents That Look Like a Hired Designer Made Them.
                  </h3>
                  <p className="feature-body">
                    Forget generic templates and exported Word documents. Prof's
                    document engine rewrites your resume and cover letter with
                    precision keyword anchoring calibrated to pass ATS systems
                    for that specific role. The final output is compiled by a
                    professional LaTeX typesetter, producing crisp, perfectly
                    spaced PDF documents.
                  </p>
                  <span className="feature-tag">
                    Documents that pass machines and impress humans
                  </span>
                </article>

                <article className="feature-card glass card_container container_standard_6xl">
                  <div className="feature-icon">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                  </div>
                  <h3 className="feature-title">
                    Skip the Application Portal. Go Straight to the Hiring
                    Manager.
                  </h3>
                  <p className="feature-body">
                    Prof analyzes the target company's org structure, identifies
                    the department you would join, and constructs advanced
                    Boolean search queries to locate the exact hiring manager
                    and relevant team leads on LinkedIn. It validates their
                    current employment and flags mutual connection points.
                  </p>
                  <span className="feature-tag">
                    Turn cold applications into warm conversations
                  </span>
                </article>

                <article className="feature-card glass card_container container_standard_6xl">
                  <div className="feature-icon">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                  </div>
                  <h3 className="feature-title">
                    Messages That Get Replied To.
                  </h3>
                  <p className="feature-body">
                    Every outreach message Prof writes is engineered, not
                    templated. It opens with a specific mutual anchor point,
                    frames your value in one sentence, and ends with the
                    lowest-friction possible ask: a 10-minute call. No pitch
                    decks. No resumes attached.
                  </p>
                  <span className="feature-tag">
                    Ultra-personalized, zero-fluff cold outreach
                  </span>
                </article>
              </div>
            </div>
          </section>

          <section className="section pricing-section" id="pricing">
            <div className="section-inner">
              <h2 className="section-title">
                We Do All the Work First.
                <br />
                You Pay Only When You See the Result.
              </h2>

              <p className="section-body">
                Most tools charge you upfront and hope for the best. Prof works
                the other way around.
              </p>
              <p className="section-body">
                We invest in you first. Prof reads your resume, extracts your
                full professional profile, confirms the details with you,
                sources real roles, scores them for compatibility, and builds
                your complete application package - tailored resume, cover
                letter, and hiring manager outreach script. All of it, before
                you spend a single dollar.
              </p>

              <h3 className="section-subtitle">Pricing Tiers</h3>
              <div className="pricing-tiers">
                <div className="tier-card glass card_container container_standard_6xl">
                  <div className="tier-header">First Match</div>
                  <div className="tier-price">
                    <span className="tier-amount">9$</span>
                  </div>
                  <div className="tier-footer">
                    <span className="tier-per">Price per role</span>
                  </div>
                </div>

                <div className="tier-card glass card_container container_standard_6xl">
                  <div className="tier-header">5-Role</div>
                  <div className="tier-price">
                    <span className="tier-amount">39$</span>
                  </div>
                  <div className="tier-footer">
                    <span className="tier-per">7.80$/role</span>
                  </div>
                </div>

                <div className="tier-card blue-glass tier-popular card_container container_standard_6xl">
                  <span className="tier-badge">Most Popular</span>
                  <div className="tier-header">15-Role</div>
                  <div className="tier-price">
                    <span className="tier-amount">99$</span>
                  </div>
                  <div className="tier-footer">
                    <span className="tier-per">~6.60$/role</span>
                  </div>
                </div>

                <div className="tier-card glass card_container container_standard_6xl">
                  <div className="tier-header">30-Role</div>
                  <div className="tier-price">
                    <span className="tier-amount">179$</span>
                  </div>
                  <div className="tier-footer">
                    <span className="tier-per">~5.97$/role</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="section audience-section" id="who">
            <div className="section-inner">
              <h2 className="section-title">
                Built for Professionals Who Are
                <br />
                Too Valuable to Job-Search Manually.
              </h2>

              <div className="persona-grid">
                <div className="persona-card glass card_container container_standard_6xl">
                  <span className="persona-label">The Senior Technologist</span>
                  <p className="persona-quote">
                    I know my market value. I just do not have six hours a week
                    to prove it to ATS systems.
                  </p>
                  <p className="persona-desc">
                    Engineering leads, principal engineers, and CTOs targeting
                    $180K+ roles at Series C companies or enterprise firms.
                  </p>
                </div>

                <div className="persona-card glass card_container container_standard_6xl">
                  <span className="persona-label">
                    The MBA Candidate in Transition
                  </span>
                  <p className="persona-quote">
                    I am transitioning industries and need every application to
                    tell a precise, compelling story.
                  </p>
                  <p className="persona-desc">
                    MBA graduates and career-switchers entering finance,
                    consulting, or tech leadership for the first time.
                  </p>
                </div>

                <div className="persona-card glass card_container container_standard_6xl">
                  <span className="persona-label">The Mid-Level Executive</span>
                  <p className="persona-quote">
                    I am at a Director level but want VP-track roles. The gap is
                    positioning, not experience.
                  </p>
                  <p className="persona-desc">
                    Directors and VPs navigating upward transitions where
                    framing and network access are the deciding factors.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="section trust-section " id="trust">
            <div className="section-inner">
              <div className="trust-grid glass card_container container_standard_6xl">
                <div className="trust-item">
                  <span className="trust-icon">&#128274;</span>
                  <p>Processed in-memory. Never stored. Never sold.</p>
                </div>

                <div className="trust-item">
                  <span className="trust-icon">&#128196;</span>
                  <p>
                    LaTeX-compiled PDFs built to academic journal standards.
                  </p>
                </div>

                <div className="trust-item">
                  <span className="trust-icon">&#127919;</span>
                  <p>Only roles that truly fit your profile ever reach you.</p>
                </div>

                <div className="trust-item">
                  <span className="trust-icon">&#9993;&#65039;</span>
                  <p>
                    Every outreach message arrives paste-ready, zero editing
                    needed.
                  </p>
                </div>

                <div className="trust-item">
                  <span className="trust-icon">&#128260;</span>
                  <p>
                    Your preferences update live — change anything, anytime.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="section cta-section" id="cta">
            <h2 className="cta-title">
              Your Next Role Is Already Posted Somewhere.
              <br />
              The Question Is
              <br />
              <span>Whether Prof Finds It First.</span>
            </h2>

            <GlassLink href={cta} color="primary" className="landing-cta">
              <span>Upload Your Resume - It's Free to Start</span>
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 10h12m0 0l-4-4m4 4l-4 4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </GlassLink>
          </section>
        </div>
      </div>
    </div>
  );
}
