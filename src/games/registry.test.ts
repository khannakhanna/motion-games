import { describe, expect, it } from 'vitest'
import { GAMES } from './registry'

describe('GAMES registry', () => {
  it('hides the ninja game from the menu', () => {
    expect(GAMES.map((game) => game.id)).not.toContain('ninja')
  })

  it('lists the visible games in menu order', () => {
    expect(GAMES.map((game) => game.id)).toEqual(['keepUp', 'bubbles', 'dodge', 'statues', 'copyPose', 'workout', 'maths'])
  })
})
