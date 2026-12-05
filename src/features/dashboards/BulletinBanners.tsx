// UC25: active bulletin banners, shown on every role's landing page until expiry or retirement.

import { Link } from 'react-router-dom'
import { useDemo } from '../../store/DemoStore'
import { Banner } from '../../components/ui/Banner'

export function BulletinBanners() {
  const { state } = useDemo()
  const active = state.bulletins.filter((b) => b.banner && !b.draft && !b.retired && new Date(b.expiresAt).getTime() > Date.now())
  return (
    <>
      {active.map((b) => (
        <Banner key={b.id} tone="warning" className="mb-4" title={`Active bulletin: ${b.headline}`} action={<Link to={`/bulletins#${b.id}`} className="whitespace-nowrap text-sm font-medium underline">Read bulletin</Link>}>
          {b.lookFor}
        </Banner>
      ))}
    </>
  )
}
