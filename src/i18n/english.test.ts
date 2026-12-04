import { describe, expect, it } from 'vitest'
import { t } from './index'
// Raw text imports: no @types/node in this project, so node:fs is unavailable to type-check.
// en.json is loaded via glob so a missing file fails an assertion instead of breaking the suite.
import indexHtml from '../../index.html?raw'
import viteConfig from '../../vite.config.ts?raw'

const enFiles = import.meta.glob('./en.json', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>
const enRaw = enFiles['./en.json']

const SPANISH_CHARS = /[áéíóúñ¿¡ÁÉÍÓÚÑ]/

// Every leaf key path of the current es.json, hard-coded because es.json will be deleted.
const EXPECTED_KEYS = [
  'title',
  'hud.score',
  'hud.lives',
  'hud.time',
  'hud.best',
  'hud.players',
  'actions.enableCamera',
  'actions.fullscreen',
  'actions.playAgain',
  'actions.menu',
  'actions.mute',
  'menu.pick',
  'menu.best',
  'games.keepUp.title',
  'games.keepUp.description',
  'games.bubbles.title',
  'games.bubbles.description',
  'games.ninja.title',
  'games.ninja.description',
  'games.dodge.title',
  'games.dodge.description',
  'games.statues.title',
  'games.statues.description',
  'games.copyPose.title',
  'games.copyPose.description',
  'games.workout.title',
  'games.workout.description',
  'workout.rest',
  'workout.next',
  'workout.plusOne',
  'workout.step',
  'workout.exercises.squats.name',
  'workout.exercises.squats.instruction',
  'workout.exercises.jumpingJacks.name',
  'workout.exercises.jumpingJacks.instruction',
  'workout.exercises.highKnees.name',
  'workout.exercises.highKnees.instruction',
  'workout.exercises.armRaises.name',
  'workout.exercises.armRaises.instruction',
  'workout.exercises.sidePunches.name',
  'workout.exercises.sidePunches.instruction',
  'workout.exercises.armOpeners.name',
  'workout.exercises.armOpeners.instruction',
  'statues.dance',
  'statues.freeze',
  'statues.moved',
  'statues.safe',
  'statues.caught',
  'copyPose.copy',
  'copyPose.nice',
  'copyPose.miss',
  'messages.installForFullscreen',
  'messages.intro',
  'messages.loading',
  'messages.noBody',
  'messages.upperBody',
  'messages.getReady',
  'messages.gameOver',
  'messages.newBest',
  'messages.cameraError',
  'messages.modelError',
  'intro.eyebrow',
  'countdown.go',
  'results.score',
  'results.best',
] as const

// Placeholders each es.json value uses, hard-coded because es.json will be deleted.
const EXPECTED_PLACEHOLDERS: Record<string, string[]> = {
  'menu.best': ['score'],
  'workout.next': ['name'],
  'workout.step': ['current', 'total'],
  'messages.gameOver': ['score'],
  'messages.cameraError': ['error'],
  'messages.modelError': ['error'],
  'results.best': ['score'],
}

type Dict = { [key: string]: string | Dict }

function parseEn(): Dict {
  expect(enRaw, 'src/i18n/en.json must exist').toBeTypeOf('string')
  return JSON.parse(enRaw) as Dict
}

function getPath(dict: Dict, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (node, key) => (node && typeof node === 'object' ? (node as Dict)[key] : undefined),
    dict,
  )
}

function collectStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node)
  else if (node && typeof node === 'object') Object.values(node).forEach((child) => collectStrings(child, out))
  return out
}

describe('en.json', () => {
  it('has a non-empty string for every expected key', () => {
    const en = parseEn()
    const missing = EXPECTED_KEYS.filter((key) => {
      const value = getPath(en, key)
      return typeof value !== 'string' || value.trim() === ''
    })
    expect(missing).toEqual([])
  })

  it('keeps every {placeholder} from the Spanish value', () => {
    const en = parseEn()
    for (const [key, placeholders] of Object.entries(EXPECTED_PLACEHOLDERS)) {
      const value = getPath(en, key)
      expect(typeof value, `${key} must be a string`).toBe('string')
      for (const name of placeholders) {
        expect(value as string, `${key} must contain {${name}}`).toContain(`{${name}}`)
      }
    }
  })

  it('contains no Spanish characters in any value', () => {
    const offenders = collectStrings(parseEn()).filter((text) => SPANISH_CHARS.test(text))
    expect(offenders).toEqual([])
  })
})

describe('t() with the English dictionary', () => {
  it('translates actions.enableCamera to English', () => {
    expect(t('actions.enableCamera')).toBe('Turn camera on')
  })

  it('resolves every data-i18n and data-i18n-title key used in index.html', () => {
    const keys = [...indexHtml.matchAll(/data-i18n(?:-title)?="([^"]+)"/g)].map((m) => m[1])
    expect(keys.length).toBeGreaterThan(0)
    const unresolved = [...new Set(keys)].filter((key) => {
      const text = t(key)
      return text === key || text.trim() === ''
    })
    expect(unresolved).toEqual([])
  })
})

describe('index.html', () => {
  it('declares lang="en"', () => {
    expect(indexHtml).toMatch(/<html[^>]*\blang="en"/)
  })

  it('contains no Spanish characters', () => {
    expect(SPANISH_CHARS.test(indexHtml)).toBe(false)
  })

  it('contains no workers.dev URL', () => {
    expect(indexHtml).not.toContain('workers.dev')
  })
})

describe('vite.config.ts manifest', () => {
  it('sets lang to en', () => {
    expect(viteConfig).toMatch(/\blang:\s*'en'/)
  })

  it('contains no Spanish characters', () => {
    expect(SPANISH_CHARS.test(viteConfig)).toBe(false)
  })
})
