import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {"key": "paleDensity", "label": "米白液蜡密度", "type": "number", "unit": "g/mL", "min": 0.1, "max": 2, "step": 0.01},
  {"key": "amberDensity", "label": "琥珀液蜡密度", "type": "number", "unit": "g/mL", "min": 0.1, "max": 2, "step": 0.01},
  {"key": "paleShrink", "label": "米白体积收缩", "type": "number", "unit": "%", "min": 0, "max": 50, "step": 0.1},
  {"key": "amberShrink", "label": "琥珀体积收缩", "type": "number", "unit": "%", "min": 0, "max": 50, "step": 0.1},
  {"key": "reserve", "label": "分桶损耗备用", "type": "number", "unit": "%", "min": 0, "max": 50, "step": 0.1},
  {"key": "paleStock", "label": "米白桶现有料", "type": "number", "unit": "g", "min": 0, "max": 20000, "step": 0.1},
  {"key": "amberStock", "label": "琥珀桶现有料", "type": "number", "unit": "g", "min": 0, "max": 20000, "step": 0.1},
  {"key": "scope", "label": "本轮纳入", "type": "select", "options": ["仅确认灌装", "含后补试样"]},
]

export const scenarios: Scenario[] = [
  {"name": "上午常规分桶", "description": "按确认灌装批次，以试样密度和 4% 损耗备用排料。", "values": {"paleDensity": 0.86, "amberDensity": 0.89, "paleShrink": 6, "amberShrink": 8, "reserve": 4, "paleStock": 500, "amberStock": 420, "scope": "仅确认灌装"}},
  {"name": "琥珀余料偏少", "description": "米白仍在，琥珀桶只有 210 g，用同一批模具重算。", "values": {"paleDensity": 0.86, "amberDensity": 0.89, "paleShrink": 6, "amberShrink": 8, "reserve": 4, "paleStock": 500, "amberStock": 210, "scope": "仅确认灌装"}},
  {"name": "含后补试样", "description": "增加两笔试样，采用 6% 操作损耗看库存余量。", "values": {"paleDensity": 0.86, "amberDensity": 0.89, "paleShrink": 6, "amberShrink": 8, "reserve": 6, "paleStock": 630, "amberStock": 530, "scope": "含后补试样"}},
]
