#!/usr/bin/env node
/**
 * Seeds 20 realistic random activity entries into Supabase for the current account.
 *
 * Usage:
 *   node scripts/seed-entries.js
 */

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, "utf8");
  const vars = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

const root = path.resolve(__dirname, "..");
const env = { ...loadEnvFile(path.join(root, ".env")), ...loadEnvFile(path.join(root, ".env.local")) };
const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL || "https://qvqfpwxtujzjffwckhlx.supabase.co";
const supabaseKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_U_R0JqN_-ixjeY7s2fvoKg_2nS73Hwy";

const supabase = createClient(supabaseUrl, supabaseKey);

const SAMPLE_ENTRIES = [
  { title: "Dinner with friends", type: "expense", amount: 845.50, tag: "Food", daysAgo: 0, time: "19:30" },
  { title: "Grab ride to office", type: "expense", amount: 185.00, tag: "Transport", daysAgo: 0, time: "15:10" },
  { title: "Iced Caramel Macchiato", type: "expense", amount: 195.00, tag: "Food", daysAgo: 0, time: "09:45" },
  { title: "Freelance UI milestone", type: "income", amount: 12500.00, tag: "Salary", daysAgo: 1, time: "16:20" },
  { title: "Supermarket groceries", type: "expense", amount: 1420.75, tag: "Food", daysAgo: 1, time: "11:15" },
  { title: "Electric bill payment", type: "expense", amount: 2340.00, tag: "Bills", daysAgo: 2, time: "18:00" },
  { title: "Fuel refill", type: "expense", amount: 850.00, tag: "Transport", daysAgo: 2, time: "14:30" },
  { title: "Mall basement parking", type: "expense", amount: 60.00, tag: "Parking", daysAgo: 2, time: "12:40" },
  { title: "Cash gift from relatives", type: "income", amount: 2000.00, tag: "Gift", daysAgo: 3, time: "20:00" },
  { title: "Uniqlo casual jacket", type: "expense", amount: 1990.00, tag: "Shopping", daysAgo: 3, time: "16:50" },
  { title: "Jollibee fast food lunch", type: "expense", amount: 215.00, tag: "Food", daysAgo: 3, time: "12:15" },
  { title: "Fiber internet bill", type: "expense", amount: 1699.00, tag: "Bills", daysAgo: 4, time: "10:00" },
  { title: "Office building parking", type: "expense", amount: 120.00, tag: "Parking", daysAgo: 4, time: "08:30" },
  { title: "Consulting bonus payout", type: "income", amount: 4500.00, tag: "Salary", daysAgo: 5, time: "17:00" },
  { title: "Pharmacy & medicine", type: "expense", amount: 640.50, tag: "Shopping", daysAgo: 5, time: "13:20" },
  { title: "Coffee & croissant breakfast", type: "expense", amount: 230.00, tag: "Food", daysAgo: 6, time: "09:10" },
  { title: "Expressway toll fee", type: "expense", amount: 155.00, tag: "Transport", daysAgo: 7, time: "17:45" },
  { title: "Weekly groceries restock", type: "expense", amount: 2875.25, tag: "Food", daysAgo: 8, time: "11:30" },
  { title: "Cinema tickets & popcorn", type: "expense", amount: 480.00, tag: "Shopping", daysAgo: 9, time: "19:15" },
  { title: "Prepaid mobile load", type: "expense", amount: 300.00, tag: "Bills", daysAgo: 9, time: "14:05" },
];

async function seed() {
  console.log("Connecting to Supabase...");
  const email = process.env.USER_EMAIL || "giobarrameda123@gmail.com";
  const password = process.env.USER_PASSWORD || "Gio09501137412*";

  const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email, password });
  if (authError || !auth?.user) {
    console.error("Sign-in failed:", authError?.message);
    process.exit(1);
  }

  const userId = auth.user.id;
  console.log(`Signed in as ${email} (${userId})`);

  // Fetch user tags
  const { data: userTags } = await supabase.from("budget_tags").select("*").eq("user_id", userId);
  const tagByName = new Map((userTags || []).map((t) => [t.name.toLowerCase(), t.id]));

  const now = new Date();
  const rows = SAMPLE_ENTRIES.map((sample, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - sample.daysAgo);
    const dateStr = d.toISOString().slice(0, 10);
    const [hours, minutes] = sample.time.split(":").map(Number);
    d.setHours(hours, minutes, 0, 0);
    const createdAt = d.getTime() + i;
    const randomSuffix = Math.random().toString(36).slice(2, 6);
    const tagId = tagByName.get(sample.tag.toLowerCase()) || null;

    return {
      user_id: userId,
      id: `${createdAt}-${randomSuffix}`,
      type: sample.type,
      title: sample.title,
      amount: sample.amount,
      created_at: createdAt,
      date: dateStr,
      time: sample.time,
      tag_id: tagId,
      recurring_id: null,
    };
  });

  console.log(`Inserting ${rows.length} entries into budget_entries...`);
  const { error: insertError } = await supabase.from("budget_entries").insert(rows);
  if (insertError) {
    console.error("Insert error:", insertError);
    process.exit(1);
  }

  console.log(`Successfully added 20 random activity entries for ${email}!`);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
