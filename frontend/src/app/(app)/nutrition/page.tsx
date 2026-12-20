"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "@/lib/api";

const COLOR = "#22c55e";
const WATER_PRESETS = [150, 250, 350, 500];

// ── Types ──────────────────────────────────────────────────────────────────

interface FoodItem {
  id: string;
  food_name: string;
  quantity: number | null;
  unit: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  saturated_fat_g: number | null;
  calcium_mg: number | null;
  iron_mg: number | null;
  potassium_mg: number | null;
  magnesium_mg: number | null;
  zinc_mg: number | null;
  vitamin_c_mg: number | null;
  vitamin_d_ug: number | null;
  vitamin_b12_ug: number | null;
  omega3_g: number | null;
  confidence: number | null;
  logged_at: string | null;
  source?: string;
}

interface Totals {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  saturated_fat_g?: number;
}

interface Targets {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  water_ml: number;
}

interface DayData {
  date: string;
  totals: Totals;
  targets: Targets;
  water_ml: number;
  items: FoodItem[];
}

interface WeekDay {
  date: string;
  day_label: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  water_ml: number;
  cal_pct: number;
  protein_hit: boolean;
  has_data: boolean;
}

interface RecentFood {
  food_name: string;
  quantity: number | null;
  unit: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  times_logged: number;
}

interface UsdaFood {
  fdc_id: number;
  description: string;
  brand: string;
  data_type: string;
  serving_size: number;
  serving_unit: string;
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  fiber_g?: number;
  sugar_g?: number;
  sodium_mg?: number;
  saturated_fat_g?: number;
  calcium_mg?: number;
  iron_mg?: number;
  potassium_mg?: number;
  magnesium_mg?: number;
  zinc_mg?: number;
  vitamin_c_mg?: number;
  vitamin_d_ug?: number;
  vitamin_b12_ug?: number;
  omega3_g?: number;
}

interface CustomFood {
  id: string;
  name: string;
  is_meal: boolean;
  quantity: number | null;
  unit: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  saturated_fat_g: number | null;
  calcium_mg: number | null;
  iron_mg: number | null;
  potassium_mg: number | null;
  magnesium_mg: number | null;
  zinc_mg: number | null;
  vitamin_c_mg: number | null;
  vitamin_d_ug: number | null;
  vitamin_b12_ug: number | null;
  omega3_g: number | null;
  meal_items: object[] | null;
}

type SortKey = "time" | "calories" | "protein_g" | "carbs_g" | "fat_g";

// ── Helpers ────────────────────────────────────────────────────────────────

function todayISO() {
  return new Date().toISOString().split("T")[0];
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().split("T")[0];
}

function pct(current: number, target: number) {
  if (!target) return 0;
  return Math.min(100, Math.round((current / target) * 100));
}

function recalcTotals(items: FoodItem[]): Totals {
  return {
    calories: items.reduce((s, i) => s + (i.calories ?? 0), 0),
    protein_g: items.reduce((s, i) => s + (i.protein_g ?? 0), 0),
    carbs_g: items.reduce((s, i) => s + (i.carbs_g ?? 0), 0),
    fat_g: items.reduce((s, i) => s + (i.fat_g ?? 0), 0),
    fiber_g: items.reduce((s, i) => s + (i.fiber_g ?? 0), 0),
    sugar_g: items.reduce((s, i) => s + (i.sugar_g ?? 0), 0),
    sodium_mg: items.reduce((s, i) => s + (i.sodium_mg ?? 0), 0),
  };
}

function mealBucket(iso: string | null): "Morning" | "Afternoon" | "Evening" | "Night" {
  if (!iso) return "Morning";
  const h = new Date(iso).getHours();
  if (h < 11) return "Morning";
  if (h < 15) return "Afternoon";
  if (h < 20) return "Evening";
  return "Night";
}

// ── Nutrition Score (WHO / DRI guidelines) ─────────────────────────────────
// Sources:
//   WHO 2023 guidelines on free sugars, sodium, saturated fat
//   DRI (National Academy of Medicine) for fiber, protein
//   EFSA & WHO hydration recommendations

interface ScoreDimension {
  label: string;
  score: number;      // 0–100
  detail: string;
  available: boolean; // false if no data to score on
}

function calcNutritionScore(totals: Totals, targets: Targets, waterMl: number): {
  grade: string;
  overall: number;
  dimensions: ScoreDimension[];
  sparseData: boolean;
} {
  const dims: ScoreDimension[] = [];

  // 1. Calorie balance (20%) — within target
  if (targets.calories > 0 && totals.calories > 0) {
    const diff = Math.abs(totals.calories - targets.calories) / targets.calories;
    const score = diff <= 0.05 ? 100 : diff <= 0.10 ? 85 : diff <= 0.20 ? 65 : diff <= 0.30 ? 45 : 25;
    dims.push({ label: "Calorie Balance", score, available: true, detail: `${Math.round(totals.calories)} / ${targets.calories} kcal` });
  }

  // 2. Protein adequacy (25%) — DRI: 0.83g/kg/day, WHO: at least 10% of energy
  if (targets.protein_g > 0 && totals.calories > 0) {
    const ratio = totals.protein_g / targets.protein_g;
    const score = ratio >= 1.0 ? 100 : ratio >= 0.85 ? 82 : ratio >= 0.70 ? 62 : ratio >= 0.55 ? 42 : 22;
    dims.push({ label: "Protein", score, available: true, detail: `${Math.round(totals.protein_g)}g / ${targets.protein_g}g` });
  }

  // 3. Fiber (20%) — WHO ≥25g, DRI men 38g women 25g; use target
  if (targets.fiber_g > 0 && totals.calories > 0) {
    const ratio = totals.fiber_g / targets.fiber_g;
    const score = ratio >= 1.0 ? 100 : ratio >= 0.75 ? 80 : ratio >= 0.50 ? 60 : ratio >= 0.25 ? 40 : 20;
    dims.push({ label: "Fiber", score, available: true, detail: `${Math.round(totals.fiber_g)}g / ${targets.fiber_g}g` });
  }

  // 4. Sodium (15%) — WHO <2000mg/day strongly recommended
  if (totals.sodium_mg > 0) {
    const mg = totals.sodium_mg;
    const score = mg <= 1500 ? 100 : mg <= 2000 ? 80 : mg <= 2500 ? 58 : mg <= 3000 ? 38 : 18;
    dims.push({ label: "Sodium", score, available: true, detail: `${Math.round(mg)}mg (WHO <2000mg)` });
  } else {
    dims.push({ label: "Sodium", score: 0, available: false, detail: "No data logged" });
  }

  // 5. Saturated fat (10%) — WHO <10% of total energy
  const satFatG = totals.saturated_fat_g ?? 0;
  if (satFatG > 0 && totals.calories > 0) {
    const pctSat = (satFatG * 9) / totals.calories * 100;
    const score = pctSat <= 7 ? 100 : pctSat <= 10 ? 80 : pctSat <= 13 ? 58 : pctSat <= 16 ? 38 : 18;
    dims.push({ label: "Saturated Fat", score, available: true, detail: `${pctSat.toFixed(1)}% of calories (WHO <10%)` });
  } else {
    dims.push({ label: "Saturated Fat", score: 0, available: false, detail: "No data logged" });
  }

  // 6. Added sugar (10%) — WHO <10% of total energy, ideally <5%
  if (totals.sugar_g > 0 && totals.calories > 0) {
    const pctSug = (totals.sugar_g * 4) / totals.calories * 100;
    const score = pctSug <= 5 ? 100 : pctSug <= 10 ? 80 : pctSug <= 15 ? 58 : pctSug <= 20 ? 38 : 18;
    dims.push({ label: "Sugar", score, available: true, detail: `${pctSug.toFixed(1)}% of calories (WHO <10%)` });
  } else {
    dims.push({ label: "Sugar", score: 0, available: false, detail: "No data logged" });
  }

  // 7. Hydration (5%) — WHO / EFSA ~2000–3000ml/day; we use user target
  if (targets.water_ml > 0) {
    const ratio = waterMl / targets.water_ml;
    const score = ratio >= 1.0 ? 100 : ratio >= 0.80 ? 80 : ratio >= 0.60 ? 60 : ratio >= 0.40 ? 40 : 20;
    dims.push({ label: "Hydration", score, available: true, detail: `${Math.round(waterMl)}ml / ${targets.water_ml}ml` });
  }

  const weights: Record<string, number> = {
    "Calorie Balance": 0.20,
    "Protein": 0.25,
    "Fiber": 0.20,
    "Sodium": 0.15,
    "Saturated Fat": 0.10,
    "Sugar": 0.10,
    "Hydration": 0.05,  // will be re-weighted if some unavailable
  };

  // Only score available dimensions, re-weight proportionally
  const available = dims.filter((d) => d.available);
  const totalWeight = available.reduce((s, d) => s + (weights[d.label] ?? 0.1), 0);
  const rawOverall = totalWeight > 0
    ? Math.round(available.reduce((s, d) => s + (d.score * (weights[d.label] ?? 0.1)), 0) / totalWeight)
    : 0;

  // Cap grade at B when fewer than 4 dimensions have real data — incomplete picture
  const sparseData = available.length < 4;
  const overall = sparseData ? Math.min(rawOverall, 84) : rawOverall;
  const grade = overall >= 90 ? "A" : overall >= 80 ? "B" : overall >= 70 ? "C" : overall >= 60 ? "D" : "F";
  return { grade, overall, dimensions: dims, sparseData };
}

