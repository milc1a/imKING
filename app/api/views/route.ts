import { list, put } from "@vercel/blob";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PATH = "stats/views.json";
/* prikazano število = dejansko štetje + zamik (števec se začne pri 100) */
const OFFSET = Number(process.env.VIEWS_OFFSET ?? 99);
type Stats = { total: number; days: Record<string, number> };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Ljubljana" }).format(new Date());
}

async function read(): Promise<Stats> {
  try {
    const { blobs } = await list({ prefix: PATH, limit: 1 });
    if (!blobs.length) return { total: 0, days: {} };
    const r = await fetch(`${blobs[0].url}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return { total: 0, days: {} };
    const j = (await r.json()) as Partial<Stats>;
    return { total: Number(j.total) || 0, days: j.days && typeof j.days === "object" ? j.days : {} };
  } catch {
    return { total: 0, days: {} };
  }
}

function view(s: Stats) {
  return { total: s.total + OFFSET, today: s.days[today()] || 0 };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET() {
  const s = await read();
  return NextResponse.json(view(s), { headers: CORS });
}

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") || "";
  const s = await read();
  if (!/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua)) {
    const d = today();
    s.total += 1;
    s.days[d] = (s.days[d] || 0) + 1;
    const keep = Object.keys(s.days).sort().slice(-60);
    s.days = Object.fromEntries(keep.map((k) => [k, s.days[k]]));
    try {
      await put(PATH, JSON.stringify(s), {
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      });
    } catch {
      /* štetje ni kritično */
    }
  }
  return NextResponse.json(view(s), { headers: CORS });
}
