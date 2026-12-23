// Troop 420 Volunteer Points - site configuration.
// Leave SUPABASE_URL empty to run in DEMO mode (data lives only in this browser).
window.T420_CONFIG = {
  SUPABASE_URL: "https://svaguavmztvtuswlhdle.supabase.co",       // e.g. "https://abcd1234.supabase.co"
  SUPABASE_ANON_KEY: "sb_publishable_1OMuXYKPjsiHzbM-mTgFlQ_tWcx3S3p",  // public anon key (safe to publish; RLS protects the data)

  DEMO_ADMIN_PASSPHRASE: "committee", // demo mode only - not security, just a gate

  // One shared committee login. The Committee section asks for its password (and the person's name, which
  // blocks approving your own lines). The password lives only in Supabase Auth - never put it in this file.
  // Leave empty to give each committee member their own email + password instead.
  COMMITTEE_EMAIL: "committee@troop420bothell.org",

  // TEST_MODE: Supabase connected, but the Committee console opens with just a name -
  // no Supabase logins or admins rows needed. Pair with supabase/test_mode_on.sql.
  // Turn OFF (and run supabase/test_mode_off.sql) before real families use the site.
  TEST_MODE: true,

  defaultYear: 2026,
  troopName: "Troop 420",

  // How TroopWebHost annual totals become points. The export holds per-person
  // totals, not events, so these are conversion assumptions the committee owns.
  twh: {
    campingNightsPerTrip: 2,        // 2 camping nights = one overnight-adult trip (rate from rules.js)
    includeCabinNights: true,       // cabin camping nights count toward trips
    serviceHoursPerCredit: 3,       // every 3 service hours = one service volunteer credit (rate from rules.js)
    includeConservationHours: true, // conservation hours add to service hours
    overnightRequiresRegistration: true
  },

  // Leadership + event-lead credit from two more TroopWebHost exports (troop420-tools):
  //   54040 Membership > Troop Directories > Adult Leaders By Position  (Troop, Position, Adult, Start)
  //   53104 Calendar > Export Events To Excel                          (Type, Event, Start, Leaders, ...)
  // These become PENDING suggestions in the approval queue - the committee confirms each one.
  // Values are role ids from rules.js; null = no points. Unknown positions/types are listed in the preview.
  twhPositions: {
    "Scoutmaster": "scoutmaster",
    "Committee Chairman": "committee_chair", "Committee Chair": "committee_chair",
    "Assistant Scoutmaster": "asm_active",           // committee checks "active" (attends most outings)
    "Treasurer": "treasurer",
    "Advancement Coordinator": "advancement_chair", "Advancement Chair": "advancement_chair",
    "Fund Raising Coordinator": "fundraising_chair",
    "Membership Coordinator": "membership_chair",
    "Secretary": "secretary",
    "Webmaster": "communications",
    "Medical Forms Coordinator": "medical_forms",
    "Training Coordinator": "training_coord",
    "Outdoor Activities Coordinator": null,          // no longer on the 2026 points list
    "Tree Lot Coordinator": "tree_lot_lead", "Tree Lot Chair": "tree_lot_lead",
    "Plant Sale Coordinator": "plant_sale_lead",
    "Food Drive Coordinator": "food_drive_coord",
    "Eagle Coordinator": "eagle_coach", "Eagle Project Coordinator": "eagle_coach",
    "Summer Camp Coordinator": "summer_camp_coord",
    "Recharter Coordinator": "recharter_coord",
    "Outdoor Ethics Coordinator": "outdoor_ethics",
    "New Member Coordinator": "onboarding",
    "Quartermaster": "equipment_chair", "Equipment Coordinator": "equipment_chair",
    "Chaplain": "chaplain",
    "Merit Badge Counselor": "register_mbc",         // only if registered during the year
    "IOLS Trained": "iols",                          // only if completed during the year
    "Committee Member": null, "Chartered organization representative": null, "Unit Commissioner": null,
    "Unit College Scout Reserve": null, "BUMC Secretary": null,
    "Board of Review Coordinator": null              // no line in the points system; boards are claimed per board
  },
  twhOnlyIfStartedInYear: ["register_mbc", "iols"],

  // Attendance credit from 45935 Calendar > Export Event Participation To Excel (one row per person per event).
  // Rules are tried in order; first match wins. Adults only, events in the year that have already happened.
  // coversNights: the event's camping nights are taken OUT of the annual-summary overnight credit,
  // because a week in the field is priced at 60, not 25 per two nights (no double counting).
  twhAttendance: [
    { role: "summer_camp_week", eventType: "High Adventure Trek", minNights: 4, coversNights: true },   // "summer camp or high adventure week" (60)
    { role: "summer_camp_week", name: "summer camp", minNights: 4, coversNights: true },
    { role: "wood_badge_training", name: "wood ?badge", coversNights: true },    // the ticket (50) is claimed separately
    { role: "iols", name: "IOLS|outdoor leader skills", coversNights: true },
    { role: "wfa", name: "wilderness first aid|\\bWFA\\b", coversNights: false },
    { role: "first_aid", name: "first aid|CPR", coversNights: false },
    // Adult service at shorter events (each row = one adult at one event)
    { role: "board_of_review", eventType: "Board of Review" },
    { role: "committee_meeting", eventType: "Committee Meeting" },          // 30/yr cap; flagged for post-holders
    { role: "fundraiser_shift", eventType: "Fundraiser" },
    { role: "fundraiser_shift", eventType: "Tree Lot Fundraiser" },
    { role: "recruiting_night", eventType: "Recruiting Event" },
    { role: "day_campout", eventType: "Hike", maxNights: 0 },
    { role: "day_campout", eventType: "Outing / Field Trip", maxNights: 0 },
    { role: "day_campout", eventType: "Cycling", maxNights: 0 }
    // Campouts: credited from camping nights. Community service / conservation: from service hours.
    // Troop & patrol meetings, Courts of Honor (attending), SM conferences: not service.
  ],
  // Driver?=Y in 45935 -> "Driver for Scouts other than your own", only when Scouts from other
  // families attended the event (own Scouts = same surname). Youth names are used in memory only.
  twhDrivers: { role: "driver_other", requireOtherFamiliesScouts: true },
  twhEventLeadTypes: {
    "Community Service": "service_lead",
    "Conservation-related Service Project": "service_lead",
    "Troop Service Day": "service_lead",
    "Fundraiser": "fundraiser_lead",
    "Tree Lot Fundraiser": "fundraiser_shift",      // the Tree Lot Lead post covers running it
    "Court of Honor": "coh_coord", "Eagle Court of Honor": "coh_coord",
    "Merit Badge Clinic": "mb_clinic", "MB Day / Weekend": "mb_clinic",   // 15 per clinic
    "Recruiting Event": "recruiting_night",
    "Board of Review": "board_of_review",
    "Hike": "day_campout", "Outing / Field Trip": "day_campout", "Cycling": "day_campout",
    // Campouts / treks: no lead line - nights already earn overnight credit (no double counting).
    "Campout": null, "High Adventure Trek": null, "Training / Campout": null, "Trek Training": null,
    // Meetings, conferences, training and calendar markers: no lead points.
    "Troop Meeting": "scout_meeting_lead",        // adult lead for a weekly Scout meeting (10) "Patrol Meeting": null, "Committee Meeting": null, "SM Conference": null,
    "SPL/ASPL Biweekly Meeting": null, "OA": null, "Training": null, "Holiday": null, "Other": null,
    "Trail to Eagle": null, "Advancement Deadline": null, "Medical Forms Review": null,
    "Setup / Teardown": null, "Tree recycle": null
  }
};
