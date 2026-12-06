// Static assets of the MCAC report page: its stylesheet, its print and jump-link script, and
// the LS-Labs wordmark. Nothing here depends on the report being rendered.

function brandLogoSvg() {
  return `<svg class="brand-wordmark" viewBox="0 0 203.84 53" role="img" aria-label="LS-Labs"><title>LS-Labs</title><g transform="translate(-9.5 -5.5)"><path d="M9.5 5.5H14.3V50H58.5V54.5H9.5Z" fill="#F8FAFC"/><rect x="31.5" y="54.5" width="2.5" height="4" fill="#F8FAFC"/><rect x="51.75" y="54.5" width="2.5" height="4" fill="#F8FAFC"/><path class="ls-curve" d="M19.5 43.5C37 43.5 28.5 13 46 13" fill="none" stroke="#F8FAFC" stroke-width="5"/><circle class="ls-dot" cx="53" cy="13" r="4.5" fill="#60A5FA"/><path d="M80.41 42.25V17.75H85.03V38.05H96.23V42.25Z M107.36 42.74Q104.525 42.74 102.355 41.725Q100.185 40.71 98.96 38.82Q97.735 36.93 97.735 34.27V33.29H102.285V34.27Q102.285 36.475 103.65 37.578Q105.015 38.68 107.36 38.68Q109.74 38.68 110.912 37.735Q112.085 36.79 112.085 35.32Q112.085 34.305 111.507 33.675Q110.93 33.045 109.827 32.642Q108.725 32.24 107.15 31.89L106.345 31.715Q103.825 31.155 102.022 30.297Q100.22 29.44 99.257 28.04Q98.295 26.64 98.295 24.4Q98.295 22.16 99.362 20.567Q100.43 18.975 102.372 18.117Q104.315 17.26 106.94 17.26Q109.565 17.26 111.612 18.152Q113.66 19.045 114.832 20.812Q116.005 22.58 116.005 25.24V26.29H111.455V25.24Q111.455 23.84 110.912 22.982Q110.37 22.125 109.355 21.722Q108.34 21.32 106.94 21.32Q104.84 21.32 103.842 22.107Q102.845 22.895 102.845 24.26Q102.845 25.17 103.317 25.8Q103.79 26.43 104.735 26.85Q105.68 27.27 107.15 27.585L107.955 27.76Q110.58 28.32 112.522 29.195Q114.465 30.07 115.55 31.505Q116.635 32.94 116.635 35.18Q116.635 37.42 115.497 39.117Q114.36 40.815 112.277 41.778Q110.195 42.74 107.36 42.74Z M118.91 31.995V28.005H129.27V31.995Z M132.735 42.25V17.75H137.355V38.05H148.555V42.25Z M149.5 42.25 155.94 17.75H163.99L170.43 42.25H165.67L164.34 36.86H155.59L154.26 42.25ZM156.675 32.59H163.255L160.28 20.655H159.65Z M172.145 42.25V38.19H175.365V21.81H172.145V17.75H184.745Q186.985 17.75 188.647 18.502Q190.31 19.255 191.237 20.637Q192.165 22.02 192.165 23.945V24.295Q192.165 25.975 191.535 27.042Q190.905 28.11 190.047 28.688Q189.19 29.265 188.42 29.51V30.14Q189.19 30.35 190.1 30.928Q191.01 31.505 191.657 32.59Q192.305 33.675 192.305 35.425V35.775Q192.305 37.805 191.36 39.258Q190.415 40.71 188.752 41.48Q187.09 42.25 184.885 42.25ZM179.985 38.05H184.325Q185.83 38.05 186.757 37.315Q187.685 36.58 187.685 35.215V34.865Q187.685 33.5 186.775 32.765Q185.865 32.03 184.325 32.03H179.985ZM179.985 27.83H184.255Q185.69 27.83 186.617 27.095Q187.545 26.36 187.545 25.065V24.715Q187.545 23.385 186.635 22.667Q185.725 21.95 184.255 21.95H179.985Z M204.065 42.74Q201.23 42.74 199.06 41.725Q196.89 40.71 195.665 38.82Q194.44 36.93 194.44 34.27V33.29H198.99V34.27Q198.99 36.475 200.355 37.578Q201.72 38.68 204.065 38.68Q206.445 38.68 207.617 37.735Q208.79 36.79 208.79 35.32Q208.79 34.305 208.212 33.675Q207.635 33.045 206.532 32.642Q205.43 32.24 203.855 31.89L203.05 31.715Q200.53 31.155 198.727 30.297Q196.925 29.44 195.962 28.04Q195 26.64 195 24.4Q195 22.16 196.067 20.567Q197.135 18.975 199.077 18.117Q201.02 17.26 203.645 17.26Q206.27 17.26 208.317 18.152Q210.365 19.045 211.537 20.812Q212.71 22.58 212.71 25.24V26.29H208.16V25.24Q208.16 23.84 207.617 22.982Q207.075 22.125 206.06 21.722Q205.045 21.32 203.645 21.32Q201.545 21.32 200.547 22.107Q199.55 22.895 199.55 24.26Q199.55 25.17 200.022 25.8Q200.495 26.43 201.44 26.85Q202.385 27.27 203.855 27.585L204.66 27.76Q207.285 28.32 209.227 29.195Q211.17 30.07 212.255 31.505Q213.34 32.94 213.34 35.18Q213.34 37.42 212.202 39.117Q211.065 40.815 208.982 41.778Q206.9 42.74 204.065 42.74Z" fill="#F8FAFC"/></g></svg>`;
}

