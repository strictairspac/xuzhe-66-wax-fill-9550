<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkspace, workspace } from '../store'
import { batchOf, batchDeviation, readingGap, recommendPriority, stations } from '../domain/checks'
import { numberLabel, rowTime } from '../core/workspace'
import type { CheckBatch } from '../core/types'

const app = useWorkspace()
const draftStation = ref<Record<string, string>>({})
const draftValue = ref<Record<string, string>>({})
const confirmValue = ref<Record<string, string>>({})
const feedback = ref('')

function stationFor(batchId: string) {
  return draftStation.value[batchId] ?? stations[0]
}

const recommendation = computed(() => recommendPriority(app.state.items, app.state.checks))
const batches = computed(() =>
  app.state.checks
    .map(check => ({ check, item: app.state.items.find(item => item.id === check.itemId) }))
    .filter(row => row.item))

const isOperator = computed(() => app.state.role === 'operator')
const isReviewer = computed(() => app.state.role === 'reviewer')

function pendingMean(check: CheckBatch) {
  const pending = check.readings.filter(reading => reading.status === 'pending')
  const source = pending.length ? pending : check.readings
  if (!source.length) return ''
  const mean = source.reduce((sum, reading) => sum + reading.value, 0) / source.length
  return String(Number(mean.toFixed(1)))
}

function submitReading(batchId: string) {
  const raw = (draftValue.value[batchId] ?? '').trim()
  const value = Number(raw)
  if (raw === '' || !Number.isFinite(value) || value <= 0) {
    feedback.value = '请填写有效的复量容积（mL）。'
    return
  }
  feedback.value = workspace.recordReading(batchId, stationFor(batchId), value)
  if (!feedback.value) draftValue.value[batchId] = ''
}

function submitVerify(batchId: string) {
  const raw = (confirmValue.value[batchId] ?? '').trim()
  const value = Number(raw)
  if (raw === '' || !Number.isFinite(value) || value <= 0) {
    feedback.value = '请确认本次核对采用的复量容积。'
    return
  }
  feedback.value = workspace.verify(batchId, value)
}

function startCheck(itemId: string) {
  feedback.value = workspace.startCheck(itemId)
}

function gapLabel(check: CheckBatch) {
  const item = app.state.items.find(entry => entry.id === check.itemId)
  if (!item) return ''
  const perPiece = readingGap(check)
  const whole = batchDeviation(check, item)
  return `单件偏差 ${numberLabel(perPiece)} mL · 整锅最多偏 ${numberLabel(whole)} mL（${item.values.count} 件）`
}
</script>

