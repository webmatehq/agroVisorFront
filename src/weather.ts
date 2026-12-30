import { api } from './api';

const CURRENT = 'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m';
const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code,wind_speed_10m_max';

/**
 * Parcel forecast. The API asks Open-Meteo from a server whose IP is shared with other sites and can be refused; when
 * it reports no data, the browser asks Open-Meteo itself with the same parameters.
 */
export async function parcelWeather(parcel: string, pastDays: number) {
  const viaApi = await api(`/parcels/${parcel}/weather?past_days=${pastDays}`);
  if (viaApi?.data?.payload?.daily) return viaApi;
  const { latitude, longitude } = await api(`/parcels/${parcel}`);
  if (latitude == null || longitude == null) return viaApi;
  const query = new URLSearchParams({ latitude, longitude, timezone: 'auto', current: CURRENT, daily: DAILY, forecast_days: '7', past_days: String(pastDays) });
  const failed = new Error('El servicio meteorológico no responde ahora mismo. Vuelve a consultar en unos minutos.');
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, { signal: AbortSignal.timeout(15000) }).catch(() => { throw failed; });
  if (!response.ok) throw failed;
  return { status: 'fresh', source: 'Open-Meteo', data: { parcel_id: parcel, latitude, longitude, provider: 'open-meteo', fetched_at: new Date().toISOString(), payload: await response.json() } };
}
