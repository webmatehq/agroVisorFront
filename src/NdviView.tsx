import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, list } from './api';
import { ParcelMap } from './Map';
import { Info, Refresh, TrendDown, TrendUp } from './Icons';
import { INDICES, classOfIndex, distribution, haLabel, hasIndex, healthOf, legendGradient, pctLabel, statsOf, type IndexDef, type IndexKey } from './ndvi';
import { useNdviLayer } from './useNdviLayer';
import { useNdviJob } from './useNdviJob';

type Obs = {
  id: string; from_date: string; to_date: string; quality: string;
  ndvi_mean?: number | null; ndvi_min?: number | null; ndvi_max?: number | null; ndvi_median?: number | null; ndvi_stddev?: number | null;
  valid_fraction?: number | null; ndvi_histogram?: { low: number; high: number; count: number }[];
  ndvi_raster_url?: string | null; raster_url?: string | null; bounds?: number[] | null; indices?: Record<string, any> | null;
};

export { classes, classOf } from './ndvi';

export const quality: Record<string, { label: string; tone: 'good' | 'caution' | 'bad' }> = {
  valid: { label: 'Imagen clara', tone: 'good' },
  low_coverage: { label: 'Nubes parciales', tone: 'caution' },
  no_data: { label: 'Nublado · sin imagen útil', tone: 'bad' },
};
export const usable = (o: Obs) => o.ndvi_mean != null && o.quality !== 'no_data';
/** Usable and carrying this index (older observations only have NDVI). */
const usableFor = (o: Obs, key: IndexKey) => usable(o) && statsOf(o, key)?.mean != null;
const INDEX_TABS: IndexKey[] = ['ndvi', 'ndmi', 'ndre'];
export const dateLabel = (iso: string, withYear = false) => new Date(iso + 'T12:00:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).replace('.', '');
export const n3 = (v?: number | null) => (v == null ? '—' : Number(v).toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export function NdviView({ parcel, parcelName, geometry, latitude, writable }: {
  parcel: string; parcelName?: string; geometry: any; latitude?: number | null; writable: boolean;
}) {
  const [selected, setSelected] = useState('');
  const [layer, setLayer] = useState<'index' | 'rgb'>('index');
  const [index, setIndex] = useState<IndexKey>('ndvi');
  const def = INDICES[index];
  const [scaleMode, setScaleMode] = useState<'absolute' | 'relative'>('absolute');
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const r = useQuery({ queryKey: ['ndvi', parcel], queryFn: () => api(`/parcels/${parcel}/ndvi`), enabled: !!parcel });
  const { job, busy, follow } = useNdviJob(parcel, r.data?.job);
  useEffect(() => { setSelected(''); setFromDate(''); setToDate(''); setError(''); }, [parcel]);

  const observations: Obs[] = list(r.data);
  const timeline = useMemo(() => [...observations].reverse(), [observations]);
  const latestUsable = observations.find(usable);
  // By default, the newest image that can show what is on screen: the chosen index, or any clear photo.
  const latestShown = (layer === 'index' ? observations.find(o => usableFor(o, index)) : undefined) || latestUsable;
  const picked = observations.find(o => o.id === selected);
  const obs = picked || latestShown || observations[0];
  const previous = obs ? observations.slice(observations.indexOf(obs) + 1).find(o => usableFor(o, index)) : undefined;
  const ndviLayer = useNdviLayer(obs, geometry, scaleMode, index);
  const stats = statsOf(obs, index);

  if (!parcel) return <section className="card av-empty">Selecciona una parcela en la barra superior para ver su desarrollo.</section>;

  const refresh = async () => {
    setError('');
    try {
      if (Boolean(fromDate) !== Boolean(toDate)) throw Error('Indica la fecha de inicio y la de fin, o deja ambas vacías.');
      if (fromDate && (fromDate > toDate || Date.parse(toDate) - Date.parse(fromDate) > 366 * 86400000)) throw Error('Elige un período válido de hasta un año.');
      const j = await api(`/parcels/${parcel}/ndvi/refresh`, 'POST', fromDate ? { from_date: fromDate, to_date: toDate } : {});
      follow(j.id);
    } catch (e) { setError((e as Error).message); }
  };

  const dist = distribution(def, stats, latitude);
  const health = healthOf(dist);
  const seen = obs?.valid_fraction != null ? Number(obs.valid_fraction) : 1;

  const mean = stats?.mean != null && obs?.quality !== 'no_data' ? Number(stats.mean) : null;
  const cls = mean != null ? classOfIndex(def, mean) : null;
  const prevMean = statsOf(previous, index)?.mean;
  const delta = mean != null && prevMean != null ? mean - Number(prevMean) : null;
  const missingNote = <p className="av-foot"><Info size={14} />Esta imagen se procesó antes de añadir el {def.name}. Para calcularlo, abre «Otro período», elige las fechas que quieras y pulsa «Buscar imágenes nuevas».</p>;
  const searchingBack = busy && !!job.data?.to_date && job.data.to_date < new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const newer = !picked && obs ? observations.slice(0, observations.indexOf(obs)) : [];
  const oldest = observations[observations.length - 1];
  const searchNote = searchingBack
    ? `Seguimos buscando hacia atrás una imagen clara. Ahora revisamos del ${dateLabel(job.data.from_date, true)} al ${dateLabel(job.data.to_date, true)}.`
    : busy || picked || !obs ? ''
    : !latestUsable ? `Ninguna imagen desde el ${dateLabel(oldest.from_date, true)} se ve bien por las nubes.`
    : !newer.length ? ''
    : newer.some(usable) ? `Las imágenes más recientes no tienen ${def.name} o están nubladas. Te mostramos la última que sí lo tiene: ${dateLabel(obs.from_date, true)}.`
    : `Las imágenes más recientes están nubladas. Te mostramos la última que se ve bien: ${dateLabel(obs.from_date, true)}.`;
  const q8 = quality[obs?.quality || ''] || { label: '—', tone: 'caution' as const };
  const rgbOverlay = obs?.raster_url && obs?.bounds ? { url: obs.raster_url, bounds: [[obs.bounds[1], obs.bounds[0]], [obs.bounds[3], obs.bounds[2]]] } : undefined;
  const mapOverlay = layer === 'index' ? ndviLayer.overlay : rgbOverlay;
  const fmt2 = (v: number) => v.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return <section className="av">
    <header className="av-head">
      <div>
        <h1>Desarrollo del cultivo</h1>
        <p>{parcelName ? `${parcelName} · ` : ''}Vigor (NDVI), humedad (NDMI) y clorofila (NDRE) a partir de imágenes del satélite Sentinel-2</p>
      </div>
      {writable && <div className="av-head-actions">
        <details className="av-period">
          <summary>Otro período</summary>
          <div className="av-period-body">
            <p>Déjalo vacío para buscar las imágenes más recientes. Máximo un año.</p>
            <label>Desde<input type="date" value={fromDate} max={toDate || new Date().toISOString().slice(0, 10)} onChange={e => setFromDate(e.target.value)} /></label>
            <label>Hasta<input type="date" value={toDate} min={fromDate || undefined} max={new Date().toISOString().slice(0, 10)} onChange={e => setToDate(e.target.value)} /></label>
          </div>
        </details>
        <button type="button" className="button" onClick={refresh} disabled={busy || r.data?.configured === false}>
          <Refresh size={16} className={busy ? 'av-spin' : undefined} />{busy ? 'Buscando imágenes…' : 'Buscar imágenes nuevas'}
        </button>
      </div>}
    </header>

    {(r.error || job.error || error) && <p role="alert" className="error">{error || ((r.error || job.error) as Error)?.message}</p>}
    {r.data?.configured === false && <p className="av-note av-note-warn"><Info size={16} />El servicio satelital no está configurado en el servidor.</p>}
    {job.data && !searchingBack && <p className={`av-note ${job.data.status === 'failed' ? 'av-note-warn' : ''}`} role="status"><Info size={16} />
      {({ queued: 'Solicitud en cola: el procesamiento empezará en breve y puede tardar unos minutos.', processing: 'Descargando y procesando las imágenes del satélite…', completed: 'Listo: las observaciones se han actualizado.', failed: 'No se pudo completar la búsqueda de imágenes.', obsolete: 'El contorno de la parcela cambió; vuelve a buscar imágenes.' } as Record<string, string>)[job.data.status] || job.data.status}
      {job.data.last_error ? ` ${job.data.last_error}` : ''}
    </p>}

    {searchNote && <p className="av-note" role="status"><Info size={16} />{searchNote}</p>}

    {r.isPending ? <div className="av-skeleton" aria-busy="true" aria-label="Cargando observaciones" /> : !observations.length ? (
      <section className="card av-empty">
        <h2>{busy ? 'Buscando las imágenes de esta parcela…' : 'Aún no hay imágenes de esta parcela'}</h2>
        <p>{busy ? 'Suele tardar unos minutos. Los mapas de vigor, humedad y clorofila aparecerán aquí solos.' : writable ? 'Pulsa «Buscar imágenes nuevas» para descargar las observaciones de los últimos meses.' : 'Cuando se procesen las imágenes del satélite aparecerán aquí.'}</p>
      </section>
    ) : <>
      <div className="nv-top">
        <article className="card nv-map">
          <div className="nv-map-head">
            <div className="av-tabs" role="tablist" aria-label="Capa del mapa">
              {INDEX_TABS.map(k => <button key={k} type="button" role="tab" aria-selected={layer === 'index' && index === k} onClick={() => { setLayer('index'); setIndex(k); }}>{INDICES[k].topic} ({INDICES[k].name})</button>)}
              <button type="button" role="tab" aria-selected={layer === 'rgb'} onClick={() => setLayer('rgb')}>Imagen real</button>
            </div>
            <span className="av-label">{obs ? dateLabel(obs.from_date, true) : ''}</span>
          </div>
          <ParcelMap geometry={geometry} overlay={mapOverlay} probe={layer === 'index' ? ndviLayer.probe : undefined} />
          {layer === 'index' && ndviLayer.painted && ndviLayer.scale && <div className="nv-legend" aria-label="Leyenda del mapa">
            <div className="nv-legend-top">
              <div className="av-tabs av-tabs-sm" role="tablist" aria-label="Escala de colores">
                <button type="button" role="tab" aria-selected={scaleMode === 'absolute'} onClick={() => setScaleMode('absolute')}>Escala fija</button>
                <button type="button" role="tab" aria-selected={scaleMode === 'relative'} onClick={() => setScaleMode('relative')}>Resaltar diferencias</button>
              </div>
              <span className="av-label">Pasa el cursor por el mapa para ver el valor</span>
            </div>
            <span className="nv-ramp" style={{ background: legendGradient(def) }} />
            {scaleMode === 'absolute' ? <span className="nv-legend-ticks">
              {def.classes.map((c, i) => <span key={c.key} style={{ left: `${i / (def.classes.length - 1) * 100}%` }}>{c.short}</span>)}
            </span> : <span className="nv-legend-labels"><span>{fmt2(ndviLayer.scale.lo)} · {def.low.toLowerCase()} en esta parcela</span><span>{fmt2(ndviLayer.scale.hi)} · {def.high.toLowerCase()}</span></span>}
            {scaleMode === 'relative' && <p className="av-foot"><Info size={14} />Los colores se estiran al rango de esta parcela para que se vean sus zonas. El color más bajo aquí no significa un valor bajo en términos absolutos.</p>}
          </div>}
          {layer === 'index' && ndviLayer.legacy && <p className="av-foot"><Info size={14} />Imagen procesada antes del cambio de escala: sus colores no coinciden exactamente con la leyenda. Pulsa «Buscar imágenes nuevas» para verla con la escala actual.</p>}
          {layer === 'index' && ndviLayer.missing && missingNote}
          {!mapOverlay && !ndviLayer.loading && !(layer === 'index' && ndviLayer.missing) && <p className="av-foot"><Info size={14} />No hay imagen para esta fecha (probablemente por nubes); se muestra solo el contorno.</p>}
        </article>

        <article className="card nv-summary">
          <span className={`av-chip ${q8.tone}`}>{q8.label}</span>
          {mean != null && cls ? <>
            <span className="av-label">{def.name} medio · {def.topic.toLowerCase()} · {dateLabel(obs!.from_date, true)}</span>
            <strong className="nv-value">{n3(mean)}</strong>
            <span className="nv-class"><i style={{ background: cls.color }} />{cls.label}</span>
            {delta != null && previous && <p className={`nv-delta ${delta >= 0.02 ? 'up' : delta <= -0.02 ? 'down' : ''}`}>
              {delta >= 0.02 ? <TrendUp size={16} /> : delta <= -0.02 ? <TrendDown size={16} /> : null}
              {Math.abs(delta) < 0.02 ? 'Estable' : `${delta > 0 ? '+' : '−'}${n3(Math.abs(delta))}`} respecto al {dateLabel(previous.from_date)}
            </p>}
            {health && <div className="nv-dist">
              <span className="av-label">Superficie según {def.topic.toLowerCase()}</span>
              <div className="nv-health">
                {health.map(h => <div key={h.key} className={h.key}><strong>{pctLabel(h.pct)}</strong><span>{h.label}</span>{h.ha != null && <small>{haLabel(h.ha)}</small>}</div>)}
              </div>
              {seen < 0.95 && <p className="av-foot"><Info size={14} />Calculado sobre el {Math.round(seen * 100)} % de la parcela que se ve sin nubes.</p>}
            </div>}
            {health && <div className="nv-dist">
              <span className="av-label">Detalle por nivel</span>
              <div className="nv-stack" role="img" aria-label={dist.filter(d => d.pct >= 1).map(d => `${d.label} ${d.pct.toFixed(0)} %`).join(', ')}>
                {dist.filter(d => d.pct > 0).map(d => <i key={d.key} style={{ width: `${d.pct}%`, background: d.color }} title={`${d.label}: ${d.pct.toFixed(0)} %`} />)}
              </div>
              <ul>
                {dist.filter(d => d.pct >= 0.5).map(d => <li key={d.key}><i style={{ background: d.color }} /><span>{d.label}</span><b>{d.pct.toFixed(0)} %</b>{d.ha != null && <small>≈ {d.ha.toLocaleString('es', { maximumFractionDigits: 2 })} ha</small>}</li>)}
              </ul>
            </div>}
            <p className="av-foot"><Info size={14} />{def.note}</p>
          </> : obs && usable(obs) && ndviLayer.missing ? <div className="nv-nodata">
            <strong>{def.name} sin calcular</strong>
            {missingNote}
          </div> : <div className="nv-nodata">
            <strong>Sin imagen útil este día</strong>
            <p>Las nubes impidieron ver la parcela.{latestUsable ? <> La última imagen clara es del <button type="button" className="av-link" onClick={() => setSelected(latestUsable.id)}>{dateLabel(latestUsable.from_date)}</button>.</> : ''}</p>
          </div>}
        </article>
      </div>

      <section className="card nv-timeline">
        <div className="av-days-head">
          <h2>Evolución</h2>
          <span className="av-legend"><i className="av-dot good" />Imagen clara <i className="av-dot caution" />Nubes parciales <i className="av-dot bad" />Nublado</span>
        </div>
        <Timeline def={def} items={timeline} selected={obs?.id} onSelect={setSelected} />
      </section>

      <details className="card nv-tech">
        <summary>Detalles técnicos de esta imagen</summary>
        <div className="nv-tech-body">
          <dl>
            <div><dt>{def.name} mínimo</dt><dd>{n3(stats?.min)}</dd></div>
            <div><dt>{def.name} máximo</dt><dd>{n3(stats?.max)}</dd></div>
            <div><dt>Mediana</dt><dd>{n3(stats?.median)}</dd></div>
            <div><dt>Desviación estándar</dt><dd>{n3(stats?.stddev)}</dd></div>
            <div><dt>Cobertura válida</dt><dd>{obs?.valid_fraction != null ? `${(Number(obs.valid_fraction) * 100).toFixed(0)} %` : '—'}</dd></div>
            <div><dt>Ventana</dt><dd>{obs ? `${obs.from_date} → ${obs.to_date}` : '—'}</dd></div>
          </dl>
          <p>{def.formula} Imágenes del programa Copernicus. La cobertura válida indica qué parte de los píxeles disponibles no estaba cubierta por nubes o sombras. Las superficies son aproximadas: los píxeles del borde pueden hacer que difieran de la superficie de la parcela.</p>
        </div>
      </details>
    </>}
  </section>;
}

function Timeline({ def, items, selected, onSelect }: { def: IndexDef; items: Obs[]; selected?: string; onSelect: (id: string) => void }) {
  const W = 760, H = 200, pad = { l: 36, r: 12, t: 14, b: 46 };
  if (!items.length) return null;
  const { lo, hi, ticks } = def.chart;
  const val = (o: Obs) => Number(statsOf(o, def.key)?.mean);
  const x = (i: number) => pad.l + (items.length === 1 ? (W - pad.l - pad.r) / 2 : i * (W - pad.l - pad.r) / (items.length - 1));
  const y = (v: number) => pad.t + (1 - Math.max(0, Math.min(1, (v - lo) / (hi - lo)))) * (H - pad.t - pad.b);
  const pts = items.map((o, i) => ({ o, i })).filter(({ o }) => usableFor(o, def.key));
  const path = pts.map(({ o, i }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(val(o)).toFixed(1)}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(items.length / 8));
  const pending = items.some(o => usable(o) && !hasIndex(o, def.key));
  return <div className="nv-chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Evolución del ${def.name} medio por fecha`}>
      <text x={pad.l - 8} y={H - pad.b + 18} textAnchor="end" className="nv-axis">nub.</text>
      {ticks.map(v => <g key={v}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="nv-grid" /><text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="nv-axis">{v.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</text></g>)}
      <path d={path} className="nv-line" />
      {items.map((o, i) => {
        const active = o.id === selected;
        if (!usable(o)) return <g key={o.id} className="nv-cloud" onClick={() => onSelect(o.id)}><title>{`${dateLabel(o.from_date)}: nublado, sin imagen útil`}</title><circle cx={x(i)} cy={H - pad.b + 14} r={active ? 6 : 4} /></g>;
        if (!usableFor(o, def.key)) return null;
        return <g key={o.id} onClick={() => onSelect(o.id)} className={`nv-point ${o.quality === 'valid' ? 'good' : 'caution'} ${active ? 'is-active' : ''}`}>
          <title>{`${dateLabel(o.from_date)}: ${def.name} ${n3(val(o))} · ${quality[o.quality]?.label || ''}`}</title>
          <circle cx={x(i)} cy={y(val(o))} r={active ? 7 : 5} />
        </g>;
      })}
      {items.map((o, i) => (i % labelEvery === 0 || i === items.length - 1) ? <text key={'l' + o.id} x={x(i)} y={H - 6} textAnchor="middle" className="nv-axis">{dateLabel(o.from_date)}</text> : null)}
    </svg>
    {pending && <p className="av-foot"><Info size={14} />Algunas fechas se procesaron antes de añadir el {def.name} y no aparecen en la línea. Vuelve a buscar ese período para calcularlas.</p>}
    <div className="nv-chips" role="group" aria-label="Elegir fecha">
      {[...items].reverse().map(o => <button key={o.id} type="button" aria-pressed={o.id === selected} className={`nv-date ${quality[o.quality]?.tone || ''}`} onClick={() => onSelect(o.id)}>
        <i />{dateLabel(o.from_date)}{usableFor(o, def.key) ? <b>{n3(val(o))}</b> : usable(o) ? <small>sin {def.name}</small> : <small>nublado</small>}
      </button>)}
    </div>
  </div>;
}
