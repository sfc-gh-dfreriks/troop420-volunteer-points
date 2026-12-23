// Storage layer: DEMO (localStorage, this browser only) or SUPABASE (shared, real admin login).
(function () {
  const cfg = window.T420_CONFIG;
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  // ---------------- DEMO ----------------
  const KEY = "t420_demo_v3";   // v3: 2026 points list (target 200, new roles); v2 added youth and activities
  const load = () => JSON.parse(localStorage.getItem(KEY) || "null");
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));

  function seed() {
    // Fictional families so the public site renders before a real import.
    const y = cfg.defaultYear, d = (m, day) => `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const fam = [["Rainwater", 2, 2], ["Okafor", 1, 1], ["Lindqvist", 2, 2], ["Marchetti", 1, 2], ["Halvorsen", 3, 2], ["Nakamura", 1, 1]];
    const adults = [["Hannah Rainwater", "Rainwater"], ["Sam Rainwater", "Rainwater"], ["Grace Okafor", "Okafor"],
      ["Erik Lindqvist", "Lindqvist"], ["Maja Lindqvist", "Lindqvist"], ["Paolo Marchetti", "Marchetti"], ["Lucia Marchetti", "Marchetti"],
      ["Anders Halvorsen", "Halvorsen"], ["Ingrid Halvorsen", "Halvorsen"], ["Kenji Nakamura", "Nakamura"]];
    let id = 1;
    const E = (adult, fam, role, date, extra = {}) => {
      const r = T420.BY_ID[role];
      return { id: id++, year: y, adult_name: adult, family_name: fam, role_id: role, contribution: r.name, band: r.pts, points: r.pts,
        work_date: date, source: "admin", status: "approved", reviewed_by: "Demo", ...extra };
    };
    const entries = [
      E("Hannah Rainwater", "Rainwater", "treasurer", d(1, 15)), E("Hannah Rainwater", "Rainwater", "first_aid", d(2, 3)),
      E("Sam Rainwater", "Rainwater", "board_of_review", d(3, 12)), E("Sam Rainwater", "Rainwater", "board_of_review", d(5, 14)),
      E("Grace Okafor", "Okafor", "board_of_review", d(3, 12)), E("Grace Okafor", "Okafor", "service_volunteer", d(4, 20)),
      E("Grace Okafor", "Okafor", "grubmaster", d(6, 6)), E("Grace Okafor", "Okafor", "coh_coord", d(6, 1)), E("Grace Okafor", "Okafor", "fundraiser_shift", d(9, 1)),
      E("Erik Lindqvist", "Lindqvist", "overnight", d(2, 21)), E("Erik Lindqvist", "Lindqvist", "overnight", d(4, 11)), E("Maja Lindqvist", "Lindqvist", "overnight", d(9, 19)),
      E("Erik Lindqvist", "Lindqvist", "trailer_tow", d(4, 11)), E("Maja Lindqvist", "Lindqvist", "grubmaster", d(9, 19)),
      E("Paolo Marchetti", "Marchetti", "communications", d(1, 10)), E("Lucia Marchetti", "Marchetti", "medical_forms", d(1, 10)),
      ...[1, 2, 3, 4, 5, 6, 7].map(m => E("Lucia Marchetti", "Marchetti", "committee_meeting", d(m, 8))),
      E("Anders Halvorsen", "Halvorsen", "committee_chair", d(1, 5)), E("Ingrid Halvorsen", "Halvorsen", "summer_camp_week", d(7, 12)),
      E("Ingrid Halvorsen", "Halvorsen", "wood_badge", d(8, 30)), E("Kenji Nakamura", "Nakamura", "mb_counselling", d(5, 2)),
      E("Kenji Nakamura", "Nakamura", "overnight", d(9, 26), { status: "pending", source: "claim", reviewed_by: null, notes: "Fall campout - not in TroopWebHost" }),
      E("Sam Rainwater", "Rainwater", "driver_other", d(9, 26), { status: "pending", source: "claim", reviewed_by: null, notes: "Drove 3 Scouts to Camp Wente" })
    ];
    // Fictional Scouts and activities, as twh_sync.py would write them (committee-only in live mode).
    const youth = [["Alex Rainwater", "Rainwater"], ["Jo Rainwater", "Rainwater"], ["Tomi Okafor", "Okafor"], ["Nils Lindqvist", "Lindqvist"],
      ["Freya Lindqvist", "Lindqvist"], ["Marco Marchetti", "Marchetti"], ["Leif Halvorsen", "Halvorsen"], ["Sigrid Halvorsen", "Halvorsen"],
      ["Bjorn Halvorsen", "Halvorsen"], ["Ren Nakamura", "Nakamura"]];
    const links = [["Alex Rainwater", "Hannah Rainwater"], ["Alex Rainwater", "Sam Rainwater"], ["Jo Rainwater", "Hannah Rainwater"],
      ["Tomi Okafor", "Grace Okafor"], ["Nils Lindqvist", "Erik Lindqvist"], ["Nils Lindqvist", "Maja Lindqvist"], ["Freya Lindqvist", "Maja Lindqvist"],
      ["Marco Marchetti", "Lucia Marchetti"], ["Leif Halvorsen", "Anders Halvorsen"], ["Sigrid Halvorsen", "Ingrid Halvorsen"],
      ["Bjorn Halvorsen", "Ingrid Halvorsen"], ["Ren Nakamura", "Kenji Nakamura"]];
    const act = (m, day, name, type, leaders) => ({ id: `${d(m, day)}|${name}`, year: y, date: d(m, day), name, type, leaders });
    const activities = [act(4, 11, "Spring Campout", "Campout", ["Erik Lindqvist"]), act(4, 20, "Food Drive", "Community Service", ["Grace Okafor"]),
      act(9, 19, "Fall Campout", "Campout", ["Maja Lindqvist"])];
    const at = (a, person_name, is_adult, nights = 0, hours = 0) => ({ activity_id: activities[a].id, person_name, is_adult, nights, hours });
    const attendance = [at(0, "Erik Lindqvist", true, 2), at(0, "Nils Lindqvist", false, 2), at(0, "Alex Rainwater", false, 2),
      at(1, "Grace Okafor", true, 0, 3), at(1, "Tomi Okafor", false, 0, 3), at(1, "Jo Rainwater", false, 0, 2),
      at(2, "Maja Lindqvist", true, 2), at(2, "Freya Lindqvist", false, 2), at(2, "Ren Nakamura", false, 2)];
    // Roles as twh_sync.py writes them: event leaders are adults in charge; one driver; one future sign-up.
    attendance.forEach(x => { x.status = "attended"; x.roles = activities.find(a => a.id === x.activity_id).leaders.includes(x.person_name) ? ["leader"] : []; });
    attendance.push({ ...at(0, "Hannah Rainwater", true), status: "attended", roles: ["driver"] });
    return {
      families: fam.map(([name, scouts]) => ({ year: y, name, scouts, target_override: null, join_quarter: null, first_year: name === "Nakamura" })),
      adults: adults.map(([name, family_name]) => ({ year: y, name, family_name, registered: true, ypt_current: true, active: true })),
      youth: youth.map(([name, family_name]) => ({ year: y, name, family_name, active: true })),
      scout_links: links.map(([scout_name, adult_name]) => ({ year: y, scout_name, adult_name, source: "twh" })),
      activities, attendance, sync_runs: [{ id: 1, finished_at: new Date().toISOString(), status: "ok", by_email: "demo@local",
        counts: { families: fam.length, adults: adults.length, youth: youth.length, activities: activities.length, attendance: attendance.length } }],
      entries, settings: { [y]: { in_lieu_rate: "", published_through: "Q3", familyOverrides: {} } }, nextId: id
    };
  }

  const demo = {
    mode: "demo",
    db() { let db = load(); if (!db) { db = seed(); save(db); } return db; },
    async init() { this.db(); },
    async me() { return sessionStorage.getItem("t420_admin") ? { email: "demo@local", adult_name: sessionStorage.getItem("t420_admin_name") || "", is_chair: false } : null; },
    async login(_email, pass, adultName) {
      if (!cfg.TEST_MODE && pass !== cfg.DEMO_ADMIN_PASSPHRASE) throw new Error("Wrong passphrase");
      sessionStorage.setItem("t420_admin", "1"); sessionStorage.setItem("t420_admin_name", adultName || "");
    },
    async logout() { sessionStorage.removeItem("t420_admin"); sessionStorage.removeItem("t420_admin_name"); },
    async years() { const db = this.db(); return [...new Set([cfg.defaultYear, ...db.families.map(f => f.year)])].sort((a, b) => b - a); },
    async yearData(year, admin) {
      const db = this.db();
      return {
        families: db.families.filter(f => f.year === year), adults: db.adults.filter(a => a.year === year),
        entries: db.entries.filter(e => e.year === year && (admin || e.status === "approved")),
        settings: db.settings[year] || { familyOverrides: {} }
      };
    },
    async submitClaim(e) { const db = this.db(); db.entries.push({ ...e, id: db.nextId++, status: "pending", source: "claim", created_at: new Date().toISOString() }); save(db); },
    async addEntry(e) { const db = this.db(); db.entries.push({ ...e, id: db.nextId++, created_at: new Date().toISOString() }); save(db); },
    async review(id, status, reviewer, note) {
      const db = this.db(); const e = db.entries.find(x => x.id === id);
      Object.assign(e, { status, reviewed_by: reviewer, reviewed_at: new Date().toISOString(), review_note: note || null }); save(db);
    },
    async deleteEntry(id) { const db = this.db(); db.entries = db.entries.filter(e => e.id !== id); save(db); },
    async reviewMany(ids, status, reviewer) {
      const db = this.db(), set = new Set(ids), at = new Date().toISOString();
      db.entries.filter(e => set.has(e.id)).forEach(e => Object.assign(e, { status, reviewed_by: reviewer, reviewed_at: at, review_note: null })); save(db);
    },
    async updateEntry(id, patch) { const db = this.db(); Object.assign(db.entries.find(e => e.id === id), patch); save(db); },
    async updateFamily(year, name, patch) { const db = this.db(); Object.assign(db.families.find(f => f.year === year && f.name === name), patch); save(db); },
    async updateAdult(year, name, patch) { const db = this.db(); Object.assign(db.adults.find(a => a.year === year && a.name === name), patch); save(db); },
    async reassign(year, adult, fam) {
      const db = this.db();
      if (!db.families.some(f => f.year === year && f.name === fam)) db.families.push({ year, name: fam, scouts: 0, target_override: null, join_quarter: null, first_year: false });
      db.adults.filter(a => a.year === year && a.name === adult).forEach(a => (a.family_name = fam));
      db.entries.filter(e => e.year === year && e.adult_name === adult).forEach(e => (e.family_name = fam));
      save(db);
    },
    async mergeFamily(year, from, to) {
      const db = this.db(), src = db.families.find(f => f.year === year && f.name === from);
      let dst = db.families.find(f => f.year === year && f.name === to);
      if (!dst) { dst = { year, name: to, scouts: 0, target_override: null, join_quarter: null, first_year: false }; db.families.push(dst); }
      dst.scouts = (dst.scouts || 0) + (src?.scouts || 0);
      db.adults.filter(a => a.year === year && a.family_name === from).forEach(a => (a.family_name = to));
      db.entries.filter(e => e.year === year && e.family_name === from).forEach(e => (e.family_name = to));
      db.families = db.families.filter(f => !(f.year === year && f.name === from)); save(db);
    },
    async saveSettings(year, s) { const db = this.db(); db.settings[year] = { ...(db.settings[year] || {}), ...s }; save(db); },
    async importYear(b) {
      const db = this.db(), y = b.year;
      const oldF = Object.fromEntries(db.families.filter(f => f.year === y).map(f => [f.name, f]));
      const oldA = Object.fromEntries(db.adults.filter(a => a.year === y).map(a => [a.name, a]));
      const incoming = new Set(b.families.map(f => f.name));
      const keep = f => f.year !== y || (!incoming.has(f.name) && db.entries.some(e => e.year === y && e.family_name === f.name && e.source !== "twh"));
      db.families = db.families.filter(keep).concat(b.families.map(f => ({
        year: y, name: f.name, scouts: f.scouts, target_override: oldF[f.name]?.target_override ?? null, join_quarter: oldF[f.name]?.join_quarter ?? null, first_year: oldF[f.name]?.first_year ?? false })));
      db.adults = db.adults.filter(a => a.year !== y).concat(b.adults.map(a => ({
        ...a, registered: oldA[a.name]?.registered ?? true, ypt_current: oldA[a.name]?.ypt_current ?? null })));
      db.entries = db.entries.filter(e => !(e.year === y && e.source === "twh" && !e.notes)).concat(b.entries.map(e => ({ ...e, id: db.nextId++ })));
      save(db);
    },
    async importRoles(year, r) {
      const db = this.db();
      for (const a of r.newAdults) {
        if (!db.adults.some(x => x.year === year && x.name === a.name)) db.adults.push({ ...a, ypt_current: null });
        if (!db.families.some(f => f.year === year && f.name === a.family_name)) db.families.push({ year, name: a.family_name, scouts: 0, target_override: null, join_quarter: null, first_year: false });
      }
      const have = new Set(db.entries.filter(e => e.year === year && e.notes).map(e => e.notes));
      const fresh = r.entries.filter(e => !have.has(e.notes));
      fresh.forEach(e => db.entries.push({ ...e, id: db.nextId++, created_at: new Date().toISOString() }));
      save(db); return fresh.length;
    },
    // Scout <-> adult links (youth names): committee console only, never on the public pages.
    linksBlocked() { return null; },
    // TroopWebHost sync data (written by troop420-tools/twh_sync.py in live mode).
    async youth(year) { return (this.db().youth || []).filter(x => x.year === year); },
    async activities(year) { return (this.db().activities || []).filter(x => x.year === year).sort((a, b) => b.date.localeCompare(a.date)); },
    async attendance(year) { const ids = new Set((await this.activities(year)).map(a => a.id)); return (this.db().attendance || []).filter(x => ids.has(x.activity_id)); },
    async lastSync() { const r = this.db().sync_runs || []; return r[r.length - 1] || null; },
    async scoutLinks(year) { return (this.db().scout_links || []).filter(l => l.year === year); },
    async replaceScoutLinks(year, links) {
      const db = this.db();
      db.scout_links = (db.scout_links || []).filter(l => !(l.year === year && l.source === "twh"))
        .concat(links.map(l => ({ year, scout_name: l.scout_name, adult_name: l.adult_name, source: "twh" })));
      save(db);
    },
    async addScoutLink(year, scout_name, adult_name) {
      const db = this.db(); db.scout_links = db.scout_links || [];
      if (!db.scout_links.some(l => l.year === year && l.scout_name === scout_name && l.adult_name === adult_name))
        db.scout_links.push({ year, scout_name, adult_name, source: "admin" });
      save(db);
    },
    async removeScoutLink(year, scout_name, adult_name) {
      const db = this.db();
      db.scout_links = (db.scout_links || []).filter(l => !(l.year === year && l.scout_name === scout_name && l.adult_name === adult_name)); save(db);
    },
    async reset() { localStorage.removeItem(KEY); }
  };

  // ---------------- SUPABASE ----------------
  let sb;
  const chk = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const testMe = () => sessionStorage.getItem("t420_test_admin") != null
    ? { email: "test-mode", adult_name: sessionStorage.getItem("t420_test_admin"), is_chair: false, test: true } : null;
  const supa = {
    mode: "live",
    async init() { sb = window.supabase.createClient(cfg.SUPABASE_URL.trim().replace(/\/(rest\/v1\/?)?$/, ""), cfg.SUPABASE_ANON_KEY.trim()); },
    async me() {
      if (cfg.TEST_MODE) return testMe();
      const { data } = await sb.auth.getSession(); const email = data.session?.user?.email;
      if (!email) return null;
      const rows = chk(await sb.from("admins").select("*").eq("email", email));
      if (!rows[0]) return { email, notAdmin: true };
      // Shared committee login: everyone signs in as one account, so "who am I" is the name typed at sign-in.
      const shared = cfg.COMMITTEE_EMAIL && email.toLowerCase() === cfg.COMMITTEE_EMAIL.toLowerCase();
      return { email, adult_name: shared ? sessionStorage.getItem("t420_admin_name") || "" : rows[0].adult_name, is_chair: shared ? false : rows[0].is_chair, shared };
    },
    async login(email, password, adultName) {
      if (cfg.TEST_MODE) { sessionStorage.setItem("t420_test_admin", adultName || ""); return; }
      chk(await sb.auth.signInWithPassword({ email: email || cfg.COMMITTEE_EMAIL, password }));
      sessionStorage.setItem("t420_admin_name", (adultName || "").trim());
    },
    async logout() { sessionStorage.removeItem("t420_test_admin"); sessionStorage.removeItem("t420_admin_name"); if (!cfg.TEST_MODE) await sb.auth.signOut(); },
    async years() { const r = chk(await sb.from("families").select("year")); return [...new Set([cfg.defaultYear, ...r.map(x => x.year)])].sort((a, b) => b - a); },
    async yearData(year, admin) {
      const [families, adults, entries, settings] = await Promise.all([
        sb.from("families").select("*").eq("year", year).then(chk),
        sb.from("adults").select("*").eq("year", year).then(chk),
        (admin ? sb.from("entries").select("*") : sb.from("public_entries").select("*")).eq("year", year).then(chk),
        sb.from("settings").select("*").eq("year", year).then(chk)
      ]);
      const s = settings[0] || {};
      return { families, adults, entries, settings: { in_lieu_rate: s.in_lieu_rate, published_through: s.published_through, familyOverrides: s.family_overrides || {} } };
    },
    async submitClaim(e) { chk(await sb.from("entries").insert({ ...e, status: "pending", source: "claim" })); },
    async addEntry(e) { chk(await sb.from("entries").insert(e)); },
    async review(id, status, reviewer, note) {
      chk(await sb.from("entries").update({ status, reviewed_by: reviewer, reviewed_at: new Date().toISOString(), review_note: note || null }).eq("id", id));
    },
    async deleteEntry(id) { chk(await sb.from("entries").delete().eq("id", id)); },
    async updateEntry(id, patch) { chk(await sb.from("entries").update(patch).eq("id", id)); },
    async reviewMany(ids, status, reviewer) {
      for (let i = 0; i < ids.length; i += 200)   // one request per 200 rows
        chk(await sb.from("entries").update({ status, reviewed_by: reviewer, reviewed_at: new Date().toISOString(), review_note: null }).in("id", ids.slice(i, i + 200)));
    },
    async updateFamily(year, name, patch) { chk(await sb.from("families").update(patch).eq("year", year).eq("name", name)); },
    async updateAdult(year, name, patch) { chk(await sb.from("adults").update(patch).eq("year", year).eq("name", name)); },
    async reassign(year, adult, fam) {
      chk(await sb.from("families").upsert({ year, name: fam }, { onConflict: "year,name", ignoreDuplicates: true }));
      chk(await sb.from("adults").update({ family_name: fam }).eq("year", year).eq("name", adult));
      chk(await sb.from("entries").update({ family_name: fam }).eq("year", year).eq("adult_name", adult));
    },
    async mergeFamily(year, from, to) {
      const fams = chk(await sb.from("families").select("*").eq("year", year).in("name", [from, to]));
      const src = fams.find(f => f.name === from), dst = fams.find(f => f.name === to);
      if (dst) chk(await sb.from("families").update({ scouts: (dst.scouts || 0) + (src?.scouts || 0) }).eq("year", year).eq("name", to));
      else chk(await sb.from("families").insert({ year, name: to, scouts: src?.scouts || 0 }));
      chk(await sb.from("adults").update({ family_name: to }).eq("year", year).eq("family_name", from));
      chk(await sb.from("entries").update({ family_name: to }).eq("year", year).eq("family_name", from));
      chk(await sb.from("families").delete().eq("year", year).eq("name", from));
    },
    async saveSettings(year, s) {
      chk(await sb.from("settings").upsert({ year, in_lieu_rate: s.in_lieu_rate, published_through: s.published_through, family_overrides: s.familyOverrides }));
    },
    async importYear(b) {
      const y = b.year;
      const entries = b.entries;
      chk(await sb.from("families").upsert(b.families.map(f => ({ year: y, name: f.name, scouts: f.scouts })), { onConflict: "year,name" }));
      chk(await sb.from("adults").upsert(b.adults.map(a => ({ year: y, name: a.name, family_name: a.family_name })), { onConflict: "year,name" }));
      chk(await sb.from("entries").delete().eq("year", y).eq("source", "twh").is("notes", null));
      if (entries.length) chk(await sb.from("entries").insert(entries));
    },
    async importRoles(year, r) {
      if (r.newAdults.length) {
        chk(await sb.from("families").upsert([...new Set(r.newAdults.map(a => a.family_name))].map(name => ({ year, name })), { onConflict: "year,name", ignoreDuplicates: true }));
        chk(await sb.from("adults").upsert(r.newAdults, { onConflict: "year,name", ignoreDuplicates: true }));
      }
      const have = new Set(chk(await sb.from("entries").select("notes").eq("year", year).like("notes", "twh:%")).map(x => x.notes));
      const fresh = r.entries.filter(e => !have.has(e.notes));
      if (fresh.length) chk(await sb.from("entries").insert(fresh));
      return fresh.length;
    },
    // Scout <-> adult links (youth names): admin-only table, unreachable in test mode by design.
    linksBlocked() { return cfg.TEST_MODE ? "Youth, Scout links and activities need a real committee login - they are not available in test mode." : null; },
    async scoutLinks(year) {
      if (this.linksBlocked()) return [];
      return chk(await sb.from("scout_links").select("*").eq("year", year));
    },
    // TroopWebHost sync data: admin-only tables, read here, written by twh_sync.py.
    async youth(year) { return this.linksBlocked() ? [] : chk(await sb.from("youth").select("*").eq("year", year)); },
    async activities(year) { return this.linksBlocked() ? [] : chk(await sb.from("activities").select("*").eq("year", year).order("date", { ascending: false })); },
    async attendance(year) {
      if (this.linksBlocked()) return [];
      return chk(await sb.from("attendance").select("*, activities!inner(year)").eq("activities.year", year)).map(({ activities, ...a }) => a);
    },
    async lastSync() {
      if (this.linksBlocked()) return null;
      return chk(await sb.from("sync_runs").select("*").order("finished_at", { ascending: false }).limit(1))[0] || null;
    },
    async replaceScoutLinks(year, links) {
      if (this.linksBlocked()) throw new Error(this.linksBlocked());
      chk(await sb.from("scout_links").delete().eq("year", year).eq("source", "twh"));
      const rows = links.map(l => ({ year, scout_name: l.scout_name, adult_name: l.adult_name, source: "twh" }));
      // a committee-added link may already cover a pair; keep it and skip the duplicate
      if (rows.length) chk(await sb.from("scout_links").upsert(rows, { onConflict: "year,scout_name,adult_name", ignoreDuplicates: true }));
    },
    async addScoutLink(year, scout_name, adult_name) {
      if (this.linksBlocked()) throw new Error(this.linksBlocked());
      chk(await sb.from("scout_links").upsert({ year, scout_name, adult_name, source: "admin" }, { onConflict: "year,scout_name,adult_name", ignoreDuplicates: true }));
    },
    async removeScoutLink(year, scout_name, adult_name) {
      if (this.linksBlocked()) throw new Error(this.linksBlocked());
      chk(await sb.from("scout_links").delete().eq("year", year).eq("scout_name", scout_name).eq("adult_name", adult_name));
    }
  };

  window.T420Store = live ? supa : demo;
})();
