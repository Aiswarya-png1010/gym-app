import { useEffect, useState } from 'react';
import { Check, Star, X, BellRing, Trophy, Search, ChevronLeft, ChevronRight, RefreshCw, UserPlus, CheckCircle2, Flame } from 'lucide-react';
import { supabase } from './supabaseClient';

/* ---------- small shared bits (kept local so this file has no circular imports) ---------- */
const todayIdx = () => (new Date().getDay() + 6) % 7; // 0 = Mon
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const monthStart = (d = new Date()) => iso(new Date(d.getFullYear(), d.getMonth(), 1));
const fmtTime = (t = '') => {
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
const card = 'rounded-3xl border border-zinc-800 bg-zinc-950';
const field = 'w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#C8FF3E]';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#C8FF3E] px-4 py-2.5 text-sm font-bold text-[#09090B] transition hover:bg-[#d6ff6e] disabled:opacity-50';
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
const Stars = ({ n, size = 'h-4 w-4' }) => (
  <span className="inline-flex">
    {[0, 1, 2, 3, 4].map((i) => (
      <Star key={i} className={`${size} ${i < Math.round(n) ? 'fill-[#C8FF3E] text-[#C8FF3E]' : 'text-zinc-700'}`} />
    ))}
  </span>
);
const MonthNav = ({ m, setM }) => (
  <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
    <button onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))} className="rounded-lg p-1.5 text-zinc-400 hover:text-white"><ChevronLeft className="h-4 w-4" /></button>
    <span className="min-w-[130px] text-center text-sm font-bold text-white">{m.toLocaleString('default', { month: 'long', year: 'numeric' })}</span>
    <button onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))} className="rounded-lg p-1.5 text-zinc-400 hover:text-white"><ChevronRight className="h-4 w-4" /></button>
  </div>
);
const thisMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };

/* ---------- login log ---------- */
export const logLogin = (uid) =>
  supabase.from('login_events').insert({ user_id: uid }).then(({ error }) => { if (error) console.error('login log failed:', error); });

/* ---------- exercise tick-offs: square = done (+10), round = partial (+5) ---------- */
export function useLogs(uid, notify) {
  const [all, setAll] = useState([]);
  const today = iso(new Date());
  const load = async () => {
    if (!uid) return;
    const { data, error } = await supabase.from('exercise_logs').select('workout_id, log_date, status, points').eq('member_id', uid);
    if (error) notify('err', error.message);
    setAll(data || []);
  };
  useEffect(() => { load(); }, [uid]); // eslint-disable-line
  const map = {};
  all.filter((l) => l.log_date === today).forEach((l) => { map[l.workout_id] = l.status; });
  const total = all.reduce((a, l) => a + l.points, 0);
  const mark = async (wid, status) => {
    const { error } = map[wid] === status
      ? await supabase.from('exercise_logs').delete().eq('member_id', uid).eq('workout_id', wid).eq('log_date', today)
      : await supabase.from('exercise_logs').upsert({ member_id: uid, workout_id: wid, log_date: today, status }, { onConflict: 'member_id,workout_id,log_date' });
    if (error) return notify('err', error.message);
    load();
  };
  return { map, total, mark };
}

