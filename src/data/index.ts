import type { DayModule } from '../types/curriculum';
import { DAY_SUMMARIES } from './summaries';

export { DAY_SUMMARIES };

const weekCache = new Map<1 | 2 | 3 | 4, DayModule[]>();

export function getWeekForDay(day: number): 1 | 2 | 3 | 4 {
  if (day >= 1 && day <= 7) return 1;
  if (day >= 8 && day <= 14) return 2;
  if (day >= 15 && day <= 21) return 3;
  if (day >= 22 && day <= 30) return 4;
  throw new RangeError(`Curriculum day must be between 1 and 30, got ${day}`);
}

export async function loadWeek(week: 1 | 2 | 3 | 4): Promise<DayModule[]> {
  const cached = weekCache.get(week);
  if (cached) {
    return cached;
  }

  let modules: DayModule[];
  switch (week) {
    case 1: {
      const mod = await import('./week1');
      modules = mod.default;
      break;
    }
    case 2: {
      const mod = await import('./week2');
      modules = mod.default;
      break;
    }
    case 3: {
      const mod = await import('./week3');
      modules = mod.default;
      break;
    }
    case 4: {
      const mod = await import('./week4');
      modules = mod.default;
      break;
    }
  }

  weekCache.set(week, modules);
  return modules;
}

export async function loadDayModule(day: number): Promise<DayModule> {
  const week = getWeekForDay(day);
  const weekModules = await loadWeek(week);
  const found = weekModules.find((entry) => entry.day === day);
  if (!found) {
    throw new Error(`Day module ${day} was not found in week ${week}`);
  }
  return found;
}
