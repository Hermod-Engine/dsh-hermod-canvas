import type { Requirement } from './requirement.js'

export function RequirementForm({
  value,
  onChange,
  onSubmit,
  submitLabel,
}: {
  value: Requirement
  onChange: (next: Requirement) => void
  onSubmit: () => void
  submitLabel: string
}) {
  const field = (key: keyof Requirement) => ({
    value: value[key],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value }),
  })

  return (
    <form
      className="hermod-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div className="hermod-board-head">
        <h2>产品需求</h2>
        <p>唯一的表单入口；提交后写入画布契约并打回 Draft。</p>
      </div>
      <div className="hermod-form-grid">
        <label>
          产品名称
          <input {...field('name')} placeholder="便携式环境监测器" />
        </label>
        <label>
          形态与尺寸
          <input {...field('form')} />
        </label>
        <label>
          供电
          <input {...field('power')} />
        </label>
        <label>
          接口
          <input {...field('interfaces')} />
        </label>
        <label>
          使用环境
          <input {...field('environment')} />
        </label>
        <label>
          成本目标
          <input {...field('cost')} />
        </label>
      </div>
      <button type="submit" className="hermod-button hermod-button--primary">
        {submitLabel}
      </button>
    </form>
  )
}
