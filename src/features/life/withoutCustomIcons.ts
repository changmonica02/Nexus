const catalogKeys = ["measurements", "physiology", "workouts", "measurementTemplates", "workoutTemplates"];

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function withoutIcon(value: unknown) {
  if (!isObject(value) || !Object.hasOwn(value, "icon")) return value;
  const clean = {...value};
  delete clean.icon;
  return clean;
}

export function withoutCustomIcons<T>(store: string, row: T): T {
  if (!isObject(row)) return row;
  if (store==="life_lists" && row.configuration) return {...row,configuration:withoutIcon(row.configuration)};
  if (store==="life_schedule_events" && row.milestone) return {...row,milestone:withoutIcon(row.milestone)};
  if (store==="life_finance_records" && isObject(row.payload)) {
    const payload = {...row.payload};
    delete payload.icon;
    if (Array.isArray(payload.categorySettings)) payload.categorySettings=payload.categorySettings.map(withoutIcon);
    return {...row,payload};
  }
  if (store==="life_health_records" && row.kind==="privacy" && isObject(row.data)) {
    const data = {...row.data};
    for (const key of catalogKeys) {
      if (typeof data[key]!=="string") continue;
      try {
        const options: unknown = JSON.parse(data[key]);
        if (Array.isArray(options) && options.some(item=>isObject(item) && Object.hasOwn(item,"icon"))) {
          data[key]=JSON.stringify(options.map(withoutIcon));
        }
      } catch { /* Preserve unrecognized values. */ }
    }
    return {...row,data};
  }
  return row;
}
