const BREVO_API_KEY = import.meta.env.VITE_BREVO_API_KEY || ''
const BREVO_SENDER_EMAIL = import.meta.env.VITE_BREVO_SENDER_EMAIL || 'noreply@unsaid.com'

export async function sendEmail({
  to,
  subject,
  htmlContent,
  textContent
}: {
  to: { email: string; name?: string }
  subject: string
  htmlContent?: string
  textContent?: string
}) {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': BREVO_API_KEY
      },
      body: JSON.stringify({
        sender: { email: BREVO_SENDER_EMAIL, name: 'Unsaid' },
        to: [to],
        subject,
        htmlContent,
        textContent
      })
    })
    
    if (!response.ok) throw new Error('Brevo API error')
    return { success: true }
  } catch (error) {
    console.error('Brevo email error:', error)
    return { success: false, error }
  }
}

export async function sendWelcomeEmail(email: string, name: string) {
  return sendEmail({
    to: { email, name },
    subject: 'Welcome to Unsaid',
    htmlContent: `
      <h2>Welcome to Unsaid, ${name}</h2>
      <p>You've found a safe space for the things left unsaid.</p>
      <p>Your words matter here. Take your time, share when you're ready.</p>
      <p>With kindness,<br>The Unsaid Team</p>
    `
  })
}

export async function sendNotificationEmail(email: string, name: string, type: 'reply' | 'like', confessionTitle: string) {
  const subject = type === 'reply' ? 'Someone replied to your confession' : 'Someone felt your confession'
  return sendEmail({
    to: { email, name },
    subject,
    htmlContent: `
      <h2>${subject}</h2>
      <p>Your confession "${confessionTitle}" received ${type === 'reply' ? 'a reply' : 'a like'}.</p>
      <p>Log in to see what they had to say.</p>
    `
  })
}
