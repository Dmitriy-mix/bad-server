import { doubleCsrf } from 'csrf-csrf'

export const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
    getSecret: () =>
        process.env.CSRF_SECRET || 'csrf-secret-dev-change-me-32-chars-min',
    getSessionIdentifier: (req) => req.ip || 'anonymous',
    cookieName: 'csrf-token',
    cookieOptions: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
    },
    getCsrfTokenFromRequest: (req) => req.headers['x-csrf-token'] as string,
})
