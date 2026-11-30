import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ABS_MAX, ABS_MIN, classOf, gridRange, loadGrid, paintGrid, valueAt, type Scale } from './ndvi';

/**
 * Builds the NDVI map layer for one observation. New observations carry raw values (ndvi_values_url) that we paint
 * with our palette; older ones only have Copernicus' pre-coloured image, returned as a legacy fallback.
 */
export function useNdviLayer(obs: any, geometry: any, mode: 'absolute' | 'relative') {
  const url: string | undefined = obs?.ndvi_values_url || undefined;
  const grid = useQuery({
    queryKey: ['ndvi-grid', obs?.id],
    queryFn: () => loadGrid(url!),
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
  const bounds = obs?.bounds as [number, number, number, number] | undefined;
  const range = useMemo(() => (grid.data ? gridRange(grid.data) : null), [grid.data]);
  const scale: Scale | null = useMemo(() => {
    if (!grid.data) return null;
    return mode === 'relative' && range ? { mode, lo: range.lo, hi: range.hi } : { mode: 'absolute', lo: ABS_MIN, hi: ABS_MAX };
  }, [grid.data, mode, range]);
  const painted = useMemo(() => (grid.data && bounds && scale ? paintGrid(grid.data, bounds, geometry, scale) : null), [grid.data, bounds, geometry, scale]);
  const legacyUrl: string | undefined = !url ? obs?.ndvi_raster_url || undefined : undefined;
  const overlay = useMemo(() => {
    if (!bounds) return undefined;
    const b = [[bounds[1], bounds[0]], [bounds[3], bounds[2]]];
    if (painted) return { url: painted, bounds: b, opacity: 0.88 };
    if (legacyUrl) return { url: legacyUrl, bounds: b, opacity: 0.8 };
    return undefined;
  }, [painted, legacyUrl, bounds]);

  const probe = useMemo(() => grid.data && bounds ? (lat: number, lng: number) => {
    const v = valueAt(grid.data!, bounds, lat, lng);
    return v == null ? null : `NDVI ${v.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${classOf(v).label}`;
  } : undefined, [grid.data, bounds]);

  return { overlay, probe, scale, range, painted: !!painted, legacy: !url && !!obs?.ndvi_raster_url, loading: grid.isFetching, error: grid.error };
}