export function Checks({ status, onMark }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" title="Done · +10 pts" onClick={() => onMark('done')}
        className={`flex h-7 w-7 items-center justify-center rounded-md border-2 transition ${status === 'done' ? 'border-[#C8FF3E] bg-[#C8FF3E] text-[#09090B]' : 'border-zinc-600 text-transparent hover:border-[#C8FF3E]'}`}>
        <Check className="h-4 w-4" />
      </button>
      <button type="button" title="Partly done · +5 pts" onClick={() => onMark('partial')}
        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition ${status === 'partial' ? 'border-amber-400 bg-amber-400 text-[#09090B]' : 'border-zinc-600 text-transparent hover:border-amber-400'}`}>
        <Check className="h-4 w-4" />
      </button>
    </div>
  );
}

export const CheckLegend = () => (
  <span className="flex items-center gap-3 text-[11px] font-normal text-zinc-400">
    <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded-[3px] bg-[#C8FF3E]" />Done +10</span>
    <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded-full bg-amber-400" />Partial +5</span>
  </span>
);

/* ---------- member rates trainer (monthly stars) ---------- */
export function RateTrainer({ uid, trainer, notify }) {
  const month = monthStart();
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  useEffect(() => {
    (async () => {
      if (!trainer) return setStars(0);
      const { data } = await supabase.from('trainer_ratings').select('stars').eq('member_id', uid).eq('trainer_id', trainer.id).eq('month', month).maybeSingle();
      setStars(data?.stars || 0);
    })();
  }, [trainer?.id]); // eslint-disable-line
  if (!trainer) return null;

  const rate = async (n) => {
    const { error } = await supabase.from('trainer_ratings').upsert({ member_id: uid, trainer_id: trainer.id, month, stars: n }, { onConflict: 'member_id,trainer_id,month' });
    if (error) return notify('err', error.message);
    setStars(n);
    notify('ok', `You gave ${trainer.full_name} ${n} star${n > 1 ? 's' : ''} for this month.`);
  };
  const shown = hover || stars;
  return (
    <div className={`${card} max-w-lg p-6`}>
      <div className="text-sm font-bold text-white">Rate {trainer.full_name} — {new Date().toLocaleString('default', { month: 'long' })}</div>
      <p className="mt-1 text-xs text-zinc-400">One rating per month. You can change it until the month ends.</p>
      <div className="mt-4 flex gap-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} onMouseEnter={() => setHover(n)} onClick={() => rate(n)} aria-label={`${n} stars`}>
            <Star className={`h-9 w-9 transition ${n <= shown ? 'fill-[#C8FF3E] text-[#C8FF3E]' : 'text-zinc-700'}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- trainer: stars gained, month by month ---------- */
export function TrainerStars({ uid, notify }) {
  const [rows, setRows] = useState([]);
  const [names, setNames] = useState({});
  const [m, setM] = useState(thisMonth);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('trainer_ratings').select('member_id, month, stars').eq('trainer_id', uid);
      if (error) return notify('err', error.message);
      setRows(data || []);
      const ids = [...new Set((data || []).map((r) => r.member_id))];
      if (ids.length) {
        const { data: p } = await supabase.from('profiles').select('id, full_name').in('id', ids);
        setNames(Object.fromEntries((p || []).map((x) => [x.id, x.full_name])));
      }
    })();
  }, [uid]); // eslint-disable-line

  const key = iso(m);
  const cur = rows.filter((r) => r.month === key);
  const total = cur.reduce((a, r) => a + r.stars, 0);
  const avg = cur.length ? total / cur.length : 0;
  const now = new Date();
  const hist = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const rs = rows.filter((r) => r.month === iso(d));
    return { k: iso(d), label: d.toLocaleString('default', { month: 'short' }), total: rs.reduce((a, r) => a + r.stars, 0) };
  });
  const max = Math.max(1, ...hist.map((h) => h.total));

  return (
    <div className="space-y-6">
      <Head title="Stars" sub="Stars your members gave you, month by month."><MonthNav m={m} setM={setM} /></Head>
      <div className="grid gap-4 md:grid-cols-3">
        {[['Stars this month', total], ['Average rating', cur.length ? avg.toFixed(1) : '–'], ['Members who rated', cur.length]].map(([l, v]) => (
          <div key={l} className={`${card} p-6`}>
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{l}</div>
            <div className="mt-2 text-4xl font-black text-[#C8FF3E]">{v}</div>
          </div>
        ))}
      </div>

      <div className={`${card} p-6`}>
        <div className="mb-4 text-sm font-bold text-white">Stars gained — last 6 months</div>
        <div className="flex h-40 items-stretch gap-3">
          {hist.map((h) => (
            <button key={h.k} onClick={() => setM(new Date(h.k + 'T00:00:00'))} className="flex flex-1 flex-col items-center gap-1">
              <span className="h-4 text-[10px] text-zinc-400">{h.total || ''}</span>
              <div className="flex w-full flex-1 items-end">
                <div className={`w-full rounded-t-lg ${h.k === key ? 'bg-[#C8FF3E]' : 'bg-zinc-700 hover:bg-zinc-600'}`} style={{ height: `${(h.total / max) * 100}%`, minHeight: h.total ? 4 : 0 }} />
              </div>
              <span className={`text-xs font-semibold ${h.k === key ? 'text-[#C8FF3E]' : 'text-zinc-400'}`}>{h.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
        <div className="px-6 py-4 text-sm font-bold text-white">Ratings in {m.toLocaleString('default', { month: 'long' })}</div>
        {cur.length === 0 ? <Empty>No ratings this month yet.</Empty> : cur.map((r) => (
          <div key={r.member_id} className="flex items-center justify-between px-6 py-3.5 text-sm">
            <span className="font-medium text-white">{names[r.member_id] || 'Member'}</span>
            <Stars n={r.stars} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- best trainer of the month (aggregates only, via RPC) ---------- */
export function TrainerLeaderboard({ uid, notify }) {
  const [m, setM] = useState(thisMonth);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    (async () => {
      setBusy(true);
      const { data, error } = await supabase.rpc('trainer_leaderboard', { p_month: iso(m) });
      if (error) notify('err', error.message);
      setRows(data || []);
      setBusy(false);
    })();
  }, [m]); // eslint-disable-line

  const rated = rows.filter((r) => r.ratings > 0);
  const unrated = rows.filter((r) => r.ratings === 0);
  const win = rated[0];
  const live = iso(m) === monthStart();
  const monthName = m.toLocaleString('default', { month: 'long' });
  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1);

  return (
    <div className="space-y-6">
      <Head title="Trainer Leaderboard" sub="Best trainer of the month, ranked by average member stars."><MonthNav m={m} setM={setM} /></Head>

      <div className="rounded-3xl bg-gradient-to-br from-[#C8FF3E] to-[#7fd11a] p-6 text-[#09090B]">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest"><Trophy className="h-4 w-4" />{live ? `Leading in ${monthName}` : `Trainer of ${monthName}`}</div>
        {win ? (
          <>
            <div className="mt-2 text-4xl font-black">{win.full_name || 'Trainer'}{win.trainer_id === uid ? ' (you!)' : ''}</div>
            <div className="mt-1 text-sm font-semibold">★ {Number(win.avg_stars).toFixed(1)} average · {win.ratings} rating{win.ratings === 1 ? '' : 's'} · {win.total_stars} stars</div>
          </>
        ) : (
          <div className="mt-2 text-lg font-bold">{busy ? 'Loading…' : 'No ratings yet this month.'}</div>
        )}
      </div>

      <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
        <div className="px-6 py-4 text-sm font-bold text-white">Ranking</div>
        {rated.length === 0 ? <Empty>No trainer has been rated in {monthName} yet.</Empty> : rated.map((r, i) => (
          <div key={r.trainer_id} className={`flex items-center gap-4 px-6 py-4 ${r.trainer_id === uid ? 'bg-[#C8FF3E]/5' : ''}`}>
            <div className="w-8 text-center text-xl font-black text-zinc-300">{medal(i)}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-semibold text-white">{r.full_name || 'Trainer'}{r.trainer_id === uid && <span className="rounded-full bg-[#C8FF3E] px-2 py-0.5 text-[10px] font-black text-[#09090B]">YOU</span>}</div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                <div className="h-full rounded-full bg-[#C8FF3E]" style={{ width: `${(Number(r.avg_stars) / 5) * 100}%` }} />
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-black text-[#C8FF3E]">★ {Number(r.avg_stars).toFixed(1)}</div>
              <div className="text-[11px] text-zinc-400">{r.ratings} rating{r.ratings === 1 ? '' : 's'} · {r.total_stars} stars</div>
            </div>
          </div>
        ))}
        {unrated.map((r) => (
          <div key={r.trainer_id} className="flex items-center gap-4 px-6 py-3 text-sm text-zinc-500">
            <div className="w-8 text-center">–</div>
            <div className="flex-1">{r.full_name || 'Trainer'}{r.trainer_id === uid ? ' (you)' : ''}</div>
            <div className="text-xs">No ratings yet</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- friends: requests, today's plan, points, nudges ---------- */
export function FriendsTab({ uid, notify }) {
  const [fr, setFr] = useState([]);
  const [dir, setDir] = useState([]);
  const [plans, setPlans] = useState([]);
  const [logs, setLogs] = useState([]);
  const [nudges, setNudges] = useState([]);
  const [q, setQ] = useState('');
  const [times, setTimes] = useState({});

  const load = async () => {
    const [a, d] = await Promise.all([
      supabase.from('friendships').select('*').or(`requester_id.eq.${uid},addressee_id.eq.${uid}`),
      supabase.from('profiles').select('id, full_name').eq('role', 'member'),
    ]);
    if (a.error) return notify('err', a.error.message);
    const rows = a.data || [];
    setFr(rows);
    setDir(d.data || []);
    const ids = [uid, ...rows.filter((r) => r.status === 'accepted').map((r) => (r.requester_id === uid ? r.addressee_id : r.requester_id))];
    const [w, l, n] = await Promise.all([
      supabase.from('member_workouts').select('member_id, exercise, class_name').eq('day', todayIdx()).in('member_id', ids),
      supabase.from('exercise_logs').select('member_id, log_date, points').in('member_id', ids),
      supabase.from('friend_nudges').select('*').eq('to_id', uid).eq('seen', false).order('created_at', { ascending: false }),
    ]);
    setPlans(w.data || []);
    setLogs(l.data || []);
    setNudges(n.data || []);
  };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [uid]); // eslint-disable-line

  const name = (id) => dir.find((p) => p.id === id)?.full_name || 'Member';
  const other = (r) => (r.requester_id === uid ? r.addressee_id : r.requester_id);
  const friends = fr.filter((r) => r.status === 'accepted');
  const incoming = fr.filter((r) => r.status === 'pending' && r.addressee_id === uid);
  const outgoing = fr.filter((r) => r.status === 'pending' && r.requester_id === uid);
  const related = new Set(fr.map(other));
  const results = dir.filter((p) => p.id !== uid && !related.has(p.id) && (p.full_name || '').toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);

  const today = iso(new Date());
  const pts = (id) => logs.filter((l) => l.member_id === id).reduce((a, l) => a + l.points, 0);
  const todayPts = (id) => logs.filter((l) => l.member_id === id && l.log_date === today).reduce((a, l) => a + l.points, 0);
  const planOf = (id) => plans.filter((p) => p.member_id === id);
  const labelsOf = (id) => {
    const s = new Map();
    planOf(id).forEach((p) => [p.class_name, p.exercise].filter(Boolean).forEach((x) => s.set(x.trim().toLowerCase(), x.trim())));
    return s;
  };
  const shared = (id) => { const mine = labelsOf(uid); return [...labelsOf(id)].filter(([k]) => mine.has(k)).map(([, v]) => v); };
  const board = [uid, ...friends.map(other)].map((id) => ({ id, p: pts(id) })).sort((a, b) => b.p - a.p);

  const act = async (p) => { const { error } = await p; if (error) return notify('err', error.message); load(); };
  const add = (id) => act(supabase.from('friendships').insert({ requester_id: uid, addressee_id: id }));
  const accept = (id) => act(supabase.from('friendships').update({ status: 'accepted' }).eq('id', id));
  const remove = (id) => act(supabase.from('friendships').delete().eq('id', id));
  const nudge = async (fid, topic) => {
    const at = times[fid] || '18:00';
    const { error } = await supabase.from('friend_nudges').insert({ from_id: uid, to_id: fid, topic, at_time: at });
    if (error) return notify('err', error.message);
    notify('ok', `Nudge sent to ${name(fid)} for ${fmtTime(at)}.`);
  };
  const reply = async (n, yes) => {
    if (yes) {
      const { error } = await supabase.from('friend_nudges').insert({ from_id: uid, to_id: n.from_id, topic: n.topic, at_time: n.at_time, kind: 'accept' });
      if (error) return notify('err', error.message);
    }
    act(supabase.from('friend_nudges').update({ seen: true }).eq('id', n.id));
  };

  return (
    <div className="space-y-6">
      <Head title="Friends" sub="Train together — see each other's plan and points. No chat, just nudges." />

      {nudges.length > 0 && (
        <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
          <div className="flex items-center gap-2 px-6 py-4 text-sm font-bold text-white"><BellRing className="h-4 w-4 text-[#C8FF3E]" />Nudges for you</div>
          {nudges.map((n) => (
            <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-sm">
              <span className="text-zinc-200">
                <b className="text-white">{name(n.from_id)}</b>{n.kind === 'accept' ? ' is in for ' : ' wants to do '}
                <b className="text-[#C8FF3E]">{n.topic}</b> together at <b className="text-white">{fmtTime(n.at_time)}</b>
              </span>
              <span className="flex gap-2">
                {n.kind === 'invite' && <button onClick={() => reply(n, true)} className={`${btn} !py-1.5`}>I'm in 👍</button>}
                <button onClick={() => reply(n, false)} className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white">Dismiss</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div>
        <div className="mb-3 text-sm font-bold text-white">Today with friends</div>
        {friends.length === 0 ? (
          <div className={card}><Empty>No friends yet — find someone below.</Empty></div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {friends.map((r) => {
              const id = other(r);
              const plan = planOf(id);
              const sh = shared(id);
              const cls = [...new Set(plan.map((p) => p.class_name).filter(Boolean))];
              return (
                <div key={r.id} className={`${card} p-5`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-white">{name(id)}</div>
                      <div className="text-xs text-zinc-400">⭐ {pts(id)} pts · +{todayPts(id)} today</div>
                    </div>
                    <button onClick={() => remove(r.id)} title="Remove friend" className="text-zinc-600 hover:text-red-400"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="mt-3 text-sm text-zinc-300">
                    {plan.length === 0 ? 'Rest day' : (
                      <>
                        {cls.length > 0 && <span className="font-semibold text-[#C8FF3E]">{cls.join(' · ')} — </span>}
                        {plan.map((p) => p.exercise).slice(0, 4).join(', ')}{plan.length > 4 ? '…' : ''}
                      </>
                    )}
                  </div>
                  {sh.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-[#C8FF3E]/30 bg-[#C8FF3E]/5 p-3">
                      <div className="text-xs font-bold text-[#C8FF3E]">🤝 Same today: {sh.slice(0, 3).join(', ')}</div>
                      <div className="mt-2 flex gap-2">
                        <input type="time" className={`${field} !w-auto`} value={times[id] || '18:00'} onChange={(e) => setTimes({ ...times, [id]: e.target.value })} />
                        <button onClick={() => nudge(id, sh[0])} className={btn}><BellRing className="h-4 w-4" />Nudge</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {friends.length > 0 && (
        <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
          <div className="flex items-center gap-2 px-6 py-4 text-sm font-bold text-white"><Trophy className="h-4 w-4 text-[#C8FF3E]" />Points leaderboard</div>
          {board.map((b, i) => (
            <div key={b.id} className={`flex items-center gap-4 px-6 py-3 text-sm ${b.id === uid ? 'bg-[#C8FF3E]/5' : ''}`}>
              <span className="w-6 text-center text-lg">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
              <span className="flex-1 font-medium text-white">{b.id === uid ? 'You' : name(b.id)}</span>
              <span className="font-bold text-[#C8FF3E]">{b.p} pts</span>
            </div>
          ))}
        </div>
      )}

      {(incoming.length > 0 || outgoing.length > 0) && (
        <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
          <div className="px-6 py-4 text-sm font-bold text-white">Requests</div>
          {incoming.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm">
              <span className="text-white"><b>{name(r.requester_id)}</b> wants to be friends</span>
              <span className="flex gap-2">
                <button onClick={() => accept(r.id)} className={`${btn} !py-1.5`}>Accept</button>
                <button onClick={() => remove(r.id)} className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white">Decline</button>
              </span>
            </div>
          ))}
          {outgoing.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-6 py-3.5 text-sm">
              <span className="text-zinc-300">Request sent to <b className="text-white">{name(r.addressee_id)}</b></span>
              <button onClick={() => remove(r.id)} className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white">Cancel</button>
            </div>
          ))}
        </div>
      )}

      <div className={`${card} p-6`}>
        <div className="text-sm font-bold text-white">Find members</div>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input className={`${field} !pl-9`} placeholder="Search by name…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="mt-3 divide-y divide-zinc-800/80">
          {results.length === 0 ? <p className="py-4 text-sm text-zinc-500">No members to show.</p> : results.map((p) => (
            <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-white">{p.full_name || 'Member'}</span>
              <button onClick={() => add(p.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8FF3E]/40 px-3 py-1.5 text-xs font-bold text-[#C8FF3E] hover:bg-[#C8FF3E]/10"><UserPlus className="h-3.5 w-3.5" />Add friend</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- admin: member database + login log ---------- */
export function AdminPanel({ tab, notify }) {
  const [d, setD] = useState({ p: [], tm: [], le: [], ex: [], rt: [] });
  const [q, setQ] = useState('');
  const [rf, setRf] = useState('all');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    const res = await Promise.all([
      supabase.from('profiles').select('id, full_name, role, email'),
      supabase.from('trainer_members').select('trainer_id, member_id'),
      supabase.from('login_events').select('user_id, logged_at').order('logged_at', { ascending: false }).limit(1000),
      supabase.from('exercise_logs').select('member_id, points'),
      supabase.from('trainer_ratings').select('trainer_id, stars'),
    ]);
    const bad = res.find((r) => r.error);
    if (bad) notify('err', bad.error.message);
    setD({ p: res[0].data || [], tm: res[1].data || [], le: res[2].data || [], ex: res[3].data || [], rt: res[4].data || [] });
    setBusy(false);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const prof = (id) => d.p.find((x) => x.id === id);
  const login = (id) => { const ev = d.le.filter((e) => e.user_id === id); return { n: ev.length, last: ev[0]?.logged_at }; };
  const points = (id) => d.ex.filter((e) => e.member_id === id).reduce((a, e) => a + e.points, 0);
  const rating = (id) => { const rs = d.rt.filter((r) => r.trainer_id === id); return rs.length ? { avg: rs.reduce((a, r) => a + r.stars, 0) / rs.length, n: rs.length } : null; };
  const members = d.p.filter((p) => p.role === 'member');
  const trainers = d.p.filter((p) => p.role === 'trainer');
  const todayLogins = d.le.filter((e) => iso(new Date(e.logged_at)) === iso(new Date())).length;
  const fmt = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');

  const Refresh = <button onClick={load} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 hover:text-white"><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />Refresh</button>;

  if (tab === 'logins') {
    return (
      <div className="space-y-6">
        <Head title="Login Log" sub="Every sign-in to KINETIC, newest first (latest 100).">{Refresh}</Head>
        <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
          {d.le.length === 0 ? <Empty>No logins recorded yet — they appear from the next sign-in.</Empty> : d.le.slice(0, 100).map((e, i) => {
            const p = prof(e.user_id);
            return (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
                <span><b className="text-white">{p?.full_name || e.user_id.slice(0, 8)}</b> <span className="text-xs text-zinc-500">{p?.email}</span></span>
                <span className="flex items-center gap-3">
                  <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] uppercase text-[#C8FF3E]">{p?.role || '?'}</span>
                  <span className="text-xs text-zinc-400">{fmt(e.logged_at)}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tab === 'members') {
    const rows = d.p.filter((p) => (rf === 'all' || p.role === rf) && `${p.full_name || ''} ${p.email || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
    return (
      <div className="space-y-6">
        <Head title="Members Database" sub="Everyone on the platform, with activity at a glance.">{Refresh}</Head>
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input className={`${field} !pl-9`} placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {['all', 'member', 'trainer', 'admin'].map((r) => (
            <button key={r} onClick={() => setRf(r)} className={`rounded-xl px-3.5 py-2 text-sm font-semibold capitalize ${rf === r ? 'bg-[#C8FF3E] text-[#09090B]' : 'border border-zinc-800 bg-zinc-900 text-zinc-300'}`}>{r}</button>
          ))}
        </div>
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs uppercase tracking-wider text-zinc-400">
              <tr>{['Name', 'Role', 'Trainer / Members', 'Points / Stars', 'Logins', 'Last login'].map((h) => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {rows.map((p) => {
                const lg = login(p.id);
                const link = d.tm.find((l) => l.member_id === p.id);
                const rt = rating(p.id);
                return (
                  <tr key={p.id}>
                    <td className="px-5 py-3"><div className="font-semibold text-white">{p.full_name || '—'}</div><div className="text-xs text-zinc-500">{p.email}</div></td>
                    <td className="px-5 py-3"><span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] uppercase text-[#C8FF3E]">{p.role}</span></td>
                    <td className="px-5 py-3 text-zinc-300">{p.role === 'member' ? (link ? prof(link.trainer_id)?.full_name || '—' : 'Unassigned') : p.role === 'trainer' ? `${d.tm.filter((l) => l.trainer_id === p.id).length} members` : '—'}</td>
                    <td className="px-5 py-3 text-zinc-300">{p.role === 'member' ? `⭐ ${points(p.id)} pts` : p.role === 'trainer' ? (rt ? `★ ${rt.avg.toFixed(1)} (${rt.n})` : '—') : '—'}</td>
                    <td className="px-5 py-3 text-zinc-300">{lg.n}</td>
                    <td className="px-5 py-3 text-xs text-zinc-400">{fmt(lg.last)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <Empty>No matching users.</Empty>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Head title="Gym Manager" sub="Platform overview.">{Refresh}</Head>
      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
        {[['Members', members.length], ['Trainers', trainers.length], ['Active links', d.tm.length], ['Logins today', todayLogins], ['Points awarded', d.ex.reduce((a, e) => a + e.points, 0)]].map(([l, v]) => (
          <div key={l} className={`${card} p-5`}>
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{l}</div>
            <div className="mt-2 text-3xl font-black text-[#C8FF3E]">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- trainer: which of MY members came today (attendance = daily check-in streak) ---------- */
const streakOf = (dates) => {
  const set = new Set(dates);
  let n = 0;
  const d = new Date();
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
};

export function TrainerAttendance({ members, notify }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!members.length) return setRows([]);
    setBusy(true);
    const { data, error } = await supabase.from('workout_checkins').select('member_id, log_date, created_at').in('member_id', members.map((m) => m.id));
    setBusy(false);
    if (error) return notify('err', error.message);
    setRows(data || []);
  };
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [members]); // eslint-disable-line

  const today = iso(new Date());
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return { k: iso(d), l: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()] };
  });
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 29);

  const info = members.map((m) => {
    const mine = rows.filter((r) => r.member_id === m.id);
    const dates = mine.map((r) => r.log_date);
    const set = new Set(dates);
    const last = dates.reduce((a, b) => (a > b ? a : b), '');
    return {
      m,
      here: set.has(today),
      at: mine.find((r) => r.log_date === today)?.created_at,
      streak: streakOf(dates),
      last,
      week: days.map((d) => set.has(d.k)),
      n30: dates.filter((d) => d >= iso(cutoff)).length,
    };
  }).sort((a, b) => (a.m.full_name || '').localeCompare(b.m.full_name || ''));

  const came = info.filter((x) => x.here);
  const notYet = info.filter((x) => !x.here);
  const weekRate = info.length ? Math.round((info.reduce((a, x) => a + x.week.filter(Boolean).length, 0) / (info.length * 7)) * 100) : 0;
  const ago = (d) => {
    if (!d) return 'Never checked in';
    const n = Math.round((new Date(today + 'T00:00:00') - new Date(d + 'T00:00:00')) / 864e5);
    return n === 1 ? 'Last seen yesterday' : `Last seen ${n} days ago`;
  };
  const Streak = ({ n }) => <span className={`flex items-center gap-1 text-sm font-bold ${n > 0 ? 'text-[#C8FF3E]' : 'text-zinc-600'}`}><Flame className="h-4 w-4" />{n}</span>;

  return (
    <div className="space-y-6">
      <Head title="Attendance" sub={`${new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} — members check in themselves; the streak is their attendance.`}>
        <button onClick={load} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-200 hover:text-white"><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />Refresh</button>
      </Head>

      {members.length === 0 ? (
        <div className={card}><Empty>No members linked to you yet.</Empty></div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {[['Came today', `${came.length} / ${members.length}`], ['Not yet', notYet.length], ['7-day attendance', `${weekRate}%`]].map(([l, v]) => (
              <div key={l} className={`${card} p-6`}>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{l}</div>
                <div className="mt-2 text-4xl font-black text-[#C8FF3E]">{v}</div>
              </div>
            ))}
          </div>

          <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
            <div className="px-6 py-4 text-sm font-bold text-white">✅ Came today ({came.length})</div>
            {came.length === 0 ? <Empty>No one has checked in yet today.</Empty> : came.map((x) => (
              <div key={x.m.id} className="flex items-center gap-3 px-6 py-3.5 text-sm">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#C8FF3E]" />
                <span className="flex-1 font-semibold text-white">{x.m.full_name || x.m.id}</span>
                <span className="text-xs text-zinc-400">{x.at ? new Date(x.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}</span>
                <Streak n={x.streak} />
              </div>
            ))}
          </div>

          <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
            <div className="px-6 py-4 text-sm font-bold text-white">⏳ Not checked in yet ({notYet.length})</div>
            {notYet.length === 0 ? <Empty>Everyone has checked in today 🎉</Empty> : notYet.map((x) => (
              <div key={x.m.id} className="flex items-center gap-3 px-6 py-3.5 text-sm">
                <span className="h-5 w-5 shrink-0 rounded-full border-2 border-zinc-700" />
                <span className="flex-1 font-semibold text-white">{x.m.full_name || x.m.id}</span>
                <span className="text-xs text-zinc-500">{ago(x.last)}</span>
                <Streak n={x.streak} />
              </div>
            ))}
          </div>

          <div className={`${card} overflow-x-auto`}>
            <div className="px-6 py-4 text-sm font-bold text-white">Last 7 days</div>
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="border-y border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-6 py-2 font-semibold">Member</th>
                  {days.map((d, i) => <th key={d.k} className={`px-1.5 py-2 text-center font-semibold ${i === 6 ? 'text-[#C8FF3E]' : ''}`}>{d.l}</th>)}
                  <th className="px-4 py-2 text-center font-semibold">Streak</th>
                  <th className="px-4 py-2 text-center font-semibold">30 days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {info.map((x) => (
                  <tr key={x.m.id}>
                    <td className="px-6 py-3 font-medium text-white">{x.m.full_name || x.m.id}</td>
                    {x.week.map((on, i) => (
                      <td key={i} className="px-1.5 py-3 text-center"><span className={`inline-block h-4 w-4 rounded-full ${on ? 'bg-[#C8FF3E]' : 'bg-zinc-800'}`} /></td>
                    ))}
                    <td className="px-4 py-3 text-center"><span className="inline-flex"><Streak n={x.streak} /></span></td>
                    <td className="px-4 py-3 text-center text-zinc-300">{x.n30}/30</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- trainer: full-week plan + what a member actually completed (7 or 30 days) ---------- */
export function TrainerWeekReport({ members, notify }) {
  const [memberId, setMemberId] = useState('');
  const [range, setRange] = useState(7);
  const [d, setD] = useState({ w: [], f: [], l: [], c: [] });
  const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayIdx = (dt) => (dt.getDay() + 6) % 7;

  useEffect(() => { if (!members.some((m) => m.id === memberId)) setMemberId(members[0]?.id || ''); }, [members]); // eslint-disable-line
  useEffect(() => {
    if (!memberId) return;
    (async () => {
      const from = new Date();
      from.setDate(from.getDate() - 29);
      const f0 = iso(from);
      const res = await Promise.all([
        supabase.from('member_workouts').select('id, day, exercise, class_name').eq('member_id', memberId).order('created_at'),
        supabase.from('member_diet_items').select('day, calories, protein, carbs, fat').eq('member_id', memberId),
        supabase.from('exercise_logs').select('workout_id, log_date, status, points').eq('member_id', memberId).gte('log_date', f0),
        supabase.from('workout_checkins').select('log_date').eq('member_id', memberId).gte('log_date', f0),
      ]);
      const bad = res.find((r) => r.error);
      if (bad) notify('err', bad.error.message);
      setD({ w: res[0].data || [], f: res[1].data || [], l: res[2].data || [], c: res[3].data || [] });
    })();
  }, [memberId]); // eslint-disable-line

  const rows = Array.from({ length: range }, (_, i) => {
    const x = new Date();
    x.setDate(x.getDate() - i);
    const k = iso(x);
    const logs = d.l.filter((l) => l.log_date === k);
    return {
      x, k,
      planned: d.w.filter((w) => w.day === dayIdx(x)).length,
      done: logs.filter((l) => l.status === 'done').length,
      part: logs.filter((l) => l.status === 'partial').length,
      pts: logs.reduce((a, l) => a + l.points, 0),
      here: d.c.some((c) => c.log_date === k),
    };
  });
  const planned = rows.reduce((a, r) => a + r.planned, 0);
  const completion = planned ? Math.min(100, Math.round((rows.reduce((a, r) => a + r.done + r.part * 0.5, 0) / planned) * 100)) : 0;
  const stat = [
    ['Check-ins', `${rows.filter((r) => r.here).length}/${range}`],
    ['Workout completion', `${completion}%`],
    ['Points earned', rows.reduce((a, r) => a + r.pts, 0)],
  ];

  return (
    <div className="space-y-6">
      <Head title="Weekly Report" sub="The full week's plan at a glance, plus what the member actually completed.">
        <div className="flex flex-wrap gap-2">
          {members.length > 0 && (
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} className={`${field} !w-auto min-w-[180px]`}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.id}</option>)}
            </select>
          )}
          {[7, 30].map((n) => (
            <button key={n} onClick={() => setRange(n)} className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${range === n ? 'bg-[#C8FF3E] text-[#09090B]' : 'border border-zinc-800 bg-zinc-900 text-zinc-300'}`}>{n === 7 ? '1 week' : '1 month'}</button>
          ))}
        </div>
      </Head>

      {members.length === 0 ? (
        <div className={card}><Empty>No members linked to you yet.</Empty></div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {stat.map(([l, v]) => (
              <div key={l} className={`${card} p-6`}>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{l} · last {range} days</div>
                <div className="mt-2 text-4xl font-black text-[#C8FF3E]">{v}</div>
              </div>
            ))}
          </div>

          <div className={`${card} p-6`}>
            <div className="text-sm font-bold text-white">Weekly plan (repeats every week)</div>
            <div className="mt-4 grid gap-3 md:grid-cols-7">
              {DN.map((n, i) => {
                const ws = d.w.filter((w) => w.day === i);
                const fs = d.f.filter((f) => f.day === i);
                const t = fs.reduce((a, f) => ({ k: a.k + f.calories, p: a.p + f.protein, c: a.c + f.carbs, f: a.f + f.fat }), { k: 0, p: 0, c: 0, f: 0 });
                const cls = [...new Set(ws.map((w) => w.class_name).filter(Boolean))];
                return (
                  <div key={n} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-xs">
                    <div className="font-black text-[#C8FF3E]">{n}</div>
                    <div className="mt-2 font-semibold text-white">🏋️ {ws.length ? `${ws.length} exercise${ws.length > 1 ? 's' : ''}` : 'Rest'}</div>
                    {cls.length > 0 && <div className="text-[10px] font-bold text-[#C8FF3E]">{cls.join(' · ')}</div>}
                    <div className="mt-1 space-y-0.5 text-zinc-400">{ws.slice(0, 4).map((w) => <div key={w.id} className="truncate">{w.exercise}</div>)}{ws.length > 4 && <div>+{ws.length - 4} more</div>}</div>
                    <div className="mt-3 font-semibold text-white">🍽️ {t.k ? `${t.k} kcal` : 'No diet'}</div>
                    {t.k > 0 && <div className="text-[10px] text-zinc-400">P {t.p} · C {t.c} · F {t.f}</div>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className={`${card} divide-y divide-zinc-800/80 overflow-hidden`}>
            <div className="px-6 py-4 text-sm font-bold text-white">Day by day — last {range} days</div>
            {rows.map((r) => (
              <div key={r.k} className="flex items-center gap-3 px-6 py-3 text-sm">
                <span className="w-24 shrink-0 font-semibold text-white">{r.x.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${r.here ? 'bg-[#C8FF3E] text-[#09090B]' : 'bg-zinc-800 text-zinc-500'}`}>{r.here ? 'PRESENT' : 'ABSENT'}</span>
                <span className="flex-1 text-xs text-zinc-300">
                  {r.planned === 0 ? <span className="text-zinc-500">Rest day</span> : `${r.done} done · ${r.part} partial · of ${r.planned} planned`}
                </span>
                <span className="font-bold text-[#C8FF3E]">{r.pts ? `+${r.pts}` : ''}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-zinc-500">Plans aren't saved by date: if you edit a day's plan, past days show the new plan. Check-ins and completed exercises are saved by date and stay accurate.</p>
        </>
      )}
    </div>
  );
}