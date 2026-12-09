// Supabase Edge Function "calendar": serves your dated tasks as an Apple Calendar feed.
// Paste this whole file into Supabase: Edge Functions -> Deploy a new function -> Via Editor, name it  calendar
// Then open the function's settings and turn OFF "Verify JWT" (Calendar can't sign in; the private link is the key).
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

// deno-lint-ignore-file no-explicit-any
const icsText=s=>String(s==null?'':s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1');
const fold=l=>{let o='';while(l.length>74){o+=l.slice(0,74)+'\r\n ';l=l.slice(74)}return o+l};
function ics(tasks: any[], opt: any){
  opt=opt||{};const L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Tasks//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  if(opt.name)L.push('X-WR-CALNAME:'+icsText(opt.name),'REFRESH-INTERVAL;VALUE=DURATION:PT1H','X-PUBLISHED-TTL:PT1H');
  const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
  for(const t of tasks){
    if(!/^\d{4}-\d\d-\d\d$/.test(t.due||''))continue;
    const[y,m,d]=t.due.split('-').map(Number),f=x=>x.toISOString().slice(0,16).replace(/[-:]/g,'')+'00';
    L.push('BEGIN:VEVENT','UID:'+String(t.id).replace(/[^\w-]/g,'')+'@tasks','DTSTAMP:'+stamp,'SUMMARY:'+icsText(t.title||'Task'));
    const timed=/^\d\d:\d\d$/.test(t.time||'');
    if(timed){const[h,mi]=t.time.split(':').map(Number);const st=new Date(Date.UTC(y,m-1,d,h,mi));let en;
      if(/^\d\d:\d\d$/.test(t.end||'')){const[eh,em]=t.end.split(':').map(Number);en=new Date(Date.UTC(y,m-1,d,eh,em));if(en<=st)en=new Date(en.getTime()+864e5)}
      else en=new Date(st.getTime()+((+t.dur>0?+t.dur:30))*60000);
      L.push('DTSTART:'+f(st),'DTEND:'+f(en))}
    else{const nd=new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10).replace(/-/g,'');L.push('DTSTART;VALUE=DATE:'+t.due.replace(/-/g,''),'DTEND;VALUE=DATE:'+nd)}
    const subs=Array.isArray(t.subs)?t.subs.map(s=>(s.d?'☑ ':'☐ ')+s.t):[];
    const desc=[t.notes||'',subs.join('\n'),opt.pageName?('Page: '+opt.pageName(t.page)):''].filter(Boolean).join('\n\n');
    if(desc)L.push('DESCRIPTION:'+icsText(desc));
    if(opt.url)L.push('URL:'+opt.url+'?task='+encodeURIComponent(t.id));
    if(opt.alarm)L.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsText(t.title||'Task'),'TRIGGER:'+(timed?'-PT15M':'PT9H'),'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n')+'\r\n';
}

const secret = (): string => {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return keys.default || Object.values(keys)[0] as string; } catch { return ""; }
};

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") || "";
  const one = url.searchParams.get("task");
  if (!/^[A-Za-z0-9-]{20,80}$/.test(token)) return new Response("Not found", { status: 404 });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, secret(), { auth: { persistSession: false } });
  const { data: feed } = await sb.from("feeds").select("user_id").eq("token", token).maybeSingle();
  if (!feed) return new Response("Not found", { status: 404 });
  let q = sb.from("items").select("id,data").eq("user_id", feed.user_id).limit(5000);
  if (one) q = q.eq("id", one);
  const { data: rows, error } = await q;
  if (error) return new Response("Error", { status: 500 });
  const pages: Record<string, string> = {};
  const tasks: any[] = [];
  for (const r of rows || []) {
    const d: any = r.data || {};
    if (d.k === "p") pages[r.id] = d.name || "Untitled";
    else if (d.k === "t" && (one || d.status !== "done")) tasks.push({ ...d, id: r.id });
  }
  if (one && !tasks.length) return new Response("Not found", { status: 404 });
  const body = ics(tasks, { name: one ? "" : "Tasks", alarm: true, pageName: (id: string) => pages[id] || "" });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `${one ? "attachment" : "inline"}; filename="${one ? "task" : "tasks"}.ics"`,
      "Cache-Control": "no-store",
    },
  });
});
