// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: check-square;
/* Tasks for Scriptable: home-screen and lock-screen widget, Siri voice commands, quick add.
   Get this script with your details filled in from the Tasks app: Settings → Copy widget script. */
const CONFIG={url:"__SUPABASE_URL__",key:"__SUPABASE_KEY__",site:"__SITE_URL__"};
const SCRIPT_VERSION="20261209183612"; // checked by the self-updater; set when the script is built
/* Natural-language task parser, shared by the Tasks web app and the phone widget script.
   TaskNLP.parse("Call mom tomorrow at 3pm high priority", {pages, tasks}) -> [{type:'add', title:'Call mom', due:'2026-12-10', time:'15:00', pri:3, ...}] */
const TaskNLP=(()=>{
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const day0=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const plus=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const NUMW={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20,thirty:30,forty:40,'forty-five':45};
const NUMRE="(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty-five|forty|half\\s+an?)";
const num=s=>{s=s.toLowerCase().trim();if(/^half/.test(s))return 0.5;return /^\d+$/.test(s)?+s:(NUMW[s]||1)};
const WD=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const WDRE='(sunday|monday|tuesday|tues|wednesday|weds|thursday|thurs|friday|saturday)';
const wdIndex=s=>WD.findIndex(w=>w.startsWith(s.toLowerCase().slice(0,3)));
const MO=['january','february','march','april','may','june','july','august','september','october','november','december'];
const MORE='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const moIndex=s=>MO.findIndex(m=>m.startsWith(s.toLowerCase().slice(0,3)));
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const P="(?:(?:due|by|on|before|until|till|this\\s+coming|coming)\\s+){0,2}";
const PRIW={urgent:4,top:4,highest:4,high:3,important:3,medium:2,med:2,normal:2,low:1,lowest:1,'1':4,one:4,'2':3,two:3,'3':2,three:2,'4':1,four:1};
const addMins=(t,n)=>{const[h,m]=t.split(':').map(Number);const x=((h*60+m+Math.round(n))%1440+1440)%1440;return pad(Math.floor(x/60))+':'+pad(x%60)};
const minsBetween=(a,b)=>{const[h1,m1]=a.split(':').map(Number),[h2,m2]=b.split(':').map(Number);let d=h2*60+m2-(h1*60+m1);if(d<=0)d+=1440;return d};
const HINT={morning:'09:00',afternoon:'14:00',evening:'18:00',night:'20:00',tonight:'19:00'};

function stripPolite(s){
  let prev;do{prev=s;s=s.replace(/^(?:hey|ok|okay)\s+(?:siri|claude)[\s,]+/i,'').replace(/^(?:siri|claude)[\s,]+/i,'').replace(/^(?:please|pls|can you|could you|would you|will you|i want you to|i'd like you to|go ahead and)\s+/i,'')}while(s!==prev);
  return s;
}
function stripLead(s){
  let prev;do{prev=s;
    s=stripPolite(s)
     .replace(/^(?:add|jot down|write down|note down)\s+(?:(?:a|an|new)\s+)?(?:(?:task|todo|to-do|to do|reminder|item|note)\s+)?(?:(?:to|for|that|saying|called|:)\s+)?/i,'')
     .replace(/^(?:create|make|set|set up|new)\s+(?:(?:a|an|new|me)\s+)*(?:task|todo|to-do|to do|reminder|item)\s*(?:(?:to|for|that|saying|called|:)\s+)?/i,'')
     .replace(/^(?:remind me that i (?:need|have) to|remind me to|remind me|reminder to|reminder:?|i need to|i have to|i've got to|i got to|i gotta|i should|i must|need to|have to|got to|gotta|don'?t forget to|remember to|todo:?|to-do:?|to do:?|task:?)\s+/i,'');
  }while(s!==prev);
  return s;
}
function cleanTitle(s){
  s=s.replace(/\s+/g,' ').trim();
  let prev;do{prev=s;s=s.replace(/^(?:and|then|also|to|,)\s+/i,'').replace(/\s+(?:on|at|by|for|to|in|and|due|with|from|also|then|please|thanks|thank you|,)$/i,'').trim()}while(s!==prev);
  s=stripLead(s);
  return s?s[0].toUpperCase()+s.slice(1):'';
}
function weekdayDate(idx,mod,today){
  const cur=today.getDay();
  if(mod==='next'){const monNext=plus(today,((8-cur)%7)||7);return plus(monNext,(idx+6)%7)}
  let diff=(idx-cur+7)%7;if(diff===0&&mod!=='this')diff=7;return plus(today,diff);
}
function namesFor(p){const n=String(p.name||'').trim().toLowerCase();if(!n)return[];const v=new Set([n]);if(n.endsWith('s'))v.add(n.slice(0,-1));else v.add(n+'s');if(n.endsWith('ies'))v.add(n.slice(0,-3)+'y');return[...v]}
function pageByName(name,pages){name=String(name).toLowerCase().replace(/^(?:my|the|our)\s+/,'').replace(/\s+(?:list|page|board|tasks?)$/,'').trim();return pages.find(p=>namesFor(p).includes(name))||null}

function parseOne(src,ctx){
  const now=ctx.now,today=day0(now);
  const out={type:'add',title:'',due:'',time:'',end:'',dur:0,pri:0,tags:[],page:'',newPage:'',cal:false,_d:false};let allDay=false;
  let hint='';
  let s=' '+stripLead(String(src).trim()).replace(/[“”]/g,'"').replace(/[’]/g,"'").replace(/\b([ap])\.m\.?/gi,'$1m').replace(/\s+/g,' ').trim()+' ';
  s=s.replace(/([,!?;])(?=\s)/g,' ').replace(/\.(?=\s)/g,' ');
  const cut=(re,fn)=>{s=s.replace(re,function(){const a=[...arguments];const r=fn(...a);return r===false?a[0]:' '})};
  const R=(x,f='i')=>new RegExp(x,f);
  // tags
  cut(/\s#([\w-]{1,24})(?=\s)/g,(m,t)=>{out.tags.push(t.toLowerCase())});
  cut(/\s(?:and\s)?(?:tag(?:ged)?|label(?:led)?)(?:\s(?:it|this))?(?:\s(?:as|with))?\s([\w-]{1,24})(?=\s)/gi,(m,t)=>{out.tags.push(t.toLowerCase())});
  // calendar
  cut(/\s(?:and\s)?(?:(?:add|put|save)\s(?:it\s|this\s|that\s)?)?(?:to|on|in|into)\s(?:my\s|the\s)?(?:apple\s|ical\s)?calendar(?=\s)/gi,()=>{out.cal=true});
  // page
  const pages=(ctx.pages||[]).slice().sort((a,b)=>String(b.name||'').length-String(a.name||'').length);
  for(const p of pages){
    for(const n of namesFor(p)){
      const re=R('\\s(?:to|on|in|into|onto|under|for)\\s(?:my\\s|the\\s|our\\s)?'+reEsc(n)+'(?:\\s(?:list|page|board|tasks?))?(?=\\s)');
      const pre=R('^\\s'+reEsc(n)+'\\s?:\\s');
      if(re.test(s)){s=s.replace(re,' ');out.page=p.id;break}
      if(pre.test(s)){s=s.replace(pre,' ');out.page=p.id;break}
    }
    if(out.page)break;
  }
  if(!out.page)cut(/\s(?:to|on|in|into|onto)\s(?:my\s|the\s|our\s)?(?:grocer(?:y|ies)|shopping)(?:\s(?:list|page))?(?=\s)/i,()=>{out.newPage='Groceries'});
  if(!out.page&&!out.newPage)cut(/^\s(?:grocer(?:y|ies)|shopping)(?:\s(?:list|page))?\s*:\s*/i,()=>{out.newPage='Groceries'});
  if(!out.page&&!out.newPage)cut(/\s(?:to|on|in|into|onto)\s(?:my|the|our)\s([a-z][\w' -]{0,28}?)\s(?:list|page)(?=\s)/i,(m,n)=>{out.newPage=n.trim().replace(/\b\w/g,c=>c.toUpperCase())});
  // priority
  cut(/\s!(urgent|high|medium|med|low|[1-4])(?=\s)/gi,(m,p)=>{out.pri=PRIW[p.toLowerCase()]||0});
  cut(/\s(?:(?:with|at|as|is|make\sit|it's|its)\s)?(?:a\s)?(urgent|top|highest|high|medium|normal|low|lowest)[\s-]priority(?=\s)/gi,(m,p)=>{out.pri=PRIW[p.toLowerCase()]});
  cut(/\s(?:(?:make\s(?:it|this)|it's|its|it\sis|this\sis|that's)\s)?priority\s(urgent|high|medium|low|one|two|three|four|[1-4])(?=\s)/gi,(m,p)=>{out.pri=PRIW[p.toLowerCase()]});
  cut(/\s(?:as\ssoon\sas\spossible|asap)(?=\s)/gi,()=>{out.pri=4});
  cut(/\s((?:(?:it's|its|it\sis|this\sis|that's|very|super|really)\s)*)(urgent|urgently|important)(?=\s)/gi,function(m,pre,w){
    const a=[...arguments],off=a[a.length-2],whole=a[a.length-1];
    const atStart=!whole.slice(0,off).trim(),atEnd=!whole.slice(off+m.length).trim();
    if(!(pre||atStart||atEnd))return false;
    out.pri=Math.max(out.pri,/^urgent/i.test(w)?4:3);
  });
  // relative minutes/hours
  cut(R('\\s(?:in|within)\\s'+NUMRE+'\\s(minutes?|mins?|hours?|hrs?)(?=\\s)'),(m,n,u)=>{
    const d=new Date(now.getTime()+num(n)*(/^h/i.test(u)?3600e3:60e3));out.due=ymd(d);out.time=pad(d.getHours())+':'+pad(d.getMinutes());out._d=true});
  // dates
  const setD=d=>{out.due=ymd(d);out._d=true};
  const per='(?:\\s(?:in\\sthe\\s)?(morning|afternoon|evening|night))?';
  cut(R('\\s'+P+'(?:the\\s)?day\\safter\\stomorrow'+per+'(?=\\s)'),(m,h)=>{setD(plus(today,2));if(h)hint=h});
  cut(R('\\s'+P+'(?:tomorrow|tmrw|tmr|tomorow)'+per+'(?=\\s)'),(m,h)=>{setD(plus(today,1));if(h)hint=h});
  cut(R('\\s'+P+'(today|tonight|this\\s(?:morning|afternoon|evening))(?=\\s)'),(m,w)=>{setD(today);w=w.toLowerCase();if(w!=='today')hint=w.replace('this ','')});
  cut(R('\\s'+P+'(?:in|within)\\s'+NUMRE+'\\s(days?|weeks?|months?|years?)(?=\\s)'),(m,n,u)=>{
    const k=num(n),c=u[0].toLowerCase();
    setD(c==='d'?plus(today,Math.round(k)):c==='w'?plus(today,Math.round(k*7)):c==='m'?new Date(today.getFullYear(),today.getMonth()+Math.round(k),today.getDate()):new Date(today.getFullYear()+Math.round(k),today.getMonth(),today.getDate()))});
  cut(R('\\s'+NUMRE+'\\s(days?|weeks?)\\sfrom\\s(?:now|today)(?=\\s)'),(m,n,u)=>{setD(plus(today,Math.round(num(n)*(/^w/i.test(u)?7:1))))});
  if(!out._d){
    cut(R('\\s'+P+'next\\sweek(?:end)?(?=\\s)'),m=>{setD(/weekend/i.test(m)?weekdayDate(6,'next',today):weekdayDate(1,'next',today))});
    cut(R('\\s'+P+'(?:this\\s|the\\s)?weekend(?=\\s)'),()=>{setD(today.getDay()===6||today.getDay()===0?today:weekdayDate(6,'',today))});
    cut(R('\\s'+P+'(?:the\\s)?end\\sof\\s(?:the\\s|this\\s)?week(?=\\s)'),()=>{setD(today.getDay()===5?today:today.getDay()===6||today.getDay()===0?weekdayDate(5,'',today):weekdayDate(5,'this',today))});
    cut(R('\\s'+P+'this\\sweek(?=\\s)'),()=>{setD(today.getDay()>=5||today.getDay()===0?today:weekdayDate(5,'this',today))});
    cut(R('\\s'+P+'(?:the\\s)?end\\sof\\s(?:the\\s|this\\s)?month(?=\\s)'),()=>{setD(new Date(today.getFullYear(),today.getMonth()+1,0))});
    cut(R('\\s'+P+'next\\smonth(?=\\s)'),()=>{setD(new Date(today.getFullYear(),today.getMonth()+1,1))});
  }
  if(!out._d)cut(R('\\s'+P+'(?:(this|next|coming)\\s)?'+WDRE+per+'(?=\\s)'),(m,mod,w,h)=>{setD(weekdayDate(wdIndex(w),(mod||'').toLowerCase()==='next'?'next':(mod?'this':''),today));if(h)hint=h});
  const fixYear=(y,mo,d)=>{let dt=new Date(y||today.getFullYear(),mo,d);if(!y&&dt<today)dt=new Date(today.getFullYear()+1,mo,d);return dt};
  if(!out._d)cut(R('\\s'+P+'(?:the\\s)?(\\d{1,2})(?:st|nd|rd|th)?\\s(?:of\\s)?'+MORE+'(?:\\s(\\d{4}))?(?=\\s)'),(m,d,mo,y)=>{if(+d<1||+d>31)return false;setD(fixYear(y&&+y,moIndex(mo),+d))});
  if(!out._d)cut(R('\\s'+P+MORE+'\\s(?:the\\s)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s(\\d{4}))?(?=\\s)'),(m,mo,d,y)=>{if(+d<1||+d>31)return false;setD(fixYear(y&&+y,moIndex(mo),+d))});
  if(!out._d)cut(R('\\s'+P+'(\\d{1,2})(?:/(\\d{1,2})(?:/(\\d{2,4}))?|-(\\d{1,2})-(\\d{2,4}))(?=\\s)'),(m,a,b,y,b2,y2)=>{b=b||b2;y=y||y2;
    let mo=ctx.dmy?+b:+a,d=ctx.dmy?+a:+b;if(mo<1||mo>12||d<1||d>31)return false;if(y&&y.length===2)y='20'+y;setD(fixYear(y&&+y,mo-1,d))});
  if(!out._d)cut(R('\\s'+P+'the\\s(\\d{1,2})(?:st|nd|rd|th)(?=\\s)'),(m,d)=>{d=+d;if(d<1||d>31)return false;let dt=new Date(today.getFullYear(),today.getMonth(),d);if(dt<today)dt=new Date(today.getFullYear(),today.getMonth()+1,d);setD(dt)});
  // times
  cut(/\s(?:in\sthe|this|at)\s(morning|afternoon|evening|night)(?=\s)/gi,(m,h)=>{hint=h.toLowerCase()});
  cut(/\s(?:all[\s-]day|the\swhole\sday)(?=\s)/i,()=>{allDay=true});
  cut(R('\\sfor\\s(?:about\\s|around\\s|roughly\\s)?(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|half\\san?)\\s(hours?|hrs?|minutes?|mins?)(\\sand\\sa\\shalf)?(?=\\s)'),(m,n,u,half)=>{
    let k=/^half/i.test(n)?0.5:/^[\d.]+$/.test(n)?parseFloat(n):(NUMW[n.toLowerCase()]||1);if(half)k+=0.5;out.dur=Math.round(k*(/^h/i.test(u)?60:1))});
  const T12='(\\d{1,2})(?::(\\d{2}))?\\s?(am|pm)?';
  cut(R('\\s(?:(from|between|at|@)\\s?)?'+T12+'\\s?(?:-|–|—|to|until|till|and)\\s?'+T12+'(?=\\s)'),(m,pre,h1,m1,a1,h2,m2,a2)=>{
    pre=(pre||'').toLowerCase();
    if(/\sand\s/i.test(m)&&pre!=='between')return false;
    if(!(a1||a2||pre||m1||m2))return false;
    const s0=+h1,e0=+h2,sm=+(m1||0),em=+(m2||0);if(s0>23||e0>23||sm>59||em>59)return false;
    const to24=(h,ap)=>{ap=(ap||'').toLowerCase();if(ap==='pm'&&h<12)return h+12;if(ap==='am'&&h===12)return 0;return h};
    let sa=a1,ea=a2;
    if(!sa&&ea&&s0<=12){const eH=to24(e0,ea);sa=to24(s0,ea)*60+sm>eH*60+em?(ea.toLowerCase()==='pm'?'am':'pm'):ea}
    if(sa&&!ea&&e0<=12){const sH=to24(s0,sa);ea=to24(e0,sa)*60+em<=sH*60+sm?(sa.toLowerCase()==='am'?'pm':'am'):sa}
    let S=sa?to24(s0,sa):s0,E=ea?to24(e0,ea):e0;
    if(!sa&&!ea){if(S<12&&((hint&&hint!=='morning')||(!hint&&S>=1&&S<=7)))S+=12;while(E<12&&E*60+em<=S*60+sm)E+=12}
    out.time=pad(S)+':'+pad(sm);out.end=pad(E)+':'+pad(em);
  });
  const setT=(h,mi,ap)=>{h=+h;mi=+(mi||0);if(h>23||mi>59)return false;ap=(ap||'').toLowerCase();
    if(ap==='pm'&&h<12)h+=12;else if(ap==='am'&&h===12)h=0;
    else if(!ap&&h<=12){if(hint&&hint!=='morning'&&h<12)h+=12;else if(!hint&&h>=1&&h<=7)h+=12;else if(!hint&&h<12)out._bare=true}
    out.time=pad(h)+':'+pad(mi)};
  if(!out.time)cut(/\s(?:at\s|@|by\s|around\s|from\s)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s)/i,(m,h,mi,ap)=>setT(h,mi,ap));
  if(!out.time)cut(/\s(?:at|@|around|by)\s?(\d{1,2}):(\d{2})(?=\s)/i,(m,h,mi)=>setT(h,mi));
  if(!out.time)cut(/\s(?:at|@|around)\s?(\d{1,2})(?:\so'?clock)?(?=\s)/i,(m,h)=>setT(h,0));
  if(!out.time)cut(/\s(\d{1,2}):(\d{2})(?=\s)/,(m,h,mi)=>setT(h,mi));
  if(!out.time)cut(/\s(?:at\s|by\s|around\s)?(noon|midday|midnight)(?=\s)/i,(m,w)=>{out.time=/midn/i.test(w)?'23:59':'12:00'});
  if(!out.time&&hint&&HINT[hint])out.time=HINT[hint];
  if(allDay){out.time='';out.end='';out.dur=0}
  if(out.time&&!out.end&&out.dur)out.end=addMins(out.time,out.dur);
  // "cook dinner at 8" said at 10am means 8pm today, not 8am tomorrow
  if(out._bare&&out.time<'12:00'&&(/\b(?:dinner|supper|tea|drinks|evening|tonight|night|party|date|movie|film|pub|bar)\b/i.test(s)||(!out.due&&out.time<=pad(now.getHours())+':'+pad(now.getMinutes()))))out.time=addMins(out.time,720),out.end=out.end&&addMins(out.end,720);
  if(out.time&&!out.due){const[h,mi]=out.time.split(':').map(Number);const t=new Date(today.getFullYear(),today.getMonth(),today.getDate(),h,mi);out.due=ymd(t>now?today:plus(today,1))}
  out.title=cleanTitle(s);
  out.tags=[...new Set(out.tags)];
  return out;
}

const STOP=new Set(['the','a','an','my','to','task','that','this','for','of','on','in','it','item','please']);
const toks=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(w=>w&&!STOP.has(w));
function score(q,title){
  const a=toks(q),b=toks(title);if(!a.length||!b.length)return 0;let hit=0;
  for(const w of a){if(b.includes(w))hit+=1;else if(b.some(x=>(x.startsWith(w)&&w.length>=3)||(w.startsWith(x)&&x.length>=3)))hit+=0.7}
  return (hit/a.length)*0.75+Math.min(1,hit/b.length)*0.25;
}
function find(q,ctx,min,done){
  let best=null,bs=0;
  for(const t of ctx.tasks||[]){if(!!done!==(t.status==='done'))continue;const sc=score(q,t.title);if(sc>bs){bs=sc;best=t}}
  return bs>=min?best:null;
}
function command(c,ctx){
  const s=stripPolite(c.trim()).replace(/[.!?]+$/,'');let m;
  const done=(q,strict)=>{const t=find(q,ctx,strict?0.55:0.7);if(t)return{type:'complete',id:t.id,title:t.title};return strict?{type:'error',text:'Couldn’t find a task matching “'+q+'”'}:null};
  if((m=s.match(/^(?:mark|set)\s+(.+?)\s+(?:as\s+)?(?:done|complete|completed|finished)$/i))||(m=s.match(/^(?:check|tick|cross)\s+off\s+(.+)$/i))||(m=s.match(/^(?:check|tick|cross)\s+(.+?)\s+off$/i)))return done(m[1],true);
  if((m=s.match(/^(?:i\s+(?:have\s+|'ve\s+)?(?:finished|completed|did|done)|i'm\s+done\s+with|done\s+with|finished|completed)\s+(.+)$/i))||(m=s.match(/^(.+?)\s+is\s+(?:done|finished|complete|completed)$/i))){const r=done(m[1],false);if(r)return r}
  if((m=s.match(/^(?:complete|finish)\s+(.+)$/i))){const t=find(m[1],ctx,0.8);if(t)return{type:'complete',id:t.id,title:t.title}}
  if((m=s.match(/^(?:reopen|uncheck|untick|mark)\s+(.+?)(?:\s+as\s+(?:not\s+done|undone|incomplete|open))?$/i))&&/^(?:reopen|uncheck|untick)|not\s+done|undone|incomplete|open$/i.test(s)){const t=find(m[1],ctx,0.6,true);if(t)return{type:'reopen',id:t.id,title:t.title}}
  if((m=s.match(/^(?:delete|remove|cancel|scratch|drop|get\s+rid\s+of|forget\s+about)\s+(?:the\s+)?(?:task\s+)?(.+?)(?:\s+(?:task|from\s+my\s+list|from\s+the\s+list))?$/i))){const t=find(m[1],ctx,0.8);if(t)return{type:'delete',id:t.id,title:t.title}}
  if((m=s.match(/^(?:move|push|postpone|reschedule|change|shift|bump|delay)\s+(.+?)\s+(?:to|until|till|for)\s+(.+)$/i))){
    const t=find(m[1],ctx,0.6);
    if(t){const pg=pageByName(m[2],ctx.pages||[]);if(pg)return{type:'move',id:t.id,title:t.title,page:pg.id};
      const d=parseOne('x '+m[2],ctx);
      if(d._d||d.time){const time=d.time||t.time||'';let end=d.time?(d.end||(d.dur?addMins(d.time,d.dur):(t.time&&t.end?addMins(d.time,minsBetween(t.time,t.end)):''))):(t.end||'');
        return{type:'reschedule',id:t.id,title:t.title,due:d._d?d.due:(t.due||d.due),time,end:time?end:''}}}
  }
  return null;
}
const VERBS='call|ring|phone|text|email|e-mail|message|msg|ping|buy|get|grab|pick|book|pay|send|order|schedule|reschedule|arrange|make|clean|wash|finish|write|read|fix|repair|cancel|renew|take|bring|meet|see|visit|go|drop|collect|sign|submit|tidy|cook|bake|prep|prepare|reply|respond|ask|tell|remind|feed|walk|mow|hoover|vacuum|do|learn|watch|listen|download|install|chase|contact|invite|thank|confirm|transfer|sell|donate|apply|register|refill|recycle|vacuum|organise|organize|research|find|start|move|put|follow|clear|empty|deliver|ship|post|print|charge|update|review|check|plan|sort|return|pack|unpack|wrap|water';
const AND_VERB=new RegExp('\\s*,?\\s+and\\s+(?=(?:(?:i\\s+)?(?:need|have|got)\\s+to\\s+|remind\\s+me\\s+to\\s+|don\'?t\\s+forget\\s+to\\s+|remember\\s+to\\s+|also\\s+)?(?:'+VERBS+')\\b)','i');
// "Buy milk and call the dentist tomorrow" -> two tasks. Only split where both sides look like a full task:
// the left has 2+ words and doesn't end in a particle ("pick up and drop off"), the right has 2+ words ("buy salt and water").
function splitAnd(c){
  const re=new RegExp(AND_VERB.source,'gi'),cuts=[];let m;
  while((m=re.exec(c))){if(m.index>0)cuts.push([m.index,m.index+m[0].length]);if(!m[0].length)re.lastIndex++}
  const parts=[];let start=0;
  cuts.forEach(([a,b],i)=>{
    const left=c.slice(start,a).trim(),right=c.slice(b,i+1<cuts.length?cuts[i+1][0]:c.length).trim();
    const lw=left.split(/\s+/),rw=right.split(/\s+/);
    if(lw.length>=2&&rw.length>=2&&!/^(?:up|off|out|in|on|down|over|back|away|around)$/i.test(lw[lw.length-1])){parts.push(left);start=b}
  });
  parts.push(c.slice(start).trim());return parts.filter(Boolean);
}
function split(text){
  return String(text||'').replace(/\b([ap])\.m\./gi,'$1m').split(/\s*(?:\n+|;|[.!?](?:\s+|$)|,?\s+(?:and\s+then|and\s+also|then\s+also|then|also|plus)\s+)\s*/i).map(x=>x.trim()).filter(Boolean).flatMap(splitAnd);
}
/* shopping lists: every comma and "and" is a new item, except in common pairs */
const PAIRS=['mac and cheese','macaroni and cheese','fish and chips','salt and vinegar','sweet and sour','bread and butter','peanut butter and jelly','pb and j','half and half','cookies and cream','salt and pepper','oil and vinegar','rice and beans','chips and dip','strawberries and cream','ham and cheese','cheese and onion','pen and paper','soy and ginger','sour cream and onion'];
const isShop=p=>!!p&&(p.kind==='shop'||(!p.kind&&/\b(?:grocer(?:y|ies)|shopping|shop|supermarket|food shop)\b/i.test(String(p.name||''))));
function shopItems(text){
  let s=String(text||'');
  PAIRS.forEach((p,i)=>{s=s.replace(new RegExp('\\b'+p.replace(/ and /,'\\s+and\\s+')+'\\b','gi'),m=>m.replace(/\s+and\s+/i,' \u0001'+i+' '))});
  return s.split(/\s*(?:,|;|\s+and\s+|\s+plus\s+|\s+&\s+|\n)\s*/i).map(x=>x.replace(/ \u0001\d+ /g,' and ').replace(/^(?:(?:we|i)\s+need\s+|need\s+|buy\s+|get\s+|grab\s+|pick\s+up\s+)/i,'').replace(/^(?:some|a few|a couple of|more|another|also|then|a|an)\s+/i,'').replace(/[.!?]+$/,'').trim()).filter(Boolean).map(x=>x[0].toUpperCase()+x.slice(1));
}
function listSplit(c){
  const parts=c.split(/\s*,\s*/).filter(Boolean);
  if(parts.length>1){const last=parts.pop();parts.push(...last.split(/\s+and\s+/i).filter(Boolean))}
  return parts;
}
function parse(text,ctx){
  ctx=Object.assign({pages:[],tasks:[],now:new Date(),dmy:false},ctx||{});
  const out=[];
  for(const c of split(text)){
    const cmd=command(c,ctx);if(cmd){out.push(cmd);continue}
    const probe=parseOne(c,ctx),pg=(ctx.pages||[]).find(p=>p.id===(probe.page||(!probe.newPage&&ctx.cur)));
    if(probe.title&&(isShop(pg)||(probe.newPage&&isShop({name:probe.newPage})))){
      // the page phrase was already taken off the title; pull items back out of the raw words
      const raw=(stripLead(c).replace(/^\s*(?:grocer(?:y|ies)|shopping)(?:\s(?:list|page))?\s*:\s*/i,'').replace(new RegExp('\\s(?:to|on|in|into|onto|for)\\s(?:my\\s|the\\s|our\\s)?(?:'+[pg&&pg.name,probe.newPage,'groceries','grocery','shopping'].filter(Boolean).map(reEsc).join('|')+')s?(?:\\s(?:list|page))?\\s*$','i'),'').replace(new RegExp('^\\s*'+(pg?reEsc(String(pg.name||'')):'@@')+'\\s*:\\s*','i'),''));
      for(const it of shopItems(stripLead(raw)))out.push({type:'add',title:it,due:'',time:'',end:'',dur:0,pri:0,tags:[],page:probe.page||(probe.newPage?'':ctx.cur||''),newPage:probe.newPage||'',cal:false,shop:true});
      continue;
    }
    const group=[];
    for(const p of listSplit(c)){
      const a=parseOne(p,ctx);
      if(!a.title){const g=group[group.length-1];if(g){for(const k of ['due','time','end','dur','page','newPage'])if(a[k])g[k]=a[k];if(a.pri)g.pri=a.pri;if(a.cal)g.cal=true;g.tags=[...new Set(g.tags.concat(a.tags))]}continue}
      group.push(a);
    }
    if(group.length>1){const last=group[group.length-1];for(const g of group.slice(0,-1)){for(const k of ['due','time','end','page','newPage'])if(!g[k]&&last[k])g[k]=last[k];if(last.cal)g.cal=true}}
    out.push(...group);
  }
  return out.map(a=>{delete a._d;delete a._bare;return a});
}
function fmtTime(t){if(!/^\d\d:\d\d$/.test(t||''))return '';const[h,m]=t.split(':').map(Number);return new Date(2000,0,1,h,m).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}
function fmtRange(a,b){const s=fmtTime(a);if(!s)return '';const e=fmtTime(b);if(!e)return s;const sp=s.match(/\s?([AaPp]\.?[Mm]\.?)$/),ep=e.match(/\s?([AaPp]\.?[Mm]\.?)$/);return (sp&&ep&&sp[1]===ep[1]?s.slice(0,-sp[0].length):s)+'–'+e}
function fmtDate(d,now){
  if(!/^\d{4}-\d\d-\d\d$/.test(d||''))return '';now=now||new Date();
  const[y,m,dd]=d.split('-').map(Number);const dt=new Date(y,m-1,dd),k=Math.round((dt-day0(now))/864e5);
  if(k===0)return 'Today';if(k===1)return 'Tomorrow';if(k===-1)return 'Yesterday';
  if(k>1&&k<7)return dt.toLocaleDateString(undefined,{weekday:'long'});
  return dt.toLocaleDateString(undefined,{month:'short',day:'numeric',...(y!==now.getFullYear()?{year:'numeric'}:{})});
}
const PRIN=['','Low','Medium','High','Urgent'];
function describe(a,pages){
  const pg=id=>{const p=(pages||[]).find(x=>x.id===id);return p?(p.name||'Untitled'):''};
  const when=[fmtDate(a.due),fmtRange(a.time,a.end)].filter(Boolean).join(' ')+(!a.end&&a.dur?' ('+(a.dur%60?a.dur+' min':(a.dur/60)+' hr')+')':'');
  if(a.type==='add')return [a.title,when,PRIN[a.pri]||'',a.page?pg(a.page):a.newPage?a.newPage+' (new page)':'',...(a.tags||[]).map(t=>'#'+t),a.cal?'+ Calendar':''].filter(Boolean).join(' · ');
  if(a.type==='complete')return 'Check off: '+a.title;
  if(a.type==='reopen')return 'Reopen: '+a.title;
  if(a.type==='delete')return 'Delete: '+a.title;
  if(a.type==='move')return 'Move '+a.title+' to '+pg(a.page);
  if(a.type==='reschedule')return 'Reschedule '+a.title+' → '+(when||'no date');
  return a.text||'';
}
/* iCalendar (.ics) for Apple Calendar and others */
const icsText=s=>String(s==null?'':s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1');
const fold=l=>{let o='';while(l.length>74){o+=l.slice(0,74)+'\r\n ';l=l.slice(74)}return o+l};
function ics(tasks,opt){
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
return{parse,isShop,shopItems,describe,fmtTime,fmtRange,fmtDate,ics,ymd,addMins,minsBetween};
})();
if(typeof window!=='undefined')window.TaskNLP=TaskNLP;
if(typeof module!=='undefined'&&module.exports)module.exports=TaskNLP;
/* ---------- Tasks: widget, Siri and quick add for Scriptable ---------- */
const STORE='tasks.session.v1';
const COL={bg:new Color('#151517'),ink:new Color('#ecebe8'),mut:new Color('#a1a1a9'),dim:new Color('#6f6f78'),red:new Color('#ff6b6b'),acc:new Color('#7c9cff')};
const PRIC=['#6f6f78','#69db7c','#ffd43b','#ffa94d','#ff6b6b'];
const fm=FileManager.local();
const cachePath=fm.joinPath(fm.documentsDirectory(),'tasks-widget-cache.json');
const uid=p=>p+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);

function getSession(){try{return Keychain.contains(STORE)?JSON.parse(Keychain.get(STORE)):null}catch(e){return null}}
function setSession(s){if(s)Keychain.set(STORE,JSON.stringify(s));else if(Keychain.contains(STORE))Keychain.remove(STORE)}
function keepSession(r){const s={access_token:r.access_token,refresh_token:r.refresh_token,expires_at:r.expires_at||Math.floor(Date.now()/1000)+(r.expires_in||3600),user:{id:r.user.id,email:r.user.email}};setSession(s);return s}

async function http(path,{method='GET',body,token,prefer}={}){
  const req=new Request(CONFIG.url.replace(/\/$/,'')+path);
  req.method=method;req.timeoutInterval=20;
  const h={apikey:CONFIG.key,'Content-Type':'application/json'};
  if(token)h.Authorization='Bearer '+token;
  if(prefer)h.Prefer=prefer;
  req.headers=h; // assign once: Scriptable ignores changes made to req.headers after it is set
  if(body!==undefined)req.body=JSON.stringify(body);
  const txt=await req.loadString();
  const code=(req.response&&req.response.statusCode)||0;
  if(code>=400){let m=txt;try{const j=JSON.parse(txt);m=j.msg||j.message||j.error_description||j.error||txt}catch(e){}const err=new Error(m||('Error '+code));err.code=code;throw err}
  try{return txt?JSON.parse(txt):null}catch(e){return null}
}
async function token(){
  let s=getSession();if(!s)return null;
  if(s.expires_at-90>Date.now()/1000)return s.access_token;
  try{s=keepSession(await http('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token}}));return s.access_token}
  catch(e){if(e.code===400||e.code===401){setSession(null);return null}throw e}
}
async function signIn(){
  for(let i=0;i<3;i++){
    const a=new Alert();a.title='Sign in to Tasks';a.message=i?'That didn’t work. Check your email and password and try again.':'Use the same email and password as the Tasks app.';
    a.addTextField('Email',getSession.lastEmail||'');a.addSecureTextField('Password');a.addAction('Sign in');a.addCancelAction('Cancel');
    if(await a.present()===-1)return false;
    const email=a.textFieldValue(0).trim(),password=a.textFieldValue(1);getSession.lastEmail=email;
    if(!email||!password)continue;
    try{keepSession(await http('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}));return true}
    catch(e){if(i===2)await say('Couldn’t sign in: '+e.message)}
  }
  return false;
}
async function say(msg){const a=new Alert();a.title='Tasks';a.message=msg;a.addAction('OK');await a.present()}

async function loadItems(openOnly){
  const t=await token();if(!t)throw Object.assign(new Error('signed-out'),{signedOut:true});
  let rows;
  // the widget only needs pages and unfinished tasks, so finished ones (which pile up over time) aren't downloaded
  if(openOnly){try{rows=await http('/rest/v1/items?select=id,data&or=(data->>k.eq.p,data->>status.neq.done)&limit=5000',{token:t})}catch(e){if(e.code!==400)throw e}}
  if(!rows)rows=await http('/rest/v1/items?select=id,data&limit=5000',{token:t});
  const pages={},tasks={};
  for(const r of rows||[]){const v=r.data;if(!v||typeof v!=='object')continue;const o=Object.assign({},v,{id:r.id});if(v.k==='p')pages[r.id]=o;else if(v.k==='t')tasks[r.id]=o}
  writeCache({pages,tasks});
  return{pages,tasks};
}
function writeCache(d){try{fm.writeString(cachePath,JSON.stringify({pages:d.pages,tasks:d.tasks,at:Date.now()}))}catch(e){}}
function loadCache(){try{return fm.fileExists(cachePath)?JSON.parse(fm.readString(cachePath)):null}catch(e){return null}}
async function save(id,data){const t=await token();const me=getSession().user.id;
  await http('/rest/v1/items',{method:'POST',token:t,prefer:'resolution=merge-duplicates,return=minimal',body:[{id,user_id:me,data,updated_at:new Date().toISOString()}]})}
async function remove(id){const t=await token();await http('/rest/v1/items?id=eq.'+encodeURIComponent(id),{method:'DELETE',token:t,prefer:'return=minimal'})}
const strip=o=>{const c=Object.assign({},o);delete c.id;return c};
const pageList=pages=>Object.values(pages).sort((a,b)=>(a.order||0)-(b.order||0)||(a.created||0)-(b.created||0));

async function addToCalendar(t,pageName){
  try{
    const ev=new CalendarEvent();ev.title=t.title;ev.calendar=await Calendar.defaultForEvents();
    const[y,m,d]=t.due.split('-').map(Number);
    if(t.time){const[h,mi]=t.time.split(':').map(Number);ev.startDate=new Date(y,m-1,d,h,mi);let mins=30;if(/^\d\d:\d\d$/.test(t.end||''))mins=TaskNLP.minsBetween(t.time,t.end);else if(+t.dur>0)mins=+t.dur;ev.endDate=new Date(y,m-1,d,h,mi+mins)}
    else{ev.isAllDay=true;ev.startDate=new Date(y,m-1,d);ev.endDate=new Date(y,m-1,d,23,59)}
    ev.notes=['From Tasks',pageName?'Page: '+pageName:''].filter(Boolean).join('\n');
    ev.save();return true;
  }catch(e){return false}
}

function whenText(d){const f=TaskNLP.fmtDate(d);return /^(Today|Tomorrow|Yesterday)$/.test(f)?f.toLowerCase():f}
async function handleSay(text,cur){
  const data=await loadItems();const{pages,tasks}=data;
  const ctx={cur:cur&&pages[cur]?cur:'',pages:pageList(pages).map(p=>({id:p.id,name:String(p.name||''),kind:p.kind||''})),tasks:Object.values(tasks).filter(t=>pages[t.page]).map(t=>({id:t.id,title:String(t.title||''),status:t.status==='done'?'done':t.status||'todo',due:t.due||'',time:t.time||'',end:t.end||''})),dmy:!/US$/i.test(Device.locale()||'')};
  const acts=TaskNLP.parse(text,ctx);
  if(!acts.length)return 'I didn’t catch a task in that.';
  const msgs=[],shopAdded=[];
  const pageMax=pid=>{const os=Object.values(tasks).filter(t=>t.page===pid).map(t=>+t.order||0);return os.length?Math.max(...os):0};
  const pageMin=pid=>{const os=Object.values(tasks).filter(t=>t.page===pid).map(t=>+t.order||0);return os.length?Math.min(...os):0};
  async function newPage(name){const ps=pageList(pages);const id=uid('p');const p={k:'p',name,...(TaskNLP.isShop({name})?{kind:'shop'}:{}),color:ps.length%8,view:'list',order:ps.length?Math.max(...ps.map(x=>+x.order||0))+1:0,created:Date.now()};await save(id,p);pages[id]=Object.assign(p,{id});return id}
  async function defaultPage(){const ps=pageList(pages);const inbox=ps.find(p=>/^inbox$/i.test(p.name||''));if(inbox)return inbox.id;if(ps.length)return ps[0].id;return newPage('Inbox')}
  for(const a of acts){
    try{
      if(a.type==='error'){msgs.push(a.text);continue}
      if(a.type==='add'){
        let pid=a.page&&pages[a.page]?a.page:'';
        if(!pid&&a.newPage){const ex=pageList(pages).find(p=>String(p.name||'').toLowerCase()===a.newPage.toLowerCase());pid=ex?ex.id:await newPage(a.newPage)}
        if(!pid)pid=await defaultPage();
        if(a.shop||TaskNLP.isShop(pages[pid])){
          const same=Object.values(tasks).find(t=>t.page===pid&&String(t.title||'').toLowerCase()===a.title.toLowerCase());
          if(same&&same.status!=='done'){msgs.push(a.title+' is already on '+(pages[pid].name||'the list'));continue}
          if(same){same.status='todo';same.doneAt=null;same.order=pageMax(pid)+1;await save(same.id,strip(same))}
          else{const id=uid('t');const t={k:'t',page:pid,title:a.title,status:'todo',pri:0,due:'',tags:[],notes:'',subs:[],created:Date.now(),order:pageMax(pid)+1};await save(id,t);tasks[id]=Object.assign(t,{id})}
          shopAdded.push([a.title,pid]);continue;
        }
        const id=uid('t');const t={k:'t',page:pid,title:a.title,status:'todo',pri:a.pri||0,due:a.due||'',time:a.time||'',end:a.end||'',dur:a.dur||0,tags:a.tags||[],notes:'',subs:[],created:Date.now(),order:pageMin(pid)-1};
        await save(id,t);tasks[id]=Object.assign(t,{id});
        let m='Added '+a.title+(a.due?' for '+whenText(a.due)+(a.time?(a.end?', '+TaskNLP.fmtRange(a.time,a.end):' at '+TaskNLP.fmtTime(a.time)):''):'');
        if(a.cal){if(!a.due)m+=', but it needs a date to go on your calendar';else if(await addToCalendar(t,pages[pid].name))m+=' and put it on your calendar';else m+=', but I couldn’t add it to your calendar';}
        msgs.push(m);continue;
      }
      const t=tasks[a.id];if(!t)continue;
      if(a.type==='complete'){t.status='done';t.doneAt=Date.now();await save(t.id,strip(t));msgs.push('Checked off '+t.title)}
      else if(a.type==='reopen'){t.status='todo';t.doneAt=null;await save(t.id,strip(t));msgs.push('Reopened '+t.title)}
      else if(a.type==='delete'){await remove(t.id);delete tasks[t.id];msgs.push('Deleted '+t.title)}
      else if(a.type==='move'){t.page=a.page;t.order=pageMin(a.page)-1;await save(t.id,strip(t));msgs.push('Moved '+t.title+' to '+(pages[a.page].name||'that page'))}
      else if(a.type==='reschedule'){t.due=a.due||'';t.time=a.time||'';t.end=a.end||'';await save(t.id,strip(t));msgs.push('Moved '+t.title+' to '+(whenText(t.due)||'no date')+(t.time?(t.end?', '+TaskNLP.fmtRange(t.time,t.end):' at '+TaskNLP.fmtTime(t.time)):''))}
    }catch(e){msgs.push('Couldn’t save “'+(a.title||'that')+'”: '+e.message)}
  }
  writeCache({pages,tasks});
  if(shopAdded.length){const n=shopAdded.map(x=>x[0]);msgs.unshift('Added '+(n.length>2?n.slice(0,-1).join(', ')+' and '+n[n.length-1]:n.join(' and '))+' to '+(pages[shopAdded[0][1]].name||'your list'))}
  return msgs.join('. ')+'.';
}

/* ---------- widget ---------- */
function pickTasks(data,param){
  const{pages,tasks}=data,today=TaskNLP.ymd(new Date()),week=TaskNLP.ymd(new Date(Date.now()+7*864e5));
  const open=Object.values(tasks).filter(t=>t.status!=='done'&&pages[t.page]);
  if(param){
    const pg=pageList(pages).find(p=>String(p.name||'').toLowerCase()===param.toLowerCase());
    if(pg){const shop=TaskNLP.isShop(pg),l=open.filter(t=>t.page===pg.id).sort((a,b)=>(+a.order||0)-(+b.order||0));return{title:pg.name||'Untitled',list:l,count:l.length,label:shop?'to buy':'open',page:pg.id,shop}}
  }
  // every open task (shopping lists aside): soonest due first, then the ones with no date, most important first
  const pOrd=id=>+((pages[id]||{}).order)||0;
  const by=(a,b)=>String(a.due).localeCompare(String(b.due))||String(a.time||'99').localeCompare(String(b.time||'99'))||(b.pri|0)-(a.pri|0);
  const undated=(a,b)=>(b.pri|0)-(a.pri|0)||pOrd(a.page)-pOrd(b.page)||(+a.order||0)-(+b.order||0);
  const tasksOnly=open.filter(t=>!TaskNLP.isShop(pages[t.page]));
  const dated=tasksOnly.filter(t=>t.due).sort(by),none=tasksOnly.filter(t=>!t.due).sort(undated);
  const nDue=dated.filter(t=>t.due<=today).length;
  return{title:nDue?'Today':'Tasks',list:dated.concat(none),count:nDue||tasksOnly.length,label:nDue?'due':'open',all:true};
}
function rightLabel(t){
  const today=TaskNLP.ymd(new Date());
  if(t.due&&t.due<today)return{text:'Overdue',color:COL.red};
  if(t.due===today)return{text:t.time?TaskNLP.fmtRange(t.time,t.end):'Today',color:t.time?COL.acc:COL.mut};
  if(t.due){let d=TaskNLP.fmtDate(t.due);d=d==='Tomorrow'?'Tmrw':/^[A-Z][a-z]+day$/.test(d)?d.slice(0,3):d;return{text:d+(t.time?' '+TaskNLP.fmtTime(t.time):''),color:COL.mut}}
  return{text:'',color:COL.mut};
}
// every 15 minutes in the day; overnight (11pm to 6am) wait until 6am
function nextRefresh(){const n=new Date(),h=n.getHours();if(h>=23||h<6){const six=new Date(n);six.setHours(6,0,0,0);if(six<=n)six.setDate(six.getDate()+1);return six}return new Date(n.getTime()+15*60000)}
function txt(stack,s,size,color,weight){const t=stack.addText(String(s));t.font=weight==='bold'?Font.boldSystemFont(size):weight==='semi'?Font.semiboldSystemFont(size):Font.systemFont(size);t.textColor=color;t.lineLimit=1;return t}
function buildWidget(data,family,param,note){
  const w=new ListWidget();w.url=CONFIG.site;w.refreshAfterDate=nextRefresh();
  if(!/^accessory/.test(family)){w.backgroundColor=COL.bg;w.setPadding(14,14,12,14)}
  if(!data){
    if(family==='accessoryInline'){w.addText('Tasks: open Scriptable to sign in');return w}
    txt(w,'Tasks',family==='accessoryCircular'?11:15,COL.ink,'bold');w.addSpacer(4);
    const m=w.addText(note||'Open Scriptable and run this script to sign in.');m.font=Font.systemFont(12);m.textColor=COL.mut;return w;
  }
  const pick=pickTasks(data,param);
  w.url=runUrl({action:'tick',p:param}); // tap the widget: tick-off list (rows and the title have their own taps)
  if(family==='accessoryCircular'){
    w.addSpacer();const n=w.addText(String(pick.count));n.font=Font.boldSystemFont(22);n.centerAlignText();
    const l=w.addText(pick.label);l.font=Font.systemFont(10);l.centerAlignText();w.addSpacer();return w;
  }
  if(family==='accessoryInline'){w.addText(pick.count+' '+pick.label+(pick.list[0]?' · '+pick.list[0].title:''));return w}
  if(family==='accessoryRectangular'){
    txt(w,pick.all?(pick.label==='due'?pick.count+' due today':pick.count?pick.count+' open task'+(pick.count>1?'s':''):'Tasks'):pick.count+' '+pick.label+' · '+pick.title,12,Color.white(),'bold');
    for(const t of pick.list.slice(0,2)){const r=rightLabel(t);txt(w,'○ '+t.title+(r.text&&r.text!=='Today'?' · '+r.text:''),12,Color.white())}
    if(!pick.list.length)txt(w,pick.shop?'Nothing to buy':'All clear',12,Color.white());
    return w;
  }
  const rows=family==='small'?4:family==='medium'?4:family==='extraLarge'?12:11;
  const head=w.addStack();head.centerAlignContent();
  if(family!=='small')head.url=pick.page?CONFIG.site+'#'+encodeURIComponent(pick.page):CONFIG.site;
  txt(head,pick.title,family==='small'?14:15,COL.ink,'bold');head.addSpacer();
  txt(head,pick.count?pick.count+' '+pick.label:'',12,pick.label==='due'&&pick.list.some(t=>t.due<TaskNLP.ymd(new Date()))?COL.red:COL.mut,'semi');
  if(family!=='small'){
    head.addSpacer(10);
    const add=head.addStack();add.url=addUrl(pick.page);add.size=new Size(28,28);add.cornerRadius=14;add.backgroundColor=COL.acc;add.centerAlignContent();
    const pi=add.addImage(SFSymbol.named('plus').image);pi.imageSize=new Size(13,13);pi.tintColor=new Color('#10131f');
  }
  w.addSpacer(family==='small'?6:8);
  const list=pick.list.slice(0,rows);
  if(!list.length){const e=w.addText(pick.all?'All clear. Nothing to do.':pick.shop?'Nothing to buy.':'Nothing on this page.');e.font=Font.systemFont(13);e.textColor=COL.mut}
  for(const t of list){
    const row=w.addStack();row.centerAlignContent();row.spacing=7;
    if(family!=='small')row.url=runUrl({action:'done',id:t.id,p:param});
    const sym=SFSymbol.named(t.pri>=3?'exclamationmark.circle':'circle');const im=row.addImage(sym.image);im.imageSize=new Size(13,13);im.tintColor=new Color(PRIC[t.pri|0]||PRIC[0]);
    txt(row,t.title,family==='small'?12:13,COL.ink);
    if(family!=='small'){row.addSpacer();const r=rightLabel(t);if(r.text)txt(row,r.text,11,r.color,'semi');else if(pick.all&&data.pages[t.page])txt(row,data.pages[t.page].name||'',11,COL.dim)}
    w.addSpacer(family==='small'?4:5);
  }
  w.addSpacer();
  if(family==='large'||family==='extraLarge'){const f=w.addText((note?note+' · ':'')+'Updated '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));f.font=Font.systemFont(10);f.textColor=COL.dim}
  return w;
}
async function widgetData(){
  // several widgets (home screen, lock screen, Groceries) refresh together: share one download for 3 minutes
  const c0=loadCache();if(c0&&c0.at&&Date.now()-c0.at<180000&&getSession())return{data:c0};
  try{return{data:await loadItems(true)}}
  catch(e){if(e.signedOut)return{data:null};const c=loadCache();const why=String(e.message||e).slice(0,90);return{data:c,note:c?'Offline':'Couldn’t connect: '+why,error:why}}
}

/* ---------- main ---------- */
/* ---------- self-update: fetch the newest script from your Tasks site ---------- */
const updPath=fm.joinPath(fm.documentsDirectory(),'tasks-update-check.json');
async function selfUpdate(force){
  try{
    let last=0;try{if(fm.fileExists(updPath))last=JSON.parse(fm.readString(updPath)).at||0}catch(e){}
    if(!force&&Date.now()-last<6*3600e3)return false;
    try{fm.writeString(updPath,JSON.stringify({at:Date.now()}))}catch(e){}
    const base=CONFIG.site.replace(/[?#].*$/,'').replace(/[^/]*$/,'');
    // check a 14-byte version file first; only download the full script when there is something new
    try{const vr=new Request(base+'widget-version.txt?v='+Date.now());vr.timeoutInterval=8;const v=(await vr.loadString()).trim();
      if(vr.response&&vr.response.statusCode===200&&/^\d{14}$/.test(v)&&!(v>SCRIPT_VERSION))return false}catch(e){}
    const r=new Request(base+'widget.js?v='+Date.now());r.timeoutInterval=8;
    const src=await r.loadString();
    if(!r.response||r.response.statusCode!==200)return false;
    const m=src.match(/const SCRIPT_VERSION="(\d{14})"/);
    if(!m||!(m[1]>SCRIPT_VERSION))return false;
    // placeholder names are built in pieces so filling in your settings never rewrites them here
    const P=n=>'__'+n+'__',PU=P('SUPABASE'+'_URL'),PK=P('SUPABASE'+'_KEY'),PS=P('SITE'+'_URL');
    if(src.indexOf(PU)<0||src.indexOf('const TaskNLP=')<0||src.indexOf('async function main()')<0)return false;
    const filled=src.split(PU).join(CONFIG.url).split(PK).join(CONFIG.key).split(PS).join(CONFIG.site);
    const path=module.filename;if(!path)return false;
    const fw=path.indexOf('Mobile Documents')>=0?FileManager.iCloud():FileManager.local();
    fw.writeString(path,filled);
    return m[1];
  }catch(e){return false}
}
function runUrl(q){let n='Tasks';try{n=Script.name()||n}catch(e){}return 'scriptable:///run/'+encodeURIComponent(n)+'?'+Object.keys(q).filter(k=>q[k]).map(k=>k+'='+encodeURIComponent(q[k])).join('&')}
function addUrl(pid){return runUrl({action:'add',page:pid||''})}
function closeApp(){try{if(typeof App!=='undefined'&&App.close)App.close()}catch(e){}}
async function quickAdd(pid){
  if(!getSession()&&!(await signIn())){closeApp();return}
  let pg=null;if(pid){const c=loadCache();pg=c&&c.pages&&c.pages[pid]||null}
  const shop=pg&&TaskNLP.isShop(pg);
  const a=new Alert();a.title=pg?'Add to '+(pg.name||'list'):'New task';
  a.message=shop?'Add one or several: “milk, eggs and bread”. You can also use the keyboard’s microphone.':'Write it naturally, e.g. “Call mom tomorrow at 3pm and buy milk”. You can also use the keyboard’s microphone.';
  a.addTextField(shop?'What do you need?':'What needs doing?');a.addAction('Add');a.addAction('Speak instead');a.addCancelAction('Cancel');
  const i=await a.present();let text='';
  if(i===0)text=a.textFieldValue(0);else if(i===1){try{text=await Dictation.start()}catch(e){text=''}}
  if(text&&text.trim()){let msg;try{msg=await handleSay(text,pid)}catch(e){msg=e.signedOut?'Please sign in again: run the Tasks script in Scriptable.':'Couldn’t reach your tasks: '+e.message}await say(msg)}
  await selfUpdate(false);
  closeApp();
}
/* tap a task on the widget: tick it off, then show the list so more can be ticked (or undone) */
async function tickSheet(param,firstId){
  if(!getSession()&&!(await signIn())){closeApp();return}
  let data;try{data=await loadItems(true)}catch(e){await say(e.signedOut?'Please sign in again: run the Tasks script in Scriptable.':'Couldn’t reach your tasks: '+e.message);closeApp();return}
  const{tasks}=data,pick=pickTasks(data,param),list=pick.list.slice(0,60),pending=[];let note='',addAfter=false;
  const tbl=new UITable();tbl.showSeparators=true;
  async function toggle(t){const done=t.status!=='done';t.status=done?'done':'todo';t.doneAt=done?Date.now():null;
    note=(done?(pick.shop?'Got ':'Ticked off ')+t.title+'. Tap again to undo.':'Put back '+t.title+'.');
    try{await save(t.id,strip(t))}catch(e){t.status=done?'todo':'done';t.doneAt=null;note='Couldn’t save '+t.title+': '+e.message}draw()}
  function draw(){
    tbl.removeAllRows();
    const h=new UITableRow();h.isHeader=true;h.height=64;
    const hc=h.addText(pick.title,note||(pick.shop?'Tap items as they go in the basket.':'Tap a task to tick it off.'));hc.titleFont=Font.boldSystemFont(22);hc.subtitleFont=Font.systemFont(13);hc.subtitleColor=Color.gray();tbl.addRow(h);
    if(!list.length){const r=new UITableRow();r.addText(pick.shop?'Nothing to buy.':'All clear.').titleColor=Color.gray();tbl.addRow(r)}
    for(const t of list){
      const r=new UITableRow();r.height=54;r.dismissOnSelect=false;const done=t.status==='done';
      const ic=r.addText(done?'✓':'○');ic.widthWeight=10;ic.titleFont=Font.boldSystemFont(22);ic.titleColor=done?Color.green():new Color(PRIC[t.pri|0]||PRIC[0]);
      const sub=done?(pick.shop?'In the basket':'Done'):rightLabel(t).text;
      const tc=r.addText(t.title,sub||null);tc.widthWeight=90;tc.titleFont=Font.systemFont(17);if(done)tc.titleColor=Color.gray();if(sub)tc.subtitleColor=done?Color.green():Color.gray();
      r.onSelect=()=>{pending.push(toggle(t));draw();tbl.reload()};
      tbl.addRow(r);
    }
    const ad=new UITableRow();ad.height=50;ad.dismissOnSelect=true;const ac=ad.addText(pick.shop?'＋  Add items':'＋  Add a task');ac.titleColor=new Color('#7c9cff');ad.onSelect=()=>{addAfter=true};tbl.addRow(ad);
    tbl.reload();
  }
  if(firstId&&tasks[firstId]){const t=tasks[firstId];if(!list.some(x=>x.id===t.id))list.unshift(t);if(t.status!=='done')pending.push(toggle(t))}
  draw();
  await tbl.present(false);
  await Promise.all(pending);
  writeCache(data);
  if(addAfter){await quickAdd(pick.page);return}
  closeApp();
}
async function main(){
  if(/PASTE|__SUPABASE/.test(CONFIG.url+CONFIG.key)){await say('This script is missing your Supabase details. Copy it again from Settings in the Tasks app.');return}
  const input=(args.shortcutParameter&&String(args.shortcutParameter))||(args.plainTexts&&args.plainTexts[0])||(args.queryParameters&&args.queryParameters.say)||'';
  const qp=args.queryParameters||{};
  if(!config.runsInWidget&&qp.action==='add'){await quickAdd(qp.page||'');return}
  if(!config.runsInWidget&&(qp.action==='done'||qp.action==='tick')){await tickSheet(qp.p||'',qp.action==='done'?qp.id:'');await selfUpdate(false);return}
  if(config.runsInWidget){
    await selfUpdate(false);
    const{data,note}=await widgetData();
    Script.setWidget(buildWidget(data,config.widgetFamily||'medium',(args.widgetParameter||'').trim(),note));return;
  }
  if(input){
    if(!getSession()){if(config.runsInApp&&!config.runsWithSiri){if(!(await signIn()))return}else{Script.setShortcutOutput('Open Scriptable and run the Tasks script once to sign in.');return}}
    let msg;try{msg=await handleSay(input)}catch(e){msg=e.signedOut?'Open Scriptable and run the Tasks script once to sign in.':'Couldn’t reach your tasks: '+e.message}
    Script.setShortcutOutput(msg);
    if(config.runsInApp&&!config.runsWithSiri&&!args.shortcutParameter)await say(msg);
    await selfUpdate(false);
    return;
  }
  const updated=await selfUpdate(true);
  if(updated){await say('Tasks was updated to the latest version. Run it again to use the new features.');return}
  if(!getSession()){if(!(await signIn()))return;await say('Signed in. Now add a Scriptable widget to your home screen and choose this script.')}
  while(true){
    const s=getSession();if(!s)return;
    const a=new Alert();a.title='Tasks';a.message='Signed in as '+(s.user.email||'you');
    ['Speak a task','Type a task','Preview widget','Preview lock screen widget','Open Tasks app','Sign out'].forEach(x=>a.addAction(x));a.addCancelAction('Done');
    const i=await a.present();
    if(i===-1)return;
    if(i===0||i===1){
      let text='';
      if(i===0){try{text=await Dictation.start()}catch(e){text=''}}
      else{const b=new Alert();b.title='Add a task';b.message='Write it naturally, e.g. “Call mom tomorrow at 3pm”.';b.addTextField('What needs doing?');b.addAction('Add');b.addCancelAction('Cancel');if(await b.present()!==-1)text=b.textFieldValue(0)}
      if(text.trim()){let msg;try{msg=await handleSay(text)}catch(e){msg='Couldn’t reach your tasks: '+e.message}await say(msg)}
    }
    if(i===2||i===3){const{data,note,error}=await widgetData();if(error)await say('Couldn’t load your tasks: '+error);const w=buildWidget(data,i===2?'medium':'accessoryRectangular','',note);if(i===2)await w.presentMedium();else await w.presentAccessoryRectangular()}
    if(i===4){Safari.open(CONFIG.site);return}
    if(i===5){setSession(null);try{fm.remove(cachePath)}catch(e){}await say('Signed out.');return}
  }
}
await main();
Script.complete();
