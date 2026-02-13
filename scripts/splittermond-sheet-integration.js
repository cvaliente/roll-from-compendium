import { splittermondItemToMessage } from './compatibility/splittermond-compatibility.js'
import { MODULE_NAME } from './consts.js'

/**
 * Injects "Send to Chat" buttons into Splittermond actor sheets
 * for all embedded items (spells, masteries, weapons, armor, strengths, weaknesses, etc.)
 *
 * Uses the renderApplication hook to inject buttons after the sheet DOM is ready.
 */
export function setupSplittermondSheetIntegration () {
  if (game.system.id !== 'splittermond') return

  Hooks.on('renderApplicationV2', (app, element) => {
    if (!app.actor) return
    injectSendToChatButtons(app.actor, element)
  })

  console.log(`${MODULE_NAME} | Splittermond character sheet integration enabled.`)
}

function injectSendToChatButtons (actor, element) {
  const itemElements = element.querySelectorAll('[data-item-id]')
  const label = game.i18n.localize('QSTC.ActionName.SendToChat')

  for (const itemEl of itemElements) {
    const itemId = itemEl.dataset.itemId
    if (!itemId) continue

    // Skip if we already injected a button (e.g. on partial re-render)
    if (itemEl.querySelector('.qstc-send-to-chat')) continue

    const actionsContainer =
      itemEl.querySelector('.list-actions') ||
      itemEl.querySelector('.taglist-item-actions')
    if (!actionsContainer) continue

    const chatButton = document.createElement('button')
    chatButton.classList.add('button-inline', 'qstc-send-to-chat')
    chatButton.type = 'button'
    chatButton.title = label
    chatButton.innerHTML = '<i class="fa-solid fa-comment-alt" aria-hidden="true"></i>'
    chatButton.addEventListener('click', async (event) => {
      event.preventDefault()
      event.stopPropagation()
      const item = actor.items.get(itemId)
      if (!item) {
        console.warn(`${MODULE_NAME} | Item ${itemId} not found on actor ${actor.name}`)
        return
      }
      await splittermondItemToMessage(item)
    })

    actionsContainer.insertBefore(chatButton, actionsContainer.firstChild)
  }
}
