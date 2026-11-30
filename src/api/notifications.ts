// Mark in-app notifications read (AppShell bell, Notifications page).

import { defineAction, requireMe } from './action'
import { apiFetch } from './client'
import type { MarkReadArgs } from './contracts/notifications'

export const notifications = {
  markRead: defineAction<MarkReadArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      ctx.mutate((d) => {
        const n = d.notifications.find((x) => x.id === a.id && x.to === me.username)
        if (n) n.read = true
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/notifications/read', a)
    },
  }),
  markAllRead: defineAction({
    mock: (ctx) => {
      const me = requireMe(ctx)
      ctx.mutate((d) => {
        for (const n of d.notifications) if (n.to === me.username) n.read = true
      })
    },
    backend: async () => {
      await apiFetch('POST', '/api/notifications/read-all', {})
    },
  }),
}
