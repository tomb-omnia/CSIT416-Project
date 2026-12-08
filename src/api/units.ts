// Every data-layer unit. Screens use them through useApi(); this list does not change.
// (units live here; useApi.ts imports them from ./units to avoid an import cycle.)

import { auth } from './auth'
import { notifications } from './notifications'
import { email } from './email'
import { admin } from './admin'
import { scans } from './scans'
import { verify } from './verify'
import { purge } from './purge'
import { tests } from './tests'
import { incidents } from './incidents'
import { investigations } from './investigations'
import { kb } from './kb'
import { bulletins } from './bulletins'
import { advisories } from './advisories'
import { training } from './training'
import { checkup } from './checkup'
import { inbox } from './inbox'

export const units = { auth, notifications, email, admin, scans, verify, purge, tests, incidents, investigations, kb, bulletins, advisories, training, checkup, inbox }