// ── TDEE Calculator ─────────────────────────────────────────────────────────

interface TdeeResult {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

function calcTdee(
  weightLbs: number, heightIn: number, age: number,
  sex: "male" | "female", activity: number,
  goal: "cut" | "slow_cut" | "maintain" | "slow_bulk" | "bulk"
): TdeeResult {
  const weightKg = weightLbs * 0.453592;
  const heightCm = heightIn * 2.54;
  const bmr = sex === "male"
    ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
    : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  const tdee = bmr * activity;
  const adj: Record<string, number> = { cut: -500, slow_cut: -250, maintain: 0, slow_bulk: 250, bulk: 500 };
  const calories = Math.round(tdee + adj[goal]);
  const protein_g = Math.round(weightLbs * 0.85);
  const fat_g = Math.round(calories * 0.27 / 9);
  const carbs_g = Math.max(0, Math.round((calories - protein_g * 4 - fat_g * 9) / 4));
  const fiber_g = sex === "male" ? 38 : 25;
  return { calories, protein_g, carbs_g, fat_g, fiber_g };
}

function TdeeCalculator({ onApply, onClose }: { onApply: (r: TdeeResult) => void; onClose: () => void }) {
  const [weight, setWeight] = useState(170);
  const [height, setHeight] = useState(70);
  const [age, setAge] = useState(25);
  const [sex, setSex] = useState<"male" | "female">("male");
  const [activity, setActivity] = useState(1.55);
  const [goal, setGoal] = useState<"cut" | "slow_cut" | "maintain" | "slow_bulk" | "bulk">("maintain");
  const result = calcTdee(weight, height, age, sex, activity, goal);

  const activityOptions = [
    { label: "Sedentary", sub: "desk job, little exercise", value: 1.2 },
    { label: "Lightly active", sub: "1–3 days/week", value: 1.375 },
    { label: "Moderately active", sub: "3–5 days/week", value: 1.55 },
    { label: "Very active", sub: "6–7 days/week", value: 1.725 },
    { label: "Athlete", sub: "physical job or 2x/day", value: 1.9 },
  ];
  const goalOptions = [
    { label: "Cut", sub: "−1 lb/wk", value: "cut" as const },
    { label: "Slow cut", sub: "−0.5 lb/wk", value: "slow_cut" as const },
    { label: "Maintain", sub: "same", value: "maintain" as const },
    { label: "Slow bulk", sub: "+0.5 lb/wk", value: "slow_bulk" as const },
    { label: "Bulk", sub: "+1 lb/wk", value: "bulk" as const },
  ];

  function numField(label: string, val: number, set: (v: number) => void, min: number, max: number, suffix = "") {
    return (
      <div>
        <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>{label}</label>
        <div className="flex items-center gap-1.5">
          <input type="number" value={val} min={min} max={max}
            onChange={(e) => set(parseFloat(e.target.value) || min)}
            className="w-20 rounded-lg px-2 py-1.5 text-sm text-center outline-none tabular-nums"
            style={{ background: "rgba(255,255,255,0.05)", border: `1px solid ${COLOR}33`, color: "#F0F0F0" }} />
          {suffix && <span className="text-xs" style={{ color: "#8A8FA8" }}>{suffix}</span>}
        </div>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
      className="rounded-2xl p-5 space-y-4" style={{ background: "rgba(18,21,28,0.98)", border: `1px solid ${COLOR}33` }}>
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>Calorie Calculator</div>
        <button onClick={onClose} className="text-xs cursor-pointer" style={{ color: "#8A8FA8" }}>✕ Close</button>
      </div>
      <div className="flex flex-wrap gap-4">
        {numField("Weight", weight, setWeight, 80, 400, "lbs")}
        {numField("Height", height, setHeight, 48, 96, "in")}
        {numField("Age", age, setAge, 15, 90, "yrs")}
        <div>
          <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Sex</label>
          <div className="flex gap-1.5">
            {(["male", "female"] as const).map((s) => (
              <button key={s} onClick={() => setSex(s)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer capitalize"
                style={{ background: sex === s ? `${COLOR}22` : "rgba(255,255,255,0.04)", border: `1px solid ${sex === s ? COLOR : "rgba(255,255,255,0.08)"}`, color: sex === s ? COLOR : "#8A8FA8" }}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <div className="text-xs mb-2" style={{ color: "#8A8FA8" }}>Activity Level</div>
        <div className="space-y-1.5">
          {activityOptions.map((opt) => (
            <button key={opt.value} onClick={() => setActivity(opt.value)}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left cursor-pointer"
              style={{ background: activity === opt.value ? `${COLOR}15` : "rgba(255,255,255,0.03)", border: `1px solid ${activity === opt.value ? `${COLOR}44` : "rgba(255,255,255,0.06)"}` }}>
              <div>
                <div className="text-xs font-semibold" style={{ color: activity === opt.value ? COLOR : "#D0D4E0" }}>{opt.label}</div>
                <div className="text-xs" style={{ color: "#8A8FA8" }}>{opt.sub}</div>
              </div>
              {activity === opt.value && <div className="text-xs" style={{ color: COLOR }}>●</div>}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="text-xs mb-2" style={{ color: "#8A8FA8" }}>Goal</div>
        <div className="flex flex-wrap gap-1.5">
          {goalOptions.map((opt) => (
            <button key={opt.value} onClick={() => setGoal(opt.value)}
              className="flex flex-col items-center rounded-xl px-3 py-2 cursor-pointer"
              style={{ background: goal === opt.value ? `${COLOR}18` : "rgba(255,255,255,0.03)", border: `1px solid ${goal === opt.value ? `${COLOR}55` : "rgba(255,255,255,0.06)"}` }}>
              <div className="text-xs font-semibold" style={{ color: goal === opt.value ? COLOR : "#D0D4E0" }}>{opt.label}</div>
              <div className="text-xs" style={{ color: "#8A8FA860" }}>{opt.sub}</div>
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl p-3 space-y-2" style={{ background: `${COLOR}0d`, border: `1px solid ${COLOR}22` }}>
        <div className="text-xs font-semibold" style={{ color: COLOR }}>Recommended targets</div>
        <div className="flex flex-wrap gap-4">
          {[{ label: "Calories", val: result.calories, unit: "kcal" }, { label: "Protein", val: result.protein_g, unit: "g" }, { label: "Carbs", val: result.carbs_g, unit: "g" }, { label: "Fat", val: result.fat_g, unit: "g" }, { label: "Fiber", val: result.fiber_g, unit: "g" }].map(({ label, val, unit }) => (
            <div key={label}>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>{label}</div>
              <div className="text-sm font-bold tabular-nums" style={{ color: "#F0F0F0" }}>{val}{unit}</div>
            </div>
          ))}
        </div>
      </div>
      <button onClick={() => onApply(result)} className="w-full rounded-xl py-2.5 text-sm font-bold cursor-pointer" style={{ background: COLOR, color: "#000" }}>
        Apply these targets
      </button>
    </motion.div>
  );
}

// ── MacroBar ────────────────────────────────────────────────────────────────

function MacroBar({ label, current, target, unit = "g", color = COLOR }: { label: string; current: number; target: number; unit?: string; color?: string }) {
  const pctVal = pct(current, target);
  const over = current > target;
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-xs font-semibold" style={{ color: "#8A8FA8" }}>{label}</span>
        <span className="text-xs tabular-nums" style={{ color: over ? "#f87171" : "#D0D4E0" }}>
          {Math.round(current)}<span style={{ color: "#8A8FA8" }}>/{target}{unit}</span>
        </span>
      </div>
      <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
        <motion.div className="h-full rounded-full" initial={{ width: 0 }}
          animate={{ width: `${pctVal}%` }} transition={{ duration: 0.5, ease: "easeOut" }}
          style={{ background: over ? "#f87171" : color }} />
      </div>
    </div>
  );
}

// ── Macro Summary ───────────────────────────────────────────────────────────

function MacroSummary({ totals, targets }: { totals: Totals; targets: Targets }) {
  const calPct = pct(totals.calories, targets.calories);
  const remaining = targets.calories - totals.calories;
  const totalMacroKcal = (totals.protein_g * 4) + (totals.carbs_g * 4) + (totals.fat_g * 9);
  const protPct = totalMacroKcal > 0 ? Math.round((totals.protein_g * 4 / totalMacroKcal) * 100) : 0;
  const carbPct = totalMacroKcal > 0 ? Math.round((totals.carbs_g * 4 / totalMacroKcal) * 100) : 0;
  const fatPct = totalMacroKcal > 0 ? 100 - protPct - carbPct : 0;
  const netCarbs = Math.max(0, totals.carbs_g - totals.fiber_g);

  return (
    <div className="rounded-2xl p-5 space-y-4" style={{ background: "rgba(18,21,28,0.9)", border: `1px solid ${COLOR}22` }}>
      <div className="flex items-center gap-5">
        <div className="flex-shrink-0 relative w-20 h-20">
          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="7" />
            <circle cx="40" cy="40" r="34" fill="none" stroke={calPct >= 100 ? "#f87171" : COLOR}
              strokeWidth="7" strokeLinecap="round" strokeDasharray={`${Math.min(calPct, 100) * 2.136} 213.6`} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-base font-bold tabular-nums leading-none" style={{ color: "#F0F0F0" }}>{Math.round(totals.calories)}</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>kcal</div>
          </div>
        </div>
        <div className="flex-1 space-y-3">
          <MacroBar label="Protein" current={totals.protein_g} target={targets.protein_g} />
          <MacroBar label="Carbs" current={totals.carbs_g} target={targets.carbs_g} />
          <MacroBar label="Fat" current={totals.fat_g} target={targets.fat_g} />
          <MacroBar label="Fiber" current={totals.fiber_g} target={targets.fiber_g} />
        </div>
      </div>
      <div className="flex items-center justify-between text-xs" style={{ color: "#8A8FA8" }}>
        <span>{remaining > 0 ? <span style={{ color: COLOR }}>{Math.round(remaining)} kcal remaining</span> : <span style={{ color: "#f87171" }}>{Math.round(-remaining)} kcal over</span>}</span>
        <span>Net carbs <span style={{ color: "#D0D4E0" }}>{Math.round(netCarbs)}g</span></span>
      </div>
      {totalMacroKcal > 0 && (
        <div>
          <div className="flex text-xs mb-1 gap-3" style={{ color: "#8A8FA8" }}>
            <span style={{ color: "#60a5fa" }}>P {protPct}%</span>
            <span style={{ color: "#fbbf24" }}>C {carbPct}%</span>
            <span style={{ color: "#f87171" }}>F {fatPct}%</span>
          </div>
          <div className="flex h-2 rounded-full overflow-hidden gap-px">
            <div style={{ width: `${protPct}%`, background: "#60a5fa" }} />
            <div style={{ width: `${carbPct}%`, background: "#fbbf24" }} />
            <div style={{ width: `${fatPct}%`, background: "#f87171" }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Nutrition Score Card ────────────────────────────────────────────────────

const GRADE_COLOR: Record<string, string> = { A: "#22c55e", B: "#84cc16", C: "#fbbf24", D: "#f97316", F: "#f87171" };

function NutritionScoreCard({ totals, targets, waterMl }: { totals: Totals; targets: Targets; waterMl: number }) {
  const [expanded, setExpanded] = useState(false);
  const { grade, overall, dimensions, sparseData } = calcNutritionScore(totals, targets, waterMl);
  const gradeColor = GRADE_COLOR[grade] ?? COLOR;
  const hasEnoughData = totals.calories > 200;

  if (!hasEnoughData) return null;

  return (
    <div className="rounded-2xl p-4" style={{ background: "rgba(18,21,28,0.8)", border: `1px solid ${gradeColor}22` }}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-xl"
            style={{ background: `${gradeColor}18`, color: gradeColor, border: `2px solid ${gradeColor}44` }}>
            {grade}
          </div>
          <div>
            <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>Diet Score</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {overall}/100 · WHO guidelines{sparseData ? " · partial data" : ""}
            </div>
          </div>
        </div>
        <button onClick={() => setExpanded((v) => !v)} className="text-xs cursor-pointer px-2 py-1 rounded-lg"
          style={{ color: "#8A8FA8", background: "rgba(255,255,255,0.04)" }}>
          {expanded ? "Hide" : "Details"}
        </button>
      </div>
      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="mt-4 space-y-2.5">
              {dimensions.map((d) => (
                <div key={d.label}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs" style={{ color: d.available ? "#D0D4E0" : "#8A8FA8" }}>{d.label}</span>
                    <span className="text-xs" style={{ color: d.available ? GRADE_COLOR[d.score >= 90 ? "A" : d.score >= 80 ? "B" : d.score >= 70 ? "C" : d.score >= 60 ? "D" : "F"] : "#8A8FA840" }}>
                      {d.available ? `${d.score}/100` : "—"}
                    </span>
                  </div>
                  {d.available ? (
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
                      <div className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${d.score}%`, background: GRADE_COLOR[d.score >= 90 ? "A" : d.score >= 80 ? "B" : d.score >= 70 ? "C" : d.score >= 60 ? "D" : "F"] }} />
                    </div>
                  ) : (
                    <div className="text-xs" style={{ color: "#8A8FA850" }}>{d.detail}</div>
                  )}
                  {d.available && <div className="text-xs mt-0.5" style={{ color: "#8A8FA860" }}>{d.detail}</div>}
                </div>
              ))}
              <div className="text-xs pt-1" style={{ color: "#8A8FA850" }}>
                Sources: WHO 2023, DRI (National Academy of Medicine), EFSA hydration guidelines
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Water Tracker ───────────────────────────────────────────────────────────

function WaterTracker({ waterMl, targetMl, onAdd }: { waterMl: number; targetMl: number; onAdd: (ml: number) => void }) {
  const pctVal = pct(waterMl, targetMl);
  const cups = (waterMl / 250).toFixed(1);
  const targetCups = Math.round(targetMl / 250);
  return (
    <div className="rounded-2xl p-4" style={{ background: "rgba(18,21,28,0.8)", border: "1px solid rgba(56,189,248,0.15)" }}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span>💧</span>
          <span className="text-xs font-semibold tracking-widest uppercase" style={{ color: "#38bdf8" }}>Water</span>
        </div>
        <div className="text-xs tabular-nums" style={{ color: "#D0D4E0" }}>
          {cups} / {targetCups} cups <span className="ml-1" style={{ color: "#8A8FA8" }}>({Math.round(waterMl)}ml)</span>
        </div>
      </div>
      <div className="h-2 rounded-full overflow-hidden mb-3" style={{ background: "rgba(255,255,255,0.06)" }}>
        <motion.div className="h-full rounded-full" initial={{ width: 0 }}
          animate={{ width: `${pctVal}%` }} transition={{ duration: 0.5, ease: "easeOut" }}
          style={{ background: pctVal >= 100 ? "#22c55e" : "#38bdf8" }} />
      </div>
      <div className="flex gap-2">
        {WATER_PRESETS.map((ml) => (
          <motion.button key={ml} whileTap={{ scale: 0.9 }} onClick={() => onAdd(ml)}
            className="flex-1 rounded-xl py-1.5 text-xs font-semibold cursor-pointer"
            style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.2)", color: "#38bdf8" }}>
            +{ml < 1000 ? ml : `${ml / 1000}L`}
          </motion.button>
        ))}
        {waterMl > 0 && (
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => onAdd(-250)}
            className="rounded-xl px-3 py-1.5 text-xs cursor-pointer"
            style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.2)", color: "#f87171" }}>
            ↩
          </motion.button>
        )}
      </div>
    </div>
  );
}

// ── Editable Field ──────────────────────────────────────────────────────────

function EditableField({ value, onSave, suffix = "", isText = false }: {
  value: number | string | null; onSave: (v: number | string) => void; suffix?: string; isText?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value ?? ""));

  function commit() {
    if (isText) {
      if (draft.trim()) onSave(draft.trim());
    } else {
      const n = parseFloat(draft);
      if (!isNaN(n)) onSave(n);
    }
    setEditing(false);
  }

  if (editing) {
    return (
      <input autoFocus type={isText ? "text" : "number"} value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
        className={`rounded px-1 py-0.5 text-xs tabular-nums outline-none ${isText ? "w-36" : "w-14 text-center"}`}
        style={{ background: `${COLOR}22`, border: `1px solid ${COLOR}66`, color: "#F0F0F0" }} />
    );
  }

  return (
    <span className="cursor-text rounded px-1 py-0.5 text-xs tabular-nums transition-colors"
      title="Click to edit" onClick={() => { setDraft(String(value ?? "")); setEditing(true); }}
      style={{ color: "#D0D4E0" }}
      onMouseOver={(e) => (e.currentTarget.style.background = `${COLOR}15`)}
      onMouseOut={(e) => (e.currentTarget.style.background = "transparent")}>
      {value != null && value !== "" ? `${isText ? value : Math.round(value as number)}${suffix}` : "—"}
    </span>
  );
}

// ── Food Item Row ───────────────────────────────────────────────────────────

function FoodItemRow({ item, onDelete, onPatch }: {
  item: FoodItem;
  onDelete: (id: string) => void;
  onPatch: (id: string, fields: Record<string, number | string>) => void;
}) {
  const [showMicros, setShowMicros] = useState(false);
  const time = item.logged_at
    ? new Date(item.logged_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    : null;

  const micros = [
    { key: "sugar_g", label: "Sugar", unit: "g" },
    { key: "sodium_mg", label: "Sodium", unit: "mg" },
    { key: "saturated_fat_g", label: "Sat. Fat", unit: "g" },
    { key: "calcium_mg", label: "Calcium", unit: "mg" },
    { key: "iron_mg", label: "Iron", unit: "mg" },
    { key: "potassium_mg", label: "Potassium", unit: "mg" },
    { key: "magnesium_mg", label: "Magnesium", unit: "mg" },
    { key: "zinc_mg", label: "Zinc", unit: "mg" },
    { key: "vitamin_c_mg", label: "Vitamin C", unit: "mg" },
    { key: "vitamin_d_ug", label: "Vitamin D", unit: "μg" },
    { key: "vitamin_b12_ug", label: "B12", unit: "μg" },
    { key: "omega3_g", label: "Omega-3", unit: "g" },
  ];
  const hasMicros = micros.some((m) => (item[m.key as keyof FoodItem] as number | null) != null && (item[m.key as keyof FoodItem] as number) > 0);

  return (
    <motion.div layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 20, transition: { duration: 0.15 } }}
      className="rounded-xl px-3 py-2.5"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <EditableField value={item.food_name} isText onSave={(v) => onPatch(item.id, { food_name: v as string })} />
            {item.quantity && item.unit && (
              <span className="text-xs shrink-0" style={{ color: "#8A8FA8" }}>({item.quantity} {item.unit})</span>
            )}
          </div>
          {time && <div className="text-xs mt-0.5" style={{ color: "#8A8FA840" }}>{time}</div>}
        </div>
        {item.confidence != null && item.confidence < 0.8 && (
          <div className="relative group shrink-0">
            <div className="text-xs px-1.5 py-0.5 rounded cursor-help" style={{ background: "rgba(251,191,36,0.1)", color: "#fbbf24" }}>~est</div>
            <div className="absolute right-0 top-6 z-10 hidden group-hover:block w-44 rounded-lg px-3 py-2 text-xs shadow-xl"
              style={{ background: "#1a1d26", border: "1px solid rgba(251,191,36,0.3)", color: "#D0D4E0" }}>
              Claude estimated this. Click any value below to correct it.
            </div>
          </div>
        )}
        <button onClick={() => onDelete(item.id)}
          className="shrink-0 text-xs w-6 h-6 flex items-center justify-center rounded-lg transition-colors cursor-pointer"
          style={{ color: "#8A8FA8" }}
          onMouseOver={(e) => (e.currentTarget.style.color = "#f87171")}
          onMouseOut={(e) => (e.currentTarget.style.color = "#8A8FA8")}>✕</button>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
        {[{ key: "calories", label: "cal", suffix: "" }, { key: "protein_g", label: "pro", suffix: "g" }, { key: "carbs_g", label: "carb", suffix: "g" }, { key: "fat_g", label: "fat", suffix: "g" }, { key: "fiber_g", label: "fiber", suffix: "g" }].map(({ key, label, suffix }) => (
          <div key={key} className="flex items-center gap-0.5">
            <span className="text-xs" style={{ color: "#8A8FA860" }}>{label}</span>
            <EditableField value={item[key as keyof FoodItem] as number | null} suffix={suffix}
              onSave={(v) => onPatch(item.id, { [key]: v as number })} />
          </div>
        ))}
      </div>
      {hasMicros && (
        <>
          <button onClick={() => setShowMicros((v) => !v)} className="mt-2 text-xs cursor-pointer" style={{ color: "#8A8FA860" }}>
            {showMicros ? "▾ Hide micros" : "▸ Show micros"}
          </button>
          <AnimatePresence>
            {showMicros && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 pt-2" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
                  {micros.map(({ key, label, unit }) => {
                    const val = item[key as keyof FoodItem] as number | null;
                    if (!val || val === 0) return null;
                    return <div key={key} className="text-xs"><span style={{ color: "#8A8FA8" }}>{label} </span><span style={{ color: "#D0D4E0" }}>{val.toFixed(1)}{unit}</span></div>;
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </motion.div>
  );
}

// ── Serving Size Picker ─────────────────────────────────────────────────────

function ServingPicker({ food, onLog, onClose }: {
  food: UsdaFood | CustomFood | RecentFood;
  onLog: (item: object, qty: number) => void;
  onClose: () => void;
}) {
  const isUsda = "fdc_id" in food;
  const isCustom = "id" in food && "is_meal" in food;
  const defaultQty = isUsda ? (food as UsdaFood).serving_size : (food as RecentFood).quantity ?? 100;
  const defaultUnit = (isUsda ? (food as UsdaFood).serving_unit : (food as RecentFood).unit) ?? "g";
  const baseQty = isUsda ? (food as UsdaFood).serving_size : ((food as RecentFood).quantity ?? 100);

  const [qty, setQty] = useState(defaultQty);

  const scale = baseQty > 0 ? qty / baseQty : 1;

  function scaledVal(key: string): number {
    const v = (food as unknown as Record<string, unknown>)[key];
    if (typeof v !== "number" || !v) return 0;
    return Math.round(v * scale * 10) / 10;
  }

  const name = isUsda ? (food as UsdaFood).description : isCustom ? (food as CustomFood).name : (food as RecentFood).food_name;
  const brand = isUsda ? (food as UsdaFood).brand : "";

  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)" }} onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl p-5 space-y-4"
        style={{ background: "#12151c", border: `1px solid ${COLOR}33` }}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>{name}</div>
            {brand && <div className="text-xs" style={{ color: "#8A8FA8" }}>{brand}</div>}
          </div>
          <button onClick={onClose} className="text-xs cursor-pointer" style={{ color: "#8A8FA8" }}>✕</button>
        </div>
        <div>
          <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Serving size ({defaultUnit})</label>
          <div className="flex items-center gap-3">
            <input type="number" value={qty} min={1} step={isUsda ? (food as UsdaFood).serving_size : 1}
              onChange={(e) => setQty(parseFloat(e.target.value) || 1)}
              className="w-28 rounded-xl px-3 py-2 text-sm text-center outline-none tabular-nums"
              style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${COLOR}44`, color: "#F0F0F0" }} />
            <span className="text-sm" style={{ color: "#8A8FA8" }}>{defaultUnit}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 py-2 rounded-xl px-3" style={{ background: "rgba(255,255,255,0.03)" }}>
          {[{ k: "calories", l: "Cal" }, { k: "protein_g", l: "Pro" }, { k: "carbs_g", l: "Carb" }, { k: "fat_g", l: "Fat" }, { k: "fiber_g", l: "Fiber" }].map(({ k, l }) => (
            <div key={k}>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>{l}</div>
              <div className="text-sm font-semibold tabular-nums" style={{ color: "#F0F0F0" }}>{scaledVal(k)}{k === "calories" ? "" : "g"}</div>
            </div>
          ))}
        </div>
        <button onClick={() => { onLog(food, qty); onClose(); }}
          className="w-full rounded-xl py-2.5 text-sm font-bold cursor-pointer"
          style={{ background: COLOR, color: "#000" }}>
          Log this serving
        </button>
      </div>
    </motion.div>
  );
}

// ── Food Search ─────────────────────────────────────────────────────────────

function FoodSearch({ onLog }: { onLog: (food: UsdaFood, qty: number) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UsdaFood[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState<UsdaFood | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.trim().length < 2) { setResults([]); setActiveIndex(-1); return; }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await api.searchFoods(query) as { foods: UsdaFood[] };
        setResults(data.foods ?? []);
        setActiveIndex(-1);
      } catch { setResults([]); }
      finally { setLoading(false); }
    }, 350);
  }, [query]);

  const showDropdown = focused && query.trim().length >= 2;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showDropdown) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && activeIndex >= 0 && results[activeIndex]) { e.preventDefault(); setSelected(results[activeIndex]); }
    else if (e.key === "Escape") { setFocused(false); inputRef.current?.blur(); }
  }

  function clear() { setQuery(""); setResults([]); setFocused(false); setActiveIndex(-1); inputRef.current?.blur(); }

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 transition-all"
        style={{
          background: "rgba(255,255,255,0.04)",
          border: `1px solid ${focused ? `${COLOR}55` : "rgba(255,255,255,0.08)"}`,
          boxShadow: focused ? `0 0 0 2px ${COLOR}15` : "none",
        }}>
        {loading
          ? <div className="w-4 h-4 rounded-full border-2 animate-spin flex-shrink-0" style={{ borderColor: `${COLOR}33`, borderTopColor: COLOR }} />
          : <span style={{ color: "#8A8FA8" }}>🔍</span>}
        <input ref={inputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search food database (USDA)…"
          className="flex-1 bg-transparent outline-none text-sm"
          style={{ color: "#F0F0F0" }} />
        {query && (
          <button onClick={clear} className="text-xs cursor-pointer w-5 h-5 flex items-center justify-center rounded-full flex-shrink-0"
            style={{ color: "#8A8FA8", background: "rgba(255,255,255,0.08)" }}>✕</button>
        )}
      </div>
      <AnimatePresence>
        {showDropdown && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 2 }}
            className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl overflow-hidden shadow-2xl"
            style={{ background: "#1a1d26", border: "1px solid rgba(255,255,255,0.12)", maxHeight: 280, overflowY: "auto" }}>
            {loading && results.length === 0 && (
              <div className="px-4 py-4 text-sm text-center" style={{ color: "#8A8FA8" }}>Searching…</div>
            )}
            {!loading && results.length === 0 && (
              <div className="px-4 py-4 text-sm text-center" style={{ color: "#8A8FA8" }}>No results for "{query}"</div>
            )}
            {results.map((food, i) => (
              <button key={food.fdc_id}
                onMouseDown={(e) => { e.preventDefault(); setSelected(food); }}
                onMouseEnter={() => setActiveIndex(i)}
                className="w-full flex items-center justify-between px-4 py-2.5 text-left cursor-pointer"
                style={{ background: i === activeIndex ? "rgba(34,197,94,0.08)" : "transparent", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                <div className="min-w-0">
                  <div className="text-sm truncate" style={{ color: "#F0F0F0" }}>{food.description}</div>
                  {food.brand && <div className="text-xs truncate" style={{ color: "#8A8FA8" }}>{food.brand}</div>}
                </div>
                <div className="ml-3 text-xs shrink-0 tabular-nums" style={{ color: "#8A8FA8" }}>
                  {food.calories != null ? `${Math.round(food.calories)} cal` : "—"}
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {selected && (
          <ServingPicker food={selected}
            onLog={(food, qty) => { onLog(food as UsdaFood, qty); clear(); setSelected(null); }}
            onClose={() => { setSelected(null); setFocused(false); }} />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Custom Foods Library ────────────────────────────────────────────────────

const CUSTOM_FOOD_FIELDS = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fiber_g", label: "Fiber", unit: "g" },
  { key: "sugar_g", label: "Sugar", unit: "g" },
  { key: "sodium_mg", label: "Sodium", unit: "mg" },
  { key: "saturated_fat_g", label: "Sat. Fat", unit: "g" },
];

function CustomFoodForm({ initial, onSave, onCancel }: {
  initial?: Partial<CustomFood>;
  onSave: (data: object) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [qty, setQty] = useState<number>(initial?.quantity ?? 1);
  const [unit, setUnit] = useState(initial?.unit ?? "serving");
  const [vals, setVals] = useState<Record<string, number>>(
    Object.fromEntries(CUSTOM_FOOD_FIELDS.map((f) => [f.key, (initial as Record<string, number> | undefined)?.[f.key] ?? 0]))
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) return;
    setSaving(true);
    await onSave({ name: name.trim(), quantity: qty, unit, ...vals, is_meal: false });
    setSaving(false);
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Food name</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My protein shake"
          className="w-full rounded-xl px-3 py-2 text-sm outline-none"
          style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${COLOR}33`, color: "#F0F0F0" }} />
      </div>
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Serving qty</label>
          <input type="number" value={qty} min={0.1} step={0.1} onChange={(e) => setQty(parseFloat(e.target.value) || 1)}
            className="w-full rounded-xl px-3 py-2 text-sm outline-none"
            style={{ background: "rgba(255,255,255,0.06)", border: `1px solid rgba(255,255,255,0.08)`, color: "#F0F0F0" }} />
        </div>
        <div className="flex-1">
          <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Unit</label>
          <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="g / oz / serving"
            className="w-full rounded-xl px-3 py-2 text-sm outline-none"
            style={{ background: "rgba(255,255,255,0.06)", border: `1px solid rgba(255,255,255,0.08)`, color: "#F0F0F0" }} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {CUSTOM_FOOD_FIELDS.map(({ key, label, unit: u }) => (
          <div key={key}>
            <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>{label} ({u})</label>
            <input type="number" value={vals[key]} min={0} step={0.1}
              onChange={(e) => setVals((prev) => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
              className="w-full rounded-xl px-3 py-2 text-sm outline-none tabular-nums"
              style={{ background: "rgba(255,255,255,0.06)", border: `1px solid rgba(255,255,255,0.08)`, color: "#F0F0F0" }} />
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={onCancel} className="flex-1 rounded-xl py-2 text-sm cursor-pointer" style={{ color: "#8A8FA8", background: "rgba(255,255,255,0.04)" }}>Cancel</button>
        <button onClick={handleSave} disabled={saving || !name.trim()}
          className="flex-1 rounded-xl py-2 text-sm font-semibold cursor-pointer"
          style={{ background: COLOR, color: "#000", opacity: saving || !name.trim() ? 0.5 : 1 }}>
          {saving ? "Saving…" : "Save food"}
        </button>
      </div>
    </div>
  );
}

function CustomFoodsModal({ onClose, onLog }: {
  onClose: () => void;
  onLog: (food: CustomFood, qty: number) => void;
}) {
  const [foods, setFoods] = useState<CustomFood[]>([]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CustomFood | null>(null);
  const [selected, setSelected] = useState<CustomFood | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    api.getCustomFoods().then((data) => setFoods(data as CustomFood[])).catch(() => {});
  }, []);

  async function handleCreate(data: object) {
    const created = await api.createCustomFood(data) as CustomFood;
    setFoods((prev) => [created, ...prev]);
    setCreating(false);
  }

  async function handleUpdate(data: object) {
    if (!editing) return;
    const updated = await api.updateCustomFood(editing.id, data) as CustomFood;
    setFoods((prev) => prev.map((f) => f.id === updated.id ? updated : f));
    setEditing(null);
  }

  async function handleDelete(id: string) {
    await api.deleteCustomFood(id);
    setFoods((prev) => prev.filter((f) => f.id !== id));
    setConfirmDeleteId(null);
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.75)" }} onClick={onClose}>
      <motion.div initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }}
        className="w-full max-w-md rounded-2xl p-5 space-y-4 max-h-[80vh] overflow-y-auto"
        style={{ background: "#12151c", border: `1px solid ${COLOR}33` }}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>My Foods</div>
          <div className="flex gap-2">
            {!creating && !editing && (
              <button onClick={() => setCreating(true)} className="text-xs px-3 py-1.5 rounded-xl cursor-pointer font-semibold"
                style={{ background: `${COLOR}18`, color: COLOR, border: `1px solid ${COLOR}33` }}>
                + New food
              </button>
            )}
            <button onClick={onClose} className="text-xs cursor-pointer" style={{ color: "#8A8FA8" }}>✕</button>
          </div>
        </div>

        {(creating || editing) && (
          <div className="rounded-xl p-4" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <div className="text-xs font-semibold mb-3" style={{ color: "#8A8FA8" }}>{editing ? "Edit food" : "New custom food"}</div>
            <CustomFoodForm initial={editing ?? undefined} onSave={editing ? handleUpdate : handleCreate} onCancel={() => { setCreating(false); setEditing(null); }} />
          </div>
        )}

        {foods.length === 0 && !creating && (
          <div className="text-center py-8 text-sm" style={{ color: "#8A8FA8" }}>
            No custom foods yet. Create one to log it anytime.
          </div>
        )}

        <div className="space-y-2">
          {foods.map((food) => (
            <div key={food.id} className="rounded-xl px-3 py-2.5 flex items-center gap-3"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate" style={{ color: "#F0F0F0" }}>{food.name}</div>
                <div className="text-xs" style={{ color: "#8A8FA8" }}>
                  {food.quantity} {food.unit} · {food.calories != null ? `${Math.round(food.calories)} cal` : "—"}
                  {food.protein_g != null ? ` · ${Math.round(food.protein_g)}g pro` : ""}
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button onClick={() => setSelected(food)} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                  style={{ background: `${COLOR}18`, color: COLOR }}>Log</button>
                <button onClick={() => { setEditing(food); setCreating(false); }} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                  style={{ background: "rgba(255,255,255,0.05)", color: "#8A8FA8" }}>Edit</button>
                {confirmDeleteId === food.id ? (
                  <div className="flex gap-1">
                    <button onClick={() => handleDelete(food.id)} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                      style={{ background: "rgba(248,113,113,0.15)", color: "#f87171" }}>Confirm</button>
                    <button onClick={() => setConfirmDeleteId(null)} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                      style={{ background: "rgba(255,255,255,0.05)", color: "#8A8FA8" }}>Cancel</button>
                  </div>
                ) : (
                  <button onClick={() => setConfirmDeleteId(food.id)} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                    style={{ background: "rgba(248,113,113,0.08)", color: "#f87171" }}>✕</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </motion.div>

      <AnimatePresence>
        {selected && (
          <ServingPicker food={selected} onLog={(f, qty) => { onLog(f as CustomFood, qty); setSelected(null); onClose(); }} onClose={() => setSelected(null)} />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Recent Food Chip ────────────────────────────────────────────────────────

function RecentFoodChip({ food, onAdd, adding }: { food: RecentFood; onAdd: (f: RecentFood) => void; adding: boolean }) {
  return (
    <motion.button whileHover={{ scale: 1.04, y: -1 }} whileTap={{ scale: 0.95 }}
      onClick={() => onAdd(food)} disabled={adding}
      className="flex flex-col items-start rounded-xl px-3 py-2 text-left cursor-pointer"
      style={{ background: adding ? `${COLOR}22` : "rgba(34,197,94,0.06)", border: `1px solid ${COLOR}33`, opacity: adding ? 0.7 : 1, minWidth: 90 }}>
      <div className="text-xs font-semibold truncate max-w-[110px]" style={{ color: "#D0D4E0" }}>{food.food_name}</div>
      {food.calories != null && <div className="text-xs" style={{ color: "#8A8FA8" }}>{Math.round(food.calories)} cal</div>}
    </motion.button>
  );
}

// ── Week Summary ────────────────────────────────────────────────────────────

function WeekSummary({ days, targets, onDayClick }: {
  days: WeekDay[];
  targets: { calories: number; protein_g: number; water_ml: number };
  onDayClick: (date: string) => void;
}) {
  const maxCal = Math.max(...days.map((d) => d.calories), targets.calories);
  const daysWithData = days.filter((d) => d.has_data);

  const avgCal = daysWithData.length > 0 ? Math.round(daysWithData.reduce((s, d) => s + d.calories, 0) / daysWithData.length) : 0;
  const avgProt = daysWithData.length > 0 ? Math.round(daysWithData.reduce((s, d) => s + d.protein_g, 0) / daysWithData.length) : 0;
  const protHitDays = daysWithData.filter((d) => d.protein_hit).length;
  const bestDay = daysWithData.length > 0 ? daysWithData.reduce((best, d) => {
    const score = d.protein_hit ? 1 : 0 + (d.cal_pct <= 100 ? d.cal_pct / 100 : (200 - d.cal_pct) / 100);
    const bestScore = best.protein_hit ? 1 : 0 + (best.cal_pct <= 100 ? best.cal_pct / 100 : (200 - best.cal_pct) / 100);
    return score > bestScore ? d : best;
  }) : null;

  return (
    <div className="rounded-2xl p-4 space-y-4" style={{ background: "rgba(18,21,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: "#8A8FA8" }}>Last 7 Days</div>
      <div className="flex gap-1.5 items-end h-20">
        {days.map((day) => {
          const barH = day.has_data ? Math.max(4, Math.round((day.calories / maxCal) * 72)) : 4;
          const over = day.calories > targets.calories;
          return (
            <div key={day.date} className="flex-1 flex flex-col items-center gap-1 cursor-pointer group" onClick={() => onDayClick(day.date)}>
              <div className="w-full flex flex-col justify-end rounded-t-sm overflow-hidden group-hover:opacity-80 transition-opacity" style={{ height: 72, background: "rgba(255,255,255,0.04)" }}>
                <motion.div initial={{ height: 0 }} animate={{ height: barH }} transition={{ duration: 0.4, ease: "easeOut" }}
                  style={{ background: over ? "#f87171" : day.has_data ? COLOR : "transparent", borderRadius: "4px 4px 0 0" }} />
              </div>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>{day.day_label}</div>
              {day.protein_hit && day.has_data && <div className="text-xs" title="Protein goal hit" style={{ color: "#60a5fa", lineHeight: 1 }}>P</div>}
            </div>
          );
        })}
      </div>
      <div className="text-xs text-center" style={{ color: "#8A8FA860" }}>Click a bar to view that day</div>

      {daysWithData.length > 0 && (
        <div className="grid grid-cols-3 gap-2 pt-1" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <div className="rounded-xl p-2.5" style={{ background: "rgba(255,255,255,0.03)" }}>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>Avg calories</div>
            <div className="text-sm font-bold tabular-nums" style={{ color: "#F0F0F0" }}>{avgCal}</div>
            <div className="text-xs" style={{ color: "#8A8FA860" }}>/ {targets.calories} target</div>
          </div>
          <div className="rounded-xl p-2.5" style={{ background: "rgba(255,255,255,0.03)" }}>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>Avg protein</div>
            <div className="text-sm font-bold tabular-nums" style={{ color: "#F0F0F0" }}>{avgProt}g</div>
            <div className="text-xs" style={{ color: "#8A8FA860" }}>{protHitDays}/{daysWithData.length} days hit</div>
          </div>
          <div className="rounded-xl p-2.5" style={{ background: "rgba(255,255,255,0.03)" }}>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>Best day</div>
            <div className="text-sm font-bold" style={{ color: "#F0F0F0" }}>{bestDay ? new Date(bestDay.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" }) : "—"}</div>
            <div className="text-xs" style={{ color: "#8A8FA860" }}>{bestDay ? `${Math.round(bestDay.calories)} cal` : ""}</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Targets Editor ──────────────────────────────────────────────────────────

function TargetsEditor({ targets, onSave }: { targets: Targets; onSave: (t: Targets) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [draft, setDraft] = useState<Targets>(targets);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(targets); }, [targets]);

  async function handleSave() {
    setSaving(true);
    await onSave(draft);
    setSaving(false);
    setEditing(false);
  }

  function handleApplyCalc(result: TdeeResult) {
    setDraft((prev) => ({ ...prev, ...result }));
    setShowCalc(false);
    setEditing(true);
  }

  const fields: { key: keyof Targets; label: string; unit: string }[] = [
    { key: "calories", label: "Calories", unit: "kcal" },
    { key: "protein_g", label: "Protein", unit: "g" },
    { key: "carbs_g", label: "Carbs", unit: "g" },
    { key: "fat_g", label: "Fat", unit: "g" },
    { key: "fiber_g", label: "Fiber", unit: "g" },
    { key: "water_ml", label: "Water", unit: "ml" },
  ];

  return (
    <div className="space-y-3">
      <AnimatePresence>{showCalc && <TdeeCalculator onApply={handleApplyCalc} onClose={() => setShowCalc(false)} />}</AnimatePresence>
      <div className="rounded-2xl p-4" style={{ background: "rgba(18,21,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: "#8A8FA8" }}>Daily Targets</div>
          <div className="flex gap-2">
            <button onClick={() => { setShowCalc((v) => !v); setEditing(false); }}
              className="text-xs px-2 py-1 rounded-lg cursor-pointer"
              style={{ color: "#fbbf24", background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.2)" }}>
              🧮 Calculator
            </button>
            {!editing ? (
              <button onClick={() => setEditing(true)} className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                style={{ color: COLOR, background: `${COLOR}15` }}>Edit</button>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => { setEditing(false); setDraft(targets); }} className="text-xs px-2 py-1 rounded-lg cursor-pointer" style={{ color: "#8A8FA8" }}>Cancel</button>
                <button onClick={handleSave} disabled={saving} className="text-xs px-3 py-1 rounded-lg font-semibold cursor-pointer"
                  style={{ background: COLOR, color: "#000", opacity: saving ? 0.6 : 1 }}>
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            )}
          </div>
        </div>
        {editing ? (
          <div className="grid grid-cols-3 gap-3">
            {fields.map(({ key, label, unit }) => (
              <div key={key}>
                <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>{label}</label>
                <input type="number" value={draft[key]} min={0}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [key]: parseInt(e.target.value) || 0 }))}
                  className="w-full rounded-lg px-2 py-1.5 text-sm outline-none tabular-nums"
                  style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${COLOR}33`, color: "#F0F0F0" }} />
                <div className="text-xs mt-0.5" style={{ color: "#8A8FA860" }}>{unit}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            {fields.map(({ key, label, unit }) => (
              <div key={key}>
                <div className="text-xs" style={{ color: "#8A8FA8" }}>{label}</div>
                <div className="text-sm font-bold tabular-nums" style={{ color: "#F0F0F0" }}>{targets[key]}<span className="text-xs font-normal ml-0.5" style={{ color: "#8A8FA8" }}>{unit}</span></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page ───────────────────────────────────────────────────────────────

export default function NutritionPage() {
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [dayData, setDayData] = useState<DayData | null>(null);
  const [weekDays, setWeekDays] = useState<WeekDay[]>([]);
  const [weekTargets, setWeekTargets] = useState<{ calories: number; protein_g: number; water_ml: number }>({ calories: 2000, protein_g: 150, water_ml: 2500 });
  const [recentFoods, setRecentFoods] = useState<RecentFood[]>([]);
  const [addingRecent, setAddingRecent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [textInput, setTextInput] = useState("");
  const [logging, setLogging] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [showCustomFoods, setShowCustomFoods] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("time");
  const [activeTab, setActiveTab] = useState<"log" | "week" | "targets">("log");
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const isToday = selectedDate === todayISO();

  function showToast(msg: string, type: "ok" | "err" = "ok") {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2800);
  }

  async function loadDay(date: string) {
    setLoading(true);
    try {
      const [day, week, recent] = await Promise.all([
        api.getNutritionToday(date) as Promise<DayData>,
        api.getNutritionWeek(date) as Promise<{ days: WeekDay[]; targets: { calories: number; protein_g: number; water_ml: number } }>,
        api.getRecentFoods() as Promise<RecentFood[]>,
      ]);
      setDayData(day);
      setWeekDays(week.days);
      setWeekTargets(week.targets);
      setRecentFoods(recent);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadDay(selectedDate); }, [selectedDate]);

  // Optimistic helpers
  function mergeItems(newItems: FoodItem[]) {
    setDayData((prev) => {
      if (!prev) return prev;
      const merged = [...prev.items, ...newItems];
      return { ...prev, items: merged, totals: recalcTotals(merged) };
    });
  }
  function removeItem(id: string) {
    setDayData((prev) => {
      if (!prev) return prev;
      const items = prev.items.filter((i) => i.id !== id);
      return { ...prev, items, totals: recalcTotals(items) };
    });
  }
  function patchItem(id: string, fields: Record<string, number | string>) {
    setDayData((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((i) => i.id === id ? { ...i, ...fields } : i);
      return { ...prev, items, totals: recalcTotals(items) };
    });
  }
  // Replace a temp optimistic item with the real one returned by the API.
  // If no real item (edge case), remove the temp and do a silent background reload.
  function replaceTempItem(tempId: string, realItem: FoodItem | undefined) {
    if (!realItem) { removeItem(tempId); loadDay(selectedDate); return; }
    setDayData((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((i) => i.id === tempId ? realItem : i);
      return { ...prev, items, totals: recalcTotals(items) };
    });
  }

  async function handleTextLog() {
    if (!textInput.trim() || logging) return;
    setLogging(true);
    const text = textInput;
    setTextInput("");
    try {
      const res = await api.logNutritionText(text, selectedDate) as { logged: boolean; items: FoodItem[]; sage_reply?: string };
      if (res.logged && res.items?.length) {
        mergeItems(res.items);
        showToast(`Logged ${res.items.length} item${res.items.length > 1 ? "s" : ""}`);
      } else {
        showToast(res.sage_reply ?? "Couldn't identify food in that message.", "err");
      }
    } catch { showToast("Failed to log. Try again.", "err"); }
    finally { setLogging(false); }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("Image must be under 5MB.", "err");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setPhotoUploading(true);
    try {
      const res = await api.logNutritionPhoto(file, selectedDate) as { logged: boolean; items: FoodItem[]; sage_reply?: string };
      if (res.logged && res.items?.length) {
        mergeItems(res.items);
        showToast(`Logged ${res.items.length} item${res.items.length > 1 ? "s" : ""} from photo`);
      } else {
        showToast(res.sage_reply ?? "Couldn't identify food in that image.", "err");
      }
    } catch { showToast("Photo upload failed. Check file format.", "err"); }
    finally { setPhotoUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  async function handleAddRecent(food: RecentFood) {
    setAddingRecent(food.food_name);
    const optimistic: FoodItem = {
      id: `temp-${Date.now()}`,
      food_name: food.food_name,
      quantity: food.quantity,
      unit: food.unit,
      calories: food.calories,
      protein_g: food.protein_g,
      carbs_g: food.carbs_g,
      fat_g: food.fat_g,
      fiber_g: food.fiber_g,
      sugar_g: null, sodium_mg: null, saturated_fat_g: null,
      calcium_mg: null, iron_mg: null, potassium_mg: null, magnesium_mg: null,
      zinc_mg: null, vitamin_c_mg: null, vitamin_d_ug: null, vitamin_b12_ug: null,
      omega3_g: null, confidence: 1.0, logged_at: new Date().toISOString(),
    };
    mergeItems([optimistic]);
    try {
      const res = await api.logNutritionDirect([food], selectedDate) as { items: FoodItem[] };
      replaceTempItem(optimistic.id, res.items?.[0]);
    } catch { removeItem(optimistic.id); }
    finally { setAddingRecent(null); }
  }

  async function handleLogUsda(food: UsdaFood, qty: number) {
    const scale = food.serving_size > 0 ? qty / food.serving_size : 1;
    function s(v?: number) { return v != null ? Math.round(v * scale * 10) / 10 : null; }
    const item = {
      food_name: food.description,
      quantity: qty,
      unit: food.serving_unit,
      calories: s(food.calories),
      protein_g: s(food.protein_g),
      carbs_g: s(food.carbs_g),
      fat_g: s(food.fat_g),
      fiber_g: s(food.fiber_g),
      sugar_g: s(food.sugar_g),
      sodium_mg: s(food.sodium_mg),
      saturated_fat_g: s(food.saturated_fat_g),
      calcium_mg: s(food.calcium_mg),
      iron_mg: s(food.iron_mg),
      potassium_mg: s(food.potassium_mg),
      magnesium_mg: s(food.magnesium_mg),
      zinc_mg: s(food.zinc_mg),
      vitamin_c_mg: s(food.vitamin_c_mg),
      vitamin_d_ug: s(food.vitamin_d_ug),
      vitamin_b12_ug: s(food.vitamin_b12_ug),
      omega3_g: s(food.omega3_g),
      confidence: 1.0,
    };
    const optimistic: FoodItem = { id: `temp-${Date.now()}`, logged_at: new Date().toISOString(), ...item };
    mergeItems([optimistic]);
    try {
      const res = await api.logNutritionDirect([item], selectedDate) as { items: FoodItem[] };
      replaceTempItem(optimistic.id, res.items?.[0]);
    } catch { removeItem(optimistic.id); }
  }

  async function handleLogCustom(food: CustomFood, qty: number) {
    const baseQty = food.quantity ?? 1;
    const scale = baseQty > 0 ? qty / baseQty : 1;
    function s(v: number | null) { return v != null ? Math.round(v * scale * 10) / 10 : null; }
    const item = {
      food_name: food.name,
      quantity: qty,
      unit: food.unit,
      calories: s(food.calories),
      protein_g: s(food.protein_g),
      carbs_g: s(food.carbs_g),
      fat_g: s(food.fat_g),
      fiber_g: s(food.fiber_g),
      sugar_g: s(food.sugar_g),
      sodium_mg: s(food.sodium_mg),
      saturated_fat_g: s(food.saturated_fat_g),
      calcium_mg: s(food.calcium_mg),
      iron_mg: s(food.iron_mg),
      potassium_mg: s(food.potassium_mg),
      magnesium_mg: s(food.magnesium_mg),
      zinc_mg: s(food.zinc_mg),
      vitamin_c_mg: s(food.vitamin_c_mg),
      vitamin_d_ug: s(food.vitamin_d_ug),
      vitamin_b12_ug: s(food.vitamin_b12_ug),
      omega3_g: s(food.omega3_g),
      confidence: 1.0,
    };
    const optimistic: FoodItem = { id: `temp-${Date.now()}`, logged_at: new Date().toISOString(), ...item };
    mergeItems([optimistic]);
    try {
      const res = await api.logNutritionDirect([item], selectedDate) as { items: FoodItem[] };
      replaceTempItem(optimistic.id, res.items?.[0]);
    } catch { removeItem(optimistic.id); }
  }

  async function handleDeleteItem(id: string) {
    removeItem(id);
    try { await api.deleteNutritionItem(id); }
    catch { loadDay(selectedDate); }
  }

  async function handlePatchItem(id: string, fields: Record<string, number | string>) {
    patchItem(id, fields);
    try { await api.patchNutritionItem(id, fields); }
    catch { loadDay(selectedDate); }
  }

  async function handleSaveTargets(t: Targets) {
    await api.updateNutritionTargets(t as unknown as Record<string, number>);
    setDayData((prev) => prev ? { ...prev, targets: t } : prev);
    setWeekTargets({ calories: t.calories, protein_g: t.protein_g, water_ml: t.water_ml });
  }

  async function handleAddWater(ml: number) {
    const prev = dayData?.water_ml ?? 0;
    const next = Math.max(0, prev + ml);
    setDayData((d) => d ? { ...d, water_ml: next } : d);
    try { await api.addWater(ml, selectedDate); }
    catch { setDayData((d) => d ? { ...d, water_ml: prev } : d); }
  }

  async function handleCopyYesterday() {
    const yesterday = addDays(selectedDate, -1);
    try {
      const res = await api.copyNutritionDay(yesterday, selectedDate) as { copied: number; items: FoodItem[] };
      if (res.copied === 0) {
        showToast("Yesterday had no food logged.", "err");
      } else {
        mergeItems(res.items);
        showToast(`Copied ${res.copied} item${res.copied > 1 ? "s" : ""} from yesterday`);
      }
    } catch { showToast("Copy failed. Try again.", "err"); }
  }

  // Sorted + grouped items
  const sortedItems = dayData ? [...dayData.items].sort((a, b) => {
    if (sortKey === "time") return (a.logged_at ?? "").localeCompare(b.logged_at ?? "");
    return (b[sortKey as keyof FoodItem] as number ?? 0) - (a[sortKey as keyof FoodItem] as number ?? 0);
  }) : [];

  const BUCKETS: Array<"Morning" | "Afternoon" | "Evening" | "Night"> = ["Morning", "Afternoon", "Evening", "Night"];
  const BUCKET_EMOJI: Record<string, string> = { Morning: "🌅", Afternoon: "☀️", Evening: "🌙", Night: "🌃" };
  const grouped = BUCKETS.reduce((acc, b) => {
    acc[b] = sortedItems.filter((i) => sortKey === "time" ? mealBucket(i.logged_at) === b : true);
    return acc;
  }, {} as Record<string, FoodItem[]>);
  // When not sorting by time, show all items in one flat list
  const showGrouped = sortKey === "time";

  const dedupedRecent = recentFoods.reduce<RecentFood[]>((acc, f) => {
    if (!acc.find((x) => x.food_name === f.food_name)) acc.push(f);
    return acc;
  }, []);

  const SORT_OPTIONS: { key: SortKey; label: string }[] = [
    { key: "time", label: "Time" },
    { key: "calories", label: "Cal ↓" },
    { key: "protein_g", label: "Pro ↓" },
    { key: "carbs_g", label: "Carb ↓" },
    { key: "fat_g", label: "Fat ↓" },
  ];

  return (
    <div className="min-h-screen pb-24" style={{ background: "#0c0e13" }}>
      <div className="max-w-lg mx-auto px-4 pt-6 space-y-4">

        {/* Date navigation */}
        <div className="flex items-center justify-between gap-2">
          <button onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="w-8 h-8 flex items-center justify-center rounded-xl cursor-pointer text-sm"
            style={{ background: "rgba(255,255,255,0.06)", color: "#D0D4E0" }}>←</button>
          <button onClick={() => { try { dateRef.current?.showPicker(); } catch { dateRef.current?.click(); } }}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl px-3 py-1.5 cursor-pointer relative"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <span className="text-sm font-semibold" style={{ color: "#F0F0F0" }}>
              {isToday ? "Today" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            </span>
            <span className="text-xs" style={{ color: "#8A8FA8" }}>📅</span>
            <input ref={dateRef} type="date" value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="absolute inset-0 opacity-0 w-full cursor-pointer" tabIndex={-1} />
          </button>
          <button onClick={() => !isToday && setSelectedDate(addDays(selectedDate, 1))}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-sm"
            style={{ background: isToday ? "rgba(255,255,255,0.02)" : "rgba(255,255,255,0.06)", color: isToday ? "#8A8FA830" : "#D0D4E0", cursor: isToday ? "default" : "pointer" }}>→</button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 rounded-xl p-1" style={{ background: "rgba(255,255,255,0.04)" }}>
          {(["log", "week", "targets"] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className="flex-1 rounded-lg py-1.5 text-xs font-semibold capitalize cursor-pointer transition-colors"
              style={{ background: activeTab === tab ? "rgba(255,255,255,0.1)" : "transparent", color: activeTab === tab ? "#F0F0F0" : "#8A8FA8" }}>
              {tab}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 rounded-full border-2 animate-spin" style={{ borderColor: `${COLOR}33`, borderTopColor: COLOR }} />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {activeTab === "log" && (
              <motion.div key="log" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
                {dayData && <MacroSummary totals={dayData.totals} targets={dayData.targets} />}
                {dayData && <NutritionScoreCard totals={dayData.totals} targets={dayData.targets} waterMl={dayData.water_ml} />}

                {/* Log food section */}
                <div className="rounded-2xl p-4 space-y-3" style={{ background: "rgba(18,21,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: "#8A8FA8" }}>Log Food</div>

                  {/* Search — find exact foods from USDA database */}
                  <div>
                    <div className="text-xs mb-1.5" style={{ color: "#8A8FA8" }}>Search database</div>
                    <FoodSearch onLog={handleLogUsda} />
                  </div>

                  {/* AI text log — describe freely */}
                  <div>
                    <div className="text-xs mb-1.5" style={{ color: "#8A8FA8" }}>Describe with AI</div>
                    <div className="flex gap-2">
                      <input type="text" value={textInput} onChange={(e) => setTextInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleTextLog()}
                        placeholder="e.g. 2 scrambled eggs and toast…"
                        className="flex-1 rounded-xl px-3 py-2 text-sm outline-none"
                        style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)", color: "#F0F0F0" }} />
                      <button onClick={handleTextLog} disabled={logging || !textInput.trim()}
                        className="rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
                        style={{ background: logging ? `${COLOR}50` : COLOR, color: "#000", opacity: !textInput.trim() || logging ? 0.4 : 1 }}>
                        {logging ? "…" : "Log"}
                      </button>
                    </div>
                  </div>

                  {/* Action row */}
                  <div className="flex flex-wrap gap-2">
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                    <button onClick={() => fileRef.current?.click()} disabled={photoUploading}
                      className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                      style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "#8A8FA8" }}>
                      {photoUploading ? "Uploading…" : "📷 Photo"}
                    </button>
                    <button onClick={() => setShowCustomFoods(true)}
                      className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                      style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "#8A8FA8" }}>
                      ⭐ My Foods
                    </button>
                    <button onClick={handleCopyYesterday}
                      className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                      style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "#8A8FA8" }}>
                      📋 Copy yesterday
                    </button>
                  </div>

                  {/* Recent foods */}
                  {dedupedRecent.length > 0 && (
                    <div>
                      <div className="text-xs mb-2" style={{ color: "#8A8FA860" }}>Recent</div>
                      <div className="flex gap-2 flex-wrap">
                        {dedupedRecent.map((f) => (
                          <RecentFoodChip key={f.food_name} food={f} adding={addingRecent === f.food_name} onAdd={handleAddRecent} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Water tracker — below log food */}
                {dayData && <WaterTracker waterMl={dayData.water_ml} targetMl={dayData.targets.water_ml} onAdd={handleAddWater} />}

                {/* Food log */}
                {sortedItems.length > 0 && (
                  <div className="rounded-2xl p-4 space-y-3" style={{ background: "rgba(18,21,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="text-xs font-semibold tracking-widest uppercase" style={{ color: "#8A8FA8" }}>
                        {isToday ? "Today's Log" : new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                      </div>
                      <div className="flex gap-1 flex-wrap">
                        {SORT_OPTIONS.map(({ key, label }) => (
                          <button key={key} onClick={() => setSortKey(key)}
                            className="text-xs px-2 py-1 rounded-lg cursor-pointer"
                            style={{ background: sortKey === key ? `${COLOR}20` : "rgba(255,255,255,0.04)", color: sortKey === key ? COLOR : "#8A8FA8", border: `1px solid ${sortKey === key ? `${COLOR}44` : "transparent"}` }}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {showGrouped ? (
                      BUCKETS.map((bucket) => {
                        const items = grouped[bucket];
                        if (!items || items.length === 0) return null;
                        const bucketCal = items.reduce((s, i) => s + (i.calories ?? 0), 0);
                        return (
                          <div key={bucket}>
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-sm">{BUCKET_EMOJI[bucket]}</span>
                              <span className="text-xs font-semibold" style={{ color: "#8A8FA8" }}>{bucket}</span>
                              <span className="text-xs" style={{ color: "#8A8FA850" }}>{Math.round(bucketCal)} cal</span>
                            </div>
                            <div className="space-y-2 pl-1">
                              <AnimatePresence>
                                {items.map((item) => (
                                  <FoodItemRow key={item.id} item={item} onDelete={handleDeleteItem} onPatch={handlePatchItem} />
                                ))}
                              </AnimatePresence>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="space-y-2">
                        <AnimatePresence>
                          {sortedItems.map((item) => (
                            <FoodItemRow key={item.id} item={item} onDelete={handleDeleteItem} onPatch={handlePatchItem} />
                          ))}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                )}

                {sortedItems.length === 0 && !loading && (
                  <div className="text-center py-10 space-y-2">
                    <div className="text-2xl">🍽️</div>
                    <div className="text-sm" style={{ color: "#8A8FA8" }}>Nothing logged yet. Search for a food or describe what you ate.</div>
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === "week" && (
              <motion.div key="week" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <WeekSummary days={weekDays} targets={weekTargets} onDayClick={(d) => { setSelectedDate(d); setActiveTab("log"); }} />
              </motion.div>
            )}

            {activeTab === "targets" && dayData && (
              <motion.div key="targets" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <TargetsEditor targets={dayData.targets} onSave={handleSaveTargets} />
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* Custom Foods Modal */}
      <AnimatePresence>
        {showCustomFoods && (
          <CustomFoodsModal onClose={() => setShowCustomFoods(false)} onLog={handleLogCustom} />
        )}
      </AnimatePresence>

      {/* Toast notifications */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key="toast"
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-24 left-1/2 z-50 px-4 py-2.5 rounded-xl text-sm font-medium shadow-xl"
            style={{
              transform: "translateX(-50%)",
              background: toast.type === "ok" ? "#1a2e1a" : "#2e1a1a",
              border: `1px solid ${toast.type === "ok" ? COLOR + "55" : "#f8717155"}`,
              color: toast.type === "ok" ? COLOR : "#f87171",
              whiteSpace: "nowrap",
            }}>
            {toast.type === "ok" ? "✓ " : "✕ "}{toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
