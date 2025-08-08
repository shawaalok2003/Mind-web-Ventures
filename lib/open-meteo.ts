export type TempAverageResult = {
  average: number | null
  count: number
}

/**
 * Fetch average hourly temperature_2m from Open-Meteo for a given point and time range.
 * Uses start_date and end_date at day precision, then filters hours client-side.
 */
export async function fetchTemperatureAverage(
  lat: number,
  lon: number,
  startMs: number,
  endMs: number
): Promise<TempAverageResult> {
  // Normalize times to ISO strings and date-only for API
  const start = new Date(startMs)
  const end = new Date(endMs)

  const startDate = start.toISOString().slice(0, 10)
  const endDate = end.toISOString().slice(0, 10)

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m&start_date=${startDate}&end_date=${endDate}&timezone=auto`

  const res = await fetch(url)
  if (!res.ok) {
    return { average: null, count: 0 }
  }
  const json = await res.json() as {
    hourly?: { time?: string[]; temperature_2m?: number[] }
  }

  const times = json.hourly?.time ?? []
  const temps = json.hourly?.temperature_2m ?? []
  if (!times.length || !temps.length || times.length !== temps.length) {
    return { average: null, count: 0 }
  }

  // Filter to the exact time range by hour
  let sum = 0
  let count = 0
  for (let i = 0; i < times.length; i++) {
    const t = new Date(times[i]).getTime()
    if (t >= startMs && t <= endMs) {
      const v = temps[i]
      if (typeof v === 'number' && !Number.isNaN(v)) {
        sum += v
        count++
      }
    }
  }
  return { average: count > 0 ? sum / count : null, count }
}

/**
 * Compute centroid for a polygon (simple arithmetic mean of vertices).
 */
export function computeCentroid(points: Array<{ lat: number; lng: number }>): { lat: number; lng: number } {
  let latSum = 0
  let lngSum = 0
  const n = points.length || 1
  for (const p of points) {
    latSum += p.lat
    lngSum += p.lng
  }
  return { lat: latSum / n, lng: lngSum / n }
}
