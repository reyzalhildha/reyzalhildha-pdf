import { Field, Segmented } from './ui'

/** Page size / orientation / margin controls for HTML-based converters. */
export default function PageOptions({ value, onChange, orientationAuto = false }) {
  const set = (patch) => onChange({ ...value, ...patch })
  return (
    <>
      <div className="grid-2">
        <Field label="Page size">
          <select value={value.pageSize} onChange={(e) => set({ pageSize: e.target.value })}>
            <option value="a4">A4</option>
            <option value="letter">US Letter</option>
            <option value="legal">US Legal</option>
            <option value="a3">A3</option>
            <option value="a5">A5</option>
          </select>
        </Field>
        <Field label="Margin">
          <select value={value.marginPt} onChange={(e) => set({ marginPt: Number(e.target.value) })}>
            <option value={0}>None</option>
            <option value={18}>Small (0.25")</option>
            <option value={36}>Normal (0.5")</option>
            <option value={54}>Large (0.75")</option>
            <option value={72}>Extra large (1")</option>
          </select>
        </Field>
      </div>
      <Field label="Orientation">
        <Segmented value={value.orientation} onChange={(v) => set({ orientation: v })} options={[{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} />
      </Field>
    </>
  )
}