<template>
  <section class="panel check-panel">
    <div class="actions">
      <h2>灌装前复量</h2>
      <StatusPill :tone="recommendation ? 'warn' : 'good'">
        {{ recommendation ? '有待核对批次' : '暂无待核批次' }}
      </StatusPill>
    </div>
    <p class="muted">两人离线量的同款读数同步后都保留；同一量位重试只覆盖原读数、不重复记数。复量值只替换当时核对的那组，晚到的记录仍挂“待核”。</p>

    <div v-if="recommendation" class="recommend" data-testid="check-recommendation">
      <p class="reco-kicker">本次先量哪款</p>
      <h3>先复量{{ recommendation.priority.item.name }}（{{ recommendation.priority.item.id }}）</h3>
      <p>{{ recommendation.reason }}</p>
      <ul class="reco-compare">
        <li>
          <strong>{{ recommendation.priority.item.name }}</strong>
          <span>优先：单件差 {{ numberLabel(recommendation.priority.perPieceGap) }} mL，{{ recommendation.priority.item.values.count }} 件整锅最多偏 <em>{{ numberLabel(recommendation.priority.batchGap) }} mL</em></span>
        </li>
        <li>
          <strong>{{ recommendation.deferred.item.name }}</strong>
          <span>另一款仍担着：单件差 <em>{{ numberLabel(recommendation.deferred.perPieceGap) }} mL</em>，整锅最多偏 <em>{{ numberLabel(recommendation.deferred.batchGap) }} mL</em>，留到下一轮复量。</span>
        </li>
      </ul>
    </div>

    <div v-if="!batches.length" class="empty">还没有复量批次。可在下方模具列表对任一款发起复量。</div>

    <div v-for="{ check, item } in batches" :key="check.id" class="check-card" :data-testid="'check-' + check.itemId">
      <div class="check-head">
        <div>
          <h3>{{ item!.name }} <small>{{ item!.id }}</small></h3>
          <p class="muted">登记容积 {{ numberLabel(check.basis) }} mL · {{ gapLabel(check) }}</p>
        </div>
        <StatusPill :tone="check.status === 'verified' ? 'good' : 'warn'">
          {{ check.status === 'verified' ? '已核对' : '待核' }}
        </StatusPill>
      </div>

      <ul v-if="check.readings.length" class="reading-list">
        <li v-for="reading in check.readings" :key="reading.id" :class="['reading', reading.status]">
          <span class="reading-station">{{ reading.station }}</span>
          <strong>{{ numberLabel(reading.value) }} mL</strong>
          <small>{{ rowTime(reading.at) }}</small>
          <StatusPill :tone="reading.status === 'verified' ? 'good' : 'warn'">
            {{ reading.status === 'verified' ? '已入核对组' : '待核' }}
          </StatusPill>
        </li>
      </ul>
      <div v-else class="empty">暂无读数，先由录入员录入第一个离线量位。</div>

      <p v-if="check.status === 'verified' && check.effectiveValue !== null" class="effective">
        本批复量生效容积 <strong>{{ numberLabel(check.effectiveValue) }} mL</strong>，于 {{ rowTime(check.verifiedAt!) }} 核对；
        待签称量已按该值重算，签过的凭证仍保留原数。
      </p>

      <form v-if="isOperator" class="reading-form" novalidate @submit.prevent="submitReading(check.id)">
        <label class="field"><span>离线量位</span>
          <select :value="stationFor(check.id)" @change="draftStation[check.id] = ($event.target as HTMLSelectElement).value">
            <option v-for="station in stations" :key="station" :value="station">{{ station }}</option>
          </select>
        </label>
        <label class="field"><span>本次读数<small>mL</small></span>
          <input v-model="draftValue[check.id]" type="number" min="0.1" step="0.1" inputmode="decimal" placeholder="同步/重试读数" />
        </label>
        <AppButton type="submit">同步读数</AppButton>
      </form>

      <form v-if="isReviewer && check.readings.some(r => r.status === 'pending')" class="reading-form" novalidate @submit.prevent="submitVerify(check.id)">
        <label class="field"><span>核对采用值<small>mL</small></span>
          <input v-model="confirmValue[check.id]" type="number" min="0.1" step="0.1" inputmode="decimal" :placeholder="pendingMean(check)" />
        </label>
        <AppButton primary type="submit">核对这组读数</AppButton>
      </form>

      <p v-if="check.status === 'verified' && check.readings.some(r => r.status === 'pending')" class="late-note" data-testid="late-pending">
        有晚到的读数仍待核，不影响已生效的复量值；复核员重新核对整组后才会更新。
      </p>
    </div>

    <details class="start-check">
      <summary>对其他模具发起复量</summary>
      <div v-for="item in app.state.items" :key="item.id" class="start-row">
        <span>{{ item.name }} <small>{{ item.id }} · 登记 {{ item.values.capacity }} mL · {{ item.values.count }} 件</small></span>
        <AppButton class="small-button" :disabled="!isOperator || !!batchOf(app.state.checks, item.id)" @click="startCheck(item.id)">
          {{ batchOf(app.state.checks, item.id) ? '已有批次' : '发起复量' }}
        </AppButton>
      </div>
    </details>

    <p v-if="feedback" class="feedback" role="alert">{{ feedback }}</p>
  </section>
</template>
