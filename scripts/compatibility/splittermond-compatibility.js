import { whisperToSelfIfCtrlIsHeld } from '../keybindings.js'
import { DUMMY_ACTOR_NAME } from '../consts.js'

const { ChatMessage } = foundry.documents

/**
 * Roll or display a Splittermond item.
 * If the actor owns a matching spell/weapon, rolls via the system's native API.
 * Otherwise, posts a formatted description card to chat.
 */
export const splittermondRollItem = async (item, actor) => {
  // For rollable types, try to roll via the actor's matching owned item
  // Skip the dummy actor — it has no real skills/focus
  if (actor && actor.name !== DUMMY_ACTOR_NAME) {
    if (item.type === 'spell') {
      const owned = actor.items.find(i => i.name === item.name && i.type === 'spell')
      if (owned) return actor.rollSpell(owned.id)
    }
    if (item.type === 'weapon' || item.type === 'npcattack') {
      const owned = actor.items.find(i => i.name === item.name && i.type === item.type)
      if (owned) return actor.rollAttack(owned.id)
    }
  }

  // Fallback: post formatted description
  return splittermondItemToMessage(item)
}

export const splittermondInitializeDummyActor = async (actor) => {
  // No special initialization needed for Splittermond dummy actor
  return actor
}

export async function splittermondItemToMessage (item) {
  const content = buildChatCard(item)
  await ChatMessage.create({
    ...whisperToSelfIfCtrlIsHeld(),
    content,
  })
}

// --- Chat card building ---

function loc (key) {
  return game.i18n.localize(key)
}

function localizeSkill (key) {
  if (!key) return ''
  const localized = game.i18n.localize(`splittermond.skillLabel.${key}`)
  return localized !== `splittermond.skillLabel.${key}` ? localized : key
}

function localizeAttr (key) {
  if (!key) return ''
  const localized = game.i18n.localize(`splittermond.attribute.${key}.long`)
  if (localized !== `splittermond.attribute.${key}.long`) return localized
  const short = game.i18n.localize(`splittermond.attribute.${key}.short`)
  if (short !== `splittermond.attribute.${key}.short`) return short
  return key
}

function buildChatCard (item) {
  const img = item.img
  const imgElem = img
    ? `<img src="${img}" alt="${item.name}" style="max-height: 36px; border: none; margin-right: 8px;"/>`
    : ''

  let statsHtml = ''
  switch (item.type) {
    case 'spell':
      statsHtml = buildSpellStats(item)
      break
    case 'weapon':
      statsHtml = buildWeaponStats(item)
      break
    case 'armor':
      statsHtml = buildArmorStats(item)
      break
    case 'shield':
      statsHtml = buildShieldStats(item)
      break
    case 'mastery':
      statsHtml = buildMasteryStats(item)
      break
    case 'npcattack':
      statsHtml = buildNpcAttackStats(item)
      break
    case 'strength':
    case 'weakness':
      statsHtml = buildStrengthWeaknessStats(item)
      break
  }

  const description = item.system.description || ''

  return `<div class="splittermond chat-card item-card">
    <header class="card-header flexrow">
      ${imgElem}
      <h3 class="item-name">${item.name}</h3>
    </header>
    <div class="card-content">
      ${statsHtml}
      ${statsHtml && description ? '<hr/>' : ''}
      ${description}
    </div>
  </div>`
}

// --- Stat row helpers ---

function statRow (label, value) {
  if (value === null || value === undefined || value === '') return ''
  return `<tr><td style="padding:1px 4px;white-space:nowrap;vertical-align:top;"><b>${label}:</b></td><td style="padding:1px 4px;">${value}</td></tr>`
}

function statsTable (rows) {
  const filtered = rows.filter(r => r)
  if (!filtered.length) return ''
  return `<table style="border-collapse:collapse;width:100%;margin:4px 0;">${filtered.join('')}</table>`
}

function formatFeatures (features) {
  if (!features?.internalFeatureList?.length) return ''
  return features.internalFeatureList
    .map(f => f.value ? `${f.name} ${f.value}` : f.name)
    .join(', ')
}

function formatCastDuration (cd) {
  if (!cd) return ''
  if (typeof cd === 'string') return cd
  const val = cd.value ?? cd
  const unit = cd.unit ?? ''
  if (unit === 'T') return `${val} Ticks`
  if (unit === 'min') return `${val} Min.`
  if (unit === 'h') return `${val} Std.`
  return `${val} ${unit}`
}

function formatAvailableIn (availableIn) {
  if (!availableIn) return ''
  if (typeof availableIn !== 'string') return String(availableIn)
  return availableIn.split(',').map(entry => {
    const parts = entry.trim().split(/\s+/)
    if (parts.length >= 2) {
      const label = localizeSkill(parts[0])
      return `${label} ${parts.slice(1).join(' ')}`
    }
    return entry.trim()
  }).join(', ')
}

