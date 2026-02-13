import { DUMMY_ACTOR_IMAGE, DUMMY_ACTOR_NAME, MODULE_ID, MODULE_NAME } from './consts.js'
import { whisperToSelfIfCtrlIsHeld } from './keybindings.js'
import { dnd5eInitializeDummyActor, dnd5eRollItem } from './compatibility/dnd5e-compatibility.js'
import { pf2eInitializeDummyActor, pf2eCastSpell, pf2eItemToMessage } from './compatibility/pf2e-compatibility.js'
import { ageSystemItemToMessage } from './compatibility/age-system-compatibility.js'
import { splittermondRollItem } from './compatibility/splittermond-compatibility.js'

const { KeyboardManager } = foundry.helpers.interaction
const { ChatMessage, JournalEntry, Actor, Scene, Macro, RollTable, Item } = foundry.documents

let dummyActor = null

export async function quickSendToChat (item, overrideImg) {
  console.log(`${MODULE_NAME} | Sending item to chat: ${item.name}`)
  const shiftIsHeld = game.keyboard.isModifierActive(KeyboardManager.MODIFIER_KEYS.SHIFT)
  if (shiftIsHeld) return justSendLink(item)
  if (item instanceof JournalEntry) return rollJournal(item, overrideImg)
  if (item instanceof Actor) return rollSimple(item, undefined, overrideImg)
  if (item instanceof Scene) return rollSimple(item, undefined, overrideImg)
  if (item instanceof Macro) return rollMacro(item)
  if (item instanceof RollTable) return rollRollableTable(item)
  if (item instanceof Item) return rollItem(item)
  console.error(`${MODULE_NAME} | Unknown class for ${item.name}: ${item.constructor.name}`)
}

const justSendLink = async (item) => {
  const contentStr = item.link
  await ChatMessage.create({
    ...whisperToSelfIfCtrlIsHeld(),
    user: game.user.id,
    speaker: { user: game.user, alias: `${MODULE_NAME} - Link` },
    content: contentStr,
  })
}

export async function rollSimple (item, extraContents, overrideImg) {
  const img = overrideImg ?? item.img ?? item.thumb
  const imgElem = img ? `<img src="${img}" alt="${item.name || img}"/>` : ''
  // first message - private, only name
  const itemName = item.name?.length > 0 ? item.name : item.uuid ? `@UUID[${item.uuid}]` : undefined
  if (itemName && itemName.length > 0) {
    await ChatMessage.create({
      whisper: [game.user.id],
      content:
        `<div class="${game.system.id} chat-card item-card">
          <header class="card-header flexrow">
          <h3 class="item-name">${itemName}</h3>
          </header>
      </div>
      `,
    })
  }
  // second message - public (unless Ctrl is held), image/text
  if (imgElem || extraContents) {
    await ChatMessage.create({
      ...whisperToSelfIfCtrlIsHeld(),
      content:
        `<div class="${game.system.id} chat-card item-card">
          <a href=${img} target="_blank">
            ${imgElem}
          </a>
      </div>
      ${extraContents || ''}
      `,
    })
  }
}

async function rollJournal (item, overrideImg) {
  const page0 = item.pages.filter(p => p)[0]
  const img = overrideImg || page0.src
  const imgElem = img ? `<img src=${img} alt="${item.name || img}"/>` : ''
  const journalTitle = item.pages.size <= 1 ? item.name : `${item.name} (page 1/${item.pages.size})`
  // first message - private, only name
  await ChatMessage.create({
    whisper: [game.user.id],
    content:
      `<div class="${game.system.id} chat-card item-card">
          <header class="card-header flexrow">
          <h3 class="item-name">${journalTitle}</h3>
          </header>
      </div>
      `,
  })
  // second message - public (unless ctrl is held), image/text
  if (page0.type === 'image') {
    await ChatMessage.create({
      ...whisperToSelfIfCtrlIsHeld(),
      content:
        `<div class="${game.system.id} chat-card item-card">
          ${imgElem}
      </div>
      ${page0.image.caption}
      `,
    })
  } else {
    await ChatMessage.create({
      ...whisperToSelfIfCtrlIsHeld(),
      content: page0.text.content,
    })
  }
}

