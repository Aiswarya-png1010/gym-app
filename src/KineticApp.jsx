import { useEffect, useRef, useState } from 'react';
import {
  Dumbbell, LogOut, Shield, UserCheck, Users, LayoutGrid, Utensils, CheckCircle2, AlertCircle,
  Plus, Trash2, Flame, ChevronLeft, ChevronRight, MessageCircle, TrendingUp, Send, X,
  BellRing, ShoppingBasket, Trophy, ChefHat, UserPlus, Star, History, CalendarCheck,
} from 'lucide-react';
import { supabase } from './supabaseClient';
import { logLogin, useLogs, Checks, CheckLegend, FriendsTab, AdminPanel, TrainerStars, TrainerLeaderboard, TrainerAttendance, TrainerWeekReport, RateTrainer } from './KineticExtras';

/* ---------- helpers & shared styles ---------- */
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MEALS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const MEAL_ICON = { Breakfast: '🍳', Lunch: '🥗', Snack: '🍎', Dinner: '🍽️' };
const todayIdx = () => (new Date().getDay() + 6) % 7; // 0 = Mon
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const card = 'rounded-3xl border border-zinc-800 bg-zinc-950';
const field = 'w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#C8FF3E]';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#C8FF3E] px-4 py-2.5 text-sm font-bold text-[#09090B] transition hover:bg-[#d6ff6e] disabled:opacity-50';

const Label = ({ children }) => (
  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">{children}</label>
);
const Empty = ({ children }) => <div className="px-6 py-10 text-center text-sm text-zinc-400">{children}</div>;
const Head = ({ title, sub, children }) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="text-3xl font-black tracking-tight text-white">{title}</h1>
      <p className="mt-1 text-sm text-zinc-400">{sub}</p>
    </div>
    {children}
  </div>
);

function calcStreaks(dates) {
  const s = new Set(dates);
  let cur = 0;
  const d = new Date();
  if (!s.has(iso(d))) d.setDate(d.getDate() - 1);
  while (s.has(iso(d))) { cur++; d.setDate(d.getDate() - 1); }
  let best = 0, run = 0, prev = null;
  [...s].sort().forEach((x) => {
    const t = new Date(x + 'T00:00:00');
    run = prev && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    prev = t;
    best = Math.max(best, run);
  });
  return { cur, best };
}

// Automatic food photo lookup (no API keys). Tries several free sources in order;
// the result is saved on the diet item so it is only fetched once.
const probe = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(src); i.onerror = () => res(null); i.src = src; });
const wiki = async (q) => {
  const u = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=300&format=json&origin=*`;
  const j = await (await fetch(u)).json();
  return Object.values(j.query?.pages || {})[0]?.thumbnail?.source || null;
};
const commons = async (q) => {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=300&format=json&origin=*`;
  const j = await (await fetch(u)).json();
  const hit = Object.values(j.query?.pages || {}).find((p) => /jpe?g|png/.test(p.imageinfo?.[0]?.mime || ''));
  return hit?.imageinfo?.[0]?.thumburl || null;
};
const mealdb = (name) => probe(`https://www.themealdb.com/images/ingredients/${encodeURIComponent(name.replace(/\b\w/g, (c) => c.toUpperCase()))}.png`);
async function findFoodImage(name) {
  const tries = [() => wiki(`${name} food`), () => wiki(name), () => commons(`${name} food`), () => mealdb(name)];
  for (const t of tries) {
    try { const s = await t(); if (s) return s; } catch { /* try next source */ }
  }
  return null;
}
const EMOJI = [
  [/egg/, '🥚'], [/milk|curd|yogh?urt|dahi|lassi|buttermilk/, '🥛'], [/rice|biryani|pulao/, '🍚'],
  [/chicken|mutton|meat/, '🍗'], [/fish|salmon|tuna|prawn|shrimp/, '🐟'], [/paneer|cheese|tofu/, '🧀'],
  [/roti|chapati|chapathi|bread|wheat|flour|toast|paratha/, '🍞'], [/apple/, '🍎'], [/banana/, '🍌'],
  [/almond|nut|peanut|walnut|cashew/, '🥜'], [/oat|cereal|poha|upma|idli|dosa/, '🥣'],
  [/salad|veg|spinach|broccoli|cabbage|onion|tomato|carrot/, '🥗'], [/oil|ghee|butter/, '🧈'],
  [/dal|lentil|soya|chickpea|bean|rajma/, '🫘'], [/water/, '💧'], [/coffee|tea/, '🍵'],
];
const foodEmoji = (n = '') => EMOJI.find(([r]) => r.test(n.toLowerCase()))?.[1] || '🍽️';

/* ---------- shared hooks ---------- */
function usePlan(table, memberId, notify) {
  const [rows, setRows] = useState([]);
  const load = async () => {
    if (!memberId) return setRows([]);
    const { data, error } = await supabase.from(table).select('*').eq('member_id', memberId).order('created_at');
    if (error) notify('err', error.message);
    setRows(data || []);
  };
  useEffect(() => { load(); }, [memberId]); // eslint-disable-line
  return [rows, load];
}

function useTarget(uid, isTrainer, members) {
  const [id, setId] = useState(isTrainer ? '' : uid);
  useEffect(() => {
    if (isTrainer && !members.some((m) => m.id === id)) setId(members[0]?.id || '');
  }, [members]); // eslint-disable-line
  return [id, setId];
}

async function removeRow(table, id, notify, reload) {
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) return notify('err', error.message);
  reload();
}

/* ---------- small UI pieces ---------- */
function DayTabs({ day, setDay, counts = [] }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {DAYS.map((d, i) => (
        <button key={d} onClick={() => setDay(i)}
          className={`shrink-0 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
            day === i ? 'bg-[#C8FF3E] text-[#09090B]' : 'border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
          }`}>
          {d}{counts[i] ? <span className="ml-1.5 text-[10px] opacity-70">{counts[i]}</span> : null}
        </button>
      ))}
    </div>
  );
}