// The report page's own styles, kept out of the page builder. Static: nothing is interpolated.
const REPORT_STYLES = `:root{
  /* Compatibility & Canonical Palette Tokens */
  --ls-void:#070B14;
  --ls-navy:#0B1F3B;
  --ls-ink:#1E293B;
  --ls-accent-on-light:#1D4ED8;
  --text-body:1rem;

  /* Tech-Dark Surface System & Aurora */
  --void:#04060A;
  --surface:rgba(11,18,32,.90);
  --surface-elevated:rgba(15,24,42,.96);
  --surface-inset:rgba(6,10,18,.78);
  --line:rgba(226,232,240,.11);
  --line-strong:rgba(226,232,240,.22);

  /* Dark-Mode Typography Ink */
  --text-white:#FFFFFF;
  --text-heading:#F8FAFC;
  --text-main:#E2E8F0;
  --text-muted:#94A3B8;

  /* Multi-Accent MCAC Dimension Hues */
  --blue:#3B82F6;
  --blue-deep:#1D4ED8;
  --blue-bright:#60A5FA;
  --gc-m:#60A5FA;
  --gc-c1:#2DD4BF;
  --gc-a:#FBBF24;
  --gc-c2:#A78BFA;

  /* Semantic Status Colors (Dark Ground AA+) */
  --yes:#34D399;
  --yes-bg:rgba(16,185,129,.12);
  --yes-border:rgba(52,211,153,.32);
  --part:#FBBF24;
  --part-bg:rgba(245,158,11,.12);
  --part-border:rgba(251,191,36,.32);
  --no:#F87171;
  --no-bg:rgba(239,68,68,.12);
  --no-border:rgba(248,113,113,.32);
  --grey:#94A3B8;
  --grey-bg:rgba(148,163,184,.10);
  --grey-border:rgba(148,163,184,.24);

  /* System Typography Scale (No Custom Web Fonts) */
  --font-sans:system-ui,-apple-system,"Segoe UI","PingFang TC","Microsoft JhengHei",sans-serif;
  --text-h1:clamp(1.6rem,2.5vw,2.05rem);
  --text-h2:1.25rem;
  --text-h3:1.05rem;
  --text-sm:0.9375rem;
  --text-meta:0.875rem;
  --leading-tight:1.3;
  --leading-snug:1.48;
  --leading-body:1.65;

  /* Layout, Spacing & Restrained Elevation */
  --container-max:1120px;
  --space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;
  --space-5:20px;--space-6:24px;--space-8:32px;--space-10:42px;
  --radius-sm:6px;--radius-md:10px;--radius-lg:14px;
  --shadow-card:0 20px 50px -28px rgba(0,0,0,.88);
  --transition-fast:150ms cubic-bezier(.4,0,.2,1);
  --focus-ring:2px solid var(--blue-bright);
}

*{box-sizing:border-box}
html{font-size:16px;scroll-behavior:smooth;overflow-x:hidden}
body{
  margin:0;
  min-height:100vh;
  background-color:var(--void);
  background-image:
    radial-gradient(38% 30% at 74% 12%,rgba(59,130,246,.16),transparent 70%),
    radial-gradient(30% 26% at 16% 70%,rgba(139,124,246,.12),transparent 70%),
    radial-gradient(24% 22% at 88% 82%,rgba(45,212,191,.08),transparent 70%);
  background-attachment:fixed;
  color:var(--text-main);
  font-family:var(--font-sans);
  font-size:var(--text-body);
  line-height:var(--leading-body);
  -webkit-font-smoothing:antialiased;
  overflow-x:hidden;
}
a{color:var(--blue-bright);text-decoration:none;transition:color var(--transition-fast)}
a:hover{color:#93C5FD;text-decoration:underline;text-underline-offset:3px}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:var(--focus-ring);outline-offset:2px;border-radius:4px}

.wrap{max-width:var(--container-max);margin:0 auto;padding-inline:var(--space-6)}

/* Sticky Dark Glass Header */
.gc-header{background:rgba(4,6,10,.82);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.gc-header__inner{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--space-3) var(--space-5);min-height:62px;padding-block:10px}
.gc-brand{display:inline-flex;align-items:center;gap:12px;color:#FFFFFF;text-decoration:none;flex-shrink:0}
.gc-brand:hover{text-decoration:none;color:#FFFFFF}
.brand-wordmark{height:25px;width:auto;display:block}
.gc-brand__product{padding-left:12px;border-left:1px solid var(--line-strong);font:600 var(--text-sm)/1 var(--font-sans);color:var(--text-muted);letter-spacing:.01em}
.top-actions{display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap}

/* Buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;font:600 var(--text-meta)/1 var(--font-sans);padding:9px 14px;border-radius:var(--radius-sm);border:1px solid transparent;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background-color var(--transition-fast),border-color var(--transition-fast),color var(--transition-fast)}
.btn-header-ghost{background:rgba(15,24,42,.78);border-color:var(--line-strong);color:var(--text-heading)}
.btn-header-ghost:hover{text-decoration:none;background:rgba(59,130,246,.16);border-color:var(--blue-bright);color:#FFFFFF}
.btn-primary{background:var(--blue-deep);border-color:rgba(96,165,250,.4);color:#FFFFFF}
.btn-primary:hover{text-decoration:none;background:#1E40AF;color:#FFFFFF}

/* Main Report Canvas */
.main{padding:20px 0 var(--space-10)}

/* First Screen Dark Tech Sheet */
.hero-sheet{background:var(--surface);color:var(--text-main);border:1px solid var(--line-strong);border-radius:var(--radius-lg);padding:var(--space-5) 26px;box-shadow:var(--shadow-card)}
.hero-identity{padding-bottom:var(--space-3);border-bottom:1px solid var(--line)}
.hero-eyebrow-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--space-2) var(--space-4);margin-bottom:6px}
.hero-eyebrow-group{display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-2)}
.hero-eyebrow{font:600 var(--text-meta)/1.3 var(--font-sans);color:var(--blue-bright)}
.demo-badge{display:inline-flex;align-items:center;padding:0 0 0 10px;border:0;border-left:1px solid var(--line-strong);border-radius:0;background:transparent;font:600 var(--text-meta)/1.3 var(--font-sans);color:var(--part)}
.method-link{font:600 var(--text-meta)/1.3 var(--font-sans);color:var(--blue-bright)}
.hero-title{margin:0;font:700 var(--text-h1)/1.24 var(--font-sans);color:var(--text-white);letter-spacing:-.015em;overflow-wrap:anywhere}
.hero-title-sub{display:inline-block;font:500 .54em/1.4 var(--font-sans);color:var(--text-muted);margin-left:8px;vertical-align:baseline}
.hero-meta{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:6px;font:400 var(--text-meta)/1.5 var(--font-sans);color:var(--text-muted)}
.hero-meta-item b{color:var(--text-heading);font-weight:600;overflow-wrap:anywhere}

.limited-banner{margin-top:var(--space-3);background:var(--part-bg);border:1px solid var(--part-border);border-left:3px solid var(--part);color:#FDE68A;border-radius:var(--radius-sm);padding:var(--space-3) var(--space-4);font:500 var(--text-sm)/1.55 var(--font-sans)}

/* Unified Overview Card (0-100 Score Ring + 2x2 Colorful MCAC Strip) */
.overview-card{margin-top:var(--space-4);background:rgba(15,24,42,.55);border:1px solid var(--line-strong);border-radius:var(--radius-md);display:grid;grid-template-columns:285px minmax(0,1fr);overflow:hidden}
.gauge-zone{padding:var(--space-4) var(--space-5);border-right:1px solid var(--line);display:flex;align-items:center;gap:16px;min-width:0;background:linear-gradient(180deg,rgba(15,24,42,.82),rgba(11,18,32,.48))}
.gauge-wrap{position:relative;width:116px;height:116px;flex-shrink:0}
.gauge-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.gauge-num{font:700 2.15rem/1 var(--font-sans);color:var(--text-white);font-variant-numeric:tabular-nums;letter-spacing:-.03em}
.gauge-den{font:500 13px/1 var(--font-sans);color:var(--text-muted);margin-top:4px}
.gauge-meta{min-width:0}
.score-label{margin:0 0 6px;font:700 var(--text-sm)/1.2 var(--font-sans);color:var(--text-white)}
.score-desc{margin:6px 0 0;font:400 13.5px/1.48 var(--font-sans);color:var(--text-muted)}

.strip-zone{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:var(--line);min-width:0}
.hero-dim-card{background:var(--surface);padding:13px var(--space-4);display:flex;flex-direction:column;gap:4px;min-width:0;position:relative}
.dim-tone--m{box-shadow:inset 3px 0 0 var(--gc-m)}
.dim-tone--c1{box-shadow:inset 3px 0 0 var(--gc-c1)}
.dim-tone--a{box-shadow:inset 3px 0 0 var(--gc-a)}
.dim-tone--c2{box-shadow:inset 3px 0 0 var(--gc-c2)}
.hero-dim-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.hero-dim-label{display:inline-flex;align-items:center;gap:6px;font:600 13.5px/1.2 var(--font-sans);color:var(--text-muted)}
.dim-code-dot{font-style:normal;font-weight:800;font-size:13px}
.dim-tone--m .dim-code-dot{color:var(--gc-m)}
.dim-tone--c1 .dim-code-dot{color:var(--gc-c1)}
.dim-tone--a .dim-code-dot{color:var(--gc-a)}
.dim-tone--c2 .dim-code-dot{color:var(--gc-c2)}
.hero-dim-card h3{margin:2px 0 0;font:700 var(--text-h3)/1.3 var(--font-sans);color:var(--text-white)}
.hero-dim-stat{font:700 var(--text-sm)/1.4 var(--font-sans);font-variant-numeric:tabular-nums;color:var(--text-heading);overflow-wrap:anywhere}
.hero-dim-note{margin:0;font:400 13.5px/1.4 var(--font-sans);color:var(--text-muted)}

/* One-sentence Conclusion */
.hero-conclusion{margin-top:var(--space-3);background:rgba(59,130,246,.09);border:1px solid rgba(96,165,250,.22);border-left:3px solid var(--blue-bright);border-radius:var(--radius-sm);padding:10px var(--space-4)}
.hero-conclusion.tone-part{background:var(--part-bg);border-color:var(--part-border);border-left-color:var(--part)}
.hero-conclusion.tone-yes{background:var(--yes-bg);border-color:var(--yes-border);border-left-color:var(--yes)}
.hero-block-kicker{display:inline-block;font:600 13px/1.2 var(--font-sans);color:var(--blue-bright);margin-bottom:2px}
.hero-conclusion.tone-part .hero-block-kicker{color:var(--part)}
.hero-conclusion.tone-yes .hero-block-kicker{color:var(--yes)}
.hero-conclusion__text{margin:0;font:700 var(--text-body)/1.5 var(--font-sans);color:var(--text-white)}

/* D. Compact Priority Actions */
.hero-section{margin-top:var(--space-4)}
.hero-section-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px var(--space-4);margin-bottom:var(--space-2)}
.hero-section-head h2{margin:0;font:700 var(--text-sm)/1.3 var(--font-sans);color:var(--text-muted)}
.hero-actions-list{list-style:none;margin:0;padding:0;display:grid;gap:var(--space-3);grid-template-columns:minmax(0,1fr)}
.hero-actions-list.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.hero-actions-list.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.hero-action-item{background:var(--surface-inset);border:1px solid var(--line);border-left:3px solid var(--blue-bright);border-radius:var(--radius-sm);padding:10px 14px;min-width:0}
.hero-action-item--p1{border-left-color:var(--no)}
.hero-action-item--p2{border-left-color:var(--part)}
.hero-action-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px var(--space-2);margin-bottom:3px}
.hero-action-badge{padding:0;border:0;border-radius:0;background:transparent;font:700 var(--text-meta)/1.2 var(--font-sans);color:var(--blue-bright)}
.hero-action-item--p1 .hero-action-badge{color:var(--no);background:transparent}
.hero-action-item--p2 .hero-action-badge{color:var(--part);background:transparent}
.hero-action-basis{font:500 13px/1.2 var(--font-sans);color:var(--text-muted)}
.hero-action-item h3{margin:0 0 2px;font:700 var(--text-sm)/1.35 var(--font-sans);color:var(--text-white)}
.hero-action-item p{margin:0;font:400 13.5px/1.45 var(--font-sans);color:var(--text-muted)}
.hero-actions-empty{background:var(--surface-inset);border:1px solid var(--line);border-radius:var(--radius-sm);padding:10px 14px}
.hero-actions-empty p{margin:0;font:500 var(--text-sm)/1.5 var(--font-sans);color:var(--text-muted)}

/* E. Navigation to Detail Sections */
.hero-detail-nav{margin-top:var(--space-4);padding-top:var(--space-3);border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--space-2) var(--space-4)}
.hero-detail-nav__label{font:600 var(--text-meta)/1.4 var(--font-sans);color:var(--text-muted)}
.hero-detail-nav__links{display:flex;flex-wrap:wrap;gap:var(--space-2)}
.hero-jump{display:inline-flex;align-items:center;gap:5px;padding:7px 14px;border-radius:var(--radius-sm);background:var(--surface-elevated);border:1px solid var(--line-strong);color:var(--text-heading);font:600 var(--text-meta)/1.3 var(--font-sans);transition:background-color var(--transition-fast),border-color var(--transition-fast),color var(--transition-fast)}
.hero-jump:hover{text-decoration:none;border-color:var(--blue-bright);color:#FFFFFF;background:rgba(59,130,246,.16)}

/* Semantic Status Indicators (Plain text + dot, zero capsule backgrounds) */
.f{display:inline-flex;align-items:center;gap:6px;padding:0;border:0;border-radius:0;background:transparent;font:700 var(--text-meta)/1.35 var(--font-sans);white-space:nowrap;flex-shrink:0}
.f::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;flex-shrink:0}
.f-yes{color:var(--yes)}
.f-part{color:var(--part)}
.f-no{color:var(--no)}
.f-unknown{color:var(--grey);font-weight:500}.f-unknown::before{background:transparent;border:1.5px solid currentColor}
.f-absent{color:var(--grey);font-weight:500}.f-absent::before{width:7px;height:1.5px;border-radius:1px}

/* Section Headers */
.sec-head{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:var(--space-2) var(--space-4);margin:var(--space-10) 0 var(--space-5);padding-bottom:var(--space-3);border-bottom:1px solid var(--line-strong);scroll-margin-top:84px}
.sec-head h2{margin:0;font:700 var(--text-h2)/var(--leading-tight) var(--font-sans);color:var(--text-white);letter-spacing:-.01em}
.sec-head-meta{font:400 var(--text-meta)/1.5 var(--font-sans);color:var(--text-muted);display:flex;align-items:center;gap:10px;flex-wrap:wrap}

/* 2x2 Deep-Dive Evidence Cards */
.card{background:var(--surface);border:1px solid var(--line-strong);border-radius:var(--radius-md);padding:var(--space-5) var(--space-6);min-width:0;box-shadow:var(--shadow-card)}
.dim-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-5)}
@media(max-width:860px){.dim-grid{grid-template-columns:minmax(0,1fr)}}
.dim-card{display:flex;flex-direction:column;gap:var(--space-4);border-top-width:3px}
#dim-mention{border-top-color:var(--gc-m)}
#dim-citation{border-top-color:var(--gc-c1)}
#dim-accuracy{border-top-color:var(--gc-a)}
#dim-conversion{border-top-color:var(--gc-c2)}
.dim-head{display:flex;justify-content:space-between;align-items:flex-start;gap:var(--space-3)}
.dim-code{font:700 13px/1.2 var(--font-sans);color:var(--text-muted);display:block;margin-bottom:3px;letter-spacing:.02em}
#dim-mention .dim-code{color:var(--gc-m)}
#dim-citation .dim-code{color:var(--gc-c1)}
#dim-accuracy .dim-code{color:var(--gc-a)}
#dim-conversion .dim-code{color:var(--gc-c2)}
.dim-head h3{margin:0;font:700 var(--text-h3)/var(--leading-snug) var(--font-sans);color:var(--text-white)}
.dim-hint{margin:4px 0 0;font-size:var(--text-meta);line-height:1.5;color:var(--text-muted)}
.sub-label{font:600 var(--text-meta)/1.35 var(--font-sans);color:var(--text-heading);margin:0 0 var(--space-2)}
.detail-subblock{padding-top:var(--space-3);border-top:1px solid var(--line)}

/* Visual Module 1: Mention Position Bar (1-10 listed slots + compact probe rows) */
.pos-bar-wrap{display:flex;flex-direction:column;gap:8px}
.pos-grid{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:5px}
.pos-slot{text-align:center;font:600 13px/28px var(--font-sans);font-variant-numeric:tabular-nums;border-radius:6px;background:var(--surface-inset);color:var(--text-muted);border:1px solid var(--line)}
.pos-slot.hit{background:var(--blue);color:#FFFFFF;border-color:var(--blue-bright);box-shadow:0 0 14px rgba(59,130,246,.45)}
.pos-caption{margin:0;font:400 13.5px/1.45 var(--font-sans);color:var(--text-muted)}
.pos-caption strong{color:var(--gc-m)}
.mention-probe-list{list-style:none;margin:0;padding:0}
.mention-probe-row{padding:10px 0;display:flex;flex-direction:column;gap:4px}
.mention-probe-row+.mention-probe-row{border-top:1px solid var(--line)}
.mention-probe-row:first-child{padding-top:0}
.mention-probe-row:last-child{padding-bottom:0}
.mention-probe-head{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-2)}
.mention-probe-title{color:var(--text-heading);font:600 var(--text-sm)/1.4 var(--font-sans);min-width:0;overflow-wrap:anywhere}
.mention-probe-meta{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px var(--space-3);font-size:13.5px;color:var(--text-muted)}
.evidence-jump{display:inline-flex;align-items:center;gap:4px;font:600 13.5px/1.3 var(--font-sans);color:var(--blue-bright);white-space:nowrap}

/* Visual Module 2: Citation Split + Multi-Color Proportional Bar & Legend */
.citation-metrics-split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--radius-sm);overflow:hidden}
.citation-metric-cell{background:var(--surface-inset);padding:var(--space-3) var(--space-4);display:flex;flex-direction:column;gap:3px;min-width:0}
.citation-metric-label{font:600 13px/1.3 var(--font-sans);color:var(--text-muted)}
.citation-metric-val{font:700 1.0625rem/1.35 var(--font-sans);font-variant-numeric:tabular-nums;color:var(--text-white)}
.citation-metric-sub{font:400 12.5px/1.4 var(--font-sans);color:var(--text-muted)}
.source-bar-track{display:flex;height:10px;border-radius:3px;background:var(--surface-inset);overflow:hidden;gap:2px}
.source-bar-fill{display:block;height:100%;min-width:6px}
.legend-list{display:flex;flex-wrap:wrap;gap:8px 16px;list-style:none;margin:10px 0 0;padding:0;font-size:13.5px}
.legend-item{display:inline-flex;align-items:center;gap:6px;color:var(--text-main)}
.legend-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.url-ref-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.url-ref-item{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;font-size:13.5px;overflow-wrap:anywhere}
.url-ref-item a.url-raw{font-family:var(--font-sans);color:var(--gc-c1);overflow-wrap:anywhere}
.url-ref-links{display:flex;flex-wrap:wrap;gap:6px 10px}

/* Visual Module 3: Accuracy Compact Table */
table{width:100%;border-collapse:collapse}
.facts th,.facts td{text-align:left;vertical-align:top;padding:10px 8px;border-bottom:1px solid var(--line);font-size:var(--text-sm);overflow-wrap:anywhere}
.facts thead th{font:600 13px/1.3 var(--font-sans);color:var(--text-muted);background:var(--surface-inset);border-bottom:1px solid var(--line-strong)}
.facts thead th:last-child{text-align:right}
.facts tbody th{color:var(--text-heading);font-weight:600;white-space:nowrap;padding-right:10px}
.facts tbody tr:last-child th,.facts tbody tr:last-child td{border-bottom:0}
.facts td.flag{text-align:right;white-space:nowrap;font-weight:600;color:var(--text-heading)}
.fact-row--mismatch th,.fact-row--mismatch td{background:var(--part-bg)}
.fact-row--mismatch th{box-shadow:inset 3px 0 0 var(--part)}
.fact-status-plain{font:500 var(--text-sm)/1.4 var(--font-sans);color:var(--text-muted)}
.fact-sub-status{display:block;font:500 12.5px/1.35 var(--font-sans);color:#FDE68A;margin-top:2px;white-space:normal}
.mismatch-banner{background:var(--part-bg);border:1px solid var(--part-border);border-left:3px solid var(--part);color:#FDE68A;border-radius:var(--radius-sm);padding:10px 14px;font-size:13.5px;line-height:1.55}
.dim-foot-link{margin-top:auto;padding-top:var(--space-3);border-top:1px solid var(--line);display:flex;justify-content:flex-end}

/* Visual Module 4: Conversion Compact 2x2 Entry Tiles */
.entry-check-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.entry-check-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:var(--surface-inset);border:1px solid var(--line);border-radius:var(--radius-sm)}
.entry-check-row--yes{border-color:var(--yes-border);background:var(--yes-bg)}
.entry-check-row--no{border-color:var(--no-border);background:var(--no-bg)}
.entry-check-name{font:600 var(--text-sm)/1.35 var(--font-sans);color:var(--text-heading);min-width:0;overflow-wrap:anywhere}
.entry-badge{display:inline-flex;align-items:center;padding:0;border:0;border-radius:0;background:transparent;font:700 var(--text-meta)/1.3 var(--font-sans);white-space:nowrap;flex-shrink:0}
.entry-badge--yes{color:var(--yes)}
.entry-badge--no{color:var(--no)}
.entry-badge--untested,.entry-badge--na{color:var(--grey);font-weight:500}
.conv-action-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.conv-action-row{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;font-size:var(--text-sm);padding-bottom:8px;border-bottom:1px solid var(--line)}
.conv-action-row:last-child{padding-bottom:0;border-bottom:0}
.conv-action-main{min-width:0;flex:1;overflow-wrap:anywhere}
.conv-action-type{font-weight:700;color:var(--gc-c2);margin-right:8px}
.conv-action-owner{font:500 var(--text-meta)/1.3 var(--font-sans);padding:0;border:0;border-radius:0;background:transparent;color:var(--text-muted);white-space:nowrap}
.conv-action-owner.official{color:var(--yes);font-weight:600;background:transparent}

/* Transcripts */
.probes-group{background:var(--surface);border:1px solid var(--line-strong);border-radius:var(--radius-md);overflow:hidden;box-shadow:var(--shadow-card)}
.probe-card{background:transparent;scroll-margin-top:84px}
.probe-card+.probe-card{border-top:1px solid var(--line)}
.probe-card[open]{border-left:3px solid var(--blue-bright)}
.probe-card summary{cursor:pointer;padding:var(--space-4) var(--space-5);font:600 var(--text-body)/1.5 var(--font-sans);color:var(--text-white);display:flex;justify-content:space-between;align-items:center;gap:var(--space-3);list-style:none;transition:background-color var(--transition-fast)}
.probe-card summary::-webkit-details-marker{display:none}
.probe-card summary:hover{background:rgba(59,130,246,.08)}
.probe-q{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;flex:1}
.probe-q::before{content:"▸";color:var(--text-muted);font-size:.9em;flex-shrink:0}
.probe-card[open] .probe-q::before{content:"▾";color:var(--blue-bright)}
.probe-num{font:600 var(--text-meta)/1.2 var(--font-sans);color:var(--text-muted);flex-shrink:0}
.probe-type{font:700 var(--text-meta)/1.3 var(--font-sans);padding:0;border:0;border-radius:0;background:transparent;color:var(--gc-m);flex-shrink:0}
.probe-type--fact{color:var(--gc-a)}
.probe-type--action{color:var(--gc-c2)}
.probe-badges{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex-shrink:0}
.probe-src-tag{font:400 var(--text-meta)/1.3 var(--font-sans);padding:0 0 0 10px;border:0;border-left:1px solid var(--line-strong);border-radius:0;background:transparent;color:var(--text-muted);white-space:nowrap}
.probe-src-tag.is-official{color:var(--gc-c1);font-weight:600;background:transparent}
.probe-body{padding:0 var(--space-5) var(--space-5);border-top:1px solid var(--line)}
.probe-evidence-box{margin-top:var(--space-4);padding:var(--space-3) var(--space-4);background:rgba(59,130,246,.10);border-left:3px solid var(--blue-bright);border-radius:0 var(--radius-sm) var(--radius-sm) 0;font:400 var(--text-sm)/1.6 var(--font-sans);color:var(--text-heading);overflow-wrap:anywhere}
.probe-evidence-label{display:block;font:600 13px/1.3 var(--font-sans);color:var(--blue-bright);margin-bottom:4px}
.probe-sub-head{margin:var(--space-4) 0 6px;font:600 var(--text-meta)/1.3 var(--font-sans);color:var(--text-muted)}
.answer{white-space:pre-wrap;background:var(--surface-inset);border:1px solid var(--line);border-radius:var(--radius-sm);padding:var(--space-4);font:400 var(--text-body)/1.7 var(--font-sans);margin:0;color:var(--text-heading);overflow-wrap:anywhere}
mark.brand-mark{background:rgba(59,130,246,.28);color:#BAE6FD;font-weight:700;padding:1px 4px;border-radius:3px;border-bottom:1.5px solid var(--blue-bright)}
.src-block{margin-top:var(--space-3);padding-top:var(--space-3);border-top:1px solid var(--line)}
.src{font:400 var(--text-meta)/1.75 var(--font-sans);color:var(--text-muted);margin:0;padding-left:20px;overflow-wrap:anywhere}

/* Role-Grouped Collapsible Site Checks */
.checks-groups{display:flex;flex-direction:column;gap:var(--space-4)}
.checks-role-card{padding:0;overflow:hidden}
.checks-role-head{padding:var(--space-4) var(--space-6);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:var(--space-2) var(--space-4);background:var(--surface-inset)}
.checks-role-head h3{margin:0;font:700 var(--text-h3)/1.35 var(--font-sans);color:var(--text-white)}
.checks-role-head p{margin:2px 0 0;font-size:13.5px;color:var(--text-muted)}
.checks-role-count{font:600 var(--text-meta)/1.2 var(--font-sans);font-variant-numeric:tabular-nums;color:var(--yes);white-space:nowrap}
.checks-all-pass{margin:0;padding:var(--space-4) var(--space-6);font-size:var(--text-sm);color:var(--yes)}
.checks-table th,.checks-table td{padding:var(--space-3) var(--space-6);border-bottom:1px solid var(--line);text-align:left;vertical-align:top;font-size:var(--text-sm)}
.checks-table thead th{font:600 13px/1.3 var(--font-sans);color:var(--text-muted);background:var(--surface-inset)}
.checks-table tbody tr:last-child td,.checks-table tbody tr:last-child th{border-bottom:0}
.chk-group{display:inline-block;font:600 13px/1.3 var(--font-sans);color:var(--text-muted);background:transparent;border:0;padding:0;margin-right:8px}
.chk-name{font-weight:700;color:var(--text-heading)}
.chk-impact{display:block;font-size:13px;color:var(--text-muted);margin-top:3px}
.chk-status{text-align:right;white-space:nowrap}
.chk-pill{display:inline-flex;align-items:center;gap:5px;padding:0;border:0;border-radius:0;background:transparent;font:600 var(--text-meta)/1.3 var(--font-sans)}
.chk-pill.pass{color:var(--yes);font-weight:700;background:transparent}
.chk-pill.grey{color:var(--grey);font-weight:500;background:transparent}
.checks-summary-badge{font:600 var(--text-meta)/1.3 var(--font-sans);font-variant-numeric:tabular-nums;padding:0;border:0;border-radius:0;background:transparent;color:var(--yes)}
.checks-pass-group{border-top:1px solid var(--line);background:var(--surface-inset)}
.checks-pass-group summary{cursor:pointer;padding:12px var(--space-6);font:600 var(--text-sm)/1.4 var(--font-sans);color:var(--blue-bright);list-style:none;transition:background-color var(--transition-fast)}
.checks-pass-group summary::-webkit-details-marker{display:none}
.checks-pass-group summary:hover{background:rgba(59,130,246,.08)}

/* Method & Boundary Note Section */
.method-card{margin-top:var(--space-10);scroll-margin-top:84px}
.method-card h2{margin:0 0 var(--space-2);font:700 var(--text-h2)/1.35 var(--font-sans);color:var(--text-white)}
.method-lead{margin:0 0 var(--space-3);font:400 var(--text-body)/var(--leading-body) var(--font-sans);color:var(--text-main)}
.limits-list{margin:0;padding-left:20px;font:400 var(--text-sm)/1.7 var(--font-sans);color:var(--text-muted)}
.foot{margin-top:var(--space-8);padding-top:var(--space-5);border-top:1px solid var(--line);text-align:center;font:400 var(--text-meta)/1.75 var(--font-sans);color:var(--text-muted);overflow-wrap:anywhere}

@media(max-width:960px){
  .overview-card{grid-template-columns:minmax(0,1fr)}
  .gauge-zone{border-right:0;border-bottom:1px solid var(--line)}
  .hero-actions-list.cols-2,.hero-actions-list.cols-3{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:720px){
  .strip-zone,.citation-metrics-split,.entry-check-list{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:640px){
  .wrap{padding-inline:var(--space-4)}
  .gc-header__inner{padding-block:10px}
  .brand-wordmark{height:23px}
  .top-actions{width:100%}
  .top-actions .btn{flex:1 1 auto;min-height:40px;padding:8px 10px}
  .hero-sheet{padding:var(--space-5) var(--space-4);border-radius:var(--radius-md)}
  .gauge-zone{flex-direction:column;text-align:center;padding:var(--space-4)}
  .hero-dim-card{padding:var(--space-4)}
  .hero-title-sub{display:block;margin-left:0;margin-top:4px;font-size:.6em}
  .hero-detail-nav{align-items:flex-start}
  .hero-jump{width:100%;justify-content:space-between;min-height:42px}
  .card{padding:var(--space-5) var(--space-4)}
  .pos-grid{grid-template-columns:repeat(5,minmax(0,1fr))}
  .facts thead{display:none}
  .facts tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 10px;padding:12px 0;border-bottom:1px solid var(--line)}
  .fact-row--mismatch{padding-inline:10px}
  .facts tbody th{grid-column:1;border:0;padding:0;white-space:normal}
  .facts td{grid-column:1 / -1;border:0;padding:0;font-size:var(--text-sm)}
  .facts td[data-label]::before{content:attr(data-label) "：";font-weight:600;color:var(--text-muted)}
  .facts td.flag{grid-row:1;grid-column:2;align-self:start}
  .probe-card summary{flex-direction:column;align-items:flex-start}
  .checks-role-head,.checks-pass-group summary,.probe-card summary,.probe-body{padding-inline:var(--space-4)}
  .checks-table thead{display:none}
  .checks-table,.checks-table tbody,.checks-table tr,.checks-table th,.checks-table td{display:block;width:100%}
  .checks-table tr{padding:12px var(--space-4);border-bottom:1px solid var(--ls-line)}
  .checks-table th,.checks-table td{padding:3px 0;border:0}
  .chk-status{text-align:left;margin-top:6px}
}

@media print{
  @page{margin:12mm}
  *{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important}
  body{background:#fff !important;color:#1E293B !important;font-size:12.5px}
  .top-actions,.hero-detail-nav,.method-link{display:none !important}
  .gc-header{position:static;background:#fff !important;border-bottom:2px solid #0B1F3B}
  .brand-wordmark path,.brand-wordmark rect{fill:#0B1F3B !important}
  .brand-wordmark path.ls-curve{fill:none !important;stroke:#0B1F3B !important}
  .brand-wordmark circle.ls-dot{fill:#1D4ED8 !important}
  .gc-brand__product{color:#475569 !important;border-color:#CBD5E1 !important}
  .hero-sheet,.overview-card,.hero-dim-card,.gauge-zone,.card,.probes-group,.method-card,.citation-metric-cell,.entry-check-row,.answer,.hero-action-item,.checks-role-head,.checks-pass-group{background:#fff !important;color:#1E293B !important;border-color:#CBD5E1 !important;box-shadow:none !important}
  .hero-title,.gauge-num,.score-label,.hero-dim-card h3,.hero-dim-stat,.dim-head h3,.sec-head h2,.citation-metric-val,.entry-check-name,.probe-card summary,.checks-role-head h3,.chk-name,.method-card h2,.facts tbody th,.facts td.flag{color:#0B1F3B !important}
  .hero-meta,.hero-dim-label,.hero-dim-note,.score-desc,.dim-hint,.sec-head-meta,.limits-list,.foot,.citation-metric-sub{color:#475569 !important}
  .f-yes,.entry-badge--yes,.chk-pill.pass{color:#047857 !important}
  .f-part,.hero-action-item--p2 .hero-action-badge{color:#B45309 !important}
  .f-no,.entry-badge--no,.hero-action-item--p1 .hero-action-badge{color:#B91C1C !important}
  .hero-dim-card,.hero-action-item,.dim-card{break-inside:avoid}
  details>*{display:block !important}
}
`;

// Opens every collapsed section for printing and the answer a jump link points at.
const REPORT_SCRIPT = `(function(){
  var opened = [];
  window.addEventListener("beforeprint", function(){
    opened = [];
    document.querySelectorAll("details").forEach(function(d){
      if (!d.open) { opened.push(d); d.open = true; }
    });
  });
  window.addEventListener("afterprint", function(){
    opened.forEach(function(d){ d.open = false; });
    opened = [];
  });
  function openTargetDetails(hash) {
    if (!hash || hash.charAt(0) !== "#") return;
    var el = document.getElementById(hash.slice(1));
    if (el && el.tagName && el.tagName.toLowerCase() === "details") el.open = true;
  }
  document.addEventListener("click", function(event){
    var anchor = event.target && event.target.closest ? event.target.closest('a[href^="#probe-"]') : null;
    if (!anchor) return;
    openTargetDetails(anchor.getAttribute("href"));
  });
  window.addEventListener("hashchange", function(){ openTargetDetails(window.location.hash); });
  openTargetDetails(window.location.hash);
})();
`;

module.exports = { brandLogoSvg, REPORT_STYLES, REPORT_SCRIPT };
