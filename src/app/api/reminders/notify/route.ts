// src/app/api/reminders/notify/route.ts
import webpush from "web-push";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { nextOccurrence, type RepeatRule } from "@/lib/repeat";

webpush.setVapidDetails(
  process.env.VAPID_EMAIL!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
);

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // This runs from a cron with no user session, so RLS hides every row from the
  // anon key. Use the service role key when it's configured.
  const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
    : await createClient();

  // Find reminders due within the next minute (cron runs every minute, so each
  // reminder lands in exactly one window and is only sent once)
  const now = new Date();
  const windowEnd = new Date(now.getTime() + 60 * 1000);

  const { data: reminders, error } = await supabase
    .from("reminders")
    .select("id, title, user_id, due_date, repeat_rule")
    .eq("completed", false)
    .not("due_date", "is", null)
    .gte("due_date", now.toISOString())
    .lt("due_date", windowEnd.toISOString());

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!reminders?.length) return NextResponse.json({ sent: 0 });

  const userIds = [...new Set(reminders.map(r => r.user_id))];

  const { data: subs } = await supabase
    .from("push_subscriptions")
    .select("user_id, endpoint, p256dh, auth")
    .in("user_id", userIds);

  const subMap = new Map((subs ?? []).map(s => [s.user_id, s]));

  let sent = 0;
  await Promise.allSettled(
    reminders.map(async (reminder) => {
      // roll repeating reminders forward so they fire again next time (e.g. every hour)
      const rule = (reminder.repeat_rule ?? "none") as RepeatRule;
      if (rule !== "none") {
        const next = nextOccurrence(new Date(reminder.due_date), rule, windowEnd);
        await supabase.from("reminders").update({ due_date: next.toISOString() }).eq("id", reminder.id);
      }

      const sub = subMap.get(reminder.user_id);
      if (!sub) return;
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({
          title: reminder.title,
          body: "Reminder from Hum 🩷",
          url: "/reminders",
        })
      );
      sent++;
    })
  );

  return NextResponse.json({ sent });
}