async function rollItemDescription (item) {
  const img = item.img
  const imgElem = img ? `<img src=${img} alt="${item.name || img}" style="max-height: 80px"/>` : ''
  // one message, public, has: name, image, and description
  await ChatMessage.create({
    ...whisperToSelfIfCtrlIsHeld(),
    content:
      `<div class="${game.system.id} chat-card item-card">
          <header class="card-header flexrow">
          <h3 class="item-name">${item.name}</h3>
          </header>
        ${imgElem}
    </div>
    ${getItemDescription(item)}
    `,
  })
}

async function rollMacro (item) {
  return await item.execute()
}

async function rollRollableTable (item) {
  return await item.draw()
}

// TODO - this hack would probably be much more stable if it actually gave a copy of the item to the actor, and then deleted it later, but that's complicated...
function activateUglyHackThatLinksItemToActor (item, actor, shouldAffectActor) {
  console.log(`${MODULE_NAME} | temporarily binding item to actor: ${item.name} + -> ${actor.name}`)
  if (shouldAffectActor) {
    // overriding to pretend like the actor owns the item
    actor.getOwnedItem_prevDefinitions = [
      ...(actor.getOwnedItem_prevDefinitions || []),
      actor.getOwnedItem,
    ]
    actor.getOwnedItem = getOwnedItemOrCompendiumItem.bind(actor)(actor.getOwnedItem, item)
    actor.items_get_prevDefinitions = [
      ...(actor.items_get_prevDefinitions || []),
      actor.items.get,
    ]
    actor.items.get = (key, ...args) => {
      if (key === item.id) {
        return item
      } else return actor.items_get_prevDefinitions.at(-1).bind(actor.items)(key, ...args)
    }
  }
  // overriding to pretend like the item is owned by the actor
  // (overriding the read-only item.actor with some UGLY HACKS)
  Object.defineProperty(item, 'actor', {
    value: actor,
    configurable: true,
  })
  Object.defineProperty(item, 'isOwned', {
    value: true,
    configurable: true,
  })
  // overriding item.clone so that it maintains the dummy actor link
  item.clone_prevDefinitions = [
    ...(item.clone_prevDefinitions || []),
    item.clone,
  ]
  item.clone = (...args) => {
    console.log(`${MODULE_NAME} | item ${item.name} is being cloned; assuming temporary clone`)
    const cloneOfItem = item.clone_prevDefinitions.at(-1).bind(item)(...args)
    activateUglyHackThatLinksItemToActor(cloneOfItem, actor, false)
    // ugly hack doesn't need to be deactivated because clone probably exists only temporarily
    return cloneOfItem
  }
}

