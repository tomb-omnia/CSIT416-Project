// UC32 Personal Security Checkup: questions, scoring, and recommendations. Pure, so the page,
// the mock data layer, and the local backend all score answers the same way.

export interface CheckupQuestion {
  id: string
  text: string
  choices: { label: string; points: number }[]
  rec: string
}

const FREQ = [
  { label: 'Always', points: 3 },
  { label: 'Usually', points: 2 },
  { label: 'Rarely', points: 1 },
  { label: 'Never', points: 0 },
]

export const GROUPS: { title: string; questions: CheckupQuestion[] }[] = [
  {
    title: 'Password security',
    questions: [
      { id: 'unique', text: 'Do you use unique passwords for different accounts?', choices: FREQ, rec: 'Use a unique password for every account so one leak cannot unlock the others.' },
      { id: 'manager', text: 'Do you use a password manager?', choices: [{ label: 'Yes, for all accounts', points: 3 }, { label: 'For some accounts', points: 2 }, { label: 'No, but I plan to', points: 1 }, { label: 'No', points: 0 }], rec: 'Start using a password manager to create and store strong passwords.' },
    ],
  },
  {
    title: 'Account protection',
    questions: [
      { id: 'mfa', text: 'Do you enable multi-factor authentication (MFA) where it is offered?', choices: FREQ, rec: 'Enable multi-factor authentication on all accounts that support it.' },
      { id: 'review', text: 'Do you regularly review your account security settings?', choices: [{ label: 'Monthly', points: 3 }, { label: 'A few times a year', points: 2 }, { label: 'Only after a problem', points: 1 }, { label: 'Never', points: 0 }], rec: 'Review your account security settings and recent sign-in activity regularly.' },
    ],
  },
  {
    title: 'Phishing awareness',
    questions: [
      { id: 'verify', text: 'Do you verify suspicious email addresses before responding?', choices: FREQ, rec: 'Take additional phishing awareness training and use Verify Email Sender on unfamiliar senders.' },
      { id: 'links', text: 'Do you avoid opening unfamiliar links and attachments?', choices: FREQ, rec: 'Take additional phishing awareness training and scan unfamiliar links and attachments first.' },
    ],
  },
  {
    title: 'Device security',
    questions: [
      { id: 'updates', text: 'Do you regularly update your operating system and applications?', choices: [{ label: 'Automatic updates are on', points: 3 }, { label: 'Within a week', points: 2 }, { label: 'When I remember', points: 1 }, { label: 'Rarely or never', points: 0 }], rec: 'Install operating system and app updates promptly, ideally automatically.' },
      { id: 'lock', text: 'Do you use screen locks and other security features on your devices?', choices: FREQ, rec: 'Turn on screen locks with a PIN or password on every device.' },
    ],
  },
]
export const ALL = GROUPS.flatMap((g) => g.questions)
export const MAX = ALL.length * 3

export const levelOf = (score: number) =>
  score >= 80 ? { label: 'Good Security Practices', tone: 'green' as const } : score >= 50 ? { label: 'Moderate Security Risk', tone: 'yellow' as const } : { label: 'High Security Risk', tone: 'red' as const }

export const CHECKUP_INCOMPLETE = 'Checkup Incomplete. Please Answer All Required Questions.'

/** Question ids with no answer, or with an answer index outside that question's choices. */
export function missingCheckupAnswers(answers: Record<string, number>): string[] {
  return ALL.filter((q) => {
    const a = answers[q.id]
    return typeof a !== 'number' || !Number.isInteger(a) || a < 0 || a >= q.choices.length
  }).map((q) => q.id)
}

/** Score 0 to 100 and recommendations for weak answers (1 point or less). Call only when nothing is missing. */
export function scoreCheckup(answers: Record<string, number>): { score: number; recommendations: string[] } {
  const pts = ALL.reduce((sum, q) => sum + q.choices[answers[q.id]].points, 0)
  const score = Math.round((pts / MAX) * 100)
  const recommendations = Array.from(new Set(ALL.filter((q) => q.choices[answers[q.id]].points <= 1).map((q) => q.rec)))
  return { score, recommendations }
}