function MemberPicker({ members, value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} !w-auto min-w-[200px]`}>
      {members.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.id}</option>)}
    </select>
  );
}

function StreakCalendar({ dates }) {
  const [m, setM] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const set = new Set(dates);
  const { cur, best } = calcStreaks(dates);
  const lead = (m.getDay() + 6) % 7;
  const total = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const today = iso(new Date());
  const monthKey = iso(m).slice(0, 7);
  const monthCount = dates.filter((d) => d.startsWith(monthKey)).length;
  const shift = (n) => setM(new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <div className={`${card} p-6`}>
      <div className="grid grid-cols-3 gap-3 text-center">
        {[['Current streak', cur, true], ['Best streak', best], ['This month', monthCount]].map(([l, v, hot]) => (
          <div key={l} className="rounded-2xl border border-zinc-800 bg-zinc-900 px-2 py-3">
            <div className={`flex items-center justify-center gap-1 text-2xl font-black ${hot && v > 0 ? 'text-[#C8FF3E]' : 'text-white'}`}>
              {hot && <Flame className="h-5 w-5" />}{v}
            </div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">{l}</div>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between">
        <button onClick={() => shift(-1)} className="rounded-lg p-1.5 text-zinc-400 hover:text-white"><ChevronLeft className="h-5 w-5" /></button>
        <span className="text-sm font-bold text-white">{m.toLocaleString('default', { month: 'long', year: 'numeric' })}</span>
        <button onClick={() => shift(1)} className="rounded-lg p-1.5 text-zinc-400 hover:text-white"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {DAYS.map((d) => <div key={d} className="text-[10px] uppercase text-zinc-500">{d[0]}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const key = iso(new Date(m.getFullYear(), m.getMonth(), d));
          return (
            <div key={i} className={`flex aspect-square items-center justify-center rounded-xl text-sm ${
              set.has(key) ? 'bg-[#C8FF3E] font-bold text-[#09090B]' : 'bg-zinc-900 text-zinc-400'
            } ${key === today ? 'ring-2 ring-white/60' : ''}`}>{d}</div>
          );
        })}
      </div>
    </div>
  );
}

/* XP, level and badges are derived from check-ins — no extra table needed */
function Gamify({ dates }) {
  const { best } = calcStreaks(dates);
  const xp = dates.length * 10 + best * 5;
  const badges = [['🔥', 'First step', dates.length >= 1], ['⚡', '3-day streak', best >= 3], ['🏆', 'Week warrior', best >= 7], ['💎', 'Iron 30', dates.length >= 30]];
  return (
    <div className={`${card} p-6`}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold text-white"><Trophy className="h-4 w-4 text-[#C8FF3E]" />Level {Math.floor(xp / 100) + 1}</span>
        <span className="text-xs text-zinc-400">{xp} XP</span>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-800">
        <div className="h-full rounded-full bg-[#C8FF3E] transition-all" style={{ width: `${xp % 100}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-500">{100 - (xp % 100)} XP to next level · +10 per check-in, +5 per best-streak day</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {badges.map(([e, l, on]) => (
          <span key={l} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-[#C8FF3E]/50 bg-[#C8FF3E]/10 text-[#C8FF3E]' : 'border-zinc-800 text-zinc-600 grayscale'}`}>{e} {l}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Weight tracking + graph ---------- */
function LineChart({ data }) {
  if (data.length < 2) return <p className="py-10 text-center text-sm text-zinc-400">Log at least two weigh-ins to see your graph.</p>;
  const W = 600, H = 210, P = 30;
  const ts = data.map((d) => new Date(d.date + 'T00:00:00').getTime());
  const t0 = ts[0], span = ts[ts.length - 1] - t0 || 1;
  const vs = data.map((d) => d.v);
  const lo = Math.min(...vs) - 1, hi = Math.max(...vs) + 1;
  const x = (t) => P + ((t - t0) / span) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const pts = data.map((d, i) => [x(ts[i]), y(d.v)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0]},${H - P} L${pts[0][0]},${H - P} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C8FF3E" stopOpacity=".35" /><stop offset="1" stopColor="#C8FF3E" stopOpacity="0" /></linearGradient>
      </defs>
      {[0, 0.5, 1].map((f) => {
        const gy = P + f * (H - 2 * P);
        return <g key={f}><line x1={P} x2={W - P} y1={gy} y2={gy} stroke="#27272a" /><text x={4} y={gy + 4} fontSize="10" fill="#71717a">{(hi - f * (hi - lo)).toFixed(0)}</text></g>;
      })}
      <path d={area} fill="url(#wg)" />
      <path d={line} fill="none" stroke="#C8FF3E" strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p[0]} cy={p[1]} r="4" fill="#09090B" stroke="#C8FF3E" strokeWidth="2" />
          {data.length <= 8 && <text x={p[0]} y={p[1] - 9} textAnchor="middle" fontSize="10" fill="#e4e4e7">{data[i].v}</text>}
        </g>
      ))}
      <text x={P} y={H - 8} fontSize="10" fill="#71717a">{data[0].date}</text>
      <text x={W - P} y={H - 8} textAnchor="end" fontSize="10" fill="#71717a">{data[data.length - 1].date}</text>
    </svg>
  );
}

function WeightTracker({ memberId, canLog, notify }) {
  const [rows, setRows] = useState([]);
  const [w, setW] = useState('');
  const [date, setDate] = useState(iso(new Date()));
  const load = async () => {
    if (!memberId) return;
    const { data, error } = await supabase.from('weight_logs').select('log_date, weight_kg').eq('member_id', memberId).order('log_date');
    if (error) notify('err', error.message);
    setRows((data || []).map((r) => ({ date: r.log_date, v: Number(r.weight_kg) })));
  };
  useEffect(() => { load(); }, [memberId]); // eslint-disable-line

  const save = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('weight_logs').upsert(
      { member_id: memberId, log_date: date, weight_kg: parseFloat(w) },
      { onConflict: 'member_id,log_date' },
    );
    if (error) return notify('err', error.message);
    setW('');
    notify('ok', 'Weight logged.');
    load();
  };

  const first = rows[0]?.v, last = rows[rows.length - 1]?.v;
  const change = rows.length > 1 ? +(last - first).toFixed(1) : 0;
  return (
    <div className={`${card} p-6`}>
      <div className="flex items-center gap-2 text-sm font-bold text-white"><TrendingUp className="h-4 w-4 text-[#C8FF3E]" />Weight progress</div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        {[['Start', first ?? '–'], ['Current', last ?? '–'], ['Change', rows.length > 1 ? `${change > 0 ? '+' : ''}${change}` : '–']].map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-zinc-800 bg-zinc-900 px-2 py-3">
            <div className="text-xl font-black text-white">{v}<span className="text-xs font-medium text-zinc-500"> kg</span></div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">{l}</div>
          </div>
        ))}
      </div>
      <div className="mt-4"><LineChart data={rows} /></div>
      {canLog && (
        <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3">
          <div><Label>Date</Label><input type="date" max={iso(new Date())} className={field} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><Label>Weight (kg)</Label><input required type="number" step="0.1" min="20" max="400" className={field} value={w} onChange={(e) => setW(e.target.value)} placeholder="68.5" /></div>
          <button type="submit" className={btn}><Plus className="h-4 w-4" />Log weight</button>
        </form>
      )}
    </div>
  );
}

