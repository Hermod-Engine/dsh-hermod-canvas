export interface Requirement {
  name: string
  form: string
  power: string
  interfaces: string
  environment: string
  cost: string
}

export const DEFAULT_REQUIREMENT: Requirement = {
  name: '便携式环境监测器',
  form: '掌上设备，100 × 60 × 20 mm',
  power: 'USB-C 供电，电池可拆',
  interfaces: 'USB-C × 1，调试串口 × 1',
  environment: '室内 0–40 °C',
  cost: '样机 BOM ≤ ¥300',
}

export function readRequirement(contract: Record<string, unknown>): Requirement {
  const value = contract.requirement
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_REQUIREMENT
  }
  const record = value as Record<string, unknown>
  const pick = (key: keyof Requirement): string =>
    typeof record[key] === 'string' ? (record[key] as string) : DEFAULT_REQUIREMENT[key]
  return {
    name: pick('name'),
    form: pick('form'),
    power: pick('power'),
    interfaces: pick('interfaces'),
    environment: pick('environment'),
    cost: pick('cost'),
  }
}

export function requirementPatch(value: Requirement): Record<string, unknown> {
  return { requirement: { ...value } }
}
