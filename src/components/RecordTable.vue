<script setup lang="ts">
import type { CheckBatch, Field, Item } from '../core/types'
import { readingGap } from '../domain/checks'
defineProps<{ items: Item[]; fields: Field[]; editable: boolean; checks: CheckBatch[] }>()
defineEmits<{ edit: [item: Item] }>()
function checkFor(checks: CheckBatch[], itemId: string) {
  return checks.find(check => check.itemId === itemId)
}
</script>

<template>
  <div v-if="!items.length" class="empty">没有符合条件的记录。请调整搜索或分组。</div>
  <div v-else class="table-scroll"><table aria-label="业务记录">
    <thead><tr><th scope="col">记录名称</th><th scope="col">分组</th>
      <th v-for="field in fields" :key="field.key" scope="col">{{ field.label }} <small v-if="field.unit">{{ field.unit }}</small></th>
      <th scope="col">复量状态</th><th scope="col">备注</th><th v-if="editable" scope="col">操作</th>
    </tr></thead>
    <tbody><tr v-for="item in items" :key="item.id"><th scope="row">{{ item.name }}</th><td>{{ item.group }}</td>
      <td v-for="field in fields" :key="field.key">
        {{ item.values[field.key] }}
        <small v-if="field.key === 'capacity' && checkFor(checks, item.id)?.status === 'verified' && checkFor(checks, item.id)!.effectiveValue !== null">
          复量 {{ checkFor(checks, item.id)!.effectiveValue }}
        </small>
      </td>
      <td>
        <template v-if="checkFor(checks, item.id)?.status === 'verified'">
          <StatusPill tone="good">已核对 · 生效 {{ checkFor(checks, item.id)!.effectiveValue }} mL</StatusPill>
        </template>
        <StatusPill v-else-if="checkFor(checks, item.id)" tone="warn">待核 · 读数差 {{ readingGap(checkFor(checks, item.id)!) }} mL</StatusPill>
        <small v-else>未复量</small>
      </td>
      <td>{{ item.note || '—' }}</td>
      <td v-if="editable"><AppButton class="small-button" :aria-label="'编辑 ' + item.name" @click="$emit('edit', item)">编辑</AppButton></td>
    </tr></tbody>
  </table></div>
</template>
