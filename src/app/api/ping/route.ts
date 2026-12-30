// src/app/api/ping/route.ts
import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import webpush from "web-push";
import type { PingType } from "@/types";

webpush.setVapidDetails(
  process.env.VAPID_EMAIL!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
);

const PING_MESSAGES: Record<PingType, string> = {
  thinking_of_you: "is thinking of you 💭",
  missing_you:     "is missing you 🥺",
  youre_amazing:   "thinks you're amazing 🔥",
  sending_hug:     "is sending you a hug 🤗",
  cant_sleep:      "can't sleep 😴",
  love_you:        "loves you 🩷",
};

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { to_user_id, type } = await req.json();
  if (!to_user_id || !type) return NextResponse.json({ error: "Missing to_user_id or type" }, { status: 400 });

  // save ping to DB
  const { data, error } = await supabase
    .from("pings")
    .insert({ from_user_id: user.id, to_user_id, type })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // get sender name
  const { data: sender } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", user.id)
    .single();

  // get recipient push subscription
  const { data: sub, error: subError } = await supabase
  .from("push_subscriptions")
  .select("*")
  .eq("user_id", to_user_id)
  .single();

console.log("PING DEBUG — to_user_id:", to_user_id);
console.log("PING DEBUG — sub found:", !!sub, "error:", subError);
console.log("PING DEBUG — sender:", sender);

if (sub && sender) {
  try {
    const message = PING_MESSAGES[type as PingType] ?? "sent you a ping";
    console.log("PING DEBUG — attempting webpush.sendNotification");
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({
        title: `${sender.name} 🩷`,
        body:  `${sender.name} ${message}`,
        url:   "/home",
      })
    );
    console.log("PING DEBUG — push sent successfully!");
  } catch (e) {
    console.error("PING DEBUG — push failed:", e);
  }
} else {
  console.log("PING DEBUG — skipping push, sub or sender missing");
}

  return NextResponse.json({ ping: data });
}