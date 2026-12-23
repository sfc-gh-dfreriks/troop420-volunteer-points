(function () {
  const cfg = window.T420_CONFIG, S = window.T420Store, $ = s => document.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = d => d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
  const LOGGED = { twh: "TroopWebHost", claim: "Self-reported", admin: "Committee" };
  const st = { year: cfg.defaultYear, me: null, data: null, fams: [], adminTab: "queue", parsed: null, flash: null };

  const isAdmin = () => st.me && !st.me.notAdmin;

  async function load() {
    st.data = await S.yearData(st.year, isAdmin());
    // Scout <-> adult links and the TroopWebHost sync data hold youth names: fetched only for a signed-in committee member.
    st.links = []; st.youth = []; st.activities = []; st.attendance = []; st.lastSync = null; st.linksMsg = null;
    if (isAdmin()) {
      st.linksMsg = S.linksBlocked();
      if (!st.linksMsg) try {
        [st.links, st.youth, st.activities, st.attendance, st.lastSync] = await Promise.all(
          [S.scoutLinks(st.year), S.youth(st.year), S.activities(st.year), S.attendance(st.year), S.lastSync()]);
      } catch (e) { st.linksMsg = `Scout and activity data unavailable: ${e.message}`; }
      // Test mode: youth can't come from the database, but an uploaded 57107 file can fill the view
      // for this browser session only (st.sessionLinks lives in memory; never saved).
      if (st.linksMsg && !st.sessionLinks) try { st.sessionLinks = JSON.parse(sessionStorage.getItem("t420_youth_session") || "null"); } catch (e) { st.sessionLinks = null; }
      if (st.linksMsg && st.sessionLinks) st.links = st.sessionLinks;
    }
    const { families, adults, entries } = st.data;
    st.fams = families.map(f => T420.familySummary(
      { ...f, registered_adults: adults.filter(a => a.family_name === f.name && a.registered !== false).length },
      entries.filter(e => e.family_name === f.name)
    )).sort((a, b) => a.name.localeCompare(b.name));   // alphabetical
  }

  // Recognition tiers are left for the end-of-year summary; standings show only target met / progress.
  function tierPill(f) {
    if (f.met) return `<span class="pill met">Target met</span>`;
    return `<span class="mute small">${f.total} of ${f.target}</span>`;
  }
  const bar = f => `<div class="bar"><i class="${f.met ? "met" : ""}" style="width:${f.pct}%"></i></div>`;

  // ---------------- Views ----------------
  function vStandings() {
    const F = st.fams, met = F.filter(f => f.met).length, tot = F.reduce((s, f) => s + f.total, 0), need = F.reduce((s, f) => s + f.target, 0);
    const pub = st.data.settings?.published_through;
    return `
      <div class="grid">
        <div class="kpi"><b>${F.length}</b><span>families</span></div>
        <div class="kpi"><b>${met}</b><span>commitment met</span></div>
        <div class="kpi"><b>${tot.toLocaleString()}</b><span>points earned of ${need.toLocaleString()} expected</span></div>
        <div class="kpi"><b>${F.length - met}</b><span>still working toward the target</span></div>
      </div>
      <div class="card"><h2>${st.year} family standings</h2>
        <p class="mute small">Every family sees every family's total. Targets shown are the published target only. ${pub ? `Published through ${esc(pub)}.` : ""} Click a family for its tracker.</p>
        <table><thead><tr><th>Family</th><th class="n">Points</th><th class="n">Target</th><th>Progress</th><th>Status</th></tr></thead><tbody>
        ${F.map(f => `<tr class="click" data-fam="${esc(f.name)}"><td><b>${esc(f.name)}</b></td><td class="n">${f.total}</td><td class="n">${f.target}</td><td>${bar(f)}</td><td>${tierPill(f)}</td></tr>`).join("")
          || `<tr><td colspan="5" class="mute">No families for ${st.year} yet. A committee member imports the TroopWebHost export.</td></tr>`}
        </tbody></table></div>`;
  }

  function trackerRows(f) {
    return f.lines.map(l => {
      const role = T420.BY_ID[l.role_id] || {};
      return { Family: f.name, Adult: l.adult_name, Contribution: l.contribution, Date: l.work_date,
        Type: role.retired ? "Retired role" : (role.group || ""), Points: l.counted,
        "Running total": l.running + (f.registration || 0), Target: f.target, "Logged by": LOGGED[l.source] || l.source,
        Audit: l.reviewed_by ? `${l.reviewed_by}${l.reviewed_at ? " · " + l.reviewed_at.slice(0, 10) : ""}` : "" };
    });
  }

  function vFamily(name) {
    const f = st.fams.find(x => x.name === name);
    if (!f) return `<div class="card">Family not found. <a href="#standings">Back</a></div>`;
    const rows = trackerRows(f);
    // Registration is family credit worked out from the roster, shown first.
    const reg = f.registration ? `<tr><td colspan="2">Adult registration (${f.registered_adults} registered adult${f.registered_adults === 1 ? "" : "s"})</td><td></td><td>Family credit</td><td class="n">${f.registration}</td><td class="n">${f.registration}</td><td>Roster</td><td></td></tr>` : "";
    const pend = isAdmin() ? st.data.entries.filter(e => e.family_name === name && e.status === "pending") : [];
    return `<div class="card"><a href="#standings" class="small">← All families</a>
      <h2>${esc(f.name)} family · ${st.year}</h2>
      <div class="grid"><div class="kpi"><b>${f.total}</b><span>points counted</span></div><div class="kpi"><b>${f.target}</b><span>target</span></div>
      <div class="kpi"><b>${Math.max(0, f.target - f.total)}</b><span>to go</span></div><div class="kpi"><b>${f.pct}%</b><span>${f.met ? "target met" : "of target"}</span></div></div>
      ${bar(f)}
      <h3>Tracker</h3>
      <table class="small"><thead><tr>${["Adult", "Contribution", "Date", "Type", "Points", "Running total", "Logged by", "Audit"].map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>
      ${reg}${rows.map(r => `<tr><td>${esc(r.Adult)}</td><td>${esc(r.Contribution)}</td><td>${fmtDate(r.Date)}</td><td>${esc(r.Type)}</td><td class="n">${esc(r.Points)}</td><td class="n">${r["Running total"]}</td><td>${esc(r["Logged by"])}</td><td class="mute">${esc(r.Audit)}</td></tr>`).join("")
        || (reg ? "" : `<tr><td colspan="8" class="mute">Nothing logged yet.</td></tr>`)}</tbody></table>
      ${pend.length ? `<p class="flag">${pend.length} claim(s) awaiting committee review.</p>` : ""}
      <p><a href="#claim" data-prefill="${esc(f.name)}">Missing something? Log it →</a></p></div>`;
  }

  function roleOptions(includeAdmin) {
    const groups = {};
    T420.CATALOG.filter(r => !r.noClaim && (includeAdmin || !r.adminOnly)).forEach(r => (groups[r.group] = groups[r.group] || []).push(r));
    return Object.entries(groups).map(([g, rs]) => `<optgroup label="${esc(g)}">${rs.map(r =>
      `<option value="${r.id}">${esc(r.name)} — ${r.variable ? "rate set by committee" : r.pts + " pts"}${r.reg ? " · registered adult" : ""}</option>`).join("")}</optgroup>`).join("");
  }

  function vClaim() {
    const adults = st.data.adults.slice().sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="card"><h2>Log credit you didn't get</h2>
      <p class="mute">TroopWebHost records camping nights and service hours. Committee posts, boards of review, driving other Scouts, grubmaster and the rest of the points list need logging here.
      Your claim goes to the volunteer committee for verification and appears on the standings once approved.</p>
      ${st.flash ? `<div class="msg ${st.flash.ok ? "ok" : "err"}">${esc(st.flash.text)}</div>` : ""}
      <form id="claimForm">
        <div class="row">
          <label>Your name<input name="adult_name" list="adultList" required placeholder="First Last" autocomplete="name"></label>
          <label>Family<input name="family_name" list="famList" required placeholder="Family surname"></label>
          <label>Email (committee only, for questions)<input name="submitter_email" type="email" placeholder="optional"></label>
        </div>
        <datalist id="adultList">${adults.map(a => `<option value="${esc(a.name)}">`).join("")}</datalist>
        <datalist id="famList">${st.fams.map(f => `<option value="${esc(f.name)}">`).join("")}</datalist>
        <div class="row">
          <label>What you did<select name="role_id" required>${roleOptions(false)}</select></label>
          <label>Date the work was done<input name="work_date" type="date" required min="${st.year}-01-01" max="${new Date().toISOString().slice(0, 10)}"></label>
          <label>How many (trips, boards, Scouts…)<input name="qty" type="number" min="1" max="20" value="1"></label>
        </div>
        <label>Event and detail<textarea name="notes" required placeholder="e.g. Oct campout at Camp Wente, overnight both nights; drove the Smith and Lee boys"></textarea></label>
        <p class="small mute">Not claimable: driving only your own Scout, work inside a post you hold, or work not yet done. Adult registration is credited automatically from the roster.</p>
        <button>Submit for verification</button>
      </form></div>`;
  }

  function vPoints() {
    const groups = {};
    T420.CATALOG.filter(r => !r.adminOnly).forEach(r => (groups[r.group] = groups[r.group] || []).push(r));
    const open = T420.CATALOG.filter(r => r.open && !r.retired);
    return `<div class="card"><h2>Points list</h2>
      <p class="mute">Target: <b>${T420.TARGET} points per family</b> (${T420.FIRST_YEAR_TARGET} in a family's first year). Adult registration counts automatically:
        ${T420.REGISTRATION.one} for one registered adult, ${T420.REGISTRATION.twoPlus} for two or more.</p>
      ${open.length ? `<div class="msg ok"><b>Open positions:</b> ${open.map(r => esc(r.name)).join(" · ")}. Interested? Speak to whoever holds the post now, or the Committee Chair.</div>` : ""}
      ${Object.entries(groups).map(([g, rs]) => `<h3>${esc(g)}</h3><table class="price small"><thead><tr><th>Role or activity</th><th>Currently held by</th><th class="n">Points</th></tr></thead><tbody>${rs.map(r =>
        `<tr><td><b>${esc(r.name)}</b>${r.reg ? ' <span class="pill">registered adult</span>' : ""}${r.kind === "post" ? ' <span class="mute small">· once per year</span>' : ""}
            ${r.open ? ' <span class="pill pending">open – interested?</span>' : ""}${r.desc ? `<div class="mute small">${esc(r.desc)}</div>` : ""}${r.note ? `<div class="small flag">${esc(r.note)}</div>` : ""}</td>
          <td class="small">${esc(r.holder || "")}</td><td class="n"><b>${r.noClaim && !r.pts ? "–" : r.pts}</b></td></tr>`).join("")}</tbody></table>`).join("")}
      <h3>Four routes to ${T420.TARGET}</h3><p class="mute small">Examples of how different families reach the target.</p>
      <div class="grid">${T420.ROUTES.map(rt => { const ls = rt.lines.map(T420.routeLine);
        return `<div class="kpi" style="text-align:left"><b style="font-size:1rem">${esc(rt.name)}</b><table class="small"><tbody>
          ${ls.map(l => `<tr><td>${esc(l.name)}</td><td class="n">${l.pts}</td></tr>`).join("")}
          <tr><td><b>Total</b></td><td class="n"><b>${ls.reduce((a, l) => a + l.pts, 0)}</b></td></tr></tbody></table></div>`; }).join("")}</div></div>`;
  }

  function vRules() {
    return `<div class="card"><h2>How it works</h2>
      <h3>The expectation</h3><ul>
        <li><b>${T420.TARGET} points per family</b> per Scouting year (1 Jan – 31 Dec, closing with recharter). One target per family, not per Scout.</li>
        <li><b>First-year families: ${T420.FIRST_YEAR_TARGET}.</b></li>
        <li><b>Adult registration counts:</b> ${T420.REGISTRATION.one} points for one registered adult, ${T420.REGISTRATION.twoPlus} for two or more - added automatically.</li>
        <li><b>Hardship:</b> a quiet word with the Committee Chair adjusts the target. Only the target is published, never the reason.</li>
        <li><b>Contribution in lieu</b> at a rate the committee sets annually${st.data.settings?.in_lieu_rate ? ` (${esc(st.data.settings.in_lieu_rate)} this year)` : ""}.</li></ul>
      <h3>Before any points</h3><p>Current Youth Protection Training for every registered adult (0 points, it's the entry condition). Two-deep leadership always.</p>
      <h3>Rules that keep it honest</h3><ul>
        <li>No double counting inside a role you hold. One post, one claim.</li><li>Your own Scout's transport is not service.</li>
        <li>No caps: every meeting, board and shift counts.</li><li>Points are earned when the work is done.</li></ul>
      <h3>Where points come from</h3><p>Camping nights and service hours are imported from TroopWebHost's annual summary
        (${cfg.twh.campingNightsPerTrip} nights = one overnight-adult trip at ${T420.BY_ID.overnight.pts}; every ${cfg.twh.serviceHoursPerCredit} service hours = one ${T420.BY_ID.service_volunteer.pts}-point service credit).
        Everything else is self-reported here and verified by the volunteer committee. Disputes go to the committee.</p></div>`;
  }

  // ---------------- Admin ----------------
  function vLogin() {
    const nameField = `<label>Your name (recorded on your approvals)<input name="adult" list="adultList2"></label><datalist id="adultList2">${st.data.adults.map(a => `<option value="${esc(a.name)}">`).join("")}</datalist>`;
    if (cfg.TEST_MODE) return `<div class="card" style="max-width:460px"><h2>Committee console (test mode)</h2>
      <p class="small mute">No login while testing. Pick who you are acting as, or leave it blank. Turn <code>TEST_MODE</code> off before going live.</p>
      <form id="loginForm">${nameField}<p><button>Open console</button></p></form></div>`;
    return `<div class="card" style="max-width:460px"><h2>Committee sign-in</h2>
      ${S.mode === "demo" ? `<p class="small mute">Demo mode: passphrase is set in <code>config.js</code>. Approvals stay in this browser.</p>` : ""}
      ${st.me?.notAdmin ? `<div class="msg err">Signed in, but this login is not on the committee admin list.</div>` : ""}
      ${st.flash && !st.flash.ok ? `<div class="msg err">${esc(st.flash.text)}</div>` : ""}
      <form id="loginForm">
        ${S.mode === "live" && !cfg.COMMITTEE_EMAIL ? `<label>Email<input name="email" type="email" required></label>`
          : `<label>Your name (recorded on your approvals)<input name="adult" list="adultList2" ${S.mode === "live" ? "required" : ""}></label><datalist id="adultList2">${st.data.adults.map(a => `<option value="${esc(a.name)}">`).join("")}</datalist>`}
        <label>${S.mode === "live" ? (cfg.COMMITTEE_EMAIL ? "Committee password" : "Password") : "Passphrase"}<input name="password" type="password" required autocomplete="current-password"></label><p><button>Sign in</button></p></form>
      <p class="small mute">New to the committee pages? <a href="docs/Admin_User_Guide.pdf?v=1" target="_blank" rel="noopener">Open the user guide</a> (PDF).</p></div>`;
  }

  function vAdmin() {
    if (!isAdmin()) return vLogin();
    const tabs = [["queue", "Approval queue"], ["add", "Add entry"], ["import", "Import TroopWebHost"], ["families", "Families & targets"], ["adults", "Families, adults & youth"], ["activities", "Activities"], ["settings", "Settings & export"]];
    const pending = st.data.entries.filter(e => e.status === "pending").length;
    return `<div class="tabs2">${tabs.map(([k, l]) => `<button data-atab="${k}" class="${st.adminTab === k ? "on" : ""}">${l}${k === "queue" && pending ? ` (${pending})` : ""}</button>`).join("")}
      <span style="margin-left:auto" class="small mute"><a class="btn-guide" href="docs/Admin_User_Guide.pdf?v=1" target="_blank" rel="noopener">User guide</a>
        Signed in as ${esc(st.me.adult_name || st.me.email)} <button class="ghost sm" id="logout">Sign out</button></span></div>
      ${st.flash ? `<div class="msg ${st.flash.ok ? "ok" : "err"}">${esc(st.flash.text)}</div>` : ""}
      ${({ queue: aQueue, add: aAdd, import: aImport, families: aFamilies, adults: aAdults, activities: aActivities, settings: aSettings })[st.adminTab]()}`;
  }

  function aQueue() {
    const ctx = { adults: st.data.adults, entries: st.data.entries };
    const rows = st.data.entries.filter(e => e.status !== "approved" || e.source === "claim").sort((a, b) => (a.status === "pending" ? -1 : 1) - (b.status === "pending" ? -1 : 1) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const bulk = rows.filter(e => e.status === "pending" && e.source === "twh" && !T420.flags(e, ctx).length);
    return `<div class="card"><h2>Claims</h2>
      ${bulk.length ? `<p><button class="ok" id="bulkTwh">Approve ${bulk.length} TroopWebHost suggestions with no flags</button>
        <span class="small mute">Leaves flagged lines for individual review.</span></p>` : ""}<table class="small"><thead><tr><th>Status</th><th>Adult / family</th><th>Contribution</th><th>Date</th><th class="n">Pts</th><th>Checks</th><th></th></tr></thead><tbody>
      ${rows.map(e => {
        const fl = T420.flags(e, ctx);
        return `<tr><td><span class="pill ${e.status}">${e.status}</span></td><td><b>${esc(e.adult_name)}</b><br><span class="mute">${esc(e.family_name)}${e.submitter_email ? " · " + esc(e.submitter_email) : ""}</span></td>
          <td>${esc(e.contribution)}${e.notes && !e.notes.startsWith("twh:") ? `<br><span class="mute">${esc(e.notes)}</span>` : ""}${e.source === "twh" ? ' <span class="pill twh">TroopWebHost suggestion</span>' : ""}${e.review_note ? `<br><i>Committee: ${esc(e.review_note)}</i>` : ""}</td>
          <td>${fmtDate(e.work_date)}</td><td class="n">${e.points}</td><td>${fl.map(x => `<div class="flag">⚑ ${esc(x)}</div>`).join("") || '<span class="mute">none</span>'}</td>
          <td>${e.status === "pending" ? `<button class="ok sm" data-approve="${e.id}">Approve</button> <button class="red sm" data-reject="${e.id}">Reject</button>` :
            `<button class="ghost sm" data-reopen="${e.id}">Reopen</button>`} <button class="ghost sm" data-del="${e.id}">Delete</button></td></tr>`;
      }).join("") || `<tr><td colspan="7" class="mute">No claims.</td></tr>`}</tbody></table></div>`;
  }

  function aAdd() {
    return `<div class="card"><h2>Add an entry</h2><p class="mute small">For committee posts, contributions in lieu, or work logged by the Secretary.</p>
      <form id="addForm"><div class="row">
        <label>Adult<input name="adult_name" list="adultList3" required></label><label>Family<select name="family_name">${st.fams.map(f => `<option>${esc(f.name)}</option>`).join("")}</select></label>
        <label>Date<input name="work_date" type="date" required></label></div>
        <datalist id="adultList3">${st.data.adults.map(a => `<option value="${esc(a.name)}">`).join("")}</datalist>
        <div class="row"><label>Role<select name="role_id">${roleOptions(true)}</select></label><label>Quantity<input name="qty" type="number" min="1" value="1"></label>
        <label>Points override (in lieu / partial year)<input name="points" type="number" min="0" placeholder="leave blank for points list"></label></div>
        <label>Detail<input name="notes"></label><p><button>Add approved entry</button></p></form></div>`;
  }

  function aImport() {
    const p = st.parsed;
    return `<div class="card"><h2>Import TroopWebHost export</h2>
      <p class="mute small">Reports → <i>Event Participation Annual Summary</i> → export as XLS. The file is read in your browser; only Adult rows become points, and Scout rows only count Scouts per family.
      Re-importing a year replaces that year's TroopWebHost lines and keeps approved claims, targets and household moves.</p>
      <p class="small"><b>Choose one or more files</b> – each is recognised automatically:</p>
      <ul class="small"><li><b>Event Participation Annual Summary</b> (XLS) – camping nights and service hours (auto-approved)</li>
        <li><b>Adult Leaders By Position</b> (54040) – posts such as Assistant Scoutmaster, Treasurer, Committee Chair</li>
        <li><b>Export Events To Excel</b> (53104) – event leaders, e.g. who led the food drive</li>
        <li><b>Export Event Participation To Excel</b> (45935) – who attended High Adventure, summer camp, Wood Badge, PTC and other adult training</li>
        <li><b>Adult Involvement</b> (57107) – which adults share a Scout, to join households with different surnames</li></ul>
      ${st.households ? `<h3>Households from TroopWebHost (adults who share a Scout)</h3>
        ${st.households.length ? `<table class="small"><thead><tr><th></th><th>Family name</th><th>Combines</th><th>Adults</th></tr></thead><tbody>
        ${st.households.map((h, i) => `<tr><td><input type="checkbox" data-hh="${i}" ${h.checked ? "checked" : ""}></td><td><input data-hh-name="${i}" value="${esc(h.name)}" style="width:190px"></td>
          <td>${esc(h.families.join(" + "))}${h.note ? `<div class="flag">⚑ ${esc(h.note)}</div>` : ""}</td><td>${esc(h.adults.join(", "))}</td></tr>`).join("")}</tbody></table>
        <p><button id="doHouseholds">Merge ticked households</button> <span class="small mute">Lines and Scout counts move to the new family name, and the merge is remembered on re-import.</span></p>`
        : `<p class="mute">Every household with a shared Scout is already one family.</p>`}` : ""}
      ${st.linkImport ? `<h3>Scouts and their adults (admin-only)</h3>
        <p>${st.linkImport.scouts} Scouts linked to ${st.linkImport.adults} adults on the roster.
        ${st.linkImport.unmatched.length ? `<span class="flag">⚑ ${st.linkImport.unmatched.length} adults with Scouts are not on the roster and were skipped: ${esc(st.linkImport.unmatched.join(", "))}</span>` : ""}</p>
        ${st.linksMsg ? `<p class="flag">${esc(st.linksMsg)}</p>`
          : `<p><button id="doLinks">Save Scout ↔ adult links</button> <span class="small mute">Replaces this year's TroopWebHost links; links added by the committee are kept. Visible only to signed-in committee members, never published.</span></p>`}` : ""}
      <p class="small mute">Positions and event leaders become <b>pending suggestions</b> in the Approval queue for the committee to confirm. Import the annual summary first so leaders can be matched to adults.</p>
      <input type="file" id="xls" accept=".xls,.xlsx,.csv" multiple>
      ${st.roles ? (() => { const r = st.roles.result; const by = {}; r.entries.forEach(e => { by[e.role_id] = (by[e.role_id] || 0) + 1; });
        return `<h3>Leadership & event leads – ${st.year}</h3>
        <p>${r.entries.length} suggestions (${r.entries.reduce((a, e) => a + e.points, 0)} pts) from ${st.roles.files.join(" + ")}.
        ${r.newAdults.length ? `${r.newAdults.length} adults (post-holders and event participants) not in the annual summary will be added to the roster.` : ""}
        ${r.unmatched ? `${r.unmatched} leader names did not match an adult (usually Scouts) and are ignored.` : ""}</p>
        ${r.unmappedPositions.length || r.unmappedTypes.length ? `<p class="flag">Not mapped in config.js (no points): ${esc([...r.unmappedPositions, ...r.unmappedTypes].join(", "))}</p>` : ""}
        <table class="small"><thead><tr><th>Role</th><th class="n">Lines</th></tr></thead><tbody>${Object.entries(by).map(([k, n]) => `<tr><td>${esc(T420.BY_ID[k]?.name || k)}</td><td class="n">${n}</td></tr>`).join("")}</tbody></table>
        ${r.coveredNights && Object.keys(r.coveredNights).length ? `<p class="small">${Object.keys(r.coveredNights).length} adults have week-long or training nights (${Object.values(r.coveredNights).reduce((a, b) => a + b, 0)} nights). These come out of their annual overnight credit, so no night is counted twice.</p>` : ""}
        <button id="doRoles">Add ${r.entries.length} suggestions to the approval queue</button>`; })() : ""}
      ${p ? `<h3>Preview – ${p.year}</h3>
        <p>${p.built.families.length} families · ${p.built.adults.length} adults · ${p.built.entries.length} point lines (${p.built.entries.reduce((s, e) => s + e.points, 0)} pts).
        Years in file: <select id="impYear">${p.built.years.map(y => `<option ${y === p.year ? "selected" : ""}>${y}</option>`).join("")}</select></p>
        <table class="small"><thead><tr><th>Adult</th><th>Family</th><th>Line</th><th class="n">Pts</th></tr></thead><tbody>
        ${p.built.entries.slice(0, 15).map(e => `<tr><td>${esc(e.adult_name)}</td><td>${esc(e.family_name)}</td><td>${esc(e.contribution)}</td><td class="n">${e.points}</td></tr>`).join("")}</tbody></table>
        ${p.built.entries.length > 15 ? `<p class="mute small">…and ${p.built.entries.length - 15} more.</p>` : ""}
        <p class="small">Families are grouped by surname. Move adults in blended or different-surname households on the <b>Adults</b> tab after import.</p>
        <button id="doImport">Import ${p.year}</button>` : ""}</div>`;
  }

  function aFamilies() {
    return `<div class="card"><h2>Families & targets</h2><p class="mute small">Leave override blank to use the rule (${T420.TARGET}; ${T420.FIRST_YEAR_TARGET} in a family's first year). Overrides publish only the number. Points include the adult-registration credit.</p>
      <table class="small"><thead><tr><th>Family</th><th class="n">Scouts</th><th class="n">Reg. adults</th><th>First year</th><th>Target override</th><th class="n">Published target</th><th class="n">Points</th><th>Merge into</th></tr></thead><tbody>
      ${st.fams.map(f => `<tr><td><b>${esc(f.name)}</b></td><td class="n">${f.scouts ?? ""}</td><td class="n">${f.registered_adults}</td>
        <td><input type="checkbox" style="width:auto" data-fam-first="${esc(f.name)}" ${f.first_year ? "checked" : ""}></td>
        <td><input type="number" min="0" style="width:90px" data-fam-t="${esc(f.name)}" value="${f.target_override ?? ""}"></td><td class="n">${f.target}</td><td class="n">${f.total}</td>
        <td><select data-fam-merge="${esc(f.name)}"><option value="">—</option>${st.fams.filter(o => o.name !== f.name).map(o => `<option value="${esc(o.name)}">${esc(o.name)}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>
      <p class="small mute">Merge combines two households (e.g. a Scout listed under "Gurney" and a parent under "Gurney Greene"). Adults, Scouts count and every line move across, and the merge is remembered on TroopWebHost re-import.</p></div>`;
  }

  // FAMILY -> ADULTS -> YOUTH. Youth come from the TroopWebHost sync (twh_sync.py) and the Scout <-> adult links.
  function aAdults() {
    const local = !!(st.linksMsg && st.sessionLinks), blocked = !!st.linksMsg && !local;
    const links = st.links || [], famOf = Object.fromEntries(st.data.adults.map(a => [a.name, a.family_name]));
    // Adults from 57107 who aren't on the points roster: place them with a rostered adult who shares a Scout,
    // else the family whose name contains their surname, else their surname.
    const famNames = st.fams.map(f => f.name), offRoster = [];
    links.filter(l => l.rostered === false).forEach(l => {
      if (offRoster.some(a => a.name === l.adult_name) || st.data.adults.some(a => a.name === l.adult_name)) return;   // once per adult
      const partner = links.find(o => o.scout_name === l.scout_name && famOf[o.adult_name]);
      const sur = l.adult_name.split(" ").pop().toLowerCase();
      famOf[l.adult_name] = partner ? famOf[partner.adult_name] : famNames.find(f => f.toLowerCase().split(/[\s-]+/).includes(sur)) || l.adult_name.split(" ").pop();
      offRoster.push({ name: l.adult_name, family_name: famOf[l.adult_name], offRoster: true });
    });
    const linksOf = {}, scoutsOf = {};
    links.forEach((l, i) => { (linksOf[l.scout_name] = linksOf[l.scout_name] || []).push({ ...l, i }); (scoutsOf[l.adult_name] = scoutsOf[l.adult_name] || []).push(l.scout_name); });
    // A linked Scout not yet synced still shows, under the family of their first linked adult.
    const youth = [...(st.youth || [])];
    Object.keys(linksOf).filter(n => !youth.some(y => y.name === n)).forEach(n => youth.push({ name: n, family_name: famOf[linksOf[n][0].adult_name] || "", active: true, unsynced: true }));
    const show = p => st.showInactive || p.active !== false;
    const hidden = new Set(youth.filter(y => !show(y)).map(y => y.name));
    Object.keys(scoutsOf).forEach(a => (scoutsOf[a] = scoutsOf[a].filter(n => !hidden.has(n))));
    const summary = Object.fromEntries(st.fams.map(f => [f.name, f]));
    const names = [...new Set([...st.fams.map(f => f.name), ...st.data.adults.map(a => a.family_name), ...offRoster.map(a => a.family_name), ...youth.map(y => y.family_name).filter(Boolean)])]
      .sort((a, b) => a.localeCompare(b));
    const open = st.openFams || (st.openFams = new Set());
    const inactive = st.data.adults.filter(a => a.active === false).length + youth.filter(y => y.active === false).length;
    const ls = st.lastSync;
    const yptSel = a => `<select data-ad-ypt="${esc(a.name)}">${[["", "unknown"], ["true", "yes"], ["false", "no"]].map(([v, l]) => `<option value="${v}" ${String(a.ypt_current ?? "") === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    const off = p => p.active === false ? ` <span class="pill rejected">inactive</span>` : "";
    // This year's participation from the TroopWebHost sync: attended, led (adult in charge / event lead), drove, signed up.
    const part = {};
    (st.attendance || []).forEach(a => { const p = part[a.person_name] = part[a.person_name] || { attended: 0, led: 0, drove: 0, planned: 0 };
      a.status === "planned" ? p.planned++ : p.attended++; if ((a.roles || []).includes("leader")) p.led++; if ((a.roles || []).includes("driver")) p.drove++; });
    const partOf = n => { const p = part[n]; if (!p) return `<span class="mute">–</span>`;
      return [p.attended && `${p.attended} attended`, p.led && `<b>${p.led} led</b>`, p.drove && `${p.drove} drove`, p.planned && `${p.planned} signed up`].filter(Boolean).join(" · "); };
    const fam = name => {
      const ad = [...st.data.adults, ...offRoster].filter(a => a.family_name === name && show(a)).sort((a, b) => a.name.localeCompare(b.name));
      const yo = youth.filter(y => y.family_name === name && show(y)).sort((a, b) => a.name.localeCompare(b.name));
      if (!ad.length && !yo.length) return "";
      const f = summary[name], split = yo.some(y => new Set((linksOf[y.name] || []).map(l => famOf[l.adult_name])).size > 1);
      return `<details class="fam" data-famrow="${esc(name)}" ${open.has(name) ? "open" : ""}><summary><b>${esc(name)}</b>
          <span class="small mute">${ad.length} adult${ad.length === 1 ? "" : "s"} · ${yo.length} youth${f ? ` · ${f.total} of ${f.target} pts` : ""}</span>
          ${split ? `<span class="flag">⚑ a Scout's adults are in different households</span>` : ""}</summary>
        <table class="small"><thead><tr><th>Adult</th><th>Household</th><th>Registered</th><th>YPT current</th><th>Youth</th><th>${st.year} activity</th></tr></thead><tbody>
        ${ad.map(a => a.offRoster ? `<tr><td>${esc(a.name)} <span class="pill pending">not on points roster</span></td>
          <td colspan="3" class="small mute">In TroopWebHost Adult Involvement only - import the annual summary or add them to credit points.</td>
          <td>${esc((scoutsOf[a.name] || []).sort().join(", "))}</td><td class="small">${partOf(a.name)}</td></tr>` : `<tr><td>${esc(a.name)}${off(a)}</td>
          <td><input list="famList2" data-ad-fam="${esc(a.name)}" value="${esc(a.family_name)}" style="width:170px"></td>
          <td><input type="checkbox" data-ad-reg="${esc(a.name)}" ${a.registered !== false ? "checked" : ""}></td><td>${yptSel(a)}</td>
          <td>${esc((scoutsOf[a.name] || []).sort().join(", "))}</td><td class="small">${partOf(a.name)}</td></tr>`).join("") || `<tr><td colspan="6" class="mute">No adults on the roster.</td></tr>`}
        </tbody></table>
        ${blocked ? "" : `<table class="small"><thead><tr><th>Youth</th><th>Adults</th></tr></thead><tbody>
        ${yo.map(y => `<tr><td>${esc(y.name)}${off(y)}${y.unsynced && !local ? ` <span class="mute">(not in last sync)</span>` : ""}</td>
          <td>${(linksOf[y.name] || []).map(l => `${esc(l.adult_name)}${famOf[l.adult_name] && famOf[l.adult_name] !== name ? ` <span class="flag">(${esc(famOf[l.adult_name])})</span>` : ""}${l.source === "admin" ? ` <span class="mute">(committee)</span>` : ""}${local ? "" : ` <button class="ghost sm" data-unlink="${l.i}" title="Remove link">×</button>`}`).join("<br>") || `<span class="flag">⚑ no adult linked</span>`}</td></tr>`).join("") || `<tr><td colspan="2" class="mute">No youth.</td></tr>`}
        </tbody></table>`}</details>`;
    };
    return `<div class="card"><h2>Families, adults & youth</h2>
      <p class="mute small">Family → adults → youth. Registration and YPT drive the claim checks; changing an adult's household moves their lines and is remembered on re-import.
        Youth names are committee-only and never published.</p>
      ${blocked ? `<p class="flag">${esc(st.linksMsg)}</p>
          <p class="small">To see each family's youth now, upload TroopWebHost <b>Adult Involvement</b> (57107). It is read in this browser only and
          never saved - closing the tab clears it. <input type="file" id="youthXls" accept=".xls,.xlsx,.csv" style="width:auto"></p>`
        : local ? `<p class="msg ok small">Youth from the uploaded Adult Involvement file - <b>this browser tab only, not saved</b>. Closing the tab clears it.
          <button class="ghost sm" id="clearYouth">Clear now</button></p>`
        : `<p class="small">${ls ? `Last synced from TroopWebHost ${esc(new Date(ls.finished_at).toLocaleString())}${ls.by_email ? ` by ${esc(ls.by_email)}` : ""}
            (${esc(Object.entries(ls.counts || {}).filter(([k]) => ["families", "adults", "youth", "activities"].includes(k)).map(([k, v]) => `${v} ${k}`).join(", "))}).`
            : `Not synced from TroopWebHost yet: run <code>python3 twh_sync.py</code> in troop420-tools.`}</p>`}
      <p class="small"><label style="display:inline"><input type="checkbox" id="showInactive" style="width:auto;margin-right:.3rem" ${st.showInactive ? "checked" : ""}>Show inactive (${inactive})</label>
        · <button class="ghost sm" id="famOpenAll">Expand all</button> <button class="ghost sm" id="famCloseAll">Collapse all</button></p>
      ${names.map(fam).join("")}
      <datalist id="famList2">${st.fams.map(f => `<option value="${esc(f.name)}">`).join("")}</datalist>
      ${st.linksMsg ? "" : `<h3>Link a Scout to an adult</h3><div class="row">
        <label>Scout (first and last name)<input id="lkScout" list="scoutList" placeholder="First Last"></label>
        <label>Adult<select id="lkAdult"><option value="">—</option>${st.data.adults.slice().sort((a, b) => a.name.localeCompare(b.name)).map(a => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join("")}</select></label>
        <label>&nbsp;<button id="addLink">Add link</button></label></div>
      <datalist id="scoutList">${youth.map(y => y.name).sort().map(n => `<option value="${esc(n)}">`).join("")}</datalist>`}</div>`;
  }

  // Activities synced from TroopWebHost (53104 events, 45935 participation, 59976 sign-ups, 62731 drivers). Read-only.
  function aActivities() {
    if (st.linksMsg) return `<div class="card"><h2>Activities</h2><p class="flag">${esc(st.linksMsg)}</p></div>`;
    const by = {};
    (st.attendance || []).forEach(a => (by[a.activity_id] = by[a.activity_id] || []).push(a));
    const types = [...new Set((st.activities || []).map(a => a.type).filter(Boolean))].sort();
    const acts = (st.activities || []).filter(a => !st.actType || a.type === st.actType);
    const names = (xs, role) => esc(xs.filter(x => !role || (x.roles || []).includes(role)).map(x => x.person_name).sort().join(", ") || "none");
    return `<div class="card"><h2>Activities – ${st.year}</h2>
      <p class="mute small">From the TroopWebHost sync: events, who led them (adults in charge), drivers, attendance and sign-ups. Youth names are committee-only.
        Points still come from the Import tab and the approval queue.</p>
      <p class="small"><label style="display:inline">Type <select id="actType" style="width:auto">${["", ...types].map(t => `<option ${st.actType === t ? "selected" : ""} value="${esc(t)}">${esc(t || "All types")}</option>`).join("")}</select></label>
        · ${acts.length} activities</p>
      ${acts.length ? `<table class="small"><thead><tr><th>Date</th><th>Activity</th><th>Type</th><th>Led by</th><th class="n">Adults</th><th class="n">Youth</th><th class="n">Drivers</th><th class="n">Signed up</th></tr></thead><tbody>
      ${acts.map(a => { const at = by[a.id] || [], done = at.filter(x => x.status !== "planned"), ad = done.filter(x => x.is_adult), yo = done.filter(x => !x.is_adult),
          drv = at.filter(x => (x.roles || []).includes("driver")), plan = at.filter(x => x.status === "planned");
        return `<tr><td>${fmtDate(a.date)}${a.end_date && a.end_date !== a.date ? ` – ${fmtDate(a.end_date)}` : ""}</td><td><details><summary>${esc(a.name)}${a.shifts > 1 ? ` <span class="mute">(${a.shifts} shifts)</span>` : ""}</summary>
            <p class="small">${a.location ? `<b>Where:</b> ${esc(a.location)}<br>` : ""}<b>Led by:</b> ${esc((a.leaders || []).join(", ") || "none listed")}<br>
              <b>Adults:</b> ${names(ad)}<br><b>Drivers:</b> ${names(drv)}<br><b>Youth:</b> ${names(yo)}${plan.length ? `<br><b>Signed up:</b> ${names(plan)}` : ""}</p></details></td>
          <td>${esc(a.type || "")}</td><td>${esc((a.leaders || []).join(", "))}</td><td class="n">${ad.length}</td><td class="n">${yo.length}</td><td class="n">${drv.length}</td><td class="n">${plan.length || ""}</td></tr>`; }).join("")}
      </tbody></table>` : `<p class="mute">No activities synced for ${st.year} yet.</p>`}</div>`;
  }

  function aSettings() {
    const s = st.data.settings || {};
    return `<div class="card"><h2>Settings & export</h2><form id="setForm"><div class="row">
      <label>Contribution-in-lieu rate (published)<input name="in_lieu_rate" value="${esc(s.in_lieu_rate || "")}" placeholder="e.g. $10 per point"></label>
      <label>Published through<select name="published_through">${["", "Q1", "Q2", "Q3", "Q4"].map(q => `<option ${s.published_through === q ? "selected" : ""}>${q}</option>`).join("")}</select></label></div>
      <button>Save</button></form>
      <h3>Export</h3><p><button class="ghost" id="csv">Download tracker CSV (${st.year})</button></p>
      ${S.mode === "demo" ? `<h3>Demo data</h3><p><button class="red" id="reset">Reset demo data</button></p>` : ""}</div>`;
  }

  // ---------------- Render + events ----------------
  async function render() {
    const [tab, arg] = (location.hash.slice(1) || "standings").split("/");
    document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.tab === (tab === "family" ? "standings" : tab)));
    const v = $("#view");
    try {
      v.innerHTML = ({ standings: vStandings, family: () => vFamily(decodeURIComponent(arg || "")), claim: vClaim, points: vPoints, rules: vRules, admin: vAdmin }[tab] || vStandings)();
    } catch (e) { v.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
    st.flash = null;
  }
  const refresh = async () => { await load(); await render(); };
  const say = (text, ok = true) => { st.flash = { text, ok }; };

  function csv() {
    const rows = st.fams.flatMap(trackerRows);
    const head = ["Family", "Adult", "Contribution", "Date", "Type", "Points", "Running total", "Target", "Logged by", "Audit"];
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const blob = new Blob([[head.join(","), ...rows.map(r => head.map(h => q(r[h])).join(","))].join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `troop420-volunteer-points-${st.year}.csv` }); a.click();
  }

  function entryFrom(fd, admin) {
    const role = T420.BY_ID[fd.get("role_id")], qty = Math.max(1, parseInt(fd.get("qty") || "1", 10));
    const override = admin && fd.get("points") !== "" && fd.get("points") != null ? parseInt(fd.get("points"), 10) : null;
    const pts = override ?? role.pts * (role.kind === "post" ? 1 : qty);
    return { year: st.year, adult_name: fd.get("adult_name").trim(), family_name: fd.get("family_name").trim(), role_id: role.id,
      contribution: role.kind === "post" || qty === 1 ? role.name : `${role.name} × ${qty}`, band: role.pts, points: pts,
      work_date: fd.get("work_date"), notes: (fd.get("notes") || "").trim() || null };
  }

  document.addEventListener("submit", async ev => {
    ev.preventDefault(); const f = ev.target, fd = new FormData(f);
    try {
      if (f.id === "claimForm") {
        const e = entryFrom(fd, false);
        if (Number(e.work_date.slice(0, 4)) !== st.year) throw new Error(`Date must fall in the ${st.year} Scouting year.`);
        await S.submitClaim({ ...e, submitter_email: fd.get("submitter_email") || null });
        say(`Thanks – your claim (${e.points} pts) is with the committee for verification.`);
      } else if (f.id === "loginForm") {
        await S.login(fd.get("email"), fd.get("password"), fd.get("adult")); st.me = await S.me();
        if (st.me?.notAdmin) say("Signed in, but not on the admin list.", false);
      } else if (f.id === "addForm") {
        const e = entryFrom(fd, true);
        await S.addEntry({ ...e, source: "admin", status: "approved", reviewed_by: st.me.adult_name || st.me.email, reviewed_at: new Date().toISOString() });
        say("Entry added.");
      } else if (f.id === "setForm") {
        await S.saveSettings(st.year, { ...st.data.settings, in_lieu_rate: fd.get("in_lieu_rate"), published_through: fd.get("published_through") }); say("Settings saved.");
      }
    } catch (e) { say(e.message, false); }
    await refresh();
  });

  // Remember which families are expanded so a re-render after an edit keeps them open.
  document.addEventListener("toggle", ev => {
    const n = ev.target.dataset?.famrow;
    if (n == null) return;
    st.openFams = st.openFams || new Set();
    ev.target.open ? st.openFams.add(n) : st.openFams.delete(n);
  }, true);

  document.addEventListener("click", async ev => {
    const t = ev.target.closest("[data-fam],[data-atab],[data-approve],[data-reject],[data-reopen],[data-del],[data-unlink],#logout,#doImport,#doRoles,#bulkTwh,#doHouseholds,#doLinks,#addLink,#famOpenAll,#famCloseAll,#clearYouth,#csv,#reset,[data-prefill]");
    if (!t) return;
    if (t.id === "famOpenAll" || t.id === "famCloseAll") {
      const on = t.id === "famOpenAll";
      st.openFams = new Set(on ? [...document.querySelectorAll("[data-famrow]")].map(d => d.dataset.famrow) : []);
      document.querySelectorAll("[data-famrow]").forEach(d => (d.open = on));
      return;
    }
    const who = () => st.me.adult_name || st.me.email;
    try {
      if (t.dataset.fam) { location.hash = `family/${encodeURIComponent(t.dataset.fam)}`; return; }
      if (t.dataset.prefill) { setTimeout(() => { const i = document.querySelector("[name=family_name]"); if (i) i.value = t.dataset.prefill; }, 50); return; }
      if (t.dataset.atab) st.adminTab = t.dataset.atab;
      else if (t.dataset.approve) { await S.review(+t.dataset.approve, "approved", who()); say("Approved."); }
      else if (t.dataset.reject) { const n = prompt("Reason for the claimant (optional):") ?? ""; await S.review(+t.dataset.reject, "rejected", who(), n); say("Rejected."); }
      else if (t.dataset.reopen) { await S.review(+t.dataset.reopen, "pending", null); say("Reopened."); }
      else if (t.dataset.del) { if (!confirm("Delete this entry permanently?")) return; await S.deleteEntry(+t.dataset.del); say("Deleted."); }
      else if (t.id === "logout") { await S.logout(); st.me = null; st.linkImport = null; st.sessionLinks = null; sessionStorage.removeItem("t420_youth_session"); }
      else if (t.id === "clearYouth") { st.sessionLinks = null; sessionStorage.removeItem("t420_youth_session"); }
      else if (t.id === "doLinks") {
        const r = st.linkImport;
        if (!confirm(`Save ${r.links.length} Scout ↔ adult links for ${st.year}? They replace this year's TroopWebHost links.`)) return;
        await S.replaceScoutLinks(st.year, r.links);
        st.linkImport = null; st.adminTab = "adults";
        say(`Saved links for ${r.scouts} Scouts and ${r.adults} adults.`);
      }
      else if (t.id === "addLink") {
        const scout = ($("#lkScout")?.value || "").trim().replace(/\s+/g, " "), adult = $("#lkAdult")?.value || "";
        if (!scout || !adult) return say("Enter the Scout's name and pick an adult.", false);
        await S.addScoutLink(st.year, scout, adult); say(`Linked ${scout} to ${adult}.`);
      }
      else if (t.dataset.unlink) {
        const l = st.links[+t.dataset.unlink];
        if (!l || !confirm(`Remove the link between ${l.scout_name} and ${l.adult_name}?`)) return;
        await S.removeScoutLink(st.year, l.scout_name, l.adult_name); say("Link removed.");
      }
      else if (t.id === "csv") { csv(); return; }
      else if (t.id === "reset") { if (!confirm("Reset all demo data in this browser?")) return; await S.reset(); }
      else if (t.id === "doRoles") {
        const r = st.roles.result, n = await S.importRoles(st.year, r);
        let adjusted = 0;
        if (r.coveredNights && Object.keys(r.coveredNights).length) {
          // Week-long events / training are credited at their own rate: take their nights out of the
          // annual-summary overnight line so no night is counted twice. Remembered for annual re-imports.
          const ov = { ...(st.data.settings.familyOverrides || {}), __coveredNights: r.coveredNights };
          await S.saveSettings(st.year, { ...st.data.settings, familyOverrides: ov });
          for (const e of st.data.entries.filter(x => x.source === "twh" && !x.notes && x.role_id === "overnight" && r.coveredNights[x.adult_name])) {
            const all = parseFloat((e.contribution.match(/\((\d+(?:\.\d+)?) camping nights/) || [])[1]);
            if (!all) continue;
            const covered = Math.min(all, r.coveredNights[e.adult_name]);
            const trips = Math.floor((all - covered) / cfg.twh.campingNightsPerTrip);
            if (trips > 0 && 25 * trips === Number(e.points)) continue;   // already adjusted
            if (trips <= 0) await S.deleteEntry(e.id);
            else await S.updateEntry(e.id, { points: 25 * trips,
              contribution: `Overnight adult - ${trips} trip${trips > 1 ? "s" : ""} (${all} camping nights in TroopWebHost; ${covered} credited as week-long events/training)` });
            adjusted++;
          }
        }
        st.roles = null; st.adminTab = "queue";
        say(`${n} new TroopWebHost suggestions added to the approval queue.${adjusted ? ` ${adjusted} overnight lines adjusted so week-long nights are not counted twice.` : ""}`);
      }
      else if (t.id === "doHouseholds") {
        const picks = st.households.map((h, i) => ({ ...h, name: (document.querySelector(`[data-hh-name="${i}"]`)?.value || h.name).trim(),
          on: document.querySelector(`[data-hh="${i}"]`)?.checked })).filter(h => h.on && h.name);
        if (!picks.length || !confirm(`Merge ${picks.length} households?`)) return;
        const ov = { ...(st.data.settings.familyOverrides || {}) }, alias = { ...(ov.__familyAlias || {}) };
        for (const h of picks) for (const f of h.families) {
          if (f === h.name) continue;
          await S.mergeFamily(st.year, f, h.name);
          Object.keys(alias).forEach(k => { if (alias[k] === f) alias[k] = h.name; });
          alias[f] = h.name;
        }
        ov.__familyAlias = alias; await S.saveSettings(st.year, { ...st.data.settings, familyOverrides: ov });
        st.households = null; st.adminTab = "families";
        say(`Merged ${picks.length} households: ${picks.map(h => h.name).join(", ")}.`);
      }
      else if (t.id === "bulkTwh") {
        const ctx = { adults: st.data.adults, entries: st.data.entries };
        const ids = st.data.entries.filter(e => e.status === "pending" && e.source === "twh" && !T420.flags(e, ctx).length).map(e => e.id);
        if (!confirm(`Approve ${ids.length} TroopWebHost suggestions?`)) return;
        await S.reviewMany(ids, "approved", who());
        say(`Approved ${ids.length} suggestions.`);
      }
      else if (t.id === "doImport") {
        const p = st.parsed; await S.importYear(p.built);
        const sd = (await S.yearData(p.year, true)).settings;
        await S.saveSettings(p.year, { ...sd, familyOverrides: { ...(sd.familyOverrides || {}), __annualAdults: p.built.adults.map(a => a.name) } });
        st.parsed = null; st.year = p.year; await fillYears();
        say(`Imported ${p.year}: ${p.built.adults.length} adults, ${p.built.entries.length} TroopWebHost lines.`);
      }
    } catch (e) { say(e.message, false); }
    await refresh();
  });

  document.addEventListener("change", async ev => {
    const t = ev.target, d = t.dataset;
    try {
      if (t.id === "year") { st.year = +t.value; return refresh(); }
      if (t.id === "showInactive") { st.showInactive = t.checked; return render(); }
      if (t.id === "actType") { st.actType = t.value; return render(); }
      if (t.id === "youthXls" && t.files.length) {
        const k = T420Ingest.sniff(await t.files[0].arrayBuffer());
        if (k?.kind !== "involvement") { say("That isn't the Adult Involvement (57107) export.", false); return render(); }
        const r = T420Ingest.scoutLinks(k.rows, st.data.adults);
        st.sessionLinks = [...r.links, ...r.extra].map(l => ({ year: st.year, ...l, source: "twh" }));
        // sessionStorage: survives a reload, cleared when the tab is closed. Never sent to the database.
        sessionStorage.setItem("t420_youth_session", JSON.stringify(st.sessionLinks));
        say(`Showing ${r.scouts} youth - this browser tab only, not saved.${r.unmatched.length ? ` ${r.unmatched.length} adults with Scouts aren't on the points roster; they're shown under their family, marked.` : ""}`);
        return refresh();
      }
      if (t.id === "xls" && t.files.length) {
        let annual = null, positions = null, events = null, participation = null; const names = [], unknown = [];
        for (const f of t.files) {
          const buf = await f.arrayBuffer(), k = T420Ingest.sniff(buf);
          if (!k) unknown.push(f.name);
          else if (k.kind === "annual") annual = buf;
          else if (k.kind === "positions") { positions = k.rows; names.push("positions"); }
          else if (k.kind === "events") { events = k.rows; names.push("event leaders"); }
          else if (k.kind === "participation") { participation = k.rows; names.push("event participation"); }
          else if (k.kind === "involvement") { st.households = T420Ingest.households(k.rows, st.data.adults); st.linkImport = T420Ingest.scoutLinks(k.rows, st.data.adults); }
        }
        if (!annual && !positions && !events && !participation && st.households) return render();
        if (unknown.length) say(`Not a recognised TroopWebHost export: ${unknown.join(", ")}`, false);
        st.roles = positions || events || participation ? { files: names, result: T420Ingest.buildRoles(positions, events, { year: st.year, roster: st.data.adults, cfg, alias: (st.data.settings.familyOverrides || {}).__familyAlias,
            annualAdults: (st.data.settings.familyOverrides || {}).__annualAdults
              || [...new Set(st.data.entries.filter(e => e.source === "twh" && !e.notes).map(e => e.adult_name))] }, participation) } : null;
        if (!annual) { st.parsed = null; return render(); }
        const people = T420Ingest.parseWorkbook(annual);
        const years = [...new Set(people.map(p => p.year))].sort((a, b) => b - a);
        const year = years.includes(st.year) ? st.year : years[0];
        st.parsed = { people, year, built: T420Ingest.buildYear(people, year, cfg.twh, (await S.yearData(year, true)).settings.familyOverrides || {}) };
        return render();
      }
      if (t.id === "impYear") {
        const y = +t.value; st.parsed.year = y;
        st.parsed.built = T420Ingest.buildYear(st.parsed.people, y, cfg.twh, (await S.yearData(y, true)).settings.familyOverrides || {});
        return render();
      }
      if (d.famT !== undefined) { await S.updateFamily(st.year, d.famT, { target_override: t.value === "" ? null : +t.value }); say("Target saved."); }
      else if (d.famMerge !== undefined && t.value) {
        const from = d.famMerge, to = t.value;
        if (!confirm(`Merge the ${from} family into ${to}? All adults, Scouts and lines move to ${to}.`)) { t.value = ""; return; }
        await S.mergeFamily(st.year, from, to);
        const ov = { ...(st.data.settings.familyOverrides || {}) };
        const alias = { ...(ov.__familyAlias || {}) };
        Object.keys(alias).forEach(k => { if (alias[k] === from) alias[k] = to; });   // keep chains flat
        alias[from] = to; ov.__familyAlias = alias;
        await S.saveSettings(st.year, { ...st.data.settings, familyOverrides: ov });
        say(`Merged ${from} into ${to}.`);
      }
      else if (d.famFirst !== undefined) { await S.updateFamily(st.year, d.famFirst, { first_year: t.checked }); say("Saved."); }
      else if (d.adReg !== undefined) { await S.updateAdult(st.year, d.adReg, { registered: t.checked }); say("Saved."); }
      else if (d.adYpt !== undefined) { await S.updateAdult(st.year, d.adYpt, { ypt_current: t.value === "" ? null : t.value === "true" }); say("Saved."); }
      else if (d.adFam !== undefined) {
        const fam = t.value.trim(); if (!fam) return;
        await S.reassign(st.year, d.adFam, fam);
        await S.saveSettings(st.year, { ...st.data.settings, familyOverrides: { ...(st.data.settings.familyOverrides || {}), [d.adFam]: fam } });
        say(`${d.adFam} moved to ${fam}.`);
      } else return;
    } catch (e) { say(e.message, false); }
    await refresh();
  });

  async function fillYears() {
    const ys = await S.years(); if (!ys.includes(st.year)) ys.unshift(st.year);
    $("#year").innerHTML = ys.map(y => `<option ${y === st.year ? "selected" : ""}>${y}</option>`).join("");
  }

  (async function boot() {
    await S.init();
    if (S.mode === "demo") $("#modeBanner").innerHTML = `<div class="banner demo"><b>Demo mode${cfg.TEST_MODE ? " · test mode (no login)" : ""}.</b> Sample families, and claims are stored only in this browser. Connect Supabase in <code>config.js</code> to make claims and approvals shared.</div>`;
    if (cfg.TEST_MODE && S.mode === "live") $("#modeBanner").innerHTML = `<div class="banner test"><b>Test mode.</b> Shared Supabase data, but the Committee console has no login. Anyone with this link can approve or delete. Not for real use yet.</div>`;
    st.me = await S.me(); await fillYears(); await refresh();
    window.addEventListener("hashchange", render);
  })();
})();
