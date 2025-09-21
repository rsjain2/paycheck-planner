import React, { useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, ReferenceLine } from "recharts";
import { motion } from "framer-motion";

/**
 * Paycheck Planner – React (plain JSX version)
 * - Removed all TypeScript-specific syntax so it runs in .jsx
 * - Local date parsing to avoid off-by-one issues
 */

// ---------- Constants ----------
const FREQUENCIES = ["one-time", "weekly", "biweekly", "semimonthly", "monthly"]; // no TS

// ---------- Helpers ----------
const fmtMoney = (n) => n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });

function pad2(n) { return n.toString().padStart(2, "0"); }

function toLocalISODate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseLocalISODate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function parseLocalMonthISO(iso) {
  const [yStr, mStr] = iso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  return new Date(y, (m || 1) - 1, 1);
}

function addDays(d, delta) {
  const x = new Date(d);
  x.setDate(x.getDate() + delta);
  return x;
}

function monthRange(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { start, end };
}

function daysInMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------- Generators ----------
function generatePaycheckOccurrences(p, viewStart, viewEnd) {
  const out = [];
  const start = parseLocalISODate(p.startDate);
  const label = p.label || "Paycheck";

  if (p.frequency === "one-time") {
    if (start >= viewStart && start <= viewEnd) out.push({ date: start, amount: p.amount, label });
    return out;
  }

  if (p.frequency === "semimonthly") {
    const days = p.semimonthDays && p.semimonthDays.length ? p.semimonthDays : [1, 15];
    const cursor = new Date(viewStart.getFullYear(), viewStart.getMonth(), 1);
    while (cursor <= viewEnd) {
      for (const d of days) {
        const maxD = daysInMonth(cursor);
        const day = Math.min(d, maxD);
        const occ = new Date(cursor.getFullYear(), cursor.getMonth(), day);
        if (occ >= viewStart && occ <= viewEnd && occ >= start) out.push({ date: occ, amount: p.amount, label });
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return out.sort((a, b) => a.date - b.date);
  }

  if (p.frequency === "monthly") {
    let cursor = new Date(Math.max(start.getTime(), viewStart.getTime()));
    cursor.setDate(start.getDate());
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), start.getDate());
    while (cursor <= viewEnd) {
      if (cursor >= viewStart) out.push({ date: new Date(cursor), amount: p.amount, label });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, start.getDate());
      const dim = daysInMonth(cursor);
      if (cursor.getDate() !== start.getDate()) cursor.setDate(Math.min(start.getDate(), dim));
    }
    return out;
  }

  // weekly/biweekly
  const step = p.frequency === "biweekly" ? 14 : 7;
  let cursor = new Date(start);
  while (cursor < viewStart) cursor = addDays(cursor, step);
  while (cursor <= viewEnd) {
    out.push({ date: new Date(cursor), amount: p.amount, label });
    cursor = addDays(cursor, step);
  }
  return out;
}

