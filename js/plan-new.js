/* KC – en tom produktionsplan för ett nytt projekt. Samma format som Produktionsplanens "Ny produktion → Tom plan",
   så att arket kan öppnas och redigeras i plan.html direkt. Används när ett projekt skapas i Alla projekt. */
import { schedule, planToRows, templatesToRows, normResources, DEFAULT_RECIPIENTS, ensureRowsForAll } from './plan-engine.js';

export function emptyPlanTabs(name, start, company = '') {
  const today = new Date().toISOString().slice(0, 10);
  const p = {
    meta: { title: name, company, updated: today },
    settings: { projectStart: start, holidays: true, breaks: [] },
    resources: normResources([]), recipients: DEFAULT_RECIPIENTS.map(x => ({ ...x })),
    rows: [{ id: 'r_utv', section: 'Utveckling', name: 'Utveckling' }],
    tasks: [{ id: 'start', name: 'Projektstart', group: 'Utveckling', type: 'fixed', ms: true, start, end: start, row: 'r_utv' }],
  };
  ensureRowsForAll(p);
  const rows = planToRows(p, schedule(p));
  return { 'Faser': rows.faser, 'Resurser': rows.res, 'Inställningar': rows.set, 'Rader': rows.rader, 'Kalender': rows.kal, 'Mallar': templatesToRows([]), 'Mottagare': rows.mot };
}