function deactivateUglyHackThatLinksItemToActor (item, actor) {
  console.log(`${MODULE_NAME} | undoing temporary binding of item to actor: ${item.name} - -> ${actor.name}`)
  actor.getOwnedItem = actor.getOwnedItem_prevDefinitions.pop()
  actor.items.get = actor.items_get_prevDefinitions.pop()
  Object.defineProperty(item, 'actor', {
    value: undefined,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(item, 'isOwned', {
    value: false,
    writable: true,
    configurable: true,
  })
  item.clone = item.clone_prevDefinitions.pop()
  if (actor.getOwnedItem_prevDefinitions?.length === 0) {
    delete actor.getOwnedItem_prevDefinitions
  }
  if (actor.items_get_prevDefinitions?.length === 0) {
    delete actor.items_get_prevDefinitions
  }
  if (item.clone_prevDefinitions?.length === 0) {
    delete item.clone_prevDefinitions
  }
}

export async function rollItem (item) {
  let actorUuid = item.uuid.match(/Actor\.[^\.]+/)?.[0]
  let actor = actorUuid ? await fromUuid(actorUuid) : undefined
  if (actor === undefined) {
    const controlledActor = canvas.tokens.controlled[0]?.actor
    if (game.settings.get(MODULE_ID, 'use-dummy-actor') === false) {
      return rollDependingOnSystem(item, controlledActor, undefined)
    }
    if (dummyActor === null) {
      dummyActor = await findOrCreateDummyActor()
    }
    actor = controlledActor ?? dummyActor
  }
  if (game.system.id === 'pf2e' && item.type === 'spell' && actor.spellcasting.regular.length === 0) {
    // in pf2e, casting spells requires an actor with spellcasting, so sometimes we need to still use dummy actor
    actor = dummyActor
  }
  const actorHasItem = !!actor.items.get(item.id)
  if (!actorHasItem) {
    activateUglyHackThatLinksItemToActor(item, actor, true)
  }
  return rollDependingOnSystem(item, actor).finally(() => {
    // undoing ugly hack override
    if (!actorHasItem) {
      deactivateUglyHackThatLinksItemToActor(item, actor)
    }
  })
}

async function rollDependingOnSystem (item, actor) {
  if (game.system.id === 'pf2e') {
    if (item.type === 'spell') {
      if (!actor) return ui.notifications.error(
        game.i18n.localize('QSTC.PF2e.ErrorNeedsActor'))
      return pf2eCastSpell(item, actor)
    } else {
      return pf2eItemToMessage(item)
    }
  }
  if (game.system.id === 'dnd5e') {
    const actorHasItem = !!actor?.items.get(item.id)
    return dnd5eRollItem(item, actor, actorHasItem)
  }
  if (game.system.id === 'age-system') {
    return ageSystemItemToMessage(item)
  }
  if (game.system.id === 'splittermond') {
    return splittermondRollItem(item, actor)
  }
  if (item.roll !== undefined) {
    return item.roll()
  }
  // used for systems like Simple Worldbuilding that have no item.roll function
  return rollItemDescription(item)
}

export function getOwnedItemOrCompendiumItem (getOwnedItem, compendiumItem) {
  return function (itemId) {
    if (itemId === compendiumItem.id) return compendiumItem
    else return getOwnedItem.bind(this)(itemId)
  }
}

async function findOrCreateDummyActor () {
  let foundActor = game.actors.find(a => a.name === DUMMY_ACTOR_NAME)

  if (foundActor) {
    // v1.7.1 patch to fix "broken" dummy actors with the wrong type
    if (foundActor.type !== 'character' && ['pf2e', 'dnd5e'].includes(game.system.id)) {
      await foundActor.delete()
      foundActor = null
    }
    // migration to v9
    if (game.system.id === 'pf2e' && !foundActor.spellcasting.filter(sc => sc)[0]) {
      foundActor = await pf2eInitializeDummyActor(foundActor)
    }
    return foundActor
  }

  // migration from older module name
  let oldActor = game.actors.find(a => a.name === '(Quick Roll To Chat)')
  if (oldActor) {
    console.log(`${MODULE_NAME} | Migrating actor: ${oldActor.name}`)
    let updatedActor = await oldActor.update({ name: DUMMY_ACTOR_NAME })
    if (game.system.id === 'pf2e') {
      updatedActor = await pf2eInitializeDummyActor(oldActor)
    }
    if (game.system.id === 'dnd5e') {
      updatedActor = await dnd5eInitializeDummyActor(oldActor)
    }
    return updatedActor
  }

  const cls = CONFIG.Actor.documentClass
  const types = Object.keys(game.system.documentTypes.Actor)
  // actor type should be 'character' in dnd5e and pf2e, but not sure what it should be in other systems, defaulting to 0th
  const actorType = (types.includes('character') ? 'character' : types[0])

  // Setup document data
  console.log(`${MODULE_NAME} | Creating actor: ${DUMMY_ACTOR_NAME}`)
  const createData = {
    name: DUMMY_ACTOR_NAME,
    img: DUMMY_ACTOR_IMAGE,
    type: actorType,
    types: actorType,
  }
  let actor = await cls.create(createData, { renderSheet: false })
  if (game.system.id === 'pf2e') {
    actor = await pf2eInitializeDummyActor(actor)
  }
  if (game.system.id === 'dnd5e') {
    actor = await dnd5eInitializeDummyActor(actor)
  }
  return actor
}

export const getRollActionName = (documentName, documentSubtype) => {
  const i18n = (key) => game.i18n.localize(key)
  return {
    // from pf2e
    // Item
    'action': i18n('QSTC.ActionName.DescriptionToChat'),
    'ancestry': i18n('QSTC.ActionName.DescriptionToChat'),
    'armor': i18n('QSTC.ActionName.DescriptionToChat'),
    'background': i18n('QSTC.ActionName.DescriptionToChat'),
    'class': i18n('QSTC.ActionName.DescriptionToChat'),
    'consumable': i18n('QSTC.ActionName.DescriptionToChat'),
    'container': i18n('QSTC.ActionName.DescriptionToChat'),
    'deity': i18n('QSTC.ActionName.DescriptionToChat'),
    'effect': i18n('QSTC.ActionName.DescriptionEffectToChat'),
    'feat': i18n('QSTC.ActionName.DescriptionToChat'),
    'heritage': i18n('QSTC.ActionName.DescriptionToChat'),
    'kit': i18n('QSTC.ActionName.DescriptionToChat'),
    'spell': i18n('QSTC.ActionName.CastToChat'),
    'weapon': i18n('QSTC.ActionName.SendToChat'),
    'treasure': i18n('QSTC.ActionName.DescriptionToChat'),
    // Splittermond item types
    'mastery': i18n('QSTC.ActionName.DescriptionToChat'),
    'shield': i18n('QSTC.ActionName.DescriptionToChat'),
    'equipment': i18n('QSTC.ActionName.DescriptionToChat'),
    'strength': i18n('QSTC.ActionName.DescriptionToChat'),
    'weakness': i18n('QSTC.ActionName.DescriptionToChat'),
    'npcfeature': i18n('QSTC.ActionName.DescriptionToChat'),
    'npcattack': i18n('QSTC.ActionName.SendToChat'),
    // Actor
    'npc': i18n('QSTC.ActionName.ImageToChat'),
    'character': i18n('QSTC.ActionName.ImageToChat'),
    'hazard': i18n('QSTC.ActionName.ImageToChat'),
    'vehicle': i18n('QSTC.ActionName.ImageToChat'),
  }[documentSubtype] ?? {
    'Actor': i18n('QSTC.ActionName.ImageToChat'),
    'Item': i18n('QSTC.ActionName.SendToChat'),
    'Macro': i18n('QSTC.ActionName.Execute'),
    'JournalEntry': i18n('QSTC.ActionName.ContentsToChat'),
    'RollTable': i18n('QSTC.ActionName.Roll'),
    'Scene': i18n('QSTC.ActionName.ImageToChat'),
    'ImagePopout': i18n('QSTC.ActionName.ImageToChat'), // not a real document type
  }[documentName] ?? i18n('QSTC.ActionName.SendToChat')
}

export const guessCompendiumSubtype = (compendiumMetadata) => {
  const packageName = compendiumMetadata.packageName
  const type = compendiumMetadata.type
  const name = compendiumMetadata.name.toLowerCase()
  if (['splimo-grw', 'splimo-bu'].includes(packageName)) {
    if (type === 'Actor') return 'npc'
    if (type === 'Item') {
      if (name.includes('spell') || name.includes('zauber')) return 'spell'
      if (name.includes('weapon') || name.includes('waffe')) return 'weapon'
      if (name.includes('armor') || name.includes('rüstung')) return 'armor'
      if (name.includes('shield') || name.includes('schild')) return 'shield'
      if (name.includes('mastery') || name.includes('meisterschaft')) return 'mastery'
    }
  }
  if (packageName === 'pf2e') {
    if (type === 'Actor') {
      if (name.includes('iconics')) return 'character'
      if (name.includes('paizo-pregens')) return 'character'
      if (name.includes('bestiary')) return 'npc'
      if (name.includes('npc')) return 'npc'
      if (name.includes('hazards')) return 'hazard'
      if (name.includes('vehicles')) return 'vehicle'
    }
    if (type === 'Item') {
      if (name.includes('actions')) return 'action'
      if (name.includes('feats')) return 'feat'
      if (name.includes('features')) return 'feat'
      if (name.includes('ancestries')) return 'ancestry'
      if (name.includes('backgrounds')) return 'background'
      if (name.includes('classes')) return 'class'
      if (name.includes('familiar-abilities')) return 'effect'
      if (name.includes('heritages')) return 'heritage'
      if (name.includes('spells')) return 'spell'
      if (name.includes('boons-and-curses')) return 'feat'
      if (name.includes('conditionitems')) return 'effect'
      if (name.includes('effects')) return 'effect'
      if (name.includes('pathfinder-society-boons')) return 'feat'
      if (name.includes('deities')) return 'background'
      if (name.includes('ac-advanced-maneuvers')) return 'feat'
      if (name.includes('ac-support')) return 'action'
      if (name.includes('ac-eidolons')) return 'ancestry'
    }

  }
  return undefined
}

const getItemDescription = (item) => {
  return (
    item.system.description // simple, works in most game systems
    || item.system.props?.Description // Custom System Builder often uses these (though it's custom)
    || item.system.props?.description // extra blind guess, in case of unusual capitalization
    || item.system.props?.DESCRIPTION // extra blind guess, in case of unusual capitalization
    || item.system.DESCRIPTION // extra blind guess, in case of unusual capitalization
    || item.system.Description // extra blind guess, in case of unusual capitalization
    || '' // default: blank (note that not everything has a description!)
  )
}