function generateBillOccurrences(b, viewStart, viewEnd) {
  const out = [];
  const startMonth = parseLocalMonthISO(b.startMonthISO);

  if (b.frequency === "one-time") {
    const d = new Date(startMonth.getFullYear(), startMonth.getMonth(), b.dueDay);
    if (d >= viewStart && d <= viewEnd) out.push({ date: d, amount: b.amount, name: b.name });
    return out;
  }

  const cursor = new Date(
    Math.max(startMonth.getTime(), new Date(viewStart.getFullYear(), viewStart.getMonth(), 1).getTime())
  );
  while (cursor <= viewEnd) {
    const dim = daysInMonth(cursor);
    const day = Math.min(b.dueDay, dim);
    const d = new Date(cursor.getFullYear(), cursor.getMonth(), day);
    if (d >= viewStart && d <= viewEnd) out.push({ date: d, amount: b.amount, name: b.name });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return out;
}

// ---------- Timeline ----------
function buildTimeline(startingBalance, paychecks, bills, rangeStart, rangeEnd) {
  const events = [];
  for (const p of paychecks) {
    for (const occ of generatePaycheckOccurrences(p, rangeStart, rangeEnd)) {
      events.push({ date: occ.date, delta: occ.amount, kind: "income", label: occ.label });
    }
  }
  for (const b of bills) {
    for (const occ of generateBillOccurrences(b, rangeStart, rangeEnd)) {
      events.push({ date: occ.date, delta: -occ.amount, kind: "bill", label: b.name });
    }
  }
  events.sort((a, b) => a.date - b.date);

  const days = [];
  let bal = startingBalance;
  let cursor = new Date(rangeStart);
  while (cursor <= rangeEnd) {
    const todays = events.filter(e => sameDay(e.date, cursor));
    const notes = [];
    for (const e of todays) {
      bal += e.delta;
      notes.push(`${e.kind === "income" ? "+" : "-"}${fmtMoney(Math.abs(e.delta))} ${e.label}`);
    }
    days.push({ date: new Date(cursor), balance: bal, tooltip: notes });
    cursor = addDays(cursor, 1);
  }
  const shortfall = days.some(d => d.balance < 0);
  const lowest = days.reduce((m, d) => Math.min(m, d.balance), Infinity);
  return { days, shortfall, lowest, events };
}

// ---------- UI Components ----------
function Section({ title, children }) {
  return (
    <div className="mb-6">
      <h2 className="text-xl font-semibold mb-3">{title}</h2>
      <div className="bg-white rounded-2xl shadow p-4">{children}</div>
    </div>
  );
}

function Calendar({ date, incomes, bills }) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const startWeekday = (first.getDay() + 6) % 7; // Monday=0
  const total = startWeekday + last.getDate();
  const rows = Math.ceil(total / 7);

  const grid = Array(rows * 7).fill(null);
  for (let d = 1; d <= last.getDate(); d++) grid[startWeekday + d - 1] = d;

  const isIncome = (d) => incomes.some(x => x.getDate() === d && x.getMonth() === date.getMonth() && x.getFullYear() === date.getFullYear());
  const isBill = (d) => bills.some(x => x.getDate() === d && x.getMonth() === date.getMonth() && x.getFullYear() === date.getFullYear());

  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="text-lg font-medium">{date.toLocaleString(undefined, { month: "long", year: "numeric" })}</div>
      </div>
      <div className="grid grid-cols-7 gap-2 text-center text-sm font-medium mb-1">
        {dow.map(d => (
          <div key={d} className="text-gray-500">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-2">
        {grid.map((d, i) => (
          <div
            key={i}
            className={`h-16 rounded-2xl border flex items-start justify-end p-1 relative ${d ? "bg-gray-50" : "bg-transparent border-transparent"}`}
          >
            {d && (
              <>
                <div className="text-xs text-gray-700">{d}</div>
                {isIncome(d) && <div className="absolute inset-x-1 bottom-1 h-2 rounded bg-green-500" />}
                {isBill(d) && <div className="absolute inset-x-1 bottom-4 h-2 rounded bg-orange-500" />}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-4 mt-3 text-sm">
        <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded bg-green-500"></span>Income</span>
        <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded bg-orange-500"></span>Bills</span>
      </div>
    </div>
  );
}

// ---------- Main Component ----------
export default function PaycheckPlanner() {
  const [viewMonth, setViewMonth] = useState(() => new Date());
  const [startingBalance, setStartingBalance] = useState(1576);

  const now = new Date();
  const monthAnchorISO = toLocalISODate(new Date(now.getFullYear(), now.getMonth(), 1));
  const startDateISO = toLocalISODate(now);

  const [paychecks, setPaychecks] = useState([
    { id: uuid(), amount: 2100, startDate: startDateISO, frequency: "biweekly", label: "Paycheck" }
  ]);

  const [bills, setBills] = useState([
    { id: uuid(), name: "Rent", amount: 775, dueDay: 1, startMonthISO: monthAnchorISO, frequency: "monthly" },
    { id: uuid(), name: "Car", amount: 548, dueDay: 5, startMonthISO: monthAnchorISO, frequency: "monthly" },
  ]);

  const { start, end } = useMemo(() => monthRange(viewMonth), [viewMonth]);

  const timeline = useMemo(() => buildTimeline(startingBalance, paychecks, bills, start, end), [startingBalance, paychecks, bills, start, end]);

  const incomeDates = useMemo(() => {
    const ds = [];
    paychecks.forEach(p => generatePaycheckOccurrences(p, start, end).forEach(o => ds.push(o.date)));
    return ds;
  }, [paychecks, start, end]);

  const billDates = useMemo(() => {
    const ds = [];
    bills.forEach(b => generateBillOccurrences(b, start, end).forEach(o => ds.push(o.date)));
    return ds;
  }, [bills, start, end]);

  const data = timeline.days.map(d => ({
    date: d.date.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    balance: Number(d.balance.toFixed(2)),
  }));

  function addPaycheck() {
    setPaychecks(p => ([
      ...p,
      { id: uuid(), amount: 1000, startDate: startDateISO, frequency: "monthly", label: "Paycheck" }
    ]));
  }

  function addBill() {
    setBills(b => ([
      ...b,
      { id: uuid(), name: "New Bill", amount: 100, dueDay: 15, startMonthISO: monthAnchorISO, frequency: "monthly" }
    ]));
  }

  function updatePaycheck(id, patch) {
    setPaychecks(p => p.map(x => (x.id === id ? { ...x, ...patch } : x)));
  }
  function updateBill(id, patch) {
    setBills(p => p.map(x => (x.id === id ? { ...x, ...patch } : x)));
  }
  function removePaycheck(id) { setPaychecks(p => p.filter(x => x.id !== id)); }
  function removeBill(id) { setBills(b => b.filter(x => x.id !== id)); }

  return (
    <div className="min-h-screen bg-gray-100 p-6">
      <div className="max-w-6xl mx-auto">
        <motion.h1 initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-3xl font-bold mb-6">
          Paycheck Planner
        </motion.h1>

        {timeline.shortfall && (
          <div className="mb-4 p-4 bg-red-50 border border-red-200 text-red-800 rounded-2xl">
            Warning: Your projected balance dips below $0. Lowest point: {fmtMoney(timeline.lowest)}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Section title="Calendar">
              <div className="flex items-center justify-between mb-3">
                <button className="px-3 py-1 rounded-2xl bg-white border shadow" onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}>
                  ◀ Prev
                </button>
                <div className="text-sm text-gray-600">Balance at month end: {fmtMoney(timeline.days.at(-1)?.balance ?? 0)}</div>
                <button className="px-3 py-1 rounded-2xl bg-white border shadow" onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}>
                  Next ▶
                </button>
              </div>
              <Calendar date={viewMonth} incomes={incomeDates} bills={billDates} />
            </Section>

            <Section title="Projection">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data} margin={{ left: 12, right: 12, top: 8, bottom: 8 }}>
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} interval={Math.max(0, Math.floor(data.length / 6))} />
                    <YAxis tickFormatter={(v) => `$${v}`} width={70} />
                    <Tooltip formatter={(v) => fmtMoney(Number(v))} labelClassName="text-xs" />
                    <ReferenceLine y={0} stroke="#ef4444" strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="balance" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Section>
          </div>

          <div className="lg:col-span-1 space-y-6">
            <Section title="Settings">
              <div className="space-y-3">
                <label className="block text-sm">Starting Balance</label>
                <input type="number" value={startingBalance} onChange={(e) => setStartingBalance(Number(e.target.value))} className="w-full border rounded-2xl px-3 py-2" />
              </div>
            </Section>

            <Section title="Paychecks">
              <div className="space-y-4">
                {paychecks.map(p => (
                  <div key={p.id} className="rounded-2xl border p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <input className="border rounded-2xl px-2 py-1 w-24" type="number" value={p.amount} onChange={(e) => updatePaycheck(p.id, { amount: Number(e.target.value) })} />
                      <select className="border rounded-2xl px-2 py-1" value={p.frequency} onChange={(e) => updatePaycheck(p.id, { frequency: e.target.value })}>
                        {FREQUENCIES.map(f => (
                          <option value={f} key={f}>{f}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-sm">Start</label>
                      <input className="border rounded-2xl px-2 py-1" type="date" value={p.startDate} onChange={(e) => updatePaycheck(p.id, { startDate: e.target.value })} />
                      {p.frequency === "semimonthly" && (
                        <input className="border rounded-2xl px-2 py-1 w-28" placeholder="days e.g. 1,15" onChange={(e) => updatePaycheck(p.id, { semimonthDays: e.target.value.split(",").map(x => Number(x.trim())).filter(Boolean) })} />
                      )}
                      <input className="border rounded-2xl px-2 py-1 flex-1" placeholder="Label" value={p.label || ""} onChange={(e) => updatePaycheck(p.id, { label: e.target.value })} />
                      <button className="ml-auto text-red-600" onClick={() => removePaycheck(p.id)}>Remove</button>
                    </div>
                  </div>
                ))}
                <button onClick={addPaycheck} className="px-3 py-2 rounded-2xl bg-black text-white w-full">+ Add Paycheck</button>
              </div>
            </Section>

            <Section title="Bills">
              <div className="space-y-4">
                {bills.map(b => (
                  <div key={b.id} className="rounded-2xl border p-3 space-y-2">
                    <input className="border rounded-2xl px-2 py-1 w-full" value={b.name} onChange={(e) => updateBill(b.id, { name: e.target.value })} />
                    <div className="flex items-center gap-2">
                      <input className="border rounded-2xl px-2 py-1 w-24" type="number" value={b.amount} onChange={(e) => updateBill(b.id, { amount: Number(e.target.value) })} />
                      <input className="border rounded-2xl px-2 py-1 w-24" type="number" min={1} max={31} value={b.dueDay} onChange={(e) => updateBill(b.id, { dueDay: Number(e.target.value) })} />
                      <input className="border rounded-2xl px-2 py-1" type="month" value={b.startMonthISO.slice(0,7)} onChange={(e) => updateBill(b.id, { startMonthISO: `${e.target.value}-01` })} />
                      <select className="border rounded-2xl px-2 py-1" value={b.frequency} onChange={(e) => updateBill(b.id, { frequency: e.target.value })}>
                        <option value="monthly">monthly</option>
                        <option value="one-time">one-time</option>
                      </select>
                      <button className="ml-auto text-red-600" onClick={() => removeBill(b.id)}>Remove</button>
                    </div>
                  </div>
                ))}
                <button onClick={addBill} className="px-3 py-2 rounded-2xl bg-black text-white w-full">+ Add Bill</button>
              </div>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}
