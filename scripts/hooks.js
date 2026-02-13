import {
  addButtonToImagePopoutHeader,
  addButtonToSheetHeaderAppV1,
  addButtonToSheetHeaderAppV2,
  addContextOptions,
  addJournalEntryPageContextOptions,
  addJournalEntryContextOptions,
} from './menu-buttons.js'
import { setupSplittermondSheetIntegration } from './splittermond-sheet-integration.js'
import { MODULE_ID, MODULE_NAME } from './consts.js'

Hooks.once('init', function () {
  game.settings.register(MODULE_ID, 'use-dummy-actor', {
    name: 'QSTC.Settings.UseDummyActor.Name',
    hint: 'QSTC.Settings.UseDummyActor.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: (() => {
      if (game.system.id === 'pf2e') return true
      if (game.system.id === 'dnd5e') return true
      if (game.system.id === 'splittermond') return false
      if (game.system.id === 'custom-system-builder') return false
      // probably true for most other systems?  I don't know
      return true
    })(),
  })
  game.settings.register(MODULE_ID, 'ignored-document-names', {
    name: 'QSTC.Settings.IgnoredDocuments.Name',
    hint: 'QSTC.Settings.IgnoredDocuments.Hint',
    scope: 'world',
    config: true,
    type: String,
    default: '',
  })
})

Hooks.once('setup', function () {
  setupSplittermondSheetIntegration()

  Hooks.on('getHeaderControlsActorSheetV2', addButtonToSheetHeaderAppV2) // TODO, ActorSheetV2 or BaseActorSheet, which is better?  or CharacterActorSheet even?
  Hooks.on('getHeaderControlsItemSheet5e', addButtonToSheetHeaderAppV2) // 5e-specific
  Hooks.on('getHeaderControlsItemSheet', addButtonToSheetHeaderAppV2) // TODO hope this actually gets used for other systems
  Hooks.on('getHeaderControlsSceneConfig', addButtonToSheetHeaderAppV2)
  Hooks.on('getHeaderControlsCardConfig', addButtonToSheetHeaderAppV2)
  Hooks.on('getHeaderControlsJournalEntrySheet', addButtonToSheetHeaderAppV2)
  Hooks.on('getHeaderControlsJournalEntryPageTextSheet', addButtonToSheetHeaderAppV2)

  Hooks.on('getHeaderControlsImagePopout', addButtonToImagePopoutHeader)

  Hooks.on('getJournalSheetHeaderButtons', addButtonToSheetHeaderAppV1) // still used in dnd5e
  Hooks.on('getActorSheetHeaderButtons', addButtonToSheetHeaderAppV1) // still used in pf2e
  Hooks.on('getItemSheetHeaderButtons', addButtonToSheetHeaderAppV1) // still used in pf2e
  // not hooking header buttons for macros or roll tables;  they already have a button to use them from the sheet

  Hooks.on('getJournalEntryPageContextOptions', addJournalEntryPageContextOptions)
  Hooks.on('getJournalEntryContextOptions', addJournalEntryContextOptions)
  Hooks.on('getItemContextOptions', addContextOptions)
  Hooks.on('getActorContextOptions', addContextOptions)
  Hooks.on('getSceneContextOptions', addContextOptions)
  Hooks.on('getRollTableContextOptions', addContextOptions)
  Hooks.on('getMacroContextOptions', addContextOptions)

  console.log(`${MODULE_NAME} | Done setting up.`)
})
