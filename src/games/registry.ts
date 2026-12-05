import type { AnyMiniGame } from '../core/types'
import { bubblesGame } from './bubbles'
import { copyPoseGame } from './copyPose'
import { dodgeGame } from './dodge'
import { keepUpGame } from './keepUp'
import { mathsGame } from './maths'
import { statuesGame } from './statues'
import { workoutGame } from './workout'

/** Ninja is hidden for now (it hangs the device): its code stays in ./ninja.ts.
 *  Menu order. Add a new game here and in src/i18n/en.json → games.<id>. */
export const GAMES: readonly AnyMiniGame[] = [keepUpGame, bubblesGame, dodgeGame, statuesGame, copyPoseGame, workoutGame, mathsGame] as readonly AnyMiniGame[]
