// Expanded view of a landing-page KPI card: the underlying trend, full
// size. Loaded lazily (with TrendChart it pulls the recharts chunk) so
// the landing bundle stays small until a card is actually opened.
import ChartLegend from './ChartLegend'
import ChartModal from './ChartModal'
import TrendChart from './TrendChart'
import { fmtValue, fmtYear } from '../lib/meta'

export default function KpiModal({ title, subtitle, topicId, kind, seriesList, extremes, onClose }) {
  return (
    <ChartModal title={title} subtitle={subtitle} onClose={onClose}>
      <TrendChart
        topicId={topicId}
        kind={kind}
        seriesList={seriesList}
        size="large"
        ariaLabel={`${title} — trend, expanded`}
      />
      <ChartLegend series={[...seriesList].reverse()} kind={kind} />
      {/* Who sits at each end of the card's regional range — the chart itself
          is the statewide trend. */}
      {extremes && (
        <p className="kpi-extremes">
          Across {extremes.range.n} districts ({fmtYear(extremes.range.year)}): highest{' '}
          <a href={`#/${extremes.range.highest.code}`} onClick={onClose}>{extremes.range.highest.label}</a>{' '}
          <span className="mono">{fmtValue(extremes.range.highest.value, extremes.kind)}</span>, lowest{' '}
          <a href={`#/${extremes.range.lowest.code}`} onClick={onClose}>{extremes.range.lowest.label}</a>{' '}
          <span className="mono">{fmtValue(extremes.range.lowest.value, extremes.kind)}</span>, median{' '}
          <span className="mono">{fmtValue(Math.round(extremes.range.median * 10) / 10, extremes.kind)}</span>.
          Very small districts swing widely from year to year.
        </p>
      )}
      <p className="chart-modal-source">
        Source: Wisconsin DPI, WISEdash certified download files.
        {seriesList.some((sr) => sr.key === 'nation') && ' United States: NCES Digest of Education Statistics.'}
      </p>
    </ChartModal>
  )
}
