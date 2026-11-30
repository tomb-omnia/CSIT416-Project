// UC29 Report Phone/Text Phishing Incident and UC30 Review Incoming Incidents.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INCIDENT_MESSAGES } from '../../src/lib/incidents'
import { AS, setup } from './helpers'

const occurredAt = new Date(Date.now() - 3_600_000).toISOString()
const incident = { incidentType: 'Text Message', phone: '(973) 555-0177', occurredAt, description: 'Your bank account is locked. Reply with your PIN to unlock it now.' }

test('UC29 submit: Pending Review, 8-digit id, officers notified', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/incidents', AS.general, incident)
  assert.equal(r.status, 200)
  assert.match(r.json.id, /^\d{8}$/)
  const mine = (await state(AS.general)).reports.find((x) => x.id === r.json.id)
  assert.equal(mine?.status, 'Pending Review')
  assert.equal(mine?.kind === 'incident' && mine.phone, '(973) 555-0177')
  assert.equal(count('notifications WHERE text = ?', `New text message incident ${r.json.id} is pending review.`), 2)
})

test('UC29 6A2 duplicate is rejected; unknown number is allowed and stored as null', async () => {
  const { post, state } = await setup()
  await post('/api/incidents', AS.general, incident)
  const dup = await post('/api/incidents', AS.general, { ...incident, description: `  ${incident.description} ` })
  assert.equal(dup.status, 409)
  assert.equal(dup.json.error?.message, INCIDENT_MESSAGES.duplicate)
  const unknown = await post<{ id: string }>('/api/incidents', AS.general, { ...incident, phone: null })
  assert.equal(unknown.status, 200)
  const rep = (await state(AS.general)).reports.find((x) => x.id === unknown.json.id)
  assert.equal(rep?.kind === 'incident' && rep.phone, null)
  const again = await post('/api/incidents', AS.general, { ...incident, phone: null })
  assert.equal(again.json.error?.code, 'DUPLICATE')
})

test('UC29 validation and role checks', async () => {
  const { post } = await setup()
  assert.equal((await post('/api/incidents', AS.general, { ...incident, phone: '555' })).json.error?.field, 'phone')
  const future = new Date(Date.now() + 86_400_000).toISOString()
  assert.equal((await post('/api/incidents', AS.general, { ...incident, occurredAt: future })).json.error?.field, 'occurredAt')
  assert.equal((await post('/api/incidents', AS.general, { ...incident, description: 'short' })).json.error?.field, 'description')
  assert.equal((await post('/api/incidents', AS.general, { ...incident, incidentType: 'Email' })).json.error?.field, 'incidentType')
  assert.equal((await post('/api/incidents', AS.officer, incident)).status, 403)
})

test('UC30 begin review claims the incident; a second officer gets the 7A1 conflict', async () => {
  const { post, state } = await setup()
  assert.equal((await post('/api/incidents/begin-review', AS.officer, { id: '52044893' })).status, 200)
  const rep = (await state(AS.officer)).reports.find((x) => x.id === '52044893')
  assert.equal(rep?.status, 'Under Review')
  assert.equal(rep?.kind === 'incident' && rep.reviewer, AS.officer)
  assert.equal((await post('/api/incidents/begin-review', AS.officer, { id: '52044893' })).status, 200, 'claiming your own review again is fine')
  const other = await post('/api/incidents/begin-review', 'sbello', { id: '52044893' })
  assert.equal(other.status, 409)
  assert.equal(other.json.error?.message, INCIDENT_MESSAGES.locked)
})

test('UC30 seeded lock (another officer) always refuses', async () => {
  const { post } = await setup()
  const r = await post('/api/incidents/begin-review', AS.officer, { id: '52044951' })
  assert.equal(r.status, 409)
  assert.equal(r.json.error?.message, INCIDENT_MESSAGES.locked)
})

test('UC30 submit review: only the reviewer; status, audit, reporter notification', async () => {
  const { post, state, count } = await setup()
  const notes = 'Confirmed vishing call impersonating the IT help desk.'
  assert.equal((await post('/api/incidents/review', AS.officer, { id: '52044893', classification: 'Confirmed Phishing', notes })).status, 409, 'must begin first')
  await post('/api/incidents/begin-review', AS.officer, { id: '52044893' })
  assert.equal((await post('/api/incidents/review', 'sbello', { id: '52044893', classification: 'Confirmed Phishing', notes })).status, 409)
  assert.equal((await post('/api/incidents/review', AS.officer, { id: '52044893', classification: 'Confirmed Phishing', notes: 'short' })).json.error?.field, 'notes')
  assert.equal((await post('/api/incidents/review', AS.officer, { id: '52044893', classification: 'Maybe', notes })).json.error?.field, 'cls')
  assert.equal((await post('/api/incidents/review', AS.officer, { id: '52044893', classification: 'Confirmed Phishing', notes })).status, 200)
  const rep = (await state(AS.officer)).reports.find((x) => x.id === '52044893')
  assert.equal(rep?.status, 'Resolved')
  assert.equal(rep?.kind === 'incident' && rep.classification, 'Confirmed Phishing')
  assert.equal(count("audit_log WHERE event_type = 'Incident Reviewed' AND target = '52044893' AND new_value = 'Resolved (Confirmed Phishing)'"), 1)
  assert.equal(count('notifications WHERE recipient = ? AND text = ?', 'bfinch', 'Your incident report (52044893) status has been updated to Resolved.'), 1)
})

test('UC30 needs further investigation keeps the report Under Review', async () => {
  const { post, state } = await setup()
  await post('/api/incidents/begin-review', AS.officer, { id: '52045008' })
  await post('/api/incidents/review', AS.officer, { id: '52045008', classification: 'Needs further investigation', notes: 'Need call records from the carrier first.' })
  assert.equal((await state(AS.officer)).reports.find((x) => x.id === '52045008')?.status, 'Under Review')
})