/* ---------- Workouts (trainer edits; member views day-wise and ticks off today) ---------- */
function WorkoutPlan({ uid, isTrainer, members, notify }) {
  const [memberId, setMemberId] = useTarget(uid, isTrainer, members);
  const [rows, load] = usePlan('member_workouts', memberId, notify);
  const lg = useLogs(isTrainer ? null : uid, notify);
  const [day, setDay] = useState(todayIdx());
  const [f, setF] = useState({ cls: '', exercise: '', sets: '3', reps: '10', notes: '' });
  const counts = DAYS.map((_, i) => rows.filter((r) => r.day === i).length);
  const list = rows.filter((r) => r.day === day);
  const live = !isTrainer && day === todayIdx();

  const add = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('member_workouts').insert({
      trainer_id: uid, member_id: memberId, day, exercise: f.exercise.trim(), class_name: f.cls.trim() || null,
      sets: +f.sets || null, reps: f.reps.trim() || null, notes: f.notes.trim() || null,
    });
    if (error) return notify('err', error.message);
    setF({ ...f, exercise: '', notes: '' });
    load();
  };

  return (
    <div className="space-y-6">
      <Head title={isTrainer ? 'Workouts' : 'My Workouts'} sub={isTrainer ? 'Plan exercises day by day for each member.' : 'Tick off today\'s exercises: square = done, round = partly done.'}>
        {isTrainer
          ? (members.length > 0 && <MemberPicker members={members} value={memberId} onChange={setMemberId} />)
          : <span className="rounded-full border border-[#C8FF3E]/40 bg-[#C8FF3E]/10 px-4 py-2 text-sm font-bold text-[#C8FF3E]">⭐ {lg.total} pts</span>}
      </Head>
      {isTrainer && !members.length ? (
        <div className={card}><Empty>No members linked to you yet.</Empty></div>
      ) : (
        <>
          <DayTabs day={day} setDay={setDay} counts={counts} />
          <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 text-sm font-bold text-white">
              <span>{DAYS[day]} — {list.length} exercise{list.length === 1 ? '' : 's'}</span>
              {live && list.length > 0 && <CheckLegend />}
            </div>
            {list.length === 0 ? (
              <Empty>{isTrainer ? 'Nothing planned for this day yet.' : 'Rest day — nothing planned.'}</Empty>
            ) : list.map((r, i) => (
              <div key={r.id} className="flex items-center gap-4 px-6 py-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#C8FF3E]/15 text-sm font-bold text-[#C8FF3E]">{i + 1}</div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">
                    {r.exercise}
                    {r.class_name && <span className="ml-2 rounded-full bg-[#C8FF3E]/15 px-2 py-0.5 text-[10px] font-bold text-[#C8FF3E]">{r.class_name}</span>}
                  </div>
                  {r.notes && <div className="text-xs text-zinc-400">{r.notes}</div>}
                </div>
                <div className="text-sm font-bold text-[#C8FF3E]">{r.sets ? `${r.sets} × ` : ''}{r.reps || ''}</div>
                {live && <Checks status={lg.map[r.id]} onMark={(s) => lg.mark(r.id, s)} />}
                {isTrainer && <button onClick={() => removeRow('member_workouts', r.id, notify, load)} className="text-zinc-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}
          </div>
          {isTrainer && (
            <form onSubmit={add} className={`${card} grid gap-3 p-6 md:grid-cols-[1.3fr_1.7fr_.7fr_.8fr_1.5fr_auto] md:items-end`}>
              <div><Label>Class</Label><input className={field} placeholder="Leg Day (optional)" value={f.cls} onChange={(e) => setF({ ...f, cls: e.target.value })} /></div>
              <div><Label>Exercise</Label><input required className={field} placeholder="Barbell squat" value={f.exercise} onChange={(e) => setF({ ...f, exercise: e.target.value })} /></div>
              <div><Label>Sets</Label><input type="number" min="1" className={field} value={f.sets} onChange={(e) => setF({ ...f, sets: e.target.value })} /></div>
              <div><Label>Reps</Label><input className={field} placeholder="10 / 30s" value={f.reps} onChange={(e) => setF({ ...f, reps: e.target.value })} /></div>
              <div><Label>Notes</Label><input className={field} placeholder="Optional" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
              <button type="submit" className={btn}><Plus className="h-4 w-4" />Add to {DAYS[day]}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Diet: builder (trainer) + generated poster chart (everyone) ---------- */
const sumDay = (items) =>
  items.reduce((a, r) => ({ kcal: a.kcal + r.calories, p: a.p + r.protein, c: a.c + r.carbs, f: a.f + r.fat }), { kcal: 0, p: 0, c: 0, f: 0 });

function FoodImg({ src, name, size = 'h-16 w-16' }) {
  const [bad, setBad] = useState(false);
  return src && !bad ? (
    <img src={src} alt={name} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className={`${size} shrink-0 rounded-xl bg-zinc-100 object-cover`} />
  ) : (
    <div className={`${size} flex shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-2xl`}>{foodEmoji(name)}</div>
  );
}

function DietPoster({ rows, day, name }) {
  const items = rows.filter((r) => r.day === day);
  const t = sumDay(items);
  return (
    <div className="rounded-3xl bg-white p-6 text-zinc-900 shadow-2xl md:p-8">
      <div className="text-center">
        <div className="text-xs font-black tracking-[0.35em]">KINETIC</div>
        <div className="mt-3 text-3xl font-black md:text-4xl"><span className="rounded-lg bg-[#C8FF3E] px-3 py-1">{t.kcal} Calories</span></div>
        <div className="mt-2 text-sm text-zinc-500">{name ? `${name} · ` : ''}{DAYS[day]} Diet Chart</div>
      </div>
      {items.length === 0 ? (
        <p className="py-14 text-center text-sm text-zinc-400">No meals planned for this day yet.</p>
      ) : (
        <>
          {MEALS.map((meal) => {
            const its = items.filter((r) => r.meal === meal);
            if (!its.length) return null;
            return (
              <div key={meal} className="mt-7">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-zinc-200" />
                  <span className="text-lg font-black">{MEAL_ICON[meal]} {meal}</span>
                  <div className="h-px flex-1 bg-zinc-200" />
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {its.map((r) => (
                    <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-zinc-200 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold">{r.food}</div>
                        <div className="text-[11px] text-zinc-500">{r.quantity ? `Quantity: ${r.quantity} · ` : ''}Cal: {r.calories} kcal</div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {[['P', r.protein], ['C', r.carbs], ['F', r.fat]].map(([k, v]) => (
                            <span key={k} className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">{k}: {v}g</span>
                          ))}
                        </div>
                      </div>
                      <FoodImg src={r.image_url} name={r.food} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="mt-8 rounded-2xl bg-[#EAFFB8] px-4 py-3 text-center text-sm font-bold">
            Calories: {t.kcal} kcal | Protein: {t.p}g · Fat: {t.f}g · Carbs: {t.c}g
          </div>
        </>
      )}
    </div>
  );
}

function DietPlan({ uid, isTrainer, members, notify, mode, selfName }) {
  const [memberId, setMemberId] = useTarget(uid, isTrainer, members);
  const [rows, load] = usePlan('member_diet_items', memberId, notify);
  const [day, setDay] = useState(todayIdx());
  const [busy, setBusy] = useState(false);
  const [shop, setShop] = useState(false);
  const blank = { meal: 'Breakfast', food: '', quantity: '', calories: '', protein: '', carbs: '', fat: '' };
  const [f, setF] = useState(blank);
  const build = isTrainer && mode === 'build';
  const name = isTrainer ? members.find((m) => m.id === memberId)?.full_name : selfName;
  const dayRows = rows.filter((r) => r.day === day);

  // Auto-fill photos for any food that has none yet (runs once per food, trainer session only)
  const tried = useRef(new Set());
  useEffect(() => {
    if (!isTrainer || !memberId) return;
    const missing = [...new Set(rows.filter((r) => !r.image_url).map((r) => r.food.trim().toLowerCase()))]
      .filter((k) => !tried.current.has(`${memberId}|${k}`));
    if (!missing.length) return;
    missing.forEach((k) => tried.current.add(`${memberId}|${k}`));
    (async () => {
      for (const k of missing) {
        const src = await findFoodImage(k);
        if (!src) continue;
        const ids = rows.filter((r) => !r.image_url && r.food.trim().toLowerCase() === k).map((r) => r.id);
        await supabase.from('member_diet_items').update({ image_url: src }).in('id', ids);
      }
      load();
    })();
  }, [rows]); // eslint-disable-line
  const counts = DAYS.map((_, i) => rows.filter((r) => r.day === i).length);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    const n = (v) => Math.max(0, parseInt(v, 10) || 0);
    const food = f.food.trim();
    const image_url =
      rows.find((r) => r.image_url && r.food.trim().toLowerCase() === food.toLowerCase())?.image_url ||
      (await findFoodImage(food));
    const { error } = await supabase.from('member_diet_items').insert({
      trainer_id: uid, member_id: memberId, day, meal: f.meal, food,
      quantity: f.quantity.trim() || null, image_url,
      calories: n(f.calories), protein: n(f.protein), carbs: n(f.carbs), fat: n(f.fat),
    });
    setBusy(false);
    if (error) return notify('err', error.message);
    setF({ ...blank, meal: f.meal });
    load();
  };

  const groceries = Object.values(rows.reduce((a, r) => {
    const k = r.food.trim().toLowerCase();
    (a[k] ||= { name: r.food.trim(), days: new Set() }).days.add(r.day);
    return a;
  }, {}));

  return (
    <div className="space-y-6">
      <Head
        title={build ? 'Diet Builder' : isTrainer ? 'Diet Chart' : 'My Diet'}
        sub={build ? 'Add foods — a photo is found automatically.' : 'The generated chart your member sees.'}
      >
        {isTrainer && members.length > 0 && <MemberPicker members={members} value={memberId} onChange={setMemberId} />}
      </Head>

      {isTrainer && !members.length ? (
        <div className={card}><Empty>No members linked to you yet.</Empty></div>
      ) : (
        <>
          <DayTabs day={day} setDay={setDay} counts={counts} />

          {build ? (
            <>
              <form onSubmit={add} className={`${card} grid gap-3 p-6 md:grid-cols-4 md:items-end`}>
                <div><Label>Meal</Label>
                  <select className={field} value={f.meal} onChange={(e) => setF({ ...f, meal: e.target.value })}>{MEALS.map((m) => <option key={m}>{m}</option>)}</select>
                </div>
                <div className="md:col-span-2"><Label>Food (one item)</Label><input required className={field} placeholder="Paneer" value={f.food} onChange={(e) => setF({ ...f, food: e.target.value })} /></div>
                <div><Label>Quantity</Label><input className={field} placeholder="100 g" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></div>
                {[['calories', 'Kcal'], ['protein', 'Protein g'], ['carbs', 'Carbs g'], ['fat', 'Fat g']].map(([k, l]) => (
                  <div key={k}><Label>{l}</Label><input type="number" min="0" className={field} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
                ))}

                <button type="submit" disabled={busy} className={`${btn} md:col-span-4`}>
                  <Plus className="h-4 w-4" />{busy ? 'Finding photo…' : `Add to ${DAYS[day]}`}
                </button>
              </form>

              <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
                <div className="px-6 py-4 text-sm font-bold text-white">{DAYS[day]} items · {sumDay(dayRows).kcal} kcal</div>
                {dayRows.length === 0 ? <Empty>No foods added for this day.</Empty> : dayRows.map((r) => (
                  <div key={r.id} className="flex items-center gap-4 px-6 py-3">
                    <FoodImg src={r.image_url} name={r.food} size="h-12 w-12" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white">{r.food} <span className="text-xs font-normal text-zinc-500">· {r.meal}</span></div>
                      <div className="text-xs text-zinc-400">{r.quantity ? `${r.quantity} · ` : ''}{r.calories} kcal · P {r.protein}g · C {r.carbs}g · F {r.fat}g</div>
                    </div>
                    <button onClick={() => removeRow('member_diet_items', r.id, notify, load)} className="text-zinc-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <DietPoster rows={rows} day={day} name={name} />
              {!isTrainer && rows.length > 0 && (
                <div className={`${card} p-6`}>
                  <button onClick={() => setShop(!shop)} className="flex w-full items-center justify-between text-sm font-bold text-white">
                    <span className="flex items-center gap-2"><ShoppingBasket className="h-4 w-4 text-[#C8FF3E]" />Weekly grocery list</span>
                    <span className="text-xs text-zinc-400">{shop ? 'Hide' : `${groceries.length} items`}</span>
                  </button>
                  {shop && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {groceries.map((g) => (
                        <span key={g.name} className="rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs text-zinc-200">{g.name} <span className="text-[#C8FF3E]">· {g.days.size}d</span></span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Private chat (only the trainer and member in the pair can read it) ---------- */
function Chat({ uid, peers, notify }) {
  const [peerId, setPeerId] = useState('');
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const box = useRef(null);

  useEffect(() => { if (!peers.some((p) => p.id === peerId)) setPeerId(peers[0]?.id || ''); }, [peers]); // eslint-disable-line

  useEffect(() => {
    if (!peerId) return setMsgs([]);
    let on = true;
    const load = async () => {
      const { data, error } = await supabase.from('messages').select('*')
        .or(`and(sender_id.eq.${uid},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${uid})`)
        .order('created_at');
      if (!on) return;
      if (error) notify('err', error.message);
      else setMsgs(data || []);
    };
    load();
    const t = setInterval(load, 4000); // light polling keeps the thread fresh
    return () => { on = false; clearInterval(t); };
  }, [peerId]); // eslint-disable-line

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length, peerId]);

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !peerId) return;
    setText('');
    const { data, error } = await supabase.from('messages').insert({ sender_id: uid, receiver_id: peerId, body }).select().single();
    if (error) { setText(body); return notify('err', error.message); }
    setMsgs((m) => [...m, data]);
  };

  const peer = peers.find((p) => p.id === peerId);
  return (
    <div className="space-y-6">
      <Head title="Chat" sub="Private — only you and your trainer/member can see this.">
        {peers.length > 1 && <MemberPicker members={peers} value={peerId} onChange={setPeerId} />}
      </Head>
      {!peers.length ? (
        <div className={card}><Empty>No one to chat with yet — a trainer–member link is required.</Empty></div>
      ) : (
        <div className={`${card} flex h-[60vh] flex-col overflow-hidden`}>
          <div className="border-b border-zinc-800 px-6 py-3 text-sm font-bold text-white">{peer?.full_name}</div>
          <div ref={box} className="flex-1 space-y-2 overflow-y-auto px-6 py-4">
            {msgs.length === 0 && <p className="pt-10 text-center text-sm text-zinc-500">Say hi 👋</p>}
            {msgs.map((m) => {
              const mine = m.sender_id === uid;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${mine ? 'bg-[#C8FF3E] text-[#09090B]' : 'bg-zinc-800 text-zinc-100'}`}>
                    <div className="whitespace-pre-wrap break-words">{m.body}</div>
                    <div className={`mt-0.5 text-[10px] ${mine ? 'text-zinc-700' : 'text-zinc-500'}`}>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </div>
                </div>
              );
            })}
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-zinc-800 p-3">
            <input className={field} placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
            <button type="submit" className={btn}><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}
    </div>
  );
}

/* ---------- Member overview ---------- */
function MemberOverview({ uid, name, notify }) {
  const [dates, setDates] = useState([]);
  const [plan, setPlan] = useState([]);
  const today = iso(new Date());
  const done = dates.includes(today);
  const lg = useLogs(uid, notify);

  const load = async () => {
    const [a, b] = await Promise.all([
      supabase.from('workout_checkins').select('log_date').eq('member_id', uid),
      supabase.from('member_workouts').select('*').eq('member_id', uid).eq('day', todayIdx()).order('created_at'),
    ]);
    if (a.error) notify('err', a.error.message);
    setDates((a.data || []).map((r) => r.log_date));
    setPlan(b.data || []);
  };
  useEffect(() => { load(); }, [uid]); // eslint-disable-line

  const toggle = async () => {
    const { error } = done
      ? await supabase.from('workout_checkins').delete().eq('member_id', uid).eq('log_date', today)
      : await supabase.from('workout_checkins').insert({ member_id: uid, log_date: today });
    if (error) return notify('err', error.message);
    load();
  };

  return (
    <div className="space-y-6">
      <Head title={`Hey, ${name}`} sub="Check in after your workout to keep your streak alive." />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <div className={`${card} p-6`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#C8FF3E]">Today · {DAYS[todayIdx()]}</span>
              <span className="text-xs font-bold text-white">⭐ {lg.total} pts</span>
            </div>
            {plan.length > 0 && <div className="mt-2"><CheckLegend /></div>}
            <div className="mt-3 space-y-2">
              {plan.length === 0 ? <p className="text-sm text-zinc-400">No workout planned today.</p> : plan.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <span className="text-white">{r.exercise}</span>
                    {r.class_name && <span className="ml-2 text-[10px] font-bold text-[#C8FF3E]">{r.class_name}</span>}
                  </div>
                  <span className="font-semibold text-[#C8FF3E]">{r.sets ? `${r.sets} × ` : ''}{r.reps || ''}</span>
                  <Checks status={lg.map[r.id]} onMark={(s) => lg.mark(r.id, s)} />
                </div>
              ))}
            </div>
            <button onClick={toggle} className={`${btn} mt-5 w-full ${done ? '!bg-zinc-800 !text-white' : ''}`}>
              {done ? <><CheckCircle2 className="h-4 w-4" />Checked in today · tap to undo</> : <><Flame className="h-4 w-4" />Check in for today</>}
            </button>
          </div>
          <Gamify dates={dates} />
        </div>
        <StreakCalendar dates={dates} />
      </div>
    </div>
  );
}

/* ---------- Trainer overview (with at-risk nudges) + members ---------- */
function TrainerOverview({ uid, members, notify }) {
  const [n, setN] = useState({ w: 0, d: 0 });
  const [last, setLast] = useState({});

  useEffect(() => {
    (async () => {
      const q = (t) => supabase.from(t).select('id', { count: 'exact', head: true }).eq('trainer_id', uid);
      const [w, d] = await Promise.all([q('member_workouts'), q('member_diet_items')]);
      if (w.error) notify('err', w.error.message);
      setN({ w: w.count || 0, d: d.count || 0 });
    })();
  }, [uid]); // eslint-disable-line

  useEffect(() => {
    (async () => {
      if (!members.length) return setLast({});
      const { data } = await supabase.from('workout_checkins').select('member_id, log_date').in('member_id', members.map((m) => m.id));
      const l = {};
      (data || []).forEach((r) => { if (!l[r.member_id] || r.log_date > l[r.member_id]) l[r.member_id] = r.log_date; });
      setLast(l);
    })();
  }, [members]);

  const today = new Date(iso(new Date()) + 'T00:00:00');
  const gap = (id) => (last[id] ? Math.round((today - new Date(last[id] + 'T00:00:00')) / 864e5) : null);
  const risk = members.map((m) => ({ m, g: gap(m.id) })).filter((x) => x.g === null || x.g >= 3);

  const nudge = async (m, g) => {
    const first = (m.full_name || 'there').split(' ')[0];
    const body = g === null
      ? `Hey ${first}! Ready to kick things off? Check in after your first workout 💪`
      : `Hey ${first}, it's been ${g} days since your last check-in. Everything okay? Let's get back on track 💪`;
    const { error } = await supabase.from('messages').insert({ sender_id: uid, receiver_id: m.id, body });
    if (error) notify('err', error.message); else notify('ok', `Nudge sent to ${first}.`);
  };

  return (
    <div className="space-y-6">
      <Head title="Overview" sub="Your members, workouts and diet plans at a glance." />
      <div className="grid gap-4 md:grid-cols-3">
        {[['Assigned members', members.length], ['Workout items', n.w], ['Diet items', n.d]].map(([l, v]) => (
          <div key={l} className={`${card} p-6`}>
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{l}</div>
            <div className="mt-2 text-4xl font-black text-[#C8FF3E]">{v}</div>
          </div>
        ))}
      </div>
      <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
        <div className="flex items-center gap-2 px-6 py-4 text-sm font-bold text-white"><BellRing className="h-4 w-4 text-[#C8FF3E]" />Needs attention</div>
        {risk.length === 0 ? <Empty>Everyone is on track 🎉</Empty> : risk.map(({ m, g }) => (
          <div key={m.id} className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm">
            <div>
              <div className="font-semibold text-white">{m.full_name || m.id}</div>
              <div className="text-xs text-zinc-400">{g === null ? 'Never checked in' : `No check-in for ${g} days`}</div>
            </div>
            <button onClick={() => nudge(m, g)} className="rounded-xl border border-[#C8FF3E]/40 px-3 py-1.5 text-xs font-bold text-[#C8FF3E] hover:bg-[#C8FF3E]/10">Send nudge</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function TrainerMembers({ members, notify }) {
  const [log, setLog] = useState({});
  const [open, setOpen] = useState('');
  useEffect(() => {
    (async () => {
      if (!members.length) return setLog({});
      const { data, error } = await supabase.from('workout_checkins').select('member_id, log_date').in('member_id', members.map((m) => m.id));
      if (error) notify('err', error.message);
      const g = {};
      (data || []).forEach((r) => { (g[r.member_id] ||= []).push(r.log_date); });
      setLog(g);
    })();
  }, [members]); // eslint-disable-line

  return (
    <div className="space-y-6">
      <Head title="My Members" sub="Tap a member to see their streak and weight progress." />
      <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
        {members.length === 0 ? <Empty>No members have chosen you yet.</Empty> : members.map((m) => {
          const dates = log[m.id] || [];
          return (
            <div key={m.id}>
              <button onClick={() => setOpen(open === m.id ? '' : m.id)} className="flex w-full items-center justify-between px-6 py-4 text-left hover:bg-zinc-900/50">
                <span className="font-semibold text-white">{m.full_name || m.id}</span>
                <span className="flex items-center gap-1.5 text-sm font-bold text-[#C8FF3E]"><Flame className="h-4 w-4" />{calcStreaks(dates).cur} day streak</span>
              </button>
              {open === m.id && (
                <div className="grid gap-6 px-6 pb-6 lg:grid-cols-2">
                  <StreakCalendar dates={dates} />
                  <WeightTracker memberId={m.id} canLog={false} notify={notify} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Main app ---------- */
export default function KineticApp() {
  const [mode, setMode] = useState('signup');
  const [roleChoice, setRoleChoice] = useState('member');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [trainers, setTrainers] = useState([]);
  const [signupTrainerId, setSignupTrainerId] = useState('');
  const [selectedTrainerId, setSelectedTrainerId] = useState('');
  const [myTrainer, setMyTrainer] = useState(null);
  const [roster, setRoster] = useState([]);
  const [allProfiles, setAllProfiles] = useState([]);
  const [assignments, setAssignments] = useState([]);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState(null);
  const loadId = useRef(0);
  const showNotice = (type, text) => setNotice({ type, text });

  // Auto-dismiss notices after 4s
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  async function fetchTrainers() {
    const { data, error } = await supabase.from('profiles').select('id, full_name, role').eq('role', 'trainer').order('full_name', { ascending: true });
    if (error) console.error('fetchTrainers failed:', error);
    setTrainers(data || []);
    return data || [];
  }

  async function loadWorkspace(activeSession) {
    const myLoad = ++loadId.current;
    const stale = () => myLoad !== loadId.current;
    const trainerRows = await fetchTrainers();
    if (stale()) return;

    if (!activeSession?.user) {
      setProfile(null); setRoster([]); setAllProfiles([]); setAssignments([]);
      setMyTrainer(null); setSelectedTrainerId(''); setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const u = activeSession.user;
      const uid = u.id;
      let { data: prof, error: profErr } = await supabase.from('profiles').select('id, role, full_name').eq('id', uid).maybeSingle();
      if (profErr) throw profErr;

      if (!prof) {
        const { data: created, error: insErr } = await supabase
          .from('profiles')
          .insert({
            id: uid, email: u.email,
            role: u.user_metadata?.role === 'trainer' ? 'trainer' : 'member',
            full_name: u.user_metadata?.full_name || u.email?.split('@')[0] || 'Member',
          })
          .select('id, role, full_name').single();
        if (insErr) console.error('Profile fallback insert failed:', insErr);
        else prof = created;
      }
      if (stale()) return;
      setProfile(prof);

      if (prof?.role === 'admin') {
        const [{ data: p }, { data: l }] = await Promise.all([
          supabase.from('profiles').select('id, full_name, role'),
          supabase.from('trainer_members').select('trainer_id, member_id, assigned_at'),
        ]);
        if (stale()) return;
        setAllProfiles(p || []); setAssignments(l || []);
      } else if (prof?.role === 'trainer') {
        const { data: links } = await supabase.from('trainer_members').select('member_id').eq('trainer_id', uid);
        const ids = (links || []).map((l) => l.member_id);
        if (ids.length) {
          const { data: members } = await supabase.from('profiles').select('id, full_name, role').in('id', ids);
          if (stale()) return;
          setRoster(members || []);
        } else setRoster([]);
      } else {
        const { data: link } = await supabase.from('trainer_members').select('trainer_id').eq('member_id', uid).maybeSingle();
        if (stale()) return;
        setSelectedTrainerId(link?.trainer_id || '');
        setMyTrainer(link?.trainer_id ? trainerRows.find((t) => t.id === link.trainer_id) || null : null);
      }
    } catch (err) {
      console.error('loadWorkspace failed:', err);
      if (!stale()) showNotice('err', err.message || 'Failed to load workspace');
    } finally {
      if (!stale()) setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      loadWorkspace(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'INITIAL_SESSION') return;
      setSession(next);
      setTimeout(() => { if (active) loadWorkspace(next); }, 0);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []); // eslint-disable-line

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { data: si, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        logLogin(si.user.id);
        setTab('overview');
        showNotice('ok', 'Signed in.');
      } else {
        const name = fullName.trim() || email.split('@')[0];
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name, role: roleChoice } } });
        if (error) throw error;
        if (data.session) {
          const uid = data.session.user.id;
          logLogin(uid);
          if (roleChoice === 'member' && signupTrainerId) {
            let ready = false;
            for (let i = 0; i < 6 && !ready; i++) {
              const { data: p } = await supabase.from('profiles').select('id').eq('id', uid).maybeSingle();
              ready = !!p;
              if (!ready) await new Promise((r) => setTimeout(r, 300));
            }
            const { error: linkErr } = await supabase.from('trainer_members').insert({ trainer_id: signupTrainerId, member_id: uid });
            if (linkErr && linkErr.code !== '23505') {
              console.error('Signup trainer link failed:', linkErr);
              showNotice('err', `Account created, but trainer link failed: ${linkErr.message}`);
            } else showNotice('ok', 'Account created and trainer linked.');
          } else showNotice('ok', `Account created as ${roleChoice}.`);
          setTab('overview');
          await loadWorkspace(data.session);
        } else {
          showNotice('ok', 'Check your email to confirm your account, then sign in.');
          setMode('signin');
        }
      }
    } catch (err) {
      console.error('Auth failed:', err);
      showNotice('err', err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssociateTrainer(e) {
    e.preventDefault();
    if (!session?.user || !selectedTrainerId) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const uid = session.user.id;
      const { error: delErr } = await supabase.from('trainer_members').delete().eq('member_id', uid);
      if (delErr) throw delErr;
      const { error } = await supabase.from('trainer_members').insert({ trainer_id: selectedTrainerId, member_id: uid });
      if (error) throw error;
      const chosen = trainers.find((t) => t.id === selectedTrainerId) || null;
      setMyTrainer(chosen);
      showNotice('ok', `Associated with ${chosen?.full_name || 'trainer'}.`);
    } catch (err) {
      console.error('Associate trainer failed:', err);
      showNotice('err', err.message || 'Could not link trainer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setNotice(null);
    setTab('overview');
  }

  const role = profile?.role;
  const uid = session?.user?.id;
  const name = profile?.full_name || session?.user?.email || '';

  const nav =
    role === 'trainer'
      ? [['overview', 'Overview', LayoutGrid], ['members', 'My Members', Users], ['attendance', 'Attendance', CalendarCheck], ['report', 'Weekly Report', TrendingUp], ['workouts', 'Workouts', Dumbbell], ['build', 'Diet Builder', ChefHat], ['chart', 'Diet Chart', Utensils], ['stars', 'Stars', Star], ['leaders', 'Leaderboard', Trophy], ['chat', 'Chat', MessageCircle]]
      : role === 'admin'
        ? [['overview', 'Overview', Shield], ['members', 'Members DB', Users], ['logins', 'Login Log', History], ['leaders', 'Trainer Board', Trophy]]
        : [['overview', 'Overview', LayoutGrid], ['progress', 'Progress', TrendingUp], ['workouts', 'My Workouts', Dumbbell], ['diet', 'My Diet', Utensils], ['friends', 'Friends', UserPlus], ['chat', 'Chat', MessageCircle], ['trainer', 'My Trainer', UserCheck]];

  const Banner = notice && (
    <div className={`mb-6 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
      notice.type === 'ok' ? 'border-[#C8FF3E]/40 bg-[#C8FF3E]/10 text-[#C8FF3E]' : 'border-red-500/40 bg-red-500/10 text-red-300'
    }`}>
      {notice.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
      <span className="flex-1">{notice.text}</span>
      <button onClick={() => setNotice(null)} aria-label="Dismiss" className="opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
    </div>
  );
  const Loading = <div className={`${card} p-10 text-center text-zinc-400`}>Loading workspace…</div>;

  const Logo = (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C8FF3E] text-[#09090B]"><Dumbbell className="h-5 w-5" /></div>
      <div>
        <div className="text-lg font-black tracking-tight text-white">KINETIC</div>
        {role && <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-[#C8FF3E]">{role}</span>}
      </div>
    </div>
  );

  /* ----- signed out ----- */
  if (!session) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-100 selection:bg-[#C8FF3E] selection:text-[#09090B]">
        <header className="border-b border-zinc-800/80 bg-zinc-950/90"><div className="mx-auto max-w-6xl px-6 py-4">{Logo}</div></header>
        <main className="mx-auto max-w-6xl px-6 py-10">
          {Banner}
          {loading ? Loading : (
            <div className={`mx-auto max-w-md p-8 shadow-2xl ${card}`}>
              <h1 className="text-3xl font-black tracking-tight text-white">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                {mode === 'signin' ? 'Sign in to your gym workspace.' : 'Sign up as a Trainer or Member. Members can choose a trainer immediately.'}
              </p>
              <div className="mt-6 grid grid-cols-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-1">
                {[['signin', 'Sign In'], ['signup', 'Sign Up']].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => { setMode(k); setNotice(null); }}
                    className={`rounded-xl py-2 text-sm font-semibold transition ${mode === k ? 'bg-[#C8FF3E] text-[#09090B]' : 'text-zinc-400 hover:text-white'}`}>{l}</button>
                ))}
              </div>
              <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
                {mode === 'signup' && (
                  <>
                    <div><Label>Full Name</Label><input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Rivera" className={field} /></div>
                    <div>
                      <Label>Sign Up As</Label>
                      <div className="grid grid-cols-2 gap-2.5">
                        {['member', 'trainer'].map((r) => (
                          <button key={r} type="button" onClick={() => setRoleChoice(r)}
                            className={`rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition ${roleChoice === r ? 'border-[#C8FF3E] bg-[#C8FF3E]/15 text-[#C8FF3E]' : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}`}>{r}</button>
                        ))}
                      </div>
                    </div>
                    {roleChoice === 'member' && (
                      <div>
                        <Label>Select Your Trainer</Label>
                        <select value={signupTrainerId} onChange={(e) => setSignupTrainerId(e.target.value)} className={field}>
                          <option value="">{trainers.length === 0 ? 'No trainers available yet (can assign later)' : 'Choose a trainer…'}</option>
                          {trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.id}</option>)}
                        </select>
                      </div>
                    )}
                  </>
                )}
                <div><Label>Email</Label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={field} /></div>
                <div><Label>Password</Label><input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className={field} /></div>
                <button type="submit" disabled={submitting} className={`${btn} w-full !py-3`}>
                  {submitting ? 'Please wait…' : mode === 'signin' ? 'Sign In' : `Create ${roleChoice === 'trainer' ? 'Trainer' : 'Member'} Account`}
                </button>
              </form>
            </div>
          )}
        </main>
      </div>
    );
  }

  /* ----- signed in: sidebar shell ----- */
  let content = null;
  if (role === 'admin') {
    content = tab === 'leaders' ? <TrainerLeaderboard uid={uid} notify={showNotice} /> : <AdminPanel tab={tab} notify={showNotice} />;
  } else if (role === 'trainer') {
    content =
      tab === 'attendance' ? <TrainerAttendance members={roster} notify={showNotice} />
      : tab === 'report' ? <TrainerWeekReport members={roster} notify={showNotice} />
      : tab === 'members' ? <TrainerMembers members={roster} notify={showNotice} />
      : tab === 'workouts' ? <WorkoutPlan uid={uid} isTrainer members={roster} notify={showNotice} />
      : tab === 'build' ? <DietPlan uid={uid} isTrainer mode="build" members={roster} notify={showNotice} />
      : tab === 'chart' ? <DietPlan uid={uid} isTrainer mode="chart" members={roster} notify={showNotice} />
      : tab === 'stars' ? <TrainerStars uid={uid} notify={showNotice} />
      : tab === 'leaders' ? <TrainerLeaderboard uid={uid} notify={showNotice} />
      : tab === 'chat' ? <Chat uid={uid} peers={roster} notify={showNotice} />
      : <TrainerOverview uid={uid} members={roster} notify={showNotice} />;
  } else {
    content =
      tab === 'progress' ? (
        <div className="space-y-6">
          <Head title="Progress" sub="Log your weight each week and watch the trend." />
          <WeightTracker memberId={uid} canLog notify={showNotice} />
        </div>
      )
      : tab === 'workouts' ? <WorkoutPlan uid={uid} members={[]} notify={showNotice} />
      : tab === 'diet' ? <DietPlan uid={uid} mode="chart" members={[]} selfName={name} notify={showNotice} />
      : tab === 'friends' ? <FriendsTab uid={uid} notify={showNotice} />
      : tab === 'chat' ? <Chat uid={uid} peers={myTrainer ? [myTrainer] : []} notify={showNotice} />
      : tab === 'trainer' ? (
        <div className="space-y-6">
          <Head title="My Trainer" sub="Pick or change your trainer — no approval needed." />
          <form onSubmit={handleAssociateTrainer} className={`${card} max-w-lg space-y-4 p-6`}>
            <p className="text-sm text-zinc-400">Current trainer: <span className="font-semibold text-white">{myTrainer?.full_name || 'Not associated yet'}</span></p>
            <select value={selectedTrainerId} onChange={(e) => setSelectedTrainerId(e.target.value)} className={field}>
              <option value="">Select a trainer…</option>
              {trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.id}</option>)}
            </select>
            <button type="submit" disabled={submitting || !selectedTrainerId} className={`${btn} w-full`}>{submitting ? 'Saving…' : 'Associate Trainer'}</button>
          </form>
          <RateTrainer uid={uid} trainer={myTrainer} notify={showNotice} />
        </div>
      )
      : <MemberOverview uid={uid} name={name} notify={showNotice} />;
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 selection:bg-[#C8FF3E] selection:text-[#09090B] md:flex">
      <aside className="border-b border-zinc-800/80 bg-zinc-950 p-4 md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-b-0 md:border-r md:p-6">
        <div className="flex items-center justify-between md:block">
          {Logo}
          <button onClick={handleSignOut} className="text-zinc-400 hover:text-white md:hidden"><LogOut className="h-5 w-5" /></button>
        </div>
        <nav className="mt-4 flex gap-1.5 overflow-x-auto md:mt-8 md:flex-col">
          {nav.map(([k, l, Icon]) => (
            <button key={k} onClick={() => { setTab(k); setNotice(null); }}
              className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition ${tab === k ? 'bg-zinc-800/80 text-[#C8FF3E]' : 'text-zinc-400 hover:text-white'}`}>
              <Icon className="h-4 w-4" />{l}
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden border-t border-zinc-800 pt-4 md:block">
          <div className="truncate text-sm font-bold text-white">{name}</div>
          <div className="text-xs capitalize text-zinc-500">{role} workspace</div>
          <button onClick={handleSignOut} className="mt-3 flex items-center gap-2 text-sm text-zinc-400 hover:text-white"><LogOut className="h-4 w-4" />Sign Out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6 md:p-10">
        {Banner}
        {loading ? Loading : content}
      </main>
    </div>
  );
}