// --- Per-type stat builders ---

function buildSpellStats (item) {
  const s = item.system
  return statsTable([
    statRow(loc('QSTC.Splittermond.Schools'), formatAvailableIn(s.availableIn)),
    statRow(loc('QSTC.Splittermond.SpellType'), s.spellType),
    statRow(loc('QSTC.Splittermond.Difficulty'), s.difficulty),
    statRow(loc('QSTC.Splittermond.Costs'), s.costs),
    statRow(loc('QSTC.Splittermond.CastDuration'), formatCastDuration(s.castDuration)),
    statRow(loc('QSTC.Splittermond.Range'), s.range),
    statRow(loc('QSTC.Splittermond.Damage'), s.damage?.stringInput),
    statRow(loc('QSTC.Splittermond.EffectDuration'), s.effectDuration),
    statRow(loc('QSTC.Splittermond.EffectArea'), s.effectArea),
    statRow(loc('QSTC.Splittermond.Enhancement'), s.enhancementDescription),
    statRow(loc('QSTC.Splittermond.EnhancementCosts'), s.enhancementCosts),
  ])
}

function buildWeaponStats (item) {
  const s = item.system
  const attrs = [s.attribute1, s.attribute2]
    .filter(a => a)
    .map(a => localizeAttr(a))
    .join(' + ')
  return statsTable([
    statRow(loc('QSTC.Splittermond.Skill'), localizeSkill(s.skill)),
    statRow(loc('QSTC.Splittermond.Damage'), s.damage?.stringInput),
    statRow(loc('QSTC.Splittermond.WeaponSpeed'), s.weaponSpeed != null ? `${s.weaponSpeed} Ticks` : ''),
    statRow(loc('QSTC.Splittermond.Attributes'), attrs),
    statRow(loc('QSTC.Splittermond.Range'), s.range),
    statRow(loc('QSTC.Splittermond.Features'), formatFeatures(s.features)),
  ])
}

function buildArmorStats (item) {
  const s = item.system
  return statsTable([
    statRow(loc('QSTC.Splittermond.DefenseBonus'), s.defenseBonus),
    statRow(loc('QSTC.Splittermond.DamageReduction'), s.damageReduction),
    statRow(loc('QSTC.Splittermond.Handicap'), s.handicap),
    statRow(loc('QSTC.Splittermond.TickMalus'), s.tickMalus),
    statRow(loc('QSTC.Splittermond.Features'), formatFeatures(s.features)),
  ])
}

function buildShieldStats (item) {
  const s = item.system
  return statsTable([
    statRow(loc('QSTC.Splittermond.Skill'), localizeSkill(s.skill)),
    statRow(loc('QSTC.Splittermond.DefenseBonus'), s.defenseBonus),
    statRow(loc('QSTC.Splittermond.DamageReduction'), s.damageReduction),
    statRow(loc('QSTC.Splittermond.Handicap'), s.handicap),
    statRow(loc('QSTC.Splittermond.TickMalus'), s.tickMalus),
    statRow(loc('QSTC.Splittermond.Features'), formatFeatures(s.features)),
  ])
}

function buildMasteryStats (item) {
  const s = item.system
  const tags = []
  if (s.isManeuver) tags.push(loc('QSTC.Splittermond.Maneuver'))
  if (s.isGrandmaster) tags.push(game.i18n.localize('splittermond.grandmaster'))
  return statsTable([
    statRow(loc('QSTC.Splittermond.Skill'), localizeSkill(s.skill)),
    statRow(loc('QSTC.Splittermond.Level'), s.level),
    tags.length ? statRow(loc('QSTC.Splittermond.SpellType'), tags.join(', ')) : '',
    statRow(loc('QSTC.Splittermond.Modifier'), s.modifier),
  ])
}

function buildNpcAttackStats (item) {
  const s = item.system
  return statsTable([
    statRow(loc('QSTC.Splittermond.Skill'), localizeSkill(s.skill)),
    statRow(loc('QSTC.Splittermond.Damage'), s.damage?.stringInput),
    statRow(loc('QSTC.Splittermond.WeaponSpeed'), s.weaponSpeed != null ? `${s.weaponSpeed} Ticks` : ''),
    statRow(loc('QSTC.Splittermond.Range'), s.range),
    statRow(loc('QSTC.Splittermond.Features'), formatFeatures(s.features)),
  ])
}

function buildStrengthWeaknessStats (item) {
  const s = item.system
  return statsTable([
    statRow(loc('QSTC.Splittermond.Level'), s.level),
    statRow(loc('QSTC.Splittermond.Modifier'), s.modifier),
  ])
}
