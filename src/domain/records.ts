import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {"key": "capacity", "label": "单件蜡体目标容积", "type": "number", "unit": "mL", "min": 1, "max": 3000, "step": 0.1},
  {"key": "count", "label": "本批件数", "type": "number", "unit": "件", "min": 1, "max": 100, "step": 1},
  {"key": "bottom", "label": "米白下层容积占比", "type": "number", "unit": "%", "min": 0, "max": 100, "step": 0.1},
  {"key": "status", "label": "排程范围", "type": "select", "options": ["确认灌装", "后补试样"]},
]

export const seedRecords: Item[] = [
  {"id": "WX01", "name": "沙纹长牌", "group": "挂片", "values": {"capacity": 46, "count": 6, "bottom": 58, "status": "确认灌装"}, "note": "长牌用量按无挂孔的蜡体净容积。"},
  {"id": "WX02", "name": "窄格棱柱牌", "group": "挂片", "values": {"capacity": 31, "count": 8, "bottom": 70, "status": "确认灌装"}, "note": "棱线有明暗分界，留 30% 琥珀色。"},
  {"id": "WX03", "name": "贝纹迷你牌", "group": "小模", "values": {"capacity": 18, "count": 10, "bottom": 43, "status": "确认灌装"}, "note": "扇尾区下层按容积量分配。"},
  {"id": "WX04", "name": "冬青方牌", "group": "小模", "values": {"capacity": 27, "count": 1, "bottom": 65, "status": "确认灌装"}, "note": "本班方牌只做一件，浇口余料另按全班备用计。"},
  {"id": "WX05", "name": "廊窗长柄牌", "group": "试样", "values": {"capacity": 54, "count": 2, "bottom": 45, "status": "后补试样"}, "note": "完成当班后才确认试作。"},
  {"id": "WX06", "name": "圆弧马克牌", "group": "试样", "values": {"capacity": 33, "count": 3, "bottom": 50, "status": "后补试样"}, "note": "左右角比对各留一个脱模样本。"},
]
