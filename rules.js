// Troop 420 Adult Volunteer Points System - rules engine.
// Source of truth: the "Troop 420 Points & Routes" sheet (Roles & Events Points + 4 Routes to 200), 2026.
(function () {
  // kind: post = year-long post (claimed once), each = per occurrence. reg: registered adult required.
  // covers: per-event roles that are part of the post (no double counting). holder / open: from the sheet.
  // retired: no longer on the points list - kept so older lines still show their name; not claimable.
  const R = (id, group, name, pts, kind, extra = {}) => ({ id, group, name, pts, kind, ...extra });
  const CATALOG = [
    R("committee_chair", "Executive roles", "Committee Chair", 200, "post", { chair: true, holder: "Judy C.", covers: ["committee_meeting"],
      desc: "Leads the troop committee and keeps the troop within Scouting America policy, safety guidelines and the charter agreement. Recruits and approves adult leaders, runs the monthly committee meeting, owns the annual plan, and signs off the volunteer points register (a second member verifies the Chair's own entry)." }),
    R("scoutmaster", "Executive roles", "Scoutmaster", 200, "post", { reg: true, holder: "Melissa G.", note: "Christy from 1/30",
      desc: "Runs the program with the youth leaders: mentors the Senior Patrol Leader and Patrol Leaders, holds Scoutmaster Conferences, and keeps meetings and outings safe and the program strong." }),

    R("treasurer", "Senior roles", "Treasurer", 200, "post", { holder: "Mike E.", covers: ["committee_meeting"],
      desc: "Manages all troop money: the bank account and budget, individual Scout accounts, invoices, activity fees and fundraiser reconciliation, and a monthly financial report to the committee." }),
    R("advancement_chair", "Senior roles", "Advancement Chair", 200, "post", { holder: "Kathryn A.", covers: ["board_of_review", "committee_meeting", "coh_coord"],
      desc: "Keeps the official rank and merit badge records in Scoutbook, organizes Boards of Review, orders rank badges and awards, prepares Courts of Honor and sends Eagle paperwork to council." }),
    R("membership_chair", "Senior roles", "Membership & Recruitment Chair", 50, "post", { holder: "Cheryl S.", covers: ["recruiting_night", "recruit_family"],
      desc: "Leads year-round recruiting and retention: Cub Scout crossovers, open houses, school visits, community outreach, and follow-up with new families." }),
    R("fundraising_chair", "Senior roles", "Fundraising Committee Chair", 100, "post", { open: true, covers: ["fundraiser_lead", "fundraiser_shift"],
      desc: "Owns the troop's fundraising strategy: chooses the fundraisers, gets committee and council approval (unit money-earning application), assigns a lead for each event, and ties goals to what the troop needs." }),
    R("equipment_chair", "Senior roles", "Equipment & Quartermaster Chair", 60, "post", { holder: "Russ P.", covers: ["gear_session"],
      desc: "Looks after all troop gear, including the trailer, the shed and the chuckboxes; works with the youth Quartermaster on inventory, plans repairs and storage, and makes sure gear is inspected before and after each trip." }),
    R("asm_active", "Senior roles", "Assistant Scoutmaster (active)", 200, "post", { reg: true, open: true, holder: "Brent K., Laura F., Kevin M., Christy F., John B.",
      desc: "Helps the Scoutmaster run the program day to day and leads when the Scoutmaster is away; owns a program area such as outdoor skills, new-Scout integration or merit badge tracking. 200 points requires attending most outings and meetings - an ASM who attends occasionally claims the field-work rates instead." }),

    R("secretary", "Coordinators", "Secretary", 40, "post", { holder: "Pat S.", covers: ["committee_meeting"],
      desc: "Keeps the troop's records and official communication: committee minutes and action items, the adult roster and troop paperwork." }),
    R("training_coord", "Coordinators", "Training Coordinator", 20, "post", { holder: "Christy F.",
      desc: "Keeps every adult leader's required training current (Youth Protection, position-specific, Hazardous Weather, Wilderness First Aid, Wood Badge) and keeps the training records in Scoutbook." }),
    R("communications", "Coordinators", "Communications / Webmaster Coordinator", 40, "post", { holder: "Dan M.",
      desc: "Runs internal and external communication: website, email lists, calendar, social media and newsletter." }),
    R("recharter_coord", "Coordinators", "Recharter Coordinator", 40, "post", { holder: "Judy & Scoutmaster",
      desc: "Runs the annual recharter: background checks and Youth Protection Training, registration fees, rosters, and renewal paperwork by the council deadline." }),
    R("summer_camp_coord", "Coordinators", "Summer Camp Coordinator", 40, "post", { open: true,
      desc: "Runs the logistics for summer camp: reservation, youth and adult registration, fees, merit badge pre-registration, swim classification and the transport plan." }),
    R("eagle_coach", "Coordinators", "Eagle Project Coordinator", 40, "post", { holder: "Dave F.",
      desc: "Mentors Eagle candidates through the Eagle Scout Service Project: reviews proposals for safety and feasibility and advises on fundraising, planning and the final report." }),
    R("medical_forms", "Coordinators", "Medical Forms & Records Coordinator", 60, "post", { holder: "Laura F.",
      desc: "Collects and holds Part A/B/C forms, tracks expiry dates, and makes sure valid forms and medication logs go on every outing and camp." }),
    R("chaplain", "Coordinators", "Chaplain / Duty to God Coordinator", 15, "post", { holder: "Christy F.", open: true, note: "Looking for a replacement",
      desc: "Gives the troop non-denominational spiritual support: grace and campfire reflections, religious emblems, and Scouts' Own services on campouts." }),
    R("outdoor_ethics", "Coordinators", "Outdoor Ethics Coordinator", 15, "post", { holder: "Brent K.",
      desc: "Teaches Scouts and adults Outdoor Ethics, Leave No Trace and Tread Lightly!, and coaches patrols on reducing their impact." }),
    R("onboarding", "Coordinators", "New Family Onboarding Coordinator", 50, "post", { holder: "Susan R. & Terri M.",
      desc: "Welcomes new families during their first term: registration, Youth Protection Training, uniforms, the troop's communication apps, and what the troop expects of families." }),
    R("volunteer_coord", "Coordinators", "Troop Engagement / Volunteer Points Coordinator", 200, "post", { holder: "Julie H.", covers: ["committee_meeting"],
      desc: "Encourages parents to take part and keeps the volunteer workload spread evenly: coordinates adult sign-ups for supervising events and oversees the points log and the quarterly published totals." }),
    R("tree_lot_lead", "Coordinators", "Tree Lot Lead", 200, "post", { holder: "Chris A.", covers: ["fundraiser_shift", "fundraiser_lead"],
      desc: "Runs the annual holiday tree sale from start to finish: site permit and inventory, filled shifts and sales tracking, set-up and tear-down." }),
    R("tree_lot_assistant", "Coordinators", "Tree Lot Assistant", 0, "post", { holder: "Ryan S., Joe R.", noClaim: true, note: "Points not set yet",
      desc: "Assists the Tree Lot Lead." }),
    R("plant_sale_lead", "Coordinators", "Plant Sale Lead", 50, "post", { holder: "Susan R., Julie H.", covers: ["fundraiser_shift", "fundraiser_lead"], note: "If two leads, 50 each",
      desc: "Runs the seasonal plant and flower sale: suppliers and advertising, shifts and day-of logistics, and reconciling payments." }),
    R("plant_sale_assistant", "Coordinators", "Plant Sale Assistant", 25, "post", { holder: "Terri M.",
      desc: "Sources plant pots and trays, prepares vases and bouquets, and helps ready, price and organize the merchandise." }),
    R("food_drive_coord", "Coordinators", "Food Drive Coordinator", 60, "post", { holder: "Matt S.", covers: ["service_volunteer", "service_lead"],
      desc: "Organizes the community food drive: fills shifts, runs the collection site, and organizes sorting and delivery to the local food pantry." }),
    R("patrol_parent_advisor", "Coordinators", "Patrol Parent Advisor (6-month term)", 30, "each", { open: true, note: "Most patrols are currently advised by an ASM - ask the current advisor",
      desc: "Supports one patrol and helps its new parents understand the troop, helping the Patrol Leader with communication while leaving the leading to the youth. Term: 6 months." }),

    R("high_adventure_lead", "Week-long events", "High Adventure lead", 60, "each", { reg: true, covers: ["summer_camp_week"],
      desc: "Manages planning, safety and adult support for a youth high-adventure trek or expedition (Sea Base, Philmont, Northern Tier or similar)." }),
    R("summer_camp_week", "Week-long events", "Summer camp or high adventure week, adult in residence", 60, "each", { reg: true,
      desc: "A full week on site as a registered adult, providing two-deep leadership for the troop." }),

    R("overnight", "Field & event work", "Overnight adult on a campout (per trip)", 25, "each", { reg: true, desc: "Registered adult, full trip including both nights where applicable." }),
    R("adult_in_charge", "Field & event work", "Adult in Charge of a campout", 25, "each", { reg: true,
      desc: "The registered adult responsible for safety, organizational rules and guiding youth while the Scouts run the program; completes the adult-in-charge checklist." }),
    R("service_lead", "Field & event work", "Service project lead", 25, "each", { desc: "Oversight, scheduling and administrative backing, while the youth own planning and running the project." }),
    R("fundraiser_lead", "Field & event work", "Fundraiser event lead", 25, "each", { desc: "Runs one fundraiser end to end (e.g. Uncle Peteza's, Mod Pizza)." }),
    R("trailer_tow", "Field & event work", "Trailer tow to site and back (per trip)", 15, "each", { desc: "Vehicle, hitch and the willingness to tow." }),
    R("grubmaster", "Field & event work", "Adult Grubmaster for a trip", 15, "each", { desc: "Plans, buys and packs adult patrol food for a campout." }),
    R("mb_clinic", "Field & event work", "Merit badge counseling (per clinic)", 15, "each", { reg: true }),
    R("mb_counselling", "Field & event work", "Merit badge counseling (per individual Scout, if not a clinic)", 15, "each", { reg: true }),
    R("board_of_review", "Field & event work", "Board of review member (per board)", 5, "each", { reg: true,
      desc: "Three adults per board, with questions provided - a supportive conversation that encourages the Scout and lets adults gauge the program's health." }),
    R("eagle_bor", "Field & event work", "Eagle board of review member (per board)", 10, "each", { reg: true,
      desc: "A formal evaluation of a Scout's whole Scouting career and character, broader in scope and authority than a rank board." }),
    R("driver_other", "Field & event work", "Driver for Scouts other than your own (per trip)", 10, "each", { desc: "Transporting only your own Scout is not counted." }),
    R("day_campout", "Field & event work", "Day-only campout support (per trip)", 10, "each", { desc: "Arrive, help, leave the same day." }),
    R("gear_session", "Field & event work", "Gear / shed work session (non-Quartermaster)", 10, "each", { desc: "Inventory, clean, repair and organize the troop's camping equipment. Per session." }),
    R("cupboard_session", "Field & event work", "Cupboard work session", 10, "each", { desc: "Inventory, sorting, decluttering and deep cleaning of the troop cupboard." }),
    R("swim_test", "Field & event work", "Swim test support (per session)", 30, "each", { reg: true, desc: "Needs Safe Swim Defense, Safety Afloat and Swimming Merit Badge Counselor." }),
    R("lifeguard", "Field & event work", "Lifeguard status", 60, "post", { desc: "Trained and certified to monitor water activities, handle aquatic emergencies and meet the safety supervision requirements for unit swims or camp." }),
    R("recruiting_night", "Field & event work", "Recruiting night volunteer lead (per event)", 10, "each"),
    R("fundraiser_shift", "Field & event work", "Fundraiser shift, e.g. plant sale or tree lot (per shift)", 10, "each"),
    R("planning_conf", "Field & event work", "Annual program planning conference", 10, "each", { desc: "Attend and contribute to the plan." }),
    R("service_volunteer", "Field & event work", "Service project volunteer (per project)", 10, "each"),
    R("coh_coord", "Field & event work", "Court of Honor reception coordination", 10, "each", { desc: "Refreshments, set-up and clean-up. Per Court of Honor." }),
    R("committee_meeting", "Field & event work", "Committee meeting attendance (per meeting)", 10, "each"),
    R("scout_meeting_lead", "Field & event work", "Adult lead for a weekly Scout meeting (per meeting)", 10, "each"),

    R("wood_badge_training", "Training & recruitment", "Wood Badge training completion", 50, "post", { desc: "Six days of coursework." }),
    R("wood_badge", "Training & recruitment", "Wood Badge ticket completion", 50, "post"),
    R("iols", "Training & recruitment", "Complete Introduction to Outdoor Leader Skills", 25, "post", { desc: "Weekend course." }),
    R("recruit_family", "Training & recruitment", "Recruit a new family that registers", 25, "each", { desc: "Credited once the family registers." }),
    R("first_aid", "Training & recruitment", "First Aid training", 15, "post", { desc: "Become certified in First Aid." }),
    R("wfa", "Training & recruitment", "Wilderness First Aid training", 50, "post", { desc: "Become certified in Wilderness First Aid." }),
    R("register_mbc", "Training & recruitment", "Register as a merit badge counselor", 5, "post", { desc: "Once, on registration." }),
    R("ypt", "Training & recruitment", "Youth Protection Training (prerequisite)", 0, "post", { noClaim: true }),

    R("in_lieu", "Other", "Contribution in lieu (committee-set rate)", 0, "each", { adminOnly: true, variable: true }),

    // Retired with the 2026 points list: older lines keep their name and recorded points.
    ...[["program_outdoor_chair", "Programme & Outdoor Chair"], ["high_adventure_adult", "High Adventure trek, adult in the field"],
      ["mbc_coord", "Merit Badge Counsellor Coordinator"], ["scoutbook", "Scoutbook / records"], ["gear_swap", "Gear Swap Coordinator"],
      ["ptc", "Philmont Training Center course"], ["position_training", "Position-specific training"], ["recruit_mbc", "Recruit a merit badge counsellor"],
      ["shopping", "Shopping or printing for an event"], ["coh_setup", "Court of Honor refreshments or setup"]]
      .map(([id, name]) => R(id, "Retired", name, 0, "each", { retired: true, noClaim: true, adminOnly: true }))
  ];
  const BY_ID = Object.fromEntries(CATALOG.map(r => [r.id, r]));

  // Family credit for registered adults (computed from the roster, not claimed).
  const REGISTRATION = { one: 20, twoPlus: 50 };
  const TARGET = 200, FIRST_YEAR_TARGET = 100;
  const TIERS = [
    { min: 400, name: "Platinum", note: "Troop Service Award" },
    { min: 300, name: "Gold", note: "Spring Court of Honor, with the troop's thanks" },
    { min: 250, name: "Silver", note: "Spring Court of Honor" },
    { min: 200, name: "Commitment met", note: "Acknowledged, not awarded" }
  ];
  // "Four routes to 200" from the points sheet, shown on the points page (role id, quantity).
  const ROUTES = [
    { name: "The committee family", lines: [["registration", 1], ["tree_lot_shifts", 4], ["fundraising_chair", 1], ["committee_meeting", 6], ["board_of_review", 4], ["coh_coord", 1]] },
    { name: "The camping family", lines: [["registration", 1], ["tree_lot_shifts", 4], ["overnight", 4], ["adult_in_charge", 1], ["driver_other", 2]] },
    { name: "The weekday family", lines: [["registration2", 1], ["tree_lot_shifts", 4], ["patrol_parent_advisor", 1], ["committee_meeting", 3], ["scout_meeting_lead", 5]] },
    { name: "The summer family", lines: [["registration", 1], ["tree_lot_shifts", 4], ["summer_camp_week", 1], ["driver_other", 1], ["swim_test", 1], ["trailer_tow", 1], ["service_lead", 1]] },
    { name: "First-year family (target 100)", lines: [["registration", 1], ["tree_lot_shifts", 4], ["committee_meeting", 4]] }
  ];
  function routeLine([id, qty]) {
    if (id === "registration") return { name: "Adult registration (one registered adult)", pts: REGISTRATION.one };
    if (id === "registration2") return { name: "Two registered adults in the family", pts: REGISTRATION.twoPlus };
    if (id === "tree_lot_shifts") return { name: `Tree lot shifts × ${qty}`, pts: BY_ID.fundraiser_shift.pts * qty };
    const r = BY_ID[id];
    return { name: qty > 1 ? `${r.name} × ${qty}` : r.name, pts: r.pts * qty };
  }

  function recognition(total) {
    return TIERS.find(t => total >= t.min) || null;
  }

  // Target: 200 per family; 100 for a first-year family. A committee override (hardship, in confidence)
  // replaces it - only the number is stored.
  function targetFor(family) {
    if (family.target_override != null && family.target_override !== "") return Number(family.target_override);
    return family.first_year ? FIRST_YEAR_TARGET : TARGET;
  }

  function registrationCredit(family) {
    const n = Number(family.registered_adults) || 0;
    return n >= 2 ? REGISTRATION.twoPlus : n === 1 ? REGISTRATION.one : 0;
  }

  // Approved entries by date with a running total. There are no caps on the 2026 points list.
  function ledger(entries) {
    let run = 0;
    return entries
      .filter(e => e.status === "approved")
      .slice()
      .sort((a, b) => (a.work_date || "").localeCompare(b.work_date || "") || (a.id > b.id ? 1 : -1))
      .map(e => {
        const counted = Number(e.points) || 0;
        run += counted;
        return { ...e, counted, capped: false, running: run };
      });
  }

  function familySummary(family, entries) {
    const lines = ledger(entries);
    const registration = registrationCredit(family);
    const total = registration + (lines.length ? lines[lines.length - 1].running : 0);
    const target = targetFor(family);
    return {
      ...family, target, total, lines, registration,
      pct: target ? Math.min(100, Math.round((100 * total) / target)) : 100,
      met: total >= target, tier: recognition(total),
      pending: entries.filter(e => e.status === "pending").length
    };
  }

  // Audit flags shown to the committee before approving a claim.
  function flags(entry, ctx) {
    const out = [];
    const role = BY_ID[entry.role_id];
    const year = Number(entry.year);
    if (!role) out.push("Unknown role");
    // Per-occurrence roles may be claimed as a quantity (3 boards = 30), so whole multiples are fine.
    const pts = Number(entry.points), multiple = role && role.kind === "each" && role.pts > 0 && pts > 0 && pts % role.pts === 0;
    if (role && role.retired) out.push("Role is no longer on the points list");
    else if (role && !role.variable && pts !== role.pts && !multiple) out.push(`Points ${entry.points} differ from points list (${role.pts})`);
    if (entry.work_date) {
      if (Number(entry.work_date.slice(0, 4)) !== year) out.push("Date is outside the Scouting year");
      if (entry.work_date > new Date().toISOString().slice(0, 10)) out.push("Future date - points are earned when the work is done");
    }
    const adult = (ctx.adults || []).find(a => a.name === entry.adult_name);
    if (role && role.reg && adult && adult.registered === false) out.push("Role requires a registered adult");
    if (adult && adult.ypt_current === false) out.push("Youth Protection Training not current");
    if (!adult) out.push("Adult not on the imported roster");

    const theirs = (ctx.entries || []).filter(e => e.adult_name === entry.adult_name && e.id !== entry.id && e.status !== "rejected");
    if (role && role.kind === "post" && theirs.some(e => e.role_id === entry.role_id)) out.push("Post already claimed this year (one post, one claim)");
    theirs.filter(e => BY_ID[e.role_id] && (BY_ID[e.role_id].covers || []).includes(entry.role_id))
      .forEach(e => out.push(`May be inside a post they hold (${BY_ID[e.role_id].name}) - no double counting`));
    // Duplicate = same role, same day AND same event/description (two different boards on one evening are fine)
    if (theirs.some(e => e.role_id === entry.role_id && e.work_date === entry.work_date && BY_ID[e.role_id]?.kind === "each"
        && String(e.contribution || "").toLowerCase() === String(entry.contribution || "").toLowerCase()))
      out.push("Possible duplicate (same role, date and event)");
    if (theirs.some(e => e.role_id === "committee_chair")) out.push("Committee Chair's entry - a second committee member must sign");
    return out;
  }

  window.T420 = { CATALOG, BY_ID, TIERS, ROUTES, REGISTRATION, TARGET, FIRST_YEAR_TARGET, routeLine, recognition, targetFor, registrationCredit, ledger, familySummary, flags };
})();
