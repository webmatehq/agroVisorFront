import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { INDICES, absoluteScale, classOfIndex, gridRange, hasIndex, loadGrids, paintGrid, valueAt, type IndexKey, type Scale } from './ndvi';

/**
 * Builds the map layer of one satellite index for one observation. New observations carry raw values
 * (ndvi_values_url, one channel per index) that we paint with the index palette; older ones only have NDVI, and the
 * oldest only Copernicus' pre-coloured NDVI image, returned as a legacy fallback.
 */
export function useNdviLayer(obs: any, geometry: any, mode: 'absolute' | 'relative', index: IndexKey = 'ndvi') {
  const def = INDICES[index];
  const available = hasIndex(obs, index);
  const url: string | undefined = obs?.ndvi_values_url || undefined;
  const grids = useQuery({
    queryKey: ['ndvi-grid', obs?.id],
    queryFn: () => loadGrids(url!),
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
  const grid = available ? grids.data?.[def.channel] : undefined;
  const bounds = obs?.bounds as [number, number, number, number] | undefined;
  const range = useMemo(() => (grid ? gridRange(grid) : null), [grid]);
  const scale: Scale | null = useMemo(() => {
    if (!grid) return null;
    return mode === 'relative' && range ? { mode, lo: range.lo, hi: range.hi } : absoluteScale(def);
  }, [grid, mode, range, def]);
  const painted = useMemo(() => (grid && bounds && scale ? paintGrid(def, grid, bounds, geometry, scale) : null), [def, grid, bounds, geometry, scale]);
  const legacyUrl: string | undefined = !url && index === 'ndvi' ? obs?.ndvi_raster_url || undefined : undefined;
  const overlay = useMemo(() => {
    if (!bounds) return undefined;
    const b = [[bounds[1], bounds[0]], [bounds[3], bounds[2]]];
    if (painted) return { url: painted, bounds: b, opacity: 0.88 };
    if (legacyUrl) return { url: legacyUrl, bounds: b, opacity: 0.8 };
    return undefined;
  }, [painted, legacyUrl, bounds]);

  const probe = useMemo(() => grid && bounds ? (lat: number, lng: number) => {
    const v = valueAt(grid, bounds, lat, lng);
    return v == null ? null : `${def.name} ${v.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${classOfIndex(def, v).label}`;
  } : undefined, [grid, bounds, def]);

  return {
    overlay, probe, scale, range, painted: !!painted,
    legacy: index === 'ndvi' && !url && !!obs?.ndvi_raster_url,
    /** The observation exists but was processed before this index was added. */
    missing: !!obs && !available,
    loading: grids.isFetching, error: grids.error,
  };
}
